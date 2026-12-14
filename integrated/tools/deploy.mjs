// Raw repository layout with an external, pinned inventory. No product is started.
import fs from 'node:fs'
import {dirname,join,relative,resolve,isAbsolute,sep} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
import {controlBytes,digest,parseJson} from '../src/policy.mjs'
import {deploy,direct,doctor,fleet,products,release} from '../src/distribution.mjs'

const usage='node tools/deploy.mjs [plan DIR codex,claude NEW.json | apply|remove DIR PLAN.json SHA256 [--apply]]'
function outside(dir,target) {
  if(!dir.trim()||/^[\\/]{2}/.test(dir)||/^[\\/]{2}/.test(target)||!target.endsWith('.json'))throw Error(usage)
  const root=fs.realpathSync(dir)
  const rel=relative(root,fs.realpathSync(dirname(resolve(target))))
  if(!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep))throw Error('計画は配置先の外に保管してください')
}
function command(args) {
  if(!args.length)return exercise()
  const [action,dir,arg,tail,flag]=args
  if(args.length===4&&action==='plan'){
    outside(dir,tail)
    const receipt=direct(dir,arg.split(','))
    const bytes=Buffer.from(JSON.stringify(receipt,null,2)+'\n')
    fs.writeFileSync(tail,bytes,{flag:'wx',mode:0o600})
    return {action,sha256:digest(bytes),...receipt}
  }
  if(['apply','remove'].includes(action)&&(args.length===4||args.length===5&&flag==='--apply')){
    outside(dir,arg)
    const bytes=controlBytes(arg,4*1024*1024)
    if(!bytes||digest(bytes)!==tail)throw Error('計画のSHA-256を確認してください')
    const expected=parseJson(bytes)
    const apply=!!flag
    const receipt=direct(dir,expected.products,{expected,remove:action==='remove',apply})
    return {action,apply,sha256:tail,root:receipt.root,changes:receipt.files.filter(f=>f.added).map(f=>f.path)}
  }
  throw Error(usage)
}

function snapshot(root) {
  const result={}
  for(const entry of fs.readdirSync(root,{withFileTypes:true,recursive:true})){
    if(entry.isDirectory())continue
    assert.ok(entry.isFile())
    const path=join(entry.parentPath,entry.name)
    result[relative(root,path).split(sep).join('/')]=[digest(fs.readFileSync(path)),fs.statSync(path).mode]
  }
  return result
}

// Exercise filesystem operations, not a simulation of the installed products.
export const combinations=Array.from({length:(1<<products.length)-1},(_,i)=>
  products.filter((_,bit)=>(i+1)&(1<<bit)))

export function exercise() {
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'配布 方式-'))
  const results=[]
  try{
    for(const targets of combinations){
      const workspace=method=>{
        const dir=join(temp.path,targets.join('-')+' '+method)
        fs.mkdirSync(dir)
        fs.writeFileSync(join(dir,'手元 設定.txt'),'原本\r\n')
        return dir
      }
      const a=workspace('直接配置'),b=workspace('インストーラー'),c=workspace('一括1'),d=workspace('一括2')
      const roots=[a,b,c,d],originals=roots.map(snapshot)
      const expected=direct(a,targets)
      const spec={version:release,operation:'install',targets:[c,d].map(dir=>({dir,products:targets}))}
      direct(a,targets,{expected,apply:true})
      deploy('install',b,targets,true)
      fleet(spec,true)
      const placed=roots.map(snapshot)
      const inventory=Object.fromEntries(expected.files.map(f=>[f.path,f.sha256]))
      for(const [i,root] of roots.entries()){
        for(const [key,hash] of Object.entries(inventory))assert.equal(placed[i][key][0],hash)
        assert.equal(doctor(root).filesMatch,i!==0)
      }
      assert.deepEqual(Object.keys(placed[0]).sort(),[...Object.keys(inventory),'手元 設定.txt'].sort())
      const again=direct(a,targets)
      assert.ok(again.files.every(f=>!f.added))
      direct(a,targets,{expected:again,apply:true})
      assert.deepEqual(deploy('install',b,targets,true).changes,[])
      assert.ok(fleet(spec,true).every(r=>!r.changes.length))
      assert.deepEqual(roots.map(snapshot),placed)
      direct(a,targets,{expected,remove:true,apply:true})
      deploy('uninstall',b,targets,true)
      fleet({...spec,operation:'uninstall'},true)
      assert.deepEqual(roots.map(snapshot),originals)
      const count=re=>Object.keys(inventory).filter(k=>re.test(k)).length
      const skills=count(/\/SKILL\.md$/),roles=count(/\/agents\//)
      assert.equal(skills,targets.includes('codex')&&targets.includes('claude')?30:15)
      assert.equal(roles,24*targets.length)
      results.push({products:targets,skills,roles,files:expected.files.length,layoutHash:digest(JSON.stringify(inventory)),
        identicalPayload:true,reinstallChanges:0,originalsRestored:true})
    }
    return {release,platform:process.platform,node:process.version,scope:'一時領域の実ファイルを比較。AI製品の認識、組織端末への配布と人間の受入は未確認。',
      rootsPerCase:{direct:1,installer:1,fleet:2},results}
  }finally{temp.remove()}
}

if(import.meta.main){
  try{console.log(JSON.stringify(command(process.argv.slice(2)),null,2))}
  catch(e){
    console.error(e.code||e instanceof SyntaxError?'計画、配置先、権限または実証結果を確認してください':e.message)
    process.exitCode=1
  }
}
