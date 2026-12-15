// Small isolated adapters for behavior not exposed by ridge's synchronous lab model.
import {validateRow,nextId,NumberMap,Renewals,issue} from '../ridge/lab/model.mjs'

export function register(rows,contract,feeYen){
  const row={tenant:'A',branch:'01',memberId:nextId('000099999999'),contract,feeYen}
  validateRow(row,12)
  if(rows.some(r=>r.contract===contract)) throw Error('DUPLICATE_CONTRACT')
  rows.push(row)
}

export function migrateLinks(target,links){
  const staged=[...target,...links]
  new NumberMap(staged)
  target.push(...links)
}

export function submitAt(ledger,row,period,instant,role='clerk'){
  const local=new Date(Date.parse(instant)+9*3600000)
  const following=new Date(Date.UTC(local.getUTCFullYear(),local.getUTCMonth()+1,1))
  if(period!==following.toISOString().slice(0,7)) return 409
  try {
    ledger.request({tenant:row.tenant,branch:row.branch,id:'C',role},row,period)
    return 201
  } catch(e) {
    if(e.message==='FORBIDDEN') return 403
    throw e
  }
}

const actor={tenant:'A',branch:'01',role:'clerk',id:'C'}
export function approval(row,correlationId,save){
  const ledger=new Renewals()
  const ref=ledger.request(actor,row,'2027-02')
  const audit=[]
  let current={ref,state:'PENDING',version:1}
  function record(next,by) {
    const entry={...next,correlationId,by}
    save(entry)
    audit.push(entry)
  }
  record(current,actor.id)
  return {
    snapshot:()=>structuredClone({current,audit}),
    decide(by,state,version){
      if(version!==current.version || current.state!=='PENDING') return 409
      // Rebuild a disposable transaction, publish only after audit persistence.
      const draft=new Renewals()
      const id=draft.request(actor,row,'2027-02')
      draft.decide({...actor,id:by,role:'approver'},id,state)
      const next={ref,state:draft.history.at(-1).state,version:version+1}
      record(next,by)
      current=next
      return 200
    }
  }
}

export function bill(invoices,row,approval){
  const {current}=approval.snapshot()
  if(current.state!=='ACCEPTED') return 409
  const invoice=issue(row,'2027-02',1)
  if(invoices.has(invoice.id)) return 409
  invoices.set(invoice.id,invoice)
  return 201
}

export function availability(days){
  const window=days.length*16*60
  const stopped=days.reduce((sum,d)=>sum+d.planned+d.unplanned,0)
  return {stopped,met:(window-stopped)*1000>=window*999}
}
