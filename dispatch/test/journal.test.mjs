import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync,writeFileSync,renameSync} from 'node:fs'
import {join} from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {live,expected,alter,faults} from '../fixture.mjs'
import {packets,compareDay,dayPlan} from '../day.mjs'
import {temp,worker,report} from '../rehearsal.mjs'
import {start,claim,simulateRefusal,reconcile,status,resume} from '../journal.mjs'

test('DC-01 手計算した明細と法人別候補、現月額を再現。入力順に依存しない',()=>{
  const data=live()
  const before=structuredClone(data)
  const reference=expected()
  const result=compareDay(data,reference)
  assert.deepEqual(data,before)
  for(const records of [data.mapping,data.current,data.legacy])records.reverse()
  assert.deepEqual(dayPlan(data),result)
  const map=packets(result)
  assert.equal(map.size,2)
  assert.deepEqual(map.get('A').lines,['000000010000008499','000012340000001005',
    '123400000000002200','765432109999999999'])
  assert.deepEqual(map.get('B').lines,['000012340000005000','999999990000001100'])
  assert.equal(result.totals.reduce((n,t)=>n+t.yen,0),10000017803)
  for(const group of map.values())assert.ok(group.lines.every(s=>Buffer.byteLength(s)===18))
})

test('DC-02 欠落が旧新両方に及ぶときは独立した日次原票で検出',()=>{
  const data=live()
  data.current.splice(6,1)
  data.mapping.splice(1,1)
  data.legacy.splice(1,1)
  assert.equal(dayPlan(data).rows.length,6)
  assert.throws(()=>compareDay(data,expected()),/SCHEDULE_DIFF/)
  using area=temp()
  assert.throws(()=>start(area.path,()=>data),/SCHEDULE_DIFF/)
  assert.deepEqual(readdirSync(area.path),[])
})

test('DC-03 対応ありの旧料金改変、追加行と欠落、異なる世代・日付・切替状態を検出',()=>{
  const extra={tenant:'A',branch:'01',contract:'K0008',fee:101,id:'000011110000'}
  for(const change of [
    d=>{d.legacy[0].fee++},d=>{d.generation++},d=>{d.generation='3'},d=>{d.generation=0},
    d=>{d.day='2026-02-29'},d=>{d.day='2026-12-15'},d=>{d.mode='LEGACY'},
    d=>d.current.push(extra),d=>d.current.shift(),d=>d.mapping.pop(),d=>{d.current[3].fee=1.25}
  ]){
    using area=temp()
    const now=live()
    start(area.path,live)
    change(now)
    assert.throws(()=>claim(area.path,'B',()=>now))
    assert.deepEqual(readdirSync(area.path),['frozen.json'])
  }
})

test('DC-04 20故障を4時点で検出。4か所で子プロセスを終了し記録を再現',()=>{
  const saved=JSON.parse(readFileSync(new URL('../evidence/recovery.json',import.meta.url)))
  assert.equal(new Set(faults.map(f=>f.id)).size,20)
  assert.equal(faults.length,20)
  assert.deepEqual(report(),saved)
})

test('DC-05 受領記録を送信側へ反映するだけの復旧は、新たなマスター異常と分離',()=>{
  using area=temp()
  const dir=area.path
  start(dir,live)
  claim(dir,'A',live).receive()
  const sample=()=>alter(faults[0])
  assert.throws(()=>resume(dir,sample))
  assert.equal(status(dir).received,4)
  assert.equal(reconcile(dir,'A',1).phase,'SENT')
  const keys=readdirSync(dir).sort()
  assert.equal(reconcile(dir,'A',1).phase,'SENT')
  assert.throws(()=>claim(dir,'A',live),/NOT_ELIGIBLE/)
  assert.throws(()=>claim(dir,'B',sample))
  assert.throws(()=>simulateRefusal(dir,'A',1),/NOT_UNKNOWN/)
  assert.deepEqual(readdirSync(dir).sort(),keys)
})

test('DC-06 結果不明は再送不可。非受領確定後に古い試行が遅着しても採用しない',()=>{
  using area=temp()
  const dir=area.path
  start(dir,live)
  const delayed=claim(dir,'A',live)
  assert.throws(()=>reconcile(dir,'A',1),/NO_RECEIPT/)
  assert.throws(()=>simulateRefusal(dir,'A',2),/NOT_UNKNOWN/)
  assert.throws(()=>claim(dir,'A',live,'reviewed-simulation'),/NOT_ELIGIBLE/)
  simulateRefusal(dir,'A',1)
  assert.throws(()=>claim(dir,'A',live),/NOT_ELIGIBLE/)
  const retry=claim(dir,'A',live,'reviewed-simulation')
  assert.throws(()=>delayed.receive(),/STALE_ATTEMPT/)
  assert.throws(()=>simulateRefusal(dir,'A',1),/NOT_UNKNOWN/)
  assert.equal(retry.receive().phase,'ACCEPTED')
  assert.throws(()=>retry.receive(),/CLOSED/)
  assert.throws(()=>reconcile(dir,'A',1),/NO_RECEIPT/)
  assert.equal(reconcile(dir,'A',2).phase,'SENT')
  assert.equal(status(dir).received,4)
})

test('DC-07 再試行も未受領なら自動継続しない。対象外の法人・操作を拒否',()=>{
  using area=temp()
  const dir=area.path
  start(dir,live)
  assert.throws(()=>claim(dir,'C',live),/BAD_TENANT/)
  assert.throws(()=>claim(dir,'A',live,'forced'),/INVALID_ACTION/)
  claim(dir,'B',live)
  simulateRefusal(dir,'B',1)
  claim(dir,'B',live,'reviewed-simulation')
  assert.equal(simulateRefusal(dir,'B',2).phase,'EXHAUSTED')
  assert.throws(()=>claim(dir,'B',live,'reviewed-simulation'),/NOT_ELIGIBLE/)
  assert.equal(status(dir).received,0)
})

test('DC-08 途中までの書込、応答の取り違え、不明の残骸があれば再作成しない',()=>{
  for(const target of ['frozen.json','A-1-intent.json','A-1-outcome.json','A-1-ack.json','other']){
    using area=temp()
    const dir=area.path
    start(dir,live)
    claim(dir,'A',live).receive()
    reconcile(dir,'A',1)
    const path=join(dir,target)
    writeFileSync(path,'{"day":')
    assert.throws(()=>start(dir,live),/NOT_EMPTY/)
    assert.throws(()=>resume(dir,live),/DAMAGED|ORPHAN/)
    assert.throws(()=>claim(dir,'B',live),/DAMAGED|ORPHAN/)
    assert.equal(readFileSync(path,'utf8'),'{"day":')
  }
  using area=temp()
  start(area.path,live)
  claim(area.path,'A',live).receive()
  claim(area.path,'B',live)
  renameSync(join(area.path,'A-1-outcome.json'),join(area.path,'B-1-outcome.json'))
  assert.throws(()=>status(area.path),/DAMAGED/)
})

test('DC-09 同時に起動した8プロセスのうち1つだけが同一法人分を受領する',async()=>{
  using area=temp()
  start(area.path,live)
  const jobs=Array.from({length:8},()=>promisify(execFile)(process.execPath,
    [worker,'race',area.path],{timeout:30000}))
  const completed=await Promise.allSettled(jobs)
  const phases=completed.map(task=>{
    if(task.status==='rejected')throw task.reason
    return task.value.stdout.trim()
  })
  assert.equal(phases.filter(p=>p==='ACCEPTED').length,1)
  assert.equal(phases.filter(p=>p==='STOPPED').length,7)
  assert.equal(status(area.path).received,4)
})

test('DC-10 異なる凍結の同法人・同日の受領を拒否する',()=>{
  using a=temp(),b=temp()
  start(a.path,live)
  start(b.path,live)
  claim(a.path,'A',live).receive()
  claim(b.path,'A',live)
  for(const name of ['A-1-outcome.json','A-1-receiver.json']){
    writeFileSync(join(b.path,name),readFileSync(join(a.path,name)),{flag:'wx'})
    assert.throws(()=>resume(b.path,live),/DAMAGED_RECORD/)
    assert.throws(()=>reconcile(b.path,'A',1),/DAMAGED_RECORD/)
  }
})

test('DC-11 同じ場所での新しい訓練に古い処理を持ち越さない',()=>{
  using a=temp(),b=temp()
  start(a.path,live)
  const stale=claim(a.path,'A',live)
  simulateRefusal(a.path,'A',1)
  for(const key of readdirSync(a.path))renameSync(join(a.path,key),join(b.path,key))
  start(a.path,live)
  claim(a.path,'A',live)
  assert.throws(()=>stale.receive(),/STALE_RUN/)
  assert.equal(status(a.path).received,0)
})

test('DC-12 明細照合中に別法人の記録が破損しても受領しない',()=>{
  using a=temp()
  start(a.path,live)
  claim(a.path,'B',live)
  let reads=0
  const ticket=claim(a.path,'A',()=>{
    if(++reads===2)writeFileSync(join(a.path,'B-1-outcome.json'),'{',{flag:'wx'})
    return live()
  })
  assert.throws(()=>ticket.receive(),/DAMAGED_RECORD/)
  assert.deepEqual(readdirSync(a.path).filter(k=>k.startsWith('A-')),['A-1-intent.json'])
})

test('DC-13 送信側の控えを失っても受信側から復元し、受信側だけが消えた場合は停止',()=>{
  for(const lost of ['receiver','outcome']){
    using a=temp(),backup=temp()
    start(a.path,live)
    claim(a.path,'A',live).receive()
    const key='A-1-'+lost+'.json'
    renameSync(join(a.path,key),join(backup.path,key))
    assert.throws(()=>simulateRefusal(a.path,'A',1),/NOT_UNKNOWN|CONFLICTING_RECEIPT/)
    if(lost==='receiver'){
      assert.throws(()=>reconcile(a.path,'A',1),/CONFLICTING_RECEIPT/)
      assert.throws(()=>claim(a.path,'A',live),/CONFLICTING_RECEIPT/)
    }else{
      assert.equal(status(a.path).rows[0].phase,'ACCEPTED')
      assert.equal(reconcile(a.path,'A',1).phase,'SENT')
      assert.deepEqual(readFileSync(join(a.path,key)),readFileSync(join(backup.path,key)))
    }
  }
})
