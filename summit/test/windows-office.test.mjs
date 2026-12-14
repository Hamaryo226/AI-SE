// Static contracts only. These tests never run PowerShell or launch an Office process.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { digest, unpack, xml } from '../office/package.mjs'
import { extract } from '../office/documents.mjs'

const read = file => readFileSync(new URL('../office/' + file, import.meta.url))
const bytes = read('verify-windows.ps1')
const script = bytes.toString('utf8')
const xlsx = read('examples/membership/impact.xlsx')
const pptx = read('examples/membership/briefing.pptx')

test('A06 Windows静的検査　UTF-8 BOM、固定サンプルとロック、マクロと外部リンクの不在', () => {
  assert.equal(bytes.subarray(0,3).toString('hex'), 'efbbbf')
  assert.match(script, /#requires -Version 5\.1\s+.*\s+\[CmdletBinding\(\)\]\s+param\(\)/)
  assert.match(script, /Join-Path \$PSScriptRoot 'examples\\membership'/)
  assert.match(script, /Join-Path \$root 'impact\.xlsx'/)
  assert.match(script, /Join-Path \$root 'briefing\.pptx'/)
  assert.match(script, /::Open\(\$Path, 'Open', 'Read', 'Read'\)/)
  assert.match(script, /Get-FileHash -Algorithm SHA256 -InputStream \$stream/)
  assert.match(script, /if \(\$actual -ne \$Expected\) \{ throw/)
  for (const [buffer, variable] of [[xlsx,'$xlsHash'],[pptx,'$pptHash']]) {
    assert.ok(script.includes(variable + " = '" + digest(buffer) + "'"))
    const parts = unpack(buffer)
    for (const name of parts.keys()) {
      assert.doesNotMatch(name, /vba|activex|macrosheet|embedding|externallink|connection|querytable/i)
      if (name.endsWith('.rels')) assert.doesNotMatch(xml(parts, name), /TargetMode\s*=\s*['"]External/i)
    }
  }
  assert.match(script, /Get-PinnedInput \$xlsx \$xlsHash[\s\S]*Get-PinnedInput \$pptx \$pptHash[\s\S]*\$excel = Export-Impact[\s\S]*\$powerpoint = Export-Briefing/)
})

test('A06 Windows静的検査　読み取り専用、マクロ禁止、新規出力と後処理', () => {
  assert.match(script, /Get-Process -Name EXCEL, POWERPNT/)
  assert.match(script, /ReparsePoint/)
  assert.match(script, /DriveType -ne 'Fixed'/)
  for (const group of ['books', 'decks']) {
    const body = script.split('$' + group + ' = $app.')[1].split('\n}')[0]
    assert.match(body, /\$app\.AutomationSecurity = 3[\s\S]*\$app\.AutomationSecurity -ne 3[\s\S]*\.Open\(\$Path,/)
    assert.match(body, /if \(Test-Path -LiteralPath \$Pdf\) \{ throw/)
    assert.match(body, /finally \{[\s\S]*\.Close\([\s\S]*\.Count -eq 0\) \{ \$app\.Quit\(\) \}[\s\S]*Release-Reference \$app/)
  }
  assert.match(script, /\$books\.Open\(\$Path, 0, \$true\)/)
  assert.match(script, /\$decks\.Open\(\$Path, -1, 0, 0\)/)
  assert.match(script, /\[Guid\]::NewGuid\(\)/)
  assert.match(script, /'CreateNew', 'Write', 'None'/)
  assert.doesNotMatch(script, /Stop-Process|Set-ExecutionPolicy|Invoke-WebRequest|Unblock-File|\.UpdateLinks?\(|\.Save\(|Remove-Item|Invoke-Expression/i)
})

test('A06 Windows静的検査　照合値、印刷、スライドとマスター、承認の分離', () => {
  const plan = JSON.parse(read('impact.json'))
  const values = extract(xlsx, plan.sheet, [...Object.keys(plan.changes), 'E25'])
  assert.equal(Object.keys(values).length, 8)
  for (const [ref, value] of Object.entries(values)) assert.ok(script.includes(ref + " = '" + value + "'"))
  assert.match(script, /\$sheet\.ExportAsFixedFormat\(0, \$Pdf, 0, \$false, \$false\)/)
  const parts = unpack(pptx)
  const slides = [...parts.keys()].filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name))
  assert.equal(slides.length, 3)
  for (const path of slides) {
    const source = xml(parts, path)
    const title = source.match(/name="Title"[\s\S]*?<a:t>([^<]+)<\/a:t>/)?.[1]
    assert.ok(title && script.includes("'" + title + "'"))
  }
  const themes = [...parts.keys()].filter(name => name.startsWith('ppt/slideMasters/theme/'))
  assert.ok(themes.length)
  for (const theme of themes) assert.match(xml(parts, theme), /<a:accent1><a:srgbClr val="156082"/)
  assert.match(script, /\$accent\.RGB -ne 0x826015/)
  assert.match(script, /\$transition\.Hidden -ne 0/)
  assert.match(script, /\$deck\.SaveAs\(\$Pdf, 32, 0\)/)
  assert.match(script, /visualCheck = '未実施'\s+humanAcceptance = '未承認'/)
})
