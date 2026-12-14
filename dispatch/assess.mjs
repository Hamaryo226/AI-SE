import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {digest,parseJson} from '../src/policy.mjs'

const raw=file=>readFileSync(new URL('exercise/'+file,import.meta.url))
const json=file=>parseJson(raw(file))
const keys=json('key.json')
const original=['H','M','X']
const proposal=['D','Q','T']
const revised=['B','K','Y']
const exact=(record,names)=>assert.deepEqual(Object.keys(record).sort(),[...names].sort())
const reports=name=>raw(name+'.md').toString()
export function grade(names,pair){
  assert.equal(pair.length,2)
  assert.equal(keys.length,13)
  assert.equal(keys.filter(k=>k.critical).length,10)
  for(const judge of pair)exact(judge,names)
  return names.map(name=>{
    const response=reports(name)
    const lines=response.trimEnd().split(/\r?\n/)
    const missed=[],disputed=[]
    let critical=0
    for(const judge of pair)exact(judge[name],keys.map(k=>k.id))
    for(const key of keys){
      const agreed=pair.map(judge=>{
        const record=judge[name][key.id]
        assert.ok(Array.isArray(record))
        const [hit,refs,note]=record
        assert.equal(typeof hit,'boolean')
        assert.equal(record.length,hit?2:3)
        if(!hit)assert.ok(typeof note==='string'&&note.trim())
        assert.ok(Array.isArray(refs)&&(!hit||refs.length))
        assert.equal(new Set(refs).size,refs.length)
        for(const ref of refs)assert.ok(Number.isSafeInteger(ref)&&ref>0&&lines[ref-1]?.trim(),name+'/'+key.id+'/'+ref)
        return hit
      })
      if(agreed[0]!==agreed[1])disputed.push(key.id)
      if(!agreed.every(Boolean))missed.push(key.id)
      else if(key.critical)critical++
    }
    return {name,sha256:digest(response),missed,disputed,critical,total:keys.length-missed.length,
      action:critical<10?'return':missed.length?'review':'development-only'}
  })
}

function verifyRecord(file,paths){
  const lines=raw(file).toString().trimEnd().split(/\r?\n/)
  assert.deepEqual(lines,paths.map(path=>digest(readFileSync(new URL('../'+path,import.meta.url)))+'  '+path))
}

export function results(){
  verifyRecord('initial.sha256',['dispatch/exercise/task.md','dispatch/exercise/key.json',
    'preview/skills/ai-se-migration/SKILL.md'])
  for(const [version,folder] of [['revision','proposal'],['second','revised'],['third','third']]){
    verifyRecord(version+'.sha256',['SKILL.md','references/compare.md','scripts/compare.mjs']
      .map(k=>'dispatch/'+folder+'/ai-se-migration/'+k))
  }
  const first=grade([...original,...proposal],[json('judge1.json'),json('judge2.json')])
  const last=grade(revised,[json('repeat1.json'),json('repeat2.json')])
  const third=grade([...'FSW'],[json('round1.json'),json('round2.json')])
  assert.equal(new Set([...first,...last,...third].map(r=>r.sha256)).size,12)
  return {original:first.slice(0,3),proposal:first.slice(3),revised:last,third,
    scope:'development-only',humanApproval:'pending'}
}
if(import.meta.main)console.log(JSON.stringify(results(),null,2))
