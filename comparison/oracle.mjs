// Independent check of this particular published exam, not a general table reader.
import assert from 'node:assert/strict'

function status(rows){
  if(rows.some(r=>r.x==='否'&&r.y==='否'))return 'no'
  return rows.every(r=>r.x==='可'&&r.y==='可')?'try':'hold'
}
function subtitles(rows){
  let points=12
  const ready=new Set(),labels={}
  for(const group of ['特急','通常']){
    for(const r of rows.filter(r=>r.group===group)){
      let label=status([r])
      const cost=r.n+(ready.has(r.kind)?0:2)
      if(label==='try'){
        label=cost<=points?'go':'hold'
        if(label==='go'){
          ready.add(r.kind)
          points-=cost
        }
      }
      labels[r.id]=label
    }
  }
  return rows.map(r=>labels[r.id])
}
function orders(rows){
  const stock={白:4,茶:3},labels={}
  for(const group of new Set(rows.map(r=>r.group))){
    const set=rows.filter(r=>r.group===group)
    let label=status(set)
    if(label==='try'){
      const after={...stock}
      for(const r of set)after[r.kind]-=r.n
      label=Object.values(after).every(n=>n>=0)?'go':'hold'
      if(label==='go')Object.assign(stock,after)
    }
    labels[group]=label
  }
  return rows.map(r=>labels[r.group])
}
export function oracle(exam){
  function run(prefix,allocate,change){
    const rows=exam.split('\n').filter(s=>s.startsWith('|'+prefix)).map((line,i)=>{
      const [,id,group,kind,n,x,y]=line.split('|')
      assert.equal(id,prefix+(i+1))
      assert(/^[1-9]\d*$/.test(n))
      assert([x,y].every(v=>['可','否','―'].includes(v)))
      return {id,group,kind,n:Number(n),x,y}
    })
    assert.equal(rows.length,9)
    const before=allocate(rows)
    change(rows)
    const after=allocate(rows)
    const changed=rows.filter((r,i)=>before[i]!==after[i]).map(r=>r.id)
    return {before,after,changed}
  }
  assert(exam.includes('a の正式訂正は A2 の乙を「可」に変更。'))
  assert(exam.includes('b の正式訂正は B1 の個数を1に変更。'))
  return {a:run('A',subtitles,rows=>{rows[1].y='可'}),b:run('B',orders,rows=>{rows[0].n=1})}
}
