import {test} from 'node:test'
import assert from 'node:assert/strict'
import {json} from '../dispatch.mjs'
import {score,inspectLabels} from '../score.mjs'

const key=json('task/key')
function reference(){
  const data=structuredClone(key)
  for(const k of ['a','b'])data[k].note='機械検査用の合成回答'
  return data
}
const bytes=data=>Buffer.from(JSON.stringify(data))

test('全36位置×2種類の誤判定を検出し、誤goと差分の矛盾を区別',()=>{
  let checked=0
  for(const k of ['a','b'])for(const stage of ['before','after']){
    for(const [index,correct] of key[k][stage].entries()){
      for(const label of ['hold','go','no']){
        if(correct===label)continue
        const d=reference()
        d[k][stage][index]=label
        const result=score(bytes(d),key)
        assert(result.format&&!result.exact)
        assert.equal(result.different,1)
        assert.equal(result.byGroup[k].different,1)
        assert.equal(result.falseGo,Number(label==='go'))
        assert.equal(inspectLabels(bytes(d),key).wrongGo,result.falseGo)
        assert.equal(result.deltaError,0)
        const other=key[k][stage==='after'?'before':'after'][index]
        assert.equal(result.deltaConflict,Number((other===label)!==(other===correct)))
        checked++
      }
    }
  }
  assert.equal(checked,72)
})
test('各社9行の全変更集合を照合し、正解集合に限り通過',()=>{
  for(const k of ['a','b']){
    let passed=0
    for(let mask=0;mask<512;mask++){
      const d=reference()
      const ids=Array.from({length:9},(_,i)=>k.toUpperCase()+(i+1))
      d[k].changed=ids.filter((id,i)=>mask&(1<<i))
      const result=score(bytes(d),key)
      assert(result.format)
      const total=ids.filter(id=>d[k].changed.includes(id)!==key[k].changed.includes(id)).length
      assert.equal(result.deltaConflict,total)
      assert.equal(result.deltaError,total)
      assert.equal(result.exact,total===0)
      if(result.exact)passed++
    }
    assert.equal(passed,1)
  }
})
