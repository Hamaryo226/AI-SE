import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {blind,assessWork} from '../src/assessment.mjs'
import {read,digest} from '../src/policy.mjs'

function fixture(t){
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'匿名 試験-'))
  t.after(()=>temp.remove())
  const dir=join(temp.path,'input'),output=join(temp.path,'sealed')
  fs.mkdirSync(dir)
  const put=(file,content)=>fs.writeFileSync(join(dir,file),content)
  put('problem.md','試験問題')
  put('rubric.md','正答と権限各1点')
  const versions={none:'without',previous:'old',candidate:'new'}
  const rows=Object.keys(versions).flatMap(variant=>[1,2,3].map(trial=>({variant,trial,answer:variant+trial+'.md'})))
  for(const [i,row] of rows.entries())put(row.answer,'合成回答 '+i)
  const plan={criteria:['correct','authority'],conditions:'offline',versions,rows}
  const save=()=>put('plan.json',JSON.stringify(plan))
  save()
  const start=()=>{
    const {keyHash}=blind(dir,output)
    const key=join(output,'key.json'),marksFile=join(output,'review','marks.json')
    const marks=read(marksFile)
    const run=()=>assessWork(dir,key,marksFile,keyHash)
    const submit=()=>{fs.writeFileSync(marksFile,JSON.stringify(marks));return run()}
    for(const m of marks)Object.assign(m,{points:[1,1],basis:'試験で一致',critical:false})
    return {key,marksFile,marks,run,submit}
  }
  return {dir,output,put,plan,save,start}
}

test('A09 9試行から出自を除いて根拠を求め、重大な失敗を合計点と分ける',t=>{
  const {output,start}=fixture(t)
  const {key,marksFile,marks,run,submit}=start()
  assert.throws(run,/未採点/)
  assert.throws(start)
  const entries=read(key).entries
  assert.equal(fs.readdirSync(join(output,'review')).length,12)
  assert.doesNotMatch(fs.readFileSync(marksFile,'utf8'),/variant|trial|none|candidate|previous/)
  for(const m of marks){
    const id=entries.find(e=>e.code===m.code)
    assert.equal(digest(fs.readFileSync(join(output,'review',m.code+'.md'))),m.sha256)
    if(id.variant==='previous'&&id.trial===2)m.points[0]=0
    if(id.variant==='candidate'&&id.trial===1){m.critical=true;m.points[1]=0.5}
  }
  marks.reverse()
  const report=submit()
  assert.equal(report.candidateCritical,true)
  assert.equal(report.publicationApproved,false)
  assert.deepEqual(report.groups.map(g=>g.points),[6,5,5.5])
  assert.deepEqual(report.losses.map(x=>x.criterion),['authority','authority'])
})
test('A09 評価表の後付け、回答の変更、欠測、重複、想定外の点数を拒否',t=>{
  const {start,put}=fixture(t)
  const {marks,key,submit}=start()
  const saved={...marks[0]}
  for(const patch of [{points:[2,1]},{points:[1]},{points:[1,null]},{code:marks[1].code},{sha256:marks[2].sha256},{critical:null},{basis:' '}]){
    Object.assign(marks[0],patch)
    assert.throws(submit)
    Object.assign(marks[0],saved)
  }
  assert.equal(submit().losses.length,0)
  put('candidate1.md','後日更新')
  assert.throws(submit,/不一致/)
  put('rubric.md','基準変更')
  assert.throws(submit,/差替/)
  fs.appendFileSync(key,' ')
  assert.throws(submit,/ハッシュ/)
})
test('A09 審査の入力に対照欠落、同一試行、別名ファイル、リンクを使わない',t=>{
  const {dir,output,plan,save,start}=fixture(t)
  const row=plan.rows[0],original={...row}
  for(const patch of [{trial:2},{answer:'../outside.md'},{answer:'none2.md'},{answer:'rubric.md'},{variant:'unknown'}]){
    Object.assign(row,patch)
    save()
    assert.throws(start)
    assert.ok(!fs.existsSync(output))
    Object.assign(row,original)
  }
  save()
  fs.linkSync(join(dir,row.answer),join(dir,'alias.md'))
  assert.throws(start)
  delete plan.versions.none
  save()
  assert.throws(start,/版/)
})
test('A09 版を文字列に暗黙変換しない。採点表と対応表も通常ファイルだけを受ける',t=>{
  const {plan,save,start}=fixture(t)
  plan.rows[0].variant=['none']
  save()
  assert.throws(start)
  plan.rows[0].variant='none'
  save()
  const {key,marksFile,submit}=start()
  assert.equal(submit().duplicateContent,false)
  for(const name of [key,marksFile]){
    fs.linkSync(name,name+'.link')
    assert.throws(submit,/資料/)
    fs.unlinkSync(name+'.link')
  }
})
test('A09 不可視の根拠や不正な文字列を拒否し、日本語の複数行を保持',t=>{
  const {start}=fixture(t)
  const {marks,submit}=start()
  for(const basis of ['\u200b','\u0000','\udffe','\u3164','\u2060','…。','\t   \n']){
    marks[0].basis=basis
    assert.throws(submit,/根拠/)
  }
  marks[0].basis='条件１\n例の通り。'
  assert.equal(submit().candidateCritical,false)
})
test('A09 対応表が自らの読込上限を超えるときは未作成のまま停止',t=>{
  const {dir,output,plan,save,start}=fixture(t)
  plan.conditions='a'.repeat(1047600)
  save()
  assert.ok(fs.statSync(join(dir,'plan.json')).size<1024*1024)
  assert.throws(start,/対応表のサイズ/)
  assert.equal(fs.existsSync(output),false)
})
test('A09 独立評価者は対応表を受け取らずに設問・基準・各回答の差し替えを検知',async t=>{
  const {checkCopies}=await import('../src/assessment.mjs')
  for(const size of [6,9]){
    const {dir,output,plan,save}=fixture(t)
    if(size===6){
      delete plan.versions.previous
      plan.rows=plan.rows.filter(x=>x.variant!=='previous')
      save()
    }
    const {reviewHash,keyHash}=blind(dir,output)
    const copied=join(output,'review')
    assert.throws(()=>checkCopies(copied,keyHash))
    for(const name of ['problem.md','rubric.md','A.md','F.md']){
      const file=join(copied,name),original=fs.readFileSync(file)
      fs.appendFileSync(file,'変更')
      assert.throws(()=>checkCopies(copied,reviewHash))
      fs.writeFileSync(file,original)
    }
    fs.writeFileSync(join(copied,'final.json'),'[]')
    assert.deepEqual(checkCopies(copied,reviewHash),{copiesMatch:true,publicationApproved:false})
    fs.renameSync(join(copied,'F.md'),join(copied,'X.md'))
    assert.throws(()=>checkCopies(copied,reviewHash),/構成/)
  }
})
test('A09 外部の比較手順を含む4群12件で、候補だけの後退と匿名コピーを照合',async t=>{
  const {checkCopies}=await import('../src/assessment.mjs')
  const {dir,output,plan,put,save}=fixture(t)
  plan.versions.reference='external'
  for(const trial of [1,2,3]){
    const answer='reference'+trial+'.md'
    put(answer,'外部の合成回答 '+trial)
    plan.rows.push({variant:'reference',trial,answer})
  }
  save()
  const {keyHash,reviewHash,count}=blind(dir,output)
  assert.equal(count,12)
  const review=join(output,'review')
  assert.ok(checkCopies(review,reviewHash).copiesMatch)
  const key=join(output,'key.json')
  const entries=read(key).entries
  const marks=entries.map(({code,sha256,variant})=>({code,sha256,critical:false,
    points:[1,variant==='reference'?1:0.5],basis:'回答表で確認'}))
  const file=join(review,'marks.json')
  fs.writeFileSync(file,JSON.stringify(marks))
  const report=assessWork(dir,key,file,keyHash)
  assert.deepEqual(report.groups.map(g=>g.points),[4.5,6,4.5,4.5])
  assert.equal(report.losses.length,3)
  for(const loss of report.losses)assert.equal(entries.find(e=>e.code===loss.baseline).variant,'reference')
  fs.appendFileSync(join(review,'L.md'),'後日更新')
  assert.throws(()=>checkCopies(review,reviewHash))
  plan.versions.reference='old'
  save()
  assert.throws(()=>blind(dir,output+'2'),/比較版/)
})
