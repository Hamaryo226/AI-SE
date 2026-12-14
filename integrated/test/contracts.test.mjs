import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fixture, migrate, nightly, Renewals, NumberMap, partnerRecord } from '../lab/model.mjs';

const text = path => readFileSync(new URL('../lab/' + path, import.meta.url), 'utf8');
const { rows, register } = migrate(fixture());
const first = rows[0];

test('LAB-08 夜間処理は索引の有無によらず会員と契約の重複を拒否する', () => {
  for (const indexed of [true,false]) {
    assert.throws(() => nightly([first, {...first, feeYen:99}], [first], indexed), /DUPLICATE_MEMBER/);
    assert.throws(() => nightly([first], [first, first], indexed), /DUPLICATE_CONTRACT/);
  }
});

test('LAB-03 担当者IDは文字列のみ。表示の同じ他型を許容しない', () => {
  const requests = new Renewals();
  const clerk = {tenant:'A', branch:'01', id:'1', role:'clerk'};
  const manager = {...clerk, role:'approver'};
  const submit = id => requests.request({...clerk,id}, first, '2027-01');
  for (const bad of [1, ['1'], ' 1 ', '', null]) assert.throws(() => submit(bad), /FORBIDDEN/);
  const ref = submit('1');
  for (const id of ['1', 1, ['1'], ' 1 '])
    assert.throws(() => requests.decide({...manager,id}, ref, 'ACCEPTED'), /FORBIDDEN/);
  assert.equal(requests.history.length, 1);
});

test('LAB-02 非文字列の法人IDを拒否。旧番号付きと新規の混在件数を照合', () => {
  const tenant = ['A'];
  const numbers = new NumberMap(register);
  assert.throws(() => new NumberMap([{...register[0],tenant}]), /BAD_MAPPING/);
  assert.throws(() => partnerRecord({...first,tenant},numbers), /BAD_TENANT_OR_BRANCH/);
  assert.throws(() => numbers.lookupNew(tenant,'00001234'), /BAD_LOOKUP/);
  assert.deepEqual(JSON.parse(text('evidence.json')).steps[2].checked.counts, {input:5,ready:4,hold:1});
});

test('LAB-05 ソース静的照合。SOAPとRESTの桁数・応答項目・法人支店制限', () => {
  const wsdl = text('legacy/contract.wsdl');
  const legacy = text('legacy/ContractEndpoint.java');
  const modern = text('modern/ContractController.java');
  const api = JSON.parse(text('modern/contracts.openapi.json'));
  const [route] = Object.keys(api.paths);
  assert.equal(route, '/api/members/{memberId}/contract');
  assert.ok(modern.includes('"' + route + '"'));
  assert.deepEqual(Object.keys(api.paths[route].get.responses), ['200','400','403','404']);
  assert.equal(api.components.schemas.MemberId.pattern, '^[0-9]{12}$');
  const format = new RegExp(api.components.schemas.MemberId.pattern);
  assert.ok(rows.every(r => format.test(r.memberId)));
  assert.ok(register.every(r => !format.test(r.legacyId)));
  assert.ok(wsdl.includes('<xs:pattern value="[0-9]{8}"/>'));
  for (const name of api.components.schemas.Contract.required) {
    assert.ok(wsdl.includes('name="' + name + '"'));
    assert.ok(legacy.includes('field(result, "' + name + '"'));
    assert.ok(modern.includes(' ' + name));
  }
  for (const [source, width, version] of [[legacy,8,1], [modern,12,2]]) {
    assert.ok(source.includes('matches("[0-9]{' + width + '}")'));
    assert.ok(source.includes('member_v' + version + ' where tenant=? and branch=? and member_id=?'));
    assert.ok(source.includes('getSession(false)'));
  }
});

test('LAB-05 ソース静的照合。日次冪等キー、固定長制約、保留・送信済みの除外', () => {
  const target = text('db/target.sql');
  const ops = text('db/operations.sql');
  const batch = text('modern/PartnerBatch.java');
  assert.ok(target.includes("x.legacy_id || lpad(m.fee_yen::text, 10, '0')"));
  assert.ok(target.includes("x.legacy_id IS NULL THEN 'HOLD'"));
  assert.ok(ops.includes("payload ~ '^[0-9]{18}$'"));
  assert.ok(ops.includes("o.state='READY' AND q.state='READY' AND o.payload=q.payload"));
  const key = 'business_day,tenant,member_id';
  assert.ok(ops.includes('PRIMARY KEY (' + key + ')'));
  assert.ok(batch.includes('ON CONFLICT (' + key + ') DO NOTHING'));
  assert.ok(batch.includes('if (newRun == 1) jdbc.update(PREPARE'));
  assert.ok(batch.includes('jdbc.queryForObject(DIFFERENCES'));
  assert.ok(batch.includes("WHEN o.state='SENT' THEN 'READY'"));
});

test('LAB-06 ソース静的照合。初期データ一致と差異・送信済み切戻し拒否', () => {
  const source = text('db/source.sql');
  for (const row of fixture()) {
    const values = [row.tenant,row.branch,row.memberId,row.feeYen,row.contract]
      .map(v => typeof v === 'number' ? v : "'" + v + "'").join(',');
    assert.ok(source.includes('(' + values + ')'));
  }
  const ops = text('db/operations.sql');
  for (const reason of ['ONLY_MODERN','ONLY_LEGACY','WRONG_MAPPING','ROW_DIFF','PARTNER_DIFF'])
    assert.ok(ops.includes(reason));
  for (const file of ['activate.sql','recover.sql']) {
    const sql = text('db/' + file);
    assert.ok(sql.indexOf('EXISTS (SELECT 1 FROM aise_lab.parity_issues)') > sql.indexOf('LOCK TABLE'));
    assert.ok(sql.indexOf('UPDATE aise_lab.cutover') > sql.indexOf('RAISE EXCEPTION'));
  }
  const recovery = text('db/recover.sql');
  assert.ok(recovery.includes("partner_outbox WHERE state='SENT'"));
  assert.ok(recovery.includes("SET mode='LEGACY'"));
  assert.ok(!/\b(?:DELETE|TRUNCATE|DROP)\b/i.test(recovery));
});
