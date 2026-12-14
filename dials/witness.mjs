import assert from 'node:assert/strict'
import fs from 'node:fs'
import {digest} from '../ridge/src/policy.mjs'
import {parseTrialJson as parse} from '../ridge/src/trial-json.mjs'
import {model} from './oracle.mjs'

// 行参照は元の入力に結び付ける。移動後も振り直さず、検針値には混ぜない。
function sample(draft,manifest){
  const memo='dials/records/'+draft+'/memo.md'
  const bytes=fs.readFileSync(new URL('../'+memo,import.meta.url))
  const entries=manifest.filter(s=>s.endsWith('  '+memo))
  assert.deepEqual(entries,[digest(bytes)+'  '+memo],memo+' が改訂時の記録と一致しません')
  const text=bytes.toString('utf8')
  let input,expected,refs
  if(draft==='F'){
    const [,month,contracts]=text.match(/月は (\d{4}-\d\d)、contracts は (\[.*?\])、readings/)
    const table=text.match(/^\|参照\|c\|d\|v\|event\|a\|b\|out\|in\|\n.+\n((?:\|\d+\|.+\n)+)/m)[1]
    refs=[]
    const readings=table.trim().split('\n').map(line=>{
      const [ref,c,d,v,event,a,b,out,start]=line.slice(1,-1).split('|')
      refs.push(ref)
      const row={c,d,v:parse(v),event,a:parse(a),b:parse(b)}
      if(event==='X')return {...row,out:parse(out),in:parse(start)}
      assert.deepEqual([out,start],['–','–'])
      return row
    })
    input={month,contracts:parse(contracts),readings}
    expected=parse(text.match(/^    (\[\{.+\}\])$/m)[1])
  }else{
    const blocks=[...text.matchAll(/^(```|~~~)json\n([\s\S]*?)\n\1$/gm)]
    assert.equal(blocks.length,2)
    input=parse(blocks[0][2])
    expected=parse(blocks[1][2])
    refs=input.readings.map((_,i)=>draft==='D'?'S'+(i+1):'A'+String(i+1).padStart(2,'0'))
  }
  assert.deepEqual(model(input),expected,memo+' の基準回答')
  const rows=input.readings.map((row,i)=>({ref:refs[i],row}))
  return {draft,memo,text,rows,expected,input}
}

const faults={
  末尾採用:group=>[group.at(-1)],
  先頭固定:group=>[group[0]],
  版の文字列比較:group=>{
    const last=group.map(({row})=>String(row.v)).sort().at(-1)
    return group.filter(({row})=>String(row.v)===last)
  }
}

function contrast(source,id,d,fault,changed=null){
  const {draft,memo,text,rows,input,expected}=source
  const lines=text.split('\n')
  const index=lines.findIndex(s=>new RegExp('^\\| *'+id+'\\s').test(s))
  assert.ok(index>=0,memo+' に '+id+' がありません')
  const claim=lines[index]
  const cells=claim.split('|').map(cell=>cell.trim())
  const change=draft==='D'?cells[2]:cells[1].slice(id.length).trim()
  const target=({row})=>row.c==='Z'&&row.d===d
  const run=order=>model({...input,readings:order.map(item=>item.row)})
  function check(order){
    const group=order.filter(target)
    const max=Math.max(...group.map(({row})=>row.v))
    const numeric=group.filter(({row})=>row.v===max)
    const chosen=faults[fault](group)
    // 対象機だけ選び方を替え、同じ計算で他機を含む契約合計まで調べる。
    const summarize=(answer,selected)=>{
      const {units,pages,yen}=answer.find(r=>r.c==='Z')
      const unit=units.find(([name])=>name===d)[1]
      assert.ok([unit,pages,yen].every(Number.isSafeInteger))
      return {refs:selected.map(item=>item.ref),unit,pages,yen}
    }
    const answer=run(order)
    if(order.every(item=>rows.includes(item)))assert.deepEqual(answer,expected)
    const proper=summarize(answer,numeric)
    const wrong=summarize(run(order.filter(item=>!target(item)||chosen.includes(item))),chosen)
    const difference=['unit','pages','yen'].filter(k=>proper[k]!==wrong[k])
    return {order:group.map(({ref,row})=>[ref,row.v]),proper,wrong,difference,detected:difference.length>0}
  }
  const before=check(rows),after=changed?check(changed):null
  const detected=before.detected||Boolean(after?.detected)
  assert.ok(detected,memo+' '+id+' で出力に差がありません')
  return {draft,id,memo,line:index+1,claim,change,fault,c:'Z',d,before,after,detected}
}

export function witness(){
  const manifest=fs.readFileSync(new URL('revised.sha256',import.meta.url),'utf8').split('\n')
  const [D,E,F]=[...'DEF'].map(draft=>sample(draft,manifest))
  const swap=(rows,a,b)=>rows.with(a,rows[b]).with(b,rows[a])
  const raised=F.rows.map(item=>item.ref==='02'?{...item,row:{...item.row,v:11}}:item)
  return [
    contrast(D,'V1','2','版の文字列比較'),
    contrast(D,'V2','2','末尾採用',[D.rows.at(-1),...D.rows.slice(0,-1)]),
    contrast(E,'D2','m2','版の文字列比較'),
    contrast(E,'D3','m2','末尾採用',swap(E.rows,6,0)),
    contrast(F,'A1','D2','先頭固定',raised),
    contrast(F,'A2','D2','先頭固定',swap(F.rows,0,1))
  ]
}
if(import.meta.main)console.log(JSON.stringify(witness(),null,2))
