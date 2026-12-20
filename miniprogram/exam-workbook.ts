// School WPS template only: a regular OLE Workbook stream containing one BIFF8 text sheet.
export const maxWorkbookSize = 16 * 1024 * 1024
function check(ok: unknown): asserts ok {
  if (!ok) throw Error('请选择学校原始 .xls 考试安排表')
}

function workbook(file: ArrayBuffer) {
  const v = new DataView(file)
  const size = v.byteLength
  const int = (pos: number) => v.getInt32(pos, true)
  check(size >= 512 && size <= maxWorkbookSize)
  check(v.getUint32(0, true) === 0xe011cfd0 && v.getUint32(4, true) === 0xe11ab1a1)
  const shift = v.getUint16(30, true)
  check(shift === 9 || shift === 12)
  const sector = 1 << shift
  const offset = (id: number) => {
    check(id >= 0 && (id + 2) * sector <= size)
    return (id + 1) * sector
  }
  const count = int(44)
  check(count > 0 && count <= 109)
  const fat = Array.from({ length: count }, (_, i) => offset(int(76 + i * 4)))
  function stream(id: number, limit: number) {
    const bytes = new Uint8Array(limit)
    const visited = new Set<number>()
    let written = 0
    while (id !== -2 && written < limit) {
      const index = Math.floor(id * 4 / sector)
      check(!visited.has(id) && index >= 0 && index < count)
      visited.add(id)
      const length = Math.min(limit - written, sector)
      bytes.set(new Uint8Array(file, offset(id), length), written)
      written += length
      id = int(fat[index] + id * 4 % sector)
    }
    return new DataView(bytes.buffer, 0, written)
  }
  const dir = stream(int(48), Math.min(size, 65536))
  for (let i = 0; i + 128 <= dir.byteLength; i += 128) {
    if (dir.getUint8(i + 66) !== 2 || dir.getUint16(i + 64, true) !== 18) continue
    if (![...'Workbook'].every((c, j) => dir.getUint16(i + 2 * j, true) === c.charCodeAt(0))) continue
    const length = dir.getInt32(i + 120, true)
    check(length >= 4096 && length <= size)
    const book = stream(dir.getInt32(i + 116, true), length)
    check(book.byteLength === length)
    return book
  }
  throw Error('缺少工作簿')
}

function sharedStrings(book: DataView, start: number, end: number) {
  const count = book.getUint32(start + 4, true)
  let pos = start + 8
  check(pos <= end && count > 0 && count <= 50000)
  function advance() {
    check(book.getUint16(pos, true) === 0x3c)
    end = pos + 4 + book.getUint16(pos + 2, true)
    pos += 4
    check(pos < end && end <= book.byteLength)
  }
  return Array.from({ length: count }, () => {
    if (pos === end) advance()
    const length = book.getUint16(pos, true)
    let wide = book.getUint8(pos + 2)
    pos += 3
    check(length <= 512 && wide <= 1 && pos <= end)
    let value = ''
    for (let i = 0; i < length; i++) {
      // A continuation can switch between 8-bit and UTF-16 characters.
      if (pos === end) {
        advance()
        wide = book.getUint8(pos++)
      }
      check(wide <= 1 && pos + wide < end)
      value += String.fromCharCode(wide ? book.getUint16(pos, true) : book.getUint8(pos))
      pos += wide + 1
    }
    return value.trim()
  })
}

export function readExamRows(file: ArrayBuffer) {
  const book = workbook(file)
  const rows = new Map<number, string[]>()
  let sheet = -1, pos = 0
  let strings: string[] = []
  while (pos + 4 <= book.byteLength) {
    const type = book.getUint16(pos, true)
    const data = pos + 4
    pos = data + book.getUint16(pos + 2, true)
    check(pos <= book.byteLength)
    if (type === 0x85) {
      check(sheet === -1 && pos >= data + 4)
      sheet = book.getUint32(data, true)
      check(sheet >= pos && sheet < book.byteLength)
    } else if (type === 0xfc) {
      check(!strings.length)
      strings = sharedStrings(book, data, pos)
    } else if (type === 0x0a) {
      if (pos > sheet) break
      pos = sheet
    } else if (type === 0xfd) {
      check(sheet >= 0 && data > sheet && pos - data === 10)
      const row = book.getUint16(data, true), col = book.getUint16(data + 2, true)
      const index = book.getUint32(data + 6, true)
      check(row < 20000 && index < strings.length)
      if (col >= 8) continue
      if (!rows.has(row)) rows.set(row, Array(8).fill(''))
      rows.get(row)![col] = strings[index]
    }
  }
  return [...rows.keys()].sort((a, b) => a - b).map(i => rows.get(i)!)
}
