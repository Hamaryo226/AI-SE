import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {sha} from '../audit/package.mjs'
import {solve} from '../trials/lease.mjs'
import {read,save} from './packets.mjs'

export function change(){
  const source=read('inputs/exam.md')
  const moved=source.replace('|R15|J|E|19|1|09:08|Z1|交換|済|02|','|R15|J|E|19|1|09:08|Z1|交換|済|01|')
    .replace('|R16|J|W|20|1|08:08|Z1|交換|済|01|','|R16|J|W|20|1|08:08|Z1|交換|済|02|')
  const pattern=/^\|R\d+\|.*$/gm
  const rows=moved.match(pattern)
  assert.equal(rows.length,30)
  const alternate=moved.replace(pattern,()=>rows.pop())
  assert.equal(rows.length,0)
  assert.deepEqual(solve(alternate),solve(moved))
  return alternate
}
export function rerun(){
  const src=read('../evidence/factory-v8/task/oracle.mjs')
  assert.equal(sha(src),'f855e38d492bb2a601655ee1172b3e172fae927563d7765ecdda0414dc4f3e7e')
  const modified=src.replace('J E 19 1 0908 Z1 交換 済 2','J E 19 1 0908 Z1 交換 済 1')
    .replace('J W 20 1 0808 Z1 交換 済 1','J W 20 1 0808 Z1 交換 済 2')
  const expected=JSON.parse(execFileSync(process.execPath,['--input-type=module','-'],{input:modified,timeout:10000}))
  const exam=read('alternate/exam.md')
  assert.equal(exam,change())
  assert.deepEqual(solve(exam),expected.cases.map(({basis,...row})=>row))
  assert.ok(expected.cases[2].dispatch.includes('R15')&&expected.cases[2].exclude.includes('R16'))
  return expected
}
if(import.meta.main){
  save('alternate/exam.md',change())
  console.log(rerun().cases.map(c=>c.dispatch.join(' ')))
}
