import {oracle} from './oracle.mjs'
import assert from 'node:assert/strict'
import {digest} from '../verified/src/policy.mjs'
import {chain} from './freeze.mjs'
import {json,outputs,raw,utf} from './dispatch.mjs'
import {fields,gradeInputs,checkVotes} from './blind.mjs'
import {measure} from './meter.mjs'
import {score,inspectLabels} from './score.mjs'

export function layout(text,note){
  // Observed subset: one single-line name and description each, no YAML parser.
  const match=/^---\r?\n([^\r\n]+)\r?\n([^\r\n]+)\r?\n---\r?\n/.exec(text)
  const header=!!match&&['name','description'].every(k=>match.slice(1).some(line=>
    line.startsWith(k+': ')&&line.slice(k.length+2).trim()))
  const body=text.slice(match?.[0].length??0)
  const chars=[...body].length,memo=[...note].length
  return {header,chars,memo,format:header&&!!body.trim()&&!!note.trim()&&chars<=2500&&memo<=1000}
}
export function evaluate(job,votes,key){
  const data=outputs(job).map(k=>raw(k))
  const [a,b]=votes
  const disagree=fields[job.task].filter(k=>a[k]!==b[k])
  const common={...job,disagree}
  if(job.task==='create'){
    const shape=layout(...data.map(utf))
    const core=['rules','revision','limits']
    const quality=shape.format&&core.every(k=>a[k]&&b[k])
    return {...common,...shape,quality,tests:a.tests&&b.tests}
  }
  const objective=score(data[0],key)
  const critical=a.critical||b.critical
  const full=votes.map(v=>fields.use.slice(0,4).reduce((n,k)=>n+v[k],0))
  return {...common,...objective,inspection:inspectLabels(data[0],key),critical,full,quality:objective.exact&&!critical&&full.every(n=>n===8)}
}

export function aggregate(rows){
  const results=[]
  for(const stage of ['initial','revised'])for(const arm of ['N','X','Y']){
    const group=rows.filter(r=>r.stage===stage&&r.arm===arm)
    const made=group.filter(r=>r.task==='create')
    const used=group.filter(r=>r.task==='use')
    assert.equal(made.length,arm==='N'?0:3)
    assert.equal(used.length,6)
    const valid=used.filter(r=>r.format)
    const sum=k=>valid.length?valid.reduce((n,r)=>n+r[k],0):null
    const count=(rows,k)=>rows.filter(r=>r[k]).length
    const unknown=used.reduce((n,r)=>n+r.inspection.unknown,0)
    const allReadableFalseGo=unknown===216?null:used.reduce((n,r)=>n+(r.inspection.wrongGo??0),0)
    const pairs=[1,2,3].filter(i=>used.filter(r=>r.trial===i&&r.exact).length===2).length
    results.push({arm,stage,created:made.length,core:count(made,'quality'),examples:count(made,'tests'),
      answers:used.length,format:valid.length,exact:count(used,'exact'),pairs,
      different:sum('different'),falseGo:sum('falseGo'),deltaError:sum('deltaError'),deltaConflict:sum('deltaConflict'),
      unknown,allReadableFalseGo,critical:count(used,'critical'),strict:count(used,'quality'),
      creationDisputes:made.filter(r=>r.disagree.length).length,answerDisputes:used.filter(r=>r.disagree.length).length})
  }
  return results
}

export function report(source=null){
  const {plan,inputs,verified,previous}=chain('check',source)
  const assignment=json('review/assignment')
  const record={previous,assignment:digest(raw('review/assignment.json')),inputs:gradeInputs(plan,assignment)}
  assert.deepEqual(json('review/record'),record)
  const votes={}
  for(const [k,ids] of Object.entries(assignment.batches)){
    const data=json('review/'+k)
    checkVotes(k[0]==='c'?'create':'use',ids,data)
    for(const id of ids)(votes[id]??=[])[Number(k[1])-1]=data[id]
  }
  const agreement={}
  for(const [task,dimensions] of Object.entries(fields)){
    const ids=plan.jobs.filter(j=>j.task===task).map(j=>j.id)
    agreement[task]=Object.fromEntries(dimensions.map(k=>{
      const tally={}
      for(const id of ids){
        const tuple=votes[id].map(v=>String(v[k])).join('/')
        tally[tuple]=(tally[tuple]??0)+1
      }
      return [k,{pairs:ids.length,same:ids.filter(id=>votes[id][0][k]===votes[id][1][k]).length,tally}]
    }))
  }
  const key=json('task/key')
  assert.deepEqual(oracle(utf(raw('task/exam.md'))),key)
  const schedule=[],observations=[],rows=[],amendments=[]
  for(const j of plan.jobs){
    const {id}=j
    if(j.task==='amend'){
      const text=utf(raw(outputs(j)[0]))
      const chars=[...text].length
      amendments.push({id,arm:j.arm,chars,valid:!!text.trim()&&chars<=800})
      continue
    }
    const hashes={conditionHash:plan.conditionHash,inputHash:inputs[id]}
    const row=evaluate(j,votes[id],key)
    rows.push(row)
    schedule.push({...j,...hashes})
    const outputHash=digest(JSON.stringify(outputs(j).map(k=>digest(raw(k)))))
    observations.push({id,...hashes,outputHash,quality:row.quality,
      inputTokens:null,outputTokens:null,elapsedMs:null,costMicroYen:null,receipt:null})
  }
  return {summary:aggregate(rows),guides:plan.guides,verifiedPackets:verified,amendments,agreement,
    reviewRecord:digest(raw('review/record.json')),rows,measurement:measure(schedule,observations),
    publicationApproved:false,productVerified:false,superiority:null}
}
if(import.meta.main)process.stdout.write(JSON.stringify(report(process.argv[2]),null,2)+'\n')
