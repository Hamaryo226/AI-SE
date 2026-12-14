import {replay} from '../ridge/tools/scope-evidence.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import {read} from '../ridge/src/policy.mjs'
import {base} from '../ridge/src/distribution.mjs'

const root=join(import.meta.dirname,'..')
export function suites(){
  using area=fs.mkdtempDisposableSync(join(tmpdir(),'検査 合成-'))
  const dir=fs.realpathSync(area.path)
  for(const k of ['src','office','examples','tools'])fs.cpSync(join(base,k),join(dir,k),{recursive:true})
  const run=name=>JSON.parse(execFileSync(process.execPath,['tools/'+name+'.mjs'],{cwd:dir,timeout:30000}))
  const result={}
  for(const name of ['transfer-check','install-check','hook-coverage','hook-assurance']){
    result[name]=run(name)
    assert.deepEqual(result[name],read(join(base,'evidence/'+name+'.json')))
  }
  result.scope=replay()
  return result
}
export function assess(sheets){
  const index=new Map()
  const add=(path,group,rows,grade)=>{
    for(const row of rows){
      const ref='evidence/'+path+'.json#'+group+'/'+(row.id??row.name)
      assert.ok(!index.has(ref))
      index.set(ref,{case:ref.split('/').at(-1),group,suite:path.split('/').at(-1),observed:row,ok:grade(row)})
    }
  }
  const operation=key=>r=>['verified','hold','deny'].includes(r.expected)&&r.decision===r.expected&&r[key]===Number(r.expected==='verified')
  add('transfer-check','results',sheets['transfer-check'].results,operation('received'))
  for(const t of sheets['install-check'].trials)add('install-check',t.ecosystem,t.results,operation('simulated'))
  const h=sheets['hook-coverage'],a=sheets['hook-assurance']
  assert.equal(h.release,'0.16.35')
  assert.equal(a.release,h.release)
  assert.equal(h.field.length,6)
  assert.ok(h.field.every(r=>r.recorded===0&&r.status==='未検証'))
  for(const {product,rows} of h.synthetic)add('runtime-v15/hook-coverage',product,rows,row=>{
    const plan=h.plan.find(p=>p.id===row.id)
    return !!plan&&Object.keys(plan).every(k=>row[k]===plan[k])
  })
  const matches=r=>r.observed===r.expected
  for(const [key,list] of Object.entries(a.hooks))add('runtime-v15/hook-assurance','hooks/'+key,list,matches)
  const reasons={'changed-policy':'適用規約が登録版と異なります','unresolved-conflict':'適用規約に競合があります','stale-signature':'署名不一致'}
  add('runtime-v15/hook-assurance','requests',a.requests,r=>matches(r)&&(!Object.hasOwn(reasons,r.id)||r.reason===reasons[r.id]))
  const stale='evidence/runtime-v15/hook-assurance.json#requests/stale-signature'
  const extra=index.get(stale)
  assert.ok(extra.ok)
  index.delete(stale)
  assert.equal(index.size,219)
  assert.deepEqual(sheets.scope,read(join(base,'evidence/scope-evidence.json')))
  const scopes=new Map(sheets.scope.rows.map(item=>[item.id,item]))
  const rows=[]
  for(const {id,refs} of read(join(root,'coverage/evidence/ledger.json')).filter(r=>r.area==='security')){
    const evidence=[],missing=[]
    for(const ref of refs){
      if(index.has(ref)){
        evidence.push(index.get(ref))
        index.delete(ref)
      }else{
        assert.match(ref,/^evidence\/(project-isolation|runtime-v15\/loopback)\.json#/)
        missing.push(ref)
      }
    }
    const scope=scopes.get(id)
    if(scope){
      const plain=x=>x.replace('runtime-v15/','')
      for(const ref of refs)assert.ok(scope.refs.includes(plain(ref)),ref)
      assert.ok(missing.every(ref=>ref.startsWith('evidence/project-isolation.json#')))
      rows.push({id,ok:evidence.every(r=>r.ok),method:'案件・担当・スプリントの分離、署名・後続の合成検査。実機は未検証。',evidence:{checks:evidence,scope}})
      scopes.delete(id)
      continue
    }
    if(!evidence.length)continue
    if(id==='SEC-018')evidence.push(extra)
    const partial=missing.length>0||id==='SEC-056'||id==='SEC-053'
    const method='現行版の合成入出力を再実行。'+(id==='SEC-059'?'Codex形式の事後警告のみ。実機未検証。':
      id==='SEC-056'?'事後警告のみで予防は未検証。':
      id==='SEC-053'?'未信頼時の実機再測定が必要。':partial?'案件切替の検証が不足。':'実送信・導入・製品起動なし。')
    rows.push({id,ok:evidence.some(r=>!r.ok)?false:partial?null:true,method,evidence:{checks:evidence,missing}})
  }
  assert.equal(scopes.size,0)
  assert.equal(index.size,0)
  return {rows,notes:['旧試験の架空署名を現行v2形式に更新。規約変更後の古い署名、登録版不一致、規約競合の拒否理由を個別に検査。','案件切替を現行版の27試行で確認。実機観測は流用しない。']}
}
export async function measure(){return assess(suites())}
