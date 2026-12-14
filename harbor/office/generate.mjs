import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync, constants } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir, platform } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { update, slides } from './documents.mjs'
import { digest } from './package.mjs'
import { parseJson } from '../src/policy.mjs'

const file = name => readFileSync(new URL(name, import.meta.url))
const config = name => parseJson(file(name))
const [dest, option] = process.argv.slice(2)
if (!dest || (option && option !== '--pdf')) throw new Error('node office/generate.mjs 出力先 [--pdf]')

// Only render this reviewed, synthetic fixture. Never pass arbitrary customer files to Office.
const source = file('templates/impact.xlsx')
if (option && digest(source) !== '0f155077f8ca69c96cc191a38c242a4ad98cb4e7133875f33b6f8ed6ddaf5ed3') {
  throw new Error('PDF自動変換は検証済みの架空様式に限ります')
}
const { output, report } = update(source, config('impact.json'))
const deck = slides(file('templates/briefing.pptx'), config('briefing.json'))
const out = resolve(dest)
mkdirSync(out)
writeFileSync(join(out, 'impact.xlsx'), output, { flag: 'wx' })
writeFileSync(join(out, 'briefing.pptx'), deck, { flag: 'wx' })
report.deckSHA256 = digest(deck)
if (option) {
  const temp = mkdtempSync(join(tmpdir(), 'ai-se-print-'))
  try {
    const profile = pathToFileURL(join(temp, 'profile')).href
    const env = { ...process.env }
    if (platform() === 'darwin' && !env.FONTCONFIG_FILE) {
      env.FONTCONFIG_FILE = join(temp, 'fonts.conf')
      writeFileSync(env.FONTCONFIG_FILE, '<fontconfig><dir>/System/Library/Fonts</dir><cachedir prefix="relative">cache</cachedir></fontconfig>')
    }
    const convert = args => execFileSync('soffice', ['-env:UserInstallation=' + profile, '--headless', ...args],
      { timeout: 60000, encoding: 'utf8', env, cwd: temp })
    report.converter = convert(['--version']).trim()
    convert(['--convert-to', 'pdf', '--outdir', temp, join(out, 'impact.xlsx')])
    const pdf = join(temp, 'impact.pdf')
    const bytes = readFileSync(pdf)
    if (!bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw new Error('PDF変換失敗')
    copyFileSync(pdf, join(out, 'impact.pdf'), constants.COPYFILE_EXCL)
    report.pdfSHA256 = digest(bytes)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
