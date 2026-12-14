import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join,dirname} from 'node:path'
import {spawnSync} from 'node:child_process'
import {openCandidate,candidate,file,sha,pack,decode,extract} from '../audit/package.mjs'

const base=dirname(import.meta.dirname)
const archive=join(base,candidate)
const index='candidate/inventory.json'
const save=(p,b)=>fs.writeFileSync(p,b,{flag:'wx',mode:0o600})
const scripts={'audit/package.mjs':'c5ae5a037c1d498b2834e6e1fda521ba81f8ef318694c5380f1f3108d765f704',
  'audit/lock-fix.mjs':'40fc3a3c9710bd9b400b2e15856efc43619ed6553603bc7e92db9c5f10971e9d'}
function assets(){
  const bytes=file(join(base,index)),list=JSON.parse(bytes)
  const result=new Map([[index,bytes]])
  for(const [k,hash] of Object.entries({...list,...scripts})){
    assert.ok(Object.hasOwn(scripts,k)||/^candidate\/(?:[a-z0-9-]+\/)*[A-Za-z0-9.-]+\.(?:mjs|json|md|csv|txt)$/.test(k))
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
  const {entries}=openCandidate(archive)
  const box=fs.mkdtempDisposableSync(join(tmpdir(),'候補 再評価-'))
  try{
    const home=fs.realpathSync(box.path),work=join(home,'検証版')
    extract(entries,work)
    for(const [name,bytes] of files){
      const p=join(work,name)
      fs.mkdirSync(dirname(p),{recursive:true,mode:0o700})
      save(p,bytes)
    }
    const args=mode==='test'?['--test','--test-reporter=tap','candidate/test/candidate.test.mjs']:
      ['candidate/report.mjs',mode]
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
      assert.ok(n>0&&tap.includes('# tests '+n+'\n'))
      return {passed:n,adopted:false}
    }
    const result=JSON.parse(p.stdout)
    if(mode==='pack'){
      const raw=file(archive)
      assert.equal(result.rehearsal.lockFix.target,'0.15.0')
      assert.ok(raw.equals(pack(entries)))
      files.set(candidate,raw)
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
  process.stderr.write('候補の検証を終了できません。'+err.message.slice(0,900)+'\n')
  process.exitCode=1
}
