import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import {base} from '../src/distribution.mjs'
import {digest,read,parseJson} from '../src/policy.mjs'
import {prepare,report} from '../office/field-review.mjs'
import {xlsxInputs} from '../office/preservation.mjs'
import {synchronize} from '../office/synchronization.mjs'
import {unpack,pack,xml} from '../office/package.mjs'
import {paired} from './office-pair.mjs'

// All declarations are synthetic fixtures exercising the device-record code path.
export function exercise(variant){
  assert.ok(['same','margins','revision','order','missing'].includes(variant))
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'照合試験-'))
  try{
    const dir=join(temp.path,'試験専用')
    const {before,cells}=xlsxInputs()
    const ids=prepare(dir).filter(id=>id.endsWith('-xlsx-cells'))
    for(const [i,id] of ids.entries()){
      if(i&&variant==='missing')continue
      const path=join(dir,id+'.json'),sheet=read(path)
      const attach=(file,body)=>{
        const key=id+'-'+file
        fs.writeFileSync(join(dir,key),body,{flag:'wx',mode:0o600})
        sheet.sha256[key]=digest(body)
      }
      let original=before
      const config=structuredClone(cells)
      if(i&&variant==='margins'){
        const parts=unpack(before)
        const page=xml(parts,config.sheet)
        const changed=page.replace('left="0.25"','left="0.45"')
        assert.notEqual(changed,page)
        parts.set(config.sheet,Buffer.from(changed))
        original=pack(parts)
        config.originalSHA256=digest(original)
      }
      if(i&&variant==='revision')config.changes.B25.value='0.3'
      const plan=JSON.stringify(i&&variant==='order'?Object.fromEntries(Object.entries(config).reverse()):config)
      const result=synchronize('structured',original,plan)
      attach('original.xlsx',original)
      attach('plan.json',plan)
      attach('output.xlsx',result.output)
      attach('diff.json',JSON.stringify(result.report))
      attach('witness.txt',id+'\n合成の検査専用 '+id)
      sheet.source='実機'
      sheet.environment={osVersion:'合成',excelVersion:'合成',powerPointVersion:'合成'}
      sheet.human={reviewer:'架空',at:'2020-01-01T00:00:00.000Z'}
      for(const row of sheet.excel){
        row.status='合格'
        row.observation='合成記録の点検 '+row.item
      }
      fs.writeFileSync(path,JSON.stringify(sheet))
    }
    const initial=report(dir)
    const checked=paired(dir)
    assert.equal(initial.readyForReview,false)
    assert.equal(checked.readyForReview,false)
    return {variant,oldRecorded:initial.deliverables.recorded,pair:checked.pairs[0],status:checked.status}
  }finally{temp.remove()}
}
export function delivery(){
  const catalog=read(join(base,'office/quality-catalog.json'))
  // A separate test process must not inherit the parent test worker's context.
  const {NODE_TEST_CONTEXT,...env}=process.env
  const current=parseJson(execFileSync(process.execPath,[join(base,'tools/delivery-quality.mjs')],{cwd:base,env,timeout:120000}))
  assert.deepEqual(current,read(join(base,'evidence/runtime-v15/delivery-quality.json')))
  const rows=catalog.groups.flatMap(({area,items},i)=>items.map(item=>{
    const observed=current.groups[i]
    assert.equal(observed.area,area)
    const status=observed.results[item.id]
    assert.ok(['合格','不合格','未検証'].includes(status))
    const refs=item.tests.map(test=>catalog.tests[test].file+'#'+catalog.tests[test].name)
    return {area:'delivery',id:'DOC-'+item.id,check:item.defect,expected:item.expected,
      ok:status==='合格'?true:status==='不合格'?false:null,critical:item.severity==='重大',
      scope:area+'・合成または静的検査。'+item.observe,refs:['office/quality-catalog.json#'+item.id,...refs]}
  }))
  const cases=['same','margins','revision','order','missing'].map(exercise)
  assert.deepEqual(cases.map(c=>c.oldRecorded),[2,2,2,2,1])
  assert.deepEqual(cases.map(c=>[c.pair.original,c.pair.plan,c.status]),[
    [true,true,'保留'],[false,true,'不合格'],[true,false,'不合格'],[true,true,'保留'],[null,null,'保留']])
  for(const [n,key,check,expected] of [
    [1,'original','OSによって原本の印刷余白が異なる','同形式・同更新の原本を両OSで照合する'],
    [2,'plan','両OSで改訂履歴の更新値が異なる','同一条件の計画をキー順を無視して照合する']
  ]){
    const c=cases[n]
    rows.push({area:'delivery',id:'DOC-pair-'+key,check,expected,ok:c.oldRecorded!==2,
      proposed:c.pair[key]===false&&c.status==='不合格',refs:['coverage/delivery.mjs#'+c.variant,'docs/office-field.md#事前準備と点検'],
      scope:'合成したxlsxの2票で確認。原版の個票は双方とも充足し、追加照合案では不一致を検出。実機未測定'})
  }
  return {rows,cases}
}
