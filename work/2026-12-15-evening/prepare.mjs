// Run only against a new copy of the verified G4 archive.
import assert from 'node:assert/strict'
import {join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
const cwd=resolve(process.argv[2])
const base='g4/AI-SE-0.16.41-preview.zip'
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const pin=sha(readFileSync(base))
assert.equal(pin,'170edf921d0a9cbfcc46be675b89eae433494619241d0744177940d4fd19807f')
const patch=readFileSync('work/2026-12-15-retest/tests.patch')
assert.equal(sha(patch),'243ccf37f1c9460bf58bfc00ac5d664372f34f9348270c874a522ebef3526970')
mkdirSync(cwd)
execFileSync('unzip',['-q',base,'-d',cwd])
execFileSync('git',['apply','--no-index','--whitespace=error','-'],{cwd,input:patch})
process.chdir(cwd)
const edit=(file,fn)=>{
  const body=readFileSync(file,'utf8'),next=fn(body)
  assert.notEqual(body,next,file)
  writeFileSync(file,next)
}
const list=JSON.parse(readFileSync('tools/sources.json'))
const originalAnswer=sha(readFileSync('office/sample-expected.json'))
for(const f of list){
  if(!/\.(md|mjs|json)$/.test(f)||f.startsWith('relay/examples/'))continue
  const old=readFileSync(f,'utf8')
  if(old.includes('0.16.41'))edit(f,t=>t.replaceAll('0.16.41','0.16.42'))
}
const answer=readFileSync('office/sample-expected.json','utf8')
assert.equal(sha(answer.replace('0.16.42','0.16.41')),originalAnswer)
for(const file of ['office/sample-review.mjs','docs/sample-review.md']){
  const text=readFileSync(file,'utf8')
  if(text.includes(originalAnswer))edit(file,s=>s.replaceAll(originalAnswer,sha(answer)))
}
edit('tools/upgrade.mjs',s=>s.replace("'0.16.35']\n])","'0.16.35'],\n  ['"+pin+"','0.16.41']\n])")
 .replace("sameFactory=new Set()","sameFactory=new Set(['0.16.41'])")
 .replace("'0.16.29','0.16.35']","'0.16.29','0.16.35','0.16.41']"))
edit('tools/label-history.mjs',s=>s.replace("if(release==='0.16.29'",`if(release==='0.16.41'){
        currentMatches[name]=checkCurrentSkill(name,items,approved[name])
        recognized[release]++
        continue
      }
      if(release==='0.16.29'`))
edit('test/retired-labels.test.mjs',s=>s.replace('旧11版','旧12版'))
edit('test/upgrade.test.mjs',s=>s.replace('旧11版','旧12版')
 .replace("['0.16.35','-1635',9,74,0,16,0]","['0.16.35','-1635',9,74,0,16,0],\n    ['0.16.41','-1641',0,74,0,16,0]")
 .replaceAll("'0.16.35'].includes","'0.16.35','0.16.41'].includes")
 .replace('const sameFactory=false',"const sameFactory=previous==='0.16.41'"))
edit('docs/upgrade.md',s=>s.replace('node tools/upgrade.mjs ../AI-SE-0.16.35-preview.zip','$&\nnode tools/upgrade.mjs ../AI-SE-0.16.41-preview.zip')
 .replace(/^\| v0\.16\.35 .*$/m,'$&\n| v0.16.41 | `'+pin+'` |')
 .replace(/^\| \[v0\.16\.35\].*$/m,'$&\n| [v0.16.41](../evidence/upgrade-1641.json) | 変更なし | 変更なし | 0 | 74／0 | 16／0 |')
 .replace('全77件','全84件').replaceAll('11版','12版').replace('1,018件','1,092件').replace('222件','238件').replace('154件','168件')
 .replace('v0.16.29 と v0.16.35','v0.16.41からの更新は台帳と控えのみ。v0.16.29 と v0.16.35'))
edit('docs/integration.md',s=>s.replace('対象は v0.16.42。','対象は v0.16.42。v0.16.41の固定ZIPに、SQLの切替条件、会員の各時点、規約と採点の独立期待値を検査する修正を統合した。配置物は同一。\n\n## v0.16.41までの統合経緯\n\n'))
edit('README.md',s=>s.replace('## 今回の変更','## 今回の変更\n\n切替・復旧SQLのロックと例外処理、T30の両時点、規約と採点の期待値を検査する。旧版からの更新試験にv0.16.41を追加し、配置物は同一のまま台帳と控えの更新を検査する。\n\n## v0.16.41での変更')
 .replace('upgrade-1635.json)から','upgrade-1635.json)・[v0.16.41](evidence/upgrade-1641.json)から'))
edit('tools/sources.json',s=>s.replace(/^(  "evidence\/upgrade-1635.json",)$/m,'$1\n  "evidence/upgrade-1641.json",'))
