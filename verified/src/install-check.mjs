import {isDeepStrictEqual} from 'node:util'
import {checkRequest} from './approval.mjs'
import {verifyCache} from './cache.mjs'
import {inspectDependencies} from './dependencies.mjs'
import {controlBytes,digest,parseJson} from './policy.mjs'

// This check has no executor. It neither issues an approval nor consumes one.
export function checkInstall(dir,catalogFile,cacheDir,requestFile,receiptFile,keyFile,
  resolvedFile,registryPath=process.env.AI_SE_APPROVERS){
  const ecosystem=resolvedFile===undefined?'npm':'maven'
  const result=(decision,code,reason,findings=[])=>({ecosystem,decision,code,reason,findings,installationApproved:false})
  const deny=(code,reason,findings)=>result('deny',code,reason,findings)
  const changed=()=>deny('input-changed','照合中に申請・承認情報または対象版が変わりました')
  try{
    const files=[dir,catalogFile,cacheDir,requestFile,receiptFile,keyFile]
    if(resolvedFile!==undefined)files.push(resolvedFile)
    if(registryPath)files.push(registryPath)
    if(files.some(path=>typeof path!=='string'||!path||/^[\\/]{2}/.test(path)))throw Error()
    const plan=inspectDependencies(dir,catalogFile,resolvedFile)
    if(!plan.matched)return deny('dependencies','依存一覧または許可条件に差異があります',plan.findings)
    const fingerprint=digest(JSON.stringify(plan.request))

    // Reopen the evidence after hashing the cache. A previously verified receipt
    // may have been replaced, revoked, or expired while checking the artifacts.
    function approval(){
      const bytes=controlBytes(requestFile)
      if(!bytes||digest(bytes)!==fingerprint)
        return deny('request-mismatch','申請原文と現在の依存一覧・対象版・範囲が一致しません')
      const proof=controlBytes(receiptFile)
      const pem=controlBytes(keyFile)
      if(!proof||!pem)return result('hold','proof-missing','受領証と公開鍵が必要です')
      const receipt=parseJson(proof)
      if(!receipt||typeof receipt!=='object'||Array.isArray(receipt))throw Error()
      const checked=checkRequest(dir,bytes,receipt,pem,registryPath)
      if(checked.decision!=='verified')return result(checked.decision,'approval',checked.reason)
      if(checked.operation!=='install'||checked.project!==plan.request.project||
        checked.policyHash!==plan.inputs.policy||checked.fingerprint!==fingerprint)return changed()
      return {...checked,proofHash:digest(proof),pemHash:digest(pem)}
    }
    const initial=approval()
    if(initial.decision!=='verified')return initial
    const cache=verifyCache(dir,catalogFile,cacheDir,resolvedFile)
    if(!cache.matched)return deny('cache','依存一覧またはキャッシュの再照合に失敗しました',cache.findings)
    if(cache.revision!==plan.revision||cache.requestFingerprint!==fingerprint)return changed()
    const final=approval()
    if(final.decision!=='verified')return final
    if(!isDeepStrictEqual(initial,final))return changed()
    // Re-open both the graph and cached bytes after the final signature check.
    const current=verifyCache(dir,catalogFile,cacheDir,resolvedFile)
    if(!isDeepStrictEqual(current,cache))return changed()
    const now=Date.now()
    if(!(Date.parse(final.at)<=now&&now<Date.parse(final.expires)))return deny('approval','承認期間外')
    return {...result('verified','matched','対象版・キャッシュ・署名・案件・規約・権限の一致'),
      revision:cache.revision,requestFingerprint:fingerprint,expected:cache.expected,verified:cache.verified}
  }catch{return deny('input-invalid','入力ファイルの形式・配置・読み取りを確認してください')}
}
