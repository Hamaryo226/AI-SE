// Verify frozen archives before executing either version in a disposable workspace.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join,dirname} from 'node:path'
import {spawnSync} from 'node:child_process'
import {file,pack,decode,sha,extract} from '../audit/package.mjs'

const root=dirname(import.meta.dirname)
const current='AI-SE-0.16.9-preview.zip',archive='AI-SE-0.16.4-coverage.zip'
const script='audit/package.mjs'
const pinned={
  [current]:'b500e13741d8064903879994f391992d27924ad1fa4e333533645374ef59adea',
  [archive]:'5ffcb0ba4f789f5110d755141cc77750e8647522a98dc5096deff7c71ef37496',
  [script]:'c5ae5a037c1d498b2834e6e1fda521ba81f8ef318694c5380f1f3108d765f704'
}
const inventory='recheck/inventory.json',proof='recheck/evidence/results.json'
function load(key){
  const path=join(root,key)
  assert.equal(fs.realpathSync(path),path)
  return file(path)
}
function sources(){
  const files=new Map()
  for(const [k,h] of Object.entries(pinned)){
    const b=load(k)
    assert.equal(sha(b),h,k)
    files.set(k,b)
  }
  const raw=load(inventory),index=JSON.parse(raw)
  assert.equal(raw.toString(),JSON.stringify(index,null,2)+'\n')
  const actual=[]
  function visit(folder){
    for(const e of fs.readdirSync(join(root,folder),{withFileTypes:true})){
      const key=folder+'/'+e.name
      if(e.isDirectory())visit(key)
      else {
        assert.ok(e.isFile(),key)
        if(key!==inventory&&key!==proof)actual.push(key)
      }
    }
  }
  visit('recheck')
  assert.deepEqual(actual.sort(),Object.keys(index))
  assert.equal(new Set(actual.map(k=>k.toLowerCase())).size,actual.length)
  files.set(inventory,raw)
  for(const [k,h] of Object.entries(index)){
    assert.match(k,/^recheck\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.(?:mjs|test\.mjs|md|json|txt)$/i)
    assert.ok(!files.has(k)&&k!==proof)
    const b=load(k)
    assert.equal(sha(b),h,k)
    files.set(k,b)
  }
  return files
}
function save(root,name,b){
  const path=join(root,name)
  fs.mkdirSync(dirname(path),{recursive:true,mode:0o700})
  fs.writeFileSync(path,b,{flag:'wx',mode:0o600})
}
function restore(entries,dir){
  let layer=entries.get(archive)
  const extras=new Map()
  for(const suffix of ['3-qualification','2-trials','1-review','legacy']){
    const name=suffix==='legacy'?'AI-SE-0.15.0-preview.zip':'AI-SE-0.16.'+suffix+'.zip'
    const material=decode(layer)
    assert.deepEqual(material.get(script),entries.get(script))
    layer=material.get(name)
    assert.ok(layer)
    for(const [k,b] of material)if(k!==name&&k!==script){
      assert.ok(!extras.has(k))
      extras.set(k,b)
    }
  }
  extract(decode(layer),dir)
  for(const [k,b] of extras)save(dir,k,b)
  for(const [k,b] of decode(entries.get(current)))save(dir,'integrated/'+k,b)
  for(const [k,b] of entries)if(k.startsWith('recheck/')||k===script)save(dir,k,b)
}
function run(){
  const [action='check',dest,...rest]=process.argv.slice(2)
  assert.ok(!rest.length&&['report','check','pack'].includes(action)&&(action==='pack')===!!dest)
  const entries=sources()
  using area=fs.mkdtempDisposableSync(join(tmpdir(),'AI-SE 独立照合-'))
  const home=fs.realpathSync(area.path),dir=join(home,'監査')
  restore(entries,dir)
  function exec(...args){
    const p=spawnSync(process.execPath,args,{cwd:dir,encoding:'utf8',timeout:180000,maxBuffer:16*1024*1024,
      env:{PATH:process.env.PATH,HOME:home,USERPROFILE:home,TMPDIR:home,TEMP:home,TMP:home,SystemRoot:process.env.SystemRoot}})
    if(p.status!==0)throw Error(p.error?.message||p.stderr.slice(0,950)||p.stdout.slice(-1100))
    return p.stdout
  }
  const results=JSON.parse(exec('recheck/ledger.mjs'))
  save(dir,'computed.json',JSON.stringify(results))
  const tests=[...entries.keys()].filter(k=>k.endsWith('.test.mjs')).sort()
  assert.ok(tests.length)
  const passes=[]
  for(let i=0;i<3;i++){
    const text=exec('--test','--test-reporter=tap',...tests)
    const lines=text.split(/\r?\n/).filter(s=>/^ok \d+ - /.test(s))
    for(const f of ['tests','pass','fail','cancelled','skipped','todo'])
      assert.equal(Number(text.match(new RegExp('^# '+f+' (\\d+)$','m'))?.[1]),['pass','tests'].includes(f)?lines.length:0)
    assert.ok(lines.length>0)
    passes.push({count:lines.length,fingerprint:sha(Buffer.from(lines.join('\n')))})
    assert.deepEqual(passes[0],passes.at(-1))
  }
  assert.deepEqual(sources(),entries)
  const report={audit:'0.16.10',subject:'0.16.9',pinned,inventory:sha(entries.get(inventory)),passes,...results}
  const serial=Buffer.from(JSON.stringify(report,null,2)+'\n')
  if(action==='report')return process.stdout.write(serial)
  assert.ok(serial.equals(load(proof)),'再計算結果に差異')
  if(action==='pack'){
    entries.set(proof,serial)
    const zip=pack(new Map([...entries].sort(([a],[b])=>a<b?-1:1)))
    assert.deepEqual(decode(zip),entries)
    fs.writeFileSync(dest,zip,{flag:'wx',mode:0o600})
    console.log(JSON.stringify({sha256:sha(zip),files:entries.size}))
  }else console.log(JSON.stringify({passes,summary:report.summary,publicationApproved:false}))
}
run()
