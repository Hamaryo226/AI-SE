import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {crc32,deflateSync} from 'node:zlib'
import {join} from 'node:path'
import {base} from '../src/distribution.mjs'
import {decodePng} from '../office/png.mjs'
import {unpack,pack,xml} from '../office/package.mjs'
import {documents,reviewPage,comparePixels} from '../office/render-review.mjs'
import {reviewRender} from '../tools/render-review.mjs'

const read=key=>readFileSync(join(base,'evidence/delivery-v14',key))
const layout=JSON.parse(read('render/layout.json')).entries
const image=(key,page=1)=>read('render/'+key+'-'+page+'.png')
const docs=documents()

test('A06 全9画面の文字・画像と再生成した試験用ブックの版を照合',()=>{
  const result=reviewRender()
  assert.equal(JSON.stringify(result,null,2)+'\n',read('render.json').toString())
  assert.deepEqual(Object.values(result.pages).map(p=>p.length),[1,2,3,1,1,1])
  assert.deepEqual(result.pages.results.map(p=>p.textCells),[51,51])
  assert.deepEqual(result.pages.briefing.map(p=>[p.fields,p.notes]),[[4,2],[10,2],[10,2]])
  assert.equal(result.humanAcceptance,'pending')
  assert.equal(result.office,'unverified')
})
test('A06 PDFの欄外・重なり・文字化け・表の欠落・試験結果の行入替を区別して検出',()=>{
  const check=(mutate,re)=>{
    const box=structuredClone(layout.results.boxes[0])
    mutate(box.words)
    assert.throws(()=>reviewPage(docs.results,'results',1,box,image('results')),re)
  }
  check(w=>w[0][0]=-1,/欄外/)
  check(w=>w.push(w[0]),/重なり/)
  check(w=>w[1][4]='�',/文字化け/)
  check(w=>w.pop(),/原文|44/)
  check(w=>{
    const a=w.find(v=>v[4]==='LAB-TC-01'),b=w.find(v=>v[4]==='LAB-TC-02')
    const t=a[4];a[4]=b[4];b[4]=t
  },/原文/)
})
test('A06 PowerPoint本文とノート・テーマの差し替え、ページ番号の欠落を検出',()=>{
  const box=structuredClone(layout.briefing.boxes[1])
  const verify=doc=>reviewPage(doc,'briefing',2,box,image('briefing',2))
  for(const [path,target] of [['ppt/slides/slide2.xml','既存会員'],['ppt/notesSlides/notesSlide2.xml','停止手順'],['ppt/theme/theme1.xml','theme']]){
    const parts=unpack(docs.briefing)
    const before=xml(parts,path)
    assert.ok(before.includes(target))
    parts.set(path,Buffer.from(before.replace(target,'変更')))
    assert.throws(()=>verify(pack(parts)))
  }
  box.words=box.words.filter(w=>w[4]!=='2')
  assert.throws(()=>verify(docs.briefing),/原文/)
})
test('A06 予定外の画素変更と変更の未反映を検出',()=>{
  assert.throws(()=>comparePixels(image('before'),image('drawings'),'cells'),/対象外/)
  assert.throws(()=>comparePixels(image('cells'),image('cells'),'drawings'),/変更なし/)
  assert.throws(()=>comparePixels(image('cells'),image('impact'),'drawings'),/対象外/)
})
function png(data,width=1,height=1){
  function chunk(type,bytes){
    const raw=Buffer.concat([Buffer.from(type),bytes])
    const out=Buffer.alloc(raw.length+8)
    out.writeUInt32BE(bytes.length)
    raw.copy(out,4)
    out.writeUInt32BE(crc32(raw),raw.length+4)
    return out
  }
  const header=Buffer.alloc(13)
  header.writeUInt32BE(width)
  header.writeUInt32BE(height,4)
  header.set([8,2],8)
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',data),chunk('IEND',Buffer.alloc(0))])
}
test('A06 PNGの画素復号・フィルタ5種を確認し、不正な寸法・圧縮内容・フィルタ・余分なデータを拒否',()=>{
  const row=(filter,pixel)=>[filter,...Array(3).fill(pixel),...Array(3).fill(pixel)]
  const raw=Buffer.from([0,2,4,6])
  const compressed=deflateSync(raw)
  assert.deepEqual(decodePng(png(compressed)).pixels,raw.subarray(1))
  const rows=[row(0,10),row(1,20),row(2,30),row(3,40),row(4,50)].flat()
  const pixels=decodePng(png(deflateSync(Buffer.from(rows)),2,5)).pixels
  assert.deepEqual([...pixels].filter((_,i)=>i%3===0),[10,10,20,40,50,70,65,107,115,165])
  for(const bad of [png(compressed,0),png(compressed,16384,16384),png(Buffer.alloc(1)),
    png(deflateSync(Buffer.from([5,1,2,3]))),png(deflateSync(Buffer.alloc(5))),
    png(Buffer.concat([compressed,compressed])),Buffer.concat([png(compressed),raw])]){
    assert.throws(()=>decodePng(bad),/PNG/)
  }
})

test('A06 共有画像・図形の参照切れ・更新対象の重複と別シートへの参照を拒否',async()=>{
  const {update}=await import('../office/documents.mjs')
  const {digest}=await import('../office/package.mjs')
  const part='xl/media/image1.png',drawing='xl/drawings/drawing1.xml',links='xl/drawings/_rels/drawing1.xml.rels'
  const sheetLinks='xl/worksheets/_rels/sheet1.xml.rels'
  const edit={part,before:digest(unpack(docs.before).get(part)),png:unpack(docs.drawings).get(part).toString('base64')}
  const apply=(parts,drawings=[edit])=>update(pack(parts),{sheet:'xl/worksheets/sheet1.xml',changes:{},drawings})
  const saved=unpack(apply(unpack(docs.before)).output)
  assert.equal(saved.get(part).toString('base64'),edit.png)
  assert.throws(()=>apply(unpack(docs.before),[edit,edit]),/共有/)
  for(const [file,from,to] of [
    [links,'image2.png','image1.png'],
    [links,'image1.png','image3.png'],
    [sheetLinks,'drawing1.xml','drawing2.xml'],
    [drawing,'r:embed="rId2"','r:embed="rId1"']
  ]){
    const parts=unpack(docs.before)
    const before=xml(parts,file)
    assert.ok(before.includes(from))
    parts.set(file,Buffer.from(before.replace(from,to)))
    assert.throws(()=>apply(parts),/共有/)
  }
  const parts=unpack(docs.before)
  parts.set('xl/worksheets/_rels/sheet2.xml.rels',parts.get(sheetLinks))
  assert.throws(()=>apply(parts),/共有/)
})

