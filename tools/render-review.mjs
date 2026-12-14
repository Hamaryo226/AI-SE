// Default mode is an offline replay of recorded outputs. Capture is opt-in.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {join,resolve} from 'node:path'
import {mkdtempDisposableSync,readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {base,release as current} from '../src/distribution.mjs'
// Bundled layouts retain their capture version. New captures use the running release.
const release='0.14.0'
import {digest,parseJson} from '../src/policy.mjs'
import {unescape} from '../office/package.mjs'
import {documents,counts,reviewPage,comparePixels,reviewCopies} from '../office/render-review.mjs'

const recorded=join(base,'evidence/delivery-v14/render')
const json=data=>JSON.stringify(data,null,2)+'\n'
function parseBoxes(html){
  return [...html.matchAll(/<page width="([\d.]+)" height="([\d.]+)">([\s\S]*?)<\/page>/g)].map(([,width,height,raw])=>{
    const words=[...raw.matchAll(/<word xMin="([\d.-]+)" yMin="([\d.-]+)" xMax="([\d.-]+)" yMax="([\d.-]+)">([^<]*)<\/word>/g)]
      .map(([,x,y,r,b,t])=>[+x,+y,+r,+b,unescape(t)])
    assert.equal(words.length,raw.match(/<word /g)?.length)
    return {width:+width,height:+height,words}
  })
}
export function capture(target,recheck=false){
  const docs=recheck?reviewCopies():documents()
  const temp=mkdtempDisposableSync(join(tmpdir(),'a06-render-'))
  try{
    const cwd=temp.path
    const env={...process.env}
    if(process.platform==='darwin'&&!env.FONTCONFIG_FILE){
      env.FONTCONFIG_FILE=join(cwd,'fonts.conf')
      writeFileSync(env.FONTCONFIG_FILE,'<fontconfig><dir>/System/Library/Fonts</dir><cachedir prefix="relative">cache</cachedir></fontconfig>')
    }
    const run=(tool,...args)=>execFileSync(tool,args,{cwd,env,encoding:'utf8',timeout:60000,stdio:['ignore','pipe','pipe']})
    const office=(...args)=>run('soffice','-env:UserInstallation='+pathToFileURL(join(cwd,'profile')).href,'--headless',...args)
    const converter=office('--version').trim()
    const raw=join(cwd,'output')
    mkdirSync(raw)
    const save=(name,data)=>writeFileSync(join(raw,name),data,{flag:'wx'})
    const sources=Object.entries(docs).map(([key,bytes])=>{
      const path=join(cwd,key+(key==='briefing'?'.pptx':'.xlsx'))
      writeFileSync(path,bytes,{flag:'wx'})
      return path
    })
    office('--convert-to','pdf','--outdir',cwd,...sources)
    const archive={release:current,platform:process.platform,converter,entries:{}}
    for(const [key,data] of Object.entries(docs)){
      const pdf=join(cwd,key+'.pdf')
      const boxes=parseBoxes(run('pdftotext','-bbox',pdf,'-'))
      assert.equal(boxes.length,counts[key])
      run('pdftoppm','-scale-to','1060','-png',pdf,key)
      const saved=!recheck&&['impact','results'].includes(key)
      if(saved){
        const old=join(base,'office/examples',key==='impact'?'membership':'results',key+'.pdf')
        assert.deepEqual(parseBoxes(run('pdftotext','-bbox',old,'-')),boxes)
        run('pdftoppm','-scale-to','1060','-png',old,'archive')
        for(let n=1;n<=boxes.length;n++){
          assert.ok(readFileSync(join(cwd,'archive-'+n+'.png')).equals(readFileSync(join(cwd,key+'-'+n+'.png'))))
        }
      }
      for(let n=1;n<=boxes.length;n++){
        const name=key+'-'+n+'.png'
        save(name,readFileSync(join(cwd,name)))
      }
      archive.entries[key]={source:digest(data),comparedWithBundledPdf:saved,boxes}
    }
    save('layout.json',json(archive))
    const result=reviewRender(raw,recheck,current)
    mkdirSync(target)
    for(const name of readdirSync(raw))writeFileSync(join(target,name),readFileSync(join(raw,name)),{flag:'wx'})
    return result
  }finally{temp.remove()}
}

export function reviewRender(dir=recorded,recheck=false,expected=release){
  const docs=recheck?reviewCopies():documents()
  const layout=readFileSync(join(dir,'layout.json'))
  const {release:version,platform,converter,entries}=parseJson(layout)
  assert.equal(version,expected)
  assert.deepEqual(Object.keys(entries),Object.keys(docs))
  const image=(key,n=1)=>readFileSync(join(dir,key+'-'+n+'.png'))
  const report={release:version,scope:'synthetic-render',platform,converter,layout:digest(layout),pages:{}}
  for(const [key,doc] of Object.entries(docs)){
    const {source,comparedWithBundledPdf,boxes}=entries[key]
    assert.equal(source,digest(doc))
    assert.equal(comparedWithBundledPdf,!recheck&&(key==='impact'||key==='results'))
    assert.equal(boxes.length,counts[key])
    report.pages[key]=boxes.map((box,i)=>reviewPage(doc,key,i+1,box,image(key,i+1)))
  }
  if(recheck){
    const prior=parseJson(readFileSync(join(recorded,'layout.json'))).entries.results.boxes
    const spacing=box=>{
      const line=box.words.find(w=>w[4]==='LAB-TC-07')[1]
      const words=box.words.filter(w=>Math.abs(w[1]-line)<15)
      const left=words.filter(w=>w[0]>280&&w[0]<496)
      return Math.min(...words.filter(w=>w[0]>=496).map(w=>w[0]))-Math.max(...left.map(w=>w[2]))
    }
    const boxes=entries.results.boxes
    const before=spacing(prior[1]),after=spacing(boxes[1])
    assert.ok(Number.isFinite(after)&&after>before&&after>5)
    for(const box of boxes)assert.ok(box.words.some(w=>w[4].includes('セッションによる認可')))
    return {...report,scope:'review-copy',gapPoints:{before,after},adopted:false,humanAcceptance:'pending'}
  }
  report.pixelChanges={cells:comparePixels(image('before'),image('cells'),'cells'),
    drawings:comparePixels(image('cells'),image('drawings'),'drawings')}
  return {...report,office:'unverified',humanAcceptance:'pending'}
}
if(import.meta.main){
  const args=process.argv.slice(2)
  if(!args.length)console.log(json(reviewRender()).trimEnd())
  else if(args.length===1&&args[0]==='recheck')console.log(json(reviewRender(join(recorded,'../recheck'),true)).trimEnd())
  else if(args.length===2&&['capture','capture-recheck'].includes(args[0]))
    console.log(json(capture(resolve(args[1]),args[0]==='capture-recheck')).trimEnd())
  else throw Error('node tools/render-review.mjs [recheck | capture NEW_DIR | capture-recheck NEW_DIR]')
}
