import {relative} from 'node:path'
export default async function* report(stream) {
  for await (const {type,data} of stream) {
    if (type === 'test:fail') console.error(data)
    if (type === 'test:pass') {
      const {file,line,column,name,skip,todo,nesting} = data
      yield JSON.stringify({file:relative(process.cwd(),data.entryFile ?? file),line,column,name,skip,todo,nesting})+'\n'
    }
  }
}
