// Verify frozen archives before executing the preview in a disposable workspace.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join,dirname,resolve} from 'node:path'
import {spawnSync} from 'node:child_process'
import {file,pack,decode,sha} from '../audit/package.mjs'

const root=dirname(import.meta.dirname)
const current='AI-SE-0.16.15-preview.zip'
const script='audit/package.mjs'
const pinned={
  [current]:'804fad74ef6509cf436e3a6375ff5fee7ecefead1e0acbfe801e437b2eb38bcd',
  [script]:'c5ae5a037c1d498b2834e6e1fda521ba81f8ef318694c5380f1f3108d765f704'
}
const inventory='comparison/inventory.json',proof='comparison/evidence/results.json'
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
  visit('comparison')
  assert.deepEqual(actual.sort(),Object.keys(index))
  assert.equal(new Set(actual.map(k=>k.toLowerCase())).size,actual.length)
  files.set(inventory,raw)
  for(const [k,h] of Object.entries(index)){
    assert.match(k,/^comparison\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.(?:mjs|test\.mjs|md|json|sha256)$/i)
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
  fs.mkdirSync(dir,{mode:0o700})
  for(const [k,b] of decode(entries.get(current)))save(dir,'verified/'+k,b)
  for(const [k,b] of entries)if(k.startsWith('comparison/')||k===script)save(dir,k,b)
}
function run(){
  const [action='check',dest,...rest]=process.argv.slice(2)
  assert.ok(!rest.length&&['report','check','pack','source'].includes(action)&&(['source','pack'].includes(action))===!!dest)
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
  const results=JSON.parse(exec('comparison/report.mjs'))
  assert.equal(results.verifiedPackets,43)
  if(action==='source'){
    const full=JSON.parse(exec('comparison/report.mjs',resolve(dest)))
    assert.deepEqual(full,{...results,verifiedPackets:50})
  }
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
  const report={audit:'0.16.16',subject:'0.16.15',pinned,inventory:sha(entries.get(inventory)),passes,...results}
  const serial=Buffer.from(JSON.stringify(report,null,2)+'\n')
  if(action==='report')return process.stdout.write(serial)
  assert.ok(serial.equals(load(proof)),'再計算結果に差異')
  if(action==='source'){
    console.log(JSON.stringify({verifiedPackets:50,equalResults:true,publicationApproved:false}))
  }else if(action==='pack'){
    entries.set(proof,serial)
    const zip=pack(new Map([...entries].sort(([a],[b])=>a<b?-1:1)))
    assert.deepEqual(decode(zip),entries)
    fs.writeFileSync(dest,zip,{flag:'wx',mode:0o600})
    console.log(JSON.stringify({sha256:sha(zip),files:entries.size}))
  }else console.log(JSON.stringify({passes,summary:report.summary,publicationApproved:false}))
}
run()
