import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join,dirname} from 'node:path'
import {spawnSync} from 'node:child_process'
import {expected,candidate,file,sha,pack,decode,extract} from '../audit/package.mjs'

const base=dirname(import.meta.dirname)
const kitName='AI-SE-0.16.3-qualification.zip'
const archive=join(base,kitName)
const index='coverage/inventory.json'
const save=(p,b)=>fs.writeFileSync(p,b,{flag:'wx',mode:0o600})
const scripts={'audit/package.mjs':'c5ae5a037c1d498b2834e6e1fda521ba81f8ef318694c5380f1f3108d765f704'}
function assets(){
  const bytes=file(join(base,index)),list=JSON.parse(bytes)
  assert.ok(bytes.equals(Buffer.from(JSON.stringify(list,null,2)+'\n')))
  assert.deepEqual(Object.keys(list),Object.keys(list).sort())
  assert.ok(!Object.hasOwn(list,'audit/package.mjs'))
  const result=new Map([[index,bytes]])
  for(const [k,hash] of Object.entries({...list,...scripts})){
    assert.ok(Object.hasOwn(scripts,k)||/^coverage\/(?:[a-z0-9-]+\/)*[A-Za-z0-9.-]+\.(?:mjs|json|md|csv|txt)$/.test(k))
    assert.ok(k!==index&&!k.includes('..'))
    const source=join(base,k)
    assert.equal(fs.realpathSync(source),source)
    const data=file(source)
    assert.equal(sha(data),hash,'資料の不一致 '+k)
    result.set(k,data)
  }
  return result
}
function run(){
  assert.equal(process.versions.node.split('.')[0],'24')
  const [mode='report',target,...extra]=process.argv.slice(2)
  assert.ok(['test','report','ledger','gate','pack'].includes(mode)&&!extra.length)
  assert.equal(target!==undefined,mode==='pack')
  const files=assets()
  const raw=file(archive)
  const chain=[
    [kitName,'5760708242d9dd10f5eb08efd3733e7e50023857fe8f9ef5a118c950ed74a791'],
    ['AI-SE-0.16.2-trials.zip','57066f37a5dd3f13dbf3beed8ecac8fe85c99c034bce44e47793fdc0d21ae3a1'],
    ['AI-SE-0.16.1-review.zip','9ff3e9d78ae4db04efe6ce52b5f5b3126339dacceade657efd60c7cae3f3b1b9'],
    [candidate,expected]
  ]
  let payload=raw
  const frozen=new Map()
  for(const [i,[name,hash]] of chain.entries()){
    assert.equal(sha(payload),hash,'原本不一致 '+name)
    if(i===chain.length-1)break
    const layer=decode(payload)
    const next=chain[i+1][0]
    payload=layer.get(next)
    layer.delete(next)
    assert.ok(layer.get('audit/package.mjs').equals(files.get('audit/package.mjs')))
    layer.delete('audit/package.mjs')
    for(const [k,b] of layer){
      assert.ok(!frozen.has(k)&&!files.has(k))
      frozen.set(k,b)
    }
  }
  const entries=decode(payload)
  const box=fs.mkdtempDisposableSync(join(tmpdir(),'候補 再評価-'))
  try{
    const home=fs.realpathSync(box.path),work=join(home,'検証版')
    extract(entries,work)
    for(const [name,bytes] of [...files,...frozen]){
      const p=join(work,name)
      fs.mkdirSync(dirname(p),{recursive:true,mode:0o700})
      save(p,bytes)
    }
    const args=mode==='test'?['--test','--test-reporter=tap',...['register','roles','security','sprint'].map(k=>'coverage/test/'+k+'.test.mjs')]:
      ['coverage/report.mjs',mode]
    const p=spawnSync(process.execPath,args,{cwd:work,timeout:120000,maxBuffer:16*1024*1024,
      env:{PATH:process.env.PATH,HOME:home,USERPROFILE:home,TMPDIR:home,TEMP:home,TMP:home,SystemRoot:process.env.SystemRoot}})
    if(p.status!==0){
      if(mode==='test')process.stderr.write(p.stdout)
      throw Error(p.error?.message??p.stderr.toString().slice(0,800))
    }
    if(mode==='test'){
      const tap=p.stdout.toString()
      for(const name of ['fail','cancelled','skipped','todo'])assert.ok(tap.includes('# '+name+' 0\n'))
      const n=Number(tap.match(/^# pass (\d+)$/m)?.[1])
      assert.ok(n===20&&tap.includes('# tests '+n+'\n'))
      return {passed:n,adopted:false}
    }
    const result=JSON.parse(p.stdout)
    if(mode==='pack'){
      assert.equal(result.publicationApproved,false)
      files.set(kitName,raw)
      const sorted=new Map([...files].sort(([a],[b])=>a<b?-1:1))
      const bytes=pack(sorted)
      assert.deepEqual(decode(bytes),sorted)
      save(target,bytes)
      return {files:files.size,sha256:sha(bytes),publicationApproved:false}
    }
    if(mode==='gate')process.exitCode=2 // Isolated studies have no release authority.
    return result
  }finally{box.remove()}
}
try{
  process.stdout.write(JSON.stringify(run(),null,2)+'\n')
}catch(err){
  process.stderr.write('再試験の検証を終了できません。'+err.message.slice(0,900)+'\n')
  process.exitCode=1
}
