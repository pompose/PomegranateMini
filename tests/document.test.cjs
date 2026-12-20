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
const { documentContent } = require('../miniprogram/document.ts')
const base = 'https://jwc.gdufe.edu.cn/2026/notice.htm'
test('通知移除重复标题，保留段落、强调、配图和链接原有顺序', () => {
  const doc = documentContent(
    '<h1>通 告</h1><p align="right">请<strong>注意</strong><br/>时间&amp;地点</p><img src="../pic.jpg"><p><a href="./附件.pdf">文件</a></p>',
    base,
    '通告',
  )
  assert.deepEqual(
    doc.blocks.map((b) => b.kind),
    ['text', 'image', 'text'],
  )
  assert.equal(doc.blocks[0].align, 'right')
  assert.match(doc.blocks[0].runs[1].style, /docBold/)
  assert.equal(doc.blocks[0].runs[2].text, '\n时间&地点')
  assert.deepEqual(doc.pictures, ['https://jwc.gdufe.edu.cn/pic.jpg'])
  assert.equal(doc.blocks[2].runs[0].link, 0)
  assert.deepEqual(doc.attachments[0], {
    url: 'https://jwc.gdufe.edu.cn/2026/附件.pdf',
    label: '文件',
    open: true,
    inline: true,
  })
})
test('横向表格保留表头、列跨度和表内链接', () => {
  const { blocks, attachments } = documentContent(
    '<table><tr><th colspan=2>审核结果</th></tr><tr><td>日期</td><td><a href="https://example.org/form">表格</a></td></tr></table>',
    base,
  )
  assert.equal(blocks.length, 1)
  assert.equal(blocks[0].rows[0][0].span, 2)
  assert.equal(blocks[0].rows[0][0].header, true)
  assert.equal(blocks[0].rows[1][1].runs[0].link, 0)
  assert.equal(attachments[0].open, false)
})
test('脚本、事件、任意样式、非白名单图片不进入原生文档', () => {
  const doc = documentContent(
    '<script>BAD</script><iframe>BAD</iframe><p onclick="BAD" style="position:fixed;background:url(BAD)"><a href="java&#115;cript:BAD">纯文字</a></p><img src="//example.org/BAD"><a href="data:BAD">外部</a><div pdfsrc="/safe.pdf"></div>',
    base,
  )
  assert.ok(!JSON.stringify(doc).includes('BAD'))
  assert.equal(doc.pictures.length, 0)
  assert.equal(doc.attachments.length, 1)
  assert.equal(doc.attachments[0].inline, false)
  assert.equal(doc.attachments[0].open, true)
})
test('通知附件图标跟随文件名，图片链接和正文照片分别处理', () => {
  const doc = documentContent(
    '<p><img class="sudy-attachment-icon" src="/icon.gif"><a href="/exam.pdf">试卷</a></p>' +
    '<p><a href="/form.xlsx"><img src="/file.png" width="16" height="16"></a></p>' +
    '<a href="/site"><img src="/banner.jpg" style="width: 180px"></a><img src="/photo.jpg">',
    base,
  )
  assert.equal(doc.blocks[0].iconLink, 0)
  assert.match(doc.blocks[0].icon, /icon.gif$/)
  assert.equal(doc.blocks[1].runs[0].text, 'form.xlsx')
  assert.equal(doc.blocks[2].link, 2)
  assert.equal(doc.blocks[2].width, 180)
  assert.equal(doc.blocks[3].link, -1)
  assert.equal(doc.pictures.length, 2)
  assert.ok(doc.attachments.every(a => a.inline))
})
test('原文页只接收学校站点的 HTTPS 页面', () => {
  const { campusPage } = require('../miniprogram/document-link.ts')
  assert.ok(campusPage(base))
  assert.ok(campusPage('https://grad.gdufe.edu.cn/detail/career?id=1'))
  assert.ok(!campusPage('https://jwc.gdufe.edu.cn.example.com/'))
  assert.ok(!campusPage('javascript:alert(1)'))
})
