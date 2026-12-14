import test from 'node:test'
import assert from 'node:assert/strict'
import {posix,join} from 'node:path'
import fs from 'node:fs'
import {base} from '../src/distribution.mjs'
import {read} from '../src/policy.mjs'
const listed=read(join(base,'tools/sources.json'))
const paths=new Set([...listed,'evidence/local.json'])
const load=k=>fs.readFileSync(join(base,k),'utf8')
function check(path,target){
  const [file,anchor]=target.split('#')
  const key=file?posix.join(posix.dirname(path),file):path
  assert.ok(paths.has(key)||key.endsWith('/')&&listed.some(p=>p.startsWith(key)),path+' → '+target)
  if(anchor){
    // The current guide uses unique ATX headings with Japanese text and numbers.
    const headings=[...load(key).matchAll(/^#{1,6} (.+)$/gm)]
      .map(m=>m[1].trim().toLowerCase().replace(/[.]/g,'').replaceAll(' ','-'))
    assert.equal(headings.filter(h=>h===decodeURIComponent(anchor)).length,1,path+' → '+target)
  }
}
test('同梱Markdownの相対リンクは配布一覧にあり、章指定は固有の見出しを参照',()=>{
  let n=0,anchors=0
  for(const path of listed.filter(k=>k.endsWith('.md'))){
    for(const [,target] of load(path).matchAll(/\]\(([^)]+)\)/g)){
      if(/^[a-z]+:/i.test(target))continue
      check(path,target)
      n++
      if(target.includes('#'))anchors++
    }
  }
  assert.ok(n>=422&&anchors>=4)
})
test('基本票の手順の見出しとリンク切れの判別',()=>{
  check('docs/hook-coverage.md','verification.md#記録の作成と集計')
  assert.throws(()=>check('docs/field-coverage.md','verification.md#欠落見出し'))
  assert.throws(()=>check('docs/field-coverage.md','missing-file.md'))
})
