import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parseTrialJson} from '../../preview/src/trial-json.mjs'
import {digest} from '../../preview/src/policy.mjs'

const bytes=key=>readFileSync(new URL('../'+key,import.meta.url))
const data=key=>parseTrialJson(bytes('evidence/'+key+'.json'))
const expected={
  A:{paired:4,previous:2,candidate:3,net:1,improved:['B','D'],regressed:['C'],missing:['E']},
  B:{paired:7,previous:4,candidate:3,net:-1,improved:['O'],regressed:['J','M'],missing:['N','R']},
  C:{paired:0,previous:null,candidate:null,net:null,improved:[],regressed:[],missing:['U','V','W']}
}

test('スキル評価担当の3稿を照合し、完全対なしの表記差を保存',()=>{
  for(const [file,pin] of [
    ['task.md','2ab1015c169ad4a0c54305771b3732547569026ba47146083897a72f0d5b2c9f'],
    ['ai-se-skill-evaluator.md','6ab645f787928dc5972153af5a1fdd219c06bf4a3eb8c4f374d00b7c7da16efa'],
    ['revised.md','4350b2db5c356660dea73a746c64ea81bbdbd05b62b148cc2d77728882ded557'],
    ['third.md','dc81dfc63516c38e6bb490576cb7d0cd50301821de425efa072cbd4c4b5650e3']
  ])assert.equal(digest(bytes('proposal/'+file)),pin)
  for(const round of ['retest','second','third'])for(const agent of ['a','b','c']){
    const result=data(round+'-'+agent)
    assert.deepEqual(Object.keys(result).sort(),['A','B','C'])
    for(const [id,{note,handoff,...row}] of Object.entries(result)){
      assert.ok(note.trim()&&handoff.trim())
      const prior=round==='retest'&&agent!=='a'&&id==='C'
      assert.deepEqual(row,prior?{...expected.C,previous:0,candidate:0}:expected[id])
    }
  }
})

test('第2稿で不足した3件を残し、第3稿の二者の記録と9件の判定を照合する',()=>{
  const issues=name=>{
    const result=data(name),missing=[]
    assert.deepEqual(Object.keys(result).sort(),['a','b','c'])
    for(const [user,group] of Object.entries(result)){
      assert.deepEqual(Object.keys(group).sort(),['A','B','C'])
      for(const [id,review] of Object.entries(group)){
        assert.equal(typeof review.ok,'boolean')
        assert.ok(review.reason.trim())
        if(!review.ok)missing.push(user+id)
      }
    }
    return missing.sort()
  }
  assert.deepEqual(issues('recheck'),['aA','aB','cB'])
  assert.notDeepEqual(data('recheck-third'),data('independent-third'))
  for(const name of ['recheck-third','independent-third'])assert.deepEqual(issues(name),[])
})
