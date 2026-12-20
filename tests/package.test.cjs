const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const project = require('../project.config.json')
const root = path.resolve(__dirname, '..', project.miniprogramRoot)
const app = require(path.join(root, 'app.json'))
const packages = app.subPackages || []
const ignored = new Set(project.packOptions.ignore.filter(r => r.type === 'file').map(r => r.value))
const files = fs.readdirSync(root, { recursive: true, withFileTypes: true })
  .filter(e => e.isFile())
  .map(e => path.relative(root, path.join(e.parentPath, e.name)).split(path.sep).join('/'))
  .filter(file => !ignored.has(file))
const owner = file => packages.find(p => file.startsWith(p.root + '/'))?.root || 'main'

test('按目录统计主包和分包源码，提前发现超出 2 MiB 的风险', t => {
  // A local estimate only. DevTools reports the compiled package sizes on preview.
  const sizes = new Map()
  for (const file of files) {
    const pkg = owner(file)
    sizes.set(pkg, (sizes.get(pkg) || 0) + fs.statSync(path.join(root, file)).size)
  }
  for (const [name, bytes] of sizes) {
    t.diagnostic(name + ' ' + Math.ceil(bytes / 1024) + ' KiB')
    assert.ok(bytes <= 2 * 1024 * 1024, name + ' 源文件已超过 2 MiB，请检查新增的资源或拆分页面')
  }
})

test('分包保留全部页面路径，主包和其他分包不能直接引入分包文件', () => {
  const routes = [...app.pages, ...packages.flatMap(p => p.pages.map(page => p.root + '/' + page))]
  assert.equal(app.pages[0], 'pages/index/index')
  for (const page of ['index','electricity','feature','study','activity','program','enroll','web','github']) {
    const route = 'pages/' + page + '/' + page
    assert.equal(routes.filter(r => r === route).length, 1, route)
    for (const ext of ['.ts','.wxml','.json']) assert.ok(files.includes(route + ext), route + ext)
  }
  for (const file of files.filter(f => /\.(?:ts|js|wxml|wxss)$/.test(f))) {
    const source = fs.readFileSync(path.join(root, file), 'utf8')
    const imports = /(?:\bfrom\s*|\bimport\s*|\brequire\s*\(\s*|<(?:include|import)\s+src=|@import\s*)['"]([./][^'"]+)['"]/g
    for (const [, specifier] of source.matchAll(imports)) {
      const ref = path.posix.resolve('/', path.posix.dirname(file), specifier).slice(1)
      if (owner(ref) !== 'main') assert.equal(owner(ref), owner(file), file + ' → ' + ref)
    }
    for (const asset of ignored) assert.ok(!source.includes('/' + asset), file + ' 仍引用 ' + asset)
  }
})
