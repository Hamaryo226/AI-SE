import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
const names=['hook','lookup','payment']
for(const fault of ['',...names,'']){
  const run=spawnSync(process.execPath,['--test','--test-reporter=tap','g2/critical.test.mjs'],
    {env:{...process.env,G2_FAULT:fault},encoding:'utf8'})
  console.log('fault='+(fault||'none'),'exit='+run.status)
  console.log(run.stdout,run.stderr)
  assert.equal(run.status,fault?1:0)
  const results=[...run.stdout.matchAll(/^(not ok|ok) \d+ - (\w+)$/gm)].map(m=>[m[2],m[1]])
  assert.deepEqual(results,names.map(name=>[name,name===fault?'not ok':'ok']))
  if(fault) assert.match(run.stdout,/ERR_ASSERTION/)
}
