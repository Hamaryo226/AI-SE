// Rebuild both fictional packets through the actual history and handover checks.
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {mkdtempDisposableSync,cpSync,writeFileSync,realpathSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {base} from '../src/distribution.mjs'
import {read,digest} from '../src/policy.mjs'
import {compact} from '../src/continuity.mjs'
import {review} from '../relay/review.mjs'
import {acceptance} from '../relay/basis.mjs'

export function cases(){
  using area=mkdtempDisposableSync(join(tmpdir(),'再開 担当交代-'))
  const dir=realpathSync(area.path),source=join(base,'relay/examples')
  cpSync(join(base,'examples/story'),dir,{recursive:true})
  const path=k=>join(dir,k)
  const write=(file,v)=>{
    const text=JSON.stringify(v,null,2)+'\n'
    writeFileSync(path(file),text)
    return {file,sha256:digest(text)}
  }
  const root=join(source,'observed')
  const a=read(join(root,acceptance))
  const history=read(path('history.json')),last=history.revisions.at(-1).ledger.attempts.at(-1)
  const results=read(path(last.results.file))
  Object.assign(results.results[1],{outcome:'failed',observed:'12340000'})
  last.results=write('tests-03.json',results)
  last.review=write('review-03.json',{revision:results.revision,reviewer:'review-3',
    summary:'TC-01の実際の出力条件を追跡できる記録がない',findings:['TC-01'],rechecked:['TC-04']})
  write('history.json',history)
  const memo=compact(dir,history)
  const pin=write('checkpoint.json',memo).sha256
  const spec=read(join(source,'spec.json'))
  spec.checkpoint=pin
  spec.actors={qa:'quality-1','human-acceptance':'owner-1'}
  spec.senders=['qa']
  write('spec.json',spec)
  const args=[dir,path('history.json'),path('checkpoint.json')]
  const endpoints=[pin,path('spec.json')]
  const t=review('template',...args,...endpoints)
  const b=t.packets[acceptance]
  b.basis.comparisons=a.basis.comparisons
  const actions={
    'TC-01':'照会時の入力条件と表示結果を記録し、独立確認者へ戻す',
    'TC-02':'既存12桁の先頭ゼロが消えないことを修正後に再確認する',
    'TC-05':'実帳票の読取と折返しを確認する'
  }
  for(const row of b.basis.outstanding)row.step=actions[row.test]
  b.sections={
    unmet:'TC-01は合成試験に通ったが独立レビューで記録不足を指摘。TC-02は不合格。TC-05は未実施',
    evidence:'tests-03.json のTC-02で先頭ゼロが消失。TC-04は修正後に合成試験で一致',
    risk:'既存番号の欠落と実帳票の折返しが未解決',
    retest:'入力と表示の追跡、先頭ゼロの保持、帳票読取を再確認'
  }
  const folder=path('packets')
  cpSync(root,folder,{recursive:true,filter:p=>p===root||p===join(root,acceptance)})
  write('packets/'+acceptance,b)
  write('packets/current.json',t.current)
  const report=review('preflight',...args,...endpoints,folder)
  assert.deepEqual(report.findings,[])
  const plan=review('record',...args,...endpoints,folder)
  const planPin=write('plan.json',plan).sha256
  assert.equal(planPin,report.proposedPlanHash)
  const result=review('inspect',...args,planPin,path('plan.json'),folder)
  assert.equal(result.readiness,'hold')
  // A single-version ledger with both checks passed but one still awaiting
  // independent confirmation. Never infer a recheck from a successful test.
  history.revisions.length=1
  const second=history.revisions[0].ledger.attempts[1]
  const proof=read(path(second.review.file))
  proof.rechecked=['TC-01']
  proof.summary='旧番号は確認した。既存12桁の指摘は未再確認'
  second.review=write(second.review.file,proof)
  write('history.json',history)
  const snapshot=compact(dir,history)
  spec.checkpoint=write('checkpoint.json',snapshot).sha256
  spec.items[0].patch=second.change.sha256
  write('spec.json',spec)
  const next=[...args,spec.checkpoint,path('spec.json')]
  const candidate=review('template',...next)
  const c=candidate.packets[acceptance]
  c.basis.outstanding[0].step='独立確認者が既存12桁の先頭ゼロと再確認の記録を照合する'
  c.sections={unmet:'TC-02は合成試験に合格。前回の指摘について独立再確認が未了',
    evidence:'tests-2.json で旧番号と既存番号の2件が期待値に一致',
    risk:'先頭ゼロが欠ける不具合の再発を見落とすおそれ',
    retest:'既存12桁の表示と独立した再確認結果を照合する'}
  write('packets/'+acceptance,c)
  write('packets/current.json',candidate.current)
  assert.deepEqual(review('preflight',...next,folder).findings,[])
  const cPin=write('plan.json',review('record',...next,folder)).sha256
  assert.equal(review('inspect',...args,cPin,path('plan.json'),folder).readiness,'hold')
  return {a,b,c}
}
if(import.meta.main)console.log(JSON.stringify(cases(),null,2))
