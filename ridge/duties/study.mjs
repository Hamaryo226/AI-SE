// Run the distributed command on the exact synthetic history and held-out operation cases.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {base,release} from '../src/distribution.mjs'
import {digest} from '../src/policy.mjs'
import {vocabulary,evaluate} from './check.mjs'
import {routes,checkActors} from '../relay/routes.mjs'

export function study(){
  const root=base
  const dir='examples/story',rel='relay/examples/'
  const prefix=[dir,dir+'/history.json',rel+'checkpoint.json','9e8b2abc92ce5c2369c7a5cf794f80d78c7c7255c9a6e3a456b25d1242e1f0d6']
  const examples='duties/examples/'
  const run=(args,status)=>{
    const p=spawnSync(process.execPath,['ai-se.mjs','duties',...args],{cwd:root,encoding:'utf8',timeout:15000})
    assert.equal(p.status,status,p.stdout)
    assert.equal(p.stderr,'')
    const observed=JSON.parse(p.stdout)
    for(const k of ['executionAllowed','startNextSprint','approvalTransferred','publicationApproved','deliveryVerified'])assert.equal(observed[k],false)
    return {args,exit:p.status,observed}
  }
  const read=['check',...prefix,examples+'spec.json',examples+'read.json','30cfe0da27aecf64c402d3514764bc34cc55637156fe91e2015b61670026aab7']
  const change=['check',...prefix,examples+'spec.json',examples+'change.json','db6ea3c2be6251d379b2b267719dcb782f2538ef54d4930008d4565a0587be0c']
  const series=[run(read,0),run(change,2),run(read,0)]
  assert.deepEqual(series[0],series[2])
  assert.deepEqual(series[1].observed.issues,[{row:3,code:'OPERATION_OUTSIDE_ROLE'}])
  const paired=run(['preflight',...prefix,rel+'spec.json',examples+'paired.json','ac3cc12daeef78620e5bb7b5893960fab8ee7d184cf701cb4aec9aa98dc8a541',
    rel+'observed','c8f53b80fe5235fb1fe1c4e4cdced82ffd5cbfeda7ccef3e16af4f6c081e91f0'],0)
  const roleTable=vocabulary()
  const ops=[...new Set(Object.values(roleTable).flat())].sort()
  const matrix=Object.entries(roleTable).map(([role,declared])=>{
    const document='roles/ai-se-'+role+'.md'
    const raw=fs.readFileSync(join(base,document))
    const names=[role,...Object.keys(routes[role])]
    const actors=Object.fromEntries(names.map(k=>[k,'actor-'+k]))
    checkActors(actors,[role])
    const actor=actors[role]
    const items=[{id:'A',owner:actor},{id:'B',owner:'another'}]
    const spec={actors,senders:[role],items}
    const check=item=>ops.filter(operation=>evaluate(spec,[{role,actor,item,operation}]).status==='consistent')
    const owner=check('A'),other=check('B')
    assert.deepEqual(owner,declared.toSorted())
    return {role,document,sha256:digest(raw),owner,other}
  })
  const trials=matrix.length*ops.length*2
  const consistent=matrix.flatMap(r=>[...r.owner,...r.other]).length
  assert.equal(trials,624)
  assert.equal(consistent,84)
  return {release,subject:release,series,paired,ops,matrix,
    counters:{trials,consistent,hold:trials-consistent},
    scope:'統合版CLIの分担案・草案の合成検査。製品での操作制御や実行許可を含まない。',
    executionAllowed:false,publicationApproved:false,humanAcceptance:'pending'}
}
if(import.meta.main)console.log(JSON.stringify(study()))
