import * as fs from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { base } from './distribution.mjs'
import { checkCases } from './factory.mjs'
import {versionReview} from './skill-version.mjs'
import { digest,read,controlBytes } from './policy.mjs'
import { skillFiles,inspectSkill,bundleHash,descriptionText } from './skill-review.mjs'

function requireValue(ok, message) { if (!ok) throw Error(message) }
const line = s => typeof s === 'string' && s.trim() && s.isWellFormed() &&
  !/[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029]/u.test(s)
const json = value => JSON.stringify(value, null, 2) + '\n'
const write = (file, value) => fs.writeFileSync(file, value, {flag:'wx', mode:0o600})

// One substitution per source line keeps the review diff unambiguous, even for repeated phrases.
export function edit(source, name, edits, file='SKILL.md') {
  requireValue(Array.isArray(edits) && edits.length, '変更箇所が必要です')
  const original = source.split('\n')
  const next = [...original]
  for (const {before, after} of edits) {
    requireValue(line(before) && line(after) && before !== after, '空・複数行・同一値の置換はできません')
    const at = source.indexOf(before)
    requireValue(at >= 0 && at === source.lastIndexOf(before), '変更元を一意に特定できません')
    const i = source.slice(0, at).split('\n').length - 1
    requireValue(file!=='SKILL.md'||i === 2 || i > 3, '名前とヘッダーは変更できません')
    requireValue(original[i] === next[i], '同じ行の変更はまとめてください')
    next[i] = original[i].replace(before, () => after)
  }
  if(file==='SKILL.md'){
    const raw = next[2]?.match(/^description: (.+?)\r?$/)?.[1]
    descriptionText(raw)
    requireValue(original[0]?.trim() === '---' && original[1]?.trim() === 'name: '+name &&
      original[3]?.trim() === '---', '単一行の説明を確認してください')
  }
  const diff = ['--- a/'+file, '+++ b/'+file]
  for (const [i, text] of next.entries()) {
    if (text !== original[i]) diff.push('@@ -'+(i+1)+' +'+(i+1)+' @@', '-'+original[i], '+'+text)
  }
  return {body:next.join('\n'), patch:diff.join('\n')+'\n'}
}

function prepareRevision(spec, output) {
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
  const previous=bundleHash(items)
  requireValue(previous===spec.baseBundleHash,'本文・同梱資料の基準版不一致')
  const pinned=read(join(base,'src/payload.json'))
  for(const [file,data] of items)requireValue(pinned[prefix+file]===digest(data),'配布元と基準版の不一致')
  requireValue(Array.isArray(edits)&&edits.length,'変更箇所が必要です')
  const grouped=new Map()
  for(const change of edits){
    const {file='SKILL.md'}=change
    requireValue(Object.keys(change).every(k=>['file','before','after'].includes(k))&&
      items.has(file)&&(file==='SKILL.md'||file.startsWith('references/')&&file.endsWith('.md')),
      '変更先は既存の本文または参照手順に限ります')
    if(!grouped.has(file))grouped.set(file,[])
    grouped.get(file).push(change)
  }
  let patch=''
  for(const file of [...grouped.keys()].sort()){
    const change=edit(items.get(file).toString(),name,grouped.get(file),file)
    items.set(file,Buffer.from(change.body))
    patch+=change.patch
  }
  const root = fs.realpathSync(output)
  const reserved = /[\\/](?:\.github|\.claude|\.agents|\.codex|skills|\.ai-se)(?:[\\/]|$)/i
  requireValue(!reserved.test(root) && !reserved.test(resolve(output)), '発見対象外の審査用ディレクトリを指定してください')
  const review = join(root, name + '.revision')
  const folder = join(review, name)
  const resources=Object.fromEntries([...items].filter(([k])=>k!=='SKILL.md').map(([k,v])=>[k,digest(v)]))
  const bundles={previous,candidate:bundleHash(items)}
  const result = {
    skill:name, baseHash, sha256:digest(items.get('SKILL.md')), bundles, caseHash:digest(JSON.stringify(examples)),
    reason, failures, resources, status:'要独立レビュー・未配布'
  }
  const records={'review.json':json(result),'changes.diff':patch,
    'development.json':json({skill:name,cases:examples,bundles})}
  // Recompute display advice without changing the pinned review.json schema.
  // Include older archives and rejected revisions even when the 0.16.9 body had no label.
  const reviewed=read(join(base,'src/reviewed-labels.json'))
  requireValue(digest(JSON.stringify(reviewed))==='947213441f4ad362fd84a9df4e217ff8a1d4e6a3ceff5aac6c942bcb554cfdd9' &&
    Object.hasOwn(reviewed,name),'版表示の履歴が一致しません')
  const labels=versionReview(bytes.toString(),items.get('SKILL.md').toString(),Object.keys(reviewed[name]))
  return {review,folder,items,records,result:{...result,versionReview:labels}}
}

export function verifyRevision(spec,output){
  const {review,folder,items,records,result}=prepareRevision(spec,output)
  requireValue(fs.lstatSync(review).isDirectory()&&fs.lstatSync(folder).isDirectory()&&
    fs.readdirSync(review).length===Object.keys(records).length+1,'審査資料の構成不一致')
  for(const [key,text] of Object.entries(records))
    requireValue(controlBytes(join(review,key))?.equals(Buffer.from(text)),'審査資料の不一致 '+key)
  const inspection=inspectSkill(folder)
  requireValue(inspection.bundleHash===bundleHash(items),'候補が変更案と一致しません')
  return {...inspection,bundles:result.bundles,caseHash:result.caseHash,versionReview:result.versionReview}
}

export function revise(spec, output) {
  const {review,folder,items,records,result}=prepareRevision(spec,output)
  // Reserve the whole review directory before writing. Never remove a pre-existing review.
  fs.mkdirSync(review, {mode:0o700})
  let inspection
  try {
    fs.mkdirSync(folder, {mode:0o700})
    for(const [key,data] of items){
      const file=join(folder,key)
      fs.mkdirSync(dirname(file),{recursive:true,mode:0o700})
      write(file,data)
    }
    for(const [key,text] of Object.entries(records))write(join(review,key),text)
    inspection=verifyRevision(spec,output)
  } catch (err) {
    fs.rmSync(review, {recursive:true, force:true})
    throw err
  }
  return {folder, ...result, inspection}
}
