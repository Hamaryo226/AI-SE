import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const candidate = read('../db/operations.sql')
const previous = read('../../lab/db/operations.sql')
const java = read('../modern/PartnerBatch.java')
const extract = read('../sql.md').split('```sql\n')[1].split('\n```')[0].replaceAll('aise_lab.', '')
const oracle = JSON.parse(read('../oracle.json'))
const {day, generation, rows} = oracle

// Only the SELECT bodies from trusted project views enter the statement.
// PostgreSQL's lpad is substituted exclusively in the existing lab views.
function view(file, name) {
  const parts = file.split('CREATE VIEW aise_lab.' + name + ' AS\n')
  assert.equal(parts.length, 2, name)
  const sql = parts[1].split(';')[0].replaceAll('aise_lab.', '')
  assert.match(sql, /^(SELECT|WITH)\s/)
  return sql
}
function pad(sql, alias) {
  const call = new RegExp('lpad\\(' + alias + "\\.fee_yen::text, *10, *'0'\\)")
  assert.match(sql, call)
  return sql.replace(call, "printf('%010d'," + alias + '.fee_yen)')
}
const views = {
  partner_queue: pad(view(read('../../lab/db/target.sql'), 'partner_queue'), 'm'),
  parity_issues: pad(view(candidate, 'parity_issues'), 'a'),
  prior_candidates: view(previous, 'dispatch_candidates'),
  ...Object.fromEntries(['partner_generation','partner_source','partner_checked_schedule','partner_matched_days','dispatch_candidates']
    .map(name => [name, view(candidate, name)]))
}

function fixture() {
  const {legacy,current,mapping} = JSON.parse(read('../../lookup/cases.json'))
  const oldFees={K0001:1005,K0002:8499,K0003:5000,K0004:1100,K0005:2200,K0006:3100}
  return {
    legacy, current, mapping,
    cutover: [{singleton:1, mode:'MODERN', generation}],
    runs: [{business_day:day, generation, expected_count:rows.length}],
    schedule: rows.map(({id,fee,old,...rest}) => ({business_day:day,generation,member_id:id,fee_yen:fee,
      legacy_fee_yen:old===null?null:oldFees[rest.contract],...rest})),
    frozen: rows.map(({id,fee,old,...rest}) => ({business_day:day, member_id:id, fee_yen:fee,
      legacy_fee_yen: old===null ? null : legacy.find(a => a.contract===rest.contract).fee, ...rest}))
  }
}

function select(data, sql, ...args) {
  const bind = []
  function table(name, fields, items) {
    const tuples = items.map(row => '(' + Object.values(fields).map(key => {
      bind.push(row[key])
      return '?'
    }).join(',') + ')')
    const body = tuples.length ? 'VALUES ' + tuples.join(',') :
      'SELECT ' + Object.keys(fields).map(() => 'NULL').join(',') + ' WHERE 0'
    return name + '(' + Object.keys(fields).join(',') + ') AS (' + body + ')'
  }
  const member = {tenant:'tenant',branch:'branch',member_id:'id',contract:'contract',fee_yen:'fee'}
  const fields = keys => Object.fromEntries(keys.split(' ').map(k => [k,k]))
  const cte = [
    table('member_v1',member,data.legacy),
    table('member_v2',member,data.current),
    table('member_mapping',{tenant:'tenant',legacy_id:'old',member_id:'id'},data.mapping),
    table('cutover',fields('singleton mode generation'),data.cutover),
    table('partner_expected',fields('business_day generation tenant member_id branch contract fee_yen legacy_fee_yen state payload'),data.schedule),
    table('partner_run',fields('business_day generation expected_count'),data.runs),
    table('partner_outbox',fields('business_day tenant member_id branch contract fee_yen legacy_fee_yen state payload'),data.frozen),
    ...Object.entries(views).map(([name,body]) => name + ' AS (' + body + ')')
  ]
  const query = 'WITH ' + cte.join(',\n') + '\n' + sql
  assert.match(sql, /^SELECT /)
  assert.doesNotMatch(query, /;|\b(ATTACH|DETACH|CREATE|DROP|ALTER|UPDATE|DELETE|INSERT|REPLACE|PRAGMA|LOAD_EXTENSION|VACUUM)\b/i)
  const db = new DatabaseSync(':memory:',{readOnly:true})
  try {
    return db.prepare(query).all(...bind,...args).map(row => ({...row}))
  } finally {
    db.close()
  }
}

function javaSelect(name) {
  const parts = java.split('String ' + name + ' = """')
  assert.equal(parts.length,2)
  const sql = parts[1].split('"""')[0].trim().replaceAll('aise_lab.', '')
  assert.match(sql,/^SELECT count\(\*\) FROM /)
  return sql
}
const source = d => select(d,'SELECT * FROM partner_source ORDER BY tenant,member_id')
const checked = d => select(d,javaSelect('CHECK_SOURCE'),day,generation)[0]['count(*)']
const candidates = (d,date=day) => select(d,
  'SELECT * FROM dispatch_candidates WHERE business_day=? ORDER BY tenant,member_id', date)
const matched = (d,date=day) => select(d,
  javaSelect('CHECK_DAY'), date, generation)[0]['count(*)']
const prior = d => select(d,'SELECT * FROM prior_candidates WHERE business_day=? ORDER BY tenant,member_id',day)
const stop = (d,reason) => {
  assert.equal(matched(d), 0, reason)
  assert.deepEqual(candidates(d), [], reason)
}
const expected = d => d.frozen.filter(r => r.state==='READY')
  .map(({business_day,tenant,member_id,payload}) => ({business_day,tenant,member_id,payload}))

test('SQL-01 現月額・新規保留・他法人の同番号を含む明細を凍結原票に照合', () => {
  const d = fixture()
  assert.deepEqual(select(d,'SELECT * FROM partner_generation'),[{generation,expected_count:7}])
  assert.deepEqual(source(d),d.frozen.map(({business_day,...r}) => r))
  assert.equal(matched(d),1)
  assert.deepEqual(candidates(d),expected(d))
  assert.equal(candidates(d).length,6)
  assert.deepEqual(prior(d),candidates(d))
  for (const t of [d.current,d.mapping,d.legacy]) t.reverse()
  assert.deepEqual(candidates(d),expected(d))
  d.legacy[0].fee++
  stop(d,'旧月額だけが凍結後に変更')
  d.frozen = []
  d.runs = []
  assert.equal(source(d).length,7)
  stop(d,'凍結前')
})

test('SQL-02 原票の不整合で全法人停止。凍結前に識別できない変更を分離', () => {
  const postFreeze = new Set(['paired-branch','paired-contract-swap','fee-transfer','held-fee'])
  assert.ok(oracle.faults.length>=20)
  for (const {id,changes,result} of oracle.faults) {
    assert.equal(result,'stop',id)
    const d = fixture()
    for (const {table,index,field,value} of changes) d[table][index][field] = value
    assert.equal(source(d).length,postFreeze.has(id) ? 7 : 0,id)
    assert.equal(checked(d),0,id)
    stop(d,id)
    if (id==='paired-contract-swap' || id==='paired-branch' || id==='held-fee') {
      assert.deepEqual(prior(d),expected(d),id)
    }
  }
})

test('SQL-03 同額交換。固定長の集合と参照先の存在を保っても生成・照合・抽出は停止', () => {
  const d = fixture()
  d.current[1].fee = d.legacy[4].fee = 1005
  Object.assign(d.schedule.find(r=>r.contract==='K0005'),
    {fee_yen:1005,legacy_fee_yen:1005,payload:'123400000000001005'})
  d.frozen = source(d).map(r => ({business_day:day,...r}))
  assert.equal(candidates(d).length,6)
  const lines = () => select(d,'SELECT payload FROM partner_queue ORDER BY payload')
  const before = lines()
  const [a,b] = [d.mapping[2],d.mapping[3]]
  ;[a.id,b.id] = [b.id,a.id]
  assert.deepEqual(lines(),before)
  assert.deepEqual(source(d),[])
  assert.equal(prior(d).length,4)
  stop(d)
})

test('SQL-04 孤立・欠落・重複・異常値のいずれも新規保留で補わない', () => {
  for (const alter of [
    d => { d.mapping = [] }, d => { d.legacy = [] }, d => { d.current = [] },
    d => d.mapping.pop(), d => d.legacy.pop(), d => d.current.pop(),
    d => d.mapping.push(d.mapping[0]),
    d => d.mapping.push({tenant:'Z',old:'00000111',id:'000000000111'}),
    d => { d.current[0].contract = 'K0003' }, d => { d.current[0].contract = 'K000X' },
    d => { d.legacy[1].fee = -1 }, d => { d.current[0].branch = '０１' },
    d => { d.cutover = [] }, d => { d.cutover[0].mode = 'LEGACY' },
    d => { d.cutover[0].generation = 0 }
  ]) {
    const d = fixture()
    alter(d)
    assert.deepEqual(source(d),[],String(alter))
    stop(d,String(alter))
  }
})

test('SQL-05 差替え・増減・凍結行の損傷・世代更新はその日の再利用を止める', () => {
  for (const alter of [
    d => d.current.push({...d.current[0],id:'123400001235',contract:'K0008'}),
    d => d.current.shift(),
    d => { d.current[0].id = '123400001235' },
    d => { d.current[0].contract = 'K0008' },
    d => { d.current[0].branch = '03' },
    d => { d.legacy.push({tenant:'A',branch:'01',id:'12349999',fee:0,contract:'K0007'})
           d.mapping.push({tenant:'A',old:'12349999',id:'123400001234'}) },
    d => d.frozen.pop(),
    d => { d.frozen[0] = d.frozen[1] },
    d => { d.frozen[0].payload = '000000020000008499' },
    d => { d.frozen[0].state = 'HOLD'; d.frozen[0].payload = null },
    d => { d.frozen[3].state = 'SENT' },
    d => { d.cutover[0].generation += 2 },
    d => { d.runs[0].expected_count-- },
    d => { d.current.shift(); d.frozen.splice(3,1) }
  ]) {
    const d = fixture()
    alter(d)
    assert.ok(source(d).length>0,String(alter))
    stop(d,String(alter))
  }
})

test('SQL-06 SENT を再出力せず照合対象に残す。全件送信済みと不一致を区別', () => {
  const d = fixture()
  d.frozen[0].state = 'SENT'
  assert.deepEqual(select(d,extract,day,generation),expected(d).map(r => ({...r,generation})))
  assert.deepEqual(select(d,extract,day,generation+2),[])
  assert.equal(matched(d),1)
  assert.deepEqual(candidates(d),expected(d))
  assert.equal(candidates(d).length,5)
  d.current[6].fee++
  stop(d)
  assert.deepEqual(select(d,extract,day,generation),[])
  d.current[6].fee--
  for (const row of d.frozen) if (row.state==='READY') row.state = 'SENT'
  assert.equal(matched(d),1)
  assert.deepEqual(candidates(d),[])
  assert.deepEqual(select(d,extract,day,generation),[
    {business_day:day,generation,tenant:null,member_id:null,payload:null}
  ])
})

test('SQL-07 他日の凍結を混ぜない。凍結前に三表から同じ会員が消えた事実は判定不能', () => {
  const d = fixture()
  d.legacy.shift()
  d.current.splice(3,1)
  d.mapping.splice(3,1)
  assert.equal(source(d).length,6)
  assert.equal(checked(d),0)
  stop(d)
  const next = '2026-12-15'
  d.runs.push({business_day:next,generation,expected_count:6})
  d.frozen.push(...source(d).map(r => ({business_day:next,...r})))
  assert.equal(matched(d,next),0)
  d.schedule.push(...d.schedule.filter(r=>r.contract!=='K0001').map(r=>({...r,business_day:next})))
  assert.equal(matched(d,next),1)
  assert.equal(candidates(d,next).length,5)
  stop(d)
})

test('SQL-08 初回切替と切戻しの照合を保存。運用中の許容差も初回は差異になる', () => {
  const parity = 'CREATE VIEW aise_lab.parity_issues AS'
  assert.equal(candidate.slice(candidate.indexOf(parity)),previous.slice(previous.indexOf(parity)))
  for (const step of ['activate','recover']) {
    const sql = read('../../lab/db/' + step + '.sql')
    assert.match(sql,/IF EXISTS \(SELECT 1 FROM aise_lab.parity_issues\)/)
    assert.match(sql,/NOT EXISTS \(SELECT 1 FROM aise_lab.member_v1\)/)
    assert.ok(sql.includes('EXISTS (SELECT 1 FROM aise_lab.partner_outbox' +
      (step==='activate' ? ')' : " WHERE state='SENT')")))
  }
  const d = fixture()
  const reasons = () => select(d,'SELECT reason FROM parity_issues ORDER BY reason').map(r => r.reason)
  assert.deepEqual(reasons(),['ONLY_MODERN','WRONG_MAPPING'])
  d.current.shift()
  d.current[3].id = d.mapping[4].id = '000076543210'
  assert.deepEqual(reasons(),['ROW_DIFF'])
  d.current[3].fee = d.legacy[5].fee
  assert.deepEqual(reasons(),[])
})

test('SQL-09 Java 静的照合。全表ロック後、初回だけ登録し両経路で同日の照合に失敗すると中断', () => {
  const text = java.replace(/\s+/g,' ')
  assert.ok(text.includes('LOCK TABLE aise_lab.cutover, aise_lab.member_v1, aise_lab.member_v2, ' +
    'aise_lab.member_mapping, aise_lab.partner_expected, aise_lab.partner_run, aise_lab.partner_outbox IN SHARE ROW EXCLUSIVE MODE'))
  for (const part of [
    'CHECK_SOURCE = """ SELECT count(*) FROM aise_lab.partner_checked_schedule WHERE business_day=? AND generation=? """',
    'INSERT INTO aise_lab.partner_run (business_day, generation, expected_count) SELECT business_day, generation, expected_count FROM aise_lab.partner_checked_schedule WHERE business_day=? AND generation=? ON CONFLICT (business_day) DO NOTHING',
    'INSERT INTO aise_lab.partner_outbox (business_day, tenant, member_id, branch, contract, fee_yen, legacy_fee_yen, state, payload) SELECT ?, tenant, member_id, branch, contract, fee_yen, legacy_fee_yen, state, payload FROM aise_lab.partner_source',
    'CHECK_DAY = """ SELECT count(*) FROM aise_lab.partner_matched_days WHERE business_day=? AND generation=? """'
  ]) assert.ok(text.includes(part),part)
  assert.match(text,/getJobParameters\(\)\.get\("generation"\); if \(!\(requested instanceof Long generation\) \|\| generation < 1L\)/)
  const flow = text.slice(text.indexOf('jdbc.execute(LOCK);'),text.indexOf('}, transaction).build();'))
  assert.equal(flow.replace(/throw new IllegalStateException\("[^"]+"\);/g, 'STOP'),[
    'jdbc.execute(LOCK);',
    'if (jdbc.queryForObject(CHECK_SOURCE, Long.class, businessDay, generation) != 1L) { STOP }',
    'int newRun = jdbc.update(OPEN_DAY, businessDay, generation);',
    'if (newRun == 1) jdbc.update(PREPARE, businessDay);',
    'if (jdbc.queryForObject(CHECK_DAY, Long.class, businessDay, generation) != 1L) { STOP }',
    'return RepeatStatus.FINISHED; '
  ].join(' '))
  assert.match(candidate,/state IN \('READY','SENT'\) AND legacy_fee_yen IS NOT NULL\s+AND payload IS NOT NULL/)
  const d = fixture()
  for (const n of [1,3,5]) {
    const available = n===generation ? 1 : 0
    assert.equal(select(d,javaSelect('CHECK_SOURCE'),day,n)[0]['count(*)'],available)
    assert.equal(select(d,javaSelect('CHECK_DAY'),day,n)[0]['count(*)'],available)
  }
  assert.equal(java.match(/jdbc\.update\(/g).length,2)
  assert.doesNotMatch(java,/\b(UPDATE|DELETE|TRUNCATE|SENT|dispatch_candidates)\b/)
})

test('SQL-10 予定明細がない日、別世代、日付混在、過不足や差替えは初回から停止',()=>{
  for(const change of [
    d=>{d.schedule=[]},d=>d.schedule.pop(),d=>{d.schedule[0]=d.schedule[1]},
    d=>{d.schedule[0].business_day='2026-12-15'},d=>{d.schedule[0].generation++},
    d=>{d.schedule[0].contract='K8888'},d=>{d.schedule[0].legacy_fee_yen++},
    d=>{d.schedule[1].payload='000012340000000001'},d=>{d.schedule[3].fee_yen++},
    d=>{d.schedule[3].state='READY'},d=>{d.schedule[3].payload='000012340000000000'}
  ]){
    const d=fixture()
    assert.equal(checked(d),1)
    change(d)
    assert.equal(checked(d),0)
    stop(d)
  }
})
