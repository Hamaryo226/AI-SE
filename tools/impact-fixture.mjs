// Restore the reviewed development corpus, with no score key or later corrections in the copy.
import {mkdirSync,writeFileSync,readFileSync,lstatSync,realpathSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import {base} from '../src/distribution.mjs'
import {read} from '../src/policy.mjs'
import assert from 'node:assert/strict'

export function restoreCorpus(dir){
  const files=read(join(base,'tools/sources.json')).filter(k=>/^lab\/(?:legacy|modern|db)\/[a-zA-Z0-9_.-]+$/.test(k))
    .map(k=>k.slice(4)).concat('model.mjs').sort()
  assert.equal(files.length,29)
  const hash=createHash('sha256')
  const inputs=files.map(name=>{
    const path=join(base,name==='model.mjs'?'evidence/model-before-renewal.txt':'lab/'+name)
    assert.ok(lstatSync(path).isFile())
    const data=readFileSync(path)
    hash.update(name+'\0').update(data)
    return {name,data}
  })
  const sha256=hash.digest('hex')
  assert.equal(sha256,'da02bdf2bdf4bfddabb8b3408ff2c99065303d512730cfc8085a652e5b0b0f94','調査時のソースと不一致')
  mkdirSync(dir)
  for(const {name,data} of inputs){
    const dest=join(dir,'lab',name)
    mkdirSync(dirname(dest),{recursive:true})
    writeFileSync(dest,data,{flag:'wx'})
  }
  return {files:files.length,sha256,scope:'開発時の影響調査専用。契約更新の修正前。'}
}
if(process.argv[1]&&pathToFileURL(realpathSync(process.argv[1])).href===import.meta.url){
  if(process.argv.length!==3)throw Error('node tools/impact-fixture.mjs 新しい調査先')
  console.log(JSON.stringify(restoreCorpus(process.argv[2]),null,2))
}
