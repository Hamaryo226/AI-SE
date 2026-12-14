import test from 'node:test'
import assert from 'node:assert/strict'
import {compareVersions,scope} from '../scope.mjs'
import {read} from '../bridge.mjs'
import {readFileSync} from 'node:fs'

const snapshot=read('evidence/sprints.json')
test('LK-09 11題の原票、回帰、未解決事項と候補の直接参照を再照合する',()=>{
  assert.deepEqual(scope(),snapshot)
  assert.deepEqual(snapshot.sprints.filter(s=>s.directFileOverlap.length).map(s=>s.step),[2,5,7])
  for(const s of snapshot.sprints){
    assert.equal(s.candidateIntegration,'not-run')
    assert.equal(s.humanAcceptance,'pending')
    assert.ok(s.unverified.trim()&&s.next.trim())
    assert.equal(s.observed.pointer,'/steps/'+s.step)
  }
})

test('LK-10 旧新両方向の版混在を識別し、未確認の採用を許さない',()=>{
  const files=new Map(snapshot.changes.flatMap(c=>[c.before,c.after].filter(Boolean)
    .map(({path})=>[path,readFileSync(new URL('../../'+path,import.meta.url))])))
  assert.deepEqual(compareVersions(files).map(r=>r.disposition),
    ['known-collision','incompatible','incompatible','integration-pending'])
  for(const {after,before} of snapshot.changes){
    const mixed=new Map(files)
    mixed.set(after.path,before?files.get(before.path):Buffer.from(''))
    assert.throws(()=>compareVersions(mixed))
  }
})

test('LK-11 ビルド入力の範囲。依存変更やバッチ同時修正を含めない',()=>{
  const get=name=>readFileSync(new URL('../../lab/modern/'+name,import.meta.url),'utf8')
  const pom=get('pom.xml')
  assert.deepEqual(snapshot.changes.map(c=>c.after.path.split('/').pop()),
    ['MemberApplication.java','Members.vue','contracts.openapi.json','lookup.ts'])
  assert.ok(pom.includes('<include>MemberApplication.java</include>'))
  assert.ok(pom.includes('<include>contracts.openapi.json</include>'))
  assert.ok(get('main.ts').includes("import Members from './Members.vue'"))
  assert.ok(JSON.parse(get('tsconfig.json')).include.includes('Members.vue'))
  assert.equal(JSON.parse(get('package.json')).type,'module')
})
