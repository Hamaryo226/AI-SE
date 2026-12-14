const columns = [
  '要求ID', '影響ID', '経路', '項目', '現行契約', '変更案', '影響区分', '根拠版',
  '該当箇所', '伝播理由または反証', '重大度', '確信度', '試験ID', '照会先', '残件'
]
const classes = new Set(['直接変更', '間接影響', '変更不要', '未調査'])
const visible = /[^\p{White_Space}\p{Default_Ignorable_Code_Point}\p{Cf}\p{Cc}\p{M}\u2800]/u

function invalid() {
  throw new Error('影響表CSVが不正です')
}

export function parseTable(bytes) {
  if (!Buffer.isBuffer(bytes)) invalid()
  let text
  try {
    // 先頭の UTF-8 BOM だけを除き、不正なバイト列の置換は許さない。
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    invalid()
  }

  // 必ず直前の区切りの次から読む。閉じ引用符の直後も区切りか末尾に限る。
  const field = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r\n|\n|$)/y
  const rows = []
  const ids = new Set()
  let header = true
  while (field.lastIndex < text.length) {
    const row = {}
    for (const key of columns) {
      const match = field.exec(text)
      if (!match) invalid()
      const [, quoted, plain, delimiter] = match
      if ((delimiter === ',') !== (key !== '残件')) invalid()
      const value = plain ?? quoted.replaceAll('""', '"')
      if (header && value !== key) invalid()
      row[key] = value
    }
    if (header) {
      header = false
      continue
    }
    const id = row.影響ID
    if (!visible.test(row.要求ID) || !/^[A-Z0-9]+$/.test(id) || ids.has(id)) invalid()
    if (!classes.has(row.影響区分)) invalid()
    ids.add(id)
    rows.push(row)
  }
  if (header) invalid()
  return rows
}
