// Measure only serialized byte lengths and local fixture elapsed time. Tokens are not estimated.
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {base} from '../src/distribution.mjs'
import {digest,read} from '../src/policy.mjs'
import {checkSource} from './check-study-source.mjs'
import {inspectSkill} from '../src/skill-review.mjs'
const get=name=>readFileSync(join(base,'evidence',name),'utf8')
export function guideLengths(file){
  const bytes=readFileSync(file)
  const flags=checkSource(bytes)
  assert.ok(flags.originalMatches&&flags.revisedMatches)
  const text=new TextDecoder('utf8',{fatal:true}).decode(bytes).replaceAll('\r\n','\n')
  const p=text.slice(0,text.indexOf('### Package and Present'))+'\n## 作成指針への補足\n\n'+get('factory-v7/feedback/p/overlay.md')
  const q=get('factory-v7/ai-se-skill-factory/SKILL.md'),r=get('factory-v8/ai-se-skill-factory/SKILL.md')
  const result=Object.fromEntries(Object.entries({p,q,r}).map(([k,s])=>[k,{bytes:Buffer.byteLength(s),hash:digest(s)}]))
  const trial=read(join(base,'evidence/factory-v8/locked.json'))
  for(const k of ['p','q'])assert.equal(result[k].hash,trial.guides[k])
  return result
}
const median=values=>values.slice().sort((a,b)=>a-b)[Math.floor(values.length/2)]
const evidence=k=>read(join(base,'evidence/assurance-v9/'+k+'.json'))
export function payloadReview(packet=evidence('payload'),lookup=evidence('discovery'),guide=evidence('guides')){
  const names=Object.keys(read(join(base,'evidence/assurance-v9/matrix.json')).build)
  const factory='ai-se-skill-factory'
  // The original archive pins both runtimes. Never attribute this capture to a later build.
  const release='0.9.0'
  assert.equal(packet.release,release)
  assert.equal(lookup.release,release)
  assert.equal(lookup.version,packet.client)
  assert.equal(lookup.hookRuntime,'48f934d69549f6c071be7fe1a19724f5a32d89bb3c314b1137f4b7f0e9a499d0')
  assert.equal(lookup.policyRuntime,'3be0fe2e98e101e1f68ac4e4df764a12c07f73345d5427eef08c42f108e7d83c')
  assert.ok(lookup.discovered===true&&lookup.trials.length===3)
  assert.equal(packet.tokens,null)
  assert.equal(packet.cost,null)
  assert.equal(lookup.os,packet.os)
  for(const t of lookup.trials){
    assert.deepEqual(t.skills,names)
    assert.ok(t.discoveryOk===true&&t.complete===true&&t.hookDefinitionsMatch===true&&t.skillErrors===0&&t.hookErrors===0)
    assert.deepEqual(t.hooks.map(h=>h.eventName).sort(),['postToolUse','preToolUse'])
    const configured=t.hooks.every(h=>h.enabled===true&&['trusted','managed'].includes(h.trustStatus))
    assert.equal(t.configured,configured)
    for(const k of ['distributed','review'])assert.deepEqual(t.hooks,packet[k].hooks)
  }
  for(const key of ['distributed','review']){
    const path=key==='distributed'?'skills':'evidence/factory-v8'
    assert.equal(inspectSkill(join(base,path,factory)).bundleHash,packet[key].bundle)
  }
  const measures=[]
  for(const mode of ['distributed','review']){
    for(const selection of mode==='distributed'?[[],...names.map(s=>[s]),names]:[[factory]]){
      const group=packet.trials.filter(t=>t.mode===mode&&JSON.stringify(t.selection)===JSON.stringify(selection))
      assert.deepEqual(group.map(t=>t.n),[1,2,3])
      for(const t of group){
        assert.equal(t.calls,1)
        assert.deepEqual(t.loaded,selection)
        assert.ok([t.localMs,t.inputBytes,t.requestBytes].every(Number.isSafeInteger))
        assert.ok(t.inputBytes>0&&t.requestBytes>t.inputBytes&&t.localMs>=0)
      }
      measures.push({mode,selection,medianInputBytes:median(group.map(t=>t.inputBytes)),medianLocalMs:median(group.map(t=>t.localMs))})
    }
  }
  assert.equal(packet.trials.length,54)
  const all=measures.find(m=>m.selection.length===15).medianInputBytes
  const selected=median(measures.filter(m=>m.selection.length===1&&m.mode==='distributed').map(m=>m.medianInputBytes))
  assert.equal(guide.p.bytes,28408)
  for(const [k,version] of [['q','v7'],['r','v8']]){
    assert.equal(guide[k].bytes,Buffer.byteLength(get('factory-'+version+'/ai-se-skill-factory/SKILL.md')))
  }
  const prior=read(join(base,'evidence/factory-v8/results.json')).byGroup
  const frozen=read(join(base,'evidence/factory-v8/locked.json'))
  for(const k of ['p','q']){
    assert.equal(guide[k].hash,frozen.guides[k])
    assert.equal(prior[k].passed,prior[k].total)
    assert.equal(prior[k].critical.length,0)
  }
  assert.equal(guide.r.hash,digest(get('factory-v8/ai-se-skill-factory/SKILL.md')))
  return {scope:'Codex CLI と端末内の固定応答先。input 配列を再直列化したUTF-8バイト数。意味判断・モデル応答性能・トークンの測定を含まない。',
    runs:packet.trials.length,all,selected,percentFewer:Number((100*(1-selected/all)).toFixed(1)),tokens:null,cost:null,
    explicitLoaded:true,hookTrusted:lookup.trials.every(t=>t.configured),guide,measures,publicationApproved:false}
}
if(import.meta.main){
  const result=process.argv.length===3?guideLengths(process.argv[2]):payloadReview()
  console.log(JSON.stringify(result,null,2))
}
