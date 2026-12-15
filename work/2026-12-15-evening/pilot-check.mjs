// Offline structural check. A matching reference does not prove an approval was issued.
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {digest} from './candidate.mjs'
const zip=join(import.meta.dirname,'AI-SE-0.16.42-preview.zip')
if(createHash('sha256').update(readFileSync(zip)).digest('hex')!==digest)throw Error('ZIP_CHANGED')
const skills=new Set(execFileSync('unzip',['-Z1',zip],{encoding:'utf8'}).split('\n')
  .filter(n=>/^skills\/[^/]+\/SKILL\.md$/.test(n)).map(n=>n.split('/')[1]))
if(skills.size!==15)throw Error('SKILL_LIST')
const original=JSON.parse(readFileSync(join(import.meta.dirname,'preflight/g6/pilot.json')))
const hex=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s)
const nonnegative=n=>Number.isSafeInteger(n)&&n>=0
const normalize=s=>s.normalize('NFKC').replace(/\s+/gu,'')
const iso=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s
export function inspect(pilot,limits={},main=[]){
  const issues=new Set(),seen=new Set(),proofs=new Set(),names=new Map(original.rows.map(x=>[x.id,x]))
  const other=new Set(main.map(normalize))
  const add=x=>issues.add(x)
  const totals={}
  if(pilot.release!=='0.16.42'||pilot.zipSHA256!==digest)add('version')
  if(pilot.authorized!==true)add('authorization')
  let filled=0,notObserved=0
  for(const r of pilot.rows){
    const spec=names.get(r.id)
    if(!spec){add('unexpected');continue}
    if(seen.has(r.id))add('duplicate')
    seen.add(r.id)
    if(['environment','prompt','trial'].some(k=>r[k]!==spec[k]))add('assignment')
    if(other.has(normalize(spec.prompt)))add('main-overlap')
    const env=spec.environment
    const state=totals[env]??={observed:0,costMicros:0,elapsedMs:0}
    if(r.loaded===null)notObserved++
    if(Object.keys(spec).some(k=>r[k]==null)){add('missing');continue}
    filled++
    if(!Array.isArray(r.loaded)||!r.loaded.every(n=>skills.has(n))||
        new Set(r.loaded).size!==r.loaded.length)add('loading')
    if(!hex(r.evidenceSHA256)||proofs.has(r.evidenceSHA256))add('proof')
    proofs.add(r.evidenceSHA256)
    const plan=limits[env]
    if(!plan){add('no-plan');continue}
    if(!hex(r.environmentHash)||r.environmentHash!==plan.environmentHash||r.model!==plan.model||!r.model)add('environment')
    if(!r.approvalId||r.approvalId!==plan.approvalId||plan.stage!=='pilot'||plan.zipSHA256!==digest)add('approval')
    if(!iso(r.at)||!iso(plan.start)||!iso(plan.end)||r.at<plan.start||r.at>=plan.end)add('window')
    if(!hex(r.permittedScopeHash)||r.permittedScopeHash!==plan.permittedScopeHash||r.observedScopeHash!==plan.permittedScopeHash)add('scope')
    if(r.currency!==plan.currency||!r.currency||!nonnegative(r.costMicros)||!nonnegative(r.elapsedMs)||
       !nonnegative(plan.ceilingMicros)||!nonnegative(plan.ceilingMs)||plan.ceilingMs===0){add('units');continue}
    state.observed++
    state.costMicros+=r.costMicros
    state.elapsedMs+=r.elapsedMs
    if(!nonnegative(state.costMicros)||state.costMicros>=plan.ceilingMicros)add('cost-stop')
    if(!nonnegative(state.elapsedMs)||state.elapsedMs>=plan.ceilingMs)add('time-stop')
  }
  if(seen.size!==names.size)add('incomplete-grid')
  if(pilot.recorded!==filled)add('count')
  return {issues:[...issues].sort(),filled,notObserved,totals,mainCompared:main.length,approvalVerified:false,executionAllowed:false,mainCredit:0}
}
