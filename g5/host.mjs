import { accessSync, constants, realpathSync, readdirSync } from 'node:fs'
import { join, delimiter } from 'node:path'
import { homedir } from 'node:os'
import { execFileSync } from 'node:child_process'

function visible(path, mode = constants.F_OK) {
  try { accessSync(path, mode); return true } catch { return false }
}
const commands = {}
for (const name of ['codex','claude','code','psql','postgres','mvn','java']) {
  const path = process.env.PATH.split(delimiter).map(d => join(d,name)).find(p => visible(p,constants.X_OK))
  commands[name] = path ? realpathSync(path).match(/\/releases\/(\d+\.\d+\.\d+)-/)?.[1] ?? 'visible' : null
}
const apps = ['Microsoft Excel','Microsoft PowerPoint','Visual Studio Code'].filter(name =>
  ['/Applications', join(homedir(),'Applications')].some(dir => visible(join(dir,name+'.app'))))
let extensions = null
try {
  extensions = readdirSync(join(homedir(),'.vscode','extensions')).filter(n =>
    /^github\.copilot(-chat)?-\d+\.\d+\.\d+$/i.test(n)).sort()
} catch { /* standard directory unavailable */ }
console.log(JSON.stringify({node:process.version, arch:process.arch,
  os:execFileSync('/usr/bin/sw_vers',{encoding:'utf8'}).trim().split('\n'),
  commands, apps, extensions},null,2))
