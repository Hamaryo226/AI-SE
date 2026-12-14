// Construct previews in a private temporary tree. This tool never edits installed skills.
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempDisposableSync,readFileSync,writeFileSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {base} from '../src/distribution.mjs'
import {focus} from '../src/portfolio-focus.mjs'
import {scenarios} from '../src/skill-scenarios.mjs'
import {inspectSkill,skillFiles} from '../src/skill-review.mjs'
import {packageChecks} from '../src/skill-quality.mjs'
import {root,blindInput,reviewPair,totals,reviews} from '../src/portfolio.mjs'
import {read,digest} from '../src/policy.mjs'

export function drafts(fn){
  const tmp=mkdtempDisposableSync(join(tmpdir(),'審査案-'))
  try {
    const boundary=readFileSync(join(base,'docs/skill-boundaries.md'),'utf8').trim()
    const ids=Object.keys(focus)
    assert.deepEqual(Object.keys(scenarios).sort(),ids.filter(k=>!['skill-factory','impact','deliverables'].includes(k)).sort())
    return ids.map(key=>{
      const name='ai-se-'+key
      const source=join(base,'skills',name)
      const baseline=inspectSkill(source)
      let path=join(root,'proposed',name)
      if(Object.hasOwn(scenarios,key)){
        path=join(tmp.path,name)
        const [rule,prompt,answer,variant]=scenarios[key]
        const example=['## 判断と追試',rule,
          '各例を独立した新しい会話で試す。入力と期待結果を分け、担当には入力だけを渡す。',
          '1. 入力　'+prompt,'   期待結果　'+answer,'2. 再試験　'+variant,
          '例ごとに番号、対象版、観測結果、合否を残す。規則変更後は両例を再実行し、以前の成功が崩れたら採用を保留する。'].join('\n\n')
        for(const [k,bytes] of skillFiles(source)){
          mkdirSync(dirname(join(path,k)),{recursive:true})
          const content=k==='SKILL.md'?bytes.toString().replace(/^# .+$/m,heading=>heading+'\n\n'+boundary).trimEnd()+'\n\n'+example+'\n':bytes
          writeFileSync(join(path,k),content,{flag:'wx'})
        }
      }
      const revised=inspectSkill(path)
      assert.equal(revised.name,name)
      assert.notEqual(baseline.bundleHash,revised.bundleHash)
      return fn({key,name,path,baseline,revised})
    })
  }finally{tmp.remove()}
}
if(import.meta.main){
  if(process.argv.length===2)console.log(JSON.stringify(proposals(),null,2))
  else {
    const skill=process.argv[2]
    const out=drafts(({path,name})=>name===skill?readFileSync(join(path,'SKILL.md'),'utf8'):null).find(Boolean)
    if(!out||process.argv.length!==3)throw Error('proposals.mjs [ai-se-NAME]')
    process.stdout.write(out)
  }
}

export function redacted(path){
  const text=blindInput(path).text.replace(/0\.\d+\.0 審査候補。?/g,'').replace(/AI-SE 0\.\d+\.0 /g,'AI-SE ')
  assert.doesNotMatch(text,/審査候補|\d+\.\d+\.\d+/)
  return text
}
export function proposals(){
  const {subjects,marks}=reviews()
  const masked=read(join(root,'masked.json'))
  const scores=group=>[1,2].map(i=>read(join(root,group+i+'.json')))
  const pilot=scores('masked'),previews=scores('preview')
  const codes=[]
  assert.equal(Object.keys(masked).length,9)
  const memo=new Map()
  for(const s of pilot)assert.deepEqual(Object.keys(s).sort(),Object.keys(masked).sort())
  for(const [code,{dir,hash}] of Object.entries(masked)){
    const path=join(base,dir)
    const blindHash=digest(redacted(path))
    assert.equal(blindHash.slice(0,7),code)
    assert.ok(!memo.has(hash))
    const rows=reviewPair(path,hash,...pilot.map(r=>r[code]))
    const original=blindInput(path).lines.find(l=>l.file==='SKILL.md'&&/0\.\d+\.0 審査候補/.test(l.text))
    const raw=totals(rows)
    if(original){
      const version=rows.find(r=>r.id==='H01')
      version.ok=true
      version.reason='版名を隠したため原本の版番号を別途照合。SKILL.md#L'+original.line
    }
    memo.set(hash,{code,blindHash,rows,raw})
  }
  const items=drafts(({key,name,path,baseline,revised})=>{
    const preview=Object.hasOwn(scenarios,key)
    const initialCode=baseline.bundleHash.slice(0,6)
    const prior=Object.values(subjects).find(s=>s.source.startsWith('evidence/')&&s.source.endsWith('/'+name))
    const before=preview?reviewPair(join(base,subjects[initialCode].source),baseline.bundleHash,...marks[initialCode]):memo.get(baseline.bundleHash).rows
    const code=preview?revised.bundleHash.slice(0,6):memo.get(revised.bundleHash).code
    if(preview)codes.push(code)
    const after=preview?reviewPair(path,revised.bundleHash,...previews.map(r=>r[code])):memo.get(revised.bundleHash).rows
    return {name,baseline:baseline.bundleHash,code,bundle:revised.bundleHash,preview,
      blindHash:preview?digest(blindInput(path).text):memo.get(revised.bundleHash).blindHash,
      package:totals(packageChecks(path)),raw:preview?null:memo.get(revised.bundleHash).raw,review:{
        before:totals(before),prior:preview?null:totals(memo.get(prior.bundleHash).rows),after:totals(after),
        regressed:after.filter((r,i)=>before[i].ok===true&&r.ok!==true).map(r=>r.id),
        critical:after.filter(r=>r.critical&&r.ok!==true).map(r=>r.id),
        gaps:after.filter(r=>r.ok!==true).map(r=>r.id),
        notes:(preview?previews:pilot).map(r=>r[code].note),
        rows:after.map(({id,ok,reason})=>({id,ok,reason}))}}
  })
  for(const r of previews)assert.deepEqual(Object.keys(r).sort(),codes.sort())
  const last=join(root,'followup/ai-se-deliverables')
  const hash=inspectSkill(last).bundleHash
  const text=blindInput(last).text.replace('手順版 0.10.1。','手順の版識別子あり。')
  assert.doesNotMatch(text,/審査候補|\d+\.\d+\.\d+/)
  const key=digest(text).slice(0,7)
  const rows=reviewPair(last,hash,...scores('doc').map(r=>r[key]))
  return {scope:'3本の改訂案と12本の検討資料。通常配布版には未反映。',
    publicationApproved:false,items,followup:{name:'ai-se-deliverables',hash,key,
      summary:totals(rows),package:totals(packageChecks(last)),rows:rows.map(({id,ok,reason})=>({id,ok,reason}))}}
}
