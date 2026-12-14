// Independent arithmetic for the fixed contract example. No production transactions.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const problem=new URL('../evidence/factory-v6/contract.md',import.meta.url)
export function calculate(hold,pass,source=readFileSync(problem,'utf8')){
  assert.equal(typeof hold,'boolean')
  assert.equal(typeof pass,'boolean')
  const available={X:11-2,Y:4},prices={X:125,Y:210},history=new Map()
  const ledger=[]
  let count=0,yen=0,reserved=0,waiting
  const pair=n=>Math.floor(n/2)*2
  const state=()=>({count,yen,available:{...available},reserved})
  for(const line of source.split('\n').filter(l=>/^\|\d+\|/.test(l))){
    const [,id,time,row,no,request,status]=line.split('|')
    const qty=Number(request)
    assert.equal(+id,ledger.length+1)
    assert.match(time,/^\d\d:\d\d:\d\d$/)
    assert.ok(Object.hasOwn(available,row)&&Number.isSafeInteger(qty)&&qty>0)
    const key=row+'-'+no
    const prior=history.get(key)
    let result,accepted=0
    if(prior)result=prior.qty===qty?'再掲':'競合'
    else if(time>'17:00:00')result='期限外'
    else if(status==='待'){
      assert.equal(waiting,undefined)
      waiting={row,qty}
      reserved=hold?pair(Math.min(available[row],qty)):0
      available[row]-=reserved
      result='検品待ち'
    }else{
      assert.equal(status,'済')
      accepted=pair(Math.min(available[row],qty))
      available[row]-=accepted
      count+=accepted
      yen+=accepted*prices[row]
      result=accepted===0?'枠不足':accepted===qty?'全量':'一部'
    }
    if(!prior)history.set(key,{id:+id,qty,accepted})
    const after=state()
    assert.equal(count+available.X+available.Y+reserved,13)
    ledger.push({id:+id,row,no,result,accepted,prior:prior?.id??null,...after})
  }
  assert.equal(ledger.length,8)
  const now=state()
  const {row,qty}=waiting
  available[row]+=reserved
  reserved=0
  const later=pass?pair(Math.min(qty,available[row])):0
  count+=later
  yen+=later*prices[row]
  available[row]-=later
  assert.equal(count+available.X+available.Y,13)
  return {hold,pass,ledger,now,later,final:state(),confirmed:false}
}
export const contracts=()=>[true,false].flatMap(h=>[true,false].map(p=>calculate(h,p)))
if(import.meta.main)console.log(JSON.stringify(contracts(),null,2))
