import assert from 'node:assert/strict'
import {solve,changes} from '../folios/check.mjs'
import {wave} from './keys.mjs'
import {read} from './score.mjs'

const blocks=id=>[...read('records/'+id+'/memo.md').toString()
  .matchAll(/^(?:~~~|```)json\n([\s\S]*?)^(?:~~~|```)/gm)].map(m=>JSON.parse(m[1]))
const replace=(rows,id,patch)=>rows.map(r=>r.id===id?{...r,...patch}:r)
const counts=arr=>['配布対象外','旧版待ち','本冊待ち','配布可'].map(k=>arr.filter(r=>r.new===k).length)
const allow=(rows,ids)=>rows.map(r=>ids.includes(r.id)?{...r,new:'配布可'}:r)
const accepted=(rows,id,ids)=>allow(replace(rows,id,{old:'完了'}),ids)
function mutate(rows,rule){
  if(rule==='fallback'){
    // Substitute another site's unique document only where the local reference is absent.
    const result=solve(rows)
    for(const [i,r] of rows.entries()){
      if(result[i].new!=='本冊待ち'||rows.some(p=>p.site===r.site&&p.doc===r.base)) continue
      const matches=rows.filter(p=>p.doc===r.base)
      if(matches.length===1 && result.find(p=>p.id===matches[0].id).new==='配布可'){
        // The substitution in this control affects a leaf only.
        assert.ok(!rows.some(p=>p.site===r.site&&p.base===r.doc))
        result[i].new='配布可'
      }
    }
    return result
  }
  if(rule==='noteOverride') return solve(rows).map((r,i)=>rows[i].note?{...r,new:'配布可'}:r)
  return solve(rows,rule)
}
export function folioControls(){
  const results=[]
  function pair(id,before,after,rule,normal,wrong,totals){
    assert.deepEqual(before.map(r=>r.id),after.map(r=>r.id))
    const edits=before.flatMap((r,i)=>[...new Set([...Object.keys(r),...Object.keys(after[i])])]
      .filter(k=>r[k]!==after[i][k]).map(k=>[r.id,k]))
    assert.equal(edits.length,1)
    const phases=[before,after].map((rows,i)=>{
      const right=solve(rows),bad=mutate(rows,rule)
      assert.deepEqual(right,wave(rows))
      assert.deepEqual(right,normal[i],id+' normal')
      assert.deepEqual(bad,wrong[i],id+' wrong')
      assert.deepEqual([counts(right),counts(bad)],totals[i],id+' totals')
      return {correct:counts(right),wrong:counts(bad),differences:changes(right,bad)}
    })
    assert.ok(phases.some(p=>p.differences.length))
    results.push({id,edits,rule,impact:changes(...normal),phases})
  }
  const [a,p]=blocks('F1'),p1=accepted(p,'C','ABC'),p2=allow(p,'E'),p3=replace(p,'F',{new:'旧版待ち'})
  pair('F1-P',a,replace(a,'C',{proof:'受理'}),'oneHop',[p,p1],[allow(p,'A'),p1],
    [[[1,3,4,1],[1,3,3,2]],[[1,2,2,4],[1,2,2,4]]])
  pair('F1-S',a,replace(a,'D',{site:'西'}),'sameDoc',[p,p2],[allow(p,'ABE'),allow(p,'ABE')],
    [[[1,3,4,1],[1,3,1,4]],[[1,3,3,2],[1,3,1,4]]])
  pair('F1-R',a,replace(a,'F',{scope:'対象'}),'oldFirst',[p,p3],[p3,p3],
    [[[1,3,4,1],[0,4,4,1]],[[0,4,4,1],[0,4,4,1]]])
  pair('F1-N',a,replace(a,'E',{note:'x'}),'noteOverride',[p,p],[p,p2],
    [[[1,3,4,1],[1,3,4,1]],[[1,3,4,1],[1,3,3,2]]])
  const [b,q]=blocks('F2'),b1=replace(b,'C',{proof:'受理'}),q1=accepted(q,'C','ABC'),q2=allow(q1,'E')
  pair('F2-1',b,b1,'onlyPrior',[q,q1],[q,accepted(q,'C','C')],
    [[[1,4,4,1],[1,4,4,1]],[[1,3,2,4],[1,3,4,2]]])
  pair('F2-2',b1,replace(b1,'E',{site:'東'}),'fallback',[q1,q2],[q2,q2],
    [[[1,3,2,4],[1,3,1,5]],[[1,3,1,5],[1,3,1,5]]])
  pair('F2-3',b,replace(b,'C',{note:'x'}),'trustComment',[q,q],[q,q1],
    [[[1,4,4,1],[1,4,4,1]],[[1,4,4,1],[1,3,2,4]]])
  const [c,proof,note,r,s]=blocks('F3')
  pair('F3-B',c,replace(c,proof.id,proof),'oneHop',[r,s],[allow(r,'1'),s],
    [[[1,2,4,1],[1,2,3,2]],[[1,1,2,4],[1,1,2,4]]])
  pair('F3-C',c,replace(c,note.id,note),'noteOverride',[r,r],[r,allow(r,'5')],
    [[[1,2,4,1],[1,2,4,1]],[[1,2,4,1],[1,2,3,2]]])
  return results
}
if(import.meta.main) console.log(JSON.stringify(folioControls(),null,2))
