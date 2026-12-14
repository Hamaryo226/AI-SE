import assert from 'node:assert/strict'
import {resolve,join} from 'node:path'
import {readFileSync} from 'node:fs'
import {digest,parseJson} from '../src/policy.mjs'
import {trace} from '../src/trace.mjs'
import {repeat} from '../lab/run.mjs'

const root=resolve(import.meta.dirname,'..')
const at=key=>readFileSync(join(root,key))
const ledger=parseJson(at('evidence/lab-trace.json'))
export const overlay=['MemberApplication.java','Members.vue','contracts.openapi.json','lookup.ts']

export function compareVersions(files){
  const contains=(key,s)=>files.get(key)?.toString().includes(s)===true
  const versions=['lab','lookup']
  return versions.flatMap(ui=>versions.map(api=>{
    const uiKey=ui+'/modern/Members.vue'
    const candidate=contains(uiKey,"from './lookup'")
    assert.notEqual(candidate,contains(uiKey,"fetch('/api/members'"))
    assert.equal(candidate,ui==='lookup')
    const server=api+'/modern/MemberApplication.java'
    const usePost=contains(server,'@PostMapping("/api/members/lookup")')
    assert.notEqual(usePost,contains(server,'@GetMapping("/api/members")'))
    assert.equal(usePost,api==='lookup')
    if(candidate){
      assert.ok(contains('lookup/modern/lookup.ts',"request('/api/members/lookup'"))
      assert.ok(contains('lookup/modern/lookup.ts',"method: 'POST'"))
    }
    if(usePost)assert.equal(parseJson(files.get(api+'/modern/contracts.openapi.json'))
      .paths['/api/members/lookup'].post.operationId,'lookupMember')
    return {ui,api,pathMatch:usePost===candidate,disposition:usePost!==candidate?'incompatible':
      candidate?'integration-pending':'known-collision'}
  }))
}

// File-level change impact is a lower bound. Coupling via field semantics
// and existing consumers outside the ledger requires separate review.
export function scope(){
  const paths=overlay.flatMap(name=>['lookup/modern/'+name,...(name==='lookup.ts'?[]:['lab/modern/'+name])])
  const files=new Map(paths.map(k=>[k,at(k)]))
  const audit=trace(root,ledger)
  const {steps,identicalNonTimingResults}=repeat()
  const saved=parseJson(at('lab/evidence.json'))
  assert.deepEqual(steps,saved.steps)
  assert.equal(identicalNonTimingResults,3)
  assert.equal(audit.total,11)
  assert.equal(audit.coverage,1)
  const changes=overlay.map(name=>{
    const before='lab/modern/'+name,after='lookup/modern/'+name
    const original=files.get(before),replacement=files.get(after)
    assert.ok(replacement.length&&(!original||!original.equals(replacement)))
    return {before:original?{path:before,sha256:digest(original)}:null,
      after:{path:after,sha256:digest(replacement)},relatedTests:audit.byRelated[before]??[]}
  })
  const sprints=ledger.entries.map(row=>{
    const affected=changes.filter(c=>c.relatedTests.includes(row.test)).map(c=>c.after.path)
    return {step:row.step,story:row.story,group:row.group,requirements:row.projectRequirements,
      test:row.test,title:row.title,regression:row.regression,observed:row.evidence,correction:row.correction,
      referenceModel:'reproduced',directFileOverlap:affected,unverified:row.unverified,next:row.handoff,
      candidateIntegration:'not-run',humanAcceptance:'pending'}
  })
  return {changes,compatibility:compareVersions(files),sprints,indirectReview:'lookup/scope.md',
    candidateApproval:'pending'}
}
if(import.meta.main)console.log(JSON.stringify(scope(),null,2))
