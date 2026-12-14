// Offline A07/A10 review. Inspect only, never transmit, apply, or attest.
import {join} from 'node:path'
import {lstatSync,realpathSync,readdirSync} from 'node:fs'
import {isDeepStrictEqual as equal} from 'node:util'
import {controlBytes,digest,loadPolicy} from '../src/policy.mjs'
import {parseTrialJson} from '../src/trial-json.mjs'
import {resume} from '../src/continuity.mjs'
import {base,release} from '../src/distribution.mjs'
import {checkActors,routes,deferred} from './routes.mjs'
import {acceptance,templateBasis,examine} from './basis.mjs'
import {reconcile} from './delta.mjs'

const format='ai-se/relay/v2'
const hash=x=>digest(JSON.stringify(x))
const validPin=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const guard=(ok,message)=>{if(!ok)throw Error(message)}
const record=x=>x&&typeof x==='object'&&!Array.isArray(x)
function fields(value,keys){
  guard(record(value)&&equal(Object.keys(value).sort(),[...keys].sort()),'項目の不足または超過')
}
function snapshot(){
  const files=new Map()
  function load(path,limit=4*1024*1024){
    const bytes=controlBytes(path,limit)
    guard(bytes?.length,'入力資料が未作成または空です')
    const pin=digest(bytes)
    if(files.has(path))guard(files.get(path).pin===pin,'照合中に資料が変更されました')
    files.set(path,{pin,limit})
    return {pin,data:parseTrialJson(bytes)}
  }
  function finish(){
    for(const [path,{pin,limit}] of files){
      const bytes=controlBytes(path,limit)
      guard(bytes&&digest(bytes)===pin,'照合中に資料が変更されました')
    }
  }
  return {load,finish}
}
const mode={mode:'inspect-only',approvalTransferred:false,humanAcceptance:'pending',
  deliveryVerified:false,startNextSprint:false,executionAllowed:false}

function checkIndependence(memo,actors,items){
  const changes=new Set(memo.scope.owners.map(o=>o.owner.toLowerCase()))
  for(const item of items)if(item.patch&&item.owner)changes.add(item.owner)
  // Never infer the actual test executor from a planned assignment.
  for(const id of ['reviewer','test-designer','qa','security',...Object.keys(actors).filter(k=>k.startsWith('human-'))]){
    guard(!changes.has(actors[id]),'変更担当者は独立確認を兼任できません')
  }
  if(memo.review.reviewer){
    const reviewer=memo.review.reviewer.toLowerCase()
    if(actors.reviewer)guard(actors.reviewer===reviewer,'独立レビュー担当の交代を確認してください')
    guard(!changes.has(reviewer)&&!Object.entries(actors).some(([role,id])=>
      (['backend','frontend','api','qa'].includes(role)||role.startsWith('human-'))&&id===reviewer),
      '記録済みのレビュー担当と変更または確認担当の兼任')
  }
}

function scope(memo,spec){
  fields(spec,['checkpoint','actors','senders','items','sources'])
  const {actors,senders,items}=spec
  checkActors(actors,senders)
  guard(Array.isArray(items)&&items.length<=10000,'項目数不正')
  const delta=reconcile(items,items.map(row=>({...row,outcome:'known'})))
  guard(!delta.hold.length,'前提が未登録または循環しています')
  checkIndependence(memo,actors,items)
  guard(Array.isArray(spec.sources)&&spec.sources.length===memo.sources.length&&
    new Set(spec.sources).size===spec.sources.length,'対象ファイルの割当不足')
  const index=new Map(items.map(i=>[i.id,i]))
  const owners=new Map(memo.scope.owners.map(o=>[o.path,o.owner]))
  for(const [n,source] of memo.sources.entries()){
    const item=index.get(spec.sources[n])
    guard(item&&item.owner===owners.get(source.path)&&item.base===source.sha256&&
      item.patch===memo.unapplied.sha256,'担当・基準ファイル・対象差分が中断時と異なります')
  }
  const names=new Set([...senders,...Object.keys(actors)].filter(role=>Object.hasOwn(routes,role)))
  const roleFiles=[...names].sort().map(name=>'roles/ai-se-'+name+'.md')
  const resources=[...roleFiles,'skills/ai-se-handover/SKILL.md']
  const manifest=parseTrialJson(controlBytes(join(base,'src/payload.json')))
  const docs=resources.map(key=>{
    const pin=digest(controlBytes(join(base,key)))
    guard(pin===manifest[key],'役割またはスキルが配布対象と異なります')
    return [key,pin]
  })
  return {release,head:memo.head,revision:memo.revision,scopeHash:hash(memo.scope),specHash:hash(spec),
    policyHash:memo.policyHash,resources:hash(docs),contract:hash(routes)}
}

function layout(meta,spec,memo){
  const packets={},withheld=[]
  for(const from of spec.senders){
    for(const [to,keys] of Object.entries(routes[from])){
      if(deferred(from,to)){
        withheld.push({from,to,reason:'設計責任者の承認待ち'})
        continue
      }
      const key=from+'--'+to+'.json'
      packets[key]={format,context:meta,from,to,author:spec.actors[from],recipient:spec.actors[to],
        ...(key===acceptance?{basis:templateBasis(memo)}:{}),
        sections:Object.fromEntries(keys.map(k=>[k,null]))}
    }
  }
  return {packets,withheld}
}

function checkFolder(folder,packets){
  guard(lstatSync(folder).isDirectory(),'資料の保管先を確認してください')
  for(const name of readdirSync(folder)){
    guard(name==='current.json'||Object.hasOwn(packets,name),'保管先に対象外の資料があります')
  }
}
function collect(folder,packets,load){
  checkFolder(folder,packets)
  const inventory={},drafts={}
  for(const [key,expected] of Object.entries(packets)){
    const {pin,data}=load(join(folder,key),256*1024)
    fields(data,Object.keys(expected))
    const {sections,basis,...header}=data
    const {sections:keys,basis:template,...fixed}=expected
    guard(equal(header,fixed),'案件・改訂・担当・受け手の不一致 '+key)
    fields(sections,Object.keys(keys))
    for(const [kind,v] of Object.entries(sections)){
      guard(typeof v==='string'&&v.trim()&&v.isWellFormed()&&v.length<=2048&&!/[\p{Cc}\p{Cf}]/u.test(v),
        '未記入または不正な資料欄 '+key+' '+kind)
    }
    inventory[key]=pin
    drafts[key]=data
  }
  return {inventory,drafts}
}

function attention(memo){
  return {
    unresolved:memo.questions.length,conflicts:memo.conflicts.length,risks:memo.risks.length,
    restrictions:memo.prohibitions.length,corrections:memo.decisions.length-1,
    failedOrFlaggedByVersion:memo.decisions.map(d=>d.failed.length),
    independentReview:memo.review.status,
    unrechecked:memo.review.unrechecked?.length??0,
    recordedTests:memo.results.length,
    unverified:memo.results.filter(r=>r.outcome==='pending').length,
    failed:memo.results.filter(r=>r.outcome==='failed').length,
    testOwnersUnknown:memo.results.filter(r=>r.testOwner===null).length,
    blockers:memo.blockers.length,
    next:'許可された範囲で元の要約の next と expected、訂正履歴、禁止事項と未決事項を照合する。'
  }
}

export function review(command,dir,history,checkpoint,pin,file,folder){
  guard(['template','preflight','record','inspect'].includes(command),'不明な操作')
  guard(validPin(pin),'指紋不正')
  const root=realpathSync(dir)
  const {load,finish}=snapshot()
  const inspecting=command==='inspect'
  const input=load(file)
  if(inspecting){
    guard(pin===input.pin,'計画の指紋不一致')
    fields(input.data,['format','context','checkpoint','spec','inventory','withheld'])
    guard(input.data.format===format,'契約版不正')
  }
  const spec=inspecting?input.data.spec:input.data
  const anchor=inspecting?input.data.checkpoint:pin
  guard(validPin(anchor),'中断時の指紋不正')
  guard(spec?.checkpoint===anchor,'担当割当が別の中断記録を参照しています')
  const reconstruct=()=>{
    guard(!loadPolicy(root).conflicts.length,'規約競合を解決してください')
    // Reject JSON number rounding in the untrusted history and memo before replay.
    load(history,32*1024*1024)
    load(checkpoint,32*1024*1024)
    return resume(root,history,checkpoint,anchor)
  }
  const memo=reconstruct()
  const context=scope(memo,spec)
  const {packets,withheld}=layout(context,spec,memo)
  let result
  if(command==='template'){
    result={packets,withheld,current:{format,context,actors:spec.actors,
      items:spec.items.map(({id})=>({id,outcome:'unknown'}))}}
  }else{
    const {inventory,drafts}=collect(folder,packets,load)
    const screening=examine(drafts,memo,load(history,32*1024*1024).data)
    if(command!=='preflight')guard(!screening.findings.length,'草案の根拠または未達事項を確認してください')
    const plan={format,context,checkpoint:anchor,spec,inventory,withheld}
    if(command==='preflight'){
      const hold=screening.findings.length||withheld.length
      result={...mode,release,status:hold?'hold':'review-required',packetCount:Object.keys(inventory).length,
        withheld,...screening,proposedPlanHash:screening.findings.length?null:digest(JSON.stringify(plan,null,2)+'\n')}
    }else if(!inspecting)result=plan
    else{
      guard(equal(plan,input.data),'資料または引き継ぎ条件が中断時と異なります')
      const current=load(join(folder,'current.json')).data
      fields(current,['format','context','actors','items'])
      guard(current.format===format&&equal(current.context,context),'別案件・旧版または規約の不一致')
      guard(equal(current.actors,spec.actors),'担当者が変更されました')
      const delta=reconcile(spec.items,current.items)
      // New or competing patches can also make a reviewer a change author.
      checkIndependence(memo,current.actors,current.items)
      const flags=attention(memo)
      const blocked=delta.hold.length||withheld.length||flags.blockers||flags.conflicts||
        flags.unresolved||flags.unverified||flags.failed||flags.independentReview!=='recorded'
      result={...mode,release,readiness:blocked?'hold':'inspect',...delta,
        packetCount:Object.keys(inventory).length,withheld,screening,attention:flags}
    }
  }
  const again=reconstruct()
  guard(equal(memo,again)&&equal(context,scope(again,spec)),'照合中に前提が変更されました')
  if(command!=='template')checkFolder(folder,packets)
  finish()
  return result
}
