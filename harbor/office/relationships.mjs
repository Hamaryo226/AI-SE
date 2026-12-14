import {unescape,xml} from './package.mjs'
import {posix} from 'node:path'

// Restricted to the known workbook and relationship syntax. Reject ambiguous mappings.
export function attributes(tag) {
  const pairs = Object.create(null)
  const rest = tag.replace(/^<[^\s/>]+/, '').replace(/\s+([\w:.-]+)\s*=\s*(["'])(.*?)\2/gs, (_, key, quote, raw) => {
    if (Object.hasOwn(pairs, key)) throw new Error('対応定義の属性が重複しています')
    pairs[key] = unescape(raw)
    return ''
  })
  if (!/^\s*\/?\s*>$/.test(rest)) throw new Error('シート対応定義の形式が未対応です')
  return pairs
}

const office='http://schemas.openxmlformats.org/officeDocument/2006/relationships/'
// Known OOXML only. Reject truncated or ambiguous nesting before reading the index.
function structure(source,expected){
  const stack=[]
  let root=null,end=0
  const bad=()=>{throw Error('XML要素の構造を確認してください')}
  for(const match of source.matchAll(/<[^<>]*>/g)){
    const tag=match[0],gap=source.slice(end,match.index)
    if(gap.includes('<')||(!stack.length&&gap.trim()))bad()
    end=match.index+tag.length
    if(match.index===0&&/^<\?xml\s.*\?>$/.test(tag))continue
    const close=tag.match(/^<\/([\w.:-]+)\s*>$/)
    if(close){
      if(stack.pop()!==close[1])bad()
      continue
    }
    const name=tag.match(/^<([\w.:-]+)(?=[\s/>])/s)?.[1]
    if(!name||stack.length>256)bad()
    if(!stack.length){
      if(root||!expected.test(name))bad()
      root=name
    }
    if(!tag.endsWith('/>'))stack.push(name)
  }
  if(!root||stack.length||source.slice(end).trim())bad()
}
export function relationships(parts,path) {
  const data=xml(parts,path)
  structure(data,/^(?:[\w.-]+:)?Relationships$/)
  const refs=[...data.matchAll(/<(?:[\w.-]+:)?Relationship(?=[\s/>])[^>]*>/g)].map(m=>attributes(m[0]))
  if(!refs.every(r=>r.Id&&r.Target&&r.Type)||new Set(refs.map(r=>r.Id)).size!==refs.length)
    throw Error('対応定義の欠落または重複')
  return refs
}

export function sharedTable(parts) {
  const matches=relationships(parts,'xl/_rels/workbook.xml.rels').filter(r=>r.Type===office+'sharedStrings')
  if(matches.length!==1||![undefined,'Internal'].includes(matches[0].TargetMode)||
      !['sharedStrings.xml','/xl/sharedStrings.xml'].includes(matches[0].Target))throw Error('共有文字列の参照先が不明です')
  const source=xml(parts,'xl/sharedStrings.xml')
  structure(source,/^(?:[\w.-]+:)?sst$/)
  const rows=[...source.matchAll(/<((?:[\w.-]+:)?)si(?=[\s/>])[^>]*?(?:\/>|>([\s\S]*?)<\/\1si\s*>)/g)]
  if(rows.length!==(source.match(/<(?:[\w.-]+:)?si(?=[\s/>])/g)??[]).length)throw Error('共有文字列の件数不一致')
  return rows.map(row=>row[2]??'')
}

export function slidesMatch(parts,count) {
  const presentation=xml(parts,'ppt/presentation.xml')
  structure(presentation,/^p:presentation$/)
  const list=[...presentation.matchAll(/<p:sldIdLst\b[^>]*>([\s\S]*?)<\/p:sldIdLst\s*>/g)]
  if(list.length!==1||!/<p:presentation\b/.test(presentation))return false
  const slides=[...list[0][1].matchAll(/<p:sldId\s[^>]*>/g)].map(m=>attributes(m[0]))
  const refs=relationships(parts,'ppt/_rels/presentation.xml.rels').filter(r=>r.Type===office+'slide')
  const files=new Set([...parts.keys()].filter(p=>/^ppt\/slides\/slide[1-9]\d*\.xml$/.test(p)))
  if(slides.length!==count||files.size!==count||refs.length!==count||
    new Set(slides.map(s=>s.id)).size!==count)return false
  for(const s of slides){
    const rel=refs.find(r=>r.Id===s['r:id'])
    if(!rel||!/^[1-9]\d*$/.test(s.id)||![undefined,'Internal'].includes(rel.TargetMode))return false
    const path=rel.Target.startsWith('/')?rel.Target.slice(1):'ppt/'+rel.Target
    if(!files.delete(path))return false
    const slide=xml(parts,path)
    structure(slide,/^p:sld$/)
    const root=slide.match(/<p:sld\s[^>]*>/)
    if(!root||['0','false','off'].includes(attributes(root[0]).show)||!/<p:cSld\b/.test(slide)||
      !/<a:t(?:\s[^>]*)?>[^<]*[^\s<][^<]*<\/a:t>/.test(slide)||slide.includes('{{'))return false
  }
  return true
}

// A drawing or image can be used in more than one place. A part-level edit is safe
// for this profile only when the single reference resolves back to the target sheet.
export function verifyDrawingTargets(parts,sheet,edits){
  if(!edits.length)return
  const fail=()=>{throw Error('図形・画像の共有、未参照または参照先不一致')}
  if(new Set(edits.map(edit=>edit.part)).size!==edits.length)fail()
  const inbound=new Map()
  for(const path of parts.keys()){
    const source=path.match(/^(xl\/(?:.*\/)?)_rels\/([^/]+)\.rels$/)
    if(!source)continue
    for(const rel of relationships(parts,path)){
      if(rel.TargetMode==='External')continue
      if(rel.TargetMode&&rel.TargetMode!=='Internal')fail()
      if(/[%\\?#]/.test(rel.Target))fail()
      const target=posix.resolve('/',source[1],rel.Target).slice(1)
      if(!inbound.has(target))inbound.set(target,[])
      inbound.get(target).push({owner:source[1]+source[2],rel})
    }
  }
  function ownerOf(part,kind){
    const refs=inbound.get(part)
    if(refs?.length!==1||refs[0].rel.Type!==office+kind)fail()
    const {owner,rel}=refs[0]
    const data=xml(parts,owner)
    const uses=[...data.matchAll(/<(?:[\w.-]+:)?(drawing|blip)(?=[\s/>])[^>]*>/g)]
      .filter(m=>attributes(m[0])[kind==='drawing'?'r:id':'r:embed']===rel.Id)
    if(uses.length!==1||uses[0][1]!== (kind==='drawing'?'drawing':'blip'))fail()
    return owner
  }
  for(const edit of edits){
    const part=edit.png===undefined?edit.part:ownerOf(edit.part,'image')
    if(!/^xl\/drawings\/drawing\d+\.xml$/.test(part)||ownerOf(part,'drawing')!==sheet)fail()
  }
}
