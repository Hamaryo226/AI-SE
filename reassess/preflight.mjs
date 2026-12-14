// Read-only preflight for the frozen 0.16.25 preview. No deployment or approval.
import {mkdirSync, realpathSync, writeFileSync} from 'node:fs'
import {basename, dirname, join, relative, isAbsolute, sep} from 'node:path'
import {isDeepStrictEqual as same} from 'node:util'
import {createRequire} from 'node:module'
import {base, release} from '../harbor/src/distribution.mjs'
import {controlBytes, digest, parseJson} from '../harbor/src/policy.mjs'
import {parseTrialJson} from '../harbor/src/trial-json.mjs'
import {report as fieldReport} from '../harbor/tools/field-coverage.mjs'
import {xlsxInputs} from '../harbor/office/preservation.mjs'
import {synchronize} from '../harbor/office/synchronization.mjs'
import {extract} from '../harbor/office/documents.mjs'
import {unpack} from '../harbor/office/package.mjs'

// SHA-256 from the archived preview, independent of the pins under inspection.
// Each row covers the entire record, then JSON.stringify(verifiedPlans).
const upgrades = [
  ['0.15.0','','5768e8281209cc7607b7c3210a68436d0bd8ab2b9531468e1f746ddcd014cc80',
   '6b58b055e705996e6c85ffc2520dfa2e559b7851de013470c2df2d025d84ab35'],
  ['0.16.5','-165','1fe669db86b84628160edce42014970a37564b59ea9bddfca2f70758012761a7',
   '5860e5b1a9568adb7c609c39c8b39c215cfa04bc0a03a8536f2b451d06a04d07'],
  ['0.16.9','-169','e12b2314ac7f8d06fd66cfee522b0ef1da746d1939c38b7e8b18fcca9d2240cf',
   '4d528da1fcabc4a04cd103d12a0461645668bc6e059102dd3cad64c84c62f0ea'],
  ['0.16.11','-1611','f29bae5927f2c10c69d3460ac555156df108cc458311d03baf2be8b564aaa40d',
   '61fc816b1683056f3d215e71a014b2e0f3cbb8da8d2aec219b7e5644f6fc6f26'],
  ['0.16.14','-1614','7e83620620fc802c30e4dd6bcbd993c25909533d62be0d3fa409add5f6fc4f7e',
   '2c8385e95c945275c4dc0334aecff7f203b59af05334a98ccbbaeb0f2ab377ae'],
  ['0.16.15','-1615','b56a641bb23db338ff4af1e479379bc30032f37b027e2f263bbc67b16a72349c',
   'af50a57721f24283dbe60df7f4c7e3f16b96948d347787c6cae91e95ba100fcc'],
  ['0.16.17','-1617','0b631469a7abbdbc375a8b5d9878d57feace8d94628ca7cdf0c264769d5175fd',
   'babcb9d6d80092179c05356f3c44bf0f44ac63be25af476ec863778ef64f33a9'],
  ['0.16.19','-1619','813a7b56dcfa674545c7dc0b7e272335a1366d38ddbb006bfd43078835e14047',
   'f8f4f7e86e75577cd9c8d721dbc9e134ab00c2a6ea89bf1c2d34c6001e4791cd']
]
const upgradeTests = 'a6912febeac711dde7fae5e8f0c9b9833c265a98f77de2df3c0a05c8ec336a54'
const oldAnswer = '5f68fccb355bbc90f5e2cce4ee41846508beef4db7dcde9dc7ce077d3c7a7c6d'
const answer = 'c000e6530d34241e47e0ab64561f2eca2ad87aeee4e5671fc4a644deb68d45ec'
const review = 'a1d3e81c09bf74a7d61bfea8ebccd57760be49d48604d494f4c632530cbce68d'
const initial = {
  field:'505b143e44f7f553ad2ad24c43784713bc687282023a1cb14a63429f2bbfd041',
  office:'147a1f8770827a3582190f510fa6af4693fdb92ff405004871592d963dec64f0'
}
const previousBase = join(import.meta.dirname,'../impact')
const json = value => JSON.stringify(value,null,2)+'\n'
const bytes = file => controlBytes(join(base,file))
function record(data) {
  try { return parseJson(data) } catch { return null }
}

function inspectUpgrades(issues) {
  const source = bytes('test/upgrade.test.mjs') ?? Buffer.alloc(0)
  const table = source.toString().match(/const planDigests=\{([^}]+)\}/)?.[1] ?? ''
  const entries = [...table.matchAll(/'([.\d]+)':'([a-f0-9]{64})'/g)]
  if (digest(source)!==upgradeTests) issues.push('upgrade.test.mjs')
  const migration = digest(bytes('skills/ai-se-migration/SKILL.md'))
  return upgrades.map(([previous,suffix,recordHash,expected]) => {
    const file = 'evidence/upgrade'+suffix+'.json'
    const data = bytes(file)
    const item = record(data)
    const plans = item?.verifiedPlans
    const calculated = Array.isArray(plans) ? digest(JSON.stringify(plans)) : null
    const matches = entries.filter(([,version]) => version===previous)
    const pinned = matches.length===1 ? matches[0][2] : null
    const valid = !!data && digest(data)===recordHash && item?.previous===previous &&
      item.release===release && item.migrationChange?.to===migration
    if (!valid) issues.push(file+'#record')
    if (calculated!==expected) issues.push(file+'#verifiedPlans')
    if (pinned!==expected) issues.push('planDigests#'+previous)
    return {previous,file,recordMatches:valid,expected,calculated,pinned,
      rerun:'node tools/upgrade.mjs ../AI-SE-'+previous+'-preview.zip'}
  })
}

// The two releases share the independently reviewed workbook answers. Keep
// their exact formatting and validate the replay before proposing a version edit.
function regenerateSample() {
  const prior = controlBytes(join(previousBase,'office/sample-expected.json'))
  if (!prior || digest(prior)!==oldAnswer) return null
  const text = prior.toString().replace('0.16.19/prepare-sample',release+'/prepare-sample')
  if (digest(text)!==answer) return null
  const key = parseJson(text)
  const {before,cells,media} = xlsxInputs()
  const [drawing,image] = media.drawings
  const {png,...part} = image
  if (digest(before)!==key.originalSHA256 || !same([drawing,{...part,pngSHA256:digest(Buffer.from(png,'base64'))}],key.media)) return null
  for (const plan of [cells,media]) {
    if (!same(plan.changes,key.changes) || plan.sheet!==key.sheet || plan.sheetName!==key.sheetName) return null
    const {output} = synchronize('structured',before,JSON.stringify(plan))
    const parts = unpack(output)
    if (digest(parts.get(key.sheet))!==key.updatedSheetSHA256 ||
        digest(parts.get(drawing.part))!==(plan===media ? key.updatedDrawingSHA256 : drawing.before) ||
        digest(parts.get(image.part))!==(plan===media ? key.media[1].pngSHA256 : image.before) ||
        !same(extract(output,key.sheet,Object.keys(key.unchanged)),key.unchanged)) return null
  }
  return text
}

// Mirror the exact ordered build inputs in office/field-review.mjs. Use the
// validated proposal for both sample files, so a stale pin cannot carry over.
function proposedBuild(text,source) {
  if (!text || digest(source)!==review) return null
  const inputs = [
    'office/relationships.mjs','office/pdf-pages.mjs','office/preservation.mjs','office/impact.json',
    'office/sync.mjs','office/synchronization.mjs','office/documents.mjs','office/package.mjs',
    'office/png.mjs','office/conflicts.mjs','office/sample-review.mjs','office/sample-expected.json',
    'src/policy.mjs','src/trial-json.mjs','src/witness.mjs','office/field-review.mjs','tools/office-field.mjs'
  ]
  const replacements = {'office/sample-expected.json':text,'office/sample-review.mjs':source}
  return digest(JSON.stringify(inputs.map(file => [file,digest(replacements[file] ?? bytes(file))])))
}

function inspectSheet(name,live,proposal,issues,files) {
  const file = 'evidence/'+name+'.json'
  const data = bytes(file)
  const saved = record(data)
  const key = name==='field' ? 'planHash' : 'build'
  const counts = name==='field' ? saved : saved?.deliverables
  const rows = name==='field' ? saved?.cells : saved?.results
  const measured = counts?.recorded>0 || counts?.failed>0 ||
    (Array.isArray(rows) && rows.some(row => row?.sheetHash || row?.recorded>0 || row?.source==='実機'))
  // Never infer blankness from a zero count alone. Only version and hash
  // may differ, including when a blocked or partially filled row is present.
  let blank = false
  const recordedHash = typeof saved?.[key]==='string' && /^[a-f0-9]{64}$/.test(saved[key]) ? saved[key] : null
  if (recordedHash && typeof saved.release==='string' && /^\d+\.\d+\.\d+$/.test(saved.release)) {
    try { blank = same({...parseTrialJson(data),release,[key]:live[key]},live) } catch { /* preserve */ }
  }
  const state = blank ? '未測定' : measured ? '記録あり' : '要保全'
  const reproducible = digest(json(proposal))===initial[name]
  if (!reproducible) issues.push(file+'#inputs')
  if (!blank) issues.push(file+'#preserve')
  if (saved?.release!==release) issues.push(file+'#release')
  const expected = reproducible ? proposal[key] : null
  if (!expected || saved?.[key]!==expected || live[key]!==expected) issues.push(file+'#'+key)
  if (blank && reproducible) files[file]=json(proposal)
  return {file,state,expected,calculated:live[key],recordedHash,reproducible}
}

function save(directory,result,files) {
  if (!directory.trim() || /^(?:--|[\\/]{2})/.test(directory)) throw Error()
  const parent = realpathSync(dirname(directory))
  for (const root of [base,previousBase,import.meta.dirname]) {
    const path = relative(realpathSync(root),parent)
    if (!(isAbsolute(path) || path==='..' || path.startsWith('..'+sep))) throw Error()
  }
  const dir = join(parent,basename(directory))
  mkdirSync(dir,{mode:0o700})
  result.proposed = Object.keys(files)
  for (const folder of new Set(result.proposed.map(dirname))) mkdirSync(join(dir,folder),{mode:0o700})
  for (const [file,value] of Object.entries({...files,'preflight.json':json(result)}))
    writeFileSync(join(dir,file),value,{flag:'wx',mode:0o600})
}

export function preflight({propose}={}) {
  const files = {}, issues = []
  if (release!=='0.16.25') throw Error('対象版を確認してください')
  const plans = inspectUpgrades(issues)
  const text = regenerateSample()
  const file = 'office/sample-expected.json'
  const data = bytes(file)
  const calculated = data ? digest(data) : null
  const source = bytes('office/sample-review.mjs')?.toString() ?? ''
  const pin = /^const answerSHA256 = '([a-f0-9]{64})'$/m
  const pinned = source.match(pin)?.[1] ?? null
  const sample = {file,expected:answer,calculated,pinned,reproducible:!!text}
  if (!text) issues.push(file+'#replay')
  if (calculated!==answer) issues.push(file+'#content')
  if (pinned!==answer || digest(source)!==review) issues.push('sample-review.mjs#answerSHA256')
  if (text) files[file]=text
  const devices = fieldReport()
  const field = inspectSheet('field',devices,devices,issues,files)
  const build = proposedBuild(text,source.replace(pin,"const answerSHA256 = '"+answer+"'"))
  // The Office module computes its build at load time, including the sample.
  let office
  if (data && source) {
    const current = createRequire(import.meta.url)('../harbor/office/field-review.mjs').report()
    office = inspectSheet('office',current,{...current,build},issues,files)
  } else {
    issues.push('evidence/office.json#inputs')
    office = {file:'evidence/office.json',state:'要保全',expected:null,calculated:null,recordedHash:null,reproducible:false}
  }
  const result = {release,ok:!issues.length,upgrades:plans,field,office,sample,issues}
  if (propose!==undefined) save(propose,result,files)
  return result
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2)
    if (args.length && (args.length!==2 || args[0]!=='--propose')) throw Error()
    const result = preflight({propose:args[1]})
    process.stdout.write(json(result))
    if (!result.ok) process.exitCode=2
  } catch {
    console.error('node reassess/preflight.mjs [--propose 新規フォルダ]　対象版、入力資料、出力先を確認してください。')
    process.exitCode=1
  }
}
