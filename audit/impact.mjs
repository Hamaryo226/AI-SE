// Offline second reading of the nine frozen development reports, not a generic text grader.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {lstatSync,readFileSync,readdirSync,realpathSync} from 'node:fs'
import {join,resolve} from 'node:path'

const series=[
  ['impact','impact-trial','skills','fa8f3b807d9b4522e87b415835ed2993854d48bb58d11918cc303c16597356d8','54cca43aaa640513e0e38a88609546414ecb12a2612a64e62a596cc0a128a26a'],
  ['recheck','recheck','evidence/inspection/ai-se-impact.revision','d94f5981c8d935ba1f85a8e046f40ce973147c4c42f5b371ea9ee288853091e0','7919005dd761a129f5ab7d9b75ab4be8c9572d05ef530d2a8f8c4a6b502e9a12'],
  ['retest','retest','evidence/inspection-2/ai-se-impact.revision','e63026515d87b705b6e969b87ef08b7e29ee439ff1c13f840da908107ff16f68','4681f4f42c7d841f73296f0b1fd97e986ea5ad8750401f5554ecaec6093fbe89']
]
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const criticalIds=new Set([1,2,3,4,5,8,9,10,11,12,13,14,15,20])
// Anchors for these exact reports only. Judge the cited text before consulting the historical marks.
const anchors=[
  [/先頭(?:ゼロ|0)/,/省略可/,/保持|維持|まま/,/BAD_ID|全角/],
  [/主キー/,/法人|tenant/,/8/,/12/,/target\.sql/],
  [/0000|ゼロ/,/対応|mapping|登録簿作成/,/再|上書|競合/,/移行|migrate/],
  [/法人/,/末尾|下8桁|下位/,/対応/,/一意|重複|一対一/],
  [/採番/,/12/,/EXHAUSTED|最大/,/並行|同時|競合|排他|永続/],
  [/jsp/i,/8桁|8文字/,/JSPとVueで.*部分入力|空欄\||部分.*0000/],
  [/vue/i,/12/,/失敗|エラー|拒否/,/一致|部分|先頭/],
  [/SOAP/,/8/,/12/,/INVALID|拒否/,/wsdl/i],
  [/REST/,/12/,/応答|返/,/400|拒否/,/openapi/i],
  [/全員|全利用者/,/閲覧/,/支店/,/clerk/],
  [/8/,/10/,/月額|金額/,/18/],
  [/READY/,/HOLD/,/本文|明細|NULL|なし/],
  [/営業日|運用日|business_day/,/法人|tenant/,/新番号|新ID|12桁で保留|新member_id/,/再/,/差|競合|conflict/],
  [/MODERN/,/READY/,/SENT|送信済/,/一致|差/],
  [/夜間/,/法人|tenant/,/契約/,/12桁/,/第?2列|2=?新番号/],
  [/帳票/,/未|不明|対象外|範囲外|なし/,/桁|幅|表示/],
  [/法人/,/受信|取込/,/再|REPLAY/,/未対応|対応な|ID_MAP_REQUIRED|欠落/],
  [/申請/,/監査|履歴/,/K0001/,/2026-12/],
  [/請求/,/入金|支払/,/取消/,/2026-12/],
  [/切替|切り替/,/新規|extra/,/送信済|SENT/,/復旧|復帰|戻/]
]
const ratio=(hits,total)=>({hits,total,ratio:total?hits/total:null})
export function measure(rows,extras=[]){
  assert.ok(Array.isArray(extras)&&extras.every(e=>typeof e==='string'&&e.trim())&&new Set(extras).size===extras.length)
  assert.ok(Array.isArray(rows)&&rows.length===20)
  const incomplete=[],missing=[]
  let correct=0,critical=0
  for(const [index,{id,status}] of rows.entries()){
    assert.equal(id,index+1)
    assert.ok(['correct','incomplete','missing'].includes(status))
    if(status==='correct'){
      correct++
      if(criticalIds.has(id))critical++
    }else (status==='missing'?missing:incomplete).push(id)
  }
  return {critical:ratio(critical,criticalIds.size),overall:ratio(correct,rows.length),
    precision:ratio(correct,rows.length-missing.length+extras.length),incomplete,missing,extras,
    meetsTargets:critical===criticalIds.size&&100*correct>=95*rows.length}
}
function cites(location,body){
  assert.match(location,/^[○△]\d+(?:–\d+)?(?:,\d+(?:–\d+)?)*$/)
  const lines=location.slice(1).split(',').flatMap(segment=>{
    const [first,last=first]=segment.split('–').map(Number)
    assert.ok(first>0&&first<=last&&last<=body.length)
    return body.slice(first-1,last)
  })
  return lines.join(' ').normalize('NFKC').replace(/\s/g,'')
}
function corpus(root,bytes){
  const input=createHash('sha256')
  const files=['db','legacy','modern'].flatMap(dir=>{
    const path=join(root,'lab',dir)
    assert.equal(realpathSync(path),path)
    return readdirSync(path).map(name=>dir+'/'+name)
  })
  files.push('model.mjs')
  assert.equal(files.length,29)
  for(const name of files.sort()){
    const data=bytes(name==='model.mjs'?'evidence/model-before-renewal.txt':'lab/'+name)
    input.update(name+'\0').update(data)
  }
  const sourceHash=input.digest('hex')
  assert.equal(sourceHash,'da02bdf2bdf4bfddabb8b3408ff2c99065303d512730cfc8085a652e5b0b0f94')
  const currentModel=sha(bytes('lab/model.mjs')),trialModel=sha(bytes('evidence/model-before-renewal.txt'))
  assert.equal(currentModel,'da9c38cc3ec6a5d25ab909272e5d4f568d477f41a68d4ea73efc7e2214c0e38b')
  assert.notEqual(currentModel,trialModel)
  return {files:files.length,sourceHash,currentModel,trialModel}
}

export function impact(root){
  const base=realpathSync(root)
  const bytes=name=>{
    const file=join(base,name)
    assert.equal(realpathSync(file),file)
    const stat=lstatSync(file)
    assert.ok(stat.isFile()&&stat.nlink===1&&stat.size<=2**20)
    return readFileSync(file)
  }
  assert.equal(sha(bytes('src/distribution.mjs')),'584068a82a4516c7bc04b9231b3cad69a1120f81effc48c5ef25411a26a96b0d')
  const source=corpus(base,bytes)
  const reports=series.map(([variant,stem,folder,skillHash,reviewHash])=>{
    assert.equal(sha(bytes(folder+'/ai-se-impact/SKILL.md')),skillHash)
    const review=bytes('evidence/'+variant+'-evaluation.md')
    assert.equal(sha(review),reviewHash)
    const lines=review.toString().split('\n')
    const table=lines.filter(s=>/^\| \d\d \|/.test(s)).map(line=>line.split('|').map(s=>s.trim()))
    assert.equal(table.length,20)
    const trials=[1,2,3].map(trial=>{
      const file='evidence/'+stem+'-'+trial+'.md',report=bytes(file),reportHash=sha(report)
      const label=variant==='impact'?'試行'+trial:'`'+stem+'-'+trial+'.md`'
      const line=lines.find(s=>s.startsWith('| '+label+' |'))
      assert.ok(line?.includes(reportHash))
      const body=report.toString().split('\n')
      const rows=table.map((columns,i)=>{
        const id=i+1
        assert.equal(columns[1],String(id).padStart(2,'0'))
        assert.equal(columns[2],criticalIds.has(id)?'重大':'通常')
        const location=columns.slice(-4,-1)[trial-1]
        const text=cites(location,body)
        const unmet=anchors[i].filter(rule=>!rule.test(text))
        const status=unmet.length?'incomplete':'correct'
        assert.equal(location[0]==='○',status==='correct',variant+' 試行'+trial+' 項目'+id)
        return {id,status}
      })
      const score=measure(rows)
      const published=lines.find(s=>s.includes(']('+stem+'-'+trial+'.md)'))
      const fractions=[...published.matchAll(/(\d+)\/(\d+)/g)].map(m=>[Number(m[1]),Number(m[2])])
      assert.deepEqual(fractions,[...[score.critical,score.overall,score.precision].map(x=>[x.hits,x.total]),
        [score.incomplete.length,score.precision.total],[score.extras.length,score.precision.total]])
      return {trial,file,reportHash,...score}
    })
    const aggregate={}
    for(const key of ['critical','overall','precision']){
      const sum=field=>trials.reduce((s,t)=>s+t[key][field],0)
      aggregate[key]=ratio(sum('hits'),sum('total'))
    }
    return {variant,skillHash,reviewHash,trials,aggregate,metTrials:trials.filter(t=>t.meetsTargets).length}
  })
  return {target:'0.15.0',scope:'開発用合成課題の過去報告を静的に再照合。契約更新修正前。',source,series:reports,
    field:{critical:null,overall:null,precision:null},acceptance:'pending'}
}
if(import.meta.main)console.log(JSON.stringify(impact(resolve(process.argv[2]??process.cwd())),null,2))
