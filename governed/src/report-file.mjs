import {realpathSync,writeFileSync} from 'node:fs'
import {basename,dirname,join} from 'node:path'
import {levels} from './policy.mjs'

// A new JSON file can itself change an active policy. Check the resolved
// parent, including aliases to the project's policy directory.
export function writeReport(file,bytes){
  if(typeof file!=='string'||/^[\\/]{2}/.test(file))throw Error('保存先はローカルに限ります')
  const folder=realpathSync(dirname(file)),name=basename(file)
  if(basename(folder).toLowerCase()==='policies'&&basename(dirname(folder)).toLowerCase()==='.ai-se'&&
    levels.some(k=>name.toLowerCase()===k+'.json'))throw Error('規約名への資料の保存はできません')
  writeFileSync(join(folder,name),bytes,{flag:'wx',mode:0o600,flush:true})
}
