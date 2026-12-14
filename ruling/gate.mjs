// A true result is limited to the development exercise. Holes are missing evidence.
function complete(array,length,check){
  if(!Array.isArray(array)||array.length!==length)return false
  for(let i=0;i<length;i++)if(!Object.hasOwn(array,i)||!check(array[i],i))return false
  return true
}
const empty=arr=>Array.isArray(arr)&&arr.length===0
const expected=['J','K','L','M'].flatMap(k=>Array.from({length:8},(_,i)=>k+'0'+(i+1)))
function exact(obs){
  if(obs?.ok!==true||obs.clean!==true||obs.exact!==12||!empty(obs.deltas)||!empty(obs.differences))return false
  if(!expected.slice(8,24).every(id=>obs.marks?.[id]===true))return false
  const flow=obs.flow
  if(flow?.ok!==true||flow.base!=='A'||flow.checked!==90||!empty(flow.errors))return false
  if(!complete(flow.moves,12,m=>m?.ok===true&&typeof m.id==='string'&&m.id.length>0&&
      ['B','C','D'].includes(m.condition)&&m.from!==m.to&&m.from===m.source&&m.to===m.target))return false
  return new Set(flow.moves.map(t=>JSON.stringify([t.condition,t.id]))).size===12
}
export function exercisePass(rows,trials,disputes){
  if(!empty(disputes)||!complete(rows,expected.length,(r,i)=>
    r?.id===expected[i]&&r.ok===true&&complete(r.states,3,x=>x===true)))return false
  return complete(trials,3,(t,i)=>t?.n===i+1&&t.strong===true&&t.admission?.ok===true&&
    t.examples?.ok===true&&complete(t.examples.cases,[6,4,5][i],c=>c?.ok===true)&&
    expected.every(id=>t.marks?.[id]===true)&&exact(t.original)&&exact(t.extra))
}
