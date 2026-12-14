// Read-only routing for review drafts. No dispatch, identity proof or approval.
const review = ['requirement','baseline','change','environment','reproduce','observations','risk']
const finding = ['impact','location','condition','evidence','retest','unverified']
const screen = ['change','reproduce','environment','unverified']
const environment = ['environment-diff','prerequisites','result','recovery']
const migration = ['mapping','differences','lock-impact','recovery-conditions']
const criteria = ['requirement','criterion','boundary','agreed','open']
const assignment = ['story','criterion']
const boundary = ['approved-boundary']

export const routes = {
  analyst: {requirements:['glossary','flow','contradictions','questions']},
  api: {'human-integration':['compatibility','questions'],qa:['contract-input','contract-output']},
  architect: {
    'human-design':['decision-draft','alternatives','withdrawal-conditions'],
    database:boundary,api:boundary,infrastructure:boundary
  },
  backend: {qa:['requirement','change','observations','result','risk'],reviewer:review},
  compliance: {'human-policy':['operation','decision','basis','hold-reason','alternative']},
  database: {'human-design':migration,sre:migration},
  'delivery-check': {writer:['location','correction'],'human-check':['unverified','evidence']},
  frontend: {qa:[...screen,'result'],reviewer:[...review,'unverified']},
  'incident-analyst': {'human-operations-lead':['timeline','impact','recovery','stop'],qa:['regression']},
  infrastructure: {sre:environment,'release-manager':environment},
  pm: {'human-project':['options','deadline'],pmo:['agreed','open'],scrum:['agreed','open']},
  pmo: {pm:['differences','evidence','contact','proposed-deadline']},
  qa: {'human-acceptance':['unmet','evidence','risk','retest']},
  'release-manager': {'human-release':['prerequisites','unmet','continue','stop','recovery']},
  requirements: {architect:criteria,'test-designer':criteria},
  reviewer: {backend:finding,frontend:finding,'human-check':finding},
  scrum: {'human-plan':['plan','pending'],backend:assignment,frontend:assignment,qa:assignment},
  security: {'human-admin':['control-scope','gaps','retest']},
  'skill-designer': {'skill-evaluator':['candidate','change','permissions','regression']},
  'skill-evaluator': {
    'human-adoption':['measurements','unverified','conditions'],
    'skill-maintainer':['training-case','reproduce']
  },
  'skill-maintainer': {
    'skill-evaluator':['candidate','retest'],
    'human-skill-admin':['basis','compatibility','unmet','recovery']
  },
  sre: {'human-operations':['environment','distribution','threshold-basis','reproduce','limits']},
  'test-designer': {qa:['criterion','tests','expected-basis','uncovered']},
  writer: {'delivery-check':['versions','change','unverified','source']}
}
for(const receivers of Object.values(routes)){
  for(const fields of Object.values(receivers))Object.freeze(fields)
  Object.freeze(receivers)
}
Object.freeze(routes)

// Keep the ten earlier separations and include backend implementation in
// independent security review, just like frontend implementation (R08).
const separate = {
  reviewer:['backend','frontend','api'],
  'test-designer':['backend','frontend'],
  security:['frontend','backend'],qa:['reviewer'],
  'delivery-check':['writer'],'skill-evaluator':['skill-designer','skill-maintainer']
}

export function deferred(from,to){
  return from==='architect'&&['database','api','infrastructure'].includes(to)
}

export function checkActors(actors,senders=Object.keys(routes)){
  if(!Array.isArray(senders)||!senders.length||new Set(senders).size!==senders.length||
    [...senders].some(role=>typeof role!=='string'||!Object.hasOwn(routes,role)))
    throw Error('引き継ぎ元が不正です')

  const required=new Set(senders),roster=new Set(senders)
  for(const from of senders){
    for(const to of Object.keys(routes[from])){
      roster.add(to)
      if(!deferred(from,to))required.add(to)
    }
  }
  if(!actors||typeof actors!=='object'||Array.isArray(actors)||
     ![Object.prototype,null].includes(Object.getPrototypeOf(actors))||
     Reflect.ownKeys(actors).length!==roster.size)throw Error('担当者一覧が不正です')

  const ids=new Map()
  for(const role of roster){
    const field=Object.getOwnPropertyDescriptor(actors,role)
    if(!field?.enumerable||!Object.hasOwn(field,'value'))throw Error('担当者欄の不足 '+role)
    const id=field.value
    // Null explicitly denotes an unassigned recipient of an approval-gated boundary.
    if(id===null&&!required.has(role))continue
    if(typeof id!=='string'||!/^[a-z][a-z0-9-]{0,39}$/.test(id))throw Error('担当者IDが不正です '+role)
    ids.set(role,id)
  }
  const humans=new Set([...ids].filter(([role])=>role.startsWith('human-')).map(([,id])=>id))
  for(const [role,id] of ids){
    if(!role.startsWith('human-')&&humans.has(id))throw Error('人間の確認先と専門役割の兼任 '+role)
    for(const other of separate[role]??[]){
      if(ids.get(other)===id)throw Error('独立担当者の重複 '+role+' '+other)
    }
  }
  for(const from of senders){
    for(const to of Object.keys(routes[from])){
      if(ids.get(from)===ids.get(to))throw Error('自己引き継ぎ '+from+' '+to)
    }
  }
  return true
}
