import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {observations} from '../../cross-review/check.mjs'
const [dir,out]=process.argv.slice(2)
const read=p=>readFileSync(p,'utf8')
const cases=JSON.parse(read('g2/evidence/plan.json')).cases
const rows=p=>read(p).split('\n').filter(l=>/^\| T\d\d \|/.test(l)).map(l=>l.split('|').slice(1,-1).map(v=>v.trim()))
const source=rows('member-system/test-cases.md'),plan=rows('g2/cases.md')
const ids=Array.from({length:52},(_,i)=>'T'+String(i+1).padStart(2,'0'))
for(const list of [source,plan])assert.deepEqual(list.map(r=>r[0]),ids)
assert.deepEqual(cases.map(c=>c.id),ids)
for(const [i,c] of cases.entries()){
  assert.deepEqual(source[i],[c.id,c.requirement,c.design,c.topic,c.action,c.expected])
  assert.deepEqual(plan[i],[c.id,c.initial,c.environment,c.reset])
  assert.ok([...source[i],...plan[i]].every(Boolean))
}
const observed=JSON.parse(read(join(dir,'children.json')))
const required=Object.keys(observations).flatMap(id=>id==='T30'?['T30/creation','T30/preflight']:[id+'/default'])
assert.equal(required.length,14)
assert.equal(Object.values(observations).flat().length,36)
function validate(rows){
  assert.deepEqual(rows.map(r=>r.id+'/'+r.trial).sort(),[...required].sort())
  for(const {id,trial,children,verdict} of rows){
    assert.equal(verdict,'合格候補')
    assert.deepEqual(children.map(c=>c.condition),observations[id])
    for(const c of children){
      assert.equal(c.pass,true)
      assert.ok(Object.hasOwn(c,'expected')&&Object.hasOwn(c,'actual'))
      assert.deepEqual(c.actual,c.expected)
    }
    if(id==='T30')assert.deepEqual(children.map(c=>c.actual),[['K0001','K0005'],{stage:trial,starts:[]},[]])
  }
}
validate(observed)
const altered=[
 rows=>rows.splice(rows.findIndex(r=>r.trial==='preflight'),1),
 rows=>rows.push(rows[0]),
 rows=>rows[0].children.pop(),
 rows=>rows[0].children[0].actual=null,
 rows=>rows.find(r=>r.trial==='creation').children[1].actual.starts.push('A')
]
for(const mutate of altered){
  const copy=structuredClone(observed)
  mutate(copy)
  assert.throws(()=>validate(copy),assert.AssertionError)
}
const focus={
  T14:'旧8桁の直接指定は400。変換や照会への迂回も点検',
  T16:'Q02 申請期限の業務承認待ち',
  T20:'Q03 開始月と端数処理の承認待ち',
  T21:'Q02 経理向け模擬通知の宛先・対象月・拒否理由と重複有無を確認',
  T22:'Q03 0円時の保留と例外一覧の承認待ち',
  T23:'締日内の正常請求を対照にする',
  T24:'905円は例示額。割引仕様の承認と切り分ける',
  T27:'同ID再送のみ模擬確認。別IDは経理判断待ち',
  T28:'既存4件の本文と受領、新規1件の保留理由・本文なしを確認',
  T30:'作成時と直前を別々に検査。開始・受領は各0',
  T36:'出力順の変更を注入し原票順の不一致を確認',
  T38:'モデルの再開とDBの未確定分取消・全件再実行を分離',
  T42:'C42で申請と決裁を結合。DBの監査失敗時に別接続で更新取消を確認',
  T51:'両OSで200％表示、キーボード申請とエラー欄へのフォーカスを目視'
}
const body=cases.map(c=>{
  const count=observations[c.id]?.length
  const scope=count?'模擬 '+count+'条件'+(c.id==='T30'?'×2時点':''):c.id==='T27'?'模擬 同一ID':'今回の個別実行なし'
  return '| '+[c.id,c.requirement+'・'+c.design,c.topic,c.environment,scope,focus[c.id]??c.expected].join(' | ')+' |'
})
writeFileSync(join(out,'members.md'),`# 会員52件の準備点検

[試験原本](../../member-system/test-cases.md)と[準備票](../../g2/cases.md)のT01〜T52を[基準記録](../../g2/evidence/plan.json)に照合。要件・設計・操作・期待値・開始状態・実施先・復元方法の欠落と不一致は0件。記載の整合を点検した。実システムでの受入は全行保留。

[今回の再計算](observed/children.json)は13親36条件。T30のみ同じ3条件を2時点で検査し、実行結果は14組39観測。全条件を原本の見出しまで照合。片時点欠落、親重複、子欠落、実測差替え、引渡し開始を加えた5通りは全て拒否。

| ID | 要件・設計 | 観点 | 実施先 | 今回の確認 | 次の実施時の着眼点 |
|---|---|---|---|---|---|
${body.join('\n')}
`,{flag:'wx'})
console.log('52 cases, 13 parents, 36 conditions, 39 observations, 5 negative controls OK')
