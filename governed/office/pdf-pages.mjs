// Deliberately restricted to one classic xref table, generation zero and a direct page tree.
// Verify structure and byte ranges only. Painting, fonts and visual results require a viewer.
class Ref {
  constructor(id) { this.id = id }
}
function check(ok) {
  if (!ok) throw Error('未対応または不整合のあるPDFです')
}
const dictionary = x => x && Object.getPrototypeOf(x) === null

// Tokenize only within the current xref range. Strings, comments and stream payloads
// cannot contribute names, references or fake page objects.
function reader(source, budget) {
  let pos = 0
  function take(re) {
    re.lastIndex = pos
    const m = re.exec(source)
    if (m) pos = re.lastIndex
    return m
  }
  function space() {
    take(/(?:[\0\t\n\f\r ]+|%[^\r\n]*(?:\r\n?|\n))*/y)
  }
  function name() {
    const raw = take(/\/[^\0\t\n\f\r ()<>\[\]\/%]+/y)?.[0]
    check(raw && !/#(?![a-f\d]{2})/i.test(raw))
    return raw.replace(/#([a-f\d]{2})/gi, (_,n) => String.fromCharCode(parseInt(n,16)))
  }
  function value(depth=0) {
    check(depth <= 64 && --budget.tokens >= 0)
    space()
    if (take(/<</y)) {
      const dict = Object.create(null)
      space()
      while (!take(/>>/y)) {
        const key = name()
        check(!Object.hasOwn(dict,key))
        dict[key] = value(depth+1)
        space()
      }
      return dict
    }
    if (take(/\[/y)) {
      const array = []
      space()
      while (!take(/\]/y)) {
        array.push(value(depth+1))
        space()
      }
      return array
    }
    if (source[pos] === '/') return name()
    if (take(/\(/y)) {
      let level = 1
      while (level) {
        check(pos < source.length)
        const c = source[pos++]
        if (c === '\\') pos++
        else if (c === '(') level++
        else if (c === ')') level--
      }
      return null
    }
    if (take(/<[a-fA-F\d\0\t\n\f\r ]*>|(?:true|false|null)\b/y)) return null
    const ref = take(/(\d+)\s+0\s+R\b/y)
    if (ref) {
      const id = Number(ref[1])
      check(id > 0 && id < budget.size)
      return new Ref(id)
    }
    const number = take(/[+-]?(?:\d+\.?\d*|\.\d+)/y)
    check(number && Number.isFinite(Number(number[0])))
    return Number(number[0])
  }
  function end() {
    space()
    check(pos === source.length)
  }
  function object(id) {
    const header = take(/(\d+)\s+0\s+obj\b/y)
    check(header && Number(header[1]) === id)
    const data = value()
    space()
    const stream = take(/stream\r?\n/y)
    // Length can be a forward reference. Finish parsing after all objects are indexed.
    return { data, stream:!!stream, finish(resolve) {
      if (stream) {
        check(dictionary(data))
        const length = resolve(data['/Length'])
        check(Number.isSafeInteger(length) && length >= 0)
        pos += length
        check(take(/(?:\r\n?|\n)?endstream\b/y))
        space()
      }
      check(take(/endobj\b/y))
      end()
    }}
  }
  return {end,object,value,take}
}

function index(source) {
  const header = /^%PDF-1\.[0-7](?:\r\n?|\n)/.exec(source)
  const footer = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(source.slice(-1024))
  check(header && footer)
  const start = Number(footer[1]), stop = source.length-footer[0].length
  check(start >= header[0].length && start < stop)
  const budget = {tokens:1000000}
  const xref = reader(source.slice(start,stop),budget)
  const count = xref.take(/xref\s+0\s+(\d+) *(?:\r\n?|\n)/y)
  check(count && Number(count[1]) >= 2 && Number(count[1]) <= 50000)
  budget.size = Number(count[1])
  check(xref.take(/0000000000 65535 f(?: \n| \r|\r\n)/y))
  const offsets = []
  for (let id=1;id<budget.size;id++) {
    const entry = xref.take(/(\d{10}) 00000 n(?: \n| \r|\r\n)/y)
    check(entry)
    offsets.push({id,at:Number(entry[1])})
  }
  check(xref.take(/\s*trailer\b/y))
  const trailer = xref.value()
  xref.end()
  check(dictionary(trailer) && trailer['/Size'] === budget.size &&
    !['/Prev','/XRefStm','/Encrypt'].some(k => Object.hasOwn(trailer,k)))
  offsets.sort((a,b) => a.at-b.at)
  check(offsets[0].at >= header[0].length && offsets.at(-1).at < start)
  reader(source.slice(header[0].length,offsets[0].at),budget).end()
  const objects = new Map()
  for (const [i,{id,at}] of offsets.entries()) {
    const segment = source.slice(at,offsets[i+1]?.at ?? start)
    objects.set(id,reader(segment,budget).object(id))
  }
  const resolve = x => x instanceof Ref ? objects.get(x.id).data : x
  for (const obj of objects.values()) obj.finish(resolve)
  return {objects,resolve,root:trailer['/Root']}
}

function pageCount({objects,resolve,root}) {
  const seen = new Set()
  function node(ref) {
    check(ref instanceof Ref && !seen.has(ref.id))
    seen.add(ref.id)
    const obj = objects.get(ref.id)
    check(!obj.stream && dictionary(obj.data))
    return obj.data
  }
  function visit(ref,parent,depth) {
    check(depth <= 64)
    const dict = node(ref)
    if (parent) check(dict['/Parent'] instanceof Ref && dict['/Parent'].id === parent.id)
    else check(!Object.hasOwn(dict,'/Parent') && dict['/Type'] === '/Pages')
    if (dict['/Type'] === '/Pages') {
      const kids = dict['/Kids']
      check(Array.isArray(kids) && kids.length > 0)
      const total = kids.reduce((n,k) => n+visit(k,ref,depth+1),0)
      check(dict['/Count'] === total)
      return total
    }
    check(dict['/Type'] === '/Page' && !Object.hasOwn(dict,'/Kids'))
    const contents = dict['/Contents']
    const parts = Array.isArray(contents) ? contents : [contents]
    check(parts.length)
    for (const part of parts) {
      check(part instanceof Ref)
      const obj = objects.get(part.id)
      check(obj.stream && resolve(obj.data['/Length']) > 0 && !Object.hasOwn(obj.data,'/F'))
    }
    return 1
  }
  const catalog = node(root)
  check(catalog['/Type'] === '/Catalog')
  const total = visit(catalog['/Pages'],null,0)
  for (const [id,obj] of objects) {
    const type = obj.data?.['/Type']
    check(type !== '/ObjStm' && type !== '/XRef')
    if (['/Catalog','/Pages','/Page'].includes(type)) check(seen.has(id))
  }
  return total
}

export function verifyPdfPages(bytes,expected) {
  if (!Buffer.isBuffer(bytes) || bytes.length > 64*1024*1024 || !Number.isSafeInteger(expected) || expected < 1) return false
  try {
    return pageCount(index(bytes.toString('latin1'))) === expected
  } catch {
    return false
  }
}
