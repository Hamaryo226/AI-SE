import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const text=readFileSync(new URL('../evidence/comparison-v11/improvement.md',import.meta.url),'utf8')
const rows=text.split('\n').filter(line=>line.startsWith('| ')).map(line=>line.split('|').slice(1,-1).map(s=>s.trim()))
const requests=rows.filter(row=>row.length===5&&row[0]!=='行')
const expected=rows.filter(row=>row.length===6&&row[0]!=='条件')
const list=ids=>ids.join('、')||'なし'

function replay(approved){
  const balance={甲:1,乙:2},used={北:new Set(),南:new Set()},after=[],classes={}
  for(const [id,gate,company,period,state] of requests){
    const [,start,end]=period.match(/^(\d+)〜(\d+)時$/)
    const hours=Array.from({length:end-start},(_,i)=>Number(start)+i)
    if(state==='未確認'&&!approved.includes(id))classes[id]='保留'
    else if(balance[company]<hours.length||hours.some(h=>used[gate].has(h)))classes[id]='対象外'
    else {
      classes[id]='候補'
      balance[company]-=hours.length
      for(const h of hours)used[gate].add(h)
    }
    after.push(balance.乙)
  }
  return {classes,after}
}
test('物流の公開追試で保留の単独・同時解消、時間の端点と別会社への波及を検算',()=>{
  assert.deepEqual(requests.map(r=>r[0]),['A','B','C','D'])
  const base=replay([]).classes
  const scenarios=[['基準',[]],['Aだけ確認済み',['A']],['Cだけ確認済み',['C']],['AとCが確認済み',['A','C']]]
  const calculated=scenarios.map(([label,approved])=>{
    const {classes,after}=replay(approved)
    const ids=Object.keys(classes)
    return [label,...['候補','保留','対象外'].map(status=>list(ids.filter(k=>classes[k]===status))),
      list(ids.filter(k=>base[k]!==classes[k])),after.join('→')]
  })
  assert.deepEqual(calculated,expected)
})
