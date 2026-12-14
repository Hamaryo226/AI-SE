import {parseJson} from './policy.mjs'

// A fractional count must not silently become 0 or 1 during JSON decoding.
export function parseTrialJson(bytes){
  const text=typeof bytes==='string'?bytes:new TextDecoder('utf8',{fatal:true}).decode(bytes)
  parseJson(text) // Includes duplicate keys, even if escaped.
  return JSON.parse(text,(_key,value,context)=>{
    if(typeof value==='number'&&(!Number.isSafeInteger(value)||String(value)!==context.source))
      throw Error('試験票の数値には安全な範囲の整数を十進表記で指定してください')
    return value
  })
}
