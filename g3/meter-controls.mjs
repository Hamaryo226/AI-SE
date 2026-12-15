// Synthetic controls transcribed from the three hash-pinned memos.
// Apply the competing rule to the stated scope, and recalculate downstream fields.
import {model} from '../dials/oracle.mjs'
import {read} from './score.mjs'
import {isDeepStrictEqual as equal} from 'node:util'
import assert from 'node:assert/strict'

export function meterControls(){
  const output=[]
  function check(caseId,rule,correct,wrong,expected,alternate){
    assert.deepEqual(correct,expected,caseId+' 正')
    assert.deepEqual(wrong,alternate,caseId+' 誤')
    output.push({caseId,rule,correct,wrong,distinguishable:!equal(correct,wrong)})
  }
  function table(id){
    const text=read('records/'+id+'/memo.md').toString()
    const readings=text.split('\n').filter(s=>/^(?:\|\d+\||    \d+ )/.test(s))
      .map(s=>{
        const [,c,d,v,x,y,z,out,start]=s.trim().replace(/^\||\|$/g,'').split(/\|| +/)
        const [event,a,b]=id==='D2'?[z,x,y]:[x,y,z]
        const value=n=>n==='null'?null:Number(n)
        return {c,d,v:+v,event,a:value(a),b:value(b),...(event==='X'?{out:value(out),in:value(start)}:{})}
      })
    const base=JSON.parse(text.match(/^\[\{"c".+$/m)?.[0]??text.match(/^    (\[\{"c".+)$/m)[1])
    const contracts=base.map(r=>r.c)
    assert.deepEqual(model({contracts,readings:id==='D1'?readings.slice(0,6):readings}),base)
    return readings
  }
  const change=(rows,n,patch)=>rows.with(n-1,{...rows[n-1],...patch})
  const calc=(rows,c,fault)=>model({contracts:[c],readings:rows},fault)[0]
  const view=r=>[r.units,r.pages,r.yen]
  const price=(r,free,low)=>{
    const n=Math.max(0,r.pages-free)
    return Math.floor((16*Math.min(n,low)+24*Math.max(0,n-low))/10)
  }
  const h=table('D1'),m=h.slice(0,6)
  const numeric=(id,rows,c,expected,other)=>{
    const row=calc(rows,c)
    const units=row.units.toSorted(([a],[b])=>parseInt(a.replace('K',''))-parseInt(b.replace('K','')))
    check(id,'機番数値順',view(row),view({...row,units}),expected,other)
  }
  numeric('D1-M2',m,'Z',[[['K10',131],['K2',20],['K3',0]],151,82],[[['K2',20],['K3',0],['K10',131]],151,82])
  const a=change(m,1,{b:111})
  check('D1-M3','機番だけで集約',view(calc(a,'A')),view(calc(a,'A','merge-contracts')),
    [[['K2',101]],101,1],[[['K2',20]],20,0])
  function early(id,rows,correct,wrong){
    const r=calc(rows,'Z')
    check(id,'超過50枚目から高率',[r.pages,r.yen],[r.pages,price(r,100,49)],correct,wrong)
  }
  early('D1-M4a',change(m,4,{b:50}),[150,80],[150,80])
  early('D1-M4b',change(m,4,{b:52}),[152,84],[152,85])
  const held=calc(h,'Z')
  assert.deepEqual(view(held),[[['K10','不整合'],['K2','競合'],['K3','欠測']],null,null])
  const hMissing=h.filter(r=>r.d==='K2'&&r.c==='Z'&&r.v===2).some(r=>r.b===null)
  check('D1-H7','同版で欠測を競合より優先',held.units[1][1],hMissing?'欠測':held.units[1][1],'競合','欠測')
  check('D1-H','区間相殺',view(held),view(calc(h,'Z','net-only')),view(held),[[['K10',30],['K2','競合'],['K3','欠測']],null,null])
  const corrected=change(change(h,7,{b:10}),8,{out:180})
  const known=[['K10',131],['K2',20],['K3','欠測']]
  check('D1-H8','判明分だけ課金',view(calc(corrected,'Z')),view(calc(corrected,'Z','charge-known')),
    [known,null,null],[known,151,82])
  assert.deepEqual(calc(change(corrected,9,{a:7}),'Z'),calc(m,'Z'))
  for(const [event,b,fault,n,yen] of [['N',9,'auto-wrap',9999,23717],['R',10,'accept-equal',10000,23720]]){
    const input=[{...m[0],event,b}]
    check('D1-'+event,fault,view(calc(input,'A')),view(calc(input,'A',fault)),
      [[['K2','不整合']],null,null],[[['K2',n]],n,yen])
  }
  const b=table('D2')
  function z(id,rows,wrong,expected,other){
    check(id,wrong,view(calc(rows,'Z')),view(calc(rows,'Z',wrong)),expected,other)
  }
  const Z=[[['10',112],['2',40]],152,84],Zhold=[[['10',112],['2','欠測']],null,null]
  z('D2-B',change(b,12,{note:'x'}),'keep-note',Z,[[['10',112],['2','競合']],null,null])
  for(const swap of [false,true]){
    const rows=swap?b.with(0,b[3]).with(3,b[0]):b
    const first=rows.filter((r,i)=>rows.findIndex(s=>s.c===r.c&&s.d===r.d)===i)
    check('D2-C'+Number(swap),'先頭だけ',view(calc(rows,'Z')),view(calc(first,'Z')),Z,swap?Zhold:Z)
  }
  z('D2-D0',b,'price-each',Z,[Z[0],152,19])
  z('D2-D1',change(b,3,{b:88}),'price-each',[[['10',110],['2',40]],150,80],[[['10',110],['2',40]],150,16])
  numeric('D2-E',change(b,14,{d:'10'}),'Q',[[['10',0],['2',100]],100,0],[[['2',100],['10',0]],100,0])
  for(const n of [100,101]){
    const rows=change(b,15,{b:n+10})
    check('D2-F'+n,'四捨五入',calc(rows,'F').yen,calc(rows,'F','round-yen').yen,n===100?0:1,n===100?0:2)
  }
  const nullPair=[null,151].map(end=>({c:'M',d:'x',v:1,event:'N',a:0,b:end}))
  const promoted=change(nullPair,2,{v:2})
  check('D2-H1','欠測先決',view(calc(nullPair,'M')),view(calc(nullPair.filter(r=>r.b===null),'M')),
    [[['x','競合']],null,null],[[['x','欠測']],null,null])
  check('D2-H2','旧版の欠測を残す',view(calc(promoted,'M')),view(calc(promoted.filter(r=>r.b===null),'M')),
    [[['x',151]],151,82],[[['x','欠測']],null,null])
  const c=table('D3')
  const full=[[['10',70],['2',30],['D',52]],152,84]
  numeric('D3-M',c,'Z',full,[[['2',30],['10',70],['D',52]],152,84])
  z('D3-6',change(c,6,{v:4}),'use-prior',[[['10',70],['2','欠測'],['D',52]],null,null],full)
  z('D3-5',change(c,5,{b:11}),'prefer-last',[[['10',70],['2','競合'],['D',52]],null,null],
    [[['10',70],['2',31],['D',52]],153,87])
  const merged=change(c,8,{b:10})
  const unit=calc(merged,'B').units.find(([d])=>d==='b')
  const repeated=merged.filter(r=>r.c==='B'&&r.d==='b'&&r.v===2)
  check('D3-8','同版複数を一律競合',unit,repeated.length>1?['b','競合']:unit,['b',2],['b','競合'])
  const hundred=calc(change(c,2,{b:101}),'A')
  check('D3-2','100枚目から課金',hundred.yen,price(hundred,99,50),0,1)
  early('D3-4a',change(c,4,{b:50}),[150,80],[150,80])
  early('D3-4b',change(c,4,{b:51}),[151,82],[151,83])
  return output
}
if(import.meta.main) console.log(JSON.stringify(meterControls(),null,2))
