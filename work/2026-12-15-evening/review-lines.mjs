// Add source-level evidence only to lines that were previously unclassified.
import {annotations} from './review-map.mjs'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {unpack} from '../../ridge/office/package.mjs'
import {digest} from './candidate.mjs'
const target=resolve(process.argv[2])
const base=import.meta.dirname
const load=p=>readFileSync(join(base,p))
const files=load('AI-SE-0.16.42-preview.zip')
assert.equal(createHash('sha256').update(files).digest('hex'),digest)
const zip=unpack(files)
const {rows,summary}=JSON.parse(load('audit42/checks.json'))
assert.equal(summary.zip,digest)
const original=JSON.parse(load('observed/run.json')).tests
assert.deepEqual(rows.map(r=>[r.file,r.line,r.name,r.checks.map(c=>[c.n,c.code])]),original.map(t=>[t.file,t.line,t.name,t.checks.map(c=>[c.n,c.code])]))
const review=[]
for(const [name,groups] of Object.entries(annotations)){
  const file='test/'+name+'.test.mjs'
  const src=zip.get(file).toString().split('\n')
  const tests=rows.filter(t=>t.file===file)
  const seen=new Set()
  let repeated=0
  for(const [numbers,kind,source] of groups){
    for(const n of numbers.split(' ').map(Number)){
      assert.ok(!seen.has(n),file+':'+n)
      seen.add(n)
      const instances=tests.flatMap(t=>t.checks.filter(c=>c.n===n))
      assert.ok(instances.length>0,file+':'+n)
      for(const c of instances){
        assert.equal(c.kind,'未分類')
        assert.equal(c.code,src[n-1].trim())
        Object.assign(c,{kind,source,review:'manual-42'})
      }
      repeated+=instances.length
    }
  }
  assert.ok(tests.every(t=>t.checks.every(c=>c.kind!=='未分類')),file)
  review.push({file,tests:tests.length,sites:seen.size,instances:repeated})
}
const unknown=rows.filter(t=>t.checks.some(c=>c.kind==='未分類'))
const sites=review.reduce((total,r)=>total+r.sites,0)
const all=rows.flatMap(t=>t.checks)
const counts=Object.fromEntries(Object.entries(Object.groupBy(all,c=>c.kind)).map(([k,cs])=>[k,cs.length]))
const delta=summary.counts.未分類-counts.未分類
assert.equal(all.length,summary.total)
assert.equal(delta,review.reduce((n,r)=>n+r.instances,0))
const ranked=Object.entries(Object.groupBy(unknown,t=>t.file)).map(([file,ts])=>({file,tests:ts.length,unresolved:ts.flatMap(t=>t.checks).filter(c=>c.kind==='未分類').length})).sort((a,b)=>b.unresolved-a.unresolved)
const result={zip:digest,prior:summary.counts.未分類,sites,delta,counts,remaining:counts.未分類,withUnknown:unknown.length,onlyUnknown:unknown.filter(t=>t.checks.every(c=>c.kind==='未分類')).length}
mkdirSync(target)
writeFileSync(join(target,'checks.json'),JSON.stringify({summary:result,review,ranked,rows},null,2)+'\n')
const parts=['# 検査行の出典を再確認　v0.16.42','[開始時の索引](../audit42/index.md) ｜ [行別の出典と検査式](checks.json) ｜ [分類規則](../review-map.mjs)',
  '未分類'+result.prior+'組のうち、実際の検査式と呼出元を照合して'+sites+'行、延べ'+delta+'組の出典を記録した。残りは'+result.remaining+'組、該当'+result.withUnknown+'試験、全行未分類は'+result.onlyUnknown+'試験。共通処理を複数試験が使う場合は、同じ行を試験ごとに1組として数える。独立した品質観点の数には加算しない。',
  '固定指紋と保存結果は再現性の確認に用いる。同一実装や前後比較だけでは共通の誤りが残りうる。試験内で値を指定していても、要件との整合は別に審査する。新版の確認範囲はこの版のZIPに限定する。',
  '## 対象ファイル',
  '| 試験ファイル | 試験数 | 今回確認した行 | 延べ組数 |\n|---|---:|---:|---:|\n'+review.map(r=>'| '+[r.file,r.tests,r.sites,r.instances].join(' | ')+' |').join('\n')]
for(const [name,groups] of Object.entries(annotations)){
  parts.push('## '+name,'| 行番号 | 分類 | 根拠・限界 |\n|---|---|---|\n'+groups.map(([nums,k,s])=>'| '+nums.replaceAll(' ',', ')+' | '+k+' | '+s+' |').join('\n'))
}
writeFileSync(join(target,'README.md'),parts.join('\n\n')+'\n')
console.log(result)
console.log(ranked.slice(0,5))
