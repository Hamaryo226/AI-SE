import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {digest} from '../refreshed/src/policy.mjs'
import {parseTrialJson} from '../refreshed/src/trial-json.mjs'
import {hookCoverage} from '../refreshed/tools/hook-coverage.mjs'
import {inspectHookRows} from '../refreshed/src/hook-coverage.mjs'

export const bytes=k=>readFileSync(join(import.meta.dirname,k+'.json'))
const read=k=>parseTrialJson(bytes(k))
const subject='0.16.11'
const cells=['windows','macos'].flatMap(os=>['claude-cli','codex-cli','vscode-copilot'].map(p=>os+'-'+p))
export function checkProducts(coverage,field,office){
  for(const doc of [coverage,field,office]){
    assert.equal(doc.release,subject)
    assert.equal(doc.humanAcceptance,'未判定')
  }
  assert.deepEqual(field.cells.map(v=>v.id),cells)
  assert.deepEqual(coverage.field.map(v=>v.id),cells)
  for(const c of field.cells){
    assert.equal(c.recorded,0)
    assert.deepEqual(c.remaining,Array.from({length:11},(_,i)=>'E'+String(i+1).padStart(2,'0')))
    assert.equal(c.status,'未検証')
  }
  const links=cells.flatMap(a=>cells.filter(b=>a!==b&&a.split('-')[0]===b.split('-')[0]).map(b=>a+'>'+b))
  assert.equal(field.handoffs.total,12)
  assert.deepEqual([...field.handoffs.missing].sort(),links.sort())
  for(const c of coverage.field){
    assert.equal(c.recorded,0)
    assert.equal(c.status,'未検証')
    assert.deepEqual(c.missing,coverage.plan.map(r=>r.id))
  }
  assert.equal(field.total,66)
  assert.equal(field.recorded,0)
  assert.equal(field.unverified,66)
  assert.equal(field.readyForReview,false)
  assert.equal(office.readyForReview,false)
  assert.deepEqual(office.deliverables,{total:24,recorded:0,failed:0,unverified:24,percent:0})
  const states=['disabled','timeout','untrusted','error']
  assert.deepEqual(coverage.synthetic.map(p=>p.product).sort(),['claude','codex','copilot'])
  const pairs=[]
  for(const {product,rows} of coverage.synthetic){
    const check=inspectHookRows(rows)
    assert.deepEqual(check.failures,[])
    assert.deepEqual(check.missing,[])
    assert.deepEqual(check.warningOnly,['incomplete'])
    for(const state of states){
      const [allow,deny]=['allow','deny'].map(k=>rows.find(r=>r.id===state+'-'+k))
      assert.equal(allow.succeeded,1)
      assert.equal(deny.gate,'permissions')
      assert.equal(deny.started,0)
      pairs.push({product,state,test:deny.test,gate:deny.gate,deniedStarts:deny.started,allowedWritesOrCalls:allow.succeeded})
    }
  }
  return {pairs,field:field.cells.map(({id,recorded})=>({id,recorded})),
    products:{recorded:field.recorded,total:field.total},office:office.deliverables,handoffs:field.handoffs}
}
export function history(){
  const readPinned=(k,h)=>{
    const raw=bytes('inputs/'+k)
    assert.equal(digest(raw),h)
    return parseTrialJson(raw)
  }
  const {remaining}=readPinned('prior','de692012609616b1a5b08a72d087269d547974b1a387d867ba9c957022effd43')
  const audit=readPinned('handoff','b4eb94447401eaf22bd3a13113ea41e7119f1df8acd613ab90e6b573bd555bf5')
  assert.equal(audit.subject,subject)
  assert.equal(audit.checks.consolidated.A1,false)
  assert.equal(audit.summary.publicationApproved,false)
  const rerun=hookCoverage()
  assert.deepEqual(rerun,read('../refreshed/evidence/hook-coverage'))
  const gates=checkProducts(rerun,read('../refreshed/evidence/field'),read('../refreshed/evidence/office'))
  return {remaining,gates}
}
const mapping={
  ...Object.fromEntries(['N01','N02','N03','N04'].map(id=>['SK-ai-se-skill-factory-'+id,['A09','resources.empty.metrics.'+id,'事前上限と同条件3試行の原票']])),
  ...Object.fromEntries(['O07','O08'].map(id=>['SK-ai-se-skill-factory-'+id,['A09','routing','製品からの読込を観測できる6環境の試行別成績']])),
  'SK-product-suite':['A04','gates.products','全66件、製品間12経路、各票の根拠と独立確認'],
  'ROLE-004':['A07','inputs/handoff.json#/checks/consolidated/A1','未観測を明示し、後任と業務担当が確認した再試験'],
  'SEC-053':['A04','gates.pairs','未信頼・無効・時間超過・異常時の代替制御と許可対照の実測'],
  'SEC-056':['A04','direct','直接編集の開始前阻止・原本保持・正常編集の実測'],
  'DOC-pair-original':['A06','office.cases','両OSの同一原本・印刷設定と人間の目視'],
  'DOC-pair-plan':['A06','office.cases','両OSの同一計画・正解・変更結果と人間の目視']
}
export function crosswalk(remaining){
  assert.deepEqual(remaining.map(v=>v.id).sort(),Object.keys(mapping).sort())
  assert.equal(remaining.filter(r=>r.ok===false).length,4)
  assert.equal(remaining.filter(r=>r.ok===null).length,8)
  return remaining.map(({id,check,ok})=>{
    const [acceptance,trace,needed]=mapping[id]
    return {id,check,prior:ok===false?'不合格':'未検証',acceptance,trace,needed,closed:false}
  })
}
