// Test-only mutations of in-memory module text. No files or product settings changed.
import {registerHooks} from 'node:module'
import assert from 'node:assert/strict'
const targets={
  hook:['../ridge/tools/hook-coverage.mjs',"row.gate='hook';return",
    "row.gate='hook';if(id==='normal-deny')execute(()=>false);return"],
  lookup:['../member-system/work/03-lookup/lookup.mjs','contract: latest.contract, feeYen: latest.feeYen',
    'contract: data.members.find(r=>r.memberId===memberId && r.tenant!==tenant).contract, feeYen: latest.feeYen'],
  payment:['./account.mjs','if(previous) {','if(false && previous) {']
}
const fault=process.env.G2_FAULT
if(fault) assert.ok(Object.hasOwn(targets,fault))
export let injected=false
registerHooks({
  load(url,context,next){
    const module=next(url,context)
    const hook=url===new URL(targets.hook[0],import.meta.url).href
    const match=fault && url===new URL(targets[fault][0],import.meta.url).href
    if(!hook && !match) return module
    let source=String(module.source)
    // Observe raw rows before the built-in inspector, even on a failing implementation.
    if(hook) source+='\nexport {run as rawTrials}\n'
    if(match){
      const [,before,after]=targets[fault]
      assert.equal(source.split(before).length,2)
      source=source.replace(before,after)
      injected=true
    }
    return {...module,source}
  }
})
