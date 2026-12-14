// Run only the fixed A06 synthetic suites. Never select executable files from catalog input.
import assert from 'node:assert/strict'
import { join, relative, sep } from 'node:path'
import { run } from 'node:test'
import { base, release } from '../src/distribution.mjs'
import { digest, read } from '../src/policy.mjs'

const files = ['office','office-regression','conflicts','conflict-audit','preservation',
  'windows-office','pdf-pages','office-field-audit','office-field','render-review'].map(name => 'test/'+name+'.test.mjs')
const catalogPath = join(base,'office/quality-catalog.json')
const preservationPath = join(base,'evidence/preservation.json')
const text = value => typeof value === 'string' && value.trim() && value.isWellFormed()
const key = (file,name) => file+'#'+name
function distinct(set,value) {
  assert.ok(text(value),'項目が空です')
  const normalized = value.normalize('NFKC').replace(/\s/g,'')
  assert.ok(!set.has(normalized),'重複 '+value)
  set.add(normalized)
}

export function validate(catalog, preservation=read(preservationPath)) {
  const {tests,groups,target,criterion,requirement} = catalog
  assert.deepEqual([catalog.release,target,criterion,requirement],['0.14.0',150,'A06','R07'])
  assert.equal(preservation.release,catalog.release)
  assert.equal(preservation.scope,'synthetic-only')
  const names = new Set(), areas = new Set(), ids = new Set(), defects = new Set()
  const checks = new Set(), used = new Set(), probes = new Set()
  for (const [ref,{file,name}] of Object.entries(tests)) {
    assert.ok(/^[A-Z]\d+$/.test(ref) && files.includes(file) && text(name) && name.startsWith('A06'),'試験参照 '+ref)
    distinct(names,key(file,name))
  }
  assert.ok(Array.isArray(groups) && groups.length,'分母なし')
  for (const {area,fieldRequirement,items} of groups) {
    distinct(areas,area)
    assert.ok(text(fieldRequirement) && Array.isArray(items) && items.length,'条件または項目の欠落 '+area)
    for (const {id,defect,expected,observe,severity,tests:refs,probes:links=[]} of items) {
      assert.ok(/^[a-z][a-z0-9-]*$/.test(id) && text(expected) && text(observe) && ['重大','通常'].includes(severity),'項目不備 '+id)
      distinct(ids,id)
      distinct(defects,defect)
      distinct(checks,expected+'#'+observe)
      assert.ok(Array.isArray(refs) && refs.length && new Set(refs).size===refs.length,'試験参照の欠落または重複 '+id)
      for (const ref of refs) {
        assert.ok(Object.hasOwn(tests,ref),'試験参照なし '+ref)
        used.add(ref)
      }
      assert.ok(Array.isArray(links) && (!links.length || refs.includes('P3')),'保全試験参照 '+id)
      for (const link of links) distinct(probes,link)
    }
  }
  assert.deepEqual(used,new Set(Object.keys(tests)),'未使用の試験参照')
  const recorded = new Set()
  for (const book of preservation.books) {
    for (const row of book.cases) for (const name of row.detected) recorded.add(name)
    for (const {reason} of book.blocked) recorded.add(reason)
  }
  assert.deepEqual(probes,recorded,'保全記録との参照不一致')
}

export function summarize(catalog, observations) {
  validate(catalog)
  const seen = new Map()
  for (const {file,name,status} of observations) {
    const test = key(file,name)
    assert.ok(!seen.has(test),'試験結果の重複 '+test)
    assert.ok(['合格','不合格','未検証'].includes(status),'不明な試験結果')
    seen.set(test,status)
  }
  const outcomes = {}
  for (const [ref,{file,name}] of Object.entries(catalog.tests)) {
    const test = key(file,name)
    assert.ok(seen.has(test),'試験結果なし '+test)
    outcomes[ref] = seen.get(test)
    seen.delete(test)
  }
  assert.equal(seen.size,0,'台帳外の試験結果')
  const totals = {合格:0,不合格:0,未検証:0,承認済み対象外:0}
  const criticalFailures = []
  const groups = catalog.groups.map(({area,fieldRequirement,items}) => {
    const results = {}
    for (const {id,tests,severity} of items) {
      const observed = tests.map(ref => outcomes[ref])
      const status = observed.includes('不合格') ? '不合格' : observed.includes('未検証') ? '未検証' : '合格'
      results[id] = status
      totals[status]++
      if (status==='不合格' && severity==='重大') criticalFailures.push(id)
    }
    return {area,count:items.length,results,fieldStatus:'未検証',fieldRequirement}
  })
  const count = groups.reduce((sum,g) => sum+g.count,0)
  return {release,criterion:'A06',requirement:'R07',scope:'synthetic-only',
    catalogSHA256:digest(JSON.stringify(catalog)),target:catalog.target,count,gap:catalog.target-count,
    totals,criticalFailures,acceptance:totals.不合格 ? '差し戻し' : '保留',
    retry:totals.未検証 ? '未検証となった項目の参照試験をNode.js 24で省略せず再実行する。' : null,
    tests:outcomes,groups}
}

if (import.meta.main) {
  const catalog = read(catalogPath)
  validate(catalog)
  const observations = []
  for await (const {type,data} of run({files:files.map(file=>join(base,file))})) {
    if (!['test:pass','test:fail'].includes(type)) continue
    const file = relative(base,data.file).split(sep).join('/')
    const status = type==='test:fail' ? '不合格' : data.skip || data.todo ? '未検証' : '合格'
    observations.push({file,name:data.name,status})
  }
  const report = summarize(catalog,observations)
  console.log(JSON.stringify(report,null,2))
  if (report.totals.不合格 || report.totals.未検証) process.exitCode = 1
}
