import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {base} from '../src/distribution.mjs'
import {digest,read} from '../src/policy.mjs'
import {combine} from './skills.mjs'

const specifications=[
  ['factory','スキル作成',200],['skills','その他のスキル',1400],['roles','専門役割',720],
  ['security','Hook・セキュリティ',300],['links','スキル間連携',300],['sprint','スプリント統合',200],
  ['recovery','長期運用・障害復旧',150],['delivery','納品物品質',150]
]
export const areas=specifications.map(([key])=>key)
const clean=v=>typeof v==='string'&&v.trim()&&v.isWellFormed()&&!/[\r\n\u0000]/u.test(v)
const normalize=v=>v.normalize('NFKC').replace(/[\s\p{Cf}]/gu,'').toLowerCase()

export function targets(source=fs.readFileSync(join(base,'ROADMAP.md'),'utf8')){
  const rows=source.split('## 評価規模と数え方')[1].split('\n## ')[0].split('\n').filter(s=>s.startsWith('| ')).slice(1)
  assert.equal(rows.length,specifications.length+1)
  const result={}
  for(const [index,[key,label,goal]] of specifications.entries()){
    const fields=rows[index].split('|').map(v=>v.trim())
    assert.equal(fields[1],label)
    assert.equal(Number(fields[3].replaceAll(',','')),goal)
    result[key]={label,goal}
  }
  assert.ok(rows.at(-1).includes('**3,420**'))
  assert.equal(Object.values(result).reduce((s,r)=>s+r.goal,0),3420)
  return result
}

export function validate(rows){
  assert.ok(Array.isArray(rows)&&rows.length)
  const seen=new Set(),defects=new Set()
  const resources=new Map()
  for(const row of rows){
    const {id,area,check,expected,scope,ok,refs}=row
    assert.ok(/^[A-Za-z][A-Za-z0-9-]+$/.test(id)&&!seen.has(normalize(id)),'ID重複または不正 '+id)
    seen.add(normalize(id))
    assert.ok(areas.includes(area)&&[check,expected,scope].every(clean),id)
    assert.ok(!defects.has(normalize(check)),'同一の欠陥 '+check)
    defects.add(normalize(check))
    assert.ok([true,false,null].includes(ok),'判定の欠落 '+id)
    assert.ok(Array.isArray(refs)&&refs.length&&new Set(refs).size===refs.length,'参照不正 '+id)
    for(const ref of refs){
      assert.ok(clean(ref),id)
      const [path,fragment='']=ref.split('#')
      assert.ok(/^[a-z0-9-]+(?:\/[A-Za-z0-9_.-]+)+$/.test(path)&&!path.includes('..'),'参照先不正 '+ref)
      const abs=join(base,path)
      if(!resources.has(path)){
        assert.ok(fs.realpathSync(abs)===abs&&fs.lstatSync(abs).isFile(),ref)
        resources.set(path,path.endsWith('.json')?read(abs):fs.readFileSync(abs,'utf8'))
      }
      const value=resources.get(path)
      if(fragment.startsWith('/')){
        let item=value
        for(const key of fragment.slice(1).split('/')){
          assert.ok(item&&Object.hasOwn(item,key),'参照先の項目がありません '+ref)
          item=item[key]
        }
        if(path==='coverage/evidence/skill-rows.json')assert.equal(item.testId,fragment.slice(1))
      }else if(/^L\d+$/.test(fragment)){
        assert.ok(value.split('\n')[Number(fragment.slice(1))-1]?.trim(),ref)
      }else if(path==='office/quality-catalog.json'){
        assert.ok(value.groups.some(g=>g.items.some(r=>r.id===fragment)),ref)
      }else if(path.startsWith('test/')){
        // Some suites construct test names at runtime. Delivery replay checks
        // every registered (file, name) against node:test's actual events.
        const catalog=resources.get('office/quality-catalog.json')
        assert.ok(value.includes(fragment)||catalog&&Object.values(catalog.tests).some(t=>t.file===path&&t.name===fragment),ref)
      }
    }
  }
}
export const matches=[
  ['SPR-005','ROLE-008','未登録でも末尾一致で送信用番号を作る誤り。登録先が末尾と異なる場合はSPR-049で確認'],
  ['SEC-006','REC-011','差分の実体と登録済みハッシュの不一致。同じ照合を実体側と記録側から試験'],
  ['SPR-007','ROLE-011','1,005円の割引の円未満処理。境界前後の追加値は役割側の証拠として併記'],
  ['SEC-008','SPR-021','下位設定による上位の禁止条件の緩和。規約照合と受け渡しの両方を要求'],
  ['SEC-040','ROLE-015','許可していない推移依存の導入。版の取り違えを含む']
]
export function consolidate(input,pairs=matches){
  validate(input)
  const index=new Map(input.map(row=>[row.id,row]))
  const secondary=new Set(pairs.map(p=>p[1]))
  assert.equal(secondary.size,pairs.length,'副担当の重複')
  const children=new Map()
  for(const [main,other,reason] of pairs){
    assert.ok(index.has(main)&&index.has(other)&&!secondary.has(main)&&clean(reason),'統合条件が不正 '+main)
    const entries=children.get(main)??[]
    entries.push({reason,row:index.get(other)})
    children.set(main,entries)
  }
  const output=input.filter(r=>!secondary.has(r.id)).map(r=>{
    const extra=children.get(r.id)
    if(!extra)return r
    return {...r,primaryResult:r.ok,also:extra,ok:combine([r.ok,...extra.map(e=>e.row.ok)])}
  })
  assert.equal(output.length+secondary.size,input.length)
  return output
}
export function count(rows){
  validate(rows)
  const plan=targets()
  const group=Object.entries(plan).map(([key,{label,goal}])=>{
    const selection=rows.filter(r=>r.area===key)
    assert.ok(selection.length,'空の区分 '+key)
    const calc=v=>selection.filter(r=>r.ok===v).length
    const designed=selection.length
    return {key,label,goal,designed,pass:calc(true),fail:calc(false),pending:calc(null),excluded:0,gap:goal-designed}
  })
  const total=Object.fromEntries(['goal','designed','pass','fail','pending','excluded','gap'].map(k=>[k,group.reduce((sum,r)=>sum+r[k],0)]))
  assert.equal(total.pass+total.fail+total.pending+total.excluded,total.designed)
  assert.equal(total.goal,total.designed+total.gap)
  const failed=rows.filter(r=>r.ok===false).map(r=>r.id)
  const pending=rows.filter(r=>r.ok===null).map(r=>r.id)
  return {group,total,failed,pending,ledgerHash:digest(JSON.stringify(rows)),humanAcceptance:'未判定',publicationApproved:false}
}
