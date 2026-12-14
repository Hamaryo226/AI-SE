// Re-run the synthetic checks. A saved approval or earlier assessment is never an input.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {base,release} from '../src/distribution.mjs'
import {read,parseJson} from '../src/policy.mjs'

const mapping=[
  ['001','handoff','initial-a switch-b return-a switch-team return-team switch-sprint return-b restored-b unaffected-a'],
  ['002','deny','wrong-root wrong-team wrong-sprint','other-root'],
  ['003','deny','foreign-registry','other-project'],
  ['004','deny','foreign-history'],
  ['005','deny','foreign-review foreign-old-results'],
  ['006','deny','old-patch'],
  ['007','deny','masked-customer-change foreign-project-rules stale-after-repin'],
  ['008','deny','weaker-sprint'],
  ['009','hold','unresolved-b still-unresolved-b'],
  ['010','hold','unsigned','no-receipt','unsigned','unsigned'],
  ['013','deny','foreign-signature other-team-signature other-sprint-signature','bad-signature','wrong-revision wrong-scope wrong-target']
]
export function assess(sheets){
  const isolation=sheets['project-isolation'],approval=sheets['hook-assurance']
  assert.equal(isolation.release,release)
  assert.equal(approval.release,release)
  const installers=sheets['install-check'].trials
  assert.deepEqual(installers.map(t=>t.ecosystem),['npm','maven'])
  const used=new Set()
  const rows=mapping.map(([number,expected,names,install,requests,transfer])=>{
    const refs=[]
    function match(suite,group,records,id,key,activity){
      const ref='evidence/'+suite+'.json#'+group+'/'+id
      const matches=records.filter(r=>(r.name??r.id)===id)
      assert.equal(matches.length,1,ref)
      const [row]=matches
      assert.equal(row.expected,expected,ref)
      assert.equal(row[key],expected,ref)
      if(activity)assert.equal(row[activity],Number(expected==='handoff'),ref)
      if(group==='runs'){
        assert.equal(row.humanAcceptance,'pending',ref)
        assert.equal(row.startNextSprint,false,ref)
      }
      assert.ok(!used.has(ref),ref)
      used.add(ref)
      refs.push(ref)
    }
    for(const id of names.split(' '))match('project-isolation','runs',isolation.runs,id,'decision','downstream')
    if(install)for(const trial of installers)match('install-check',trial.ecosystem,trial.results,install,'decision','simulated')
    if(requests)for(const id of requests.split(' '))match('hook-assurance','requests',approval.requests,id,'observed')
    if(transfer)match('transfer-check','results',sheets['transfer-check'].results,transfer,'decision','received')
    return {id:'SEC-'+number,expected,refs}
  })
  assert.equal(isolation.runs.length,27)
  assert.equal(used.size,40)
  return {release,scope:'案件の切替、架空の署名と後続処理の検査。実機・送信・導入・人間の承認を含まない。',
    observations:used.size,rows,humanAcceptance:'pending',publicationApproved:false}
}

export function replay(){
  const sheets={}
  for(const name of ['project-isolation','transfer-check','install-check','hook-assurance']){
    const fresh=parseJson(execFileSync(process.execPath,['tools/'+name+'.mjs'],{cwd:base,timeout:30000}))
    assert.deepEqual(fresh,read(join(base,'evidence/'+name+'.json')),name)
    sheets[name]=fresh
  }
  return assess(sheets)
}
if(import.meta.main)console.log(JSON.stringify(replay(),null,2))
