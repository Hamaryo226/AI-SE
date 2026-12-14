import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import test from 'node:test'
import {base} from '../src/distribution.mjs'
import {read,digest} from '../src/policy.mjs'
const root=join(base,'evidence/evaluator')
const bytes=k=>readFileSync(join(root,k))
const data=k=>read(join(root,k+'.json'))
const {results}=data('expected')
const cases=['case1','case2','case3','case4']

test('評価担当への出題時の資料・独立正解と採点後の回答・票を別々に照合',()=>{
  for(const [file,sha] of [
    ['inputs.sha256','39e2f8ea05aedf4474aac28a21d575f58d7731e2e29cba201dc0b593da3855ce'],
    ['reviews.sha256','82d10cc774661cf5ff1b8a1b7c30c7136d9447f1bf5b472dcef59976751efe56']
  ]){
    const content=bytes(file)
    assert.equal(digest(content),sha)
    for(const line of content.toString().trim().split('\n')){
      const [hash,key]=line.split('  ')
      assert.equal(digest(bytes(key)),hash,key)
    }
  }
})
test('倉庫別4ケースで評価担当3人の分類と比較の分母・正答数・率・差が独立正解に一致',()=>{
  for(const n of [1,2,3]){
    const row=data('answer'+n)
    assert.deepEqual(Object.keys(row).sort(),['exercise','notes','results'])
    assert.deepEqual(row.results,results)
    assert.deepEqual(Object.keys(row.notes).sort(),cases)
    assert.ok([...Object.values(row.notes),row.exercise].every(s=>typeof s==='string'&&s.trim().length>=12))
  }
})
test('評価担当の根拠と調整例を各2票で判定し、単独での再現性も確認',()=>{
  const judges=[1,2].map(n=>data('judge'+n))
  for(const judge of judges){
    assert.deepEqual(Object.keys(judge),['1','2','3'])
    for(const ballot of Object.values(judge)){
      assert.deepEqual(Object.keys(ballot).sort(),[...cases,'exercise'])
      for(const vote of Object.values(ballot)){
        assert.deepEqual(Object.keys(vote).sort(),['ok','reason'])
        assert.equal(vote.ok,true)
        assert.ok(typeof vote.reason==='string'&&vote.reason.trim().length>=12)
      }
    }
  }
  for(const n of [1,2,3])assert.notDeepEqual(judges[0][n],judges[1][n])
})
for(const k of cases)test('倉庫別の独立正解をpairs CLIの出力・終了値で再現 '+k,()=>{
  const expected=results[k],path=join(root,k+'.json')
  const run=spawnSync(process.execPath,[join(base,'ai-se.mjs'),'pairs',path],{encoding:'utf8'})
  assert.equal(run.status,{compared:0,hold:2,invalid:1}[expected.status])
  const {previous,candidate,cases:planned}=data(k)
  if(expected.status==='invalid'){
    assert.equal(expected.reason,'conditions')
    assert.notEqual(previous.conditions,candidate.conditions)
    assert.equal(run.stdout,'')
    assert.match(run.stderr,/比較を停止/)
    return
  }
  const {unpaired,versions,conditions,sha256,planned:count,...actual}=JSON.parse(run.stdout)
  assert.equal(sha256,digest(bytes(k+'.json')))
  assert.equal(count,planned.length)
  assert.deepEqual(versions,{previous:previous.version,candidate:candidate.version})
  assert.equal(conditions,previous.conditions)
  assert.equal(conditions,candidate.conditions)
  const groups={previous:[],candidate:[],both:[]}
  for(const {id,missing} of unpaired){
    if(missing.length===2)assert.deepEqual(missing,['previous','candidate'])
    groups[missing.length===2?'both':missing[0]].push(id)
  }
  assert.deepEqual({...actual,unpaired:groups},expected)
})
