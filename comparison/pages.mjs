import assert from 'node:assert/strict'
// Bound display by code points AND UTF-8 length, retaining exact whitespace.
export function pages(text){
  const parts=[]
  let s='',n=0
  for(const ch of text){
    const size=Buffer.byteLength(ch)
    if(n+size>10000){parts.push(s);n=0;s=''}
    s+=ch
    n+=size
  }
  if(s)parts.push(s)
  return parts
}
export function display(text,page){
  const parts=pages(text)
  assert(Number.isInteger(page)&&page>=1&&page<=parts.length)
  process.stdout.write('【資料 '+page+'/'+parts.length+'】\n'+parts[page-1]+'\n【以上 '+page+'/'+parts.length+'】\n')
}
