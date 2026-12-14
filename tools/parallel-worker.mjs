import {writeFileSync} from 'node:fs'
import {once} from 'node:events'
import {prepare,slots} from '../src/parallel-work.mjs'
import {digest} from '../src/policy.mjs'

const [worker,fault]=process.argv.slice(2)
if(!process.send||!['frontend','backend'].includes(worker))throw Error('IPC_REQUIRED')
const slot=worker==='frontend'?slots[0]:slots[fault==='retry'?2:1]
const offer=prepare('.',worker,fault)
const release=once(process,'message')
process.send({pid:process.pid,sha256:digest(offer)})
if((await release)[0]!=='save')throw Error('BARRIER')
const interrupted=fault==='interrupt'
writeFileSync(slot,interrupted?offer.slice(0,32):offer,{flag:'wx',mode:0o600,flush:true})
process.disconnect()
if(interrupted)process.exitCode=17
