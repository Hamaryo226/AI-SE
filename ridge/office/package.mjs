// A bounded ZIP32 reader/writer for Office Open XML. Entries never hit the filesystem.
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib'
import { createHash } from 'node:crypto'

export const digest = data => createHash('sha256').update(data).digest('hex')
const decoder = new TextDecoder('utf-8', { fatal: true })
const limit = 64 * 1024 * 1024

function check(ok) {
  if (!ok) throw new Error('未対応または破損したOfficeパッケージです')
}

export function unpack(input) {
  check(Buffer.isBuffer(input) && input.length >= 22 && input.length <= limit)
  const u16 = at => input.readUInt16LE(at)
  const u32 = at => input.readUInt32LE(at)
  const end = input.length - 22
  check(u32(end) === 0x06054b50 && u32(end + 4) === 0 && u16(end + 20) === 0)
  const count = u16(end + 10)
  let at = u32(end + 16)
  check(count > 0 && count <= 4096 && u16(end + 8) === count && at + u32(end + 12) === end)
  const directory = at
  const entries = new Map()
  let total = 0
  for (let i = 0; i < count; i++) {
    check(u32(at) === 0x02014b50)
    const flags = u16(at + 8), method = u16(at + 10)
    const packed = u32(at + 20), size = u32(at + 24), length = u16(at + 28)
    const name = decoder.decode(input.subarray(at + 46, at + 46 + length))
    const local = u32(at + 42)
    check(u32(local) === 0x04034b50 && u16(local + 8) === method && u16(local + 6) === flags)
    check((flags & ~0x080e) === 0 && (method === 8 || method === 0))
    check(name && !/[\\:\x00-\x1f]/.test(name) && !name.startsWith('/') &&
      !name.split('/').includes('..') && !entries.has(name))
    check(decoder.decode(input.subarray(local + 30, local + 30 + u16(local + 26))) === name)
    const start = local + 30 + u16(local + 26) + u16(local + 28)
    total += size
    check(total <= limit && start + packed <= directory)
    const bytes = input.subarray(start, start + packed)
    const data = method === 8 ? inflateRawSync(bytes, { maxOutputLength: size || 1 }) : bytes
    check(data.length === size && crc32(data) === u32(at + 16))
    entries.set(name, data)
    at += 46 + length + u16(at + 30) + u16(at + 32)
  }
  check(at === end)
  return entries
}

// Stable headers keep byte-level regression comparisons independent of the clock.
export function pack(entries) {
  let offset = 0
  const files = [], directory = []
  for (const [name, data] of entries) {
    const encoded = Buffer.from(name), bytes = deflateRawSync(data)
    const header = Buffer.alloc(30), record = Buffer.alloc(46)
    header.writeUInt32LE(0x04034b50)
    header.writeUInt16LE(20, 4)
    header.writeUInt16LE(0x800, 6)
    header.writeUInt16LE(8, 8)
    header.writeUInt16LE(33, 12)
    header.writeUInt32LE(crc32(data), 14)
    header.writeUInt32LE(bytes.length, 18)
    header.writeUInt32LE(data.length, 22)
    header.writeUInt16LE(encoded.length, 26)
    record.writeUInt32LE(0x02014b50)
    record.writeUInt16LE(20, 4)
    header.copy(record, 6, 4)
    record.writeUInt32LE(offset, 42)
    files.push(header, encoded, bytes)
    directory.push(record, encoded)
    offset += header.length + encoded.length + bytes.length
  }
  const listing = Buffer.concat(directory)
  const footer = Buffer.alloc(22)
  footer.writeUInt32LE(0x06054b50)
  footer.writeUInt16LE(entries.size, 8)
  footer.writeUInt16LE(entries.size, 10)
  footer.writeUInt32LE(listing.length, 12)
  footer.writeUInt32LE(offset, 16)
  return Buffer.concat([...files, listing, footer])
}

export function xml(parts, path) {
  if (!parts.has(path)) throw new Error('対象部品がありません ' + path)
  const text = decoder.decode(parts.get(path))
  if (/<!|[\0]|encoding=["'](?!utf-8)/i.test(text)) throw new Error('未対応のXML形式です')
  return text
}

export function escape(value) {
  if (typeof value !== 'string' || !value.isWellFormed() || value.length > 32767 ||
      /[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]|_x[0-9A-F]{4}_/i.test(value)) {
    throw new Error('出力できない文字列です')
  }
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

export function unescape(text) {
  const entities = { apos: "'", amp: '&', quot: '"', lt: '<', gt: '>' }
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/g, (_, code) => {
    if (code.startsWith('#')) return String.fromCodePoint(Number(code.slice(1).replace(/^x/, '0x')))
    if (!Object.hasOwn(entities, code)) throw new Error('未対応の文字参照です')
    return entities[code]
  })
}
