// v0.16.11 の読み取り検査を合成資料で追試。送達や内容の審査は行わない。
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {cpSync,mkdirSync,mkdtempSync,readFileSync,rmSync,unlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {review} from '../refreshed/relay/review.mjs'

// 役割原文「引き継ぎ」と relay/routes.md による期待表。routes.mjs の値は使用しない。
// 送信元、旧26成果のID、受け手、必要欄。旧版の成果単位と現行の方向単位を区別する。
const rows = [
  ['pm','scope','human-project','options deadline'],
  ['pm','scope','pmo scrum','agreed open'],
  ['pmo','coverage','pm','differences evidence contact proposed-deadline'],
  ['scrum','backlog','human-plan','plan pending'],
  ['scrum','backlog','backend frontend qa','story criterion'],
  ['analyst','document','requirements','glossary flow contradictions questions'],
  ['requirements','conditions','architect test-designer','requirement criterion boundary agreed open'],
  ['architect','design','human-design','decision-draft alternatives withdrawal-conditions'],
  ['database','migration','human-design sre','mapping differences lock-impact recovery-conditions'],
  ['api','impact contract','human-integration','compatibility questions'],
  ['api','impact contract','qa','contract-input contract-output'],
  ['backend','renewal','qa','requirement change observations result risk'],
  ['backend','renewal','reviewer','requirement baseline change environment reproduce observations risk'],
  ['frontend','screen','qa','change reproduce environment unverified result'],
  ['frontend','screen','reviewer','requirement baseline change environment reproduce observations risk unverified'],
  ['infrastructure','environment','sre release-manager','environment-diff prerequisites result recovery'],
  ['test-designer','billing','qa','criterion tests expected-basis uncovered'],
  ['reviewer','counterexample','backend human-check','impact location condition evidence retest unverified'],
  ['reviewer',null,'frontend','impact location condition evidence retest unverified'],
  ['qa','handover agreement','human-acceptance','unmet evidence risk retest'],
  ['security','authorization','human-admin','control-scope gaps retest'],
  ['compliance','policy','human-policy','operation decision basis hold-reason alternative'],
  ['sre','performance','human-operations','environment distribution threshold-basis reproduce limits'],
  ['incident-analyst','incident','human-operations-lead','timeline impact recovery stop'],
  ['incident-analyst','incident','qa','regression'],
  ['release-manager','release','human-release','prerequisites unmet continue stop recovery'],
  ['writer','draft','delivery-check','versions change unverified source'],
  ['delivery-check','delivery','writer','location correction'],
  ['delivery-check','delivery','human-check','unverified evidence'],
  ['skill-designer','candidate','skill-evaluator','candidate change permissions regression'],
  ['skill-evaluator','evaluation','human-adoption','measurements unverified conditions'],
  ['skill-evaluator','evaluation','skill-maintainer','training-case reproduce'],
  ['skill-maintainer','maintenance','skill-evaluator','candidate retest'],
  ['skill-maintainer','maintenance','human-skill-admin','basis compatibility unmet recovery']
]
const drafts=rows.flatMap(([from,old,targets,fields])=>targets.split(' ').map(to=>({
  from,to,outputs:old?.split(' ')??[],fields:fields.split(' '),name:from+'--'+to+'.json'
})))
const withheld=['database','api','infrastructure'].map(to=>({from:'architect',to,reason:'設計責任者の承認待ち'}))
const independent=[
  ['reviewer','backend'],['reviewer','frontend'],['reviewer','api'],['qa','reviewer'],
  ['test-designer','backend'],['test-designer','frontend'],['security','frontend'],['security','backend'],
  ['delivery-check','writer'],['skill-evaluator','skill-designer'],['skill-evaluator','skill-maintainer']
]
const root=join(import.meta.dirname,'../refreshed')
const read=file=>JSON.parse(readFileSync(file))
const save=(file,data)=>writeFileSync(file,JSON.stringify(data))
const digest=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
const checkpointPin='2ca0fc620b692254ac8fb9283f61095e7e7675a4bbd835ed426e7b9cd2c94269'

function fixture(dir){
  const story=join(dir,'story'),folder=join(dir,'drafts'),history=join(story,'history.json')
  const examples=join(root,'relay/examples'),checkpoint=join(examples,'checkpoint.json')
  cpSync(join(root,'examples/story'),story,{recursive:true})
  mkdirSync(folder)
  assert.equal(digest(history),'0d1a29ba452a3dd41663d69d8ea61e026c5b16d59d2e7402afd18aef54c66380')
  assert.equal(digest(checkpoint),checkpointPin)
  const source=join(examples,'spec.json')
  assert.equal(digest(source),'0cf29c78ac4583f926ec3e6c01ff0512bb941497c007f1494a5acfd67c74e91a')
  const spec=read(source),specFile=join(dir,'spec.json'),plan=join(dir,'plan.json')
  const senders=[...new Set(drafts.map(row=>row.from))]
  const roster=[...new Set([...senders,...drafts.map(row=>row.to)])]
  const actors=Object.fromEntries(roster.map(role=>[role,'person-'+role]))
  Object.assign(actors,spec.actors,{writer:'doc-1',analyst:'ba-1'})
  Object.assign(spec,{actors,senders})
  save(specFile,spec)
  const args=[story,history,checkpoint]
  const template=()=>review('template',...args,checkpointPin,specFile)
  const record=()=>review('record',...args,checkpointPin,specFile,folder)
  const current=join(folder,'current.json')
  const {packets,withheld:blocked,current:unknown}=template()
  assert.deepEqual(blocked,withheld)
  assert.deepEqual(Object.keys(packets).sort(),drafts.map(row=>row.name).sort())
  assert.deepEqual(unknown.items,spec.items.map(({id})=>({id,outcome:'unknown'})))
  assert.deepEqual(unknown.actors,actors)
  const memo=read(checkpoint)
  const latest=join(story,'tests-5.json'),prior=join(story,'tests-4.json')
  assert.equal(digest(latest),memo.evidence.sha256)
  assert.equal(read(latest).revision,memo.revision)
  assert.notEqual(read(prior).revision,memo.revision)
  for(const {from,to,name,fields} of drafts){
    const packet=packets[name]
    assert.deepEqual(packet,{
      format:'ai-se/relay/v1',from,to,author:actors[from],recipient:actors[to],context:unknown.context,
      sections:Object.fromEntries(fields.map(key=>[key,null]))
    })
    // これは欄・版の照合用。業務資料としての正しさは採点しない。
    for(const key of fields)packet.sections[key]=[from,to,key,'合成例',memo.evidence.sha256].join(' ')
    save(join(folder,name),packet)
  }
  const known={...unknown,items:spec.items.map(row=>({...row,outcome:'known'}))}
  save(current,known)
  const original=record()
  assert.deepEqual(original.spec,spec)
  assert.deepEqual(original.withheld,withheld)
  assert.deepEqual(original.inventory,Object.fromEntries(drafts.map(({name})=>[name,digest(join(folder,name))])))
  save(plan,original)
  const pin=digest(plan)
  const inspect=()=>review('inspect',...args,pin,plan,folder)
  return {spec,specFile,folder,packets,template,record,inspect,known,unknown,current,
    latest,prior,plan,original,args,dir}
}

function checkReport(report){
  assert.equal(report.release,'0.16.11')
  assert.equal(report.packetCount,drafts.length)
  assert.deepEqual(report.withheld,withheld)
  assert.equal(report.readiness,'hold')
  assert.equal(report.mode,'inspect-only')
  assert.equal(report.humanAcceptance,'pending')
  for(const key of ['approvalTransferred','deliveryVerified','executionAllowed','startNextSprint'])
    assert.equal(report[key],false)
  assert.equal(report.attention.independentReview,'pending')
  assert.equal(report.attention.unverified,1)
  assert.equal(report.attention.testOwnersUnknown,5)
  assert.equal(report.attention.corrections,2)
  assert.deepEqual(report.attention.failedOrFlaggedByVersion,[2,0,1])
  return report
}

function checkPackets({packets,folder,record,inspect,spec,latest,prior}){
  const rejected={wrongRole:0,wrongRecipient:0,missingDraft:0,missingField:0,blank:0,changedEvidence:0}
  const newer=digest(latest),older=digest(prior)
  for(const {from,to,name,fields:[field]} of drafts){
    const packet=packets[name],file=join(folder,name)
    const other=spec.senders.find(role=>role!==from&&role!==to)
    function reject(kind,data,pattern,run=record){
      if(data===null)unlinkSync(file)
      else save(file,data)
      assert.throws(run,pattern,name+' '+kind)
      save(file,packet)
      rejected[kind]++
    }
    reject('wrongRole',{...packet,to:other},/案件・改訂・担当・受け手の不一致/)
    reject('wrongRecipient',{...packet,recipient:spec.actors[other]},/案件・改訂・担当・受け手の不一致/)
    reject('missingDraft',null,/入力資料が未作成または空/)
    const sections={...packet.sections}
    delete sections[field]
    reject('missingField',{...packet,sections},/項目の不足または超過/)
    reject('blank',{...packet,sections:{...sections,[field]:'　'}},/未記入または不正/)
    const changed=structuredClone(packet)
    changed.sections[field]=changed.sections[field].replace(newer,older)
    assert.notDeepEqual(changed,packet)
    reject('changedEvidence',changed,/資料または引き継ぎ条件が中断時と異なります/,inspect)
  }
  let premature=0
  for(const {from,to} of withheld){
    const file=join(folder,from+'--'+to+'.json')
    save(file,{...packets['architect--human-design.json'],to,recipient:spec.actors[to],
      sections:{'approved-boundary':'承認済み'}})
    for(const run of [record,inspect])assert.throws(run,/対象外の資料/)
    unlinkSync(file)
    premature++
  }
  checkReport(inspect())
  return {rejected,premature}
}

function checkActors({spec,specFile,template}){
  const same=(a,b,pattern)=>{
    save(specFile,{...spec,actors:{...spec.actors,[b]:spec.actors[a]}})
    assert.throws(template,pattern,a+' '+b)
  }
  const all=[...drafts,...withheld]
  for(const {from,to} of all)same(from,to,/自己引き継ぎ|確認先と専門役割の兼任|独立担当者の重複/)
  for(const [a,b] of independent)same(a,b,/独立担当者の重複/)
  // 担当表で実装者を交代しても、履歴の変更者は独立確認を兼任できない。
  save(specFile,{...spec,actors:{...spec.actors,backend:'other',reviewer:spec.actors.backend}})
  assert.throws(template,/変更担当者は独立確認を兼任できません/)
  save(specFile,spec)
  assert.deepEqual(template().withheld,withheld)
  return {selfRejected:all.length,independentPairsRejected:independent.length,recordedAuthorRejected:true}
}

function checkChanges({spec,specFile,template,record,inspect,known,unknown,current,latest,prior,plan,original}){
  save(current,unknown)
  const before=checkReport(inspect())
  assert.deepEqual(before.inspect,[])
  assert.deepEqual(before.hold.map(row=>row.id),['DISPLAY','PRINT','TERMS'])
  const changed=structuredClone(known)
  changed.items.find(row=>row.id==='DISPLAY').needs=['TERMS']
  save(current,changed)
  const after=checkReport(inspect())
  assert.deepEqual(after.inspect,['TERMS'])
  assert.deepEqual(after.hold,[{id:'DISPLAY',reasons:['前提変更']},{id:'PRINT',reasons:['前提が保留']}])
  save(current,{...known,actors:{...known.actors,qa:'replacement'}})
  assert.throws(inspect,/担当者が変更されました/)
  const extra={...known.items.find(row=>row.id==='DISPLAY'),owner:known.actors.reviewer,id:'OTHER'}
  save(current,{...known,items:[...known.items,extra]})
  assert.throws(inspect,/変更担当者は独立確認を兼任できません/)
  save(current,known)
  const revised=structuredClone(spec)
  revised.items.find(row=>row.id==='PRINT').needs=[]
  save(specFile,revised)
  assert.notEqual(template().current.context.specHash,known.context.specHash)
  assert.throws(record,/案件・改訂・担当・受け手の不一致/)
  save(specFile,spec)
  save(plan,{...original,withheld:[]})
  assert.throws(inspect,/計画の指紋不一致/)
  save(plan,original)
  const saved=readFileSync(latest)
  writeFileSync(latest,readFileSync(prior))
  assert.throws(inspect,/作業ファイルまたは証跡の版不一致/)
  writeFileSync(latest,saved)
  checkReport(inspect())
  return {unknownHeld:before.hold.length,changedDependency:{inspect:after.inspect,hold:after.hold},
    actorReplacementRejected:true,newReviewerPatchRejected:true,staleDraftsRejected:true,
    withheldRemovalRejected:true,priorTestFileRejected:true}
}

function contentLimits({folder,packets,record,original,dir,args,prior},baseline,observe){
  // 記録前から全欄が仮記号、または全草案が旧版を参照する場合。
  // それぞれ別の計画で記録・再照合し、元計画での差し替え試験と区別する。
  const wrong=digest(prior)
  function probe(kind){
    for(const {name,fields} of drafts){
      const packet=structuredClone(packets[name])
      if(kind==='placeholder')for(const key of fields)packet.sections[key]='?'
      else packet.sections[fields[0]]='旧試験原票 '+wrong
      save(join(folder,name),packet)
    }
    const replacement=record()
    for(const {name} of drafts)assert.notEqual(original.inventory[name],replacement.inventory[name])
    const path=join(dir,kind+'.json')
    save(path,replacement)
    const result=checkReport(review('inspect',...args,digest(path),path,folder))
    assert.deepEqual(result,baseline)
    observe(kind)
    return {recorded:Object.keys(replacement.inventory).length,inspected:result.packetCount,readiness:result.readiness}
  }
  return {placeholder:probe('placeholder'),priorEvidenceReference:probe('priorEvidenceReference'),contentVerified:false}
}

export function matrix(visit=()=>{}){
  const dir=mkdtempSync(join(tmpdir(),'ai-se-matrix-'))
  try{
    const f=fixture(dir)
    const report=checkReport(f.inspect())
    assert.deepEqual(report.inspect,['DISPLAY','PRINT','TERMS'])
    assert.deepEqual(report.hold,[])
    const legacy=drafts.flatMap(({outputs,to})=>outputs.map(output=>({output,to})))
    assert.equal(new Set(legacy.map(({output,to})=>output+' '+to)).size,legacy.length)
    const roles=f.spec.senders.length
    const {rejected,premature}=checkPackets(f)
    const actors=checkActors(f)
    const changes=checkChanges(f)
    assert.deepEqual(f.record(),f.original)
    assert.deepEqual(f.inspect(),report)
    // 検査を通過した実ファイルから独立した観測用の値を作る。
    function observe(kind){
      const packets=Object.fromEntries(drafts.map(({name})=>[name,read(join(f.folder,name))]))
      visit({kind,packets,currentEvidenceHash:digest(f.latest),priorEvidenceHash:digest(f.prior)},
        {args:[...f.args,checkpointPin,f.specFile,f.folder]})
    }
    observe('normal')
    return {
      release:report.release,roles,humanRecipients:Object.keys(f.spec.actors).length-roles,
      legacy:{outputs:new Set(legacy.map(r=>r.output)).size,recipients:legacy.length,
        distinctDirections:drafts.filter(r=>r.outputs.length).length},
      directions:report.packetCount+report.withheld.length,packets:report.packetCount,withheld:report.withheld,
      fields:drafts.reduce((n,row)=>n+row.fields.length,0),
      rejected,prematureDesignDraftsRejected:premature,actors,changes,
      contentLimits:contentLimits(f,report,observe),
      mode:report.mode,readiness:report.readiness,humanAcceptance:report.humanAcceptance,
      executionAllowed:report.executionAllowed,approvalTransferred:report.approvalTransferred,
      deliveryVerified:report.deliveryVerified,startNextSprint:report.startNextSprint
    }
  }finally{
    rmSync(dir,{recursive:true,force:true})
  }
}
