// Read only the two validated reports exported by routing-study.mjs score.
import {read} from '../src/policy.mjs'
import {compareEfficiency} from '../src/routing-study.mjs'
if(process.argv.length!==4)throw Error('efficiency.mjs BEFORE.json AFTER.json')
const report=compareEfficiency(read(process.argv[2]),read(process.argv[3]))
console.log(JSON.stringify(report,null,2))
if(report.status!=='比較可能')process.exitCode=2
