import * as fs from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { base } from './distribution.mjs'
import { checkCases } from './factory.mjs'
import { digest,read } from './policy.mjs'
import { skillFiles,inspectSkill } from './skill-review.mjs'

function requireValue(ok, message) { if (!ok) throw Error(message) }
const line = s => typeof s === 'string' && s.trim() && s.isWellFormed() && !/[\x00-\x1f\x7f\u2028\u2029]/.test(s)
const json = value => JSON.stringify(value, null, 2) + '\n'
const write = (file, value) => fs.writeFileSync(file, value, {flag:'wx', mode:0o600})

// One substitution per source line keeps the review diff unambiguous, even for repeated phrases.
export function edit(source, name, edits) {
  requireValue(Array.isArray(edits) && edits.length, '変更箇所が必要です')
  const original = source.split('\n')
  const next = [...original]
  for (const {before, after} of edits) {
    requireValue(line(before) && line(after) && before !== after, '空・複数行・同一値の置換はできません')
    const at = source.indexOf(before)
    requireValue(at >= 0 && at === source.lastIndexOf(before), '変更元を一意に特定できません')
    const i = source.slice(0, at).split('\n').length - 1
    requireValue(i === 2 || i > 3, '名前とヘッダーは変更できません')
    requireValue(original[i] === next[i], '同じ行の変更はまとめてください')
    next[i] = original[i].replace(before, () => after)
  }
  const raw = next[2]?.match(/^description: (.+?)\r?$/)?.[1]
  const quoted = raw?.startsWith('"')
  const description = quoted ? JSON.parse(raw) : raw
  requireValue(original[0]?.trim() === '---' && original[1]?.trim() === 'name: '+name &&
    original[3]?.trim() === '---' && line(description) && description.length <= 1024 &&
    (quoted || (!/^[^a-zA-Z0-9\p{L}「]/u.test(description) && !/[:#<>]/.test(description))), '単一行の説明を確認してください')
  const diff = ['--- a/SKILL.md', '+++ b/SKILL.md']
  for (const [i, text] of next.entries()) {
    if (text !== original[i]) diff.push('@@ -'+(i+1)+' +'+(i+1)+' @@', '-'+original[i], '+'+text)
  }
  return {body:next.join('\n'), patch:diff.join('\n')+'\n'}
}

export function revise(spec, output) {
  const {name, baseHash, reason, failures, edits, examples} = spec
  requireValue(line(name) && /^ai-se-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) && name.length <= 64, '対象名が不正です')
  checkCases(examples)
  const ids = new Set(examples.map(c => c.id))
  requireValue(line(reason) && Array.isArray(failures) && failures.length &&
    failures.every(f => ids.has(f?.id) && line(f.observed) && line(f.evidence)),
    '変更理由、評価ケースに対応した失敗記録と証跡が必要です')

  const src = join(base, 'skills', name)
  for (const dir of [join(base,'skills'), src]) {
    requireValue(fs.lstatSync(dir).isDirectory(), '原本ディレクトリが不正です')
  }
  const items = skillFiles(src)
  const prefix='skills/'+name+'/'
  const listed=read(join(base,'tools/sources.json')).filter(k=>k.startsWith(prefix))
  requireValue(listed.length===items.size&&[...items.keys()].every(k=>listed.includes(prefix+k)),
    '同梱資料と配布対象一覧が一致しません')
  const bytes = items.get('SKILL.md')
  requireValue(digest(bytes) === baseHash, '基準版のハッシュが一致しません')
  const source = bytes.toString('utf8')
  requireValue(Buffer.from(source).equals(bytes), '原本はUTF-8に限ります')
  const {body, patch} = edit(source, name, edits)
  const root = fs.realpathSync(output)
  const reserved = /[\\/](?:\.github|\.claude|\.agents|\.codex|skills|\.ai-se)(?:[\\/]|$)/i
  requireValue(!reserved.test(root) && !reserved.test(resolve(output)), '発見対象外の審査用ディレクトリを指定してください')
  const review = join(root, name + '.revision')
  const folder = join(review, name)
  const resources = Object.create(null)
  const result = {
    skill:name, baseHash, sha256:digest(body), caseHash:digest(JSON.stringify(examples)),
    reason, failures, resources, status:'要独立レビュー・未配布'
  }
  // Reserve the whole review directory before writing. Never remove a pre-existing review.
  fs.mkdirSync(review, {mode:0o700})
  let inspection
  try {
    fs.mkdirSync(folder, {mode:0o700})
    for(const [key,data] of items){
      if(key==='SKILL.md')continue
      const file=join(folder,key)
      fs.mkdirSync(dirname(file),{recursive:true,mode:0o700})
      write(file,data)
      resources[key]=digest(data)
    }
    write(join(folder, 'SKILL.md'), body)
    inspection=inspectSkill(folder)
    write(join(review, 'development.json'), json({skill:name, cases:examples}))
    write(join(review, 'changes.diff'), patch)
    write(join(review, 'review.json'), json(result))
  } catch (err) {
    fs.rmSync(review, {recursive:true, force:true})
    throw err
  }
  return {folder, ...result, inspection}
}
