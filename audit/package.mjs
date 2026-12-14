// Independent check of this project's deterministic ZIP32 layout. No general ZIP support.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {inflateRawSync,crc32,deflateRawSync} from 'node:zlib'
import {readFileSync,lstatSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs'
import {dirname,join} from 'node:path'

export const candidate='AI-SE-0.15.0-preview.zip'
export const expected='f0ab290cc4755d9d618b3af1ef8033c0650d3285f0f93985f691e418292d18f0'
export const proof='4cbf9f8f2781367b80f67de7c277056b209c18f19ab2a6ceb97fd6aca66558d8'
export const sha=b=>createHash('sha256').update(b).digest('hex')
const bound=64*1024*1024
export function file(path){
  const st=lstatSync(path)
  assert.ok(st.isFile()&&st.size<=bound&&st.nlink===1)
  return readFileSync(path)
}
function safe(name){
  assert.ok(name.split('/').every(part=>/^[A-Za-z0-9._-]+$/.test(part)&&!part.endsWith('.')&&
    !/^(con|nul|prn|aux|com[1-9]|lpt[1-9])(\.|$)/i.test(part)),'アーカイブ名不正')
}
function fields(data){
  const parts=data.map(([value,width=4])=>{
    const buf=Buffer.alloc(width)
    buf.writeUIntLE(value,0,width)
    return buf
  })
  return Buffer.concat(parts)
}
function headers(key,raw,packed,offset){
  safe(key)
  const name=Buffer.from(key)
  const meta=fields([[20,2],[2048,2],[8,2],[0,2],[33,2],[crc32(raw)],[packed.length],[raw.length],[name.length,2],[0,2]])
  return [Buffer.concat([fields([[0x04034b50]]),meta,name]),
    Buffer.concat([fields([[0x02014b50],[20,2]]),meta,Buffer.alloc(10),fields([[offset]]),name])]
}
function footer(count,size,offset){
  return fields([[0x06054b50],[0],[count,2],[count,2],[size],[offset],[0,2]])
}
export function pack(items){
  const files=[],central=[]
  let offset=0
  for(const [key,raw] of items){
    const packed=deflateRawSync(raw)
    const [header,record]=headers(key,raw,packed,offset)
    files.push(header,packed)
    central.push(record)
    offset+=header.length+packed.length
  }
  const directory=Buffer.concat(central)
  return Buffer.concat([...files,directory,footer(items.size,directory.length,offset)])
}
export function decode(bytes){
  assert.ok(Buffer.isBuffer(bytes)&&bytes.length>=22&&bytes.length<=bound)
  const end=bytes.length-22
  const count=bytes.readUInt16LE(end+10),offset=bytes.readUInt32LE(end+16)
  assert.ok(count>0&&count<=4096&&offset<end)
  assert.ok(bytes.subarray(end).equals(footer(count,end-offset,offset)))
  const entries=new Map(),seen=new Set()
  let local=0,central=offset,total=0
  for(let i=0;i<count;i++){
    const packedSize=bytes.readUInt32LE(central+20),size=bytes.readUInt32LE(central+24)
    const length=bytes.readUInt16LE(central+28)
    const key=bytes.subarray(central+46,central+46+length).toString('utf8')
    safe(key)
    const fold=key.toLowerCase()
    assert.ok(!seen.has(fold),'同名または大小文字違いの重複')
    seen.add(fold)
    total+=size
    const start=local+30+length
    assert.ok(total<=bound&&start+packedSize<=offset)
    const packed=bytes.subarray(start,start+packedSize)
    const {buffer:raw,engine}=inflateRawSync(packed,{maxOutputLength:Math.max(1,size),info:true})
    assert.ok(raw.length===size&&engine.bytesWritten===packedSize)
    const [head,record]=headers(key,raw,packed,local)
    assert.ok(bytes.subarray(local,start).equals(head)&&bytes.subarray(central,central+record.length).equals(record),
      'ファイル名・属性・CRC・位置の不一致')
    entries.set(key,raw)
    local=start+packedSize
    central+=record.length
  }
  assert.ok(local===offset&&central===end)
  for(const name of seen)for(let p=dirname(name);p!=='.';p=dirname(p))assert.ok(!seen.has(p.replaceAll('\\','/')))
  return entries
}
export function verifyIndex(entries){
  const raw=entries.get('evidence/local.json')
  assert.equal(sha(raw),proof)
  const index=JSON.parse(raw)
  const keys=Object.keys(index.sha256).sort()
  assert.equal(index.release,'0.15.0')
  assert.equal(keys.length,1224)
  assert.deepEqual([...entries.keys()],[...keys,'evidence/local.json'].sort())
  assert.deepEqual(JSON.parse(entries.get('tools/sources.json')),keys)
  for(const name of keys)assert.equal(sha(entries.get(name)),index.sha256[name],name)
  return index
}
export function openCandidate(path){
  const bytes=file(path)
  assert.equal(sha(bytes),expected,'監査対象外のZIPです')
  const entries=decode(bytes)
  const index=verifyIndex(entries)
  return {entries,index}
}
export function extract(entries,root){
  verifyIndex(entries)
  mkdirSync(root,{mode:0o700})
  for(const [key,data] of entries){
    const target=join(root,key)
    mkdirSync(dirname(target),{recursive:true,mode:0o700})
    writeFileSync(target,data,{flag:'wx',mode:0o600})
  }
  compareTree(entries,root)
}
export function compareTree(entries,root){
  assert.ok(lstatSync(root).isDirectory())
  const remaining=new Set(entries.keys())
  function walk(prefix){
    for(const key of readdirSync(join(root,prefix))){
      const rel=prefix+key,path=join(root,rel)
      if(lstatSync(path).isDirectory())walk(rel+'/')
      else assert.ok(remaining.delete(rel)&&file(path).equals(entries.get(rel)),rel)
    }
  }
  walk('')
  assert.equal(remaining.size,0)
}
