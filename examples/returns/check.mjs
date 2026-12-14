// Conditional examples only. Keep candidate totals distinct from fulfilment and billing.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const raw=readFileSync(new URL('problem.md',import.meta.url),'utf8')
const rows=raw.split('\n').filter(x=>/^\|[AB1-8]\|/.test(x)).map(x=>x.split('|').slice(1,-1))
const day=date=>Date.parse('2028-'+date+'T00:00:00Z')/86400000
export function evaluate(rule){
  const stock=new Map(),requests=new Map(),items=[]
  let count=0,amount=0
  for(const [corp,slip,line,date,size,used,price] of rows.slice(0,3))
    stock.set([corp,slip,line].join('/'),{start:day(date),available:Number(size)-Number(used),price:Number(price)})
  assert.ok(['reserve','accept-first','reject-first'].includes(rule))
  for(const [no,corp,id,slip,line,date,size,state] of rows.slice(3)){
    const key=corp+'/'+id,body=JSON.stringify([slip,line,date,size,state])
    const row=stock.get([corp,slip,line].join('/'))
    const age=day(date)-row.start+1
    const n=Number(size),old=requests.get(key)
    let status,accepted=0
    if(old)status=body===old?'再掲':'競合保留'
    else{
      requests.set(key,body)
      if(age<1||age>7)status='期限外'
      else if(n>row.available)status='枠不足'
      else if(state==='未確認'&&rule!=='accept-first'){
        status=rule==='reserve'?'検品待ち・枠確保':'開封済みと仮定'
        if(rule==='reserve')row.available-=n
      }else{
        row.available-=n
        accepted=n
        status='候補'
      }
    }
    count+=accepted
    amount+=accepted*row.price
    items.push({no:Number(no),age,status,accepted,increment:accepted*row.price})
  }
  return {rule,count,amount,items,confirmed:false}
}
if(import.meta.main)console.log(JSON.stringify(['reserve','accept-first','reject-first'].map(evaluate),null,2))
