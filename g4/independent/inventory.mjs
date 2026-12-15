import {readFileSync,readdirSync,statSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const hash=data=>createHash('sha256').update(data).digest('hex')
const read=path=>readFileSync(path,'utf8')
const labels=JSON.parse(read('src/reviewed-labels.json'))
const bundles=JSON.parse(read('test/bundles.json'))
const names=readdirSync('skills').sort()
assert.equal(names.length,15)
assert.deepEqual(names,Object.keys(labels).sort())
assert.deepEqual(names,Object.keys(bundles).sort())
const skills=names.map(name=>{
  const dir='skills/'+name+'/'
  const body=read(dir+'SKILL.md')
  assert.equal(body.match(/^name: (.*)$/m)?.[1],name)
  const version=body.split(/\r?\n/)[7].match(/^(\d+\.\d+\.\d+(?: 第\d+稿)?) 審査候補/)?.[1]
  assert.ok(version,name)
  const files=readdirSync(dir,{recursive:true}).filter(f=>statSync(dir+f).isFile()).sort()
  const bundle=hash(JSON.stringify(files.map(f=>[f,hash(readFileSync(dir+f))])))
  assert.equal(bundle,bundles[name])
  const previous=labels[name][version]
  if(previous!==undefined)assert.equal(previous,bundle,name+' '+version)
  return {name,version,bundle,previous:previous??null}
})
const roles=readdirSync('roles').sort().map(file=>{
  assert.match(file,/^ai-se-[a-z-]+\.md$/)
  const body=read('roles/'+file)
  const title=body.match(/^# (.+)$/m)?.[1]
  assert.ok(title,file)
  return {file,title,sha256:hash(body)}
})
assert.equal(roles.length,24)
assert.equal(new Set(roles.map(x=>x.title)).size,24)
console.log(JSON.stringify({skills,roles},null,2))
