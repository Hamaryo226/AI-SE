import {join} from 'node:path'
import {unpack} from '../office/package.mjs'
import {controlBytes,digest,parseJson} from './policy.mjs'

// Read data only. The candidate is not unpacked onto the project or executed.
export const archive='work/2026-12-15-evening/AI-SE-0.16.42-preview.zip'
const sha256='b8cc49ea05d22d0d56f158fd83125ab122281cf7a5484474a08d8070b11a0e85'
export function preview(base){
  const bytes=controlBytes(join(base,archive))
  if(!bytes||digest(bytes)!==sha256)throw Error('v0.16.42の配布物が一致しません')
  const data=unpack(bytes)
  const hashes=parseJson(data.get('src/payload.json'))
  const list=parseJson(data.get('tools/sources.json'))
  const keys=[...list.filter(k=>/^(skills|roles)\//.test(k)),'src/hook.mjs','src/policy.mjs']
  if(Object.keys(hashes).length!==keys.length)throw Error('配布一覧が一致しません')
  const files=new Map()
  for(const k of keys){
    const file=data.get(k)
    if(!file||hashes[k]!==digest(file))throw Error('配布対象の照合に失敗しました')
    files.set(k,new TextDecoder('utf-8',{fatal:true}).decode(file))
  }
  return {version:'0.16.42',files}
}
