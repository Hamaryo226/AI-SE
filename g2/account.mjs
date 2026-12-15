import {issue,settle,cancel} from '../ridge/lab/model.mjs'

// D03/D04, one local invoice per instance. Request identity is scoped to the actor.
export function account(row) {
  let invoice=issue(row,'2027-02',1)
  const entries=[], results=new Map()
  return {
    pay(actor,requestId,yen) {
      if(actor.tenant!==row.tenant || actor.role!=='finance' || !actor.id || !requestId)
        throw Error('FORBIDDEN')
      const key=JSON.stringify([actor.tenant,actor.id,'payment',requestId])
      const previous=results.get(key)
      if(previous) {
        if(previous.yen!==yen) throw Error('CONFLICT')
        return previous.result
      }
      invoice=settle(invoice,yen)
      entries.push({requestId,yen})
      const result=Object.freeze({due:invoice.due,version:entries.length+1})
      results.set(key,{yen,result})
      return result
    },
    cancel(){invoice=cancel(invoice)},
    snapshot(){return {due:invoice.due,state:invoice.state,entries:structuredClone(entries)}}
  }
}
