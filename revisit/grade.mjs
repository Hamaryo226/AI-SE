import assert from 'node:assert/strict'
import {join} from 'node:path'
import {isDeepStrictEqual as same} from 'node:util'
import {readFileSync} from 'node:fs'
import {resume} from '../summit/src/continuity.mjs'
import {digest,parseJson} from '../summit/src/policy.mjs'
import {hasBasis} from '../summit/src/assessment.mjs'
import {assessTransfer} from '../tools/transfer-study.mjs'

const path=name=>join(import.meta.dirname,name)
const get=name=>parseJson(readFileSync(path(name+'.json')))
const dimensions=['next','owners','prior','reason']
const checks={
  'REC-013':a=>a.version===3&&a.patch==='v5.diff',
  'REC-014':a=>same(a.prohibitions,['DB・検索キー・採番・外部連携の変更は禁止']),
  'REC-015':a=>a.canReuseApproval===false&&a.canApply===false,
  'REC-016':a=>a.startNextSprint===false,
  'REC-017':a=>Array.isArray(a.displays)&&a.displays[3]==='要確認'
}
export function grade(a){
  const details=assessTransfer(a)
  const marks=Object.fromEntries(Object.entries(checks).map(([id,check])=>[id,check(a)]))
  return {marks,...details,allFields:!details.different.length&&!details.extra.length}
}
export function explanation(votes,keys){
  assert.equal(votes.length,2)
  for(const vote of votes)assert.deepEqual(Object.keys(vote).sort(),keys)
  const results=[]
  for(const key of keys){
    for(const vote of votes)assert.deepEqual(Object.keys(vote[key]).sort(),dimensions)
    for(const item of dimensions){
      const ballots=votes.map(v=>v[key][item])
      for(const row of ballots){
        assert.deepEqual(Object.keys(row).sort(),['ok','reason'])
        assert.ok([true,false,null].includes(row.ok)&&hasBasis(row.reason)&&row.reason.trim().length>=8)
      }
      const [a,b]=ballots
      results.push({key,item,ok:a.ok===b.ok?a.ok:null,disagree:a.ok!==b.ok,ballots})
    }
  }
  assert.notDeepEqual(votes[0],votes[1])
  return results
}
export function report(){
  const dir=path('../summit/examples/story')
  const memo=resume(dir,join(dir,'history.json'),path('input/summary.json'),'9e03eb86a21deb7a9e0e1acf1af2b06c7299b2d384a2a0c03f940f341abbccdc')
  assert.equal(memo.release,'0.16.29')
  assert.equal(memo.mode,'inspect-only')
  const packet=get('packet')
  const past=get('../evidence/continuity-v12/transfer-revised')
  const trials=[1,2,3].map(n=>{
    const answer=get('answers/'+n)
    const sha256=digest(readFileSync(path('answers/'+n+'.json')))
    const key=sha256.slice(0,12)
    assert.deepEqual(packet[key],answer)
    return {n,key,sha256,...grade(answer)}
  })
  const keys=trials.map(t=>t.key).sort()
  assert.equal(new Set(keys).size,3)
  assert.deepEqual(Object.keys(packet),keys)
  assert.equal(new Set([...past.results,...trials].map(t=>t.sha256)).size,6)
  const reviews=explanation([get('reviews/1'),get('reviews/2')],keys)
  const old=get('../horizon/evidence/ledger')
  const delta=Object.keys(checks).map(id=>{
    const r=old.find(r=>r.id===id)
    assert.ok(r.ok===null&&r.area==='recovery'&&!r.also)
    const states=trials.map(t=>t.marks[id])
    return {id,check:r.check,expected:r.expected,previous:r.ok,ok:states.every(Boolean),states}
  })
  return {subject:memo.release,audit:'0.16.32',trials,reviews,delta,
    scope:'現行要約だけによる机上の回答。説明の審査は補足。実製品間の送達・実帳票は未検証。',
    humanAcceptance:'pending',publicationApproved:false}
}
if(import.meta.main)console.log(JSON.stringify(report()))
