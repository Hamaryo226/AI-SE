// A06. Run current Node checks only. All "実機" declarations below are disposable test data.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { run } from 'node:test'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { base } from '../summit/src/distribution.mjs'
import { prepare, report } from '../summit/office/field-review.mjs'
import { digest, pack, unpack, xml } from '../summit/office/package.mjs'
import { preservation, xlsxInputs } from '../summit/office/preservation.mjs'
import { synchronize } from '../summit/office/synchronization.mjs'

const catalogFile = 'office/quality-catalog.json'
const catalog = JSON.parse(readFileSync(join(base,catalogFile)))
const excluded = new Set(['V1','V2','V3','V4'])
const suites = ['office','office-regression','conflicts','conflict-audit','pdf-pages',
  'office-field-audit','office-field','windows-office','office-pair']
const file = suite => 'test/'+suite+'.test.mjs'

// Recover only fixed test definitions and the P3 comparison target. All imports
// and all workbooks, PNG fixtures and preservation observations come from summit.
function restoreChecks(dir) {
  const zip = readFileSync(new URL('../AI-SE-0.15.0-preview.zip',import.meta.url))
  assert.equal(digest(zip),'f0ab290cc4755d9d618b3af1ef8033c0650d3285f0f93985f691e418292d18f0')
  const archive = unpack(zip)
  assert.deepEqual(archive.get(catalogFile),readFileSync(join(base,catalogFile)))
  for (const name of ['test','tools','evidence']) mkdirSync(join(dir,name))
  const office = pathToFileURL(join(base,'office')).href.replaceAll("'","%27")+'/'
  const write = (name,source) => writeFileSync(join(dir,name),
    source.replaceAll('../office/',()=>office),{flag:'wx'})
  write(file('preservation'),archive.get(file('preservation')).toString())
  writeFileSync(join(dir,'evidence/preservation.json'),archive.get('evidence/preservation.json'),{flag:'wx'})
  write('tools/preservation.mjs',`import { preservation } from '../office/preservation.mjs'
console.log(JSON.stringify(preservation(),null,2))`)

  // V5 and V6 need only generated PNGs and workbooks, never a historical render.
  const source = archive.get(file('render-review')).toString()
  const start = source.indexOf('function png(')
  assert.ok(start>0)
  write(file('render-review'),`import test from 'node:test'
import assert from 'node:assert/strict'
import { crc32, deflateSync } from 'node:zlib'
import { decodePng } from '../office/png.mjs'
import { unpack, pack, xml } from '../office/package.mjs'
import { preservationBooks } from '../office/preservation.mjs'
const docs = preservationBooks()
`+source.slice(start))
  return ['preservation','render-review'].map(suite=>join(dir,file(suite)))
}

async function checkSuites() {
  using tmp = mkdtempDisposableSync(join(tmpdir(),'A06-'))
  const files = [...suites.map(suite=>join(base,file(suite))), ...restoreChecks(tmp.path)]
  const expected = new Map(Object.entries(catalog.tests).filter(([ref])=>!excluded.has(ref))
    .map(([ref,t])=>[t.file+'#'+t.name,ref]))
  const results = {}, pairs = []
  for await (const {type,data} of run({files,concurrency:3})) {
    if (type!=='test:pass' && type!=='test:fail') continue
    const path = 'test/'+basename(data.file)
    const ref = expected.get(path+'#'+data.name)
    const ok = type==='test:fail' ? false : data.skip || data.todo ? null : true
    if (ref) {
      assert.ok(!Object.hasOwn(results,ref),ref)
      results[ref] = ok
    } else if (path===file('office-pair')) {
      pairs.push({name:data.name,ok})
    } else {
      // One current, additional decimal parsing test has no historical DOC id.
      assert.equal(path,file('office-field'))
      assert.equal(data.name,'A06 予定数と申告票の小数を整数への丸め前に拒否する')
      assert.equal(ok,true)
    }
  }
  assert.deepEqual(Object.keys(results).sort(),[...expected.values()].sort())
  assert.equal(pairs.length,5)
  return {results,pairs}
}

// Replay the original pair counterexamples one at a time. Leave all non-Excel
// deliverables blank so none can hide a missing comparison or imply acceptance.
function exercise(variant) {
  using tmp = mkdtempDisposableSync(join(tmpdir(),'A06-'))
  const dir = join(tmp.path,'架空の申告')
  const ids = prepare(dir).filter(id=>id.endsWith('-xlsx-cells'))
  assert.equal(ids.length,2)
  for (const [i,id] of ids.entries()) {
    if (i && variant==='missing') continue
    const path = join(dir,id+'.json')
    const sheet = JSON.parse(readFileSync(path))
    const {before,cells} = xlsxInputs()
    let original = before
    if (i && variant==='margins') {
      const parts = unpack(before), page = xml(parts,cells.sheet)
      const changed = page.replace('left="0.25"','left="0.45"')
      assert.notEqual(page,changed)
      parts.set(cells.sheet,Buffer.from(changed))
      original = pack(parts)
      cells.originalSHA256 = digest(original)
    }
    if (i && variant==='revision') cells.changes.B25.value = '0.3'
    const reverse = value => Object.fromEntries(Object.entries(value).reverse())
    const order = i && variant==='order'
    if (order) {
      cells.changes = reverse(cells.changes)
      delete cells.drawings
    }
    const plan = JSON.stringify(order ? reverse(cells) : cells,null,order ? 2 : 0)
    const replay = synchronize('structured',original,plan)
    const files = {'original.xlsx':original,'plan.json':plan,'output.xlsx':replay.output,
      'diff.json':JSON.stringify(replay.report),'witness.txt':id+'\n架空の試験記録 '+id}
    for (const [name,data] of Object.entries(files)) {
      const key = id+'-'+name
      writeFileSync(join(dir,key),data,{flag:'wx'})
      sheet.sha256[key] = digest(data)
    }
    sheet.source = '実機'
    sheet.environment = {osVersion:'合成',excelVersion:'合成',powerPointVersion:'合成'}
    sheet.human = {reviewer:'架空',at:'2020-01-01T00:00:00.000Z'}
    for (const row of sheet.excel) {
      row.status = '合格'
      row.observation = '試験専用 '+row.item
    }
    writeFileSync(path,JSON.stringify(sheet))
  }
  const review = report(dir)
  const pair = review.pairs.find(p=>p.format==='xlsx' && p.change==='cells')
  const {recorded,failed} = review.deliverables
  const {status,readyForReview,humanAcceptance} = review
  return {variant,pair,recorded,failed,status,readyForReview,humanAcceptance}
}

function pairRows(tests) {
  const same = exercise('same'), order = exercise('order'), missing = exercise('missing')
  function matches(result,original,plan,recorded,failed) {
    const status = failed ? '不合格' : '保留'
    const pair = {format:'xlsx',change:'cells',original,plan,status:recorded===2?'記録充足':status}
    return isDeepStrictEqual(result,{variant:result.variant,pair,recorded,failed,status,
      readyForReview:false,humanAcceptance:'未判定'})
  }
  const controls = matches(same,true,true,2,0) && matches(order,true,true,2,0) && matches(missing,null,null,1,0)
  return ['original','plan'].map(key=>{
    const original = key==='original'
    const different = exercise(original?'margins':'revision')
    const ok = combine([controls,matches(different,!original,original,0,2),...tests.map(t=>t.ok)])
    return {id:'DOC-pair-'+key,ok,
      method:'両OSの合成xlsx票で'+(original?'印刷余白':'改訂番号')+'だけを変え、現行の組別判定を照合',
      evidence:{different,same,order,missing,tests}}
  })
}

function combine(values) {
  return values.includes(false) ? false : values.includes(null) ? null : true
}

function preservationEvidence(books,item) {
  if (item.id==='extract') return books.map(b=>({kind:b.kind,fields:Object.keys(b.extracted).length,C7:b.extracted.C7}))
  return item.probes.map(probe=>{
    const paths = []
    for (const book of books) {
      if (book.blocked.some(b=>b.reason===probe)) paths.push(book.kind)
      for (const c of book.cases) if (c.detected.includes(probe)) paths.push(book.kind+'/'+c.mode)
    }
    return {probe,paths}
  })
}

export async function measure() {
  // A test worker cannot recursively use the same test context.
  const {NODE_TEST_CONTEXT,...env} = process.env
  const {results,pairs} = JSON.parse(execFileSync(process.execPath,[import.meta.filename],
    {env,cwd:base,timeout:120000}))
  const books = results.P3===true ? preservation().books : null
  const rows = []
  for (const group of catalog.groups) for (const item of group.items) {
    if (item.tests.some(ref=>excluded.has(ref))) continue
    const tests = Object.fromEntries(item.tests.map(ref=>[ref,results[ref]]))
    const evidence = {tests}
    if (books && item.tests.includes('P3')) evidence.preservation = preservationEvidence(books,item)
    const method = (group.area==='Windows静的検査' ? 'Windows用スクリプトの静的検査' :
      '現行版の合成試験')+'。'+item.observe
    rows.push({id:'DOC-'+item.id,ok:combine(Object.values(tests)),method,evidence})
  }
  rows.push(...pairRows(pairs))
  return {rows,notes:[
    '現行の office/quality-catalog.json で試験番号を照合。P1〜P3・V5〜V6は0.15.0の試験定義を現行の処理に接続し、保全記録は再生成して旧期待値と比較。',
    '描画記録が必要なV1〜V4を含む11件は再試験対象外。過去の描画画像は使用していない。',
    'Windows用スクリプトは静的検査のみ。両OSの申告票は架空で、Office実機・実VBA・目視・人間の受入は未検証。'
  ]}
}

if (import.meta.main) console.log(JSON.stringify(await checkSuites()))
