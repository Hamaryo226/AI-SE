// Replay grades, not model invocations. All inputs are local development fixtures.
import fs from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {base} from '../src/distribution.mjs'
import {read,digest} from '../src/policy.mjs'
import {assessWork} from '../src/assessment.mjs'
import {report} from './factory-report.mjs'
const root=join(base,'evidence')
const bytes=file=>fs.readFileSync(file)
export function study(){
  const creation=report()
  assert.deepEqual(creation,read(join(root,'factory-v5/results.json')))
  const outputs={}
  for(const task of ['primary','transfer','primary2','transfer2','returns']){
    const stock=task!=='returns'
    const dir=stock?join(root,'factory-v5',task):join(root,'returns')
    const prompt=stock?'reservation/'+(task.startsWith('primary')?'problem':'transfer'):'returns/problem'
    assert.deepEqual(bytes(join(dir,'problem.md')),bytes(join(base,'examples',prompt+'.md')))
    const versions=read(join(dir,'plan.json')).versions
    if(stock){
      const repeat=task.endsWith('2')
      for(const [condition,name] of [['a','none'],[repeat?'c':'b','previous'],[repeat?'d':'c','candidate']]){
        const expected=creation.results.find(x=>x.condition===condition).trials[0]
        assert.equal(expected.skillHash,versions[name])
      }
    }else{
      assert.equal(versions.none,'without-skill')
      assert.equal(versions.candidate,digest(bytes(join(dir,'r1/ai-se-return-check/SKILL.md'))))
    }
    const assessment=assessWork(dir,join(dir,'key.json'),join(dir,'marks.json'),bytes(join(dir,'key.sha256.txt')).toString().trim())
    assert.deepEqual(assessment,read(join(dir,'report.json')))
    outputs[task]={conditions:assessment.groups,losses:assessment.losses,duplicateContent:assessment.duplicateContent}
  }
  return {scope:'合成事例に対する既存の採点記録を再集計。発動・製品の受入は未判定。',
    generation:creation.results.map(({condition,totals,sum,critical})=>({condition,totals,sum,critical})),
    changes:creation.comparisons,outputs,publicationApproved:false}
}
if(import.meta.main)console.log(JSON.stringify(study(),null,2))
