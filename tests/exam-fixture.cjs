// Minimal single-sheet OLE workbook. Split the first UTF-16 string across an SST continuation.
module.exports = function workbook(rows) {
  const file = Buffer.alloc(11 * 512)
  const put = (off, value, n = 4) => file.writeUIntLE(n === 4 ? value >>> 0 : value, off, n)
  put(0, 0xe011cfd0)
  put(4, 0xe11ab1a1)
  put(30, 9, 2)
  put(44, 1)
  put(48, 1)
  put(516, -2)
  for (let i = 2; i <= 9; i++) put(512 + i * 4, i === 9 ? -2 : i + 1)
  file.write('Workbook', 1024, 'utf16le')
  put(1088, 18, 2)
  put(1090, 2, 1)
  put(1140, 2)
  put(1144, 4096)
  let pos = 1536
  function record(type, data) {
    put(pos, type, 2)
    put(pos + 2, data.length, 2)
    data.copy(file, pos + 4)
    pos += 4 + data.length
  }
  const strings = rows.flat()
  const sst = Buffer.concat([Buffer.alloc(8), ...strings.map(s => Buffer.concat([
    Buffer.from([s.length, 0, 1]), Buffer.from(s, 'utf16le'),
  ]))])
  sst.writeUInt32LE(strings.length, 0)
  sst.writeUInt32LE(strings.length, 4)
  record(0x85, Buffer.alloc(8))
  record(0xfc, sst.subarray(0, 13))
  record(0x3c, Buffer.concat([Buffer.from([1]), sst.subarray(13)]))
  record(0xa, Buffer.alloc(0))
  put(1540, pos - 1536)
  let i = 0
  rows.forEach((cells, row) => cells.forEach((_, col) => {
    const label = Buffer.alloc(10)
    label.writeUInt16LE(row)
    label.writeUInt16LE(col, 2)
    label.writeUInt32LE(i++, 6)
    record(0xfd, label)
  }))
  record(0xa, Buffer.alloc(0))
  return file.buffer
}
