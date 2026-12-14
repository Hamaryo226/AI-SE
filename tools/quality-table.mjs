// A readable projection of the same versioned results used by the regression suite.
import {study} from './quality-study.mjs'
import {areas} from '../src/skill-quality.mjs'
const verdict=v=>v===true?'合格':v===false?'不合格':'未検証'
const cell=text=>text.replaceAll('|','&#124;').replace(/[\r\n]+/g,' ')
export function table(){
  const {profiles:{q,r}}=study()
  const lines=['# スキル作成手順の品質評価　全120項目','',
    '[結果の解釈](README.md) ｜ [項目の定義](../../docs/skill-quality.md) ｜ [集計データ](results.json)','',
    '旧は0.7の審査候補、新は0.8の修正候補。重大指定は不合格時に即差し戻す項目。個別の根拠は末尾に示す。','',
    '| 分野 | 旧合格 | 新合格 | 新不合格 | 新未検証 |','|---|---:|---:|---:|---:|']
  for(const [i,s] of r.sections.entries())lines.push('| '+String.fromCharCode(65+i)+' '+s.area+' | '+[q.sections[i].pass,s.pass,s.fail,s.pending].join(' | ')+' |')
  lines.push('| 合計 | '+[q.total.pass,r.total.pass,r.total.fail,r.total.pending].join(' | ')+' |')
  for(const [i,row] of r.rows.entries()){
    if(i%8===0)lines.push('','## '+row.id[0]+'　'+areas[i/8],'','| ID | 重大 | 確認事項と合格条件 | 旧 | 新 |','|---|---|---|---|---|')
    lines.push('| '+[row.id,row.critical?'重大':'—',cell(row.check)+'<br>'+cell(row.pass),verdict(q.rows[i].ok),verdict(row.ok)].join(' | ')+' |')
  }
  lines.push('','## 判定の根拠','','本文と付属資料は[旧版](../factory-v7/ai-se-skill-factory/)と[新版](ai-se-skill-factory/)で行番号が異なる。生成物は[Jの審査](J-marks.json)、各業務回答は[原文](answers/)と[Mの審査](M-marks.json)を参照。','',
    '| ID | 旧版の根拠 | 新版の根拠 |','|---|---|---|')
  for(const [i,row] of r.rows.entries())lines.push('| '+row.id+' | '+cell(q.rows[i].reason)+' | '+cell(row.reason)+' |')
  return lines.join('\n')+'\n'
}
if(import.meta.main)process.stdout.write(table())
