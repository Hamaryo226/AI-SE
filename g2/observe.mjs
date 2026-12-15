// Redirect only test imports in memory. Preserve file bytes and original line numbers.
import {registerHooks} from 'node:module'
registerHooks({
  load(url,context,next) {
    const result=next(url,context)
    if(!url.endsWith('.test.mjs')) return result
    const probe=new URL('probe.mjs',import.meta.url).href
    return {...result,source:String(result.source)
      .replace(/import (?:test|\{\s*test\s*\}) from 'node:test'/,"import {test} from '"+probe+"'")
      .replace("import assert from 'node:assert/strict'","import {assert} from '"+probe+"'")}
  }
})
