import assert from 'node:assert/strict'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtempDisposableSync,writeFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {openCandidate,extract,compareTree,candidate,sha,file,pack,decode} from './package.mjs'
import {trace} from './trace.mjs'
import {assess} from './gates.mjs'
import {impact} from './impact.mjs'
import {quality} from './quality.mjs'
import {recovery} from './recovery.mjs'
import {exercise} from './lock-fix.mjs'
import {repeat} from './regression.mjs'
import {lineage} from './lineage.mjs'
import {remediation} from './remediation.mjs'

const kit=import.meta.dirname
const source=join(kit,'..',candidate)
const json=value=>JSON.stringify(value,null,2)+'\n'
const inventory='inventory.json'
const rules=/^(?:[a-z0-9-]+\.mjs|[A-Za-z0-9-]+\.md|test\/[a-z0-9-]+\.test\.mjs|evidence\/[a-z0-9-]+\.json)$/
export function materials(){
  const bytes=file(join(kit,inventory))
  const digests=JSON.parse(bytes)
  const result=new Map([['audit/'+inventory,bytes]])
  for(const [key,digest] of Object.entries(digests)){
    assert.match(key,rules)
    const data=file(join(kit,key))
    assert.equal(sha(data),digest,'監査資料の版不一致 '+key)
    result.set('audit/'+key,data)
  }
  return result
}

export function inspect(entries,assets){
  const saved=name=>JSON.parse(assets.get('audit/evidence/'+name+'.json'))
  const regression=saved('regression')
  const history=saved('lineage')
  assert.equal(history.sharedEvidence,186)
  assert.deepEqual(Object.fromEntries(history.versions.map(v=>[v.version,v.sha256])),
    JSON.parse(entries.get('evidence/runtime-v15/upgrade.json')).archives)
  const links=trace(entries,regression)
  assert.deepEqual(links,saved('trace'))
  const proofs={regression,trace:links,impact:saved('impact'),quality:saved('quality'),
    recovery:saved('recovery'),fix:saved('lock-fix')}
  assert.deepEqual(remediation(entries,proofs.quality),saved('remediation'))
  const result=assess(entries,proofs)
  assert.deepEqual(result,saved('decision'))
  return {proofs,result}
}

async function run(){
  assert.equal(process.versions.node.split('.')[0],'24')
  const [cmd='inspect',arg,...extra]=process.argv.slice(2)
  assert.ok(!extra.length&&['inspect','gate','retest','test','pack'].includes(cmd))
  assert.ok(!arg||cmd==='retest'||cmd==='pack')
  const assets=materials()
  const {entries}=openCandidate(source)
  const {proofs,result}=inspect(entries,assets)
  if(cmd==='gate'||cmd==='inspect'){
    if(cmd==='gate'&&(result.status!=='人間の確認待ち'||result.humanAcceptance!=='承認済み'))process.exitCode=2
    return result
  }
  if(cmd==='pack'){
    assert.ok(arg)
    const archive=file(source)
    assert.equal(sha(archive),result.sha256)
    assets.set(candidate,archive)
    const sorted=new Map([...assets].sort(([a],[b])=>a<b?-1:1))
    const bytes=pack(sorted)
    assert.deepEqual(decode(bytes),sorted)
    writeFileSync(arg,bytes,{flag:'wx',mode:0o600})
    return {files:sorted.size,sha256:sha(bytes),candidate:result.sha256,status:result.status}
  }
  const temp=mkdtempDisposableSync(join(tmpdir(),'AI-SE 監査-'))
  try{
    const root=join(temp.path,'監査 対象')
    extract(entries,root)
    if(cmd==='test'){
      const specs=[...assets.keys()].filter(k=>k.endsWith('.test.mjs')).map(k=>join(kit,'..',k))
      assert.ok(specs.length>0)
      const p=spawnSync(process.execPath,['--test','--test-reporter=tap',...specs],{
        cwd:root,env:{PATH:process.env.PATH,HOME:temp.path,USERPROFILE:temp.path,
          TEMP:temp.path,TMP:temp.path,TMPDIR:temp.path,SystemRoot:process.env.SystemRoot,AI_SE_TARGET:root},
        timeout:180000,encoding:'utf8',maxBuffer:4*1024*1024})
      const status=Number(p.stdout?.match(/^# pass (\d+)$/m)?.[1])
      if(p.status!==0||!(status>0)||/^# (?:fail|cancelled|skipped|todo) [1-9]/m.test(p.stdout)){
        console.error(p.stdout?.split('\n').filter(s=>s.startsWith('not ok ')).join('\n'))
        throw Error('監査回帰不一致')
      }
      compareTree(entries,root)
      return {suiteFiles:specs.length,passed:status,productAccepted:false}
    }
    assert.deepEqual(impact(root),proofs.impact)
    assert.deepEqual(quality(root),proofs.quality)
    assert.deepEqual(exercise(root),proofs.fix)
    const reviewed=await recovery(root,arg?resolve(arg):undefined)
    if(arg)assert.deepEqual(lineage(entries,resolve(arg)),JSON.parse(assets.get('audit/evidence/lineage.json')))
    assert.deepEqual(reviewed,{...proofs.recovery,platform:process.platform,priorZips:arg?proofs.recovery.priorZips:null})
    compareTree(entries,root)
    const actual=repeat(source)
    assert.deepEqual(actual,{...proofs.regression,environment:actual.environment})
    return {target:actual.target,environment:actual.environment,localTrials:actual.rounds,
      pairedOutputs:Object.keys(actual.replayed).length,portfolio:actual.portfolio,
      priorZips:reviewed.priorZips,lockCandidate:proofs.fix.blocked,rebuilt:actual.rebuilt,
      status:result.status,humanAcceptance:result.humanAcceptance}
  }finally{temp.remove()}
}
if(import.meta.main)try{
  process.stdout.write(json(await run()))
}catch(e){
  console.error('監査を完了できません。固定版、対象ファイルと実行環境を確認してください。')
  console.error(e.code??'ERROR',String(e.message).split('\n')[0].slice(0,140))
  process.exitCode=1
}
