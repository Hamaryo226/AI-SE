// Layout checks for the supplied synthetic templates only. Units are PDF points.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {base} from '../src/distribution.mjs'
import {digest,unpack,xml,unescape} from './package.mjs'
import {extract,update} from './documents.mjs'
import {preservationBooks} from './preservation.mjs'
import {decodePng} from './png.mjs'

const file=name=>readFileSync(join(base,'office',name))
const sources={
  impact:'066f917ddd0c83415d8ec1f8430a9ed7f1f69c231cbda3d97bcad025d60f8d76',
  results:'6661ee7ed2cca50f226360ca3bbbc271a9425cc7f1205315d783a53732e2421b',
  briefing:'6c8499ef8eac855c090106105c2211fc7ef46b2acfae3e4011f2f30a3d4c8e20',
  before:'09abf0752c47036fbe04af3cb1b71d2f06073c777d5aa58346ec31f880461fec',
  cells:'a942f5ffce266e6b15311ba1c60082e4683279395e76d96689de996ebc10da43',
  drawings:'139c71434cb692996caf81fc73d85cd3dc10a44609a8bddd2a1e0de89858d3e0'
}
export function documents(){
  const files={impact:file('examples/membership/impact.xlsx'),results:file('examples/results/results.xlsx'),
    briefing:file('examples/membership/briefing.pptx'),...preservationBooks()}
  assert.deepEqual(Object.keys(files),Object.keys(sources))
  for(const [key,data] of Object.entries(files))assert.equal(digest(data),sources[key],key)
  return files
}
export const counts={impact:1,results:2,briefing:3,before:1,cells:1,drawings:1}
// Separate review copies. Never change the pinned templates or the field test inputs.
export function reviewCopies(){
  const {impact,results}=documents()
  function amended(book,page,ref,base,value){
    return update(book,{sheet:'xl/worksheets/sheet'+page+'.xml',changes:{[ref]:{base,value}}}).output
  }
  const old='JSPとVueのブラウザー操作、桁数制約、セッションによる認可'
  const split=old.replace('、桁数','、\n桁数')
  const copies={
    impact:amended(impact,1,'C8',JSON.parse(file('impact.json')).changes.C8.value,
      '法人ごとに旧8桁と新12桁の対応表を管理する。旧番号のある会員だけを送信し、旧番号のない会員は保留する。'),
    results:amended(amended(results,1,'E15',old,split),2,'D15',old,split)
  }
  assert.equal(digest(copies.impact),'95a8bee62b21e64f7b56beff7fc23f610a64c76579a9c68103c0596db7a80bd0')
  assert.equal(digest(copies.results),'b063347952484f95f9d23093c06099cb594b6b714e157daa2e674f2c1366aae2')
  return copies
}
const compact=s=>s.replace(/\s/gu,'')
const byPosition=(a,b)=>Math.abs(a[1]-b[1])<2?a[0]-b[0]:a[1]-b[1]
const flatten=words=>compact([...words].sort(byPosition).map(w=>w[4]).join(''))
function compare(actual,expected,label){
  assert.ok(actual===compact(expected),label+' の文字が原文と一致しません')
}
function pageText(doc,page){
  const path='xl/worksheets/sheet'+page+'.xml'
  const sheet=xml(unpack(doc),path)
  const refs=[...sheet.matchAll(/<x:c r="(\w+)"[^>]*? t="(?:str|inlineStr)"/g)].map(m=>m[1])
  return extract(doc,path,refs)
}
function reviewSlide(doc,number,words){
  const parts=unpack(doc),template=unpack(file('templates/briefing.pptx'))
  const script=JSON.parse(file('briefing.json'))
  const texts=name=>[...xml(parts,name).matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(m=>unescape(m[1]))
  const expected=Object.entries(script).filter(([key])=>key.startsWith('slide'+number+'_')).map(([,v])=>v)
  const body=texts('ppt/slides/slide'+number+'.xml'),notes=texts('ppt/notesSlides/notesSlide'+number+'.xml')
  assert.deepEqual(notes,['Notes',script['notesSlide'+number+'_1'],'Sources',script['notesSlide'+number+'_2']])
  assert.deepEqual(body,expected)
  // The page number is inherited from the layout and appears only after rendering.
  compare(flatten(words),body.join('')+(number>1?number:''),'slide '+number)
  const styles=[...template.keys()].filter(p=>/^ppt\/(theme|slideMasters|slideLayouts|notesMasters)\//.test(p))
  assert.ok(styles.length)
  for(const path of styles)assert.ok(template.get(path).equals(parts.get(path)),path)
  return {fields:body.length,notes:2,styleParts:styles.length}
}
function reviewSheet(doc,key,page,words){
  const cells=pageText(doc,page)
  if(key==='results'){
    const head=words.filter(w=>w[1]<137)
    compare(flatten(head),Object.values(cells).slice(0,7).join(''),'見出し')
    const cuts=page===1?[126,302,610]:[124,281,496]
    const groups=new Map()
    for(const word of words.filter(w=>w[1]>=137)){
      const row=8+Math.round((word[1]-(page===1?154.47:152.17))/(page===1?39.597:39.76))
      const col=cuts.filter(x=>x<=word[0]).length
      const ref='BCDE'[col]+row
      assert.ok(row>=8&&row<=18&&word[2]<=(cuts[col]??820)+1,ref+' は欄外')
      if(!groups.has(ref))groups.set(ref,[])
      groups.get(ref).push(word)
    }
    assert.equal(groups.size,44)
    for(const [ref,items] of groups)compare(flatten(items),cells[ref],ref)
  }else{
    const extra=key==='impact'?'':'7連携案'+(key==='drawings'?'改訂済':'調整中')+'受入未承認'
    compare(flatten(words),Object.values(cells).join('')+extra,key)
  }
  return {textCells:Object.keys(cells).length}
}

export function reviewPage(doc,key,page,box,bytes){
  const {width,height,words}=box
  assert.ok(page>0&&page<=counts[key]&&Number.isInteger(page))
  assert.ok(Math.abs(width-(key==='briefing'?960:841.89))<0.1&&Math.abs(height-(key==='briefing'?540:595.304))<0.1)
  assert.ok(words.length>0&&words.length<1000)
  for(const [i,[x,y,r,b,word]] of words.entries()){
    assert.ok([x,y,r,b].every(Number.isFinite)&&x>=0&&x<r&&r<=width&&y>=0&&y<b&&b<=height,'欄外')
    assert.ok(typeof word==='string'&&word.trim()&&!/[�□]|###|#REF!|#VALUE!/.test(word),'文字化け')
    for(const [l,t,u,v] of words.slice(0,i)){
      assert.ok(Math.min(r,u)-Math.max(x,l)<=1||Math.min(b,v)-Math.max(y,t)<=1,'文字領域の重なり')
    }
  }
  const result=key==='briefing'?reviewSlide(doc,page,words):reviewSheet(doc,key,page,words)
  const image=decodePng(bytes)
  assert.ok(image.channels===3&&image.width===1060&&Math.abs(image.height-1060*height/width)<=1)
  assert.ok(image.pixels.some(v=>v<128)&&image.pixels.some(v=>v>240))
  return {page,...result,words:words.length,size:[image.width,image.height],sha256:digest(bytes)}
}

// Every changed pixel must lie in a declared region. Every target must actually change.
export function comparePixels(first,second,mode){
  const regions=mode==='cells'?{
    D3:[401,80,713,103],C8:[174,176,1031,202],D16:[402,375,713,406],D17:[402,406,713,438],
    B25:[42,596,174,621],C25:[174,596,402,621],D25:[402,596,713,621]
  }:{mark:[408,646,434,672],label:[439,646,590,672]}
  assert.ok(['cells','drawings'].includes(mode))
  const a=decodePng(first),b=decodePng(second)
  for(const im of [a,b])assert.deepEqual([im.width,im.height,im.channels],[1060,750,3])
  const keys=Object.keys(regions),changed=Object.fromEntries(keys.map(k=>[k,0]))
  for(let i=0;i<a.pixels.length;i+=3){
    if(a.pixels[i]===b.pixels[i]&&a.pixels[i+1]===b.pixels[i+1]&&a.pixels[i+2]===b.pixels[i+2])continue
    const x=i/3%a.width,y=Math.floor(i/3/a.width)
    const key=keys.find(k=>{
      const [l,t,r,bottom]=regions[k]
      return x>=l&&x<r&&y>=t&&y<bottom
    })
    assert.ok(key,'対象外の画素変更 '+x+','+y)
    changed[key]++
  }
  assert.ok(Object.values(changed).every(n=>n>0),'変更なし')
  return changed
}
