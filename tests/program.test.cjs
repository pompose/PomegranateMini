const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
require.extensions['.ts'] = (m, path) =>
  m._compile(
    ts.transpileModule(require('node:fs').readFileSync(path, 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
    }).outputText,
    path,
  )
const { parseProgram } = require('../miniprogram/program.ts')
test('培养方案保留文档顺序、行列合并、表头语义、文字对齐及网页链接', () => {
  const doc =
    parseProgram(`<form><div id="mxhDiv"><table><tr><td align="center"><h1>专业培养方案</h1></td></tr>
 <tr><td><table id="nr"><tr><td><p>请看<a href="../files/plan.pdf">说明</a><br>第二行</p></td></tr></table></td></tr>
 <tr><td><table style="width:600pt"><thead><tr><td rowspan="2">课程</td><th colspan="2">总学时</th></tr><tr><th>实践</th><th>理论</th></tr></thead>
 <tr><th scope="row">软件设计</th><td>12</td><td>24</td></tr></table></td></tr></table></div></form>`)
  assert.equal(doc[0].align, 'center')
  assert.equal(doc[1].body, '请看说明\n第二行')
  assert.equal(doc[1].runs[1].url, 'http://jwxt.gdufe.edu.cn/jsxsd/files/plan.pdf')
  const { wide, width, boxes, heights } = doc[2]
  assert.ok(wide)
  assert.equal(width, 800)
  assert.equal(boxes[0].height, heights[0] + heights[1])
  assert.equal(boxes[1].left, boxes[2].left)
  assert.equal(boxes[1].width, boxes[2].width * 2)
  assert.equal(boxes[0].header, true)
  assert.equal(boxes[4].header, false)
})
test('培养方案仅对至少五列或声明宽度不小于360的表格启用适宽', () => {
  const rows = '<tr><td>课程</td><td>学分</td></tr>'
  const doc = parseProgram(
    '<table>' +
      rows +
      '</table><table width="360">' +
      rows +
      '</table><table><tr><td colspan="5">汇总</td></tr></table>',
  )
  assert.deepEqual(
    doc.map((p) => p.wide),
    [false, true, true],
  )
})

test('三个演示专业的表头保留单行和边距，课程名称列宽于学分列', () => {
  const { demoProgram } = require('../miniprogram/program.ts')
  for (const i of [0, 1, 2]) {
    const tables = demoProgram(i, '2026级').filter(p => p.table)
    for (const table of tables) {
      const headers = table.boxes.filter(cell => cell.header)
      assert.equal(headers.length, table.table[0].length)
      for (const cell of headers) {
        assert.equal(cell.singleLine, true)
        const ink = Array.from(cell.text).reduce((n, c) => n + (/[ -~]/.test(c) ? 9 : 16), 0)
        assert.ok(table.width * cell.width / 100 >= ink + 16, cell.text)
        assert.equal(cell.height, 30)
      }
      assert.ok(Math.abs(headers.reduce((n, cell) => n + cell.width, 0) - 100) < 1e-6)
    }
    const plan = tables[2].boxes
    assert.ok(plan[1].width > plan[4].width)
  }
})
