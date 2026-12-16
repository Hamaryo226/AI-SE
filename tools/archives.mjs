// Optional offline upgrade test against the previously inspected preview archives.
import {existsSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {unpack,digest} from '../office/package.mjs'
export const archives=Object.freeze({
  '0.1.0':'29cfdf0237e2fe4f80aed130bd9d6db75d78b0eb873e5c67998aeaa4c9115f2f',
  '0.2.0':'3f8284f4b657cd8c652a2f737b383b09b3439b940bd990f25166ed1fea04d1b6',
  '0.3.0':'f5fb99a49d58e616657783254ebfebd146b7c4a152dd84ac4a00120d9887ed63',
  '0.4.0':'e8d10fcf6194ed35dce42dd6c10745e87871124f123776490e915f9c8e682d83',
  '0.5.0':'41d0705c35fe5b50676147228fd1decf065f1177a34fa2c3f00969507fb2b91e',
  '0.6.0':'6474aae1a0eaee3c7aca74bd6cae1ef86041805065def1cc0a8a65579589a69a',
  '0.7.0':'0b28bd03cc5cb49caca505601fe3aa2ac329250bfaa75b41017457ee1d343f49',
  '0.8.0':'2da48f81726e5944744ced0cbe65b096af4897458388c4b3ea9a2a2d89f41564',
  '0.9.0':'538d99ba9f3614c3bce83af0a6958bcd8ac16f66ee04b445ab0d0eb2c8ad36d1',
  '0.10.0':'9f56ebc69b75d0c16728967f720cdd5d93f3661c89346debfb385ab629b0aaec',
  '0.11.0':'18ee856b5c0d4c86c5c5e4962b480544c05955262323e17b0d155d95a72710a8',
  '0.12.0':'0cac70b2c718de0ac9b50ac1f05c1c3ad25f4fa81aafbd42ac543816bc1119b1',
  '0.13.0':'fd57033e33d4b02860346a6760aff08113945c9a0bb91b438510f5cbe67d6088',
  '0.14.0':'c34bc5447b70dd2eb4867dbc572bccee8e95ccfec5721fbaf14f4ec434bb42e3'
})
function save(file,data){
  mkdirSync(dirname(file),{recursive:true})
  writeFileSync(file,data,{flag:'wx'})
}
export async function legacy(version,folder,temp){
  assert.ok(Object.hasOwn(archives,version))
  const name='AI-SE-'+version+'-preview.zip'
  const flat=join(folder,name)
  const bytes=readFileSync(existsSync(flat)?flat:join(folder,'releases','legacy',name))
  assert.equal(digest(bytes),archives[version],'検証対象外のZIP')
  const files=unpack(bytes)
  const index=JSON.parse(files.get('evidence/local.json'))
  assert.equal(index.release,version)
  const dir=join(temp.path,version)
  for(const [key,sha] of Object.entries(index.sha256)){
    if(!/^(?:skills\/|roles\/|src\/(?:policy|distribution|hook)\.mjs$|tools\/sources\.json$)/.test(key))continue
    assert.ok(!key.includes('..')&&!key.includes('\\'))
    const item=files.get(key)
    assert.equal(digest(item),sha)
    save(join(dir,key),item)
  }
  const module=await import(pathToFileURL(join(dir,'src/distribution.mjs')))
  assert.equal(module.release,version)
  return module
}
