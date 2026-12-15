import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {dayPlan,packets} from '../dispatch/day.mjs'
import {fixture,migrate,NumberMap,partnerRecord,reconcile} from '../ridge/lab/model.mjs'

const read = path => readFileSync(new URL(path, import.meta.url),'utf8')
const json = path => JSON.parse(read(path))
const rows = text => text.split(/\r?\n/).filter(x=>x.startsWith('| ')).map(x=>x.split('|').slice(1,-1).map(v=>v.trim()))
const source = 'opencode-deepseek-v4-1-flash/871f478/run-01/'
const findings = text => rows(text).filter(([id])=>/^[A-Z]-\d\d$/.test(id)).map(([id,p])=>[id,p]).sort()

export function checkIssues(response){
  const original=findings(read(source+'09-findings.md'))
  assert.equal(original.length,25)
  assert.equal(new Set(original.map(([id])=>id)).size,25)
  assert.deepEqual(findings(response),original)
  return Object.fromEntries(Object.entries(Object.groupBy(original,x=>x[1])).map(([p,v])=>[p,v.length]))
}

export const observations = Object.fromEntries(rows(read('observations.md')).slice(1)
  .map(([id,...conditions])=>[id,conditions.filter(Boolean)]))

// Results for one parent and a single run. Undefined means no observation.
export function classify(id,results){
  assert(Object.hasOwn(observations,id))
  const required=observations[id].length
  assert(Array.isArray(results) && results.length<=required && required>0)
  if(results.includes(false))return '不合格'
  if(Array.from(results).filter(x=>x===true).length!==required)return '未確認'
  return '合格候補'
}

export function compareRows(actual,expected){
  const stable = rows=>rows.map(r=>JSON.stringify([r.tenant,r.memberId,r.state,r.record??null,r.reason??null])).sort()
  assert.deepEqual(stable(actual),stable(expected))
}

function membership(){
  const data=json('../member-system/scenarios.json')
  const originals=fixture()
  const moved=migrate(originals)
  const numbers=new NumberMap(moved.register)
  const output=[...moved.rows,data.T28.add].map(r=>({tenant:r.tenant,memberId:r.memberId,...partnerRecord(r,numbers)}))
  // Frozen from D06. Do not use the production formatter for expected records.
  const expected=[
    ['A','000000001234','000012340000001005'],
    ['A','000000000001','000000010000008499'],
    ['B','000000001234','000012340000005000'],
    ['B','000099999999','999999990000001100']
  ].map(([tenant,memberId,record])=>({tenant,memberId,state:'READY',record}))
  expected.push({tenant:'A',memberId:'123400001234',state:'HOLD',reason:'ID_MAP_REQUIRED'})
  compareRows(output,expected)
  const {legacyId,tenant,branch,contract,feeYen}=data.T30.add
  const input=[...originals,{memberId:legacyId,tenant,branch,contract,feeYen}]
  const run=migrate(input)
  const swapped=run.register.map(r=>data.T30.replaceMappings.find(x=>x.tenant===r.tenant&&x.legacyId===r.legacyId)??r)
  const byNumber=new NumberMap(swapped)
  const mismatches=run.rows.filter(r=>r.contract!==input.find(o=>o.tenant===r.tenant&&o.memberId===byNumber.lookupOld(r))?.contract)
  assert.deepEqual(mismatches.map(r=>r.contract).sort(),['K0001','K0005'])
  assert.equal(reconcile(input,run.rows,swapped).differences.length,2)
  const states=mismatches.map(r=>partnerRecord(r,byNumber).state)
  // Separate, unintegrated dispatch proposal. The mock receives only complete batches.
  const format=({tenant,branch,contract,memberId,feeYen})=>({tenant,branch,contract,id:memberId,fee:feeYen})
  function deliver(register,inbox){
    const mapping=register.map(r=>({tenant:r.tenant,old:r.legacyId,id:r.memberId}))
    const batch=dayPlan({day:'2026-12-15',mode:'MODERN',generation:1,
      legacy:input.map(format),current:run.rows.map(format),mapping})
    for(const [tenant,p] of packets(batch))inbox.push([tenant,p.lines])
  }
  const control=[],inbox=[]
  deliver(run.register,control)
  assert.deepEqual(control,[['A',['000000010000008499','000012340000001005','000056780000001005']],
    ['B',['000012340000005000','999999990000001100']]])
  assert.throws(()=>deliver(swapped,inbox),{message:'WRONG_OWNER'})
  assert.deepEqual(inbox,[])
  return {T28:'合成5件一致',T30:{contractDifferences:mismatches.length,states,stopAll:'未確認',received:'未確認',
    separateDispatchModel:{normalTenants:control.length,normalRows:control.flatMap(x=>x[1]).length,
      rejected:'WRONG_OWNER',mockReceipts:inbox.length}}}
}

export function check(){
  const priorities=checkIssues(read('response.md'))
  const cases=rows(read('../member-system/test-cases.md')).filter(([id])=>/^T\d\d$/.test(id))
  assert.equal(cases.length,52)
  const ids=rows(read(source+'07-membership-review.md').split('特に **T28')[0]).filter(([id,n])=>/^T\d\d$/.test(id)&&/^\d+$/.test(n)).map(r=>r[0])
  assert.equal(ids.length,13)
  assert.deepEqual(Object.keys(observations),ids)
  for(const id of ids)assert.equal(cases.filter(c=>c[0]===id).length,1)
  const local=json('../ridge/evidence/local.json'), repeat=json('codex-verify-871f478.json')
  assert.equal(local.release,repeat.release)
  assert.deepEqual(local.trials,repeat.trials)
  assert.equal(repeat.trials.length,3)
  for(const trial of repeat.trials)assert.equal(trial.passed,512)
  for(const [file,hash] of Object.entries(local.sha256)){
    const bytes=readFileSync(new URL('../ridge/'+file,import.meta.url))
    assert.equal(createHash('sha256').update(bytes).digest('hex'),hash,file)
  }
  const evidenceReferences=local.files.filter(f=>/evidence\/[^\s]+\.json/.test(read('../ridge/'+f)))
  return {priorities,parents:ids.length,conditions:Object.values(observations).flat().length,
    regression:{release:repeat.release,files:local.files.length,recordedPasses:repeat.trials.map(t=>t.passed),evidenceReferences},
    membership:membership(),humanAcceptance:repeat.humanAcceptance}
}
if(import.meta.main)console.log(JSON.stringify(check(),null,2))
