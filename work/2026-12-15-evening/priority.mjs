// Source annotations for the 72 original tests and 9 later additions. Do not propagate helper classifications to other callers.
import assert from 'node:assert/strict'
import {readFileSync as read,mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {unpack} from '../../ridge/office/package.mjs'
import {digest} from './candidate.mjs'
const data=p=>read(join(import.meta.dirname,p))
const json=p=>JSON.parse(data(p))
const zip=data('AI-SE-0.16.42-preview.zip')
assert.equal(createHash('sha256').update(zip).digest('hex'),digest)
const files=unpack(zip)
const {rows,summary:previous}=json('review-10/checks.json')
assert.equal(previous.zip,digest)
const key=t=>[t.file,t.name,t.line,t.checks.map(c=>[c.n,c.code])]
assert.deepEqual(rows.map(key),json('observed/run.json').tests.map(key))
const {index,extra}=json('../2026-12-15/classification.json')
const g2=json('../../g2/evidence/catalog.json').rows.filter(t=>t.checks.every(c=>c.kind==='未分類'))
assert.deepEqual([g2.length,index.length,extra.length],[72,72,9])
const unique=xs=>{assert.equal(xs.length,1);return xs[0]}
const groups={
  'contracts':{'静的':[68,69,70,71,73,74,75,76,77]},
  'deploy-audit':{'故障注入の成立':[141],'前後比較':[143]},
  'document-links':{'静的':[13,18]},
  'duties-independence':{'出力整合':[57]},
  'duties-matrix':{'別計算':[119]},
  'evaluation':{'前後比較':[97]},
  'evaluator':{'固定指紋':[20,23]},
  'inquiry':{'台帳整合':[15,16,18]},
  'json-preview':{'出力整合':[36],'前後比較':[37,54,72,83],'入力の指紋':[93]},
  'pdf-pages':{'準備条件':[11]},
  'priority':{'固定指紋':[39],'ファイル照合':[40]},
  'relay-delta':{'前後比較':[20],'順序不変性':[21]},
  'relay-receivers':{'台帳整合':[25]},
  'revision':{'別計算':[58]},
  'routing-cases':{'静的':[102,106,107]},
  'search':{'準備条件':[23,25],'出力整合':[48]},
  'skills':{'静的':[16,18,19,23,24,25,26,32,44]},
  'g1-day':{'独立原票':[10,18,29,32,48]},
  'g2-critical':{'手計算':[47,48,52],'前後比較':[49,51]},
  'g4-integration':{'固定指紋':[13],'ファイル照合':[15],'差分規則':[18]}
}
const notes={
  'duties-independence:57':'行番号は入力配列の位置から算出、競合コードは指定',
  'deploy-audit:141':'配置後に意図した失敗と例外が生じたことを確認',
  'evaluation:98':'改善後の入力例という文字列を指定',
  'json-preview:93':'制限値ちょうどの入力の指紋と比較',
  'g4-integration:12':'候補版0.16.42を指定',
  'g1-day:10':'原票内の支払本文を法人別に抽出して模擬受領と照合',
  'g2-critical:52':'505円の残額から別IDで505円を入金して0円、版3'
}
const entries=[],used=new Set()
let added=0
for(const x of [...index,...extra]){
  const group=index.includes(x)?'G2':'追加'
  if(group==='G2')unique(g2.filter(t=>t.file===x.file&&t.name===x.name&&t.line===x.oldLine))
  const t=unique(rows.filter(t=>t.file===x.file&&t.name===x.name))
  const f=t.file.slice(5,-9)
  const lines=files.get(t.file).toString().split('\n')
  assert.ok(t.checks.length)
  if(t.identical)assert.deepEqual(t.checks.map(c=>c.n),x.checks)
  for(const c of t.checks){
    assert.equal(lines[c.n-1].trim(),c.code)
    if(c.kind!=='未分類')continue
    assert.ok(t.identical||f==='g4-integration'&&t.line===10)
    const matches=Object.entries(groups[f]??{}).filter(([,ns])=>ns.includes(c.n))
    assert.ok(matches.length<=1)
    const id=f+':'+c.n
    used.add(id)
    c.kind=matches[0]?.[0]??'試験内指定'
    c.source=notes[id]??(x.reason??x.basis)
    c.review='priority-42'
    added++
  }
  entries.push({group,file:t.file,name:t.name,g2:x.oldLine,v41:x.line,v42:t.line,changed:!t.identical,checks:t.checks})
}
for(const [f,defs] of Object.entries(groups))for(const n of Object.values(defs).flat())assert.ok(used.has(f+':'+n))
assert.equal(new Set(entries.map(t=>t.file+' '+t.name)).size,81)
const unknown=rows.filter(t=>t.checks.some(c=>c.kind==='未分類'))
const counts=Object.fromEntries(Object.entries(Object.groupBy(rows.flatMap(t=>t.checks),c=>c.kind)).map(([k,a])=>[k,a.length]))
assert.equal(previous.remaining-added,counts.未分類)
const summary={zip:digest,priority:entries.length,changed:entries.filter(e=>e.changed).length,reviewed:entries.flatMap(e=>e.checks).length,added,remaining:counts.未分類,withUnknown:unknown.length,onlyUnknown:unknown.filter(t=>t.checks.every(c=>c.kind==='未分類')).length,counts}
const out=process.argv[2]
mkdirSync(out)
const write=(name,body)=>writeFileSync(join(out,name),body+'\n')
write('mapping.json',JSON.stringify({summary,entries},null,2))
write('checks.json',JSON.stringify({summary,rows},null,2))
const md=['# 重点81試験の追跡　v0.16.42','',
  '[各行の検査式と根拠](mapping.json) ｜ [全521試験の更新後索引](checks.json) ｜ [前段](../review-10/README.md)','',
  '旧版で全行未分類の72試験と追加9試験に対応する延べ'+summary.reviewed+'組の出典を確認した。名称とファイルで一意に照合し、登録行を版別に示す。★は前版と観測した検査式または行位置が異なる試験。共通の補助関数の判定を他の呼出元には広げていない。','',
  '今回の分類は延べ'+added+'組。全体で未分類を含むのは'+summary.withUnknown+'試験、うち全行未分類は'+summary.onlyUnknown+'試験。未分類は延べ'+summary.remaining+'組。出典の特定は要件の正しさや実機での受入を保証しない。','',
  '| ファイルと試験 | G2 | .41 | .42 | 検査式の根拠 |','|---|---:|---:|---:|---|',
  ...entries.map(e=>'| '+e.file.slice(5,-9)+' '+e.name.replaceAll('|','&#124;')+' | '+(e.g2??'追加')+' | '+e.v41+' | '+e.v42+(e.changed?' ★':'')+' | '+[...new Set(e.checks.map(c=>c.kind))].join('・')+' |')]
write('README.md',md.join('\n'))
console.log(JSON.stringify(summary))
