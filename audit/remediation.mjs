import assert from 'node:assert/strict'
import {combineVotes} from './quality.mjs'

// Rebuild the work list from the paired ballots, independent of the summarized counts.
export function remediation(entries,quality){
  const data=key=>JSON.parse(entries.get(key+'.json'))
  const read=key=>data('evidence/portfolio-v10/'+key)
  const source=read('summary'),{assignments}=read('review-lock'),subjects=read('subjects')
  const rubric=['be','fi'].flatMap(file=>data('docs/skill-quality-'+file))
    .sort((a,b)=>a.id<b.id?-1:1)
  const matrix=Array.from({length:64},(_,i)=>'BCDEFGHI'[i>>3]+'0'+(i%8+1))
  assert.deepEqual(rubric.map(r=>r.id),matrix)
  const cases=source.summary.map(({name,code,bundleHash,critical},i)=>{
    const row=quality.portfolio.rows[i],subject=subjects[code]
    assert.equal(row.name,name)
    assert.equal(subject.source,'skills/'+name)
    assert.equal(subject.bundleHash,bundleHash)
    const groups=Object.keys(assignments).filter(k=>assignments[k].includes(code))
    assert.equal(groups.length,1)
    const sheets=[1,2].map(n=>groups[0]+n)
    const forms=sheets.map(k=>read(k)[code])
    const lines=[...entries].filter(([file])=>file.startsWith(subject.source+'/'))
      .reduce((n,[,bytes])=>n+bytes.toString().split('\n').filter(line=>line.trim()).length,0)
    const votes=combineVotes(...forms,lines)
    const failed=rubric.filter((rule,n)=>rule.critical&&votes[n]===false).map(r=>r.id)
    assert.deepEqual(failed,critical)
    assert.equal(failed.length,row.critical)
    const proposal=quality.proposals.items[i]
    assert.equal(proposal.name,name)
    return {name,code,bundleHash,ballots:sheets.map(k=>'evidence/portfolio-v10/'+k+'.json'),
      failed,reviewNotes:forms.map(r=>r.note),proposalRegressions:proposal.regressed}
  })
  const criteria=rubric.filter(r=>cases.some(c=>c.failed.includes(r.id))).map(rule=>({
    ...rule,affected:cases.filter(c=>c.failed.includes(rule.id)).length
  }))
  const total=criteria.reduce((n,r)=>n+r.affected,0)
  assert.equal(total,quality.portfolio.critical)
  assert.equal(new Set(cases.map(c=>c.name)).size,15)
  return {total,criteria,cases,adopted:false}
}
