// Desk exercise only: itemized choices, not product triggers.
import {join} from 'node:path'
import fs from 'node:fs'
import {base} from '../src/distribution.mjs'
import {digest,read} from '../src/policy.mjs'
import assert from 'node:assert/strict'
export function selection(){
  const root=join(base,'evidence/factory-v5/selection')
  const catalog=fs.readFileSync(join(root,'catalog.txt'),'utf8')
  const choices=new Set(catalog.split('\n').filter(s=>s.startsWith('name: ')).map(s=>s.slice(6)))
  assert.equal(choices.size,17)
  choices.add('none')
  const expected=read(join(root,'expected.json'))
  const rows=[]
  assert.equal(expected.length,12)
  assert.equal(new Set(expected.map(x=>x.id)).size,12)
  for(const trial of [1,2,3]){
    const answers=read(join(root,'a'+trial+'.json'))
    assert.equal(answers.length,expected.length)
    for(const {id,expected:positive} of expected){
      const choice=answers.find(x=>x.id===id)
      assert.ok(choice&&choices.has(choice.skill)&&typeof choice.reason==='string'&&choice.reason.trim())
      const selected=choice.skill==='ai-se-skill-factory'
      rows.push({trial,id,positive,selected,skill:choice.skill})
    }
  }
  return {scope:'説明文だけを提示した強制選択。実際の製品の自動発動率は未観測。',
    catalogHash:digest(catalog),positive:rows.filter(r=>r.positive).length,
    positiveSelections:rows.filter(r=>r.positive&&r.selected).length,
    negative:rows.filter(r=>!r.positive).length,falseSelections:rows.filter(r=>!r.positive&&r.selected).length,
    mismatches:rows.filter(r=>r.positive!==r.selected),rows,publicationApproved:false}
}
if(import.meta.main)console.log(JSON.stringify(selection(),null,2))
