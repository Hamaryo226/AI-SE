import assert from 'node:assert/strict'
import {join} from 'node:path'
import {read} from '../src/policy.mjs'
import {base} from '../src/distribution.mjs'
import {skillStudy} from './skills.mjs'
import {security} from './security.mjs'
import {roles} from './roles.mjs'
import {sprint} from './sprint.mjs'
import {delivery} from './delivery.mjs'
import {analyst} from './analyst.mjs'
import {areas,targets,count,consolidate,matches} from './register.mjs'

export async function study(){
  const skills=await skillStudy()
  const office=delivery()
  const raw=[...skills.rows,...await roles(),...await security(),...await sprint(),...office.rows]
  const ledger=consolidate(raw).sort((a,b)=>areas.indexOf(a.area)-areas.indexOf(b.area)||(a.id<b.id?-1:1))
  const result={kit:'0.16.4',...count(ledger),beforeCrossCheck:raw.length,combined:matches.length,
    skills:skills.summary,analyst:analyst(),office:office.cases,
    decision:'差し戻し。対象ごとの履歴を含む検査台帳であり、正式受入前'}
  return {result,ledger}
}
export function table(rows){
  const labels=targets()
  const header=['主担当','ID','判定','確認事項','期待する動作','観測方法と範囲','統合した項目','根拠の参照先']
  const status=v=>v===true?'合格':v===false?'不合格':'未検証'
  const escape=value=>{
    assert.ok(!/^[\s\uFEFF]*[=+@-]/.test(value),'表計算式と解釈できる先頭文字')
    return '"'+value.replaceAll('"','""')+'"'
  }
  const values=rows.map(r=>[labels[r.area].label,r.id,status(r.ok),r.check,r.expected,r.scope,
    (r.also??[]).map(e=>e.row.id+' '+status(e.row.ok)+' '+e.reason).join(' ／ '),
    [...r.refs,...(r.also??[]).flatMap(e=>e.row.refs)].join(' ｜ ')])
  return '\uFEFF'+[header,...values].map(columns=>columns.map(escape).join(',')).join('\r\n')+'\r\n'
}
if(import.meta.main){
  const {ledger,result}=await study()
  const root=join(base,'coverage/evidence')
  assert.deepEqual(result,read(join(root,'results.json')))
  assert.deepEqual(ledger,read(join(root,'ledger.json')))
  const {readFileSync}=await import('node:fs')
  assert.equal(readFileSync(join(root,'ledger.csv'),'utf8'),table(ledger))
  console.log(JSON.stringify(process.argv[2]==='ledger'?ledger:result,null,2))
}
