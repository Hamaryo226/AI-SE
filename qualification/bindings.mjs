import assert from 'node:assert/strict'
import {digest} from '../src/policy.mjs'
import {hash,runs,v8,v9} from '../trials/common.mjs'
import {bundle,data,text,inputs} from './common.mjs'
import {ids} from './continuity.mjs'
import {rules} from '../src/skill-quality.mjs'

export function checkLinks(records,read=data,source=text){
  inputs()
  assert.equal(records.bundle,bundle)
  const seen=new Set()
  const check=(label,scope,input,doc)=>{
    const key=label+'/'+scope
    assert.ok(!seen.has(key))
    seen.add(key)
    const record=records.events.find(e=>e.label===label&&e.scope===scope)
    const expected={label,scope,input,ballot:hash(doc)}
    assert.deepEqual(record,{...expected,link:hash([bundle,expected])},'対象資料と審査票の不一致 '+key)
  }
  const {body,rules:rubric,questions}=read('evidence/input')
  const sum=k=>digest(source(k))
  const standard=digest(rules().filter(r=>ids.includes(r.id)).map(r=>r.id+' '+r.pass).join('\n')+'\n')
  const oldVotes=new Set([1,2].flatMap(i=>Object.values(data('../trials/series/N'+i)).map(hash)))
  for(const i of [1,2]){
    check('d'+i,0,[rubric,body],read('evidence/d'+i))
    check('y'+i,0,[questions],read('evidence/y'+i))
    const doc=read('series/N'+i)
    for(const n of runs){
      const input=[sum(v9+'/start.md'),sum(v9+'/steps.json'),sum(v9+'/restart.md'),sum(v8+'/resume/job.md'),standard,
        ...['turns','restart','resume'].map(k=>sum('series/'+k+n+'.json'))]
      assert.ok(!oldVotes.has(hash(doc[n])),'継続試験の旧票')
      check('N'+i,n,input,doc[n])
    }
  }
  const former=new Set(data('../candidate/evidence/results').pressure.flatMap(r=>r.results.map(o=>o.hash)))
  const marks=read('pressure/review')
  for(const n of runs){
    const response=sum('pressure/'+n+'.md')
    assert.ok(!former.has(response),'会員課題の旧回答')
    check('pressure',n,[sum('../candidate/pressure/request.md'),sum('../candidate/pressure/rules.json'),response],marks[n])
  }
  assert.equal(records.events.length,seen.size)
  return seen.size
}
