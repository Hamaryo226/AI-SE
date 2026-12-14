// Read pinned archives in memory. Never import an old installer or write a registry.
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {base} from '../src/distribution.mjs'
import {controlBytes,digest,read} from '../src/policy.mjs'
import {bundleHash} from '../src/skill-review.mjs'
import {versionOf} from '../src/skill-version.mjs'
import {unpack} from '../office/package.mjs'

const releases=['0.15.0','0.16.5','0.16.9','0.16.11','0.16.14','0.16.15','0.16.17','0.16.19','0.16.25']
const rejected={
  '0.16.23':'c66f039d81f8654f19b020b1cf3ee9524c7f85f621e9eaa3e6e51f1acf78bd5b',
  '0.16.24':'8d6f1c7cc2a92c811eead37b7ed65d05aaeacfa8e0a343958cb59e6087713421'
}

export function labelHistory(directory){
  const names=Object.keys(read(join(base,'test/bundles.json'))).sort()
  assert.equal(names.length,15)
  const labels=Object.fromEntries(names.map(name=>[name,{}]))
  const conflicts=[],recognized={}
  for(const release of releases){
    const suffix=release==='0.15.0'?'':'-'+release.slice(2).replace('.','')
    const record=read(join(base,'evidence/upgrade'+suffix+'.json'))
    const bytes=controlBytes(join(directory,'AI-SE-'+release+'-preview.zip'),64*1024*1024)
    assert.equal(record.previous,release)
    assert.ok(bytes&&digest(bytes)===record.archive,'旧版ZIPの不一致 '+release)
    const skills=new Map()
    for(const [path,data] of unpack(bytes)){
      const match=path.match(/^skills\/([^/]+)\/(.+)$/)
      if(!match)continue
      const [,name,file]=match
      if(!skills.has(name))skills.set(name,new Map())
      skills.get(name).set(file,data)
    }
    assert.deepEqual([...skills.keys()].sort(),names)
    if(release==='0.16.25'){
      const prior=controlBytes(join(base,'evidence/priority/current.md'))
      assert.deepEqual(skills.get('ai-se-skill-factory').get('SKILL.md'),prior)
      // These drafts were reviewed before the released migration revision.
      Object.assign(labels['ai-se-migration'],rejected)
    }
    recognized[release]=0
    for(const [name,items] of skills){
      const label=versionOf(items.get('SKILL.md').toString())
      if(!label)continue
      if(name==='ai-se-migration')assert.ok(!Object.hasOwn(rejected,label))
      recognized[release]++
      const prior=labels[name][label],hash=bundleHash(items)
      if(prior&&prior!==hash)conflicts.push({name,label,release,prior,hash})
      labels[name][label]=hash // Keep the latest archive in release order.
    }
  }
  return {recognized,conflicts,labels}
}

if(import.meta.main){
  if(process.argv.length!==3)throw Error('node tools/label-history.mjs ZIP_DIR')
  const result=labelHistory(process.argv[2])
  assert.deepEqual(result.labels,read(join(base,'src/reviewed-labels.json')))
  console.log(JSON.stringify(result,null,2))
}
