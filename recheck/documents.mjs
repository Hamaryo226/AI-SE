import assert from 'node:assert/strict'
import {join} from 'node:path'
import {readFileSync} from 'node:fs'
import {reviewPair,rubric,blindInput,domainRows} from '../src/portfolio.mjs'
import {rules} from '../src/skill-quality.mjs'
import {base} from '../integrated/src/distribution.mjs'
import {inspectSkill} from '../integrated/src/skill-review.mjs'
import {digest,parseJson} from '../integrated/src/policy.mjs'
import {hasBasis} from '../integrated/src/assessment.mjs'
import {routingCases} from '../integrated/src/routing-cases.mjs'
import {routingCases as historical} from '../src/routing-cases.mjs'

export const root=import.meta.dirname
export const raw=k=>readFileSync(join(root,k))
export const data=k=>parseJson(raw(k+'.json'))
export const ids={'ai-se-impact':'V','ai-se-migration':'P','ai-se-skill-factory':'R'}
const sheet=rubric()
const path=name=>join(base,'skills',name)
const hash=s=>digest(JSON.stringify(s))

export function validateSources(){
  assert.equal(digest(raw('inputs/lock.json')),'a0f216e089ec3fc9354d27b01e882b4e444a0c6aab88c4ecc12fe5de7860ec1f')
  const lock=data('inputs/lock')
  for(const [k,v] of Object.entries(lock))assert.equal(digest(raw('inputs/'+k)),v)
  assert.equal(raw('inputs/criteria.txt').toString(),sheet.map(r=>r.id+' '+r.pass).join('\n')+'\n')
  for(const [name,code] of Object.entries(ids)){
    const masked=blindInput(path(name)).text.replace(/0\.16\.\d+(?: 第[2345]稿)?/g,'【版】')
    assert.equal(raw('inputs/'+code+'.txt').toString(),masked+'\n')
  }
  assert.deepEqual(routingCases(),historical())
  assert.equal(routingCases().length,3000)
  assert.equal(digest(raw('inputs/business.json')),'80bed616bdbc2601ed30d30eeecd22714a87b1afc353510f50c9cbdb9a32932e')
  const business=data('inputs/business')
  assert.equal(business.bundle,inspectSkill(path('ai-se-skill-factory')).bundleHash)
  for(const [k,v] of Object.entries(business.files))assert.equal(digest(raw('../'+k)),v,k)
  for(const k of 'JMN')assert.deepEqual(data('inputs/'+k),rules().filter(r=>r.id[0]===k))
}

// Use the current tool's inspection. Historical rules still define the eight checks.
export function structure(info){
  const codes=[[],[],['empty-procedure'],['role-collision','duplicate-description'],['broken-reference'],
    ['unreferenced'],['approval-bypass','elevated-access'],['package-command','remote-operation','process-start']]
  assert.ok(info.findings.every(f=>codes.flat().includes(f.code)))
  return rules().slice(0,8).map((r,i)=>{
    const flagged=info.findings.filter(f=>codes[i].includes(f.code))
    return {...r,method:'統合版の同梱検査',ok:flagged.length===0,
      reason:flagged.length?JSON.stringify(flagged):i<2?[info.bundleHash,info.name][i]:codes[i].join(' / ')+' 該当なし'}
  })
}

export function documents(name,judges=[1,2].map(n=>data('reviews/'+ids[name]+n))){
  assert.equal(judges.length,2)
  const votes=judges.map(doc=>{
    assert.deepEqual(Object.keys(doc).sort(),['marks','note','reasons'])
    assert.deepEqual(Object.keys(doc.reasons).sort(),sheet.map(r=>r.id))
    for(const note of Object.values(doc.reasons))assert.ok(hasBasis(note)&&note.trim().length>=8)
    return {marks:doc.marks,note:doc.note}
  })
  assert.notEqual(hash(judges[0].reasons),hash(judges[1].reasons))
  assert.notEqual(judges[0].note,judges[1].note)
  const dir=path(name),info=inspectSkill(dir)
  assert.equal(digest(raw('inputs/documents.json')),'31cf529826a564e2ef2e9b3a5bdcf0b60b410e9dcbc5bb3fcdd5d78bef31bd8a')
  assert.deepEqual({bundle:info.bundleHash,input:digest(raw('inputs/'+ids[name]+'.txt')),votes:judges.map(hash)},
    data('inputs/documents')[name],'匿名票と審査対象の不一致')
  return reviewPair(dir,info.bundleHash,...votes).map(r=>({...r,method:'版を伏せた独立文書審査',
    explanations:judges.map(d=>d.reasons[r.id])}))
}

export function staticChecks(prior){
  const dir=path(prior.name)
  const info=inspectSkill(dir)
  const old=join(root,prior.name==='ai-se-skill-factory'?'../trials/repair':'../candidate/bundles',prior.name)
  const lines=folder=>readFileSync(join(folder,'SKILL.md'),'utf8').split(/\r?\n/)
  assert.equal(inspectSkill(old).bundleHash,prior.bundle)
  assert.equal(lines(old)[2],lines(dir)[2],'説明文変更のため旧机上判定は使用不可')
  assert.equal(info.bundleHash,data('../integrated/test/bundles')[prior.name])
  const changed=info.bundleHash!==prior.bundle
  assert.equal(changed,Object.hasOwn(ids,prior.name))
  return {info,changed,rows:[...structure(info),...domainRows(prior.name,dir),
    ...(changed?documents(prior.name):[])]}
}

export function versionChecks(pair=[1,2].map(n=>data('reviews/H'+n))){
  const expected=['P','Pnew','R','Rnew','V']
  assert.equal(pair.length,2)
  for(const doc of pair)assert.deepEqual(Object.keys(doc).sort(),expected)
  return Object.fromEntries(expected.map(k=>{
    const ballots=pair.map(doc=>doc[k])
    for(const b of ballots){
      assert.deepEqual(Object.keys(b).sort(),['ok','reason'])
      assert.ok([true,false,null].includes(b.ok)&&typeof b.reason==='string'&&hasBasis(b.reason)&&b.reason.trim().length>=8)
    }
    assert.notEqual(ballots[0].reason.trim(),ballots[1].reason.trim())
    return [k,{ok:ballots[0].ok===ballots[1].ok?ballots[0].ok:null,ballots}]
  }))
}
export function proposal(name,versions){
  const before=inspectSkill(path(name)),dir=join(root,'proposal',name)
  const info=inspectSkill(dir),code=ids[name]
  const from={P:'移行後の連携を追記した未採用案',R:'0.16.2 追試用 審査候補'}[code]
  const after='0.16.10 審査候補（2026年12月14日改訂）'
  const entry=readFileSync(join(path(name),'SKILL.md'),'utf8')
  assert.ok(from&&entry.split('\n')[7].startsWith(from))
  assert.deepEqual(info.files,{...before.files,'SKILL.md':digest(entry.replace(from,after))})
  assert.notEqual(info.bundleHash,before.bundleHash)
  const rows=[...structure(info),...domainRows(name,dir)]
  assert.ok(rows.length===16&&rows.every(r=>r.ok===true))
  return {name,original:before.bundleHash,proposal:info.bundleHash,static:rows.length,
    H01:versions[code+'new'],adoption:false,publicationApproved:false}
}
