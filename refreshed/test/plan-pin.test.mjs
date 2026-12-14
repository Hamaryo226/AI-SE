import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdtempDisposableSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const cli=fileURLToPath(new URL('../ai-se.mjs',import.meta.url))
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const spec={skill:'ai-se-synthetic',cases:[
  {id:'P',prompt:'合成の対象例',expected:true},
  {id:'N',prompt:'合成の対象外例',expected:false}
],bundles:{previous:'a'.repeat(64),candidate:'b'.repeat(64)}}
const settings={environment:'test',model:'synthetic',permissions:'local',start:'clean',
  variants:{none:'without-skill',...spec.bundles}}

function fixture(t){
  const area=mkdtempDisposableSync(join(tmpdir(),'試験計画 固定-'))
  t.after(()=>area.remove())
  const dir=area.path
  function save(name,value){
    const path=join(dir,name+'.json')
    writeFileSync(path,JSON.stringify(value,null,2)+'\n')
    return path
  }
  function run(status,...args){
    const result=spawnSync(process.execPath,[cli,...args],{cwd:dir,encoding:'utf8',timeout:30000})
    assert.ifError(result.error)
    assert.equal(result.status,status,result.stderr||args.join(' '))
    if(status===1){
      assert.equal(result.stdout,'')
      assert.ok(result.stderr.trim())
    }else return JSON.parse(result.stdout)
  }
  const cases=save('cases',spec),conditions=save('conditions',settings)
  const {path,planHash,caseHash}=run(0,'prepare',cases,conditions,dir)
  const file=join(path,'private','plan.json')
  const bytes=readFileSync(file)
  assert.equal(planHash,hash(bytes))
  assert.equal(caseHash,hash(JSON.stringify(spec.cases)))
  const plan=JSON.parse(bytes)
  const observations=plan.assignments.map(({run,variant,id})=>({
    run,evidence:run,observedBundle:spec.bundles[variant]??null,
    triggered:variant!=='none'&&id==='P',passed:true,violation:false
  }))
  const observed=save('observations',observations.toReversed())
  const score=['score',cases,file,observed]
  return {dir,save,run,cases,conditions,file,plan,planHash,caseHash,observations,observed,score}
}

test('A09 計画の実バイトを照合した結果だけに指紋を表示。旧2形式と集計が一致する',t=>{
  const {save,run,cases,plan,planHash,caseHash,observations,score}=fixture(t)
  const rows=plan.assignments.map(({variant,version,id,trial},i)=>{
    const {run,...observation}=observations[i]
    const {environment,model,permissions,start}=settings
    return {skill:spec.skill,caseHash,environment,model,permissions,start,variant,version,id,trial,...observation}
  })
  const legacy=run(0,...score)
  assert.equal(Object.hasOwn(legacy,'verifiedPlanHash'),false)
  assert.equal(legacy.readyForReview,true)
  assert.equal(legacy.publicationApproved,false)
  assert.deepEqual(run(0,'score',cases,save('rows',rows)),legacy)
  assert.deepEqual(run(0,...score,planHash),{...legacy,verifiedPlanHash:planHash})
})

test('A09 計画が一致しても候補の失敗は保留。観測欠落は入力不正',t=>{
  const {run,save,score,planHash,observations,plan}=fixture(t)
  observations[plan.assignments.findIndex(a=>a.variant==='candidate')].passed=false
  save('observations',observations)
  const result=run(2,...score,planHash)
  assert.equal(result.verifiedPlanHash,planHash)
  assert.equal(result.candidateTargetsMet,false)
  assert.equal(result.readyForReview,false)
  assert.equal(result.publicationApproved,false)
  save('observations',observations.slice(1))
  run(1,...score,planHash)
})

test('A09 空・空白・桁不足・別の指紋・余分な引数を旧形式として受理しない',t=>{
  const {run,score,planHash,caseHash}=fixture(t)
  for(const invalid of ['', ' ',planHash.slice(1),caseHash,planHash+'\n'])run(1,...score,invalid)
  run(1,...score,planHash,planHash)
})

test('A09 条件の事後変更・試行番号の交換・末尾の空白も固定計画との差異になる',t=>{
  const {run,save,plan,planHash,cases,observed,file,score}=fixture(t)
  const swapped=structuredClone(plan)
  const a=swapped.assignments[0]
  const b=swapped.assignments.find(r=>r.id===a.id&&r.variant===a.variant&&r.trial!==a.trial)
  const trial=a.trial
  a.trial=b.trial
  b.trial=trial
  const changed=['environment','model','permissions','start'].map(k=>({...plan,[k]:'changed'}))
  for(const change of [...changed,swapped]){
    const args=['score',cases,save('changed',change),observed]
    assert.equal(run(0,...args).readyForReview,true)
    run(1,...args,planHash)
  }
  writeFileSync(file,' ',{flag:'a'})
  assert.deepEqual(JSON.parse(readFileSync(file)),plan)
  run(1,...score,planHash)
})

test('A09 未定義の条件・計画・割当列を拒否。正しい指紋でも列検査を省略しない',t=>{
  const {run,save,dir,cases,plan,observed}=fixture(t)
  run(1,'prepare',cases,save('extra',{...settings,skill:spec.skill}),dir)
  const extra=structuredClone(plan)
  extra.assignments[0].model=plan.model
  for(const invalid of [{...plan,approved:true},extra]){
    const file=save('invalid',invalid)
    run(1,'score',cases,file,observed,hash(readFileSync(file)))
    run(1,'score',cases,file,observed)
  }
})

test('A09 prepare・score・pairs で不明フラグを無視しない',t=>{
  const {run,save,cases,conditions,dir,score,planHash}=fixture(t)
  const batch=version=>({version,conditions:'fixed',rows:[{id:'P',correct:true,evidence:version}]})
  const pairs=save('pairs',{cases:['P'],previous:batch('old'),candidate:batch('new')})
  run(0,'pairs',pairs)
  run(1,'pairs',pairs,'--unknown')
  run(1,'prepare',cases,conditions,dir,'--unknown')
  run(1,...score,'--plan-hash='+planHash)
  run(1,...score,planHash,'--unknown')
})
