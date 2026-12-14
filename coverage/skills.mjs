import assert from 'node:assert/strict'
import {join} from 'node:path'
import {read} from '../src/policy.mjs'
import {base} from '../src/distribution.mjs'
import {report} from '../qualification/report.mjs'
import {hash} from '../trials/common.mjs'

const owner='ai-se-skill-factory'
const number=n=>String(n+1).padStart(2,'0')
export const combine=list=>{
  assert.ok(list.length&&list.every(x=>x===true||x===false||x===null))
  return list.includes(false)?false:list.includes(null)?null:true
}
export function skills(ledger){
  const names=ledger.map(item=>item.name)
  assert.equal(names.length,15)
  assert.equal(new Set(names).size,15)
  assert.ok(names.includes(owner))
  const groups=new Map()
  for(const {name,details} of ledger){
    const factory=name===owner
    const letters=factory?'ABCDEFGHIJKLMNOS':'ABCDEFGHIS'
    const ids=[...letters].flatMap(c=>Array.from({length:8},(_,i)=>c+number(i)))
    for(const [key,count] of [['T',20],['X',factory?52:0]])
      for(let i=0;i<count;i++)ids.push(key+number(i))
    assert.deepEqual(details.map(r=>r.id).sort(),ids.sort())
    for(const row of details){
      assert.equal(row.testId,name+'/'+row.id)
      const common=/^[A-I]/.test(row.id)
      const environment=/^O0[1-6]$/.test(row.id)
      const key=common?'common-'+row.id:environment?'product-suite':name+'-'+row.id
      if(!groups.has(key))groups.set(key,[])
      groups.get(key).push({...row,name})
    }
  }
  return [...groups].map(([key,group])=>{
    const common=key.startsWith('common-'),products=key==='product-suite'
    const first=group.find(r=>r.name===owner)??group[0]
    const factory=first.name===owner
    const count=common?15:products?6:1
    assert.equal(group.length,count)
    if(common)for(const r of group){
      assert.equal(r.check,first.check)
      assert.equal(r.pass,first.pass)
    }
    const check=products?'各製品・OSでの必須試験一式の不成立':(common?'共通':first.name)+' '+first.check
    const routing=first.id==='O07'||first.id==='O08'
    const expected=products?'両OSと3製品の6環境で全件確認':routing?
      '15本ごとに6環境、各3試行の全てで'+(first.id==='O07'?'対象80件中76件以上発動':'対象外80件中誤発動4件以下'):first.pass
    return {id:'SK-'+key,area:factory?'factory':'skills',check,expected,
      ok:combine(group.map(r=>r.ok)),critical:group.some(r=>r.critical),
      refs:group.map(r=>'coverage/evidence/skill-rows.json#/'+r.testId),
      appliesTo:routing||products?names:[...new Set(group.map(r=>r.name))],
      scope:common?'作成用を主担当とし15本を個別確認。全て合格の場合のみ合格':
        products?'環境ごとの記録は保持。全6環境が必要':routing?'ROADMAPの本試験条件。確認・複合各20件は別集計':first.method}
  })
}
export async function skillStudy(){
  const {ledger,summary}=await report()
  assert.deepEqual(summary,read(join(base,'qualification/evidence/results.json')))
  assert.equal(hash(ledger),summary.ledgerHash)
  assert.deepEqual(read(join(base,'coverage/evidence/skill-rows.json')),skillIndex(ledger))
  const rows=skills(ledger)
  assert.equal(new Set(rows.flatMap(r=>r.refs)).size,1600)
  return {rows,summary:{applied:summary.total,ledgerHash:summary.ledgerHash,documentChecks:72,
    environments:6,source:'0.16.3',adoption:summary.adoption}}
}
export function skillIndex(ledger){
  return Object.fromEntries(ledger.map(({name,bundle,details})=>[name,Object.fromEntries(
    details.map(({id,testId,ok,method,reason,requirement,owner})=>[id,{bundle,testId,ok,method,reason,requirement,owner}]))]))
}
