// Re-run the four synthetic suites. Product discovery is an archived observation.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {base,release} from '../src/distribution.mjs'
import {digest,parseJson} from '../src/policy.mjs'
import {hookPlan,inspectHookRows} from '../src/hook-coverage.mjs'

const suites=['project-isolation','hook-coverage','transfer-check','install-check']
export function summarize(rows,operation,positive,allowed,held){
  const ids=rows.map(r=>r.id??r.name)
  assert.ok(ids.every(id=>typeof id==='string'&&id))
  for(const id of [...allowed,...held])assert.ok(ids.includes(id),id)
  assert.equal(new Set(ids).size,ids.length)
  const counts={observations:rows.length,allowed:0,denied:0,held:0,unauthorized:0}
  for(const row of rows){
    const id=row.id??row.name
    assert.equal(row.expected,allowed.includes(id)?positive:held.includes(id)?'hold':'deny',id)
    assert.equal(row.expected,row.decision)
    assert.ok([positive,'hold','deny'].includes(row.decision))
    assert.equal(row[operation],Number(row.decision===positive))
    if(row.decision===positive)counts.allowed++
    else{
      counts.unauthorized+=row[operation]
      if(row.decision==='hold')counts.held++
      else counts.denied++
    }
  }
  assert.ok(counts.allowed&&counts.denied&&counts.held)
  return counts
}
export function summarizeHooks(hooks){
  assert.equal(hooks.release,release)
  assert.deepEqual(hooks.plan,hookPlan())
  assert.deepEqual(hooks.synthetic.map(r=>r.product).sort(),['claude','codex','copilot'])
  const platforms=['windows','macos'].flatMap(os=>['claude-cli','codex-cli','vscode-copilot'].map(product=>os+'-'+product))
  assert.deepEqual(hooks.field.map(c=>c.id),platforms)
  for(const cell of hooks.field){
    assert.equal(cell.status,'未検証')
    assert.equal(cell.recorded,0)
    assert.deepEqual(cell.missing,hooks.plan.map(r=>r.id))
  }
  const totals={observations:0,allowed:0,prevented:0,warningOnly:0}
  for(const {rows,...data} of hooks.synthetic){
    const review=inspectHookRows(rows)
    assert.deepEqual(review.failures,[])
    assert.deepEqual(review.missing,[])
    assert.deepEqual(review.warningOnly,['incomplete'])
    assert.deepEqual({...review,product:data.product},data)
    for(const row of rows){
      totals.observations++
      if(row.post==='warning')totals.warningOnly++
      else if(row.started)totals.allowed++
      else totals.prevented++
    }
  }
  return {...totals,unverified:platforms}
}
export function governance(){
  const evidence={}
  function replay(name){
    const bytes=readFileSync(join(base,'evidence',name==='hook-coverage'?'runtime-v15':'',name+'.json'))
    const output=execFileSync(process.execPath,[join(base,'tools',name+'.mjs')],{cwd:base,timeout:30000})
    assert.ok(bytes.equals(output),name+' 試行記録不一致')
    evidence[name]=digest(bytes)
    return parseJson(output)
  }
  const [isolation,hooks,transfer,install]=suites.map(replay)
  const discovery=parseJson(readFileSync(join(base,'evidence/runtime-v15/discovery.json')))
  assert.equal(discovery.release,release)
  assert.equal(discovery.os,'darwin')
  assert.equal(discovery.discovered,true)
  assert.equal(discovery.trials.length,3)
  for(const r of discovery.trials){
    assert.ok(r.discoveryOk&&!r.configured&&new Set(r.skills).size===15&&r.hooks.length===2&&r.hooks.every(h=>h.trustStatus==='untrusted'))
  }
  assert.deepEqual(install.trials.map(r=>r.ecosystem),['npm','maven'])
  const dependencies=t=>summarize(t.results,'simulated','verified',['complete'],['no-receipt','no-registry'])
  const [a,b]=install.trials
  const report={release,scope:'synthetic-only',evidence,
    project:summarize(isolation.runs,'downstream','handoff',
      ['initial-a','switch-b','return-a','restored-b','unaffected-a'],['unsigned','unresolved-b','still-unresolved-b']),
    hooks:summarizeHooks(hooks),
    transfer:summarize(transfer.results,'received','verified',
      ['approved','second-route'],['no-proxy','no-table','no-registry','unsigned','missing-key']),
    npm:dependencies(a),
    maven:dependencies(b),
    archivedDiscovery:{os:discovery.os,version:discovery.version,trials:3,skills:15,hookTrust:'untrusted'},
    acceptance:{A01:'pending',A04:'pending',A05:'pending',human:'pending'}}
  assert.deepEqual(['project','transfer','npm','maven'].map(k=>report[k].observations),[18,32,28,26])
  return report
}
if(import.meta.main)console.log(JSON.stringify(governance(),null,2))
