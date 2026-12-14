// Persist only leaf test identifiers. Diagnostics and environment paths stay local.
import {relative,sep} from 'node:path'
export default async function* report(events){
  for await(const {type,data} of events){
    if(!['test:pass','test:fail'].includes(type))continue
    const file=relative(process.cwd(),data.file).split(sep).join('/')
    yield JSON.stringify({file,line:data.line,name:data.name,passed:type==='test:pass'&&!data.skip&&!data.todo})+'\n'
  }
}
