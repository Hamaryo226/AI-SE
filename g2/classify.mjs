import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
const read = path => readFileSync(path,'utf8')
const {tests,digest,release} = JSON.parse(read(process.argv[2] ?? 'g2/evidence/observed.json'))
const fixed = JSON.parse(read('ridge/evidence/local.json'))
const hash = s => createHash('sha256').update(s).digest('hex')
assert.equal(release,fixed.release)
assert.equal(digest,hash(tests.map((t,i)=>'ok '+(i+1)+' - '+t.name).join('\n')))
assert.equal(digest,fixed.trials[0].testsHash)
assert.equal(tests.length,512)
assert.deepEqual([...new Set(tests.map(t=>t.file))].sort(),fixed.files)
assert.equal(fixed.files.length,86)
// Reviewed assertion sites, pinned to the exact test source. Multiple grounds may coexist.
const saved = {
  inquiry:[22],'relay-receivers':[89],conflicts:[33],decision:[11],'duties-integration':[14],'hook-assurance':[11],
  'hook-coverage':[15],'install-check':[19],integration:[99,100],lab:[167,168],
  office:[154,155,156,157,160,161],'project-isolation':[39],proposals:[90],quay:[11],
  'relay-review':[71,81,83],results:[27,28,29,30,32,46,52,53,54,55,56],
  'scope-evidence':[13,17],story:[177],trace:[16,100],'transfer-check':[12],
  versioning:[105,141,164,176]
}
const repeat = {
  'sample-review':[97],'relay-review':[100],resources:[241],pairs:[132],cache:[97],'impact-score':[22],
  dependencies:[40],'office-field-audit':[28],'hook-assurance':[12],'hook-coverage':[16],'routing-cases':[22,24],versioning:[83,84]}
const fixedChecks=(lines,ref)=>Object.fromEntries(lines.map(line=>[line,ref]))
const independent = {
  'transfer-audit':{63:'転送可否別の期待値と未送信（59〜63行）'},
  'sample-review':{96:'office/sample-expected.json 2組の変更件数'},
  resources:{28:'N01〜04 手計算の閾値と集計値（28〜33行）',
    ...fixedChecks([205,206,207],'256通りの独立集計（198〜204行）')},
  pairs:{21:'5件中4対の手計算（21〜24行）',...fixedChecks([87,88,91,92,93,94],'6561通りを独立集計（72〜84行）')},
  'relay-delta':fixedChecks([115,116],'独立した固定点計算（111〜113行）'),
  approval:fixedChecks([41,42,43,44,45,47],'A01 署名と適用範囲の個別期待値（39〜47行）'),
  core:fixedChecks([21,22,23,24],'A01 組織上限と競合の手計算（19〜20行）'),
  'hook-assurance':fixedChecks([22,25],'A01/A04 許可・禁止入力の別表（21・24行）'),
  'hook-coverage':fixedChecks([33,35,36,37,39,40],'A04 個別の制御点と事後警告（33〜40行）'),
  affiliation:{18:'同一法人0〜2件（16行）',28:'AOIの他支店3件（24行）',94:'81通りの入力に対する独立総当たり計算（同ファイル90〜93行）'},
  inquiry:{94:'evidence/inquiry/resume-key.json 3時点の正解'},
  'relay-receivers':{123:'evidence/receivers17/key.json 後任回答',93:'evidence/receivers17/key.json 3草案の正解'},
  lab:{45:'D01 上限停止',52:'D06 K0004の4項目',99:'T33 初回受理',100:'T33 再受信',29:'D05 旧00001234・0円',44:'D01 採番初期値',80:'D04 旧総額',81:'D04 新総額'},
  routing:{11:'D05/D06 A・K0001',12:'D05/D06 B・K0003'},
  results:{41:'P01 新規保留',42:'D06 4件合計'},
  evaluator:{31:'evidence/evaluator/expected.json 出題時正解',54:'evidence/evaluator/expected.json の状態別終了値',74:'evidence/evaluator/expected.json の比較結果'}
}
// Narrow syntax only. A literal is traceable to the test, not necessarily to a specification.
function inlineBasis(code){
  const scalar=code.match(/assert\.(?:equal|deepEqual|strictEqual|deepStrictEqual)\([^,]+,\s*(false|true|null|undefined|-?\d+|'[^']*'|"[^"]*"|\[\])\s*\)\s*;?$/)
  if(scalar) return '試験内の固定値 '+scalar[1]
  if(/assert\.(?:match|doesNotMatch|throws|rejects)\(.*?,\s*\/[^/]+\/[imu]*\s*\)\s*;?$/.test(code))
    return '試験内の正規表現'
  if(/assert\.(?:throws|rejects|doesNotThrow|doesNotReject)\(/.test(code))
    return '試験内の例外有無の指定（理由の由来は別）'
}
const rows=[]
const inventory=JSON.parse(read('g2/evidence/tests.json'))
assert.deepEqual(tests.map(({lines,...t})=>t),inventory.tests)
for (const file of fixed.files) {
  const key=file.slice(5,-9)
  const source=read('ridge/'+file)
  assert.equal(hash(source),fixed.sha256[file])
  const lines=source.split('\n')
  const group=tests.filter(t=>t.file===file)
  for (const {name,line,column,lines:sites} of group) {
    assert.ok(lines[line-1].includes('test('),file+':'+line)
    assert.ok(sites.length>0)
    const checks=[]
    for(const n of sites){
      const code=lines[n-1].trim()
      const ref=independent[key]?.[n]
      const kind=ref?'独立原票':saved[key]?.includes(n)?'保存結果との一致':
        repeat[key]?.includes(n)?'決定性':inlineBasis(code)?'試験内指定':'未分類'
      const basis=ref ?? (kind==='試験内指定'?inlineBasis(code):kind!=='未分類'?kind:
        /Object\.keys|\.length|\.size\b/.test(code)?'件数・構造を含む検査':
        /\b(digest|hash|sha256|pin)\b/i.test(code)?'指紋を含む検査':
        /assert\.(throws|rejects|doesNotThrow|doesNotReject)/.test(code)?'例外条件・仕様出典未照合':
        /assert\.(match|doesNotMatch)/.test(code)?'パターン・仕様出典未照合':
        /,\s*(?:true|false|null|undefined|-?\d+|'[^']*'|"[^"]*")\s*[,)]/.test(code)?'定数を含む・独立性未確認':
        '比較式または共通関数・由来未確定')
      checks.push({n,kind,code,basis})
    }
    const kinds=[...new Set(checks.map(c=>c.kind))]

    rows.push({file,line,column,name,kinds,checks})
  }
}
for(const map of [saved,repeat,independent]) for(const [key,values] of Object.entries(map))
  for(const n of Array.isArray(values)?values:Object.keys(values).map(Number))
    assert.ok(rows.some(r=>r.file==='test/'+key+'.test.mjs' && r.checks.some(c=>c.n===n && c.kind!=='未分類')),key+':'+n)
const summary=Object.fromEntries(['独立原票','保存結果との一致','決定性','試験内指定','未分類'].map(k=>[k,rows.filter(r=>r.kinds.includes(k)).length]))
summary.locations=rows.reduce((sum,r)=>sum+r.checks.length,0)
summary.onlyUnknown=rows.filter(r=>r.kinds.length===1&&r.kinds[0]==='未分類').length
console.log(JSON.stringify({release,digest,summary,rows},null,2))
