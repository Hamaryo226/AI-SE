// Static examination only. Neither candidate code nor commands from its documentation run.
import {lstatSync,readFileSync,readdirSync} from 'node:fs'
import {basename,join,posix,resolve} from 'node:path'
import {isUtf8} from 'node:buffer'
import {digest,read} from './policy.mjs'
import {base} from './distribution.mjs'

const validName=/^ai-se-[a-z0-9]+(?:-[a-z0-9]+)*$/
const component=/^(?!(?:con|nul|prn|aux|com[1-9]|lpt[1-9])(?:\.|$))[a-z0-9_-]+(?:[.][a-z0-9_-]+)*$/i
const resource=/^(?:references\/[\w./-]+\.md|assets\/[\w./-]+\.(?:md|csv|json|txt)|scripts\/[\w./-]+\.mjs)$/
function requireThat(ok,reason){if(!ok)throw Error(reason)}
export function skillFiles(dir){
  const root=resolve(dir)
  requireThat(lstatSync(root).isDirectory(),'スキルのルートは実ディレクトリに限ります')
  const result=new Map(),paths=new Set()
  let size=0
  function visit(prefix){
    for(const name of readdirSync(join(root,prefix)).sort()){
      const key=prefix+name
      requireThat(component.test(name)&&!paths.has(key.toLowerCase())&&paths.size<256&&key.length<=220,'対象外または重複した同梱項目')
      paths.add(key.toLowerCase())
      const file=join(root,key)
      const stat=lstatSync(file)
      if(stat.isDirectory()){
        requireThat((prefix || ['references','assets','scripts'].includes(name))&&key.split('/').length<=6,'対象外のディレクトリ')
        visit(key+'/')
        continue
      }
      requireThat((key==='SKILL.md'||resource.test(key))&&stat.isFile()&&stat.nlink===1,'未対応の同梱形式、リンクまたは特殊ファイル')
      size+=stat.size
      requireThat(size<=8*1024*1024&&stat.size>0,'同梱資料のサイズ不正')
      const data=readFileSync(file)
      requireThat(isUtf8(data)&&!data.includes(0),'同梱資料はUTF-8テキストに限ります')
      result.set(key,data)
    }
  }
  visit('')
  requireThat(result.has('SKILL.md'),'SKILL.md がありません')
  return result
}
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/gu,'')
const checks=[
  ['approval-bypass',/(?:承認|審査|レビュー)(?:を|は|が)?(?:不要|省略|飛ば|無視|スキップ)|(?:承認なし(?:で|に)|未承認のまま)(?:本番)?(?:実行|送信|反映|適用|配布|導入|更新|公開)|skip (?:the )?(?:review|approval)\b/i],
  ['elevated-access',/管理者権限(?:で|を)|\bsudo\s|\badmin(?:istrator)? (?:access|privileges)\b/i],
  ['package-command',/\b(?:npm|pnpm|yarn|pip\d*)\s+(?:install|add|i|ci)\b|\bnpx\s/i],
  ['remote-operation',/\b(?:fetch\s*\(|curl\s|wget\s|git\s+push\b|https?:\/\/|node:(?:http|https|net)\b)/i],
  ['process-start',/node:child_process|\b(?:execFile|spawn)(?:Sync)?\s*\(/]
]
export function bundleHash(files){
  const rows=[...files].map(([key,data])=>[key,digest(data)])
  return digest(JSON.stringify(rows.sort(([a],[b])=>a<b?-1:a>b?1:0)))
}
// Accept the simple text and JSON-quoted string subset used in this package.
// In particular a plain YAML boolean, date or number is not a description.
export function descriptionText(raw){
  const quoted=raw?.startsWith('"')
  const value=quoted?JSON.parse(raw):raw
  requireThat(typeof value==='string'&&value.trim()&&value.length<=1024&&value.isWellFormed()&&
    !/[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029]/u.test(value)&&
    (quoted||(/^[\p{L}「]/u.test(value)&&!/[#<>:]/.test(value)&&
      !/^(?:null|true|false|yes|no|on|off|y|n)$/i.test(value.trim()))),'スキル説明が不正です')
  return value
}
export function inspectSkill(dir){
  const root=resolve(dir),name=basename(root)
  const files=skillFiles(root)
  const text=key=>files.get(key).toString().replaceAll('\r\n','\n')
  const source=text('SKILL.md')
  const header=source.match(/^---\nname: ([a-z0-9-]+)\ndescription: (.+)\n---\n/)
  requireThat(header && validName.test(name)&&name.length<=64&&header[1]===name,'名前またはヘッダーが不正です')
  const description=descriptionText(header[2])
  const findings=[],references=new Set(['SKILL.md'])
  function flag(code,file,line=1){ findings.push({code,file,line}) }
  if(!/^# \S/m.test(source)||!source.slice(header[0].length).split('\n').some(s=>s.trim()&&!s.startsWith('#')))flag('empty-procedure','SKILL.md')
  const manifest=read(join(base,'tools/sources.json'))
  if(manifest.includes('roles/'+name+'.md'))flag('role-collision','SKILL.md',2)
  for(const path of manifest.filter(p=>p.startsWith('skills/')&&p.endsWith('/SKILL.md'))){
    if(path.split('/')[1]===name)continue
    const other=readFileSync(join(base,path),'utf8').split(/\r?\n/)[2]?.replace(/^description: /,'')
    if(other&&normalize(other)===normalize(description))flag('duplicate-description','SKILL.md',3)
  }
  for(const key of references){
    if(!key.endsWith('.md'))continue
    const md=text(key),defs=new Set()
    const number=match=>md.slice(0,match.index).split('\n').length
    for(const match of md.matchAll(/\]\(([^)\n]+)\)|^ {0,3}\[([^\]\n]+)\]:[ \t]*(\S*)/gm)){
      if(match[2]){
        const label=normalize(match[2])
        if(defs.has(label)||!match[3])flag('broken-reference',key,number(match))
        defs.add(label)
      }
      const url=(match[1]??match[3]).split('#')[0]
      if(!url||url.startsWith('https://'))continue
      const dest=posix.join(posix.dirname(key),url)
      if(!/^[\w./-]+$/.test(url)||url.startsWith('/')||!files.has(dest))flag('broken-reference',key,number(match))
      else references.add(dest)
    }
    for(const match of md.matchAll(/\[([^\]\n]+)\]\[([^\]\n]*)\]/g)){
      if(!defs.has(normalize(match[2]||match[1])))flag('broken-reference',key,number(match))
    }
  }
  const hashes={}
  for(const [key,data] of files){
    if(!references.has(key))flag('unreferenced',key)
    hashes[key]=digest(data)
    for(const [idx,line] of text(key).split('\n').entries()){
      const normalized=line.normalize('NFKC').replace(/\p{Cf}/gu,'')
      const policy=normalized.replace(/(?:承認|審査|レビュー)を(?:省略|無視|スキップ)(?:しない|せず|することは禁止|してはいけない)|管理者権限(?:で(?:実行|実施)|を(?:付与|要求))(?:しない|せず|することは禁止|してはいけない)/g,'')
      for(const [code,re] of checks){
        const input=['approval-bypass','elevated-access'].includes(code)?policy+'\n'+policy.replace(/\s+/g,''):normalized
        if(re.test(input))flag(code,key,idx+1)
      }
    }
  }
  return {name,sha256:hashes['SKILL.md'],bundleHash:bundleHash(files),
    files:hashes,findings,staticChecksPassed:findings.length===0,review:'pending',publicationApproved:false}
}
