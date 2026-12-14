import {parseJson} from './policy.mjs'

// A fractional count must not silently become 0 or 1 during JSON decoding.
export function parseTrialJson(bytes){
  return parseCounts(bytes,false)
}

// Score observations allow fractional cost and elapsed time, never fractional
// trial indexes or token counts. Inspect the original numeric token.
export function parseScoreJson(bytes){
  return parseCounts(bytes,true)
}
function parseCounts(bytes,metrics){
  const text=typeof bytes==='string'?bytes:new TextDecoder('utf8',{fatal:true}).decode(bytes)
  parseJson(text) // Includes duplicate keys, even if escaped.
  return JSON.parse(text,(_key,value,context)=>{
    if(metrics&&['timeMs','cost'].includes(_key)&&typeof value==='number'){
      if(!Number.isFinite(value)||context.source.startsWith('-')||
         (value===0&&/[1-9]/.test(context.source.split(/[eE]/)[0])))
        throw Error('計測値の範囲不正')
      return value
    }
    if(typeof value==='number'&&(!Number.isSafeInteger(value)||String(value)!==context.source))
      throw Error('試験票の数値には安全な範囲の整数を十進表記で指定してください')
    return value
  })
}
