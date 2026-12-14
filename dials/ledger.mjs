import assert from 'node:assert/strict'
import {data,criteria} from './oracle.mjs'
import {sha} from '../audit/package.mjs'
import {table} from '../chain/table.mjs'

const old=data('../chain/summary.json').summary
const prior=data('../chain/ledger.json')
const item='SK-ai-se-skill-factory-'
assert.equal(sha(JSON.stringify(prior)),old.ledgerHash)
export function integrate(result,notes=data('review/dedup.json')){
  assert.deepEqual(notes.map(r=>r.id),criteria.map(r=>r.id))
  const rows=structuredClone(prior)
  for(const row of rows){
    row.replay='前回までの記録'
    if(row.also)for(const sub of row.also)sub.row.replay='前回までの記録'
  }
  const j=rows.find(r=>r.id===item+'J08')
  assert.equal(j.ok,true)
  j.before={ok:j.ok,expected:j.expected,refs:j.refs}
  j.expected+='。検出できるとした誤規則の結果が、正答と区別でき、記載した影響範囲も正しい'
  j.replay='今回再実行'
  j.ok=result.base.memo
  j.source='業務審査2人と誤規則の検算'
  j.scope='初回BのA-Pは誤った末尾採用でも正答。旧判定は存在確認に限定。隔離改訂案は別に採点。'
  j.refs=['dials/results.json#/counter','dials/results.json#/base/memo','dials/review/one.json','dials/review/two.json']
  for(const [i,{id,unique,area,near,basis}] of notes.entries()){
    assert.ok(unique===true&&area==='factory'&&basis.trim()&&near.every(k=>prior.some(t=>t.id===k)))
    const rule=criteria[i]
    const ok=result.base.criteria[id]
    assert.ok([true,null,false].includes(ok))
    rows.push({id:item+'DIAL'+id.slice(1),area,check:rule.focus,expected:[
      '最大版の使用欄だけを比較し、重複・競合・欠測を識別する',
      '通常の逆転を自動補完せず、周回の宣言と検針値の大小を照合する',
      '交換前後の各区間で負数を拒否し、相殺しない',
      '機器を契約別に合算し、無料枠・段階単価・円単位切り捨てを照合する',
      '保留のある契約の集計は確定せず、判明分の内訳と正常な別契約を維持する'
    ][i],ok,critical:true,refs:['dials/results.json#/base/criteria/'+id,'dials/inputs/criteria.json#/'+i,
      'dials/review/dedup.json#/'+i,'dials/results.json#/base/trials'],appliesTo:['ai-se-skill-factory'],
      scope:'元版から3回起草。個別の業務回答と二者の本文確認。'+basis,source:'検針の合成業務',
      history:{ok:null,ref:'新規'},replay:'今回再実行'})
  }
  assert.equal(new Set(rows.map(r=>r.id)).size,rows.length)
  const {total,group}=structuredClone(old)
  for(const g of [total,...group]){
    const samples=g.key?rows.filter(r=>r.area===g.key):rows
    g.designed=samples.length
    g.gap=g.goal-g.designed
    for(const [k,v] of [['pass',true],['fail',false],['pending',null]])g[k]=samples.filter(r=>r.ok===v).length
    g.replay=Object.fromEntries(Object.keys(g.replay).map(k=>[k,samples.filter(r=>r.replay===k).length]))
    assert.equal(g.pass+g.fail+g.pending,g.designed)
    assert.equal(g.excluded,0)
  }
  const summary={previous:old.ledgerHash,ledgerHash:sha(JSON.stringify(rows)),total,group,
    changes:[{id:j.id,previous:j.before.ok,current:j.ok}],added:rows.slice(prior.length).map(r=>r.id),
    pending:rows.filter(r=>r.ok===null).map(r=>r.id),failed:rows.filter(r=>r.ok===false).map(r=>r.id)}
  return {rows,summary,csv:table({summary,rows})}
}
