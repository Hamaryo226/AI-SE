// Bounded, non-interlaced 8-bit grayscale / RGB PNG for reviewed Office fixtures.
// Keep the source bytes in the workbook. Decode only to validate or compare pixels.
import {crc32,inflateSync} from 'node:zlib'

function requirePng(ok){
  if(!ok)throw Error('PNG形式が未対応または破損しています')
}
function paeth(a,b,c){
  const p=a+b-c,x=Math.abs(p-a),y=Math.abs(p-b),z=Math.abs(p-c)
  return x<=y&&x<=z?a:y<=z?b:c
}
export function decodePng(bytes){
  requirePng(Buffer.isBuffer(bytes)&&bytes.length<=4*1024*1024&&bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a')
  let width,height,channels,end=false,closed=false,count=0
  const chunks=[]
  for(let pos=8;pos<bytes.length;){
    requirePng(++count<=4096&&pos+12<=bytes.length)
    const size=bytes.readUInt32BE(pos)
    const type=bytes.toString('latin1',pos+4,pos+8)
    const last=pos+8+size
    requirePng(last+4<=bytes.length&&crc32(bytes.subarray(pos+4,last))===bytes.readUInt32BE(last))
    const data=bytes.subarray(pos+8,last)
    if(pos===8){
      requirePng(type==='IHDR'&&size===13)
      width=data.readUInt32BE(0)
      height=data.readUInt32BE(4)
      channels=({0:1,2:3,4:2,6:4})[data[9]]
      requirePng(channels&&data[8]===8&&data.readUIntBE(10,3)===0&&width>0&&height>0&&
        width<=16384&&height<=16384&&height*(width*channels+1)<=32*1024*1024)
    }else if(type==='IDAT'){
      requirePng(!closed)
      chunks.push(data)
    }else if(type==='IEND'){
      requirePng(size===0&&last+4===bytes.length)
      end=true
    }else{
      requirePng(/^[a-z][a-zA-Z][A-Z][a-zA-Z]$/.test(type)&&!['acTL','fcTL','fdAT'].includes(type))
      if(chunks.length)closed=true
    }
    pos=last+4
  }
  requirePng(end&&chunks.length)
  const stride=width*channels,length=(stride+1)*height
  const stream=Buffer.concat(chunks)
  let decoded
  try{decoded=inflateSync(stream,{maxOutputLength:length,info:true})}catch{requirePng(false)}
  requirePng(decoded.buffer.length===length&&decoded.engine.bytesWritten===stream.length)
  const pixels=Buffer.alloc(stride*height)
  let i=0,j=0
  for(let y=0;y<height;y++){
    const filter=decoded.buffer[i++]
    requirePng(filter<=4)
    for(let x=0;x<stride;x++,j++){
      const a=x<channels?0:pixels[j-channels],b=y?pixels[j-stride]:0,c=y&&x>=channels?pixels[j-stride-channels]:0
      const prediction=filter===0?0:filter===1?a:filter===2?b:filter===3?(a+b)>>1:paeth(a,b,c)
      pixels[j]=decoded.buffer[i++]+prediction
    }
  }
  return {width,height,channels,pixels}
}
