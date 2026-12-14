import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempDisposableSync,mkdirSync,cpSync,symlinkSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {base} from '../src/distribution.mjs'

test('規約ファイルの未使用枠へ照合票・要約・申請書を保存しない',()=>{
  using area=mkdtempDisposableSync(join(tmpdir(),'規約 保護-'))
  const root=join(area.path,'sample'),dir=join(root,'.ai-se','policies')
  cpSync(join(base,'examples/story'),root,{recursive:true})
  mkdirSync(dir,{recursive:true})
  const alias=join(area.path,'alias')
  symlinkSync(dir,alias,process.platform==='win32'?'junction':'dir')
  for(const path of [dir,alias])for(const args of [
    ['policy-snapshot',root],['checkpoint',root,join(root,'history.json')],
    ['request','story',root,join(root,'story.json')]
  ]){
    for(const [file,status] of [['organization',1],['customer',1],['PROJECT',1],['sprint',1],['report',0]]){
      const output=file==='report'?join(area.path,args[0]+(path===dir?'-1':'-2')+'.json'):join(path,file+'.json')
      const p=spawnSync(process.execPath,[join(base,'ai-se.mjs'),...args,output],{encoding:'utf8'})
      assert.equal(p.status,status,p.stderr)
      assert.deepEqual(readdirSync(dir),[])
    }
  }
})
