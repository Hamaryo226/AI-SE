import assert from 'node:assert/strict'
import test from 'node:test'
import {reopen,replay} from '../reopen.mjs'
import {read,digest} from '../../impact/src/policy.mjs'

const file=name=>read(new URL('../example/'+name+'.json',import.meta.url))
const plan=file('plan')
const now=file('S3')
const first=now.answers[0]
function decide(answers){
  return reopen(plan,{...now,answers})
}
test('同じ案件内の回答IDは版が異なっても照会が未登録でも再利用できない',()=>{
  for(const changes of [{base:'0'.repeat(64)},{issue:'Q99'}]){
    assert.throws(()=>decide([first,{...first,...changes}]))
    assert.throws(()=>decide([{...first,...changes},first]))
  }
})

function record(value){
  const bytes=Buffer.from(typeof value==='string'?value:JSON.stringify(value))
  return {bytes,pin:digest(bytes)}
}
const baseline=record(plan)
const entry=file('S1')
const next=file('S2')
test('全時点を照合し、保留が変化しても中断時の区分と権限を維持',()=>{
  const result=replay([baseline,record(entry),record(next),record(now)])
  const {stages}=result
  assert.deepEqual(stages.map(s=>s.rows.filter(x=>x.inspect).map(x=>x.id)),[
    ['A01','A08'],['A01','A02','A03','A08'],['A01','A03','A08']
  ])
  for(const stage of stages){
    assert.equal(stage.execute,false)
    assert.equal(stage.approvalTransferred,false)
    assert.equal(stage.humanAcceptance,'pending')
    assert.equal(stage.rows.find(r=>r.id==='A03').category,'未調査')
    assert.equal(stage.excluded.version,1)
  }
  assert.deepEqual(stages[2].register.map(r=>r.chain),[['R01'],['R05','R09'],['R03','R06'],['R04','R07','R08']])
  assert.deepEqual(stages[1].rows[6].conflicts,['A04','A06'])
  assert.deepEqual(stages[1].rows[6].issues,['Q4'])
  assert.deepEqual(stages[2].rows[6].conflicts,['A05'])
  assert.deepEqual(stages[2].rows[6].issues,['Q2'])
})
test('時点をまたぐ撤回の欠落や過去の修正は最新票の指紋を取り直しても止める',()=>{
  for(const change of [
    x=>x.answers.splice(6),
    x=>x.answers.splice(6,1),
    x=>x.answers[6].state='closed',
    x=>x.answers.reverse(),
    x=>x.answers[1].owner='changed',
    x=>x.answers[1].base='f'.repeat(64)
  ]){
    const latest=structuredClone(now)
    change(latest)
    assert.throws(()=>replay([baseline,record(next),record(latest)]))
  }
  const ordered=structuredClone(now)
  ordered.answers=ordered.answers.map(row=>Object.fromEntries(Object.entries(row).reverse()))
  assert.deepEqual(replay([baseline,record(next),record(ordered)]).stages[1].rows,decide(now.answers).rows)
})
test('1票しかなくても外部で保持した指紋との不一致を拒否する',()=>{
  const changed=record({...now,answers:now.answers.slice(0,-1)})
  assert.throws(()=>replay([baseline,{...changed,pin:record(now).pin}]))
  assert.throws(()=>replay([{...baseline,pin:'0'.repeat(64)},record(now)]))
  assert.throws(()=>replay([baseline]))
  assert.throws(()=>replay([baseline,record('{"story":"OTHER",'+JSON.stringify(now).slice(1))]))
  assert.throws(()=>replay([baseline,record({...now,story:'OTHER'})]))
})
test('別案件、別ストーリーと別版の回答から保留を解除せず、対象外の値を出力しない',()=>{
  const result=decide([{...first,project:'FOREIGN'},{...first,story:'OTHER'},
    {...first,base:'f'.repeat(64)},{...first,issue:'UNKNOWN',id:'R88'}])
  assert.deepEqual(result.excluded,{scope:2,version:1,issue:1})
  assert.equal(result.rows[0].inspect,false)
  assert.doesNotMatch(JSON.stringify(result),/FOREIGN|OTHER|UNKNOWN|R88/)
})
test('照会の対象、条件、照会先の相違は既に解消した起点も確認待ちに戻す',()=>{
  for(const fields of [{owner:'unknown'},{target:'A08'},{condition:'C99'}]){
    const result=decide([first,{...first,...fields,id:'R55',replaces:first.id}])
    assert.equal(result.register[0].reason,'mismatch')
    assert.equal(result.rows[0].inspect,false)
    assert.equal(result.rows[7].inspect,true)
  }
})
test('疑わしい履歴は列の並べ替えで補わず、枝分かれ、二重初報、別起点や別版の参照を保留',()=>{
  const second={...first,id:'R20',replaces:first.id}
  for(const answers of [
    [first,second,{...second,id:'R21'}],
    [first,{...second,replaces:null}],
    [first,{...second,replaces:'R20'}],
    [now.answers[2],{...second,replaces:'R03'}],
    [now.answers[1],{...second,replaces:'R02'}],
    [second,{...first,replaces:'R20'}]
  ]){
    const result=decide(answers)
    assert.equal(result.register[0].reason,'discontinuous')
    assert.equal(result.register[0].head,null)
    assert.equal(result.rows[0].inspect,false)
    assert.equal(result.rows[7].inspect,true)
  }
})

test('初報から再承認までの受信順24通りのうち正しい順だけを採用',()=>{
  function* arrange(list){
    if(!list.length)yield []
    for(const n of list)for(const rest of arrange(list.filter(x=>x!==n)))yield [n,...rest]
  }
  let n=0
  for(const order of arrange([0,1,2,3])){
    const answers=order.map(i=>({...first,id:'R'+i,replaces:i?'R'+(i-1):null,state:i%2?'closed':'open'}))
    const r=decide(answers)
    assert.equal(r.rows[0].inspect,order.join('')==='0123')
    n++
  }
  assert.equal(n,24)
})
test('長い一方向の依存を末尾まで追い、他の系列へ波及させない',()=>{
  const items=Array.from({length:10000},(_,i)=>({...plan.items[0],id:'I'+i,needs:i?['I'+(i-1)]:[]}))
  items.push(plan.items.at(-1))
  const current=items.map(({category,...row})=>({...row,outcome:'known'}))
  const result=reopen({...plan,items,issues:[{...plan.issues[0],target:'I0'}]},{...now,current,answers:[]})
  assert.equal(result.rows.filter(r=>r.inspect).length,1)
  assert.deepEqual(result.rows.find(r=>r.id==='I9999').issues,['Q1'])
})
