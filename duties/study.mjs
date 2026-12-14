// Run the distributed command on the exact synthetic history and held-out operation cases.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {base} from '../summit/src/distribution.mjs'
import {digest} from '../summit/src/policy.mjs'
import {vocabulary,evaluate} from './check.mjs'
import {routes,checkActors} from '../summit/relay/routes.mjs'

export function study(){
  const root=join(base,'..')
  const dir='summit/examples/story',rel='summit/relay/examples/'
  const prefix=[dir,dir+'/history.json',rel+'checkpoint.json','9e03eb86a21deb7a9e0e1acf1af2b06c7299b2d384a2a0c03f940f341abbccdc']
  const examples='duties/examples/'
  const run=(args,status)=>{
    const p=spawnSync(process.execPath,['duties/cli.mjs',...args],{cwd:root,encoding:'utf8',timeout:15000})
    assert.equal(p.status,status,p.stdout)
    assert.equal(p.stderr,'')
    const observed=JSON.parse(p.stdout)
    for(const k of ['executionAllowed','startNextSprint','approvalTransferred','publicationApproved','deliveryVerified'])assert.equal(observed[k],false)
    return {args,exit:p.status,observed}
  }
  const read=['check',...prefix,examples+'spec.json',examples+'read.json','be9412417e6ddeeb90acf1cdf4617053826e9e4c0431ad9cf29539629859a735']
  const change=['check',...prefix,examples+'spec.json',examples+'change.json','dea18156bfe68c4194ecab80156e5a9a1cc9957881b58c242c87d35bc439d3f6']
  const series=[run(read,0),run(change,2),run(read,0)]
  assert.deepEqual(series[0],series[2])
  assert.deepEqual(series[1].observed.issues,[{row:3,code:'OPERATION_OUTSIDE_ROLE'}])
  const paired=run(['preflight',...prefix,rel+'spec.json',examples+'paired.json','9b4a71df2f3b67b96b8023c06f5d7e8b6e9799cb00f03f5fc123fb1893f25153',
    rel+'observed','40c1efb996697126fcf028e80f15588550f4a9d9dd9775ffdce4ecec0e5d8e49'],0)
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
  return {release:'0.16.34',subject:'0.16.29',series,paired,ops,matrix,
    counters:{trials,consistent,hold:trials-consistent},
    scope:'追加コマンド単体の合成検査。台帳のROLE-029は統合検証版での再試験まで保留。',
    executionAllowed:false,publicationApproved:false,humanAcceptance:'pending'}
}
if(import.meta.main)console.log(JSON.stringify(study()))
