import assert from 'node:assert/strict'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {digest} from './candidate.mjs'
const {summary:prior,rows}=JSON.parse(readFileSync(join(import.meta.dirname,'priority/checks.json')))
assert.equal(prior.zip,digest)
const selected=rows.filter(t=>t.checks.every(c=>c.kind==='未分類'))
assert.equal(selected.length,15)
const annotations={
  contracts:[
    ['12 13 22 25 32 33 34','例外指定','重複・不正な識別子ごとに例外の名前を指定'],
    ['26','試験内指定','拒否後の履歴1件'],
    ['35','保存結果と定数','保存票の入力5・準備4・保留1件'],
    ['44 45 46 47 49 50 51 53 54 55 58 59 60','静的','API仕様、応答、番号桁数、法人・支店・セッションに関する記述の照合。実通信は未確認']
  ],
  pairs:[
    ['21','手計算','4対で旧2、新3。C後退、E欠測で保留'],
    ['25 149','前後比較','入力の変更なし'],
    ['27','順序不変性','旧側の逆順で同じ実装を再実行'],
    ['35 36 37 38 45 46 48 49 95 137 147 148 150 158 159 160','試験内指定','欠測時と全誤答の違い、公開不可、終了値、出力禁止文字列'],
    ['47','入力照合','両側誤答の一覧を元の全ケースと比較'],
    ['65 156','例外指定','65は任意の例外、156は停止文言も指定'],
    ['87 88 91 92 93 94','別計算','入力の添字・真偽列から4分類、欠測、件数、率、状態を計算'],
    ['138','同一実装','CLIと同じpairsの結果を参照。指紋は例題ファイルから取得']
  ],
  priority:[
    ['13','固定指紋','保存した再照合資料の指紋'],
    ['14 15 16','台帳整合','版と変更前後の資料から得た指紋を照合'],
    ['17 18 20 21 22 23','保存結果と定数','失敗ID、合格数、配分数、実機未実施、受入保留、公開未許可'],
    ['19','前後比較','変更前後で配分一致'],
    ['27 29','例外指定','空ディレクトリと同名別ZIPの拒否文言']
  ],
  'relay-receivers':[
    ['20 71 79','固定指紋','旧資料または再構成した草案を保存指紋と比較'],
    ['32 49 52 53 57 82 83 90 109 121 124 125 129','試験内指定','版・回答キー・合否・記述長と異なる記述数を指定。文章の妥当性は別審査'],
    ['36 93','別計算','草案から絞り込みと整列で回答キーを再構成し、公開不可等を指定'],
    ['51 123','保存結果との一致','保存した回答を当時の正解表と比較'],
    ['85 89 105 113','前後比較','版と仕様指紋などの変更点を区別し残りの内容を比較']
  ]
}
let delta=0
for(const t of selected){
  const name=t.file.slice(5,-9)
  for(const c of t.checks){
    const matches=annotations[name].filter(([numbers])=>numbers.split(' ').includes(String(c.n)))
    assert.equal(matches.length,1,name+':'+c.n)
    const [,kind,source]=matches[0]
    Object.assign(c,{kind,source,review:'remaining15'})
    delta++
  }
}
const unknown=rows.filter(t=>t.checks.some(c=>c.kind==='未分類'))
const remaining=unknown.flatMap(t=>t.checks).filter(c=>c.kind==='未分類').length
assert.equal(remaining,prior.remaining-delta)
assert.equal(rows.filter(t=>t.checks.every(c=>c.kind==='未分類')).length,0)
const ranked=Object.entries(Object.groupBy(unknown,t=>t.file)).map(([file,ts])=>({file,tests:ts.length,open:ts.flatMap(t=>t.checks).filter(c=>c.kind==='未分類').length})).sort((a,b)=>b.open-a.open)
const summary={zip:digest,delta,remaining,withUnknown:unknown.length,onlyUnknown:0}
const out=process.argv[2]
mkdirSync(out)
writeFileSync(join(out,'checks.json'),JSON.stringify({summary,ranked,rows},null,2)+'\n')
writeFileSync(join(out,'README.md'),['# 全行未分類だった残り15試験の再確認','',
  '[前段の重点81試験](../priority/README.md) ｜ [全521試験と残件](checks.json)','',
  '今回追加したのは延べ'+delta+'組。候補の521試験すべてで最低1行の出典を特定した。うち'+unknown.length+'試験に計'+remaining+'組の未分類が残る。検査の網羅性・独立性は別途確認する。','',
  ...Object.entries(annotations).flatMap(([name,groups])=>['## '+name,'',...groups.map(([n,k,s])=>'- '+n+'行　'+k+'　'+s),'']),
  '## 未分類の多い順','',...ranked.map(r=>'- '+r.file+'　'+r.tests+'試験、延べ'+r.open+'組'),''].join('\n'))
console.log(summary)
