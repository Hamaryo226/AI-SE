import {readFileSync} from 'node:fs'
const {baseline}=JSON.parse(readFileSync(new URL('../member-system/scenarios.json',import.meta.url)))
export function members(){
  return {revision:1,readOnly:false,
    legacy:baseline.map(({tenant,branch,legacyId,contract})=>({tenant,branch,legacyId,contract})),
    members:baseline.map(({tenant,branch,memberId,contract,feeYen})=>({tenant,branch,memberId,contract,feeYen})),
    mappings:baseline.map(({tenant,legacyId,memberId})=>({tenant,legacyId,memberId})),
    origins:baseline.map(({tenant,branch,legacyId,memberId,contract})=>({tenant,branch,legacyId,memberId,contract}))}
}
export const clerk={tenant:'A',branch:'01',role:'clerk',userId:'C',generation:1}
export const finance={tenant:'A',role:'finance',id:'F'}
