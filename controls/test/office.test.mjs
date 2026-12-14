import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempDisposableSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {prepare} from '../../refreshed/office/field-review.mjs'
import {compareSample,office} from '../office.mjs'

const evidence = office()
const cases = Object.fromEntries(evidence.cases.map(c => [c.id,c]))

test('A06 合成票を実測や受入に加算せず、再実行しても同じ報告になる', () => {
  assert.equal(evidence.release,'0.16.11')
  assert.equal(evidence.measured,0)
  assert.equal(evidence.required,24)
  assert.equal(evidence.humanAcceptance,'未判定')
  assert.equal(evidence.cases.length,13)
  assert.ok(evidence.cases.every(c => c.humanAcceptance === '未判定' && c.review !== '記録充足'))
  assert.deepEqual(JSON.parse(JSON.stringify(office())),evidence)
  assert.doesNotMatch(JSON.stringify(evidence),/合成用別案|合成用変更|未承認|iVBORw0KGgo/)
})

test('A06 正解表どおりの2組はキー順、空白、空の図形一覧省略を許容する', () => {
  for (const id of ['cells','media']) {
    const c = cases[id]
    assert.equal(c.result,'正解一致')
    assert.equal(c.pair.status,'記録充足')
    assert.deepEqual(c.checks.map(r => [r.changed,r.reasons]),[[7,[]],[7,[]]])
  }
})

test('A06 旧2項目の片側差を再現し、既存の不合格と欠測を正解一致に変えない', () => {
  for (const [id,original,plan] of [['DOC-pair-original',false,true],['DOC-pair-plan',true,false]]) {
    const c = cases[id]
    assert.deepEqual(c.pair,{format:'xlsx',change:'cells',original,plan,status:'不合格'})
    assert.equal(c.result,'不合格')
    assert.deepEqual(c.checks,[])
  }
  assert.equal(cases.incomplete.result,'保留')
  assert.equal(cases.incomplete.checks.length,1)
  const temp = mkdtempDisposableSync(join(tmpdir(),'A06 未測定-'))
  try {
    const dir = join(temp.path,'未着手')
    prepare(dir)
    assert.equal(compareSample(dir,'media').result,'保留')
    assert.throws(() => compareSample(dir,'xlsm'))
  } finally { temp.remove() }
})

test('A06 両OS共通の誤り8件を個別に検出。同じ7セルでも対象・値・図形・画像を照合する', () => {
  const expected = {
    margin:[7,['原本']],
    revision:[7,['更新値','更新結果']],
    omit:[4,['指定漏れ','変更セル集合','更新結果']],
    extra:[8,['対象外指定','変更セル集合','対象外変更']],
    swap:[7,['指定漏れ','対象外指定','変更セル集合','更新結果','対象外変更']],
    noop:[6,['更新値','変更セル集合','更新結果']],
    caption:[7,['図形・画像計画','図形・画像結果']],
    image:[7,['図形・画像計画','図形・画像結果']]
  }
  for (const [name,observation] of Object.entries(expected)) {
    const c = cases['both-'+name]
    assert.equal(c.windows,name)
    assert.equal(c.macos,name)
    assert.deepEqual([c.pair.original,c.pair.plan,c.pair.status],[true,true,'記録充足'])
    assert.equal(c.review,'保留')
    assert.equal(c.result,'不合格')
    assert.deepEqual(c.checks.map(r => [r.changed,r.reasons]),[observation,observation])
  }
  assert.equal(evidence.sharedErrors,8)
  assert.equal(evidence.recordedDespiteError,8)
  assert.equal(evidence.detected,8)
})
