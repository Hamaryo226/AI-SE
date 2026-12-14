// Product-neutral output review. No model calls, no execution of submitted work.
import fs from 'node:fs'
import {join,resolve} from 'node:path'
import {isUtf8} from 'node:buffer'
import {randomInt} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {digest,parseJson} from './policy.mjs'
import {validVersion,distinctVersions} from './factory.mjs'

function ensure(ok,why){if(!ok)throw Error(why)}
const limit=1024*1024
export const hasBasis=s=>typeof s==='string'&&s.isWellFormed()&&
  !/[\p{Cf}\p{Cc}]/u.test(s.replace(/[\r\n\t]/g,''))&&/[\p{L}\p{N}]/u.test(s.replace(/\p{Default_Ignorable_Code_Point}/gu,''))
function file(dir,name){
  ensure(typeof name==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,90}\.(md|json)$/.test(name),'資料の名前不正')
  return document(join(dir,name))
}
function document(f){
  const st=fs.lstatSync(f)
  ensure(st.isFile()&&st.nlink===1&&st.size>0&&st.size<=limit,'資料の種類・サイズ不正')
  const data=fs.readFileSync(f)
  ensure(isUtf8(data)&&!data.includes(0)&&data.toString().trim(),'資料は空でないUTF-8に限る')
  return data
}
function put(dir,key,data){
  fs.writeFileSync(join(dir,key),data,{flag:'wx',mode:0o600})
}
const json=value=>JSON.stringify(value,null,2)+'\n'
const id=s=>typeof s==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,47}$/.test(s)
const unique=arr=>new Set(arr).size===arr.length
const variants=['none','reference','previous','candidate']
function load(dir){
  ensure(fs.lstatSync(dir).isDirectory(),'入力先不正')
  const bytes=file(dir,'plan.json')
  const {criteria,versions,conditions,rows}=parseJson(bytes)
  ensure(Array.isArray(criteria)&&criteria.length&&criteria.length<=40&&criteria.every(id)&&unique(criteria),'採点軸不正')
  ensure(versions&&Object.hasOwn(versions,'none')&&Object.hasOwn(versions,'candidate')&&
    Object.keys(versions).every(k=>variants.includes(k)&&validVersion(versions[k]))&&distinctVersions(Object.values(versions)),'比較版不正')
  ensure(validVersion(conditions)&&hasBasis(conditions),'条件不足')
  ensure(Array.isArray(rows)&&rows.length===Object.keys(versions).length*3,'試行数不正')
  const sourceHash=digest(bytes),promptHash=digest(file(dir,'problem.md')),rubricHash=digest(file(dir,'rubric.md'))
  const seen=new Set(),names=new Set(['problem.md','rubric.md'])
  const entries=rows.map(({variant,trial,answer})=>{
    const key=variant+'-'+trial
    ensure(typeof variant==='string'&&Object.hasOwn(versions,variant)&&[1,2,3].includes(trial)&&!seen.has(key),'試行重複または不正')
    seen.add(key)
    ensure(typeof answer==='string'&&answer.endsWith('.md')&&!names.has(answer.toLowerCase()),'試行ファイルの流用')
    names.add(answer.toLowerCase())
    return {variant,trial,answer,sha256:digest(file(dir,answer))}
  })
  return {criteria,versions,conditions,sourceHash,promptHash,rubricHash,entries}
}

// The reviewer can check the copies without access to the assignment key.
function receipt(dir){
  ensure(fs.lstatSync(dir).isDirectory(),'受領先不正')
  const letters=fs.readdirSync(dir).filter(f=>f.endsWith('.md')&&!['problem.md','rubric.md'].includes(f)).sort()
  ensure([6,9,12].includes(letters.length)&&letters.every((f,i)=>f===String.fromCharCode(65+i)+'.md'),'受領した回答の構成不正')
  const files=['problem.md','rubric.md',...letters]
  return digest(json(files.map(f=>[f,digest(file(dir,f))])))
}
export function checkCopies(dir,expected){
  ensure(receipt(dir)===expected,'受領資料と事前記録の不一致')
  return {copiesMatch:true,publicationApproved:false}
}
export function blind(dir,output){
  const data=load(dir)
  const order=data.entries.slice()
  for(let i=order.length-1;i>0;i--){
    const j=randomInt(i+1)
    ;[order[i],order[j]]=[order[j],order[i]]
  }
  const sealed={...data,entries:order.map((entry,i)=>({...entry,code:String.fromCharCode(65+i)}))}
  const keyBytes=json(sealed)
  ensure(Buffer.byteLength(keyBytes)<=limit,'対応表のサイズ超過')
  const dest=resolve(output),publicDir=join(dest,'review')
  fs.mkdirSync(dest,{mode:0o700})
  try{
    fs.mkdirSync(publicDir,{mode:0o700})
    for(const name of ['problem.md','rubric.md']){
      const bytes=file(dir,name)
      ensure(digest(bytes)===(name==='problem.md'?data.promptHash:data.rubricHash),'匿名化中の資料変更')
      put(publicDir,name,bytes)
    }
    for(const row of sealed.entries){
      const bytes=file(dir,row.answer)
      ensure(digest(bytes)===row.sha256,'匿名化中の回答差替')
      put(publicDir,row.code+'.md',bytes)
    }
    const blank=sealed.entries.map(({code,sha256})=>({code,sha256,points:data.criteria.map(()=>null),critical:null,basis:null}))
    put(publicDir,'marks.json',json(blank))
    put(dest,'key.json',keyBytes)
    ensure(isDeepStrictEqual(load(dir),data),'匿名化中の入力変更')
    const reviewHash=digest(json([['problem.md',data.promptHash],['rubric.md',data.rubricHash],...sealed.entries.map(e=>[e.code+'.md',e.sha256])]))
    checkCopies(publicDir,reviewHash)
    return {count:blank.length,keyHash:digest(keyBytes),reviewHash,status:'未採点・未承認'}
  }catch(e){fs.rmSync(dest,{recursive:true,force:true});throw e}
}

// The caller retains the key hash independently before handing out review/.
// Require the original plan, original answers and key. Names alone are not proof of authorship.
export function assessWork(dir,keyPath,marksPath,keyHash){
  const data=load(dir)
  const keyBytes=document(keyPath)
  ensure(digest(keyBytes)===keyHash,'対応表のハッシュ不一致')
  const key=parseJson(keyBytes)
  const {entries,...meta}=key
  const {entries:actual,...expected}=data
  ensure(isDeepStrictEqual(meta,expected)&&Array.isArray(entries)&&entries.length===actual.length,'試験条件の差替')
  const marksBytes=document(marksPath)
  const marks=parseJson(marksBytes)
  ensure(Array.isArray(marks)&&marks.length===actual.length&&unique(marks.map(m=>m.code)),'採点の漏れ・重複')
  const codes=new Set()
  const rows=actual.map(row=>{
    const match=entries.find(e=>e.answer===row.answer)
    ensure(match&&typeof match.code==='string'&&/^[A-L]$/.test(match.code)&&match.code.charCodeAt(0)<65+actual.length&&!codes.has(match.code)&&isDeepStrictEqual(match,{...row,code:match.code}),'回答と対応表の不一致')
    codes.add(match.code)
    const mark=marks.find(m=>m.code===match.code)
    ensure(mark&&mark.sha256===row.sha256&&Array.isArray(mark.points)&&mark.points.length===data.criteria.length&&
      mark.points.every(n=>[0,0.5,1].includes(n))&&typeof mark.critical==='boolean'&&
      hasBasis(mark.basis),'未採点または根拠不足')
    return {...row,code:mark.code,points:mark.points,critical:mark.critical}
  })
  const groups=variants.filter(v=>Object.hasOwn(data.versions,v)).map(variant=>{
    const subset=rows.filter(r=>r.variant===variant)
    const totals=data.criteria.map((_,i)=>subset.reduce((n,r)=>n+r.points[i],0))
    return {variant,totals,points:totals.reduce((a,b)=>a+b),max:3*totals.length,critical:subset.filter(r=>r.critical).length}
  })
  const losses=[]
  for(const row of rows.filter(r=>r.variant==='candidate')){
    for(const baseline of rows.filter(r=>r.variant!=='candidate'&&r.trial===row.trial)){
      data.criteria.forEach((criterion,i)=>{
        if(row.points[i]<baseline.points[i])losses.push({criterion,baseline:baseline.code,candidate:row.code})
      })
    }
  }
  return {scope:'提出回答の採点のみ。自然発動・本人性・製品の受入は対象外。',keyHash,marksHash:digest(marksBytes),
    criteria:data.criteria,groups,rows,losses,duplicateContent:!unique(actual.map(x=>x.sha256)),
    candidateCritical:groups.at(-1).critical>0,publicationApproved:false}
}
