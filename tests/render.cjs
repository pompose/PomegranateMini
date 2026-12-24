// Offline smoke test using the WXML compiler bundled with WeChat DevTools.
// All network requests are replaced by fixtures. This does not start the IDE.
const assert = require('node:assert/strict')
const fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm'),
  cp = require('node:child_process')
const ts = require('typescript')
require.extensions['.ts'] = (m, file) =>
  m._compile(
    ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
    }).outputText,
    file,
  )
const root = path.resolve(__dirname, '../miniprogram')
const classicFill = data => require('../miniprogram/planner.ts').courseColor(4, 0, data.dark, data.colors)
const compiler =
  process.env.WCC ||
  '/Applications/wechatwebdevtools.app/Contents/Resources/app.asar.unpacked/node_modules/wcc-exec/wcc'
const files = [
  './header.wxml',
  './switcher.wxml',
  './components/pom-tab-rail/index.wxml',
  ...['electricity', 'feature', 'index', 'study', 'program', 'enroll', 'activity', 'github', 'web'].flatMap((dir) =>
    fs
      .readdirSync(path.join(root, 'pages', dir))
      .filter((f) => f.endsWith('.wxml'))
      .map((f) => './pages/' + dir + '/' + f),
  ),
]
// Include conditional menus, shared tab rows and off-screen swiper panes.
for (const file of files) {
  const source = fs.readFileSync(path.join(root, file), 'utf8')
  for (const [tag] of source.matchAll(/<swiper\s(?:[^">]|"[^"]*")*>/g)) {
    assert.match(tag, /disable-touch="[^"]*pullMoving\|\|pullRunning/, file)
    assert.ok(source.includes(`<swiper-item catchtouchmove="{{pullMoving||pullRunning?'blockSwipe':''}}"`), file)
  }
  for (const [tag] of source.matchAll(/<scroll-view\b(?:[^">]|"[^"]*")*>/g)) {
    assert.ok(tag.includes('show-scrollbar="{{false}}"'), file + ' visible scrollbar')
    assert.match(tag, /\senhanced\b/, file)
    if (tag.includes('id="refresh')) assert.ok(tag.includes('scroll-y="{{!pullMoving}}"'), file)
  }
}
const generated = cp.execFileSync(compiler, files, { cwd: root, encoding: 'utf8' })
const context = {
  window: {},
  console: {
    log: (e) => {
      throw Error(String(e))
    },
    warn: (...args) => {
      if (args.join(' ').includes('not found')) throw Error(args.join(' '))
      console.warn(...args)
    },
  },
}
vm.runInNewContext(generated, context)
const storage = new Map()
let width = 390,
  route = '',
  definition
global.wx = {
  hideKeyboard() {},
  getWindowInfo: () => ({
    windowWidth: width,
    windowHeight: 844,
    screenHeight: 844,
    statusBarHeight: 47,
    safeArea: { bottom: 810 },
  }),
  getMenuButtonBoundingClientRect: () => ({ top: 51, height: 32, bottom: 83, left: width - 96 }),
  setStorageSync: (k, v) => storage.set(k, v),
  getStorageSync: (k) => storage.get(k) ?? '',
  removeStorageSync: (k) => storage.delete(k),
  navigateTo: ({ url }) => {
    route = url
  },
  showToast() {},
  arrayBufferToBase64: b => Buffer.from(b).toString('base64'),
  navigateBack() {
    route = 'back'
  },
  request: ({ url, success }) => {
    let data = ''
    if (url.includes('getcareers')) {
      const params = new URL(url).searchParams
      for (const k of [
        'day',
        'panel_name',
        'panel_id',
        'professionals',
        'work_city',
        'is_yun_career',
      ])
        assert.equal(params.get(k), '')
      data = {
        code: 1,
        data: {
          list: [
            {
              meet_name: '宣讲会演示',
              meet_day: '2026-12-18',
              meet_time: '14:00',
              career_talk_id: 1,
            },
          ],
        },
      }
    }
    if (url.includes('/opac/search/'))
      data = {
        code: 0,
        data: { dataList: [{ bibId: '42', title: '示例馆藏', itemsAvailable: 0 }] },
      }
    if (url.includes('/infos?'))
      data = { code: 0, data: { map: { detailInfo: { map: { 提要文摘附注: '摘要' } } } } }
    if (url.includes('/holdings?'))
      data = { code: 0, data: { holdings: [{ location: '广州校区', callNo: 'QA42' }] } }
    if (url.includes('list1.psp'))
      data =
        '<ul class="news_list list2"><li><a href="/2026/page.htm">教务处通知</a><span>2026-11-01</span></li></ul>'
    if (url.includes('list2.psp'))
      data =
        '<ul class="news_list list2"><li><a href="/2026/next.htm">第二页命中</a><span>2026-10-21</span></li></ul>'
    if (url.includes('page.htm'))
      data = '<div id="d-container"><div class="wp_articlecontent"><p>测试正文</p><p><img class="sudy-attachment-icon" src="/pdf.gif"><a href="/exam.pdf">试卷附件</a></p></div></div>'
    if (url.includes('IndexEdu.css'))
      data =
        '<div class="main_info_l"><ul><li>日期：6月9日</li><li>上午：英语四级</li><li>下午：英语六级</li></ul></div>'
    success({ statusCode: 200, data, cookies: [] })
  },
}
global.Page = (p) => {
  definition = p
}
const { open } = require('../miniprogram/state.ts')
const event = (data) => ({ currentTarget: { dataset: data } })
const settle = () => new Promise((resolve) => setImmediate(resolve))
function pageFor(name) {
  const file = path.join(root, 'pages', name, name + '.ts')
  delete require.cache[file]
  require(file)
  const page = definition
  page.createSelectorQuery = () => ({
    select() { return this }, boundingClientRect() { return this },
    exec(done) { if (done) done([null, null]) },
  })
  page.setData = (diff, cb) => {
    for (const [k, v] of Object.entries(diff)) {
      const keys = k.replace(/\[(\d+)\]/g, '.$1').split('.'),
        last = keys.pop()
      keys.reduce((d, p) => d[p], page.data)[last] = v
    }
    if (cb) cb()
  }
  return page
}
function verifyLayerInk(name, page, layer, visible) {
  const wave = { layer, size: 100, width: 100, height: 48, spread: true }
  const tree = context.$gwx('./pages/' + name + '/' + name + '.wxml')({ ...page.data, wave })
  let clips = 0
  function visit(n) {
    if (n.attr && n.attr.class === 'inkClip') clips++
    for (const child of n.children || []) visit(child)
  }
  visit(tree)
  assert.equal(clips, Number(visible), name + ' wave from ' + layer)
}
function verifyLocalInk(name, page, local) {
  const wave = { local, size: 150, x: -10, y: -15, spread: true, shiftX: 10, shiftY: 15 }
  const tree = context.$gwx('./pages/' + name + '/' + name + '.wxml')({ ...page.data, wave })
  const hosts = []
  function visit(n, parent) {
    const cls = String((n.attr && n.attr.class) || '')
    assert.notEqual(cls, 'inkClip', 'local ink must not add a fixed layer')
    if (cls.includes('localInk')) hosts.push(parent)
    for (const child of n.children || []) visit(child, cls || parent)
  }
  visit(tree, '')
  assert.equal(hosts.length, 1, local)
  assert.ok(hosts[0].split(' ').includes(local), hosts[0])
}
let count = 0
function render(name, page) {
  const tree = context.$gwx('./pages/' + name + '/' + name + '.wxml')(page.data)
  const images = [],
    labels = []
  const headerOrder = []
  let shadows = 0
  function visit(n, inList = false) {
    const attrs = n.attr || {}
    if (attrs.class === 'listInset') assert.ok(inList, name + ' fixed bottom inset')
    if (attrs.class === 'root' || String(attrs.class).startsWith('root ')) {
      assert.doesNotMatch(attrs.style || '', /padding-bottom:/, name + ' window padding')
    }
    if (String(n.tag).includes('scroll-view')) inList = true
    if (String(attrs.class).startsWith('syncStamp')) headerOrder.push('stamp')
    if (attrs.class === 'toolbarShade') headerOrder.push('shadow')
    if (attrs.class === 'pullAnchor') headerOrder.push('pull')
    if (String(attrs.class).startsWith('row dates ')) headerOrder.push('dates')
    if (n && n.attr && n.attr.class === 'toolbarCaster') shadows++
    if (typeof n === 'string' || typeof n === 'number') {
      labels.push(n)
      return
    }
    for (const [key, fn] of Object.entries(n.attr || {})) {
      if (key === 'catchtouchmove' && fn === '' && n.tag === 'wx-swiper-item') continue
      if (/^(bind|catch)/.test(key))
        assert.equal(typeof page[fn], 'function', page.data.title + ' ' + fn)
      if (key === 'src' && String(fn).startsWith('/assets/')) images.push(fn)
    }
    for (const child of n.children || []) visit(child, inList)
  }
  visit(tree)
  // Each mounted swiper pane with a distinct search footer owns its shadow.
  const d = page.data
  const expected =
    name === 'index'
      ? Number(d.tab === 1)
      : name === 'program'
        ? Number(!d.compare)
        : name === 'enroll' && d.round
          ? d.tabs.length
          : name === 'activity' && !d.login && !d.detail
            ? d.tabs.length
            : name === 'feature' && d.teacher
              ? 2
              : 1
  assert.equal(shadows, expected, name + ' ' + d.title + ' toolbar shadow count')
  for (const file of images) assert.ok(fs.existsSync(path.join(root, file)), file)
  if (name !== 'index') {
    const text = labels.join('')
    const header = page.data.ruleSelecting ? '已选 ' + page.data.selection.length + ' 项' : page.data.schoolBatch
      ? '批量操作'
      : name === 'enroll' && page.data.batch
        ? '已选 ' + page.data.pending.length + ' 门'
        : page.data.title === '图书馆' && page.data.book
          ? '书目详情'
          : page.data.title
    assert.ok(text.includes(header), header + ' header missing')
    assert.ok(tree.children[0].children.length >= 2)
    assert.ok(text.length > page.data.title.length, page.data.title + ' body missing')
  }
  if (page.data.syncText && !page.data.pulling && !page.data.progress && !page.data.teacher) {
    const at = headerOrder.indexOf('stamp')
    if (name === 'program' && d.compare) assert.equal(headerOrder[at + 1], undefined)
    else if (at >= 0) assert.equal(headerOrder[at + 1], 'shadow')
  }
  if (name === 'index' && d.tab === 1 && d.pullVisible) {
    assert.deepEqual(headerOrder.slice(-3), ['shadow', 'pull', 'dates'])
  }
  ++count
  return labels.join('')
}
// Exercise native change/transition callbacks on real demo page data.
const pageFields = {
  用电查询: 'fieldIndex',
  成绩: 'level',
  第二课堂: 'current',
  选课系统: 'current',
  紧急电话: 'campus',
  四六级: 'fieldIndex',
  宣讲会: 'offCampus',
  执行计划: 'recordIndex',
  名称替换: 'ruleTarget',
  毕业审核: 'fieldIndex',
  学业进度: 'fieldIndex',
}
async function verifySwipe(name, title, page) {
  const field = pageFields[title]
  if (!field) return
  const initial = Number(page.data[field])
  const next = initial > 0 ? initial - 1 : initial + 1
  for (const [from, to] of [
    [initial, next],
    [next, initial],
  ]) {
    const frames = []
    let settled = false
    page.selectComponent = () => ({
      moveInk(frame) {
        frames.push(frame)
      },
      snapInk(frame) { frames.push(frame) },
      settleInk() {
        settled = true
      },
    })
    page.pagerDown()
    page.pagerTransition({ detail: { dx: ((to - from) * width) / 2 } })
    assert.equal(page.data.panDrag, true, title + ' follows swipe')
    assert.ok(Number.isFinite(frames[0].x) && frames[0].scale > 0, title)
    page.pagerUp()
    assert.equal(+page.data[field], from, title)
    page.pagerChanged({ detail: { source: '', current: to } })
    assert.equal(+page.data[field], from, title + ' ignores programmatic events')
    page.pagerChanged({ detail: { source: 'touch', current: to } })
    assert.equal(page.data.tabPreview, to, title + ' highlights before loading')
    assert.equal(+page.data[field], from, title + ' defers loading until settled')
    page.pagerSettled()
    assert.equal(page.data.tabPreview, -1, title + ' returns to committed label')
    assert.equal(settled, true)
    delete page.selectComponent
    await settle()
    assert.equal(+page.data[field], to, title + ' commits swipe')
    assert.equal(page.data.panDrag, false)
    render(name, page)
  }
}
function verifyTimetableTimestamp() {
  storage.clear()
  storage.set('demo', false)
  storage.set('account', 'test')
  const home = pageFor('index')
  const id = require('../miniprogram/state.ts').key(home.data.term)
  const cache = 'lessons:' + id
  storage.set(cache, [])
  storage.set(cache + ':time', 1700000000000)
  home.homeVisible = true
  home.setData({ tab: 1 })
  home.timetableStamp()
  assert.match(home.data.syncText, /上次同步/)
  for (let i = 0; i < 3; i++) {
    home.tab(event({ i: 0 }))
    home.tab(event({ i: 1 }))
    assert.equal(home.data.syncText, '')
  }
  home.refreshingSchedule = id
  home.timetableStamp()
  assert.match(home.data.syncText, /正在更新/)
  home.refreshingSchedule = ''
  home.timetableStamp()
  assert.doesNotMatch(home.data.syncText, /正在更新/)
  home.tab(event({ i: 0 }))
  storage.set(cache + ':time', 1700000001000)
  home.setData({ pulling: true })
  home.tab(event({ i: 1 }))
  assert.equal(home.data.syncText, '')
  home.setData({ pulling: false })
  home.timetableStamp()
  assert.match(home.data.syncText, /上次同步/)
  storage.delete(cache)
  home.timetableStamp()
  assert.equal(home.data.syncText, '')
  storage.set(cache, [])
  home.timetableStamp()
  assert.match(home.data.syncText, /上次同步/)
  home.tab(event({ i: 0 }))
  const reopened = pageFor('index')
  reopened.homeVisible = true
  reopened.setData({ tab: 1, term: home.data.term })
  reopened.timetableStamp()
  assert.match(reopened.data.syncText, /上次同步/)
  reopened.tab(event({ i: 0 }))
  storage.clear()
}
function verifyWideHome() {
  storage.clear()
  const home = pageFor('index')
  home.onShow()
  for (width of [599, 600, 759, 760, 1024, 1280, 320]) {
    home.onResize()
    assert.equal(home.data.railWidth, width >= 600 ? 80 : 0)
    assert.equal(home.data.paneWidth, width - home.data.railWidth)
    home.tab(event({ i: 0 }))
    const text = render('index', home)
    assert.ok(text.includes('校园工具') && text.includes('选课系统'))
    const daily = home.data.modules[1]
    assert.equal(daily.groups[0].wide, width >= 760)
    assert.deepEqual(daily.groups.flatMap(g => g.items), daily.items)
    if (width >= 760) {
      assert.deepEqual(daily.groups.map(g => g.items.length), [1, 2, 2, 2, 1])
      assert.ok(text.includes('用电查询') && !text.includes('宿舍水电'))
    }
    home.tab(event({ i: 1 }))
    home.dockScroll({detail:{scrollTop:65}})
    if (width >= 600) assert.equal(home.data.dockCollapsed, false)
    render('index', home)
  }
  home.onUnload()
  width = 390
}
function verifyGuestExams() {
  storage.clear()
  storage.set('demo', false)
  const { semester } = require('../miniprogram/calendar.ts')
  const term = semester()
  const year = +term.slice(0, 4)
  const file = require('./exam-fixture.cjs')([
    [year + '-' + (year+1) + '学年第' + (term.endsWith('1') ? '一' : '二') + '学期学校集中考试安排表'],
    '课程编号 课程名称 开课院系 授课教师 教学班名称 考场所在校区 考试日期 考试时间'.split(' '),
    ['010', '会计学', '会计学院', '李老师', '审计一班', '广州校区', (year + 1) + '-07-12', '09:00~11:20'],
  ])
  const files = new Map([['input', file]])
  const prev = global.wx
  global.wx = {
    ...prev, env: {USER_DATA_PATH: 'sandbox'},
    chooseMessageFile: ({success}) => success({tempFiles:[{path:'input',size:file.byteLength}]}),
    getFileSystemManager: () => ({
      readFileSync: k => files.get(k), writeFileSync: (k,v) => files.set(k,v),
      renameSync: (a,b) => { files.set(b,files.get(a)); files.delete(a) },
      accessSync: k => assert.ok(files.has(k)), unlinkSync: k => files.delete(k),
    }),
  }
  const page = pageFor('study')
  page.onLoad({title:'考试安排'})
  assert.ok(render('study', page).includes('无需登录即可导入考试安排'))
  page.importExams()
  assert.ok(render('study',page).includes('审计一班'))
  assert.ok(page.data.examBrowse)
  page.chooseOption(event({i:0}))
  assert.equal(page.data.examBrowse, false)
  page.back()
  page.selectFilter(event({i:0}))
  assert.ok(render('study',page).includes('预排'))
  page.view(event({i:0}))
  assert.ok(render('study',page).includes('李老师'))
  page.close()
  page.manageExams()
  assert.ok(render('study',page).includes('文件导入'))
  page.changeExamTerm(event({term,kind:'预排'}))
  assert.equal(page.data.examOptions[0].selected,true)
  page.back()
  assert.equal(page.data.sheet, '学期与考试安排')
  page.deleteExams(event({term,kind:'预排'}))
  page.acceptPrompt()
  assert.equal(files.size,1)
  page.close()
  page.run('新增考试')
  page.changeExam({...event({k:'title'}),detail:{value:'会计学'}})
  page.saveExam()
  assert.ok(render('study',page).includes('手动'))
  page.manageExams()
  page.changeExamTerm(event({term,kind:'手动'}))
  page.viewManual(event({i:0}))
  assert.ok(render('study',page).includes('编辑'))
  page.back()
  assert.equal(page.data.sheet, '手动添加')
  storage.set('account','123')
  page.onShow()
  assert.equal(page.data.sheet,'')
  assert.equal(page.data.exams.length,0)
  page.onUnload()
  global.wx = prev
  storage.clear()
}
async function verifySecondaryFlows() {
  storage.clear()
  storage.set('demo', true)
  const prev = global.wx
  global.wx = { ...prev, getStorageInfoSync: () => ({ keys:[...storage.keys()] }) }
  const { semester, slots } = require('../miniprogram/calendar.ts')
  const term = semester()
  const old = semester(new Date(), -1)
  const id = 'demo:' + old + ':old'
  const [course] = require('../miniprogram/enrollment.ts').catalog()
  storage.set('favorites:' + id, [course])
  storage.set('favoriteRound:' + id, {name:'往期公选课'})
  storage.set('favorites:user-123:' + old + ':old', [course])
  const legacyKey = 'favorites:demo:' + term + ':earlier'
  storage.set(legacyKey,[course])
  const enroll = pageFor('enroll')
  enroll.onLoad({})
  await settle()
  enroll.tab(event({i:0}))
  assert.equal(enroll.data.archived.length,1)
  assert.equal(enroll.data.list[0].id,course.id)
  assert.equal(enroll.data.list[0].canDrop,true)
  assert.equal(storage.has(legacyKey),false)
  assert.equal(storage.get('favorites:demo:'+term)[0].id,course.id)
  assert.ok(render('enroll',enroll).includes('历史收藏'))
  enroll.showArchive(event({i:0}))
  assert.ok(render('enroll',enroll).includes('仅供查看'))
  enroll.review()
  assert.equal(enroll.data.pending.length,0)
  assert.equal(enroll.data.detail.canDrop,false)
  enroll.close()
  const api = require('../miniprogram/enrollment.ts')
  enroll.favorites = api.catalog().slice(0,3)
  enroll.source = enroll.favorites
  enroll.apply()
  assert.deepEqual(enroll.data.favoriteCounts,[3,2,1])
  assert.ok(render('enroll',enroll).includes('全部退课'))
  enroll.filterFavorites(event({i:2}))
  assert.equal(enroll.data.list.length,1)
  enroll.reviewFavorites(event({i:2}))
  assert.equal(enroll.data.sheet,'确认退课')
  assert.equal(enroll.data.pending[0].id,course.id)
  enroll.close()
  enroll.filterFavorites(event({i:1}))
  enroll.reviewFavorites(event({i:1}))
  assert.equal(enroll.data.sheet,'确认选课')
  assert.equal(enroll.data.pending.length,2)
  enroll.close()
  enroll.filterFavorites(event({i:0}))
  const duplicate = {...course,category:3}
  enroll.source = enroll.favorites = [course,duplicate]
  enroll.apply()
  assert.deepEqual(enroll.data.favoriteCounts,[2,0,1])
  assert.equal(enroll.data.canBatch,true)
  enroll.startBatch()
  enroll.all()
  assert.equal(enroll.data.pending.length,1)
  enroll.review()
  assert.equal(enroll.data.sheet,'确认退课')
  enroll.close()
  enroll.cancel()
  enroll.choose(event({i:1}))
  enroll.starDetail()
  assert.deepEqual(enroll.favorites,[course])
  assert.equal(enroll.data.sheet,'')
  enroll.setData({preference:true})
  enroll.source = enroll.favorites = Array.from({length:4},(_,i)=>({...course,id:'new'+i}))
  enroll.apply()
  enroll.reviewFavorites(event({i:1}))
  assert.equal(enroll.data.pending.length,0)
  assert.equal(enroll.data.sheet,'')
  enroll.setData({preference:false})
  const originalOperate = api.operate
  const calls = []
  api.operate = c => new Promise((resolve, reject) => calls.push({c,resolve,reject}))
  enroll.saved = null
  enroll.load = async () => {}
  enroll.setData({pending:api.catalog().slice(1,4), sheet:'确认选课', round:{...enroll.data.round,end:'2099-01-01 00:00'}})
  const submission = enroll.submit()
  assert.equal(calls.length,3)
  calls[2].reject(Error('名额已满'))
  calls[1].resolve()
  await settle()
  assert.equal(enroll.data.completed,2)
  assert.equal(enroll.data.busy,true)
  calls[0].resolve()
  await submission
  assert.match(enroll.data.result,/成功 2 门/)
  assert.match(enroll.data.result,/名额已满/)
  assert.ok(render('enroll',enroll).includes('名额已满'))
  api.operate = async () => {}
  enroll.selected = [course]
  enroll.submitted = {[course.code+':'+course.id]:1,'other:kept':2}
  enroll.setData({pending:[course],sheet:'确认退课'})
  await enroll.submit()
  assert.deepEqual(enroll.submitted,{'other:kept':2})
  assert.deepEqual(storage.get('priorities:'+enroll.storage),{'other:kept':2})
  api.operate = originalOperate
  enroll.onUnload()
  await verifyOpening()
  await verifyCourseSearch()
  await verifyRegistrationWarnings()
  const calendar = pageFor('study')
  storage.set('dates:demo:' + old,{})
  storage.set('dates:demo:' + term,{})
  calendar.onLoad({title:'校历'})
  await settle()
  calendar.calendarMenu()
  assert.ok(render('study',calendar).includes('已保存到本机'))
  calendar.deleteCalendar(event({term}))
  assert.equal(calendar.data.prompt,null)
  calendar.deleteCalendar(event({term:old}))
  assert.ok(render('study',calendar).includes('删除校历缓存'))
  calendar.acceptPrompt()
  assert.ok(storage.has('dates:demo:' + term) && !storage.has('dates:demo:' + old))
  calendar.onUnload()
  storage.clear()
  storage.set('demo',false)
  storage.set('account','12345')
  const {rememberId} = require('../miniprogram/accounts.ts')
  rememberId('12345',true)
  rememberId('67890',true)
  const home = pageFor('index')
  home.onShow()
  home.accountMenu()
  assert.ok(render('index',home).includes('67890'))
  home.useAccount(event({id:'67890'}))
  assert.ok(route.endsWith('user=67890'))
  const login = pageFor('feature')
  login.onLoad({title:'登录',user:'67890'})
  assert.equal(login.fields.user,'67890')
  assert.ok(render('feature',login).includes('选择已保存账号'))
  login.fields.password = 'test'
  login.pickLoginId({detail:{value:1}})
  assert.equal(login.fields.password,'')
  assert.equal(login.fields.user,'12345')
  login.selectLoginTarget(event({i:0}))
  const combined = render('feature', login)
  assert.ok(combined.includes('教务系统密码') && combined.includes('第二课堂密码'))
  login.selectLoginTarget(event({i:2}))
  const second = render('feature', login)
  assert.ok(second.includes('第二课堂密码') && !second.includes('教务系统密码'))
  const activity = require('../miniprogram/activity.ts')
  const original = activity.signIn
  activity.signIn = async (user, password) => {
    assert.equal(user,'12345')
    assert.equal(password,'second-only')
    return {id:'mock',token:'offline-only'}
  }
  login.fields.activityPassword = 'second-only'
  await login.submit()
  assert.ok(activity.connected('user-12345'))
  assert.ok(!JSON.stringify([...storage.entries()]).includes('second-only'))
  activity.disconnect()
  login.onUnload()

  const academic = require('../miniprogram/academic.ts')
  const state = require('../miniprogram/state.ts')
  const originalLogin = academic.login, originalSync = state.sync
  let attempts = 0
  academic.login = async () => { attempts++ }
  state.sync = async () => {}
  activity.signIn = async () => { throw Error('请重试') }
  const both = pageFor('feature')
  try {
    both.onLoad({title:'登录',user:'67890'})
    await settle()
    both.selectLoginTarget(event({i:0}))
    both.setData({captcha:'offline',loading:false})
    Object.assign(both.fields,{password:'test-only',activityPassword:'second-only',verify:'1111'})
    await both.submit()
    assert.equal(state.account(),'67890')
    assert.equal(both.fields.password,'')
    assert.equal(both.data.retryActivity,true)
    assert.ok(render('feature',both).includes('重试第二课堂登录'))
    activity.signIn = async () => ({id:'mock',token:'offline-only'})
    await both.submit()
    assert.equal(attempts,1)
    assert.ok(activity.connected('user-67890'))
    assert.doesNotMatch(JSON.stringify([...storage.entries()]),/test-only|second-only|offline-only/)
  } finally {
    both.onUnload()
    activity.disconnect()
    academic.login = originalLogin
    state.sync = originalSync
    activity.signIn = original
  }
  home.onUnload()
  assert.equal(slots(1)[0].times.length,2)
  assert.equal(slots(0)[0].times.length,4)
  global.wx = prev
  storage.clear()
}
async function verifyCampusFlows() {
  const prev = global.wx
  const network = require('../miniprogram/campus-network.ts')
  storage.clear()
  storage.set('demo',false)
  storage.set('account','123')
  global.wx = {...prev,...require('./portal-fixture.cjs')(storage)}
  try {
    const show = title => {
      const p = pageFor('feature')
      p.onLoad({title})
      p.onShow()
      return p
    }
    const otp = show('OTP')
    await settle()
    assert.ok(render('feature',otp).includes('加密保存在本机'))
    otp.readOtp('otpauth://totp/Portal:fixture?secret=JBSWY3DPEHPK3PXP&issuer=Portal')
    otp.generate()
    await settle()
    assert.equal(otp.data.codes.length,1)
    otp.onUnload()
    const settings = show('设置')
    settings.settingsMenu(event({name:'连接方式'}))
    settings.selectSetting(event({i:2}))
    assert.equal(settings.data.connection,2)
    assert.ok(render('feature',settings).includes('登录 WebVPN'))
    const vpn = show('WebVPN')
    assert.ok(render('feature',vpn).includes('统一认证密码'))
    vpn.fields.portalPassword = 'fixture-password'
    await vpn.portalSubmit(event({}))
    assert.equal(vpn.data.auth.stage,'captcha',vpn.data.portalError)
    render('feature',vpn)
    vpn.fields.portalCode='7777'
    await vpn.portalSubmit(event({}))
    assert.ok(render('feature',vpn).includes('选择验证方式'))
    vpn.portalMethod({detail:{value:0}})
    assert.ok(render('feature',vpn).includes('选择已保存的 OTP 账户'))
    await vpn.pickPortalCode()
    assert.ok(render('feature',vpn).includes('Portal · fixture'))
    vpn.choosePortalCode(event({i:0}))
    assert.match(vpn.fields.portalCode,/^\d{6}$/)
    assert.doesNotMatch(JSON.stringify(vpn.data),/JBSWY3DPEHPK3PXP|fixture-password/)
    vpn.fields.portalCode='123456'
    await vpn.portalSubmit(event({}))
    assert.equal(network.vpnUser(),'123')
    vpn.onUnload()
    settings.onShow()
    assert.ok(render('feature',settings).includes('已连接 · 123'))
    settings.disconnectNetwork()
    settings.selectSetting(event({i:1}))
    settings.onUnload()
  } finally {
    network.disconnectVpn()
    global.wx = prev
    storage.clear()
  }
}
async function verifyElectricity() {
  const old = global.wx
  const oldWidth = width
  const { rooms } = require('../miniprogram/meter-reminders.ts')
  const { shiftDay } = require('../miniprogram/electricity.ts')
  try {
    for (width of [320, 390, 760, 1024]) {
      storage.clear()
      storage.set('demo', true)
      storage.set('prefs', { theme: width === 390 || width === 1024 ? 2 : 1 })
      const page = pageFor('electricity')
      const text = () => render('electricity', page)
      const tap = (key, value) => ({ ...event({key}), detail: {value} })
      page.onLoad({})
      page.onShow()
      await settle()
      assert.ok(text().includes('16.32 度') && text().includes('14栋 · 607'))
      assert.ok(text().includes('最近抄表') && !text().includes('一卡通'))
      page.pickRoom()
      assert.ok(text().includes('添加宿舍'))
      page.addRoom()
      assert.ok(text().includes('14607'))
      page.edit(tap('number','09507'))
      page.saveRoom()
      assert.equal(rooms().length,1)
      page.changeBuilding(tap('',7))
      page.edit(tap('number','507'))
      page.saveRoom()
      assert.equal(page.data.code,'14607')
      assert.ok(text().includes('8栋 · 507'))
      page.choose(event({code:'08507'}))
      await settle()
      assert.ok(text().includes('49.05 度'))
      page.settings()
      assert.ok(text().includes('低电量提醒'))
      page.toggle(event({key:'low'}))
      page.editThreshold()
      assert.ok(text().includes('剩余电量低于'))
      page.edit(tap('limit','60'))
      page.saveThreshold()
      page.toggle(event({key:'weekly'}))
      page.changeTime(tap('report','14:00'))
      assert.ok(text().includes('14:00'))
      assert.deepEqual(rooms().map(r => r.options.threshold),[60,20])
      page.back()
      assert.ok(text().includes('已低于 60 度'))
      page.segment(event({i:2}))
      await settle()
      assert.equal(page.data.panels[2].bars.length,30)
      assert.ok(text().includes('每日明细') && text().includes('累计用电'))
      page.scroll({detail:{scrollTop:210}})
      page.segment(event({i:0}))
      page.segment(event({i:2}))
      assert.equal(page.position,210)
      assert.equal(page.data.panels[2].known,30)
      // A cached pane can have zero height during a Skyline transition.
      let bodyHeight = 0
      page.createSelectorQuery = () => ({
        select() { return this }, boundingClientRect() { return this },
        exec(done) { done([{height: bodyHeight}]) },
      })
      page.segment(event({i:3}))
      bodyHeight = 96
      page.periodSettled({ detail: { current: 3 } })
      assert.equal(page.data.height, page.data.viewport - 3)
      page.back()
      bodyHeight = 0
      page.segment(event({i:2}))
      assert.equal(page.data.height, page.data.viewport - 3)
      bodyHeight = 2480
      page.periodSettled({ detail: { current: 2 } })
      assert.equal(page.data.height, 2480)
      page.segment(event({i:3}))
      assert.ok(text().includes('选择时间段'))
      assert.equal(page.data.from, page.data.to)
      page.changeDate(tap('from',shiftDay(page.data.today,-46)))
      page.query()
      await settle()
      assert.equal(page.data.panels[3].known,46)
      assert.equal(page.data.panels[3].bars.length,31)
      page.turn(event({page:1}))
      assert.equal(page.data.panels[3].bars.length,15)
      page.selectDay(event({day:page.data.panels[3].bars[0].day}))
      assert.ok(text().includes(page.data.marker))
      assert.ok(text().includes('日均用电'))
      await page.pull()
      assert.ok(text().includes('最近更新'))
      page.onHide()
      page.onShow()
      assert.ok(!text().includes('最近更新'))
      page.action(event({label:'更多'}))
      assert.ok(text().includes('寒暑假更新与提醒'))
      page.toggleHolidays()
      assert.equal(page.data.holidays,false)
      page.back()
      page.pickRoom()
      page.remove(event({code:'08507'}))
      assert.ok(text().includes('删除宿舍'))
      page.acceptPrompt()
      await settle()
      assert.equal(page.data.code,'14607')
      page.onUnload()
    }
    storage.clear()
    const pending = []
    global.wx = {...old, request: args => pending.push(args)}
    const p = pageFor('electricity')
    p.onLoad({})
    p.onShow()
    assert.ok(render('electricity',p).includes('选择宿舍'))
    p.pickRoom()
    p.edit({ ...event({ key:'number' }), detail: { value:'14607' } })
    p.saveRoom()
    assert.ok(p.data.loading)
    p.pickRoom()
    p.addRoom()
    p.edit({ ...event({ key:'number' }), detail: { value:'08507' } })
    p.saveRoom()
    p.choose(event({ code:'08507' }))
    pending[0].fail({errMsg:'timeout'})
    await settle()
    assert.ok(p.data.loading && !p.data.error)
    pending[1].fail({errMsg:'timeout'})
    await settle()
    assert.equal(render('electricity',p).split('重试').length, 2)
    p.onUnload()
  } finally {
    width = oldWidth
    global.wx = old
    storage.clear()
  }
}
async function verifyFirstLaunch() {
  storage.clear()
  const home = pageFor('index')
  home.onLoad()
  home.onShow()
  assert.equal(home.data.demo, false)
  assert.equal(home.data.user, '')
  assert.equal(home.data.hasSchedule, false)
  assert.ok(render('index', home).includes('登录教务系统'))
  await home.refresh()
  assert.ok(decodeURIComponent(route).includes('title=登录'))
  home.onUnload()

  const settings = pageFor('feature')
  settings.onLoad({ title: '设置' })
  assert.equal(settings.data.demo, false)
  for (const enabled of [true, false]) {
    settings.toggle(event({ k: 'demo' }))
    assert.equal(storage.get('demo'), enabled)
    const reopened = pageFor('index')
    reopened.onShow()
    assert.equal(reopened.data.demo, enabled)
    assert.equal(reopened.data.user, enabled ? '演示账号' : '')
    assert.equal(reopened.data.hasSchedule, enabled)
    reopened.onUnload()
  }
  settings.onUnload()
  storage.clear()
}
async function run() {
  await verifyFirstLaunch()
  await verifyCampusFlows()
  await verifyElectricity()
  await verifySecondaryFlows()
  verifyWideHome()
  verifyGuestExams()
  verifyTimetableTimestamp()
  for (const theme of [1, 2])
    for (width of [320, 390, 430]) {
      storage.clear()
      storage.set('demo', true)
      storage.set('prefs', { theme })
      const home = pageFor('index')
      let profileContentHeight = 690
      home.createSelectorQuery = () => ({
        select() {
          return this
        },
        boundingClientRect() {
          return this
        },
        exec(done) {
          if (done) done([{ height: 844 }, { height: profileContentHeight }])
        },
      })
      home.onShow()
      const { timetableTop, dateRowHeight, gridHeight, dockClearance } = home.data
      assert.equal(dockClearance, 34 + 16 + 64 + 16)
      assert.equal(timetableTop + dateRowHeight + gridHeight + dockClearance, 844)
      assert.equal(home.data.dark, theme === 2)
      for (const i of [1, 2, 0]) {
        home.tab(event({ i }))
        if (i === 2) {
          assert.equal(home.data.profileScrollable, false)
          profileContentHeight = 930
          home.profileLayout()
          assert.equal(home.data.profileScrollable, true)
          profileContentHeight = 844
          home.profileLayout()
          assert.equal(home.data.profileScrollable, false)
        }
        render('index', home)
        if (i === 0) verifyLocalInk('index', home, home.data.modules[0].items[0].ink)
      }
      home.tab(event({ i: 1 }))
      for (const syncVisible of [true, false]) {
        home.setData({ syncVisible, pullVisible: true, pullOffset: 54, pullMoving: true })
        render('index', home)
      }
      home.setData({ pullVisible: false, pullMoving: false })
      home.openDates()
      const selected = home.data.dateDialog.selection
      assert.ok(render('index', home).includes('选择日期'))
      const delta = home.data.dateDialog.previous ? -1 : 1
      home.monthStep(event({ n: delta }))
      const cells = home.data.dateDialog.rows
        .flat()
        .filter((c) => c.allowed && c.index !== selected)
      assert.ok(cells.length)
      home.pickDate(event({ i: cells[0].index }))
      home.confirmDate()
      assert.equal(home.data.week * 7 + home.data.day, cells[0].index)
      assert.equal(home.data.daily, false)
      home.goToDay(selected)
      home.show(event({ name: '课表设置' }))
      const menu = render('index', home)
      assert.ok(menu.includes('课表备注') && menu.indexOf('课表备注') > menu.indexOf('显示蹭课角标'))
      assert.ok(menu.indexOf('课表备注') > menu.indexOf('选课自动生成课表'))
      home.show(event({ name: '课表备注' }))
      assert.equal(home.data.sheet, '课表备注')
      render('index', home)
      assert.ok(menu.includes('切换学期') && !/课表信息|校准当前周|自定义课程/.test(menu))
      home.close()
      home.selectDay(event({ i: home.data.cards[0].day }))
      const selectedDay = home.data.slide
      for (const day of [0, 1, 69, 70, 145, 146, selectedDay]) {
        home.goToDay(day)
        const slots = home.data.timetablePages
        assert.equal(slots.find(s => s.offset === 0).index, day)
        assert.ok(slots.every(s => s.offset === s.index - day && Math.abs(s.offset) <= 1))
      }
      assert.ok(render('index', home).includes(home.data.dailyRows[0].time))
      home.detail(event({ i: home.data.dailyRows[0].index, daily: true, page: home.data.slide }))
      const lessonSheet = render('index', home)
      assert.ok(
        lessonSheet.includes(home.data.details[0].meeting) &&
          lessonSheet.includes(home.data.details[0].title),
      )
      home.editInfo(event({ i: 0 }))
      home.back()
      assert.equal(home.data.sheet, '课程详情')
      home.editInfo(event({ i: 0 }))
      assert.ok(!render('index', home).includes('恢复教务信息'))
      home.editText({ ...event({ k: 'note' }), detail: { value: '备注测试' } })
      home.saveInfo(event({}))
      assert.equal(home.data.sheet, '课程详情')
      assert.ok(render('index', home).includes('备注测试'))
      home.back()
      assert.ok(!render('index', home).includes('备注测试'))
      home.detail(event({ i: home.data.dailyRows[0].index, daily: true, page: home.data.slide }))
      assert.ok(render('index', home).includes('备注测试'))
      home.editInfo(event({ i: 0 }))
      assert.ok(render('index', home).includes('恢复教务信息'))
      home.restoreInfo()
      assert.equal(home.data.draft.note, '')
      assert.equal(home.data.sheet, '修改课程信息')
      home.saveInfo()
      assert.ok(!render('index', home).includes('备注测试'))
      home.show(event({ name: '卡片配色' }))
      const dayDialog = render('index', home)
      assert.ok(dayDialog.includes('日视图配色') && dayDialog.includes('经典（2025）'))
      assert.ok(dayDialog.includes('默认底色') && !dayDialog.includes('主题多色'))
      assert.equal(home.data.weekStyle, 4)
      assert.equal(home.data.dayStyle, 3)
      verifyLocalInk('index', home, 'paletteInk4')
      home.setStyle(event({ i: 4 }))
      assert.equal(home.data.dayStyle, 4)
      assert.equal(home.data.sheet, '')
      home.mode(event({ i: 0 }))
      home.show(event({ name: '卡片配色' }))
      const weekDialog = render('index', home)
      assert.ok(weekDialog.includes('周视图配色') && weekDialog.includes('主题多色'))
      assert.ok(!weekDialog.includes('默认底色'))
      home.setStyle(event({ i: 2 }))
      assert.deepEqual(storage.get('cardStyles'), { week: 2, day: 4 })
      home.setStyle(event({ i: 4 }))
      const savedWeek = home.data.week
      home.setData({ week: 16 })
      home.render()
      assert.ok(home.data.cards.some(c => c.color === classicFill(home.data)))
      const inactive = home.data.timetablePages.find(slot => !slot.offset).cards.find(c => !c.on)
      assert.equal(inactive.color, home.data.colors.surfaceContainerLow)
      const src = home.data.otherWeekStrokes[inactive.outline]
      const stroke = Buffer.from(src.split(',')[1], 'base64').toString()
      assert.match(stroke, /rx="12".*stroke-dasharray="4 3"/)
      assert.ok(stroke.includes(home.data.colors.outline))
      const outlines = []
      function inspectCard(node) {
        if (node.attr && node.attr.class === 'courseOutline') outlines.push(node.attr)
        for (const child of node.children || []) inspectCard(child)
      }
      inspectCard(context.$gwx('./pages/index/index.wxml')(home.data))
      assert.ok(outlines.some(o => o.src === src))
      assert.ok(outlines.some(o => o.style === 'border:1.5px solid ' + home.data.colors.surfaceVariant))
      home.setData({ week: savedWeek })
      home.render()
      home.setData({ sheet: '导出课表图片', exportStyle: 4 })
      assert.ok(render('index', home).includes('经典（2025）'))
      home.close()
      home.tab(event({ i: 2 }))
      home.accountMenu()
      assert.ok(render('index', home).includes('账号管理'))
      home.rename()
      assert.ok(render('index', home).includes('修改昵称'))
      home.editNick({ detail: { value: '自定义昵称' } })
      home.saveNick()
      assert.equal(home.data.name, '自定义昵称')
      home.rename()
      home.editNick({ detail: { value: '' } })
      home.saveNick()
      assert.notEqual(home.data.name, '自定义昵称')
      home.show(event({ name: '喜欢的颜色' }))
      home.setHex({ detail: { value: 'BAD' } })
      assert.ok(render('index', home).includes('请输入 6 位'))
      home.setHex({ detail: { value: '80112233' } })
      home.hueChange({ detail: { value: 120 } })
      assert.equal(home.data.hex, '80113311')
      home.resetColor()
      assert.ok(render('index', home).includes('恢复默认'))
      home.applyColor()
      home.tab(event({ i: 0 }))
      const entries = home.data.modules.flatMap(g => g.items.map(m => m.name))
      const moduleScreen = render('index', home)
      assert.equal(new Set(entries).size, 22)
      for (const title of entries) assert.ok(moduleScreen.includes(title), title)
      assert.ok(!moduleScreen.includes('自定义课程'))
      const secondary = ['设置', '名称替换', '登录', '等级成绩']
      // Old data migration coverage only. Never count this direct URL as a Compose entry.
      const legacyOnly = ['自定义课程']
      const titles = [...entries, ...secondary, ...legacyOnly]
      for (const title of titles) {
        open(title)
        const name = route.split('/')[2],
          page = pageFor(name)
        page.onLoad({ title: encodeURIComponent(title) })
        page.onShow()
        await settle()
        try {
          await verifySwipe(name, title, page)
          const text = render(name, page)
          if (title === '免听申请') {
            verifyLocalInk(name, page, 'applicationCard0')
            assert.equal(page.data.paged, false)
            assert.match(page.data.syncText, /^本地记录 · 上次同步 /)
            assert.ok(render(name, page).includes('上次同步'))
            page.setData({ pulling: true })
            assert.ok(!render(name, page).includes('上次同步'))
            page.setData({ pulling: false, syncText: '', syncVisible: false })
            assert.ok(text.includes('申请日期：') && text.includes('申请原因：演示免听申请'))
            assert.ok(!text.includes('DEMO-EX-0'))
            assert.deepEqual(
              page.data.exemptionOptions.map((x) => x.label),
              ['全部', '审核中', '审核通过'],
            )
            page.filterExemptions(event({ i: 1 }))
            assert.equal(page.data.list.length, 7)
            let measures = 0
            page.createSelectorQuery = () => ({
              select() { return this },
              boundingClientRect() { return this },
              exec(cb) {
                measures++
                cb([{ height: 44 }, { height: 156.5 }])
              },
            })
            page.expandExemption(event({ i: 0 }))
            assert.equal(page.data.list[0].extraHeight, 113)
            page.expandExemption(event({ i: 0 }))
            assert.equal(page.data.list[0].closing, true)
            page.expandExemption(event({ i: 0 }))
            assert.equal(page.data.list[0].closing, false)
            assert.equal(measures, 1)
            page.expandExemption(event({ i: 1 }))
            page.apply()
            assert.equal(measures, 2)
            assert.equal(page.data.list[0].extraHeight, 113)
            const expanded = render(name, page)
            assert.ok(
              expanded.includes('课程编号 DEMO-EX-0') && expanded.includes('课程编号 DEMO-EX-3'),
            )
            assert.ok(expanded.includes('2.0 学分 · 32.0 学时 · 考试'))
            page.filter({ detail: { value: 'demo-ex-3' } })
            assert.equal(page.data.list.length, 1)
            assert.equal(page.data.list[0].expanded, true)
            page.filterExemptions(event({ i: 2 }))
            assert.ok(render(name, page).includes('没有匹配的记录'))
            page.showExemptionTerms()
            assert.ok(render(name, page).includes('切换学期'))
            page.back()
            assert.equal(page.data.exemptionStatus, '审核通过')
            page.showExemptionTerms()
            page.exemptionTerm(event({ i: 2 }))
            await settle()
            assert.equal(page.data.word, '')
            assert.equal(page.data.exemptionStatus, null)
            assert.equal(page.data.list.length, 20)
            assert.ok(!page.data.list.some((x) => x.expanded))
          }
          if (title === '执行计划') {
            verifyLocalInk(name, page, 'tabInkHost0')
            assert.equal(page.data.list.length, 20)
            page.selectRecord(event({ i: 0 }))
            assert.ok(page.data.list.length > 40)
            page.filter({ detail: { value: 'DEMO1' } })
            page.choose(event({ i: 0 }))
            assert.ok(render(name, page).includes('课程编号'))
            page.close()
          }
          if (title === '毕业审核') {
            const checkAuditPull = async (lane) => {
              const version = page.version
              const currentTarget = {
                dataset: { refresh: page.data.pullReady, scrollId: 'refresh' + lane },
              }
              page.createSelectorQuery = () => ({
                select(selector) {
                  assert.equal(selector, '#refresh' + lane)
                  return this
                },
                fields(_, cb) {
                  queueMicrotask(() => cb({ top: 130, scrollTop: 0 }))
                  return this
                },
                exec() {},
              })
              if (lane) page.setData({ list: [], error: '模拟重试' })
              page.pullStart({ currentTarget, touches: [{ clientX: 110, clientY: 201 }] })
              page.pagerTransition({ detail: { dx: 3 } })
              page.pullMove({ currentTarget, touches: [{ clientX: 127, clientY: 331 }] })
              page.pagerTransition({ detail: { dx: 17 } })
              page.pagerChanged({ detail: { current: 1 - lane, source: 'touch' } })
              assert.equal(page.data.fieldIndex, lane)
              assert.equal(page.data.panDrag, false)
              page.pullEnd({ currentTarget, changedTouches: [{ clientX: 131, clientY: 385 }] })
              page.pullEnd()
              await settle()
              assert.equal(page.version, version + 1)
              assert.equal(page.data.fieldIndex, lane)
              assert.equal(page.data.error, '')
              assert.ok(page.data.list.length)
              require('../miniprogram/refresh.ts').disposeRefresh(page)
              page.setData({ pullVisible: false, pullRunning: false, pulling: false })
            }
            await checkAuditPull(0)
            assert.ok(text.includes('92.5%'))
            page.segment(event({ i: 1, k: 'fieldIndex' }))
            await settle()
            await checkAuditPull(1)
            assert.ok(render(name, page).includes('金融学辅修资格审核'))
          }
          if (title === '选课系统') {
            const cells = page.cellPalette([['1–2', '测试课', '']])
            assert.equal(cells.classicCells, true)
            assert.deepEqual(cells.cellColors[0], ['', classicFill(page.data), ''])
            assert.equal(page.data.list.length, 51)
            assert.ok(text.includes('摄影与视觉表达'))
            page.type({ detail: { value: '摄影' } })
            assert.ok(page.data.list.every((c) => c.title.includes('摄影')))
            page.tab(event({ i: 2 }))
            assert.equal(page.data.word, '')
            page.tab(event({ i: 1 }))
            assert.equal(page.data.word, '摄影')
            page.reset()
            page.run('选课说明')
            render(name, page)
            page.close()
            page.filter()
            page.flag(event({ k: 'full' }))
            render(name, page)
            page.saveFilter()
            assert.equal(page.data.list.length, 47)
            assert.ok(render(name, page).includes('只看有余位'))
            assert.ok(page.data.list[1].shortSchedule.includes('1-16周'))
            assert.ok(page.data.list[1].star && page.data.list[2].star)
            page.star(event({ i: 2 }))
            page.star(event({ i: 1 }))
            assert.equal(page.favorites.length, 0)
            page.star(event({ i: 1 }))
            page.tab(event({ i: 0 }))
            assert.equal(page.data.list[0].title, '人工智能导论')
            render(name, page)
            page.choose(event({ i: 0 }))
            render(name, page)
            page.review()
            assert.ok(render(name, page).includes('确认选课'))
            await page.submit()
            assert.equal(page.data.list[0].status, '已选')
            page.quick(event({ i: 0 }))
            assert.equal(page.data.sheet, '确认退课')
            assert.equal(page.data.batch, false)
            page.close()
            assert.equal(page.data.pending.length, 0)
            assert.equal(page.data.list[0].status, '已选')
            page.star(event({ i: 0 }))
            page.tab(event({ i: 2 }))
            assert.equal(page.data.list.length, 19)
            render(name, page)
            page.begin(event({ i: 1 }))
            page.review()
            assert.ok(render(name, page).includes('确认退课'))
            await page.submit()
            assert.equal(page.data.list.length, 18)
            page.tab(event({ i: 3 }))
            assert.ok(render(name, page).includes('摄影与视觉表达'))
            const originalRows = page.data.scheduleRows
            const first = page.selected[0], second = page.selected.find(c => c.title !== first.title)
            const sample = [['1–2', first.title + '\n教室\n\n' + second.title + '\n教室', '未匹配课程\nA102']]
            page.setData({ scheduleRows: sample, ...page.cellPalette(sample) })
            assert.equal(page.data.cellFaces[0][1].count, 2)
            assert.ok(page.data.cellClocks[0][1])
            page.showCell(event({ r: 0, col: 1 }))
            assert.equal(page.data.detail.id, first.id)
            assert.ok(render(name, page).includes(second.title))
            page.switchCell(event({ i: 1 }))
            assert.equal(page.data.detail.id, second.id)
            page.review()
            assert.equal(page.data.sheet, '确认退课')
            page.back()
            assert.equal(page.data.detail.id, second.id)
            page.close()
            page.showCell(event({ r: 0, col: 2 }))
            assert.equal(page.data.detail.canDrop, false)
            assert.ok(render(name, page).includes('A102'))
            page.close()
            page.setData({ scheduleRows: originalRows, ...page.cellPalette(originalRows) })
            page.tab(event({ i: 4 }))
            assert.ok(render(name, page).includes('本轮总学分'))
            assert.ok(page.data.credits.every((c) => c.valid && c.balance !== 'NaN'))
            page.tab(event({ i: 5 }))
            assert.equal(page.data.list[0].title, '人工智能导论')
            render(name, page)
            page.tab(event({ i: 1 }))
            page.preference()
            page.choose(event({ i: 2 }))
            page.review()
            assert.ok(render(name, page).includes('提交志愿'))
            await page.submit()
            assert.equal(page.data.list[2].status, '已提交第1志愿')
            page.tab(event({ i: 2 }))
            assert.equal(page.data.list.length, 18)
          }
          if (title === '培养方案') {
            verifyLocalInk(name, page, 'tabInkHost1')
            assert.ok(text.includes('课程教学计划'))
            page.tab(event({ i: 1 }))
            await settle()
            assert.ok(render(name, page).includes('请选择'))
            assert.deepEqual(page.data.indexes, [-1, -1, -1])
            let top = 154
            page.createSelectorQuery = () => ({
              select() { return this },
              boundingClientRect(cb) {
                cb({ top, bottom: top + 48, left: 16, right: 120, width: 104 })
                return this
              },
              exec() {},
            })
            page.menu(event({i: 2}))
            assert.equal(page.data.menuIndex, -1)
            page.menu(event({i: 0}))
            assert.equal(page.data.menuTop, top + 48)
            assert.equal(page.data.menuHeight, 4 * 48 + 16)
            assert.equal(page.data.menuOrigin, 52)
            assert.ok(render(name, page).includes(page.data.options[0][0].label))
            page.back()
            top = 660
            page.menu(event({i: 0}))
            assert.equal(page.data.menuTop + page.data.menuHeight, top)
            assert.equal(page.data.menuAbove, true)
            page.choose(event({i: 0}))
            assert.equal(page.data.options[2].length, 0)
            await page.pick({ ...event({ i: 1 }), detail: { value: '1' } })
            assert.equal(page.data.options[2][0].label, '数字媒体技术')
            await page.submit()
            assert.equal(page.data.editing, true)
            await page.pick({ ...event({ i: 2 }), detail: { value: '0' } })
            await page.submit()
            page.menu(event({i: 1}))
            page.choose(event({i: 1}))
            assert.equal(page.data.editing, false)
            page.run('左右对照')
            const contents = render(name, page)
            assert.ok(
              contents.includes('数字媒体技术专业') && contents.includes('计算机科学与技术专业'),
            )
            page.back()
            assert.equal(page.data.compare, false)
          }
          if (title === '第二课堂') {
            verifyLocalInk(name, page, 'tabInkHost2')
            assert.equal(page.data.list.length, 7)
            const category = page.data.list[0].category
            page.choose(event({ i: 0 }))
            await settle()
            assert.equal(page.data.current, 2)
            assert.ok(
              page.data.list.length > 0 && page.data.list.every((row) => row.category === category),
            )
            page.tab(event({ i: 1 }))
            await settle()
            assert.equal(page.data.list.length, 20)
            page.more()
            await settle()
            assert.equal(page.data.list.length, 40)
            page.search({ detail: { value: '工作坊' } })
            render(name, page)
            page.choose(event({ i: 0 }))
            await settle()
            assert.ok(render(name, page).includes('勤学楼 506'))
            page.back()
            page.tab(event({ i: 2 }))
            await settle()
            assert.equal(page.data.list.length, 45)
            page.choose(event({ i: 3 }))
            const expected = page.data.detail.title
            page.run('刷新')
            assert.equal(page.data.detail.title, expected)
            assert.ok(render(name, page).includes('获得时间'))
            page.back()
            page.tab(event({ i: 3 }))
            page.filter(event({ i: 2 }))
            await settle()
            assert.ok(page.data.list.every((i) => i.status === '进行中'))
            render(name, page)
          }
          if (title === '学业进度') {
            assert.ok(text.includes('模块总览') && text.includes('课程类别'))
            verifyLocalInk(name, page, 'achievement0-0')
            assert.ok(text.includes('18 / 72 学分') && text.includes('未达要求'))
            page.createSelectorQuery = () => ({
              select(id) { this.id = id; return this },
              boundingClientRect(cb) {
                cb({ height: this.id === '#progressSummary' ? 120 : 125 })
                return this
              },
              exec() {},
            })
            page.segment(event({ k: 'fieldIndex', i: 1 }))
            await settle()
            assert.ok(render(name, page).includes('辅修专业课程'))
            page.choose(event({ i: 0 }))
            const detail = render(name, page)
            verifyLocalInk(name, page, 'achievement1-0')
            assert.ok(detail.includes('还需 54 学分'))
            assert.ok(!detail.includes('待确认'))
            page.segment(event({ k: 'status', i: 2 }))
            assert.equal(page.data.progressY, 120)
            assert.equal(page.data.courses.length, 6)
            page.expandCourse(event({ i: 0 }))
            const expanded = render(name, page)
            assert.ok(expanded.includes('DEMO-0-0') && expanded.includes('免修信息') && expanded.includes('建议修读学期'))
            assert.equal(page.data.courseHeights[0], 125)
            page.expandCourse(event({i: 0}))
            assert.equal(page.data.expandedId, -1)
            verifyLocalInk(name, page, 'progressInk0')
            page.courseSearch({detail:{value:'DEMO-0-2'}})
            assert.equal(page.data.courses[0].index, 2)
            page.clearCourseSearch()
            assert.equal(page.data.courses.length, 6)
            page.back()
          }
          if (title === '学业预警') {
            assert.equal(page.data.list.length, 10)
            page.more()
            await settle()
            page.segment(event({ k: 'level', i: 1 }))
            assert.equal(page.data.list.length, 3)
            const filtered = render(name, page)
            assert.ok(filtered.includes('红色预警') && !filtered.includes('高风险'))
            assert.equal(page.data.alertRows.flat().length, 3)
            page.alertOpen()
            await settle()
            assert.ok(render(name, page).includes('已显示全部 5 条匹配预警'))
            page.alertPick(event({ i: 1 }))
            assert.equal(page.data.alertExpanded, false)
            assert.equal(page.data.list.length, 5)
            page.segment(event({ k: 'level', i: 2 }))
            assert.equal(page.data.list.length, 9)
            page.alertReload()
            await settle()
            assert.equal(page.data.alertRefresh, false)
            assert.equal(page.data.page, 1)
          }
          if (title === '成绩') {
            assert.ok(text.includes('课程成绩'))
            assert.ok(page.data.groups.length)
            verifyLocalInk(name, page, 'gradeInk0')
            const scroll = y => page.resultScroll({ currentTarget: { dataset: { lane: 0 } }, detail: { scrollTop: y } })
            scroll(120)
            assert.equal(page.data.resultTop[0], false)
            scroll(90)
            assert.equal(page.data.resultTop[0], true)
            scroll(0)
            assert.equal(page.data.resultTop[0], false)
            verifyLayerInk(name, page, 'page', true)
            page.view(event({ i: 0 }))
            render(name, page)
            const gradeLayer = page.data.sheet
            assert.equal(gradeLayer, '成绩详情')
            const details = render(name, page)
            assert.ok(details.includes('历史成绩') && details.includes('课程信息') && details.includes('实验成绩'))
            page.toggleAttempt(event({ i: 1 }))
            assert.equal(page.data.attempts[1].expanded, true)
            render(name, page)
            verifyLayerInk(name, page, 'page', false)
            verifyLayerInk(name, page, gradeLayer, true)
            page.close()
            verifyLayerInk(name, page, gradeLayer, false)
            page.changeLevel(event({ i: 1 }))
            await settle()
            assert.equal(page.data.levels.length, 18)
            verifyLocalInk(name, page, 'levelInk0')
            render(name, page)
          }
          if (title === '考试安排') {
            assert.equal(page.data.exams.length, 24)
            page.view(event({ i: 0 }))
            render(name, page)
            page.close()
            page.run('添加考试')
            render(name, page)
            page.close()
          }
          if (title === '全校课表') {
            assert.equal(page.data.matchCount, 163)
            assert.equal(page.schoolGroups.length, new Set(page.source.map((r) => r.title)).size)
            page.schoolMore()
            assert.ok(render(name, page).includes('切换学期'))
            page.schoolAction(event({ label: '切换学期' }))
            page.schoolAction(event({ label: '管理本地课表' }))
            assert.ok(render(name, page).includes('本地课表数据'))
            page.back()
            assert.equal(page.data.sheet, '切换学期')
            page.back()
            assert.equal(page.data.rows.length, 40)
            page.more()
            assert.equal(page.data.rows.length, Math.min(80, page.matches.length))
            assert.equal(page.schoolGroups.flatMap((g) => g.entries).length, 163)
            render(name, page)
            page.type({ detail: { value: '无此课' } })
            assert.equal(page.data.rows.length, 0)
            page.reset()
            page.run('筛选')
            page.pickSchool({ ...event({ k: 'teacher' }), detail: { value: 1 } })
            assert.ok(page.data.draft.teacher)
            page.clearDraft()
            assert.equal(page.data.draft.teacher, '')
            render(name, page)
            page.close()
            page.run('筛选')
            page.toggleSchoolOption(event({ k: 'period', i: 2 }))
            page.saveDraft()
            assert.ok(render(name, page).includes('3-4 节'))
            assert.ok(
              page.schoolGroups
                .flatMap((g) => g.entries)
                .every((r) => r.meeting.sections.some((n) => n === 3 || n === 4)),
            )
            page.clearSchool()
            const firstFree = page.data.rows.findIndex((r) => r.available)
            const originalSchool = page.source
            const meeting = {
              ...page.schoolGroups[firstFree].entries[0].meeting,
              title: '测试课程',
            }
            const { meetingRow } = require('../miniprogram/school.ts')
            page.source = [
              meetingRow({ ...meeting, clazz: '一班' }),
              meetingRow({ ...meeting, clazz: '二班' }),
              meetingRow({ ...meeting, teacher: '另一教师', clazz: '三班' }),
            ]
            page.apply()
            assert.equal(page.data.rows.length, 1)
            page.view(event({ i: 0 }))
            assert.equal(page.data.schoolSessions.length, 2)
            assert.ok(!render(name, page).includes('一班'))
            page.expandSchoolSession(event({ i: 0 }))
            assert.ok(render(name, page).includes('二班'))
            page.reviewGroup(event({ remove: false }))
            page.back()
            assert.equal(page.data.sheet, '全校课程详情')
            page.back()
            page.source = originalSchool
            page.apply()
            page.holdSchool(event({ i: firstFree }))
            assert.ok(page.data.addCount > 0)
            page.view(event({ i: firstFree }))
            assert.ok(render(name, page).includes('选择课次'))
            page.back()
            page.reviewBatch(event({ remove: false }))
            assert.ok(render(name, page).includes('批量蹭课'))
            page.back()
            page.back()
            assert.equal(page.data.schoolBatch, false)
            assert.ok(firstFree >= 0)
            page.view(event({ i: firstFree }))
            render(name, page)
            page.audit()
            assert.equal(require('../miniprogram/state.ts').lessons(page.data.term).length, 11)
            page.toggleAudited()
            assert.equal(page.data.matchCount, 1)
            page.view(event({ i: 0 }))
            page.audit()
            assert.equal(page.data.prompt.title, '移除蹭课')
            page.acceptPrompt()
            assert.equal(page.data.matchCount, 0)
          }
          if (title === '校历') {
            assert.ok(text.includes('周次') && page.data.calendar.length >= 18)
            page.setData({ error: '刷新失败' })
            const cached = render(name, page)
            assert.ok(cached.includes('刷新失败') && cached.includes(page.data.calendar[0].month))
          }
          if (title === '设置') {
            let anchorTop = 260
            page.createSelectorQuery = () => ({
              select(selector) {
                assert.equal(selector, '#languageAnchor')
                return this
              },
              boundingClientRect(cb) {
                cb({ right: width - 32, top: anchorTop, bottom: anchorTop + 24 })
                return this
              },
              exec() {},
            })
            const languageMenu = () => page.settingsMenu(event({ name: '语言' }))
            languageMenu()
            assert.equal(page.data.sheet, '')
            assert.equal(page.data.languageMenu.above, false)
            assert.equal(page.data.languageMenu.top, anchorTop + 24)
            assert.equal(page.data.languageMenu.left + 136, width - 32)
            assert.ok(render(name, page).includes('繁體中文'))
            page.back('native')
            assert.equal(page.data.languageMenu, null)
            anchorTop = 721
            languageMenu()
            assert.equal(page.data.languageMenu.above, true)
            assert.equal(page.data.languageMenu.top + page.data.languageMenu.height, anchorTop)
            page.dismissLanguage()
            assert.equal(page.data.languageMenu, null)
            languageMenu()
            page.selectSetting(event({ i: 2 }))
            assert.equal(page.data.language, 2)
            assert.equal(page.data.labels['设置'], 'Settings')
            assert.equal(page.data.languageMenu, null)
            languageMenu()
            page.selectSetting(event({ i: 0 }))
            for (const host of ['themeInk1', 'projectInk', 'languageInk', 'weekInk', 'connectionInk', 'renameInk', 'demoInk'])
              verifyLocalInk(name, page, host)
            page.settingsMenu(event({ name: '连接方式' }))
            verifyLocalInk(name, page, 'connectionInk')
            verifyLocalInk(name, page, 'connectionChoice1')
            verifyLayerInk(name, page, 'page', false)
            verifyLayerInk(name, page, '连接方式', true)
            assert.ok(render(name, page).includes('WebVPN'))
            page.selectSetting(event({ i: 1 }))
            assert.equal(page.data.sheet, '连接方式')
            assert.equal(page.data.connection, 1)
            page.selectSetting(event({ i: 0 }))
            page.back()
            assert.equal(page.data.sheet, '')
            page.openWeek()
            render(name, page)
            page.close()
          }
          if (title === '校园地图') {
            page.mapGroup(event({ name: '教学楼' }))
            assert.ok(page.data.mapRows.length > 1)
            page.mapPick(event({ i: 0 }))
            assert.ok(page.data.scene.pins.some((pin) => pin.active))
            assert.ok(render(name, page).includes('全图'))
            page.mapZoom(event({ factor: 0 }))
            assert.equal(page.data.scene.zoom, 1)
            page.setCampus(event({ i: 1 }))
            await settle()
            assert.equal(page.data.category, '全部')
            render(name, page)
          }
          if (title === '紧急电话') {
            const grid = page.data.contactGrid
            assert.equal(grid.inset * 2 + grid.width, width)
            assert.ok(grid.inset >= 16)
            page.setCampus(event({ i: 1 }))
            assert.ok(render(name, page).includes('0757-87828110'))
          }
          if (title === '四六级') {
            assert.equal(page.data.cetGrid.columns, 1)
            assert.equal(page.data.cetGrid.width, width - 32)
            assert.ok(text.includes('通知原文') && !text.includes('考试服务'))
            page.setData({ cetNote: '' })
            page.showCetNote()
            assert.equal(page.data.sheet, '')
            page.setData({ cetNote: '提醒示例' })
            page.showCetNote()
            assert.ok(render(name, page).includes('考试提醒'))
            page.close()
          }
          if (title === '图书馆') {
            assert.equal(page.data.placeholder, '搜索馆藏')
            assert.ok(text.includes('输入书名、作者或 ISBN'))
            const initial = page.version
            page.filter({ detail: { value: '   ' } })
            page.search()
            assert.equal(page.data.librarySubmitted, false)
            assert.equal(page.data.libraryReady, false)
            page.filter({ detail: { value: '示例' } })
            page.segment(event({ k: 'fieldIndex', i: 1 }))
            assert.equal(page.version, initial + 1)
            assert.equal(page.data.librarySubmitted, false)
            const draft = render(name, page)
            assert.ok(!draft.includes('输入书名') && !draft.includes('没有找到匹配'))
            page.search()
            page.reset()
            await settle()
            assert.equal(page.data.list.length, 0)
            assert.ok(render(name, page).includes('输入书名'))
            page.filter({ detail: { value: '示例' } })
            page.search()
            await settle()
            assert.ok(render(name, page).includes('0 册可借'))
            const previous = page.version
            page.segment(event({ k: 'fieldIndex', i: 1 }))
            assert.equal(page.version, previous)
            page.segment(event({ k: 'fieldIndex', i: 0 }))
            await settle()
            assert.equal(page.version, previous + 1)
            page.filter({ detail: { value: '未提交的关键词' } })
            page.setData({ hasMore: true })
            page.more()
            await settle()
            assert.equal(page.submittedWord, '示例')
            page.choose(event({ i: 0 }))
            await settle()
            const detail = render(name, page)
            assert.ok(detail.includes('QA42'))
            assert.ok(detail.includes('纸本馆藏'))
            assert.ok(detail.includes('内容简介') && detail.includes('摘要'))
            page.back()
            assert.ok(render(name, page).includes('示例馆藏'))
          }
          if (title === '自定义课程') {
            page.editCourse()
            assert.ok(render(name, page).includes('保存'))
            page.editLessonField({ ...event({ k: 'course' }), detail: { value: '演示新增' } })
            page.save()
            await settle()
            assert.ok(render(name, page).includes('演示新增'))
            page.choose(event({ i: 0 }))
            assert.ok(render(name, page).includes('编辑课程'))
            page.close()
            wx.setStorageSync('added:' + require('../miniprogram/state.ts').key(page.data.term), [])
          }
          if (title === 'OTP') {
            assert.deepEqual(page.data.codes.map(c => c.issuer), ['GitHub', 'Google', 'Microsoft'])
            page.allOtp()
            page.deleteSelected()
            page.acceptPrompt()
            assert.equal(page.data.codes.length, 0)
            page.action(event({ label: '添加账户' }))
            render(name, page)
            page.back()
            assert.equal(page.data.otpForm, false)
            page.readOtp('otpauth://totp/Test:example?secret=JBSWY3DPEHPK3PXP&issuer=Test')
            assert.ok(!JSON.stringify(page.data).includes('JBSWY3DPEHPK3PXP'))
            page.generate()
            assert.equal(page.data.codes.length, 1)
            assert.equal(page.data.codes[0].display.replace(' ', ''), page.data.codes[0].code)
            page.otpMenu(event({ i: 0 }))
            assert.ok(render(name, page).includes('编辑账户'))
            page.editOtp(event({ i: 0 }))
            assert.ok(render(name, page).includes('编辑 OTP 账户'))
            page.otpField({ ...event({ k: 'issuer' }), detail: { value: 'NewIssuer' } })
            page.generate()
            assert.equal(page.data.codes.length, 1)
            assert.ok(render(name, page).includes('NewIssuer'))
            page.selectOtp(event({ i: 0 }))
            assert.ok(render(name, page).includes('全选'))
            page.deleteSelected()
            assert.ok(render(name, page).includes('删除全部账户'))
            page.back()
            assert.equal(page.data.codes.length, 1)
            page.deleteSelected()
            page.acceptPrompt()
            assert.equal(page.data.codes.length, 0)
            page.back()
          }
          if (title === '设置') {
            const settingsText = render(name, page)
            assert.ok(settingsText.includes('https://github.com/pompose/Pomegranate'))
            assert.ok(!settingsText.includes('版本列表'))
            page.openProject()
            assert.equal(route, '/pages/github/github')
            assert.ok(!page.data.sheet)
            const github = pageFor('github')
            assert.equal(github.data.projectUrl, page.data.projectUrl)
            github.loadFailed()
            assert.equal(github.data.failed, true)
            github.retry()
            assert.equal(github.data.failed, false)
          }
          if (title === '名称替换') {
            page.showBuiltins()
            assert.ok(render(name, page).includes('乐学楼'))
            page.close()
            page.ruleTab(event({ i: 1 }))
            page.toggleBuiltins()
            page.action(event({ label: '新增规则' }))
            assert.ok(render(name, page).includes('添加替换规则'))
            const ruleInput = (k, value) => page.ruleInput({ ...event({ k }), detail: { value } })
            assert.equal(page.data.ruleReady, false)
            ruleInput('source', '测试课程')
            ruleInput('target', '测试')
            page.saveRule()
            page.action(event({ label: '新增规则' }))
            ruleInput('source', '测试课程')
            ruleInput('target', '重复')
            page.saveRule()
            assert.ok(render(name, page).includes('已有相同'))
            page.close()
            page.editRule(event({ i: 0 }))
            assert.ok(render(name, page).includes('编辑替换规则'))
            ruleInput('target', '新名')
            page.saveRule()
            page.toggleRules(event({ i: 0 }))
            assert.equal(page.data.rules[0].enabled, false)
            page.selectRule(event({ i: 0 }))
            page.selectAllRules()
            assert.equal(page.data.ruleSelecting, true)
            assert.equal(page.data.selection.length, 0)
            page.selectAllRules()
            page.confirmRemoveRules()
            assert.ok(render(name, page).includes('删除 1 条'))
            page.back()
            assert.equal(page.data.rules.length, 1)
            page.confirmRemoveRules()
            page.acceptPrompt()
            page.acceptPrompt()
            assert.equal(page.data.rules.length, 0)
            page.toggleBuiltins()
            page.ruleTab(event({ i: 0 }))
            assert.equal(page.data.builtin, true)
          }
          if (title === '常用网站') {
            page.siteInfo(event({ i: 1 }))
            assert.ok(render(name, page).includes('进入小程序的图书馆'))
            page.close()
          }
          if (title === '教师信息') {
            assert.ok(text.includes('demo-teacher-1'))
            page.choose(event({ i: 0 }))
            assert.ok(render(name, page).includes('近四学期主讲课程'))
            assert.equal(page.data.recent.length, 24)
            page.close()
          }
          if (title === '教学通知') {
            const original = page.data.list[0].url
            page.openOriginal(event({ value: original }))
            assert.equal(route, '/pages/web/web?url=' + encodeURIComponent(original))
            assert.equal(page.data.notice, null)
            const web = pageFor('web')
            web.onLoad({ url: encodeURIComponent(original) })
            assert.equal(web.data.url, original)
            page.teacherScroll({detail: {scrollTop: 480}})
            page.choose(event({ i: 0 }))
            await settle()
            const article = render(name, page)
            assert.ok(article.includes('测试正文') && article.includes('试卷附件'))
            assert.doesNotMatch(article, /复制原文链接|复制正文|打开附件/)
            page.back()
            assert.equal(page.data.teacherListY, 480)
            assert.ok(render(name, page).includes('教务处通知'))
            page.filter({ detail: { value: '第二页命中' } })
            assert.ok(page.data.noticePending)
            await new Promise((resolve) => setTimeout(resolve, 400))
            assert.ok(render(name, page).includes('第二页命中'))
            page.reset()
            assert.equal(page.data.list.length, 2)
            page.filter({ detail: { value: '2026-11-01' } })
            assert.equal(page.data.list.length, 1)
            page.filter({ detail: { value: '取消自动搜索' } })
            page.reset()
            assert.equal(page.data.noticePending, false)
          }
          page.back()
          assert.equal(route, 'back')
        } finally {
          page.onUnload()
        }
      }
    }
  console.log(count + ' offline WXML states passed')
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})

async function verifyOpening() {
  const academic = require('../miniprogram/academic.ts')
  const previousRequest = academic.request
  const waiting = pageFor('enroll')
  const clock = Date.now
  let now = Date.parse('2026-12-21T00:59:00Z')
  const paths = []
  try {
    Date.now = () => now
    storage.set('demo',false)
    storage.set('account','fixture')
    academic.request = async path => {
      paths.push(path)
      if (!path.includes('xklc_list')) return '选课系统'
      const link = paths.length === 1 ? '' : '<a href="xsxk_index?jx0502zbid=round">进入</a>'
      return '<tr><td>2026-2027-1</td><td>第二轮</td><td>2026-12-21 09:00</td><td>2026-12-25 16:00</td><td></td><td></td><td>'+link+'</td></tr>'
    }
    waiting.load = async () => {}
    waiting.onLoad({})
    await settle()
    assert.ok(render('enroll',waiting).includes('00:01:00'))
    waiting.onHide()
    now += 60000
    waiting.onShow()
    await settle()
    assert.equal(waiting.data.round.id,'round')
    assert.equal(paths.length,3)
    let release
    academic.request = () => new Promise(resolve => { release = resolve })
    const inFlight = waiting.start()
    waiting.onHide()
    release('<table id="tbKxkc"></table>')
    await inFlight
    assert.equal(waiting.data.round,null)
    assert.equal(waiting.data.loading,false)
    academic.request = async () => '<table id="tbKxkc"></table>'
    waiting.onShow()
    await settle()
    assert.equal(waiting.data.countdown,'00:00:15')
  } finally {
    waiting.onUnload()
    Date.now = clock
    academic.request = previousRequest
    storage.set('demo',true)
    storage.delete('account')
  }
}

async function verifyCourseSearch() {
  const academic = require('../miniprogram/academic.ts')
  const previous = academic.request
  const page = pageFor('enroll')
  const calls = []
  try {
    storage.set('demo', false)
    storage.set('account', 'fixture')
    page.identity = 'user-fixture'
    page.setData({ round:{id:'r',term:'T',end:'2099-01-01 00:00'}, category:0, word:'高数' })
    academic.request = async (path, form) => {
      if (path.includes('comeXkjglb')) return '<tr>' + '<th>标题</th>'.repeat(8) + '</tr>'
      calls.push(path)
      const start = Number(form.iDisplayStart)
      const row = {jx0404id:String(start), kcmc:start === 60 ? '高等数学' : '英语', kch:'a', sfkfxk:1, xf:2}
      return JSON.stringify({aaData:[row],iTotalDisplayRecords:61})
    }
    await page.load()
    assert.ok(render('enroll',page).includes('继续查找'))
    assert.ok(JSON.stringify(context.$gwx('./pages/enroll/enroll.wxml')(page.data)).includes('partialSearch'))
    await page.load(true)
    assert.equal(page.data.list[0].title,'高等数学')
    page.type({detail:{value:'英语'}})
    assert.equal(page.data.list.length,0)
    assert.equal(page.data.hasMore,false)
    page.search()
    await settle()
    assert.equal(page.data.list.length,2)
    assert.equal(calls.length,3)
    page.setData({category:2, word:'李', filters:{...page.data.filters,teacher:'旧条件'}})
    page.switchSearch()
    await settle()
    assert.match(calls[3],/kcxx=&skls=%25E6%259D%258E&/)
    assert.equal(page.data.list.length,1)
    assert.ok(render('enroll',page).includes('教师 ⇄'))
    const originalSearch = academic.request
    academic.request = path => originalSearch(path,{iDisplayStart:'0'})
    await page.load(true)
    assert.equal(page.data.hasMore,false)
    page.setData({category:1,word:'不存在'})
    await page.load()
    assert.equal(page.data.hasMore,true)
    await page.load(true)
    assert.equal(page.data.hasMore,false)
  } finally {
    page.onUnload()
    academic.request = previous
    storage.set('demo', true)
    storage.delete('account')
    storage.delete('selectedLessons:user-fixture:T')
  }
}

async function verifyRegistrationWarnings() {
  const academic = require('../miniprogram/academic.ts')
  const previous = academic.request
  const page = pageFor('enroll')
  const calls = []
  try {
    storage.set('demo', false)
    storage.set('account', 'fixture')
    page.identity = 'user-fixture'
    page.storage = 'user-fixture:T:r'
    page.setData({round:{id:'r',term:'T',end:'2099-01-01 00:00'}})
    academic.request = async path => {
      if (path.includes('comeXkjglb')) return '<tr>' + '<th>标题</th>'.repeat(8) + '</tr>'
      if (path.includes('xkOper?')) {
        calls.push(path)
        return JSON.stringify({success:false,message:'教务系统拒绝'})
      }
      const row = {kcmc:'音乐鉴赏', kch:'a', sfkfxk:0, xf:2, syrs:0}
      return JSON.stringify({aaData:[
        {...row, jx0404id:'full'},
        {...row, jx0404id:'conflict', syrs:4, ctsm:'与数学课冲突'},
        {...row, jx0404id:'deleted', isdel:1},
        {...row, jx0404id:'selected', sfYx:1},
      ]})
    }
    await page.load()
    assert.deepEqual(page.data.list.map(c => c.canRegister),[true,true,false,false])
    assert.ok(render('enroll',page).includes('名额已满'))
    page.quick(event({i:0}))
    assert.equal(page.data.sheet,'确认选课')
    page.close()
    page.choose(event({i:1}))
    page.review()
    assert.equal(page.data.sheet,'确认选课')
    assert.ok(render('enroll',page).includes('与数学课冲突'))
    page.close()
    page.favorites = page.source.slice(0,3)
    page.tab(event({i:0}))
    await settle()
    assert.deepEqual(page.data.favoriteCounts,[3,2,0])
    page.begin(event({i:1}))
    assert.equal(page.data.pending[0].id,'conflict')
    page.all()
    assert.equal(page.data.pending.length,2)
    page.cancel()
    page.setData({preference:true})
    page.reviewFavorites(event({i:1}))
    assert.equal(page.data.sheet,'提交志愿')
    assert.equal(calls.length,0)
    await page.submit()
    assert.equal(calls.length,2)
    assert.match(calls[0],/jx0404id=full&xkzy=1/)
    assert.match(calls[1],/jx0404id=conflict&xkzy=2/)
    assert.match(page.data.operationError,/教务系统拒绝/)
  } finally {
    page.onUnload()
    academic.request = previous
    storage.set('demo',true)
    storage.delete('account')
    storage.delete('selectedLessons:user-fixture:T')
  }
}
