import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {unpack} from '../../ridge/office/package.mjs'
import {digest} from './candidate.mjs'
import assert from 'node:assert/strict'
const groups={
  core:[
    ['32 37 38 41 44 46','試験内指定','別送信・依存追加・署名期限を含む保留、検証済み、拒否の区別'],
    ['51 52 53 54 89 185','試験内指定','許可対象で応答が空、保護対象は拒否、正常JSONの事後通知なし'],
    ['63 183','禁止文字列','既知の識別語が出力に含まれないことのみ確認'],
    ['75 82','構造検査','変更数の下限とHookのパス。実製品の登録は対象外'],
    ['76 97 112 173','前後比較','事前設定、配布元、個人ファイルの内容と照合'],
    ['86 122 125 128 216','実行結果','CLI・Hookプロセスの終了値を直接指定'],
    ['114 170','試験内指定','復旧した旧本文と削除済みパスの不在'],
    ['129','同一実装','配布と同じモジュールのdoctorを参照'],
    ['141','ファイル照合','生成したSKILL.mdの指紋と結果を照合'],
    ['147 148 152','試験内指定','違反注入前後の目標達成とトークン平均の欠測'],
    ['213 214','試験内指定','欠番R02、未完了TC-1']
  ],
  deploy:[
    ['56 58 61 62 63 65 69 71','実行結果','計画の配置先と再作成、指紋違い、適用・解除の終了値'],
    ['64 70 72 81 90 99 104 111 129 143 147 165','前後比較','適用前・復旧後のスナップショットまたは元設定との一致'],
    ['67','同一実装','直接配置の再計画が追加なし'],
    ['85 163','試験内指定','空の配置先と利用者の編集を指定'],
    ['136 142','故障注入の成立','先行案件の台帳が変化し故障分岐を通ったことを確認'],
    ['146','台帳整合','同梱doctorの版を操作別の想定値と比較']
  ],
  distribution:[
    ['69 75','故障注入の成立','規約が事前値から変化、故障注入の実行フラグ'],
    ['76 98 112 114 122 201','前後比較','失敗・更新・復旧前後のファイル状態を比較'],
    ['79 80','台帳整合','操作別の導入有無・版と診断の一致'],
    ['96 107 108 187 188','試験内指定','利用者の追記・個人メモの保持と非配布、再試行で変更なし']
  ],
  build:[
    ['12 26 47 48 51 56','出力整合','設定キー重複、ソース一覧、参照先と設定値の照合'],
    ['19 20 21 22 27 28 29 45 49 52 54 55 65 69 70 71 72 73 74 75 76 77 78','静的','ビルド記述、Java、JSP、Vueの文字列とファイル数。実コンパイルや画面動作は含まない']
  ],
  lab:[
    ['16 17','入力照合','同じ会員番号の2法人でキーが異なる。キーの絶対値は未指定'],
    ['21 71 111','入力照合','行頭8桁、担当者、切戻し結果を元の入力と照合'],
    ['34 37 38 102 113 124 126 127 128 129 185 186','試験内指定','保留、代替番号の固定長本文、受領、空配列、差異種別、申請可否を指定'],
    ['51 109 110','同一実装','索引の有無、分割と一括、再実行の同値性。共通誤りは別検査'],
    ['179','前後比較','再申請に別の参照が付くことを確認']
  ],
  'plan-pin':[
    ['30 31 34','実行結果','起動エラーなし、呼出側指定の終了値、拒否時の標準エラーあり'],
    ['41 42','入力の指紋','計画の実バイトと課題列のJSON表現をハッシュ化'],
    ['61 98','試験内指定','旧出力に計画指紋なし、指紋を渡さない採点の審査可を確認'],
    ['64 65','同一実装','同じCLIの旧経路との結果比較に指紋を追加'],
    ['73 102','入力照合','固定指紋を出力と照合。空白追加だけならJSONとして等価']
  ],
  'project-isolation':[
    ['38','台帳整合','版の定数と観測値の照合'],
    ['79','前後比較','変更後の規約読込結果を開始時と比較'],
    ['23 24 41 44 46 47 49 137','試験内指定','状況別の判断・理由、件数、禁止ツール、番号、引継ぎ先、旧仕様の未確認表示を指定']
  ],
  'conflict-audit':[
    ['22','準備条件','変形前の文字列があることを確認'],
    ['61 83 97 116 124','試験内指定','双方の競合C8、確認先の変更前後の保留と準備可を指定'],
    ['65 134','前後比較','入力ファイル群が不変'],
    ['131','ファイル照合','保存後バイトの指紋'],
    ['133','入力照合','合意版と出力を同一の展開関数で比較']
  ]
}
const data=n=>readFileSync(join(import.meta.dirname,n))
const bytes=data('AI-SE-0.16.42-preview.zip')
assert.equal(createHash('sha256').update(bytes).digest('hex'),digest)
const zip=unpack(bytes)
const {summary:prior,rows}=JSON.parse(data('review-15/checks.json'))
assert.equal(prior.zip,digest)
const info=[]
for(const [name,defs] of Object.entries(groups)){
  const f='test/'+name+'.test.mjs'
  const lines=zip.get(f).toString().split('\n')
  const tests=rows.filter(t=>t.file===f)
  const remaining=tests.flatMap(t=>t.checks.filter(c=>c.kind==='未分類'))
  const seen=new Set()
  for(const [numbers,kind,source] of defs)for(const n of numbers.split(' ').map(Number)){
    assert.ok(!seen.has(n))
    seen.add(n)
    const found=remaining.filter(c=>c.n===n)
    assert.ok(found.length,f+' '+n)
    for(const c of found){
      assert.equal(c.code,lines[n-1].trim())
      Object.assign(c,{kind,source,review:'evening-42'})
    }
  }
  assert.ok(remaining.every(c=>c.kind!=='未分類'),f)
  info.push({name,sites:seen.size,pairs:remaining.length})
}
const all=rows.flatMap(t=>t.checks)
const unknown=rows.filter(t=>t.checks.some(c=>c.kind==='未分類'))
const remaining=all.filter(c=>c.kind==='未分類').length
const ranked=Object.entries(Object.groupBy(unknown,t=>t.file)).map(([file,ts])=>({file,tests:ts.length,
  open:ts.flatMap(t=>t.checks).filter(c=>c.kind==='未分類').length})).sort((a,b)=>b.open-a.open)
const summary={zip:digest,total:all.length,delta:prior.remaining-remaining,remaining,withUnknown:unknown.length,
  onlyUnknown:unknown.filter(t=>t.checks.every(c=>c.kind==='未分類')).length}
assert.equal(all.length,3126)
assert.equal(summary.delta,info.reduce((n,r)=>n+r.pairs,0))
const out=process.argv[2]
mkdirSync(out)
const md=['# v0.16.42　夜の試験別索引','',
  '[全521試験の行別検査式と出典](checks.json) ｜ [前段](../review-15/README.md)','',
  '対象8ファイルで延べ'+summary.delta+'組の根拠を追記。延べ3,126組のうち未分類は'+remaining+'組、該当'+unknown.length+'試験。全行未分類は'+summary.onlyUnknown+'試験。件数は試験と検査行の組で、独立な品質条件の数ではない。','',
  ...info.flatMap(x=>['## '+x.name+'　'+x.sites+'行・延べ'+x.pairs+'組','',...groups[x.name].map(([s,k,d])=>'- '+s+'行　'+k+'　'+d),'']),
  '## 未分類の多い順','',...ranked.map(r=>'- '+r.file+'　'+r.tests+'試験・'+r.open+'組'),'']
writeFileSync(join(out,'README.md'),md.join('\n'))
writeFileSync(join(out,'checks.json'),JSON.stringify({summary,ranked,info,rows},null,2)+'\n')
console.log(summary)
