import assert from 'node:assert/strict'
import {dirname,join} from 'node:path'
import {decode,file,sha} from '../audit/package.mjs'

const base=dirname(import.meta.dirname)
const zip=file(join(base,'AI-SE-0.16.33-roster.zip'))
assert.equal(sha(zip),'9267cd83ae68b5708c76d4fdb8b9453d8e930a95203dd7310cfa798b593ee68e')
const prior=decode(zip)
const old=JSON.parse(prior.get('roster/results.json'))
const ledger=JSON.parse(prior.get('roster/ledger.json'))
const hash=o=>sha(JSON.stringify(o))
assert.equal(hash(ledger),old.summary.ledgerHash)
const statuses=values=>values.includes(false)?false:values.every(v=>v===true)?true:null
const ids=(prefix,start,end)=>Array.from({length:end-start+1},(_,i)=>prefix+'-'+String(i+start).padStart(3,'0'))
const rec=ids('REC',45,48)
const history=['ROLE-013','LINK-001']
const required={
  security:ids('SEC',1,65),
  roles:['ROLE-013',...ids('ROLE',26,29),...ids('LINK',1,8)],
  recovery:rec,
  sprint:[...ids('REC',1,12),...ids('REC',18,44),...ids('SPR',1,70)],
  delivery:ledger.filter(r=>r.area==='delivery'&&r.ok===true).map(r=>r.id)
}
export function recoveryRows(report){
  const versions=[...Array.from({length:15},(_,i)=>'0.'+(i+1)+'.0'),...[5,9,11,14,15,17,19,25,29,35].map(n=>'0.16.'+n)]
  assert.deepEqual(Object.keys(report.archives),versions)
  assert.equal(report.release,versions.at(-1))
  assert.equal(report.productExecution,false)
  assert.deepEqual(report.tests.map(t=>t.products),Array.from({length:7},(_,i)=>['codex','claude','copilot'].filter((_,j)=>(i+1)&(1<<j))))
  const sequence=versions.flatMap((v,i)=>[[i?'update':'install',v],...([14,23,24].includes(i)?[['rollback',versions[i-1]],['rollback',v]]:[])])
  sequence.push(['uninstall',null])
  for(const trial of report.tests){
    assert.equal(trial.results.length,32)
    const payloads=new Map()
    for(const [i,r] of trial.results.entries()){
      assert.deepEqual([r.op,r.version],sequence[i])
      assert.equal(r.filesMatch,!!r.version)
      assert.equal(r.previous,r.version&&i?sequence[i-1][1]:null)
      assert.match(r.payload,/^[a-f0-9]{64}$/)
      if(r.version)assert.match(r.ledger,/^[a-f0-9]{64}$/)
      else assert.equal(r.ledger,null)
      if(r.op==='rollback')assert.equal(r.payload,payloads.get(r.version))
      else payloads.set(r.version,r.payload)
    }
    assert.notEqual(trial.results[25].payload,trial.results[26].payload)
    assert.equal(trial.originalRestored,true)
    assert.match(trial.original,/^[a-f0-9]{64}$/)
    assert.equal(trial.restored,trial.original)
    assert.equal(trial.results.at(-1).payload,trial.original)
  }
  const methods=['25版を順番に適用し、各段階で版・控え・配置・台帳を確認。',
    '0.15から0.14、0.16.29から0.16.25、0.16.35から0.16.29に復帰し、台帳以外の内容も更新時と照合。',
    '各復帰後に0.15、0.16.29、0.16.35に再復帰し、更新時の配置と照合。',
    '解除後に利用者設定3点と原稿を全ファイルの指紋で確認。']
  return rec.map((id,i)=>({id,ok:true,method:'7構成の一時領域で'+methods[i],evidence:{
    records:'chain/recovery.json#/tests',indices:[sequence.flatMap(([op],i)=>['install','update'].includes(op)?[i]:[]),[15,26,29],[16,27,30],[31]][i]}}))
}
export function update(suites){
  const rows=structuredClone(ledger),fresh=new Map(),touched=new Set()
  for(const [key,expected] of Object.entries(required)){
    const {rows:observations}=suites[key]
    assert.deepEqual(observations.map(o=>o.id).sort(),expected.toSorted(),key)
    for(const [i,o] of observations.entries()){
      assert.ok([true,false,null].includes(o.ok)&&o.method?.trim()&&o.evidence&&Object.keys(o.evidence).length)
      assert.ok(!fresh.has(o.id),o.id)
      if(['SEC-053','SEC-056'].includes(o.id))assert.notEqual(o.ok,true)
      fresh.set(o.id,{...o,ref:'chain/observations.json#/'+key+'/rows/'+i})
    }
  }
  function apply(r){
    const obs=fresh.get(r.id)
    r.replay='前回までの記録'
    if(!obs)return
    assert.ok(!touched.has(r.id))
    touched.add(r.id)
    const extra=history.includes(r.id)
    const priorRefs=extra?r.refs.filter(v=>v.startsWith('roster/results.json#/desk/')):[]
    if(extra)assert.ok(priorRefs.length)
    const desk=r.id==='ROLE-013'?old.desk.results[12].ok:old.desk.recipient
    r.ok=extra?statuses([desk,obs.ok]):obs.ok
    r.refs=[...priorRefs,obs.ref]
    r.scope=(extra?'旧版の机上審査の記録を併用。':'')+obs.method
    r.source=extra?'机上回答と再実行':'合成再試験'
    r.replay=extra?'一部再実行':'今回再実行'
  }
  for(const r of rows){
    apply(r)
    if(!r.also)continue
    r.primaryResult=r.ok
    for(const sub of r.also)apply(sub.row)
    r.ok=statuses([r.primaryResult,...r.also.map(e=>e.row.ok)])
    if(r.also.some(e=>e.row.replay!==r.replay))r.replay='一部再実行'
  }
  assert.deepEqual(touched,new Set(fresh.keys()))
  const {total,group}=structuredClone(old.summary)
  for(const g of [total,...group]){
    const sample=g.key?rows.filter(r=>r.area===g.key):rows
    assert.equal(sample.length,g.designed)
    for(const [k,v] of [['pass',true],['fail',false],['pending',null]])g[k]=sample.filter(r=>r.ok===v).length
    g.replay=Object.fromEntries(['今回再実行','一部再実行','前回までの記録'].map(k=>[k,sample.filter(r=>r.replay===k).length]))
    assert.equal(g.designed,Object.values(g.replay).reduce((a,b)=>a+b))
  }
  const changes=rows.flatMap(({id,ok},i)=>ledger[i].ok===ok?[]:[{id,previous:ledger[i].ok,current:ok}])
  const summary={total,group,previous:old.summary.ledgerHash,ledgerHash:hash(rows),changes,
    pending:rows.filter(r=>r.ok===null).map(r=>r.id),failed:rows.filter(r=>r.ok===false).map(r=>r.id)}
  return {summary,rows}
}
