import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {linkSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {execution,inspect,original,prepare,slots,sources} from '../src/parallel-work.mjs'
import {digest} from '../src/policy.mjs'
import {fixture,migrate,nightly,legacyRecord,screen} from '../lab/model.mjs'

const saved=readFileSync(new URL('../evidence/parallel-work.json',import.meta.url),'utf8')
const {cases,archive,conflictOverwrites}=JSON.parse(saved)

test('A07 単独と別プロセスの実行を再現し、両案・原本・再試行の全記録を照合する',()=>{
  const run=spawnSync(process.execPath,['../tools/parallel-work.mjs'],{
    cwd:import.meta.dirname,encoding:'utf8',timeout:60000
  })
  assert.equal(run.status,0,run.error?.message??run.stderr)
  assert.equal(run.stdout,saved)
  assert.equal(conflictOverwrites,0)
  assert.equal(cases.single.children,0)
  for(const [id,row] of Object.entries(cases)){
    if(id!=='single')assert.equal(row.children,2)
    if(id!=='lateEdit')assert.deepEqual(row.current,original)
    assert.equal(row.slotReclaim,'EEXIST')
    assert.equal(row.applied,false)
    assert.equal(row.offers.length,2)
    for(const offer of row.offers)assert.equal(digest(archive[offer.sha256]),offer.sha256)
    if(row.blocked.length){
      assert.equal(row.candidate,null)
      assert.equal(row.request,null)
      assert.equal(row.approval,null)
    }
  }
})

test('A07 画面と夜間CSVの12桁、既存18桁連携の維持を業務モデルと照合し、未署名は保留',()=>{
  const [old]=fixture()
  const {rows}=migrate([old])
  const {id,fee}=screen({tenant:'A',branch:'01',role:'clerk'},rows[0])
  const expected={'screen.txt':'会員番号 '+id+'\n月額 '+fee+'\n',
    'nightly.csv':nightly(rows,rows)[0]+'\n','partner.txt':legacyRecord(old)}
  for(const row of [cases.single,cases.parallel,cases.interrupt.retry]){
    assert.deepEqual(row.candidate,expected)
    assert.equal(row.approval.fingerprint,digest(JSON.stringify(row.request)))
    assert.equal(row.approval.decision,'hold')
    assert.equal(row.applied,false)
  }
  assert.deepEqual(cases.single.request,cases.parallel.request)
})

test('A07 画面の同一行を別の会員番号に変える2案と照合後の第三者訂正を保存する',()=>{
  const {collision,lateEdit,owner,stale}=cases
  assert.deepEqual(collision.blocked,['CONFLICT','OWNERSHIP'])
  const offers=collision.offers.map(o=>JSON.parse(archive[o.sha256]))
  assert.deepEqual(offers.map(o=>o.path),['screen.txt','screen.txt'])
  assert.deepEqual(offers.map(o=>o.content.split('\n')[0]),['会員番号 000000001234','会員番号 000012340000'])
  assert.deepEqual(lateEdit.beforeEdit,cases.single.request)
  assert.deepEqual(lateEdit.blocked,['SOURCE_CHANGED'])
  assert.deepEqual(lateEdit.offers,cases.parallel.offers)
  assert.equal(lateEdit.current['screen.txt'],original['screen.txt']+'第三者訂正 月額 2010\n')
  assert.deepEqual(owner.blocked,['OWNERSHIP'])
  assert.deepEqual(stale.blocked,['STALE_BASE'])
})

test('A07 書きかけを拒否し、別プロセスの再試行後も旧案を残す。申請の使い回しは禁止',()=>{
  const {codes,retry,blocked,offers}=cases.interrupt
  assert.deepEqual(codes,[0,17])
  assert.deepEqual(blocked,['PROPOSAL_CHANGED','INVALID_PROPOSAL'])
  assert.equal(retry.children,1)
  assert.deepEqual(retry.codes,[0])
  assert.deepEqual(retry.offers[0],offers[0])
  assert.notEqual(retry.offers[1].name,offers[1].name)
  const complete=archive[retry.offers[1].sha256]
  assert.ok(complete.length>32)
  assert.equal(archive[offers[1].sha256],complete.slice(0,32))
  assert.notEqual(retry.request.revision,cases.parallel.request.revision)
})

test('A07 必要時だけ分担し、上位の並列禁止を緩和しない',()=>{
  assert.equal(execution({},1),'single')
  assert.equal(execution({},2),'parallel')
  assert.equal(execution({organization:{parallel:'off'}},2),'single')
  assert.throws(()=>execution({organization:{parallel:'off'},project:{parallel:'active'}},2),/POLICY_CONFLICT/)
  assert.throws(()=>execution({},0),/NO_TASK/)
})

function trial(t,change){
  const root=mkdtempSync(join(tmpdir(),'ai-se-a07-test-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  for(const [name,content] of Object.entries(original))writeFileSync(join(root,name),content,{flag:'wx'})
  const offers=['frontend','backend'].map(owner=>prepare(root,owner))
  const pins=offers.map(digest)
  if(change){
    offers[1]=change(offers[1])
    pins[1]=digest(offers[1])
  }
  offers.forEach((offer,i)=>writeFileSync(join(root,slots[i]),offer,{flag:'wx'}))
  return {root,pins}
}

test('A07 提案を再ハッシュしても不正な変更先、金額改変、重複キー、承認欄を拒否',t=>{
  for(const [change,reason] of [
    [s=>s.replace('nightly.csv','../nightly.csv'),'OWNERSHIP'],
    [s=>s.replace('nightly.csv','SCREEN.TXT'),'CONFLICT'],
    [s=>s.replace('1005','2010'),'BUSINESS_MISMATCH'],
    [s=>'{"owner":"other",'+s.slice(1),'INVALID_PROPOSAL'],
    [s=>JSON.stringify({...JSON.parse(s),approved:true}),'INVALID_PROPOSAL']
  ]){
    const {root,pins}=trial(t,change)
    const result=inspect(root,pins)
    assert.ok(result.blocked.includes(reason))
    assert.equal(result.candidate,null)
    assert.deepEqual(sources(root),original)
  }
})

test('A07 正しい形式でも提出後の版違いと再試行ファイルの欠落を止める',t=>{
  const {root,pins}=trial(t)
  assert.deepEqual(inspect(root,pins.toReversed()).blocked,['PROPOSAL_CHANGED'])
  assert.deepEqual(inspect(root,pins,true).blocked,['MISSING_PROPOSAL'])
  assert.deepEqual(sources(root),original)
})

test('A07 読み取り対象の別名を検出し、固定長原本と案を変更しない',t=>{
  const {root,pins}=trial(t)
  for(const file of ['partner.txt',slots[1]])linkSync(join(root,file),join(root,file+'.copy'))
  assert.deepEqual(inspect(root,pins).blocked,['INVALID_PROPOSAL','INVALID_SOURCE'])
  assert.equal(readFileSync(join(root,'partner.txt'),'utf8'),original['partner.txt'])
  assert.equal(digest(readFileSync(join(root,slots[1]))),pins[1])
})
