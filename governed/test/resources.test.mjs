import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdtempDisposableSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import test from 'node:test'
import {assess,resources} from '../src/resources.mjs'

const file=name=>fileURLToPath(new URL('../examples/resources/'+name+'.json',import.meta.url))
const fixture=name=>readFileSync(file(name))
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const bytes=value=>Buffer.from(JSON.stringify(value))
const plan=fixture('plan'),sample=fixture('sample'),empty=fixture('empty')
const pin=hash(plan)
const rows=()=>JSON.parse(sample).rows
function measure(trials,planBytes=plan){
  const planHash=hash(planBytes)
  return assess(planBytes,planHash,bytes({planHash,rows:trials}))
}
const fields=['inputTokens','outputTokens','elapsedMs','costMicroYen']
const ids=['N01','N02','N03','N04']
const read=(result,key)=>ids.map(id=>result.metrics[id][key])

test('N01〜04 合成例は入力・出力の中央値、最長時間、総費用が上限と一致。正式受入は保留',()=>{
  const result=assess(plan,pin,sample)
  assert.deepEqual(result.metrics,{
    N01:{key:'inputTokens',operation:'median',limit:800,measured:3,value:800,ok:true},
    N02:{key:'outputTokens',operation:'median',limit:250,measured:3,value:250,ok:true},
    N03:{key:'elapsedMs',operation:'maximum',limit:3000,measured:3,value:3000,ok:true},
    N04:{key:'costMicroYen',operation:'sum',limit:1500000,measured:3,value:'1500000',ok:true}
  })
  assert.equal(result.planHash,pin)
  assert.equal(result.sheetHash,hash(sample))
  assert.deepEqual(result.missingTrials,[])
  assert.equal(result.quality,true)
  assert.equal(result.reviewable,true)
  assert.equal(result.humanAcceptance,'pending')
  assert.equal(result.publicationApproved,false)
})

test('N01〜04 試行順や桁数に依存せず、各指標の1単位超過だけで審査に進めない',()=>{
  const trials=rows().reverse()
  Object.assign(trials[0],{inputTokens:10000,outputTokens:10000})
  trials[2].inputTokens=9
  const atLimit=measure(trials)
  assert.deepEqual(read(atLimit,'value'),[800,250,3000,'1500000'])
  assert.equal(atLimit.reviewable,true)
  for(const [index,field] of fields.entries()){
    const changed=structuredClone(trials)
    const row=field==='costMicroYen'?changed[0]:changed.find(r=>r[field]===atLimit.metrics[ids[index]].limit)
    row[field]++
    const result=measure(changed)
    assert.deepEqual(read(result,'ok'),ids.map((_,i)=>i!==index),field)
    assert.equal(result.reviewable,false)
  }
})

test('N01〜04 空票・試行の不足・単独の欠測はゼロで補完しない',()=>{
  const none=assess(plan,pin,empty)
  assert.deepEqual(none.missingTrials,[1,2,3])
  assert.equal(none.quality,null)
  assert.equal(none.reviewable,false)
  assert.deepEqual(read(none,'measured'),[0,0,0,0])
  for(const key of ['ok','value'])assert.deepEqual(read(none,key),[null,null,null,null])
  const [first,,last]=rows()
  const partial=measure([last,first])
  assert.deepEqual(partial.missingTrials,[2])
  assert.deepEqual(read(partial,'ok'),[null,null,null,null])
  for(const [index,field] of fields.entries()){
    const trials=rows()
    trials[0][field]=null
    const result=measure(trials)
    assert.deepEqual(result.missingTrials,[])
    assert.equal(result.metrics[ids[index]].measured,2)
    assert.equal(result.metrics[ids[index]].value,null)
    assert.deepEqual(read(result,'ok'),ids.map((_,i)=>i===index?null:true))
    assert.equal(result.reviewable,false)
  }
})

test('N01〜04 欠測があっても2回のトークン超過、1回の時間超過、累計予算超過は確定する',()=>{
  const [a,b]=rows()
  Object.assign(a,{inputTokens:801,outputTokens:251,elapsedMs:3001,costMicroYen:1500000})
  Object.assign(b,{inputTokens:801,outputTokens:251,elapsedMs:null,costMicroYen:1})
  assert.deepEqual(read(measure([a]),'ok'),[null,null,false,null])
  const partial=measure([a,b])
  assert.deepEqual(read(partial,'ok'),[false,false,false,false])
  assert.deepEqual(read(partial,'value'),[null,null,null,null])
  assert.equal(partial.reviewable,false)
})

test('N01〜04 上限未合意でも実測集計を残し、ゼロ上限とは区別する',()=>{
  const p=JSON.parse(plan)
  const trials=rows()
  for(const field of fields){
    p.limits[field]=null
    for(const row of trials)row[field]=0
  }
  const unknown=measure(trials,bytes(p))
  assert.deepEqual(read(unknown,'value'),[0,0,0,'0'])
  assert.deepEqual(read(unknown,'ok'),[null,null,null,null])
  assert.equal(unknown.reviewable,false)
  for(const field of fields)p.limits[field]=0
  assert.equal(measure(trials,bytes(p)).reviewable,true)
  assert.deepEqual(read(measure(rows(),bytes(p)),'ok'),[false,false,false,false])
})

test('N04 各回の金額が安全な整数の最大値でも合計を丸めない',()=>{
  const p=JSON.parse(plan)
  p.limits.costMicroYen=Number.MAX_SAFE_INTEGER
  const trials=rows()
  for(const row of trials)row.costMicroYen=Number.MAX_SAFE_INTEGER
  const result=measure(trials,bytes(p))
  assert.equal(result.metrics.N04.value,'27021597764222973')
  assert.equal(result.metrics.N04.ok,false)
  assert.equal(result.reviewable,false)
})

test('N01〜04 品質不合格・未確認は指標が全て上限内でも審査保留。不合格を優先する',()=>{
  const trials=rows()
  for(const [first,last,expected] of [[true,null,null],[true,false,false],[null,false,false]]){
    trials[0].quality=first
    trials[2].quality=last
    const result=measure(trials)
    assert.equal(result.quality,expected)
    assert.deepEqual(read(result,'ok'),[true,true,true,true])
    assert.equal(result.reviewable,false)
    assert.equal(result.publicationApproved,false)
  }
})

test('N01〜04 計画のバイト差、票の参照先違い、7条件のいずれかのずれを拒否',()=>{
  const changed=bytes(JSON.parse(plan))
  assert.throws(()=>assess(changed,pin,sample))
  assert.throws(()=>assess(changed,hash(changed),sample))
  for(const key of ['prompt','bundle','environment','model','permissions','start','meter']){
    const trials=rows()
    trials[2].observed[key]=hash('changed')
    assert.throws(()=>measure(trials),key)
  }
})

test('N01〜04 試行番号・証跡の重複と不正、項目の省略・追加、品質の型違いを拒否',()=>{
  const [first,second,third]=rows()
  for(const patch of [
    {trial:1},{trial:0},{trial:4},{evidence:first.evidence},{evidence:'missing'},
    {quality:1},{inputTokens:undefined},{approved:true}
  ])assert.throws(()=>measure([first,second,{...third,...patch}]))
  assert.throws(()=>measure([first,second,third,first]))
  for(const patch of [{skill:'other'},{schema:'other'},{extra:true},{condition:{}}]){
    assert.throws(()=>measure(rows(),bytes({...JSON.parse(plan),...patch})))
  }
})

test('N01〜04 不正な上限・実測、数値変換で消える小数や負号、別表記の重複キーを拒否',()=>{
  for(const n of [-1,0.5,'0',Number.MAX_SAFE_INTEGER+1]){
    const p=JSON.parse(plan),trials=rows()
    p.limits.elapsedMs=n
    trials[0].elapsedMs=n
    assert.throws(()=>measure(rows(),bytes(p)))
    assert.throws(()=>measure(trials))
  }
  for(const raw of ['-0','1e-999','600.00000000000000001','0,"\\u0069nputTokens":600']){
    const sheet=JSON.stringify(JSON.parse(sample)).replace('"inputTokens":600','"inputTokens":'+raw)
    assert.throws(()=>assess(plan,pin,Buffer.from(sheet)))
  }
})

test('N01〜04 計画や事前資料の指紋を原票に流用できない。指紋の実体や実行は確認しない',()=>{
  const trials=rows()
  for(const evidence of [pin,...Object.values(trials[0].observed)]){
    trials[0].evidence=evidence
    assert.throws(()=>measure(trials))
  }
  trials[0].evidence=hash('synthetic record')
  const result=measure(trials)
  assert.equal(result.reviewable,true)
  assert.equal(result.humanAcceptance,'pending')
  assert.equal(result.publicationApproved,false)
  for(const row of trials){
    assert.ok(!JSON.stringify(result).includes(row.evidence))
    assert.ok(!JSON.stringify(result).includes(row.observed.model))
  }
})

test('N01〜04 欠測位置・順序・未定上限を変えた256通りを各集計の定義と照合',()=>{
  const values=[null,0,1,2]
  for(const limit of values){
    const p=JSON.parse(plan)
    for(const field of fields)p.limits[field]=limit
    const trials=rows()
    for(const a of values)for(const b of values)for(const c of values){
      const counts=[a,b,c]
      trials.forEach((trial,i)=>{for(const field of fields)trial[field]=counts[i]})
      const result=measure(trials,bytes(p))
      const measured=counts.filter(v=>v!==null)
      const complete=measured.length===3
      const overMedian=measured.filter(v=>v>limit).length>=2
      const overTime=measured.some(v=>v>limit)
      const overCost=measured.reduce((a,b)=>a+b,0)>limit
      const expected=[overMedian,overMedian,overTime,overCost].map(over=>
        limit===null?null:over?false:complete?true:null)
      assert.deepEqual(read(result,'ok'),expected)
      assert.equal(result.reviewable,expected.every(v=>v===true))
      if(!complete)assert.deepEqual(read(result,'value'),[null,null,null,null])
    }
  }
})

test('N01〜04 64 KiBは受付、超過・不正UTF-8・壊れた計測票・未知の引数は固定文で拒否',t=>{
  const area=mkdtempDisposableSync(join(tmpdir(),'ai-se-resources-'))
  t.after(()=>area.remove())
  const sheet=join(area.path,'PRIVATE_FILE.json')
  const args=[file('plan'),pin,sheet]
  const error={message:'計画・指紋・計測票を確認してください。'}
  const padded=Buffer.alloc(65536,32)
  sample.copy(padded)
  writeFileSync(sheet,padded)
  assert.equal(resources(args).sheetHash,hash(padded))
  for(const bad of [Buffer.concat([padded,Buffer.of(32)]),Buffer.of(255),Buffer.from('PRIVATE_DATA')]){
    writeFileSync(sheet,bad)
    assert.throws(()=>resources(args),error)
    assert.throws(()=>assess(plan,pin,bad),error)
  }
  for(const bad of ['',' ','--apply','//server/path',area.path]){
    assert.throws(()=>resources([file('plan'),pin,bad]),error)
  }
})

test('N01〜04 CLI は審査可能で0、未完で2、不正入力で1。診断に入力を含めない',()=>{
  const run=(...args)=>spawnSync(process.execPath,['ai-se.mjs','resources',...args],{
    cwd:new URL('../',import.meta.url),encoding:'utf8',timeout:30000
  })
  for(const [name,status] of [['sample',0],['empty',2]]){
    const result=run(file('plan'),pin,file(name))
    assert.ifError(result.error)
    assert.equal(result.status,status)
    assert.equal(result.stderr,'')
    assert.deepEqual(JSON.parse(result.stdout),assess(plan,pin,fixture(name)))
  }
  for(const args of [[],[file('plan'),hash('other'),file('sample')],
    [file('plan'),pin,'PRIVATE_MISSING.json'],[file('plan'),pin,file('sample'),'extra']]){
    const result=run(...args)
    assert.ifError(result.error)
    assert.equal(result.status,1)
    assert.equal(result.stdout,'')
    assert.equal(result.stderr.trim(),'計画・指紋・計測票を確認してください。')
  }
})
