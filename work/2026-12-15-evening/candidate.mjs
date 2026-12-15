import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
export const files=['contracts','g4-integration','pairs','policy-continuity'].map(n=>'test/'+n+'.test.mjs')
export const digest='b8cc49ea05d22d0d56f158fd83125ab122281cf7a5484474a08d8070b11a0e85'
const sum=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
export function candidate(cwd){
  const old=join(import.meta.dirname,'../../g4/AI-SE-0.16.41-preview.zip')
  const zip=join(import.meta.dirname,'AI-SE-0.16.42-preview.zip')
  assert.equal(sum(old),'170edf921d0a9cbfcc46be675b89eae433494619241d0744177940d4fd19807f')
  assert.equal(sum(zip),digest)
  execFileSync('unzip',['-q',zip,'-d',cwd])
  // Only the four individual baseline tests are swapped for the old/new contrast.
  const before=Object.fromEntries(files.map(f=>[f,execFileSync('unzip',['-p',old,f],{encoding:'utf8'})]))
  return {before,meta:{zip:digest}}
}
