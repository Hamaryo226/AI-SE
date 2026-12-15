import {readFileSync} from 'node:fs'
const {rows}=JSON.parse(readFileSync('g2/evidence/catalog.json'))
console.log('# G2 期待値の根拠　試験別索引\n')
console.log('[基準と範囲](../README.md) ・ [行別根拠](catalog.json) ｜ 数字はソース行。共通関数も呼出元の試験に含める。\n')
console.log('|試験（定義行）|独立原票・独立計算|保存結果との一致|決定性・同一実装|試験内指定|未分類|')
console.log('|---|---|---|---|---|---|')
for(const {name,file,line,checks} of rows){
  const cols=['独立原票','保存結果との一致','決定性','試験内指定','未分類'].map(k=>
    checks.filter(c=>c.kind===k).map(c=>c.n).join(', ')||'—')
  console.log('|['+file.slice(5,-9)+':'+line+'](../../ridge/'+file+'#L'+line+') '+name.replaceAll('|','&#124;')+'|'+cols.join('|')+'|')
}
