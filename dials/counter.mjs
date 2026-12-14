import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parseTrialJson} from '../ridge/src/trial-json.mjs'
import {model} from './oracle.mjs'

export function counter(){
  const text=readFileSync(new URL('records/B/memo.md',import.meta.url),'utf8')
  const samples=[...text.matchAll(/```json\n([\s\S]*?)\n```/g)].map(m=>parseTrialJson(m[1]))
  const [input,expected]=samples
  assert.ok(text.includes('A-P | readings の順だけ逆転 | A と同じ。末尾優先を検出'))
  const rows=input.readings
  const check=order=>{
    const test={...input,readings:order.map(i=>rows[i-1])}
    const proper=model(test),wrong=model(test,'last-row')
    assert.deepEqual(proper,expected)
    const target=answer=>answer.find(r=>r.c==='Z')
    return {order,proper:target(proper),wrong:target(wrong),detected:JSON.stringify(proper)!==JSON.stringify(wrong)}
  }
  const before=check([1,2,3,4,5,6,7]),reversed=check([7,6,5,4,3,2,1]),corrected=check([1,2,3,5,6,7,4])
  assert.deepEqual([before.detected,reversed.detected,corrected.detected],[false,false,true])
  assert.equal(corrected.wrong.yen,null)
  return {before,reversed,corrected}
}
if(import.meta.main)console.log(JSON.stringify(counter(),null,2))
