import { digest } from '../src/policy.mjs'
import { prepare, report, bytes } from '../office/field-review.mjs'
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { base } from '../src/distribution.mjs'

const [command,path,...counts] = process.argv.slice(2)
const json = result => JSON.stringify(result,null,2)+'\n'
try {
  if (command === undefined) {
    const data = json(report())
    process.stdout.write(data)
  } else if (path && command === 'prepare-sample' && !counts.length) {
    const {xlsxInputs} = await import('../office/preservation.mjs')
    const inputs = xlsxInputs()
    const deck = bytes(join(base,'office/examples/membership/briefing.pptx'))
    if (digest(deck) !== '6c8499ef8eac855c090106105c2211fc7ef46b2acfae3e4011f2f30a3d4c8e20') throw Error()
    const ids = prepare(path)
    const write = (name,data) => writeFileSync(join(path,name),data,{flag:'wx',mode:0o600})
    for (const id of ids.filter(id => id.includes('-xlsx-'))) {
      write(id+'-original.xlsx',inputs.before)
      write(id+'-plan.json',json(inputs[id.split('-').at(-1)]))
      write(id+'-briefing.pptx',deck)
    }
    process.stdout.write(json({ids,prepared:'xlsx',measured:0}))
  } else if (path && command === 'prepare' && [0,2].includes(counts.length)) {
    if(!counts.every(n=>/^[1-9]\d{0,3}$/.test(n)))throw Error('A06 予定数は十進整数で指定してください')
    process.stdout.write(json(prepare(path,...counts.map(Number))))
  } else if (path && command === 'hash' && !counts.length) {
    console.log(digest(bytes(path)))
  } else if (path && command === 'report' && !counts.length) {
    const result = report(path)
    process.stdout.write(json(result))
    if (!result.readyForReview) process.exitCode = 2
  } else {
    throw Error('A06 node tools/office-field.mjs prepare DIR [PAGES SLIDES] | prepare-sample DIR | report DIR | hash FILE')
  }
} catch (error) {
  console.error(error.message.startsWith('A06 ') ? error.message : 'A06 実機試験票、対象版、証跡または出力先を確認してください')
  process.exitCode = 1
}
