// Child process for destructive ONLY to its own process lifetime: abrupt
// termination at a named boundary. No transport, no external database.
import {realpathSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,basename} from 'node:path'
import {live} from './fixture.mjs'
import {claim,start,reconcile,resume,status} from './journal.mjs'

const [step,dir]=process.argv.slice(2)
if(!dir||realpathSync(dir)!==dir||dirname(dir)!==realpathSync(tmpdir())||
   !/^AI-SE-DC18-[A-Za-z0-9]{6}$/.test(basename(dir)))throw Error('TEMP_ONLY')
function crash(where){
  if(where===step)process.exit(73)
}
if(step==='race'){
  try{
    const claimA=claim(dir,'A',live)
    console.log(claimA.receive().phase)
  }catch(error){
    if(!['ALREADY_CLAIMED','NOT_ELIGIBLE','CONCURRENT_CHANGE','DAMAGED_RECORD',
      '検査対象のファイルまたは版を確認してください'].includes(error.message))throw error
    console.log('STOPPED')
  }
}else if(step==='resume'){
  resume(dir,live)
  for(const {tenant,phase,attempt} of status(dir).rows){
    if(phase==='ACCEPTED')reconcile(dir,tenant,attempt)
  }
  console.log(JSON.stringify(status(dir)))
}else if(['freeze','intent','receipt','ack'].includes(step)){
  start(dir,live)
  crash('freeze')
  const attempt=claim(dir,'A',live)
  crash('intent')
  attempt.receive()
  crash('receipt')
  reconcile(dir,'A',1)
  crash('ack')
}else throw Error('INVALID_TEST')
