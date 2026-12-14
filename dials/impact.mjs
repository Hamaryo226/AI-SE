import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {model} from './oracle.mjs'
import {parseTrialJson} from '../ridge/src/trial-json.mjs'

export function impact(){
  const text=readFileSync(new URL('records/E/memo.md',import.meta.url),'utf8')
  const [input,actual]=[...text.matchAll(/~~~json\n([\s\S]*?)\n~~~/g)].map(m=>parseTrialJson(m[1]))
  assert.ok(text.includes('指定のない出力欄は基準どおり。')&&text.includes('D3 A の A07 と A01 の位置だけ交換'))
  const other=structuredClone(input),r=other.readings
  ;[r[6],r[0]]=[r[0],r[6]]
  for(const x of [input,other])assert.deepEqual(model(x),actual)
  const before=model(input,'last-row'),after=model(other,'last-row')
  const difference=(a,b)=>a.flatMap((row,i)=>['units','pages','yen'].filter(k=>JSON.stringify(row[k])!==JSON.stringify(b[i][k])).map(k=>row.c+'.'+k))
  assert.deepEqual([before[0].pages,before[0].yen,after[0].pages,after[0].yen],[156,94,176,142])
  const changed=difference(actual,after)
  assert.deepEqual(changed,['Z.units','Z.pages','Z.yen','A.units'])
  return {memo:'E',case:'D3',actual,before,after,changed,claimValid:false}
}
if(import.meta.main)console.log(JSON.stringify(impact(),null,2))
