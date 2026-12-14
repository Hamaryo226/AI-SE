import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {combineMarks} from '../src/pilot-audit.mjs'

const file=name=>readFileSync(new URL('../evidence/comparison-v11/'+name,import.meta.url),'utf8')
const json=name=>JSON.parse(file(name+'.json'))

test('v0.11 監査時の採点記録を固定し、過去の判定の差し替えを検出する',()=>{
  const hash=name=>createHash('sha256').update(file(name)).digest('hex')
  assert.equal(hash('grading.json'),'8daf407e51c300f622a922cd3708007176a45013e09f463117871c73ee7a74ba')
  for(const [name,digest] of Object.entries(json('grading').records))assert.equal(hash(name),digest,name)
})

test('v0.11 合否と保留の全9通りを確認し、両者が未判定でも合否に加算しない',()=>{
  const vote=marks=>({x:{marks,basis:'採点規則の試験用'}})
  const pair=[vote('111000???1'),vote('10?10?10?0')]
  for(const ballots of [pair,pair.toReversed()])
    assert.deepEqual(combineMarks(['x'],ballots).x,{marks:'1???0?????',pass:1,fail:1,pending:8})
})

test('v0.11 公開試行表の18行を割当・原回答・採点票から直接照合する',()=>{
  const key=json('key')
  const oracle=json('../comparison-prep/oracle')
  const labels={N:'手順なし',X:'公式手順',Y:'AI-SE'}
  const stages={initial:'前',revised:'後'}
  const cells=file('trials.md').split(/\r?\n/).filter(line=>line.includes('](answers/'))
  const marks=kind=>{
    const a=json(kind+'1'),b=json(kind+'2')
    return id=>Array.from(a[id].marks,(ch,i)=>ch===b[id].marks[i]&&ch!=='?'?(ch==='1'?'○':'×'):'△').join('')
  }
  const writing=marks('draft'),reasoning=marks('answer')
  const expected=key.use.map(({stage,arm,trial,id})=>{
    const d=key[stage].find(r=>r.arm===arm&&r.trial===trial)?.id
    const draft=d?'[本文](drafts/'+d+'.md)・[メモ](notes/'+d+'.md)':'—'
    const answer=json('answers/'+id)
    assert.equal(answer.cases.length,4)
    for(const [i,c] of answer.cases.entries()){
      for(const k of ['id','go','hold','out','changed'])assert.deepEqual(c[k],oracle.cases[i][k],id+' '+k)
    }
    return '| '+[labels[arm]+' '+stages[stage],trial,draft,d?writing(d):'—',
      '['+id+'](answers/'+id+'.json)','一致',reasoning(id)].join(' | ')+' |'
  })
  assert.equal(expected.length,18)
  assert.deepEqual(cells.sort(),expected.sort())
})
