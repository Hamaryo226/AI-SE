import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {digest} from '../../impact/src/policy.mjs'
const root=join(import.meta.dirname,'..')
const args=name=>{
  const path=join(root,'example',name+'.json')
  return [path,digest(fs.readFileSync(path))]
}
const plan=args('plan'),a=args('S1'),b=args('S2'),c=args('S3')
const command=(...packets)=>spawnSync(process.execPath,[join(root,'inspect.mjs'),...packets.flat()],{encoding:'utf8',timeout:10000})

test('合成の台帳と3時点を入力して保留と再開の両方を表示',()=>{
  const p=command(plan,a,b,c)
  assert.equal(p.status,2)
  assert.equal(p.stderr,'')
  const result=JSON.parse(p.stdout)
  assert.equal(result.execute,false)
  assert.equal(result.stages.length,3)
  assert.deepEqual(result.stages.map(s=>s.observationHash),[a[1],b[1],c[1]])
  assert.deepEqual(result.stages.map(s=>s.rows.filter(r=>r.inspect).length),[2,4,3])
})
test('引数の過不足、古い台帳、順序逆転、履歴の不整合、指紋差は判定を出さない',()=>{
  for(const call of [[],[plan],[plan,a[0]],[plan,c,a],[a,b],[plan,[a[0],b[1]]],[plan,['NOT-PUBLIC.json',b[1]]]]){
    const p=command(...call)
    assert.equal(p.status,1)
    assert.equal(p.stdout,'')
    assert.doesNotMatch(p.stderr,/NOT-PUBLIC|json|\.mjs/)
  }
})
test('全行照合できても実行不可。原本・出力先に追加や変更を残さない',()=>{
  using dir=fs.mkdtempDisposableSync(join(tmpdir(),'検収 判定-'))
  const original=JSON.parse(fs.readFileSync(plan[0]))
  const snapshot=JSON.parse(fs.readFileSync(c[0]))
  snapshot.current=original.items.map(({category,...row})=>({...row,outcome:'known'}))
  snapshot.answers.push({...snapshot.answers.at(-1),id:'R10',replaces:'R09',state:'closed'})
  const path=join(fs.realpathSync(dir.path),'現況 追加.json')
  const bytes=Buffer.from(JSON.stringify(snapshot))
  fs.writeFileSync(path,bytes,{flag:'wx'})
  const p=command(plan,c,[path,digest(bytes)])
  assert.equal(p.status,0)
  assert.equal(p.stderr,'')
  const latest=JSON.parse(p.stdout).stages.at(-1)
  assert.ok(latest.rows.length===8&&latest.rows.every(r=>r.inspect))
  assert.equal(latest.execute,false)
  assert.equal(latest.approvalTransferred,false)
  assert.equal(latest.humanAcceptance,'pending')
  assert.deepEqual(fs.readdirSync(dir.path),['現況 追加.json'])
  assert.deepEqual(fs.readFileSync(path),bytes)
})
