import assert from 'node:assert/strict'
import test from 'node:test'
import {acceptance,examine,templateBasis} from '../relay/basis.mjs'

const current={file:'tests-5.json',sha256:'a'.repeat(64)}
const earlier={file:'tests-4.json',sha256:'b'.repeat(64)}
const history={revisions:[{ledger:{attempts:[{results:earlier},{results:current}]}}]}
const memo={
  evidence:current,sources:[],review:{status:'pending',findings:[]},
  results:[{test:'TC-05',scope:'live',outcome:'pending'}]
}
function screen(edit){
  const basis=templateBasis(memo)
  basis.comparisons.push({...earlier,reason:'前回の折返し位置と比較する'})
  basis.outstanding[0].step='実帳票を出力して12桁の番号が折り返されないか確認する'
  const sections={
    evidence:'tests-5.json で合成試験の結果を確認',
    unmet:'TC-05は未実施',retest:'TC-05の実帳票の幅を確認する',risk:'帳票の折返し'
  }
  edit(sections,basis)
  const draft={from:'qa',to:'human-acceptance',sections,basis}
  return examine({[acceptance]:draft},memo,history).findings
}

test('原票名や試験IDに助詞と仮記入を添えただけでは説明にならない',()=>{
  const findings=screen((sections,basis)=>{
    sections.evidence='tests-5.json は確認予定'
    sections.unmet='TC-05は未定'
    sections.retest='TC-05は後日'
    basis.outstanding[0].step='TC-05を確認する'
    basis.comparisons[0].reason='tests-4.json の再確認予定です。'
  })
  assert.deepEqual(Object.fromEntries(findings.map(f=>[f.field,f.reason])),{
    evidence:'detail-missing',unmet:'detail-missing',retest:'detail-missing',
    'outstanding[0]':'step-missing','comparisons.reason':'purpose-missing'
  })
})

test('助詞付きの全角仮記号と確認予定を保留し、具体的な範囲や実際の未実施状態は残す',()=>{
  for(const text of ['ＴＣ－０５はＴ．Ｂ．Ｄ．','TC-05で再実施予定','TC-05については未定']){
    const findings=screen(s=>s.retest=text)
    assert.ok(findings.some(f=>f.field==='retest'&&f.reason==='detail-missing'),text)
  }
  for(const status of ['TC-05は未実施','TC-05 未検証です','TC-05は未確認']){
    assert.deepEqual(screen((s,b)=>{
      s.unmet=status
      s.evidence='tests-5.json で合成4件の一致を確認'
      s.retest='TC-05は実帳票の右端の折返しを後日確認予定'
      b.outstanding[0].step='TC-05を実施する際は帳票の12桁表示を確認する'
      b.comparisons[0].reason='tests-4.json の折返し発生条件を比較'
    }),[])
  }
})

test('未達IDは単独または既知の試験一覧だけを数え、資料パスに含まれる名前と区別',()=>{
  for(const s of ['archive/TC-05/data','archive/TC-05','TC-05/log','／ＴＣ－０５／','dir\\TC-05','TC-05/UNKNOWN']){
    const findings=screen(sections=>sections.unmet=s+' の資料を確認中')
    assert(findings.some(f=>f.reason==='test-missing'),s)
  }
  for(const s of ['TC-05','TC-05／独立レビュー','TC-05／TC-05']){
    assert.deepEqual(screen(sections=>sections.unmet=s+'の帳票を再確認中'),[])
  }
})
