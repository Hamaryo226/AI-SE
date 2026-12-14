import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {cpSync,readFileSync,writeFileSync,mkdtempDisposableSync,appendFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {base} from '../src/distribution.mjs'
import {read} from '../src/policy.mjs'
import {study} from '../duties/study.mjs'

const saved=read(join(base,'evidence/duties.json'))
test('統合入口から分担照合を再現し、手順書の3コマンドと保存結果を照合する',()=>{
  const actual=study()
  assert.deepEqual(actual,saved)
  const commands=readFileSync(join(base,'duties/README.md'),'utf8').split('\n').filter(line=>line.startsWith('node ai-se.mjs duties '))
  assert.deepEqual(commands,[actual.series[0],actual.series[1],actual.paired].map(({args})=>'node ai-se.mjs duties '+args.join(' ')))
})
function launch(root,args){
  const run=spawnSync(process.execPath,[join(root,'ai-se.mjs'),'duties',...args],{encoding:'utf8',cwd:base,timeout:15000})
  assert.equal(run.stderr,'')
  const report=JSON.parse(run.stdout)
  assert.equal(run.status,{consistent:0,invalid:1,hold:2}[report.status])
  assert.equal(report.executionAllowed,false)
  assert.equal(report.humanAcceptance,'pending')
  return report
}
test('共通入口は不足・追加引数を消去せず拒否し、申請内容を表示しない',()=>{
  for(const args of [[],['--apply'],[...saved.series[0].args,'--apply'],[...saved.paired.args,'--products=codex']]){
    const result=launch(base,args)
    assert.equal(result.code,'USAGE')
    assert.doesNotMatch(JSON.stringify(result),/apply|codex|history|\.json/)
  }
})
test('手元の役割、配布目録、担当判定、参照表の差し替えを拒否し、復元後に一致する',()=>{
  using area=mkdtempDisposableSync(join(tmpdir(),'分担照合 配置-'))
  const {args,observed}=saved.series[0]
  for(const key of ['ai-se.mjs','src','duties','relay','roles','office','lab','skills','tools','docs']){
    cpSync(join(base,key),join(area.path,key),{recursive:true})
  }
  const build=()=>{
    const result=spawnSync(process.execPath,['--input-type=module','-e',
      "import {plan} from './tools/field.mjs';console.log(plan()[0].build)"],{cwd:area.path,encoding:'utf8',timeout:15000})
    assert.equal(result.status,0,result.stderr)
    assert.match(result.stdout.trim(),/^[a-f0-9]{64}$/)
    return result.stdout
  }
  const original=build()
  assert.deepEqual(launch(area.path,args),observed)
  for(const key of ['roles/ai-se-analyst.md','src/payload.json','duties/check.mjs','duties/resources.json','relay/basis.mjs']){
    const file=join(area.path,key),raw=readFileSync(file)
    appendFileSync(file,'\n')
    assert.equal(launch(area.path,args).code,'RELEASE',key)
    assert.notEqual(build(),original,key)
    writeFileSync(file,raw)
  }
  assert.equal(build(),original)
  assert.deepEqual(launch(area.path,args),observed)
})
