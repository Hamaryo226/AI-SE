import fs from 'node:fs'
import assert from 'node:assert/strict'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {decode,extract,pack,file,sha,candidate} from '../audit/package.mjs'
import {table} from './table.mjs'

const root=dirname(import.meta.dirname)
const pinned={
  'AI-SE-0.16.30-ascent.zip':'b934e5df6d31696cf8814cbc3b9859b5926e86225449d41a44dd57dc631e0ce5',
  'audit/package.mjs':'c5ae5a037c1d498b2834e6e1fda521ba81f8ef318694c5380f1f3108d765f704'
}
const evidence='horizon/evidence/'
const load=k=>{
  const p=join(root,k)
  assert.equal(fs.realpathSync(p),p)
  return file(p)
}
const json=v=>Buffer.from(JSON.stringify(v,null,2)+'\n')
function source(){
  const entries=new Map()
  for(const [k,digest] of Object.entries(pinned)){
    const b=load(k)
    assert.equal(sha(b),digest,k)
    entries.set(k,b)
  }
  for(const dir of ['horizon','horizon/test']){
    for(const entry of fs.readdirSync(join(root,dir),{withFileTypes:true})){
      const k=dir+'/'+entry.name
      if(entry.isDirectory()&&['horizon/evidence','horizon/test'].includes(k))continue
      assert.ok(entry.isFile()&&/^([a-z-]+(\.test)?\.mjs|README\.md)$/.test(entry.name),k)
      entries.set(k,load(k))
    }
  }
  return entries
}
function save(dir,k,b){
  const path=join(dir,k)
  fs.mkdirSync(dirname(path),{recursive:true})
  fs.writeFileSync(path,b,{flag:'wx',mode:0o600})
}
function restore(entries,dir){
  const prior=decode(entries.get('AI-SE-0.16.30-ascent.zip'))
  const chain=['26-reassess','22-appraisal','10-recheck','4-coverage','3-qualification','2-trials','1-review']
  let part=prior
  const extra=new Map()
  for(const name of chain){
    part=decode(part.get('AI-SE-0.16.'+name+'.zip'))
    assert.deepEqual(part.get('audit/package.mjs'),entries.get('audit/package.mjs'))
    for(const [k,b] of part)if(k!=='audit/package.mjs'&&/^(coverage|qualification|trials|candidate|audit)\//.test(k)){
      assert.ok(!extra.has(k))
      extra.set(k,b)
    }
  }
  const original=part.get(candidate)
  extract(decode(original),dir)
  save(dir,candidate,original)
  for(const [k,b] of extra)save(dir,k,b)
  for(const [k,b] of decode(prior.get('AI-SE-0.16.29-preview.zip')))save(dir,'summit/'+k,b)
  for(const [k,b] of prior)if(k.startsWith('ascent/')||k==='audit/package.mjs')save(dir,k,b)
  for(const [k,b] of entries)if(k.startsWith('horizon/'))save(dir,k,b)
}
function execute(){
  const [mode='check',dest,...args]=process.argv.slice(2)
  assert.ok(!args.length&&['check','pack','report'].includes(mode)&&(mode==='pack')===Boolean(dest))
  const entries=source()
  using temp=fs.mkdtempDisposableSync(join(tmpdir(),'AI-SE 全体-'))
  const home=fs.realpathSync(temp.path),dir=join(home,'集計')
  restore(entries,dir)
  const run=(...args)=>{
    const r=spawnSync(process.execPath,args,{cwd:dir,encoding:'utf8',timeout:180000,maxBuffer:16*1024*1024,
      env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,HOME:home,USERPROFILE:home,TMP:home,TEMP:home,TMPDIR:home}})
    if(r.status!==0)throw Error(r.error?.message||r.stderr.slice(0,1400)||r.stdout.match(/not ok [\s\S]{1,1400}/)?.[0]||r.stdout.slice(-750))
    return r.stdout
  }
  const result=JSON.parse(run('horizon/ledger.mjs'))
  save(dir,'computed.json',json(result))
  const tests=[...entries.keys()].filter(k=>k.endsWith('.test.mjs')).sort()
  assert.ok(tests.length)
  const passes=[]
  for(let i=0;i<3;i++){
    const text=run('--test','--test-reporter=tap',...tests)
    const lines=text.split(/\r?\n/).filter(s=>/^ok \d+ - /.test(s))
    assert.ok(lines.length&&!lines.some(s=>/# (SKIP|TODO)/.test(s)))
    for(const field of ['tests','pass','fail','cancelled','skipped','todo']){
      const actual=Number(text.match(new RegExp('^# '+field+' (\\d+)$','m'))?.[1])
      assert.equal(actual,['tests','pass'].includes(field)?lines.length:0)
    }
    passes.push({count:lines.length,fingerprint:sha(Buffer.from(lines.join('\n')))})
    assert.deepEqual(passes[0],passes.at(-1))
  }
  const raw=file(join(dir,evidence+'observations.json'))
  assert.equal(result.summary.measurements,sha(Buffer.from(JSON.stringify(JSON.parse(raw)))))
  const manifest=Object.fromEntries([...entries].map(([k,b])=>[k,sha(b)]).sort(([a],[b])=>a<b?-1:1))
  const summary={audit:'0.16.31',subject:'0.16.29',manifest,passes,...result.summary}
  const outputs={'observations.json':raw,'results.json':json(summary),'ledger.json':json(result.rows),'ledger.csv':Buffer.from(table(result))}
  assert.deepEqual(entries,source())
  for(const [name,b] of Object.entries(outputs)){
    const k=evidence+name
    if(mode==='report')save(root,k,b)
    else assert.ok(load(k).equals(b),k+' 再実行不一致')
    entries.set(k,b)
  }
  if(mode==='pack'){
    const zip=pack(new Map([...entries].sort(([a],[b])=>a<b?-1:1)))
    assert.deepEqual(decode(zip),entries)
    fs.writeFileSync(dest,zip,{flag:'wx',mode:0o600})
    console.log(JSON.stringify({sha256:sha(zip),files:entries.size}))
  }
  console.log(JSON.stringify({total:summary.total,passes,nonSkill:summary.nonSkill,publicationApproved:false}))
}
execute()
