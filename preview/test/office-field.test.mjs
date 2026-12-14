// Record-validator tests with temporary, invented declarations. No Office execution or field results.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { base, release } from '../src/distribution.mjs'
import { digest, read } from '../src/policy.mjs'
import { unpack, pack, xml } from '../office/package.mjs'
import { synchronize } from '../office/synchronization.mjs'
import { prepare, report } from '../office/field-review.mjs'
import { pdfSample } from './office-fixture.mjs'
import { preservationBooks } from '../office/preservation.mjs'

const file = name => readFileSync(join(base,'office',name))
const run = (...args) => spawnSync(process.execPath,[join(base,'tools/office-field.mjs'),...args],{encoding:'utf8'})
const temp = t => {
  const folder = mkdtempDisposableSync(join(tmpdir(),'納品 実機-'))
  t.after(() => folder.remove())
  return join(folder.path,'試験票')
}
function setup(t) {
  const dir = temp(t)
  const sheets = prepare(dir,2,3).map(id => read(join(dir,id+'.json')))
  const save = s => writeFileSync(join(dir,s.id+'.json'),JSON.stringify(s))
  function attach(s,name,data) {
    const key = s.id+'-'+name
    writeFileSync(join(dir,key),data)
    s.sha256[key] = digest(data)
  }
  function simulate(s) {
    const {id,format,change} = s
    // Exercise the claimed-device path, including the CFB identifier, with inert test bytes.
    s.source = '実機'
    s.environment = {osVersion:'試験1',excelVersion:'試験2',powerPointVersion:'試験3'}
    s.human = {reviewer:'架空の確認者',at:'2020-01-01T00:00:00.000Z'}
    s.observed = {...s.expected}
    for (const row of [...s.excel,...s.pages,...s.slides]) {
      row.status = '合格'
      row.observation = '試験専用 '+row.item
    }
    const parts = unpack(preservationBooks().before)
    if (format === 'xlsm') {
      const dummy = Buffer.alloc(512)
      dummy.write('d0cf11e0a1b11ae1','hex')
      parts.set('xl/vbaProject.bin',dummy)
      parts.set('[Content_Types].xml',Buffer.from(xml(parts,'[Content_Types].xml').replace(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml',
        'application/vnd.ms-excel.sheet.macroEnabled.main+xml')))
    }
    const shape = 'xl/drawings/drawing1.xml', image = 'xl/media/image1.png'
    const original = pack(parts)
    const drawings = change === 'cells' ? [] : [
      {part:shape,before:digest(parts.get(shape)),originalText:'連携案　調整中',text:'指定'},
      {part:image,before:digest(parts.get(image)),png:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGP4/x8AAwAB//wl3FEAAAAASUVORK5CYII='}
    ]
    const config = JSON.stringify({...JSON.parse(file('impact.json')),originalSHA256:digest(original),sheetName:'影響調査表',drawings})
    const result = synchronize('structured',original,config)
    attach(s,'original.'+format,original)
    attach(s,'plan.json',config)
    attach(s,'diff.json',JSON.stringify(result.report))
    attach(s,'output.'+format,result.output)
    attach(s,'print.pdf',pdfSample(2))
    attach(s,'briefing.pptx',file('examples/membership/briefing.pptx'))
    attach(s,'witness.txt',id+'\r\n架空の証跡 '+id)
    save(s)
  }
  return {dir,sheets,save,attach,simulate}
}

test('A06 実機票の初期状態は両OSの8ケース・24点すべて未測定で、CLIは新規作成のみ',t => {
  const dir = temp(t)
  assert.equal(run('prepare',dir).status,0)
  assert.equal(run('prepare',dir).status,1)
  const result = run('report',dir)
  assert.equal(result.status,2)
  const blank = report()
  const prepared = JSON.parse(result.stdout)
  for (const cell of prepared.results) {
    assert.equal(cell.sheetSHA256,digest(readFileSync(join(dir,cell.id+'.json'))))
    delete cell.sheetSHA256
  }
  assert.deepEqual(prepared,blank)
  assert.equal(blank.release,release)
  assert.equal(blank.results.length,8)
  assert.deepEqual(blank.deliverables,{total:24,recorded:0,failed:0,unverified:24,percent:0})
  assert.equal(blank.humanAcceptance,'未判定')
  assert.equal(blank.readyForReview,false)
  assert.equal(run('hash',join(dir,'plan.json')).stdout.trim(),digest(readFileSync(join(dir,'plan.json'))))
  assert.throws(() => prepare(temp(t),0,3))
})

test('A06 実機申告の記録充足は受入と分離し、模擬・未確認・不合格・保留を合格に加えない',t => {
  const {dir,sheets,save,simulate} = setup(t)
  sheets.forEach(simulate)
  const complete = report(dir)
  assert.equal(complete.readyForReview,true)
  assert.equal(complete.humanAcceptance,'未判定')
  assert.equal(complete.deliverables.percent,100)
  sheets[0].source = '模擬'
  sheets[1].pages[1].status = '未検証'
  sheets[2].slides[2].status = '不合格'
  sheets[3].blocker = '証跡保管先の確認待ち'
  sheets.slice(0,4).forEach(save)
  const partial = report(dir)
  assert.equal(partial.readyForReview,false)
  assert.equal(partial.status,'不合格')
  assert.equal(partial.deliverables.unverified,7)
  assert.equal(partial.deliverables.failed,1)
  assert.deepEqual(partial.results[1].remaining,['pages 2'])
  assert.deepEqual(partial.results[2].failures,['slides 3'])
  assert.equal(partial.results[3].status,'保留')
})

test('A06 別版、項目欠落、ページ重複、枚数違い、目視記録と環境の欠落を拒否',t => {
  const {dir,sheets:[s],save,simulate} = setup(t)
  simulate(s)
  for (const edit of [
    x => x.release = '旧版', x => x.build = digest('旧版'), x => x.os = 'macos',
    x => x.expected.pages = 1, x => x.observed.slides = 2, x => x.observed.pages = 1,
    x => x.excel.pop(), x => x.pages[1].item = 1, x => x.slides.pop(),
    x => x.slides[1].observation = ' ', x => x.pages[0].status = '対象外',
    x => x.human.reviewer = '', x => x.human.at = '2099-02-01T00:00:00.000Z',
    x => x.environment.excelVersion = '', x => x.source = '未測定', x => x.humanAcceptance = '承認'
  ]) {
    const copy = structuredClone(s)
    edit(copy)
    save(copy)
    assert.throws(() => report(dir),/A06/)
  }
  writeFileSync(join(dir,s.id+'.json'),JSON.stringify(s).replace('"status":"合格"','"status":"不合格","stat\\u0075s":"合格"'))
  assert.throws(() => report(dir),/重複/)
})

test('A06 証跡差し替え、同一記録の流用、旧PDF・スライド欠落と出力のすり替えを検出',t => {
  const {dir,sheets:[s,other],save,attach,simulate} = setup(t)
  simulate(s)
  simulate(other)
  attach(other,'witness.txt',other.id+'\n架空の証跡 '+s.id+'\n')
  save(other)
  assert.throws(() => report(dir),/重複/)
  simulate(other)
  writeFileSync(join(dir,s.id+'-witness.txt'),'秘密の差替内容')
  assert.throws(() => report(dir),/SHA-256/)
  assert.doesNotMatch(run('report',dir).stderr,/秘密の差替内容/)
  simulate(s)
  const deck = unpack(file('examples/membership/briefing.pptx'))
  deck.delete('ppt/slides/slide3.xml')
  for (const [name,data,pattern] of [
    ['print.pdf',file('examples/membership/impact.pdf'),/PDF/],
    ['briefing.pptx',pack(deck),/PowerPoint/],
    ['output.xlsx',file('templates/impact.xlsx'),/更新差分/],
    ['diff.json','{}',/更新差分/]
  ]) {
    attach(s,name,data)
    save(s)
    assert.throws(() => report(dir),pattern)
    simulate(s)
  }
})

test('A06 合成原本と計画だけを準備し両OSの4経路をCLIで再現、実測に加算しない',t=>{
  const dir=temp(t)
  const made=run('prepare-sample',dir)
  assert.equal(made.status,0)
  assert.equal(run('prepare-sample',dir).status,1)
  const books=preservationBooks()
  for(const id of JSON.parse(made.stdout).ids){
    const name=suffix=>join(dir,id+'-'+suffix)
    if(id.includes('-xlsm-')){
      assert.throws(()=>readFileSync(name('original.xlsm')),{code:'ENOENT'})
      continue
    }
    const original=name('original.xlsx'),plan=name('plan.json'),output=name('output.xlsx')
    assert.deepEqual(readFileSync(original),books.before)
    assert.throws(()=>readFileSync(output),{code:'ENOENT'})
    const execution=spawnSync(process.execPath,[join(base,'office/sync.mjs'),'structured',original,plan,output])
    assert.equal(execution.status,0)
    const expected=id.endsWith('-media')?books.drawings:books.cells
    assert.ok(readFileSync(output).equals(expected))
    assert.equal(JSON.parse(execution.stdout).saved,digest(expected))
    assert.deepEqual(readFileSync(original),books.before)
  }
  assert.equal(report(dir).deliverables.recorded,0)
})


test('A06 予定数と申告票の小数を整数への丸め前に拒否する',t=>{
  const dir=temp(t)
  assert.equal(run('prepare',dir,'1.00000000000000001','3').status,1)
  const [id]=prepare(dir)
  for(const key of ['plan',id]){
    const path=join(dir,key+'.json')
    const original=readFileSync(path,'utf8')
    const fractional=original.replace('"pages": 1','"pages": 1.00000000000000001')
    assert.notEqual(original,fractional)
    assert.deepEqual(JSON.parse(original),JSON.parse(fractional))
    writeFileSync(path,fractional)
    assert.throws(()=>report(dir),/整数/)
    writeFileSync(path,original)
  }
})
