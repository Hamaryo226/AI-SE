import assert from 'node:assert/strict'
import {join} from 'node:path'
import {decode,file,sha} from './package.mjs'

const folders=['portfolio-v10','comparison-v11','continuity-v12','governance-v13','delivery-v14']
export function lineage(entries,folder){
  const baseline=JSON.parse(entries.get('evidence/runtime-v15/upgrade.json')).archives
  assert.equal(Object.keys(baseline).length,14)
  const versions=Object.entries(baseline).map(([version,pin])=>{
    const raw=file(join(folder,'AI-SE-'+version+'-preview.zip'))
    assert.equal(sha(raw),pin)
    const prior=decode(raw)
    const index=JSON.parse(prior.get('evidence/local.json'))
    assert.equal(index.release,version)
    for(const [key,expected] of Object.entries(index.sha256))assert.equal(sha(prior.get(key)),expected)
    const unlisted=[...prior.keys()].filter(k=>k!=='evidence/local.json'&&!Object.hasOwn(index.sha256,k))
    const folderIndex=Number(version.split('.')[1])-10
    const prefix=folders[folderIndex]
    function match(group){
      const paths=[...prior.keys()].filter(name=>name.startsWith(group)).sort()
      assert.ok(paths.length>0)
      assert.deepEqual(paths,[...entries.keys()].filter(name=>name.startsWith(group)).sort())
      for(const key of paths)assert.ok(prior.get(key).equals(entries.get(key)),key)
      return {files:paths.length,hash:sha(JSON.stringify(paths.map(k=>[k,sha(prior.get(k))])))}
    }
    return {version,sha256:pin,total:prior.size,indexed:Object.keys(index.sha256).length,unlisted,
      ...(prefix?{prefix,shared:match('evidence/'+prefix+'/'),skills:match('skills/')}:{} )}
  })
  return {versions,sharedEvidence:versions.reduce((s,v)=>s+(v.shared?.files??0),0),
    scope:'旧ZIPの全体ハッシュと台帳登録分、0.10以降の対象証跡と通常スキルを照合。過去版の回帰試験は含まない。'}
}
