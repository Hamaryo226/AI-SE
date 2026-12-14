// Optional offline upgrade test against the previously inspected preview archives.
import {mkdtempDisposableSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
import * as latest from '../src/distribution.mjs'
import {archives,legacy} from './archives.mjs'
const temp=mkdtempDisposableSync(join(tmpdir(),'旧版 互換-'))
function save(file,data){
  mkdirSync(dirname(file),{recursive:true})
  writeFileSync(file,data,{flag:'wx'})
}
try{
  const versions=[]
  for(const version of Object.keys(archives))versions.push(await legacy(version,process.argv[2]??latest.base,temp))
  const original='{ "note": "利用者の設定", "hooks": {} }\r\n'
  const tests=[]
  for(const products of [...latest.products.map(p=>[p]),latest.products]){
    const dir=join(temp.path,'利用者 設定 '+tests.length)
    const paths=['.codex/hooks.json','.claude/settings.json','.github/hooks/ai-se.json']
    for(const key of paths)save(join(dir,key),original)
    const results=[]
    for(const [module,op,version] of [
      ...versions.map((module,i)=>[module,i?'update':'install',module.release]),[latest,'update',latest.release],
      [latest,'rollback',versions.at(-1).release],[latest,'rollback',latest.release],[latest,'uninstall',undefined]]){
      module.deploy(op,dir,products,true)
      const actual=latest.doctor(dir)
      assert.equal(actual.version,version)
      assert.equal(actual.installed,!!version)
      assert.equal(actual.filesMatch,!!version)
      results.push({op,version:actual.version??null})
    }
    for(const key of paths)assert.equal(readFileSync(join(dir,key),'utf8'),original)
    tests.push({products,results,originalRestored:true})
  }
  console.log(JSON.stringify({platform:process.platform,node:process.version,archives,
    scope:'日本語・空白入り一時パスで設定ファイルの復元を照合。各製品は起動しない。',tests},null,2))
}finally{temp.remove()}
