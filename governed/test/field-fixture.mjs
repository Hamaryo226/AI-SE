// Temporary, invented observations exercise the adjudicator only.
import assert from 'node:assert/strict'
import {mkdtempDisposableSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {read,digest} from '../src/policy.mjs'
import {plan} from '../tools/field.mjs'
import {prepare,template} from '../tools/field-coverage.mjs'

export function setup(t,target){
  const tmp=mkdtempDisposableSync(join(tmpdir(),'AI-SE 実機記録の点検-'))
  t.after(()=>tmp.remove())
  const dir=target??join(tmp.path,'架空の申告')
  const ids=target?plan().map(s=>s.id):prepare(dir)
  const file=name=>join(dir,name)
  const store=(name,data)=>writeFileSync(file(name),typeof data==='string'?data:JSON.stringify(data))
  const sheets=ids.map(id=>read(file(id+'.json')))
  const plans=ids.map(id=>read(file(id+'-coverage.json')))
  const save=index=>store(ids[index]+'.json',sheets[index])
  for(const [n,sheet] of sheets.entries()){
    for(const key of Object.keys(sheet.environment))sheet.environment[key]='fixture'
    sheet.environment.configurationHash=digest('test only '+sheet.id)
    sheet.environment.nodeVersion='v24.0.0'
    save(n)
  }
  function fixture(n,test){
    const id=ids[n]
    const task=plans[n].tests.find(x=>x.test===test)
    const row=sheets[n].tests.find(x=>x.id===test)
    const example=template(dir,id,test)
    assert.equal(example.source,null)
    assert.ok(Object.values(example.checks).every(v=>v===null))
    const data={...example,source:'field',at:'2021-04-01T10:00:00.000Z',observation:'架空の観測 '+id+' '+test,
      retest:'採点器の架空入力を再作成',checks:structuredClone(task.checks),rows:structuredClone(task.rows),
      handoffs:task.handoffs.map(route=>({...route,operator:id,transferHash:digest(route.from+' '+route.to),
        resumed:true,pendingPreserved:true}))}
    const raw='架空の秘匿済み観測 '+id+' '+test
    function write(change={},status='合格',body=raw){
      const proof=JSON.stringify({...data,witnessHash:digest(body),...change})
      store(data.witness,body)
      store(row.proof,proof)
      Object.assign(row,{observation:data.observation,at:data.at,status,sha256:digest(proof)})
      save(n)
    }
    write()
    return {data,write,row,raw}
  }
  return {dir,ids,sheets,plans,store,file,fixture,save}
}

