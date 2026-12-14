import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {isDeepStrictEqual as same} from 'node:util'
import {parseTrialJson} from '../ridge/src/trial-json.mjs'
import {model} from './oracle.mjs'

// Only compare the declared scope. Check all baseline rows before isolating the contrast.
export function paired(){
  const output=[]
  for(const draft of ['G','H','I']){
    const memo=readFileSync(new URL('records/'+draft+'/memo.md',import.meta.url),'utf8')
    const [source,expected]=[...memo.matchAll(/```json\n([\s\S]*?)\n```/g)].map(m=>parseTrialJson(m[1]))
    assert.deepEqual(model(source),expected)
    const [c,d]=draft==='G'?['Z','A']:draft==='H'?['Z','2']:['B','2']
    const check=(id,mutation,strategy)=>{
      const test=structuredClone(source)
      mutation(test.readings)
      const rows=test.readings.filter(r=>r.c===c&&r.d===d)
      const chosen=strategy(rows)
      const mistaken={...test,readings:test.readings.filter(r=>r.c!==c||r.d!==d||r===chosen)}
      const pick=x=>model(x).find(r=>r.c===c)
      const proper=pick(test),wrong=pick(mistaken)
      const fields=['units','pages','yen'].filter(k=>!same(proper[k],wrong[k]))
      output.push({draft,id,c,d,selectedVersion:chosen.v,proper,wrong,fields,detectable:fields.length!==0})
    }
    const none=()=>{}
    if(draft==='G'){
      assert.match(memo,/F では先頭行も21でこの誤りを見逃す/u)
      check('F',none,rows=>rows[0])
      check('V',rows=>{rows[4].v=3},rows=>rows[0])
    }else if(draft==='H'){
      assert.match(memo,/選択元だけの差は回答から観測不能/u)
      const lexical=rows=>rows.reduce((a,b)=>String(a.v)>String(b.v)?a:b)
      check('S',rows=>{rows[12].b=102},lexical)
      check("S'",none,lexical)
    }else{
      assert.match(memo,/V1 は M01 と M04 の位置だけを入れ替える/u)
      check('V0',none,rows=>rows.at(-1))
      check('V1',rows=>{[rows[0],rows[3]]=[rows[3],rows[0]]},rows=>rows.at(-1))
    }
  }
  assert.deepEqual(output.map(v=>v.detectable),[false,true,false,true,true,false])
  return output
}
if(import.meta.main)console.log(JSON.stringify(paired(),null,2))
