// This comparison key is additional to the hash of the original bytes.
// Never use normalized text as evidence, or for names, paths or authorization.
import {digest} from './policy.mjs'

function comparable(value){
  if(typeof value!=='string'||!value.isWellFormed()||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/u.test(value))return ''
  // Remove format and spacing differences before normalization so that an
  // invisible separator cannot prevent a combining sequence from composing.
  const stripped=value.replace(/[\p{Default_Ignorable_Code_Point}\p{Cf}\p{White_Space}\u2800]/gu,'')
  return stripped.normalize('NFKC').replace(/[\p{Default_Ignorable_Code_Point}\p{Cf}\p{White_Space}\u2800]/gu,'').normalize('NFC')
}

export function visible(value){
  return /[\p{L}\p{N}]/u.test(comparable(value))
}
export function fingerprint(value){
  const key=comparable(value)
  return /[\p{L}\p{N}]/u.test(key)?digest(key):null
}
