import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join,sep} from 'node:path'
import {pathToFileURL} from 'node:url'
import {decode,file,sha} from '../audit/package.mjs'

// Only integrated preview releases have an installer in this series.
const archives=Object.freeze({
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
  '0.14.0':'c34bc5447b70dd2eb4867dbc572bccee8e95ccfec5721fbaf14f4ec434bb42e3',
  '0.15.0':'f0ab290cc4755d9d618b3af1ef8033c0650d3285f0f93985f691e418292d18f0',
  '0.16.5':'e8e010dbe22513697baa189ea6edf9f697fcb1f6fa11e15e11e1ed9bb55b534f',
  '0.16.9':'b500e13741d8064903879994f391992d27924ad1fa4e333533645374ef59adea',
  '0.16.11':'244682499f655e3023cd72d4cc4293a16e530c110040f5c3e06d8ddac5d14131',
  '0.16.14':'741b7064b351e67a3fb23ed68d300bc6b5b7dcb67d69e523c6d6c4eb0e502c1e',
  '0.16.15':'804fad74ef6509cf436e3a6375ff5fee7ecefead1e0acbfe801e437b2eb38bcd',
  '0.16.17':'f46bc4f2a4f4f5d5cbd1267042d1d5b62dfa6d459530121b726b8f723f6733e4',
  '0.16.19':'5c77c2f17c77cad750f75f03ba667581105e169eeac5feb8c4952a41d65dde33',
  '0.16.25':'af45f4812e59fcbef6b0a916df4d7fc37763788824197697350fd1ad226c7fdf',
  '0.16.29':'5bec10c6abde5985c136dbc9d90cdc49756ed2ddafa91ac7e668e7b87673ea5f',
  '0.16.35':'35a38021f2dc850a1fc5cd732de6697ba7031b1bbbe434674cf09638e77f95f1'
})

const products=['codex','claude','copilot']
const combinations=Array.from({length:7},(_,i)=>products.filter((_,bit)=>(i+1)&(1<<bit)))
const root=dirname(import.meta.dirname)
const ledger='.ai-se/state/release.json'
const backup='.ai-se/state/previous.json'
const settings=['.codex/hooks.json','.claude/settings.json','.github/hooks/ai-se.json']

function save(path,bytes){
  fs.mkdirSync(dirname(path),{recursive:true,mode:0o700})
  fs.writeFileSync(path,bytes,{flag:'wx',mode:0o600})
}

async function installer(temp,version){
  const bytes=file(join(root,'AI-SE-'+version+'-preview.zip'))
  assert.equal(sha(bytes),archives[version],'検証対象外のZIP '+version)
  const entries=decode(bytes)
  const index=JSON.parse(entries.get('evidence/local.json'))
  assert.equal(index.release,version)
  const dir=join(temp,version)
  for(const [key,data] of entries){
    if(!/^(roles|skills)\/|^(tools\/sources|src\/payload)\.json$|^src\/(distribution|policy|hook)\.mjs$/.test(key))continue
    assert.equal(sha(data),index.sha256[key],version+' '+key)
    save(join(dir,key),data)
  }
  const module=await import(pathToFileURL(join(dir,'src/distribution.mjs')))
  assert.equal(module.release,version)
  return module
}

function snapshot(dir){
  const rows=[]
  for(const key of fs.readdirSync(dir,{recursive:true})){
    const path=join(dir,key)
    if(!fs.lstatSync(path).isDirectory())rows.push([key.split(sep).join('/'),sha(file(path))])
  }
  return Object.fromEntries(rows.sort(([a],[b])=>a<b?-1:a>b?1:0))
}
const fingerprint=files=>sha(JSON.stringify(files))

function exercise(dir,targets,versions){
  for(const key of settings)save(join(dir,key),'{ "note": "設定 '+key+'", "hooks": {} }\r\n')
  save(join(dir,'既存の原稿.txt'),'保持\n')
  const before=snapshot(dir),results=[],observed=new Map()
  const current=versions.at(-1)
  function step(module,op,expected){
    module.deploy(op,dir,targets,true)
    const state=current.doctor(dir)
    assert.equal(state.version,expected)
    assert.equal(state.installed,!!expected)
    assert.equal(state.filesMatch,!!expected)
    assert.equal(state.deploymentLocked,false)
    assert.deepEqual(state.products,expected?targets:undefined)
    const files=snapshot(dir)
    const previous=files[backup]?JSON.parse(file(join(dir,backup))).record.version:null
    assert.equal(previous,expected?(results.at(-1)?.version??null):null)
    // The two ledgers rotate during rollback. Compare all other bytes with
    // the actual payload observed when this version was reached by update.
    const payload=fingerprint(Object.fromEntries(Object.entries(files).filter(([key])=>key!==ledger&&key!==backup)))
    if(op==='rollback')assert.equal(payload,observed.get(expected))
    else if(expected)observed.set(expected,payload)
    results.push({op,version:state.version??null,previous,filesMatch:state.filesMatch,
      payload,ledger:files[ledger]??null})
  }
  for(const [i,module] of versions.entries()){
    step(module,i?'update':'install',module.release)
    if(['0.15.0','0.16.29'].includes(module.release)||module===current){
      step(current,'rollback',versions[i-1].release)
      step(current,'rollback',module.release)
    }
  }
  step(current,'uninstall',undefined)
  const after=snapshot(dir)
  assert.deepEqual(after,before)
  return {products:targets,results,original:fingerprint(before),restored:fingerprint(after),originalRestored:true}
}

export async function recover(){
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'段階 更新-'))
  try{
    const versions=[]
    for(const version of Object.keys(archives))versions.push(await installer(temp.path,version))
    const tests=combinations.map(targets=>exercise(join(temp.path,targets.join(' ')),targets,versions))
    return {release:versions.at(-1).release,archives,tests,productExecution:false}
  }finally{temp.remove()}
}

if(import.meta.main)console.log(JSON.stringify(await recover(),null,2))
