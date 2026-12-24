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
const { layout, semester, active, slots } = require('../miniprogram/calendar.ts')
const { courses } = require('../miniprogram/fixtures.ts')
const { timetable, records } = require('../miniprogram/academic.ts')
const { totp } = require('../miniprogram/otp.ts')
const { samples } = require('../miniprogram/data.ts')
test('学期边界', () => {
  for (const [m, d, t] of [
    [1, 19, '2025-2026-1'],
    [1, 20, '2025-2026-2'],
    [7, 19, '2025-2026-2'],
    [7, 20, '2026-2027-1'],
  ])
    assert.equal(semester(new Date(2026, m - 1, d)), t)
})
test('单双周与两校区作息', () => {
  assert.equal(active('1-17周(单)', 16), false)
  assert.equal(active('1-8周,10-16周', 9), false)
  assert.equal(slots(1)[0].times[0], '08:30')
  assert.equal(slots(0)[5].times[3], '22:10')
  const shown = layout(courses, 16, 0, true, true)
  assert.equal(shown.length, 8)
  assert.equal(shown.find((c) => c.day === 2).title, '计算机网络')
})
test('跨行去重、连堂节次、教室与星期', () => {
  const cell =
    '<td><div class="kbcontent">实验课<br><span><font title="周次(节次)">1-8(周)</font></span>[01-02-03-04]节<br><font title="教室">实验室</font></div></td>'
  const tr = '<tr><th>上午</th><td></td>' + cell + '<td></td>'.repeat(5) + '</tr>'
  const items = timetable('<table id="kbtable">' + tr + tr + '</table>')
  assert.equal(items.length, 1)
  assert.deepEqual(items[0], {
    title: '实验课',
    weeks: '1-8(周)',
    day: 1,
    room: '实验室',
    teacher: '',
    sections: [1, 2, 3, 4],
  })
  assert.throws(() => timetable('登录失败'))
})
test('重叠课程保留露出的节次', () => {
  const c = { ...courses[0], sections: [1, 2, 3] }
  const result = layout(
    [
      c,
      { ...c, sections: [1, 2], weeks: '2-18周(双)' },
      { ...c, sections: [3, 4], weeks: '1-17周(单)' },
    ],
    16,
    0,
    true,
    false,
  )
  assert.deepEqual(
    result.map((x) => [x.from, x.to, x.matches]),
    [
      [1, 3, [0, 1, 2]],
      [4, 4, [2]],
    ],
  )
})
test('成绩与考试列', () => {
  const table = (cells) =>
    '<table id="dataList"><tr><th>序号</th></tr><tr>' +
    cells.map((v) => '<td>' + v + '</td>').join('') +
    '</tr></table>'
  assert.equal(
    records(table([1, '2026-2027-1', '001', '高数', 90, 80, 88, 87, 3]), '成绩')[0].value,
    '87',
  )
  assert.equal(
    records(
      table([1, '001', '高数', '2026-06-02 09:00~2026-06-02 11:00', '广州校区', '101']),
      '考试安排',
    )[0].title,
    '高数',
  )
  assert.equal(samples('成绩', '2026-2027-1').length, 65)
})
test('RFC 6238 SHA-1', () => {
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
  assert.equal(totp(secret, 8, 30, 59), '94287082')
  assert.equal(totp(secret, 8, 30, 1111111109), '07081804')
})

const { timetableToolbar } = require('../miniprogram/navigation.ts')
const { bars, moduleGrid } = require('../miniprogram/state.ts')
test('模块卡片按 Compose 的可用宽度排列', () => {
  for (const [width, count] of [
    [320, 3],
    [346, 4],
    [360, 4],
    [375, 4],
    [390, 4],
    [400, 4],
    [430, 4],
  ]) {
    const grid = moduleGrid(width)
    assert.equal(grid.count, count)
    assert.ok(grid.tile >= 76)
    assert.ok(grid.tile * count + grid.gap * (count - 1) + grid.side * 2 <= width + 0.01)
  }
  for (let width = 300; width <= 1024; width++) {
    const { tile, gap, count, side } = moduleGrid(width)
    assert.ok(tile * count + gap * (count - 1) + side * 2 <= width + 0.01)
  }
})
test('状态栏、微信胶囊、安全区与窄屏按钮', () => {
  for (const [width, status, offset, capWidth] of [
    [320, 20, 6, 96],
    [360, 28, 7, 95],
    [375, 44, 4, 94],
    [390, 47, 4, 94],
    [430, 59, 4, 99],
  ]) {
    const cap = {
      left: width - capWidth,
      top: status + offset,
      height: 32,
      bottom: status + offset + 32,
    }
    const b = bars(width, 844, status, 34, cap)
    assert.ok(b.top >= cap.bottom)
    assert.equal(b.capTop + b.capHeight / 2, cap.top + 16)
    assert.equal(b.barTop + 20, cap.top + 16)
    assert.ok(48 + 4 * 22 + b.actionSlots * b.actionWidth <= b.barSpace)
    assert.ok(48 + 100 + 4 * b.batchTitleSize <= b.barSpace)
    assert.ok(width - b.capWidth <= cap.left - 8)
    const { buttonWidth, titleWidth, toggleWidth } = timetableToolbar(b.barSpace)
    assert.ok(3 * buttonWidth + titleWidth + toggleWidth <= b.barSpace - 4)
    assert.ok(16 + 4 * 16 + 42 <= width - b.capWidth)
    assert.equal(b.bottom, 34)
  }
  const empty = bars(375, 812, 44, 34, { top: 0, left: 0, height: 0, bottom: 0 })
  assert.equal(empty.top, 88)
  assert.equal(empty.capWidth, 104)
})
test('课表单行工具栏在胶囊左侧连续伸展，跨越旧分界点时按钮不会突然缩小', () => {
  let previous = timetableToolbar(210)
  for (let room = 210; room <= 440; room += 0.5) {
    const current = timetableToolbar(room)
    const { titleWidth, toggleWidth, buttonWidth, buttonIcon } = current
    assert.ok(buttonWidth >= previous.buttonWidth - 1e-6)
    assert.ok(toggleWidth >= previous.toggleWidth && titleWidth >= previous.titleWidth)
    assert.ok(3 * buttonWidth + titleWidth + toggleWidth + 6 <= room + 1e-6)
    assert.equal(buttonIcon, 24)
    assert.ok(buttonWidth >= 29)
    if (room >= 244) assert.ok(buttonWidth >= 33)
    if (room >= 284) assert.equal(toggleWidth, 84)
    previous = current
  }
})
test('22 个模块入口和 Material 图标资源完整', () => {
  const fs = require('node:fs')
  let page
  global.wx = {
    arrayBufferToBase64: b => Buffer.from(b).toString("base64"),
    getWindowInfo: () => ({
      windowWidth: 390,
      windowHeight: 844,
      screenHeight: 844,
      statusBarHeight: 47,
    }),
    getMenuButtonBoundingClientRect: () => ({ left: 296, top: 51, height: 32, bottom: 83 }),
    getStorageSync: key => key === 'demo' ? true : '',
  }
  global.Page = (config) => {
    page = config
  }
  try {
    require('../miniprogram/pages/index/index.ts')
    page.setData = (patch) => Object.assign(page.data, patch)
    page.onShow()
    page.tab({ currentTarget: { dataset: { i: 0 } } })
    assert.equal(page.data.tab, 0)
    assert.equal(page.data.grid.count, 4)
    const modules = page.data.modules.flatMap((s) => s.items)
    assert.equal(new Set(modules.map((x) => x.name)).size, 22)
    for (const m of modules) {
      for (const file of [m.icon, 'shape' + m.shape]) {
        assert.ok(fs.existsSync(__dirname + '/../miniprogram/assets/' + file + '.svg'), file)
      }
    }
    page.tab({ currentTarget: { dataset: { i: 1 } } })
    assert.equal(page.data.tab, 1)
    assert.ok(page.data.cards.length)
  } finally {
    delete global.wx
    delete global.Page
  }
})

const {
  grades,
  failed,
  gradeTerms,
  exams,
  examRange,
  countdown,
  calendarGrid,
  demoDates,
  calendarRange,
  iso,
  localDate,
} = require('../miniprogram/study.ts')
const { meetingKey, schoolFilter, emptyFilters } = require('../miniprogram/school.ts')
const { toolbar } = require('../miniprogram/navigation.ts')
const {
  contactList,
  filterNotices,
  siteGroups,
  noticeText,
  cetRows,
} = require('../miniprogram/campus.ts')
const { notices } = require('../miniprogram/academic.ts')
const { parseOtp } = require('../miniprogram/otp.ts')
test('成绩先分组后筛选，重修保留历史且以最新记录判定', () => {
  const rows = samples('成绩', semester())
  assert.equal(gradeTerms(rows).length, 3)
  const groups = grades(rows, '', '', false)
  assert.equal(groups.length, 60)
  const item = grades(rows, semester(new Date(), -1), '54', false).find((g) => g.id === 'DEMO1')
  assert.deepEqual(
    item.attempts.map((a) => a.value),
    ['54', '57', '76'],
  )
  assert.equal(item.failed, false)
  assert.deepEqual(
    grades(rows, '', '', true)
      .map((i) => i.id)
      .sort(),
    ['DEMO10', 'DEMO23', 'DEMO6'],
  )
  assert.equal(failed({ value: '58分' }), true)
  assert.equal(failed({ value: '', grade: { note: '缺考' } }), true)
  assert.equal(failed({ value: '30', grade: { mark: '缓考' } }), false)
  assert.equal(failed({ value: '及格' }), false)
})
test('考试按北京时间分界，已结束倒序，支持考场、日期和编号搜索', () => {
  const rows = samples('考试安排', semester())
  const now = Date.now()
  assert.equal(exams(rows, 1, '', now).length, 24)
  const ended = exams(rows, 2, '', now)
  assert.equal(ended.length, 12)
  assert.ok(ended[0].start > ended[1].start)
  assert.equal(exams(rows, 1, '博学楼', now).filter((r) => r.featured).length, 1)
  assert.equal(exams(rows, 1, 'demo24', now).length, 1)
  assert.equal(countdown(60001, 180000, 0), '2分钟后开考')
  assert.equal(countdown(60000, 180000, 60000), '2分钟后结束')
  assert.equal(countdown(60000, 180000, 180000), '已结束')
  assert.deepEqual(examRange('2026-12-21 09:00～2026-12-21 11:00'), {
    date: '2026-12-21',
    from: '09:00',
    to: '11:00',
  })
  const r = {
    title: '试验课',
    exam: {
      id: 'test',
      date: '2026-12-20',
      from: '08:00',
      to: '09:00',
      room: '101',
      campus: '广州校区',
    },
  }
  assert.equal(exams([r], 1, '', Date.UTC(2026, 11, 20, 0))[0].remaining, '1小时后结束')
})
test('校历第一周按最近的周一计算，首尾保留空单元格', () => {
  const range = demoDates('2026-2027-1')
  assert.equal(range.first, '2026-09-06')
  const grid = calendarGrid(range, '2026-09-07')
  assert.equal(grid[0].week, 0)
  assert.equal(grid[0].days[5].day, '')
  assert.equal(grid[1].highlight, true)
  assert.equal(grid.flatMap((r) => r.days).filter((d) => d.day).length, 126)
  assert.equal(iso(localDate('2026-01-02')), '2026-01-02')
  assert.deepEqual(
    calendarRange(
      '<table id="kbtable"><td title="2026年9月6日"></td><td title="2027年01月09日"></td></table>',
    ),
    range,
  )
})
test('全校课表 163 个课次、无教室冲突、班级与单双周组合筛选', () => {
  const rows = samples('全校课表', semester())
  assert.equal(rows.length, 163)
  const ids = rows.map((r) => meetingKey(r.meeting))
  assert.equal(new Set(ids).size, 163)
  const slots = new Set()
  for (const { meeting: m } of rows)
    for (const n of m.sections) {
      const id = m.day + ':' + n + ':' + m.room
      assert.ok(!slots.has(id))
      slots.add(id)
    }
  const match = schoolFilter(rows, '演示', {
    ...emptyFilters,
    teacher: '林知远',
    day: 1,
    week: 16,
    period: 1,
    room: '409',
  })
  assert.equal(match[0].title, '数据结构')
  const table =
    '<table id="kbtable"><tr><th></th><th colspan="1">星期二</th></tr><tr><td>课程</td><td>0102</td></tr><tr><td>英语</td><td><div class="kbcontent1">一班<br>王老师<br>（1-16周）<br>101</div></td></tr></table>'
  assert.deepEqual(records(table, '全校课表')[0].meeting, {
    title: '英语',
    clazz: '一班',
    teacher: '王老师',
    day: 1,
    sections: [1, 2],
    weeks: '1-16周',
    room: '101',
  })
})
test('胶囊左侧窄屏折叠操作，给标题与演示标记留出空间', () => {
  const actions = ['Info', 'DensitySmall', 'Refresh'].map((icon) => ({ icon, label: icon }))
  for (const w of [320, 346, 360, 375, 390, 412, 430, 768]) {
    for (const title of ['全校课表', '成绩', '教学通知', '名称替换', '自定义课程']) {
      const width = w - 104
      const bar = toolbar(title, actions, width, true)
      assert.ok(
        (bar.compact ? 48 : 60) + bar.actions.length * 40 + bar.size * title.length + (bar.badge ? 46 : 0) <= width,
      )
    }
  }
  assert.equal(toolbar('考试安排', actions, 216, true).actions[0].label, '更多')
  const medium = toolbar('考试安排', actions, 244, true)
  assert.deepEqual(medium.actions.map(a => a.label), ['Info', '更多'])
  assert.deepEqual(medium.overflow, actions.slice(1))
  assert.equal(medium.size, 22)
  assert.deepEqual(toolbar('考试安排', actions, 260, false).actions, actions)
})
test('两校区电话、常用网站与通知正文', () => {
  assert.deepEqual([contactList(0).length, contactList(1).length], [4, 2])
  assert.equal(new Set(siteGroups.flatMap((g) => g.items.map((i) => i.url))).size, 10)
  const html =
    '<ul class="news_list list2"><li><a title="校历发布" href="/2026/09/page.htm">校历</a><span>2026-09-09</span></li></ul>'
  const rows = notices(html)
  assert.equal(filterNotices(rows, '发布', 2, new Date(2026, 8, 10)).length, 1)
  const doc = noticeText(
    '<div id="d-container"><h2>标题</h2><div class="wp_articlecontent"><p>内容</p><a href="/file.doc">附件</a></div></div>',
  )
  assert.equal(doc.body, '内容\n\n附件')
  assert.equal(doc.attachments[0].url, 'https://jwc.gdufe.edu.cn/file.doc')
  assert.equal(
    cetRows(
      '<div class="main_info_l"><ul><li>日期：6月9日</li><li>上午：英语四级</li><li>下午：英语六级</li></ul></div>',
    )[0].detail,
    '6月9日　上午：英语四级',
  )
})
test('OTP 链接解析与算法限制', () => {
  const sample = 'otpauth://totp/Test%3AStudent?secret=JBSWY3DPEHPK3PXP&digits=8&period=60'
  assert.deepEqual(parseOtp(sample), {
    issuer: 'Test',
    label: 'Student',
    secret: 'JBSWY3DPEHPK3PXP',
    digits: 8,
    period: 60,
  })
  assert.throws(() => parseOtp(sample + '&algorithm=SHA256'))
})
test('学业进度区分学分未确认和零学分，按编号和属性筛选', () => {
  const { filterCourses } = require('../miniprogram/progress.ts')
  const table =
    '<table class="Nsb_r_list Nsb_table">' +
    [
      ['专业课'],
      ['课程'],
      ['专业课', '必修', 'AB1', '数学', '3', '1', '', '18', ''],
      ['专业课', '选修', 'AB2', '历史', '2', '2', '', '54', '0'],
      ['总计', '72', '18'],
    ]
      .map((r) => '<tr><td>' + r.join('</td><td>') + '</td></tr>')
      .join('') +
    '</table>'
  const { progress } = records(table, '学业进度')[0]
  assert.equal(progress.percent, 25)
  assert.equal(filterCourses(progress.courses, 3, 'ab1').length, 1)
  assert.equal(filterCourses(progress.courses, 1, '选修')[0].id, 'AB2')
})
test('预警解析学期、等级和总页数', () => {
  const html =
    '<table class="Nsb_r_list Nsb_table"><tr><th>预警</th></tr><tr><td>1</td><td>2026-2027-1</td><td></td><td></td><td>黄色</td><td></td><td>缺学分</td><td>还需 3 学分</td></tr></table>共 3 页'
  const row = records(html, '学业预警')[0]
  assert.equal(row.pages, 3)
  assert.equal(row.value, '中')
  assert.equal(row.title, '缺学分')
})
test('取消登录恢复原会话，丢弃离开登录页后才返回的验证码请求', async () => {
  const prev = global.wx
  const { request, startLogin, clearSession } = require('../miniprogram/academic.ts')
  let pending
  try {
    global.wx = {
      request: (r) => {
        pending = r
      },
    }
    const initial = request('test')
    pending.success({ statusCode: 200, data: '', cookies: ['session=old; Path=/'] })
    await initial
    const cancel = startLogin()
    const late = request('verifycode.servlet')
    assert.equal(pending.header.Cookie, '')
    cancel()
    pending.success({ statusCode: 200, data: '', cookies: ['session=new'] })
    await assert.rejects(late, /会话已切换/)
    const resumed = request('test')
    assert.equal(pending.header.Cookie, 'session=old')
    pending.success({ statusCode: 200, data: '' })
    await resumed
  } finally {
    clearSession()
    global.wx = prev
  }
})
test('深浅色导航跟随系统和手动主题', () => {
  const prev = global.wx
  const { updateNavigationTheme } = require('../miniprogram/state.ts')
  let theme = 0,
    front
  try {
    global.wx = {
      getStorageSync: () => ({ theme }),
      getAppBaseInfo: () => ({ theme: 'dark' }),
      setNavigationBarColor: (v) => {
        front = v.frontColor
      },
    }
    updateNavigationTheme()
    assert.equal(front, '#ffffff')
    theme = 1
    updateNavigationTheme()
    assert.equal(front, '#000000')
  } finally {
    global.wx = prev
  }
})
const selection = require('../miniprogram/enrollment.ts')
const program = require('../miniprogram/program.ts')
const extracurricular = require('../miniprogram/activity.ts')
const studyRecords = require('../miniprogram/records.ts')
test('选课按教学班区分，冲突与已满仅提示，未开放或重复选课仍拦截', () => {
  const list = selection.catalog(),
    saved = selection.initial(list)
  assert.equal(list.length, 291)
  assert.equal(saved.ids.length, 18)
  assert.equal(saved.logs.length, 30)
  assert.equal(new Set(list.map((c) => c.id)).size, list.length)
  for (const [index, status] of [[7, '时间冲突'], [8, '已满']]) {
    const course = list[3 + index]
    assert.equal(selection.courseStatus(course), status)
    assert.ok(selection.change(saved, course, false).ids.includes(course.id))
    const filter = index === 7 ? { conflict: true } : { full: true }
    assert.equal(selection.matches(course, '', { ...selection.blank, ...filter }), false)
  }
  assert.throws(() => selection.change(saved, list[3 + 12], false), /未开放/)
  assert.throws(() => selection.change(saved, list[0], false))
  const after = selection.change(saved, list[1], false)
  assert.equal(after.ids.length, 19)
  assert.equal(saved.ids.length, 18)
  const selected = list.filter((c) => after.ids.includes(c.id))
  assert.ok(selection.timetable(selected)[1][4].includes('人工智能导论'))
  assert.equal(
    +selection.credits(selected)[0].selected,
    selected.reduce((n, c) => n + c.credits, 0),
  )
  const dropped = selection.change(after, list[1], true)
  assert.deepEqual(dropped.ids, saved.ids)
  assert.equal(dropped.logs[0].id, list[1].id)
})
test('选课星期、节次、校区和教师组合筛选', () => {
  const list = selection.catalog()
  const f = { ...selection.blank, day: 2, section: 3, campus: 2, teacher: '李若溪' }
  assert.equal(list.filter((c) => selection.matches(c, '摄影', f))[0].id, 'demo-select-1')
  assert.equal(selection.matches(list[0], '', { ...f, campus: 1 }), false)
})
test('选课批次、退课标识、已选课表跨行跨列', () => {
  const row = (r) => '<tr><td>' + r.join('</td><td>') + '</td></tr>'
  const html = row([
    '2026-2027-1',
    '批次一',
    '2026-12-20 08:00',
    '2026-12-22 18:00',
    '',
    '',
    '<a href="index?jx0502zbid=one">进入</a>',
  ])
  assert.equal(selection.rounds(html)[0].id, 'one')
  assert.equal(
    selection.selectedRows(
      row([
        'code',
        '英语',
        '2',
        '必修',
        '林老师',
        '周三',
        '101',
        '',
        '<a href="drop?jx0404id=class1">退课</a>',
      ]),
    )[0].id,
    'class1',
  )
  const grid = selection.parseGrid(
    '<tr><th>1-2节</th><td rowspan="2">设计<br/>101</td><td colspan="6"></td></tr><tr><th>3-4节</th><td colspan="6">实验</td></tr>',
  )
  assert.equal(grid[1][1], '设计\n101')
  assert.equal(grid[1][7], '实验')
})
test('培养方案过滤无效选项，并保留嵌套文档内的数据表', () => {
  const opt = program.selectOptions(
    '<select name="xszy"><option value="-1">请选择</option><option disabled value="A">已停开</option><option value="B">设计</option><option value=B>设计</option></select>',
    'xszy',
  )
  assert.deepEqual(opt, [{ value: 'B', label: '设计' }])
  const doc = program.parseProgram(
    '<form><table><tr><td><h1>培养方案</h1><p>内容</p><table><tr><th>课程</th><th>学分</th></tr><tr><td>设计</td><td>2</td></tr></table></td></tr></table></form>',
  )
  assert.equal(doc[0].heading, '培养方案')
  assert.deepEqual(doc[2].table[1], ['设计', '2'])
  for (const i of [0, 1, 2]) assert.equal(program.demoProgram(i).filter((x) => x.table).length, 3)
})
test('第二课堂每个类别的成绩与项目、活动明细总分一致', () => {
  const { events, scores, logs } = extracurricular.fixtures(1800000000000)
  assert.equal(events.length, 102)
  assert.equal(logs.length, 45)
  for (const g of scores)
    assert.equal(
      g.classifyHours,
      logs.filter((l) => l.className === g.classifyName).reduce((v, l) => v + l.score, 0),
    )
})
test('第二课堂查询使用独立令牌，登出后失效', async () => {
  const previous = global.wx
  try {
    global.wx = {
      request: (r) => {
        assert.equal(r.header['X-Token'], 'test-token')
        assert.ok(!r.header.Cookie)
        assert.equal(JSON.parse(decodeURIComponent(r.url.split('para=')[1])).type, 3)
        r.success({ statusCode: 200, data: { code: 200, data: { records: [] } }, header: {} })
      },
    }
    extracurricular.attach('test', { id: 'user', token: 'test-token' })
    assert.deepEqual(await extracurricular.activityList(false, 3, 3, 1), [])
    extracurricular.disconnect()
    await assert.rejects(extracurricular.activityList(false, 3, 3, 1), /登录/)
  } finally {
    global.wx = previous
    extracurricular.disconnect()
  }
})
test('毕业批次与成绩报告地址限制及 PDF 交叉引用', () => {
  const opts = [
    { value: 'a', label: '2025主修' },
    { value: 'b', label: '2026双学位' },
    { value: 'c', label: '2026主修' },
  ]
  assert.equal(studyRecords.auditBatch(opts, false).value, 'c')
  assert.equal(studyRecords.auditBatch(opts, true).value, 'b')
  assert.equal(studyRecords.reportPath('https://other.invalid/report'), '')
  assert.equal(studyRecords.reportPath('/jsxsd/bygl/report?id=1'), 'bygl/report?id=1')
  const pdf = studyRecords.demoReport(true)
  assert.equal(
    pdf.slice(+pdf.match(/startxref\n(\d+)/)[1], +pdf.match(/startxref\n(\d+)/)[1] + 4),
    'xref',
  )
})
test('免听状态归并、执行计划课程信息', () => {
  const row = [
    '',
    '',
    'A',
    '微积分',
    '数学学院',
    '老师',
    '48',
    '3',
    '考试',
    '实践',
    '审批通过',
    '2026',
  ]
  assert.equal(studyRecords.exemption(row).value, '审核通过')
  row[10] = '审核未通过'
  assert.equal(studyRecords.exemption(row).value, '未通过')
  assert.ok(studyRecords.enrollmentPlan(row).more.includes('课程编号　A'))
})
test('第二课堂本地时间、UTC 和旧版时间戳一致', () => {
  const ms = Date.UTC(2026, 8, 1, 1)
  for (const t of [
    '2026-09-01 09:00:00',
    '2026-09-01T01:00:00Z',
    '2026-09-01T09:00:00+08:00',
    ms,
    ms / 1000,
  ])
    assert.equal(extracurricular.eventTime(t), ms)
  assert.equal(extracurricular.activityIcon('志愿公益类模块'), 'VolunteerActivism')
})
test('宣讲会详情校验编号、提取简章和附件', () => {
  const { careerText } = require('../miniprogram/campus.ts')
  const doc =
    'window.PAGE_DATA = ' +
    JSON.stringify({
      career: {
        career_talk_id: 101,
        remark: '<p>宣讲内容</p><a href="https://example.org/apply">招聘要求</a>',
      },
    }) +
    ';'
  assert.match(careerText(doc, '101').body, /宣讲内容/)
  assert.equal(careerText(doc, '101').attachments[0].label, '招聘要求')
  assert.throws(() => careerText(doc, '102'))
})
test('图书馆区分可借零册与馆藏未完整返回', () => {
  const { availability } = require('../miniprogram/campus.ts')
  assert.equal(availability({ itemsAvailable: 0 }), 0)
  const holdings = JSON.stringify([{ itemsAvailable: 2 }, { itemsAvailable: 1 }])
  assert.equal(availability({ itemCount: 2, holdings }), 3)
  assert.equal(availability({ itemCount: 3, holdings }), null)
})
test('宣讲会优先读取就业网公开简章，包括正文、图片和附件', async () => {
  const { readCareer } = require('../miniprogram/campus.ts')
  const saved = global.wx
  try {
    global.wx = {
      request({ url, success }) {
        assert.equal(url, 'https://grad.gdufe.edu.cn/detail/career?id=35')
        const career = {
          career_talk_id: '35',
          remark: '<p>岗位要求</p><img src="//o.bysjy.com.cn/poster.jpg"><a href="/details.pdf">详情</a><p>报名方式</p>',
        }
        success({ statusCode: 200, data: 'window.PAGE_DATA = ' + JSON.stringify({ career }) + ';' })
      },
    }
    const result = await readCareer('35')
    assert.match(result.body, /岗位要求[\s\S]*报名方式/)
    assert.equal(result.pictures.length, 1)
    assert.equal(result.attachments.length, 1)
    assert.ok(result.blocks.length >= 3)
  } finally {
    global.wx = saved
  }
})
test('预览简章仅在实时请求失败且场次匹配时使用，过期和正式版禁用', async () => {
  const { readCareer } = require('../miniprogram/campus.ts')
  const cache = require('../miniprogram/career-preview.ts')
  const saved = global.wx
  const time = cache.fetchedAt
  let envVersion = 'develop'
  try {
    global.wx = {
      getAccountInfoSync: () => ({ miniProgram: { envVersion } }),
      request: ({ fail }) => fail({ errMsg: '网络失败' }),
    }
    cache.fetchedAt = Date.now()
    cache.remarks['99999999'] = '<p>公开招聘简章</p>'
    const result = await readCareer('99999999')
    assert.ok(result.careerDate)
    assert.match(result.body, /公开招聘简章/)
    await assert.rejects(readCareer('99999998'), /网络失败/)
    envVersion = 'release'
    await assert.rejects(readCareer('99999999'), /网络失败/)
    envVersion = 'develop'
    cache.fetchedAt -= 8 * 86400000
    await assert.rejects(readCareer('99999999'), /网络失败/)
  } finally {
    delete cache.remarks['99999999']
    cache.fetchedAt = time
    global.wx = saved
  }
})
test('手机端宣讲会跳转只请求指定站点和当前场次', async () => {
  const { readCareer } = require('../miniprogram/campus.ts')
  const saved = global.wx
  let calls = 0
  try {
    global.wx = {
      request: ({ url, success }) => {
        calls++
        if (calls === 2)
          assert.equal(
            url,
            'https://m.bysjy.com.cn/index.php?r=career/ajaxgetcareerdetail&career_id=35&token=site',
          )
        success({
          statusCode: 200,
          data: url.includes('grad.gdufe')
            ? "<script>location.href='https://m.bysjy.com.cn/student/chance/preachmeetingdetails.html?token=site&career_id=35'</script>"
            : { code: 1, data: { career_talk_id: 35, remark: '<p>宣讲正文</p>' } },
        })
      },
    }
    assert.match((await readCareer('35')).body, /宣讲正文/)
    await assert.rejects(readCareer('36'), /不匹配/)
    assert.equal(calls, 3)
  } finally {
    global.wx = saved
  }
})
test('两校区馆藏独立归类，未知地点保留，空数据不伪造可借状态', () => {
  const { parseShelves } = require('../miniprogram/campus.ts')
  const rows = [
    { location: '广州校区', callNo: 'QA1' },
    { locationName: '佛山校區', dueDate: '2027-01-10' },
    { status: '在架' },
  ]
  assert.deepEqual(
    parseShelves(JSON.stringify(rows), 1).map((g) => g.campus),
    ['佛山校区', '广州校区', '其他馆藏'],
  )
  assert.equal(parseShelves(rows, 0)[0].copies[0].status, '')
  assert.throws(() => parseShelves('null', 0))
})
test('自定义课程保存往返及非法周次', () => {
  const { editLesson, lessonFromDraft } = require('../miniprogram/calendar.ts')
  const draft = {
    ...editLesson(),
    course: '高数',
    day: 6,
    from: 9,
    to: 11,
    weeks: '1-8周,10-16周(单)',
  }
  assert.deepEqual(editLesson(lessonFromDraft(draft)), draft)
  for (const weeks of ['21周', '2-1周', '文本', '3周(双)'])
    assert.throws(() => lessonFromDraft({ ...draft, weeks }))
})
test('日视图保留所有重叠课程，课程别名和备注与原始数据分开', () => {
  const { planner, lessonId } = require('../miniprogram/planner.ts')
  const first = {
    title: '甲',
    day: 0,
    room: '图书馆',
    teacher: 'A',
    weeks: '1-6周',
    sections: [1, 2],
  }
  const second = { ...first, title: '乙', weeks: '2-5周' }
  const changes = { [lessonId(first)]: { title: '新课名', note: '提醒', room: '实验楼' } }
  const result = planner(
    [first, second],
    changes,
    {
      week: 1,
      campus: 0,
      compact: false,
      hide: false,
      day: 0,
      weekStyle: 2,
      dayStyle: 3,
      accent: '#234567',
      dark: false,
    },
    [],
  )
  assert.equal(result.dailyRows.length, 2)
  assert.deepEqual(result.cards[0].matches, [0, 1])
  assert.equal(result.dailyRows[0].note, '提醒')
  assert.equal(result.dailyRows[1].on, false)
  assert.equal(first.title, '甲')
})
test('通知正文区分教务处文档、外部链接与配图', () => {
  const doc = noticeText(
    '<div id="d-container"><div class="wp_articlecontent"><a href="/upload/课程.pdf">附件</a><a href="https://example.org/a.doc">其他</a><img src="/images/c.png"/></div></div>',
  )
  assert.equal(doc.attachments[0].open, true)
  assert.equal(doc.attachments[1].open, false)
  assert.deepEqual(doc.pictures, ['https://jwc.gdufe.edu.cn/images/c.png'])
})
test('地图缩放边界及同坐标地点优先显示选中项', () => {
  const { mapScene } = require('../miniprogram/mapView.ts')
  const list = ['宿舍', '食堂'].map((title) => ({ title, detail: title, more: '50,50' }))
  const view = mapScene(0, 320, 260, { x: 50, y: 50, zoom: 20 }, list, '食堂', true)
  assert.equal(view.zoom, 10)
  assert.deepEqual(
    view.pins.map((p) => p.title),
    ['食堂'],
  )
  const initial = mapScene(1, 340, 200, { x: -9, y: 101, zoom: 0 }, list, '', false)
  assert.equal(initial.x, 50)
  assert.equal(initial.y, 50)
})
test('名称替换按目标隔离、自定义优先、最长优先，不递归替换', () => {
  const { buildRules, replaceName, defaultRules } = require('../miniprogram/rules.ts')
  const group = {
    builtin: true,
    entries: [
      ['乐', '甲'],
      ['乐学', '北五'],
      ['北五', '乙'],
      ['旧名', '新名'],
    ].map(([source, replacement]) => ({ source, replacement, enabled: source !== '旧名' })),
  }
  const rules = buildRules([group], 0)
  assert.equal(replaceName('乐学楼乐学楼旧名', rules), '北五楼北五楼旧名')
  assert.equal(replaceName('乐学楼(北5)201、勤学楼(综合楼)', defaultRules[0]), '北五201、勤学楼')
  assert.equal(replaceName('乐学楼（北五）高等数学', defaultRules[1]), '乐学楼（北五）高数')
  assert.equal(replaceName('乐学楼', buildRules([{ builtin: false, entries: [] }], 0)), '乐学楼')
})
test('通知筛选覆盖日期和链接，置顶旧通知不应截断翻页', () => {
  const { pastNoticeRange, filterNotices } = require('../miniprogram/campus.ts')
  const rows = ['2026-08-21', '2026-09-10'].map((detail, i) => ({
    detail,
    title: '开学',
    url: 'https://example.edu/NEWS/' + i,
  }))
  const now = new Date(2026, 8, 10)
  assert.equal(filterNotices(rows, 'news/1', 1, now).length, 1)
  assert.equal(filterNotices(rows, '08-21', 0, now).length, 1)
  for (const f of [1, 2, 3, 4]) {
    assert.equal(pastNoticeRange(rows, f, now), false)
    assert.equal(pastNoticeRange(rows.slice(0, 1), f, now), true)
  }
  assert.equal(pastNoticeRange(rows, 0, now), false)
})
test('颜色面板 HSV 与六位 RGB、八位 ARGB 双向转换', () => {
  const { parsePicker, picker } = require('../miniprogram/state.ts')
  for (const hex of ['000000', 'FFFFFF', '2642A4', 'FA00DC', '80FFFFFF', '00123456', 'FE7F00']) {
    const p = parsePicker('#' + hex)
    assert.equal(p.hex, hex)
    assert.equal(p.preview, '#' + hex.slice(-6) + hex.slice(0, -6))
  }
  assert.equal(parsePicker('abc').validColor, false)
  assert.equal(picker(120, 1, 1).hex, '00FF00')
  assert.equal(picker(360, 1, 1).hex, 'FF0000')
})
test('胶囊异常坐标不会撑高导航，紧凑模式保留标题宽度', () => {
  const cap = bars(320, 720, 24, 0, { top: 480, bottom: 512, height: 32, left: 225 })
  assert.equal(cap.top, 68)
  const { toolbar } = require('../miniprogram/navigation.ts')
  for (const w of [198, 208, 216, 228, 264, 300]) {
    const b = toolbar('自定义课程', [{ label: '添加课程', icon: 'Add' }], w, true)
    assert.ok((b.compact ? 48 : 60) + 5 * b.size + 40 + (b.badge ? 46 : 0) <= w)
  }
})
test('微信预览兼容性：所有小程序源码不包含类字段初始化、可选链、空值合并或逻辑赋值', () => {
  const fs = require('node:fs'),
    path = require('node:path')
  function check(dir) {
    for (const file of fs.readdirSync(dir, { withFileTypes: true })) {
      const filename = path.join(dir, file.name)
      if (file.isDirectory()) {
        check(filename)
        continue
      }
      if (!file.name.endsWith('.ts')) continue
      const source = ts.createSourceFile(
        filename,
        fs.readFileSync(filename, 'utf8'),
        ts.ScriptTarget.Latest,
        true,
      )
      function visit(node) {
        const op = node.operatorToken
        if (
          (ts.isPropertyDeclaration(node) && node.initializer) ||
          node.questionDotToken ||
          (op &&
            [
              ts.SyntaxKind.QuestionQuestionToken,
              ts.SyntaxKind.QuestionQuestionEqualsToken,
              ts.SyntaxKind.BarBarEqualsToken,
              ts.SyntaxKind.AmpersandAmpersandEqualsToken,
            ].includes(op.kind))
        )
          assert.fail(filename + ' ' + node.getText())
        ts.forEachChild(node, visit)
      }
      visit(source)
    }
  }
  check(path.resolve(__dirname, '../miniprogram'))
})

test('课表按账号合并选课与蹭课，两个角标独立，关闭角标保留课程', () => {
  const prev = global.wx
  const { lessons } = require('../miniprogram/state.ts')
  const { selectionLessons } = require('../miniprogram/enrollment.ts')
  const { planner, decorate } = require('../miniprogram/planner.ts')
  const selection = selectionLessons([
    {
      title: '经济学导论',
      schedule: '1-18周 星期四 第7-8节',
      teacher: '李老师',
      room: '博学楼402',
    },
  ])
  assert.deepEqual(selection[0].sections, [7, 8])
  const rows = {
    demo: false,
    account: 'abc',
    'selectedLessons:user-abc:T': selection,
    'audits:user-abc:T': [{ ...selection[0], title: '测试课程', sections: [1, 2] }],
  }
  try {
    global.wx = { getStorageSync: (k) => rows[k] }
    assert.deepEqual(
      lessons('T').map((c) => c.badge),
      ['蹭'],
    )
    rows['generate:user-abc'] = true
    const result = lessons('T')
    assert.equal(decorate(result, {}, 1, 0)[0].meeting, '星期四 · 7–8 节')
    const view = (showSelection, showAudit) =>
      planner(
        result,
        {},
        {
          week: 1,
          campus: 0,
          compact: false,
          day: 3,
          weekStyle: 1,
          dayStyle: 1,
          showSelection,
          showAudit,
        },
        [],
      )
    assert.deepEqual(
      view(true, true).dailyRows.map((c) => c.badge),
      ['蹭', '选'],
    )
    assert.deepEqual(
      view(false, true)
        .cards.map((c) => c.badge)
        .sort(),
      ['', '蹭'],
    )
    assert.deepEqual(
      view(true, false).dailyRows.map((c) => c.badge),
      ['', '选'],
    )
    rows.account = 'other'
    assert.equal(lessons('T').length, 0)
  } finally {
    global.wx = prev
  }
})

test('Skyline 弹层避开未实现的 animate，连续开层时仅清除最后一层的初态', async () => {
  const prev = global.wx
  const { enterLayer } = require('../miniprogram/navigation.ts')
  const states = []
  const page = {
    animate() {
      throw Error('unsupported')
    },
    setData(v, done) {
      states.push(v.layerTransition)
      if (done) done()
    },
  }
  try {
    global.wx = { nextTick: (f) => f() }
    enterLayer(page, '.sheet')
    enterLayer(page, '.promptBox', 'dialog')
    await new Promise((resolve) => setTimeout(resolve, 55))
    assert.deepEqual(states, ['from-sheet-sheet', 'from-promptBox-dialog', ''])
  } finally {
    global.wx = prev
  }
})

test('课表末行备注独立保存，未安排课程的空占位不显示', () => {
  const { timetableData } = require('../miniprogram/academic.ts')
  const table = (s) =>
    '<table id="kbtable"><tr>' +
    '<td></td>'.repeat(7) +
    '</tr><tr><td colspan="7">' +
    s +
    '</td></tr></table>'
  assert.equal(timetableData(table('阶段一 &amp; 阶段二')).note, '阶段一 & 阶段二')
  assert.equal(timetableData(table('未安排时间课程：')).note, '')
})
test('加载指示器七组轮廓及过渡帧可绘制，画布坐标有效', () => {
  const { drawIndicator } = require('../miniprogram/components/pom-loading/shape.ts')
  const seen = new Set()
  for (let i = 0; i < 14; i++) {
    const points = []
    const ctx = new Proxy(
      {},
      {
        get:
          (_, k) =>
          (...args) => {
            if (k === 'bezierCurveTo') points.push(...args)
          },
      },
    )
    drawIndicator(ctx, 144, i * 325, '#4058bd')
    assert.ok(points.length > 0 && points.every((v) => Number.isFinite(v) && Math.abs(v) <= 72))
    seen.add(points.join(','))
  }
  assert.equal(seen.size, 14)
})
test('触点位于第二个卡片时波纹从触点扩散，滑动清除，按压图标可复位', async () => {
  const { waveActions, badgeActions } = require('../miniprogram/navigation.ts')
  const page = {
    ...waveActions,
    ...badgeActions,
    setData(patch, done) {
      Object.assign(this, patch)
      if (done) done()
    },
    createSelectorQuery() {
      return {
        selectAll() {
          return this
        },
        boundingClientRect(cb) {
          cb(
            [0, 100].map((left) => ({
              left,
              right: left + 84,
              top: 60,
              bottom: 132,
              width: 84,
              height: 72,
            })),
          )
          return this
        },
        exec() {},
      }
    },
  }
  page.beginWave({ mark: { ink: 'tile:16' }, touches: [{ clientX: 125, clientY: 70 }] })
  assert.equal(page.wave.left, 100)
  assert.equal(page.wave.x + page.wave.size / 2, 25)
  page.pressBadge({ currentTarget: { dataset: { badge: 0 } } })
  await new Promise((r) => setTimeout(r, 160))
  assert.equal(page.wave.spread, true)
  assert.equal(page.badgeFrame, 8)
  page.moveWave({ touches: [{ clientX: 125, clientY: 90 }] })
  assert.equal(page.wave, null)
  page.releaseBadge()
  await new Promise((r) => setTimeout(r, 215))
  assert.equal(page.badgeFrame, 0)
})

test('我的页面嵌套触点使用自己的波纹，扩散终点为组件中心', () => {
  const { waveActions } = require('../miniprogram/navigation.ts')
  const host = {
    ...waveActions,
    setData(patch, done) {
      Object.assign(this, patch)
      if (done) done()
    },
    createSelectorQuery() {
      return {
        selectAll(selector) {
          host.selector = selector
          return this
        },
        boundingClientRect(cb) {
          cb([{ left: 20, top: 10, width: 140, height: 60, right: 160, bottom: 70 }])
          return this
        },
        exec() {},
      }
    },
  }
  for (const profile of [
    'avatarFrame',
    'profileName',
    'subtitle',
    'meColor',
    'meCampus',
    'meGender',
    'meSettings',
    undefined,
  ]) {
    const key = profile || 'hero'
    host.beginWave({
      mark: { ink: 'hero:28:hero', profile },
      touches: [{ clientX: 30, clientY: 25 }],
    })
    assert.equal(host.selector, '.' + key)
    assert.equal(host.wave.local, key)
    assert.equal(host.wave.shiftX, 60)
    assert.equal(host.wave.shiftY, 15)
    host.stopWave()
  }
})
test('主题模式选中图标和文字同色，保留双色路径透明度', () => {
  const { prefs } = require('../miniprogram/state.ts')
  const prev = global.wx
  const { tintIcon } = require('../miniprogram/theme-icons.ts')
  const read = path => require('node:fs').readFileSync(__dirname + '/../miniprogram/' + path, 'utf8')
  try {
    for (const theme of [1, 2]) {
      global.wx = {
        getStorageSync: () => ({ theme, colorSeed: '14C375' }),
        arrayBufferToBase64: b => Buffer.from(b).toString('base64'),
        getFileSystemManager: () => ({readFileSync: read}),
      }
      const { onPrimary } = prefs()
      for (const icon of ['AutoMode', 'LightMode', 'DarkMode']) {
        const url = tintIcon(icon, onPrimary)
        const svg = Buffer.from(url.split(',')[1], 'base64').toString()
        assert.equal(svg, read('assets/' + icon + '.svg').replaceAll('#494957', onPrimary))
      }
    }
  } finally {
    global.wx = prev
  }
})
test('刷新指示器只在列表顶部响应垂直手势，松开一次只刷新一次', async () => {
  const { refreshActions, pullFraction, disposeRefresh } = require('../miniprogram/refresh.ts')
  const prev = global.wx
  global.wx = { arrayBufferToBase64: (b) => Buffer.from(b).toString('base64') }
  let count = 0,
    scrollTop = 0
  const host = {
    ...refreshActions,
    data: {},
    setData(patch) {
      Object.assign(this.data, patch)
    },
    createSelectorQuery() {
      return {
        select() {
          return this
        },
        fields(_, cb) {
          cb({ top: 142, scrollTop })
          return this
        },
        exec() {},
      }
    },
    async pull() {
      count++
    },
  }
  const move = (x, y) => ({
    currentTarget: { id: 'refresh0', dataset: { refresh: true } },
    touches: [{ clientX: x, clientY: y }],
  })
  try {
    assert.equal(pullFraction(80), 0.5)
    assert.equal(pullFraction(160), 1)
    assert.equal(pullFraction(480), 2)
    for (const [x, y, offset] of [
      [210, 190, 0],
      [5, 200, 22],
      [0, 100, 0],
    ]) {
      scrollTop = offset
      host.pullStart(move(0, 0))
      host.pullMove(move(x, y))
      host.pullEnd()
      assert.equal(count, 0)
    }
    // Slop is consumed once even for a large initial move. Equality and
    // crossing then returning to the boundary must both cancel on release.
    for (const samples of [[167], [8, 168], [168], [192, 168], [200, 0, 160]]) {
      host.pullStart(move(0, 0))
      for (const y of samples) host.pullMove(move(0, y))
      assert.ok(host.data.pullOffset <= 80)
      host.pullEnd()
      assert.equal(count, 0)
    }
    const offsets = []
    host.selectComponent = (id) => {
      assert.equal(id, '#pullDisc')
      return { movePull: (offset) => offsets.push(offset) }
    }
    host.pullStart(move(0, 200))
    host.pullMove(move(0, 230))
    host.pullMove(move(0, 385))
    host.pullMove(move(0, 125))
    assert.ok(offsets[0] > 80)
    assert.equal(offsets[1], 0)
    // Still above the initial touch position. Reversing must respond at once.
    host.pullMove(move(0, 145))
    host.pullMove(move(0, 95))
    host.pullMove(move(0, 125))
    assert.deepEqual(offsets.slice(2), [10, 0, 15])
    assert.equal(host.data.pullMoving, true)
    assert.equal(host.data.pullOffset, 11)
    host.pullEnd()
    assert.equal(host.data.pullMoving, false)
    assert.equal(count, 0)
    host.pullStart(move(0, 200))
    host.pullMove(move(0, 125))
    assert.equal(host.data.pullMoving, false)
    host.pullEnd()
    delete host.selectComponent
    host.pullStart(move(0, 0))
    host.pullMove(move(0, 100))
    assert.equal(host.data.pullTop, undefined)
    host.pullCancel()
    host.pullStart(move(0, 0))
    host.pullMove(move(0, 100))
    assert.equal(host.data.pullOffset, 46)
    host.pullMove(move(0, 169))
    assert.ok(host.data.pullOffset > 80)
    assert.equal(host.data.pullImage, undefined)
    host.pullEnd()
    host.pullEnd()
    assert.equal(count, 1)
    assert.equal(host.data.pullRunning, true)
    assert.equal(host.data.pullOffset, 80)
  } finally {
    disposeRefresh(host)
    global.wx = prev
  }
})

test('下拉等待测量、横移、反推和松手回弹期间都不能提交切页，下一次横滑可用', () => {
  const { refreshActions, disposeRefresh } = require('../miniprogram/refresh.ts')
  const { pagerActions, disposePager } = require('../miniprogram/pager.ts')
  let measured
  const host = {
    ...refreshActions, ...pagerActions,
    data: { title: '成绩', level: 0, barSpace: 310, capWidth: 80 },
    setData(patch) { Object.assign(this.data, patch) },
    changeLevel(e) { this.data.level = e.currentTarget.dataset.i },
    createSelectorQuery() {
      return {
        select() { return this },
        fields(_, cb) { measured = cb; return this },
        exec() {},
      }
    },
  }
  const point = (clientX, clientY) => ({
    currentTarget: { id: 'refresh0', dataset: { refresh: true } },
    touches: [{ clientX, clientY }],
  })
  const change = () => host.pagerChanged({ detail: { current: 1, source: 'touch' } })
  const down = () => {
    host.pullStart(point(320, 200))
    host.pagerDown(point(320, 200))
  }
  try {
    down()
    host.pullMove(point(318, 230))
    change()
    assert.equal(host.data.level, 0)
    measured({ top: 100, scrollTop: 0 })
    for (const y of [380, 130]) {
      host.pullMove(point(30, y))
      host.pagerMove(point(30, y))
      change()
      assert.equal(host.data.pullMoving, true)
      assert.equal(host.data.level, 0)
    }
    host.pullEnd()
    host.pagerUp()
    change()
    assert.equal(host.data.level, 0)
    down()
    host.pullMove(point(30, 215))
    host.pagerMove(point(30, 215))
    change()
    host.pagerUp()
    host.pagerSettled({ detail: { current: 1 } })
    assert.equal(host.data.level, 1)
  } finally {
    disposePager(host)
    disposeRefresh(host)
  }
})

test('下拉形变按帧跟随，反向不播放积压的进度，静止不重绘，刷新复用画布', () => {
  const originalNow = Date.now
  let now = 1000
  Date.now = () => now
  const originalWx = global.wx
  const originalComponent = global.Component
  let component,
    frame,
    frames = 0,
    canvases = 0,
    cancelled = false
  const centers = []
  const angles = []
  const outlines = []
  const ctx = new Proxy(
    {},
    {
      get: (_, key) => (...args) => {
        if (key === 'translate') centers.push(args[1])
        if (key === 'rotate') angles.push(args[0])
        if (key === 'moveTo') outlines.push(args)
        if (key === 'clearRect') frames++
      },
    },
  )
  const canvas = {
    getContext() {
      canvases++
      return ctx
    },
    requestAnimationFrame(fn) {
      frame = fn
      return 1
    },
    cancelAnimationFrame() {
      cancelled = true
    },
  }
  try {
    global.wx = { getDeviceInfo: () => ({ platform: 'ios' }) }
    global.Component = (c) => {
      component = c
    }
    require('../miniprogram/components/pom-loading/index.ts')
    const instance = {
      ...component.methods,
      setData(patch) {
        assert.fail('真机拖动不应跨层更新 ' + Object.keys(patch))
      },
      data: { disc: true, tracking: true, offset: 20, size: 48, color: '#172d77' },
      createSelectorQuery() {
        return {
          select() {
            return this
          },
          node(fn) {
            fn({ node: canvas })
            return this
          },
          exec() {},
        }
      },
    }
    component.lifetimes.ready.call(instance)
    frame()
    assert.equal(frames, 1)
    for (let i = 0; i < 20; i++) instance.movePull(i * 4)
    assert.equal(canvas.height, 480)
    assert.deepEqual(centers, [-12])
    now += 16
    frame()
    assert.ok(centers[1] >= 135 && centers[1] < 156)
    assert.equal(frames, 2)
    now += 16
    frame()
    assert.ok(centers[2] > centers[1] && centers[2] < 156)
    instance.movePull(20)
    now += 16
    frame()
    assert.ok(centers[3] < centers[2] && centers[3] > -12)
    for (let i = 0; i < 6; i++) {
      now += 16
      frame()
    }
    assert.equal(centers[centers.length - 1], -12)
    assert.notDeepEqual(outlines[1], outlines[2])
    assert.deepEqual(outlines[0], outlines[outlines.length - 1])
    for (let i = 0; i < angles.length; i++) {
      const progress = (centers[i] / 3 + 24) / 80
      assert.ok(Math.abs(angles[i] + Math.PI * progress) < 1e-6)
    }
    const settled = frames
    frame()
    assert.equal(frames, settled)
    for (const value of [81, 79]) {
      instance.movePull(value)
      now += 16
      frame()
      const displayed = centers.at(-1) / 3 + 24
      assert.ok(value > 80 ? displayed >= 80 : displayed <= 80)
    }
    instance.data.tracking = false
    instance.data.running = true
    frame()
    frame()
    assert.equal(frames, settled + 4)
    assert.equal(canvases, 1)
    component.lifetimes.detached.call(instance)
    assert.equal(cancelled, true)
  } finally {
    Date.now = originalNow
    global.Component = originalComponent
    global.wx = originalWx
  }
})

test('第二课堂分类图标、状态和底色按 MaterialKolor 成对切换', () => {
  const { activityArtwork } = require('../miniprogram/pages/activity/artwork.ts')
  const saved = global.wx
  const decode = (uri) => Buffer.from(uri.split(',')[1], 'base64').toString()
  global.wx = { arrayBufferToBase64: (value) => Buffer.from(value).toString('base64') }
  try {
    const light = activityArtwork('2642A4', false)
    const dark = activityArtwork('FF2642A4', true)
    assert.deepEqual(light.fills, ['#dde1ff', '#dee1f9', '#ffd7f4'])
    assert.deepEqual(light.inks, ['#213ea0', '#424659', '#5c3d56'])
    assert.deepEqual(dark.fills, light.inks)
    assert.deepEqual(dark.inks, light.fills)
    for (const art of [
      light,
      dark,
      activityArtwork('#45AC72', false),
      activityArtwork('#A54475', true),
    ]) {
      for (let i = 0; i < 3; i++) {
        assert.ok(decode(art.shapes[i]).includes('fill="' + art.fills[i] + '"'))
        for (const paths of Object.values(art.icons)) {
          const svg = decode(paths[i])
          assert.ok(svg.includes('fill="' + art.inks[i] + '"'))
          assert.ok(svg.includes('d="M'))
        }
      }
      assert.ok(decode(art.met).includes(art.inks[1]))
      assert.ok(decode(art.pending).includes(art.inks[2]))
      assert.notEqual(art.met, art.pending)
    }
    assert.equal(extracurricular.activityIcon('未分类'), 'Groups')
    assert.equal(extracurricular.activityIcon('体育与健康', true), 'FitnessCenter')
  } finally {
    global.wx = saved
  }
})

test('底部只为与窗口相交的系统安全区留白，主题切换同步原生底色', () => {
  const { bottomInset, bars, updateNavigationTheme } = require('../miniprogram/state.ts')
  const screen = { screenHeight: 844, windowHeight: 844, safeArea: { bottom: 810 } }
  assert.equal(bottomInset(screen), 34)
  assert.equal(bottomInset({ ...screen, windowHeight: 810 }), 0)
  assert.equal(bottomInset({ ...screen, windowHeight: 820 }), 10)
  assert.equal(bottomInset({ ...screen, screenTop: 44, windowHeight: 800 }), 34)
  assert.equal(bottomInset({ ...screen, safeArea: undefined }), 0)
  assert.equal(bars(390, 844, 47, 0).bottom, 0)
  const saved = global.wx
  try {
    const colors = []
    global.wx = { setBackgroundColor: (options) => colors.push(options.backgroundColorBottom) }
    updateNavigationTheme(true)
    updateNavigationTheme(false)
    updateNavigationTheme(true, '#000000')
    assert.deepEqual(colors, ['#000000', '#fbf8ff', '#000000'])
  } finally {
    global.wx = saved
  }
})

test('免听申请按原始状态、归一标签和申请内容检索，同一课程多条申请独立展开', () => {
  const { exemption, exemptionView } = studyRecords
  const item = status => exemption(['', '', 'AB12', '美术', '艺术学院', '张老师', '32', '1.5', '考查', '校外实习', status, '2026-09-08'])
  const rows = ['待审批', '審核中', '已驳回', '', '部分通过'].map(item)
  const view = (word, status = null, open = new Set()) => exemptionView(rows, word, status, open)
  assert.deepEqual(view('').exemptionOptions.map(x => x.label), ['全部', '审核中', '未通过', '暂无审核状态', '部分通过'])
  for (const q of ['考查', 'ab12', '2026-09', '校外实习', '艺术学院', '张老师', '审核中']) {
    assert.equal(view(q, '审核中').list.length, 2)
  }
  const second = view('審核中').list[0]
  const result = view('', '审核中', new Set([second.identity]))
  assert.deepEqual(result.list.map(r => r.expanded), [false, true])
  assert.equal(view('暂无审核状态', '').list.length, 1)
  assert.equal(view('', '已失效').exemptionStatus, null)
  const legacy = { title: '美术', detail: '艺术学院 · 张老师', more: '申请日期　2026-09-08\n申请原因　校外实习\n课程编号　AB12\n1.5 学分 · 32 学时 · 考查', code: 'AB12', value: '审核中' }
  assert.equal(exemptionView([legacy], '实习', null, new Set()).list[0].detail, '张老师 · 申请日期：2026-09-08')
})

test('分页连续拖动只更新指示器，停留不复位，反向滑动不重新计算起始页', () => {
  const { pagerActions, pagerData, disposePager } = require('../miniprogram/pager.ts')
  const { tabStrip } = require('../miniprogram/navigation.ts')
  const bounds = { barSpace: 240, capWidth: 120 }
  const tabs = ['成绩', '活动', '记录', '我的活动', '获奖']
  const strip = tabStrip(tabs, bounds, 'scroll')
  const frames = [], patches = []
  const host = {
    ...pagerActions,
    data: { ...pagerData, ...bounds, strip, title: '第二课堂', current: 2, tabs },
    setData(patch) { patches.push(patch); Object.assign(this.data, patch) },
    selectComponent(selector) {
      assert.equal(selector, '#pagerRail')
      return { moveInk: (f) => frames.push(f), settleInk: () => frames.push('done') }
    },
  }
  const slide = dx => host.pagerTransition({ detail: { dx } })
  const saved = global.setTimeout
  try {
    global.setTimeout = () => assert.fail('手指停留时不应启动复位计时器')
    host.pagerDown()
    for (let i = 1; i <= 90; i++) slide(2 * i)
    assert.equal(frames.at(-1).x, (strip.slots[2].offset + strip.slots[3].offset) / 2)
    assert.equal(frames.at(-1).scale, 0.75)
    assert.equal(frames.at(-1).scroll, (strip.slots[2].scroll + strip.slots[3].scroll) / 2)
    host.data.current = 3
    slide(-180)
    assert.equal(frames.at(-1).x, (strip.slots[2].offset + strip.slots[1].offset) / 2)
    slide(0)
    assert.equal(frames.at(-1).x, strip.slots[2].offset)
    assert.deepEqual(patches, [{ panDrag: true }])
    host.pagerSettled()
    assert.equal(frames.at(-1), 'done')
    assert.equal(host.data.panDrag, false)
  } finally {
    global.setTimeout = saved
    disposePager(host)
  }
})

test('标签栏合并未绘制帧，松手后晚到的回调不会重放过期位置', () => {
  const saved = global.Component
  let definition
  try {
    global.Component = (config) => { definition = config }
    require('../miniprogram/components/pom-tab-rail/index.ts')
  } finally {
    global.Component = saved
  }
  const callbacks = [], drawn = []
  const rail = {
    ...definition.methods, data: { ...definition.data },
    setData(patch) {
      Object.assign(this.data, patch)
      if (patch.x != null) drawn.push(patch.x)
    },
  }
  const move = (x) => rail.moveInk({ x, scale: 0.5, scroll: 0 })
  const timer = global.setTimeout
  try {
    global.setTimeout = (fn, ms) => { assert.equal(ms, 16); callbacks.push(fn); return 0 }
    for (let x = 1; x <= 60; x++) move(x)
    assert.deepEqual(drawn, [1])
    callbacks.shift()()
    assert.deepEqual(drawn, [1, 60])
    move(45)
    rail.settleInk()
    callbacks.shift()()
    assert.deepEqual(drawn, [1, 60])
    assert.equal(rail.data.tracking, false)
  } finally {
    global.setTimeout = timer
  }
})

test('周课表、日课表和选课总表的波纹仅跟随按下的课程，滑动时立即清除', async () => {
  const { waveActions } = require('../miniprogram/navigation.ts')
  const host = {
    ...waveActions,
    setData(patch, done) {
      Object.assign(this, patch)
      if (done) done()
    },
    createSelectorQuery() {
      return {
        selectAll(selector) {
          host.selector = selector
          return this
        },
        boundingClientRect(cb) {
          cb([{ left: 10, right: 54, top: 100, bottom: 200, width: 44, height: 100 }])
          return this
        },
        exec() {},
      }
    },
  }
  for (const lesson of ['weekTile3-2', 'dayTile21-0', 'subjectTile1-6']) {
    host.beginWave({ mark: { lesson }, touches: [{ clientX: 20, clientY: 120 }] })
    assert.equal(host.selector, '.' + lesson)
    assert.equal(host.wave.local, lesson)
    assert.equal(host.wave.shiftX, 12)
    assert.equal(host.wave.shiftY, 30)
    host.moveWave({ touches: [{ clientX: 40, clientY: 120 }] })
    assert.equal(host.wave, null)
  }
  host.beginWave({ mark: { lesson: 'weekTile4-1' }, touches: [{ clientX: 32, clientY: 130 }] })
  host.endWave()
  await new Promise(resolve => setTimeout(resolve, 50))
  assert.equal(host.wave.local, 'weekTile4-1')
  assert.equal(host.wave.spread, true)
  await new Promise(resolve => setTimeout(resolve, 410))
  assert.equal(host.wave, null)
})

test('同步提示保留上次时间，更新期间不收起，结束后按最短可见时间退出', () => {
  const { showSync, hideSync } = require('../miniprogram/sync.ts')
  const page = { data: { syncText: '', syncVisible: false }, setData(diff, done) {
    Object.assign(this.data, diff)
    if (done) done()
  } }
  const real = [Date.now, global.setTimeout, global.clearTimeout]
  const tasks = new Map()
  let elapsed = 0, serial = 0
  function tick(ms) {
    elapsed += ms
    for (const [id, task] of tasks) if (task.at <= elapsed) {
      tasks.delete(id)
      task.run()
    }
  }
  try {
    Date.now = () => elapsed
    global.setTimeout = (run, ms) => { tasks.set(++serial, {run, at: elapsed + ms}); return serial }
    global.clearTimeout = id => tasks.delete(id)
    const time = new Date(2026, 10, 7, 8, 5).getTime()
    showSync(page, time, true)
    assert.equal(page.data.syncVisible, false)
    tick(16)
    assert.equal(page.data.syncVisible, true)
    assert.equal(page.data.syncText, '本地记录 · 上次同步 2026年11月7日 08:05 · 正在更新')
    tick(500)
    showSync(page, time, false)
    assert.ok(page.data.syncText.endsWith('08:05'))
    tick(1499)
    assert.equal(page.data.syncVisible, true)
    tick(1)
    assert.equal(page.data.syncVisible, false)
    tick(210)
    assert.equal(page.data.syncText, '')
    showSync(page, time, true)
    tick(3500)
    assert.equal(page.data.syncVisible, true)
    hideSync(page)
    assert.equal(tasks.size, 0)
    showSync(page, NaN, true)
    assert.equal(page.data.syncText, '')
  } finally {
    ;[Date.now, global.setTimeout, global.clearTimeout] = real
  }
})

test('从第三页滑向第二页，提前换页和迟到的位移都不能把指示器推到第一页', () => {
  const { pagerActions, pagerData, disposePager } = require('../miniprogram/pager.ts')
  const { tabStrip } = require('../miniprogram/navigation.ts')
  const tabs = ['成绩', '活动', '记录', '我的活动']
  const bounds = { barSpace: 240, capWidth: 120 }
  const strip = tabStrip(tabs, bounds, 'scroll')
  const frames = []
  const host = {
    ...pagerActions,
    data: { ...pagerData, ...bounds, title: '第二课堂', current: 2, tabs, strip },
    setData(patch) { Object.assign(this.data, patch) },
    tab(e) { this.data.current = e.currentTarget.dataset.i },
    selectComponent() { return { moveInk(f) { frames.push(f.x) }, snapInk(f) { frames.push(f.x) }, settleInk() {} } },
  }
  const touch = (clientX, clientY = 120) => ({ touches: [{ clientX, clientY }] })
  const slide = dx => host.pagerTransition({ detail: { dx } })
  const change = current => host.pagerChanged({ detail: { source: 'touch', current } })
  try {
    host.pagerDown(touch(30))
    host.pagerMove(touch(35, 185))
    assert.equal(frames.length, 0)
    host.pagerMove(touch(210))
    slide(-360)
    assert.deepEqual(frames, [(strip.slots[1].offset + strip.slots[2].offset) / 2])
    host.pagerUp()
    slide(-230)
    change(1)
    const count = frames.length
    slide(-350)
    slide(0)
    host.pagerSettled()
    slide(-360)
    assert.equal(frames.length, count)
    assert.ok(frames.every(x => x >= strip.slots[1].offset && x <= strip.slots[2].offset))
    assert.equal(host.data.current, 1)
    assert.equal(host.data.panDrag, false)
    host.data.current = 2
    host.pagerDown()
    host.pagerUp()
    change(1)
    slide(-358)
    host.pagerSettled()
    assert.equal(frames.length, count)
    host.pagerDown(touch(310))
    host.pagerMove(touch(130))
    host.pagerUp()
    change(2)
    host.pagerDown(touch(25))
    host.pagerSettled({ detail: { current: 2 } })
    host.pagerMove(touch(115))
    assert.equal(frames.at(-1), strip.slots[2].offset * 0.75 + strip.slots[1].offset * 0.25)
  } finally {
    disposePager(host)
  }
})

test('课表周和日分页只允许横向起手切页，反复斜拉和取消都留在本页', () => {
  const original = global.Component
  let pager
  try {
    global.Component = (definition) => { pager = definition }
    require('../miniprogram/components/timetable-pager/index.ts')
  } finally {
    global.Component = original
  }
  const touch = (clientX, clientY, timeStamp) => ({ touches: [{ clientX, clientY }], timeStamp })
  for (const count of [21, 147]) {
    const changes = []
    const host = {
      ...pager.methods,
      data: { ...pager.data, current: 3, width: 390, count },
      setData(values) { Object.assign(this.data, values) },
      triggerEvent(name, detail) {
        assert.equal(name, 'change')
        changes.push(detail.current)
        pager.properties.current.observer.call(this, detail.current, this.data.current)
        this.data.current = detail.current
      },
    }
    host.begin(touch(310, 330, 0))
    host.move(touch(307, 360, 30))
    for (const y of [510, 120, 450, 220]) {
      host.move(touch(35, y, 60))
      assert.equal(host.data.dx, 0)
    }
    host.end(touch(35, 220, 90))
    assert.deepEqual(changes, [])
    host.begin(touch(310, 330, 100))
    host.move(touch(75, 328, 140))
    assert.equal(host.data.dx, -235)
    host.cancel()
    assert.equal(host.data.dx, 0)
    host.begin(touch(310, 330, 180))
    host.move(touch(75, 328, 230))
    host.end(touch(75, 328, 260))
    assert.deepEqual(changes, [4])
    assert.equal(host.data.dx, 0)
    host.data.current = 0
    host.begin(touch(10, 330, 300))
    host.move(touch(350, 330, 340))
    host.end(touch(350, 330, 370))
    assert.deepEqual(changes, [4])
  }
})

test('下拉和刷新均使用 MaterialKolor 主题容器色与内容色', () => {
  const { prefs } = require('../miniprogram/state.ts')
  const { drawIndicator } = require('../miniprogram/components/pom-loading/shape.ts')
  const saved = global.wx
  try {
    for (const [colorSeed, background, ink] of [
      ['', '#dde1ff', '#213ea0'],
      ['FF2642A4', '#dde1ff', '#213ea0'],
      ['326D60', '#b2efde', '#0e5044'],
    ]) {
      global.wx = { getStorageSync: () => ({ colorSeed }) }
      for (const mode of ['light', 'dark']) {
        const { pullContainer, pullInk } = prefs(mode)
        const pair = mode === 'light' ? [background, ink] : [ink, background]
        assert.deepEqual([pullContainer, pullInk], pair)
        for (const progress of [0.5, 1.3, undefined]) {
          const fills = []
          const ctx = new Proxy({}, {
            get: () => () => {},
            set(_, key, value) {
              if (key === 'fillStyle') fills.push(value)
              return true
            },
          })
          drawIndicator(ctx, 144, 120, pullInk, progress, 80, pullContainer)
          assert.deepEqual(fills, pair)
        }
      }
    }
  } finally {
    global.wx = saved
  }
})

test('跨过中点后指示器继续跟手，回拖不换页，滑动结束只加载一次', () => {
  const { pagerActions, disposePager } = require('../miniprogram/pager.ts')
  const frames = [], snaps = [], loads = []
  const host = {
    ...pagerActions,
    data: { title: '毕业审核', fieldIndex: 0, barSpace: 260, capWidth: 100 },
    setData(patch) { Object.assign(this.data, patch) },
    segment(e) { loads.push(this.data.fieldIndex = e.currentTarget.dataset.i) },
    selectComponent() {
      return {
        moveInk(f) { frames.push(f.x) },
        snapInk(f, ms) { snaps.push([f.x, ms]) },
        settleInk() {},
      }
    },
  }
  const touch = clientX => ({ touches: [{ clientX, clientY: 200 }] })
  const change = current => host.pagerChanged({ detail: { current, source: 'touch' } })
  const finish = current => host.pagerSettled({ detail: { current } })
  try {
    host.pagerDown(touch(330))
    host.pagerMove(touch(150))
    change(1)
    host.pagerMove(touch(60))
    assert.equal(host.data.tabPreview, 1)
    assert.equal(host.data.fieldIndex, 0)
    host.pagerMove(touch(150))
    change(0)
    host.pagerMove(touch(240))
    assert.equal(host.data.tabPreview, -1)
    assert.deepEqual(frames, [90, 135, 90, 45])
    assert.deepEqual(snaps, [])
    host.pagerUp()
    finish(0)
    assert.deepEqual(loads, [])
    host.pagerDown()
    host.pagerTransition({ detail: { dx: 180 } })
    change(1)
    host.pagerTransition({ detail: { dx: -90 } })
    assert.equal(frames.at(-1), 135)
    host.pagerUp()
    assert.equal(host.data.tabPreview, 1)
    assert.deepEqual(snaps, [[0, 65], [180, 65]])
    assert.deepEqual(loads, [])
    finish(1)
    assert.equal(host.data.tabPreview, -1)
    assert.equal(host.data.fieldIndex, 1)
    finish(1)
    assert.deepEqual(loads, [1])
  } finally {
    disposePager(host)
  }
})

test('底部弹层短拉回弹、列表到顶后接管，下滑只返回一层，控件及确认框不响应', () => {
  const { sheetActions, sheetData } = require('../miniprogram/sheet.ts')
  const host = {
    ...sheetActions,
    data: { ...sheetData, sheet: '修改课程信息' },
    setData(patch) { Object.assign(this.data, patch) },
    back() {
      assert.equal(this.data.sheet, '修改课程信息')
      this.data.sheet = '课程详情'
    },
    createSelectorQuery() {
      return {
        select() { return this },
        fields(_, cb) { cb({scrollTop: 100}); return this },
        exec() {},
      }
    },
  }
  const touch = (y, timeStamp = 0, mark = {}, dialog = false, x = 100) => ({
    touches: [{clientX: x, clientY: y}], timeStamp, mark, currentTarget: { dataset: { dialog } },
  })
  const timer = global.setTimeout
  let pending
  try {
    global.setTimeout = fn => { pending = fn; return 1 }
    for (const start of [touch(0, 0, {control:true}), touch(0, 0, {}, true)]) {
      host.sheetStart(start)
      host.sheetMove(touch(140, 50))
      assert.equal(host.data.sheetDragging, false)
    }
    host.sheetStart(touch(0))
    host.sheetMove(touch(10, 20, {}, false, 190))
    host.sheetMove(touch(200, 80))
    assert.equal(host.data.sheetDragging, false)
    host.sheetStart(touch(0))
    host.sheetMove(touch(40, 50))
    assert.match(host.data.sheetStyle, /translateY\(32px\)/)
    host.sheetEnd(touch(40, 300))
    assert.equal(host.data.sheetStyle, '')
    assert.equal(pending, undefined)
    host.sheetStart(touch(0, 0, {sheetlist: 'list'}))
    host.sheetMove(touch(110, 120))
    assert.equal(host.data.sheetDragging, false)
    host.sheetScroll({detail: {scrollTop: 0}})
    host.sheetMove(touch(180, 220))
    assert.match(host.data.sheetStyle, /translateY\(62px\)/)
    host.sheetEnd(touch(180, 460))
    assert.equal(host.data.sheet, '修改课程信息')
    pending()
    assert.equal(host.data.sheet, '课程详情')
    assert.equal(host.data.sheetDragging, false)
    host.sheetStart(touch(0))
    host.sheetMove(touch(32, 60))
    host.sheetEnd(touch(32, 66))
    assert.match(host.data.sheetStyle, /100%/)
    host.sheetCancel()
    pending()
    assert.equal(host.data.sheet, '课程详情')
  } finally {
    global.setTimeout = timer
  }
})

test('Android 系统换色保留页面实例，重建时只恢复允许的页面与课表位置', () => {
  const original = { wx: global.wx, App: global.App, getCurrentPages: global.getCurrentPages }
  const home = { route: 'pages/index/index', data: {
    tab: 0, week: 10, day: 4, daily: true, term: '2026-2027-1', password: 'private',
  } }
  const page = { route: 'pages/feature/feature', data: { title: '设置', dark: false, word: 'private', campus: 1 },
    setData(patch) { Object.assign(this.data, patch) } }
  const cache = {}
  let theme = 'light', app
  try {
    global.App = a => { app = a }
    global.getCurrentPages = () => [home, page]
    global.wx = {
      getDeviceInfo: () => ({ platform: 'android' }),
      getAppBaseInfo: () => ({ theme }),
      getStorageSync: k => cache[k], setStorageSync: (k, v) => { cache[k] = v },
      removeStorageSync: k => { delete cache[k] },
    }
    require('../miniprogram/app.ts')
    const { takePosition } = require('../miniprogram/theme-resume.ts')
    const launch = (query = {}) => app.onLaunch({ path: home.route, query })
    launch()
    app.onShow()
    theme = 'dark'
    app.onThemeChange({ theme })
    assert.equal(page.data.dark, true)
    assert.equal(page.data.word, 'private')
    assert.equal(page.data.campus, 1)
    app.onHide()
    assert.ok(!JSON.stringify(cache).includes('private'))
    launch()
    const saved = takePosition()
    assert.equal(saved.title, '设置')
    assert.equal(saved.week, 10)
    assert.equal(saved.day, 4)
    assert.equal(takePosition(), undefined)
    app.onShow()
    app.onHide()
    launch()
    assert.equal(takePosition(), undefined)
    app.onHide()
    theme = 'light'
    launch({ external: '1' })
    assert.equal(takePosition(), undefined)
    app.onHide()
    cache.androidThemeResume.at -= 91000
    theme = 'dark'
    launch()
    assert.equal(takePosition(), undefined)
    page.data.title = '登录'
    app.onHide()
    theme = 'light'
    app.onThemeChange({ theme })
    launch()
    assert.equal(takePosition().title, '')
  } finally { Object.assign(global, original) }
})

test('自定义色与旧版主题色在偏好更新后保持原始种子', () => {
  const { prefs, savePrefs } = require('../miniprogram/state.ts')
  const old = global.wx
  let stored = { accent: '#8260ac' }
  try {
    global.wx = { getStorageSync: () => stored, setStorageSync: (_, value) => { stored = value } }
    assert.equal(prefs('light').colorSeed, '8260AC')
    assert.equal(prefs('dark').accent, '#d9b9ff')
    savePrefs({ colorSeed: 'FF14C375' })
    const first = prefs('light')
    savePrefs({ campus: 1 })
    assert.equal(prefs('dark').colorSeed, 'FF14C375')
    assert.equal(prefs('light').accent, first.accent)
    assert.equal(stored.colors, undefined)
    assert.notEqual(first.colors.tertiaryContainer, prefs('dark').colors.tertiaryContainer)
  } finally { global.wx = old }
})

test('非连续节次按实际顺序显示每节时间', () => {
  const { decorate } = require('../miniprogram/planner.ts')
  const course = { title: '课', day: 1, weeks: '1-18周' }
  const row = sections => decorate([{...course, sections}], {}, 1, 0)[0]
  assert.equal(row([4, 2]).periods, '2、4')
  assert.equal(row([4, 2]).time, row([2]).time + ' · ' + row([4]).time)
  assert.equal(row([4, 3]).periods, '3–4')
})

test('课表配色保留历史编号，周日选项与原版顺序一致', () => {
  const { savedStyles, cardOptions, weekStyles, dayStyles, courseColor } = require('../miniprogram/planner.ts')
  const { colorScheme } = require('../miniprogram/theme.ts')
  const previous = global.wx
  try {
    let stored
    global.wx = { getStorageSync: () => stored }
    assert.deepEqual(savedStyles(), { weekStyle: 4, dayStyle: 3 })
    for (const week of [0, 1, 2, 4]) for (const day of [0, 2, 3, 4]) {
      stored = { week, day }
      assert.deepEqual(savedStyles(), { weekStyle: week, dayStyle: day })
    }
    stored = { week: 3, day: 1 }
    assert.deepEqual(savedStyles(), { weekStyle: 4, dayStyle: 3 })
    for (const dark of [false, true]) {
      const c = colorScheme('C04D73', dark)
      const options = styles => cardOptions(styles, c, dark)
      assert.deepEqual(options(weekStyles).map(x => x.label), ['经典（2025）', '纯色', '主题多色', '按课程配色'])
      assert.deepEqual(options(dayStyles).map(x => x.label), ['经典（2025）', '纯色', '默认底色', '按课程配色'])
      assert.deepEqual(options(weekStyles)[0].swatches, [courseColor(4, 0, dark, c), c.surfaceVariant, c.primary])
      assert.equal(courseColor(1, 0, dark, c, '大学英语'), courseColor(1, 8, dark, c, '大学英语'))
    }
  } finally { global.wx = previous }
})
test('经典课表将底色预合成为实色，避免下层课程和重叠标记透出', () => {
  const { courseColor, classicStyle } = require('../miniprogram/planner.ts')
  for (const [surface, expected] of [['#ffffff', '#99bbee'], ['#000000', '#002255']]) {
    const colors = { secondaryContainer: '#0055d5', surface }
    assert.equal(courseColor(classicStyle, 0, surface === '#000000', colors), expected)
  }
})
test('经典课表导出使用主题底色、描边和主色文字', () => {
  const { paintSchedule } = require('../miniprogram/poster.ts')
  const { colorScheme } = require('../miniprogram/theme.ts')
  for (const dark of [false, true]) {
    const colors = colorScheme('2642A4', dark)
    const color = require('../miniprogram/planner.ts').courseColor(4, 0, dark, colors)
    assert.match(color, /^#[0-9a-f]{6}$/)
    const fills = [], lines = [], labels = []
    const ctx = {
      globalAlpha: 1,
      beginPath() {}, moveTo() {}, arcTo() {}, closePath() {}, fillRect() {},
      fill() { fills.push([this.fillStyle, this.globalAlpha]) },
      stroke() { lines.push(this.strokeStyle) },
      fillText(text) { labels.push([text, this.fillStyle]) },
      measureText() { return { width: 40 } },
    }
    paintSchedule({ getContext: () => ctx }, {
      colors, dark, week: 0, weekStyle: 4, days: Array(7).fill({}), slots: [],
      cards: [{ on: true, day: 2, top: 0, height: 12, layerTop: 0, layerHeight: 12, from: 1, to: 2, matches: [0], short: '课', place: '校', color }],
    })
    assert.deepEqual(fills[0], [color, 1])
    assert.deepEqual(lines, [colors.surfaceVariant])
    assert.deepEqual(labels.at(-1), ['校', colors.primary])
    assert.equal(ctx.globalAlpha, 1)
  }
})

test('课表第零周是开学前一周，未知周次保留，全角和单双周按教务格式判断', () => {
  assert.equal(active('1-18周', 0), false)
  assert.equal(active('待定', 0), true)
  assert.equal(active('第２－第１８周（双）[01-02]节；第3周', 16), true)
  assert.equal(active('第２－第１８周（双）[01-02]节；第3周', 15), false)
  assert.equal(active('第２－第１８周（双）[01-02]节；第3周', 3), true)
})
test('非本周课底色延伸到前卡背后，保留可见区域和各自详情', () => {
  const back = { ...courses[0], sections: [1, 2, 3, 4], weeks: '2-18周(双)' }
  const front = { ...back, title: '前课', sections: [1, 2], weeks: '1-17周(单)' }
  const [a, b] = layout([back, front], 1, 0, true, false)
  assert.deepEqual([a.on, a.matches, a.span], [true, [1, 0], 2])
  assert.deepEqual([b.on, b.matches, b.span, b.from, b.to, b.insetTop], [false, [0], 4, 3, 4, 50])
  assert.equal(b.layerTop, a.layerTop)
  assert.equal(b.layerHeight, a.height * 2)
  assert.equal(layout([back, front], 1, 0, true, true).length, 1)
})

test('选课课表按最长课程名拆分，重名或无匹配时仅展示原始数据', () => {
  const { cellEntries } = require('../miniprogram/enrollment.ts')
  const courses = [{title:'高数'}, {title:'高数', id:2}, {title:'高数 A', room:'A302'}]
  const rows = cellEntries('高数 A（1班）\n旧教室\n高数\nB101\n\n其他\nC301', courses)
  assert.equal(rows.length, 3)
  assert.equal(rows[0].course, courses[2])
  assert.equal(rows[0].room, 'A302')
  assert.equal(rows[1].course, undefined)
  assert.equal(rows[1].room, 'B101')
  assert.equal(rows[2].course, undefined)
})

test('课表导出比例和自动模式系统栏留白', () => {
  const { posterSize } = require('../miniprogram/poster.ts')
  const sizes = [0,1,2,3,4].map(i => posterSize(i,360,800,3,88,20))
  assert.deepEqual(sizes.map(s=>[s.width,s.height]), [[1080,2400],[1800,3200],[1800,2400],[2160,2160],[3200,1800]])
  assert.equal(sizes[0].top,264)
  assert.equal(sizes[0].bottom,60)
  assert.ok(sizes.slice(1).every(s=>!s.top&&!s.bottom))
})
test('校历跨月节日合并与调休', () => {
  const days = calendarGrid({first:'2026-12-28',last:'2027-02-14'}).flatMap(r=>r.days)
  assert.equal(days[0].previous,'12月')
  assert.equal(days[4].holiday,'元旦 · 休')
  assert.equal(days[4].span,3)
  assert.equal(days.find(d=>d.value==='2027-01-31').work,true)
})

const { readExamRows } = require('../miniprogram/exam-workbook.ts')
const { parseExamTable, matchExams, mergeExams, cetTimes } = require('../miniprogram/exam-import.ts')
const workbook = require('./exam-fixture.cjs')
const examRows = [
  ['2026-2027学年第一学期学校集中考试安排表'],
  '课程编号 课程名称 开课院系 授课教师 教学班名称 考场所在校区 考试日期 考试时间'.split(' '),
  ['001', '微积分Ⅰ', '数学学院', '张教授、王讲师', '甲班，乙班', '佛山校区', '2027-01-04', '08:40～10:40'],
  ['001', '微积分Ⅰ', '数学学院', '林', '丙班', '广州校区', '2027-01-04', '08:40~10:40'],
  ['001', '微积分Ⅰ', '数学学院', '林', '丁班', '广州校区', '2027-01-05', '09:00~11:00'],
]
test('学校集中考试 XLS 跨段读取，拒绝损坏扇区、错误学年和日期', () => {
  const file = workbook(examRows)
  const table = parseExamTable(readExamRows(file))
  assert.equal(table.term, '2026-2027-1')
  assert.deepEqual(table.records, examRows.slice(2))
  new DataView(file).setInt32(520, 2, true)
  assert.throws(() => readExamRows(file))
  assert.throws(() => parseExamTable([['2026-2029学年第二学期'], ...examRows.slice(1)]))
  const bad = structuredClone(examRows)
  bad[2][6] = '2027-02-30'
  assert.throws(() => parseExamTable(bad))
})
test('考试场次按整个教师团队匹配，保留班级、校区和手动决定，换教师后重新匹配', () => {
  const table = parseExamTable(examRows)
  const enrolled = [{ title: '微积分 I', teacher: '王, 张' }]
  const matched = matchExams(table, enrolled)
  assert.equal(matched.length, 2)
  assert.equal(matched[0].selected, true)
  assert.equal(matched[0].exam.campus, '佛山校区')
  assert.match(matched[0].detail, /丙班/)
  const ambiguous = matchExams(table, [{ title: '微积分 I', teacher: '林' }])
  assert.ok(ambiguous.every(o => o.review && !o.selected))
  const choice = ambiguous[1]
  table.choices[choice.key] = { teachers: choice.teachers, row: choice.row }
  assert.ok(matchExams(table, [{ title: '微积分 I', teacher: '林' }])[1].selected)
  assert.ok(matchExams(table, enrolled)[0].selected)
  assert.ok(matchExams(table, [{ ...enrolled[0], badge: '蹭' }]).every(o => !o.selected))
})
test('教务、手动、预排按优先级合并，无课表和选择时浏览全表', () => {
  const table = parseExamTable(examRows)
  const options = matchExams(table, [])
  assert.equal(mergeExams([], [], options, false, false).browse, true)
  options[0].selected = true
  const manual = { title: '微积分 I', exam: { id: '', manual: 'abc' } }
  const official = { title: '同名课程', exam: { id: '001' } }
  assert.deepEqual(mergeExams([], [manual], options, true, false).rows, [manual])
  assert.deepEqual(mergeExams([official], [], options, true, false).rows, [official])
  assert.deepEqual(mergeExams([{ title: '微积分Ⅰ', exam: { id: '999' } }], [manual], options, false, false).rows.length, 1)
})
test('四六级时间只匹配当前学期，口试需手动填写时间', () => {
  const schedule = { name: '2026年下半年', rows: [{ detail: '12-19 上午：英语四级' }] }
  const t = '2026-2027-1'
  assert.equal(cetTimes('CET-4', t, schedule).date, '2026-12-19')
  assert.equal(cetTimes('英语四级', '2026-2027-2', schedule).date, '')
  assert.equal(cetTimes('英语六级', t).to, '17:25')
  assert.equal(cetTimes('CET-SET6', t).oral, true)
  assert.equal(cetTimes('大学日语四级', t).to, '11:10')
  assert.equal(cetTimes('英语六级辅导', t), null)
})

test('周视图与导出共享节次位置，隔节间距、行距和跨行叠课按实际高度计算', () => {
  const {weekGrid, weekBox, compactRoom} = require('../miniprogram/calendar.ts')
  for (const w of [320, 390, 600, 700, 816, 1344]) {
    const g = weekGrid(w, 560)
    const cell = (from, to = from) => weekBox(g,{from,to,day:6})
    assert.equal(cell(1).y,6)
    assert.ok(Math.abs(cell(2).y-cell(1).y-cell(1).height-2)<1e-6)
    assert.ok(Math.abs(cell(3).y-cell(2).y-cell(2).height-8)<1e-6)
    assert.ok(Math.abs(cell(12).y+cell(12).height-554)<1e-6)
    assert.ok(Math.abs(cell(1).x+cell(1).width+g.inset-w)<1e-6)
    const overlap = weekBox(g,{first:1,last:4,from:3,to:4,day:6})
    assert.equal(overlap.y+overlap.insetTop,cell(3).y)
    assert.equal(overlap.height,cell(1,4).height)
  }
  assert.equal(compactRoom('北二（BE2）402-1-实验室'),'北二\n402-1')
  assert.equal(compactRoom('一教A301'),'一教\nA301')
  assert.equal(compactRoom('自定义203'),'自定义203')
})

test('旧选课页兼容 GBK、额外参数和无链接的预告', () => {
  const { courseText } = require('../miniprogram/course-text.ts')
  assert.equal(courseText(Uint8Array.of(0xd1,0xa1,0xbf,0xce).buffer), '选课')
  assert.equal(courseText(new TextEncoder().encode('100% 选课').buffer), '100% 选课')
  const row = link => '<tr><td>2026-2027-1</td><td>第二轮</td><td>2026-12-21 09:00:30</td><td>2026-12-25 16:00</td><td></td><td></td><td>'+link+'</td></tr>'
  const items = selection.rounds(row('待开放') + row('<a href="/jsxsd/xsxk/xsxk_index.do?jx0502zbid=a&amp;x=a%2Bb">进入</a>'))
  assert.equal(items[0].id,'')
  assert.equal(items[1].entry,'xsxk/xsxk_index.do?jx0502zbid=a&x=a%2Bb')
  assert.throws(() => selection.rounds('系统繁忙'))
})

test('保留不可退课程，仅接受唯一且可用的退课标识', () => {
  const rows = ['<a href="view?jx0404id=x">详情</a>', '<button disabled onclick="tk(\'b\')">退课</button>',
    '<a href="xstkOper?jx0404id=a" onclick="xstk(\'b\')">退选</a>',
    '<button onclick="return xstkOper(\'a\', this);">退课</button>',
    '<a href="xstkOper?jx0404id=b%2D2">退课</a>', '<button data-jx0404id="c">退选</button>']
  const html = rows.map(v => '<tr><td>01</td><td>数学</td><td>2</td><td></td><td>林</td><td>周一1-2<br>周二3-4</td><td>A1<br>B2</td><td>'+v+'</td></tr>').join('')
  const courses = selection.selectedRows(html)
  assert.deepEqual(courses.map(c => c.id), ['', '', '', 'a', 'b-2', 'c'])
  assert.equal(selection.timetable(courses.slice(0,1))[1][2], '数学\nB2')
  assert.throws(() => selection.selectedRows('系统繁忙'))
})
test('按课次纠正错位与重复，按天展开多列，连堂只导入一次', () => {
  const grid = selection.parseGrid('<tr><td>1-2节</td>'+ '<td colspan="3">错误</td>'.repeat(7)+'</tr>')
  assert.equal(grid[0].length,8)
  const c = {title:'英语',schedule:'1-9周 周天【1-4】节；10-16周 星期日 1、3节',room:'A1\nB2'}
  const rows = selection.timetable([c,c],grid)
  assert.equal(rows[0][1],'')
  assert.equal(rows[1][7],'英语\nA1\nB2')
  const lessons = selection.selectionLessons([c,c])
  assert.deepEqual(lessons.map(l => l.sections), [[1,2,3,4],[1,3]])
})

test('按北京时间倒计时，已到点但入口延迟发布时继续检查当前轮次', () => {
  const now = Date.parse('2026-12-21T01:00:00Z')
  const r = {id:'',start:'2026-12-21 09:00:00',end:'2026-12-25 16:00'}
  const next = {...r,start:'2026-12-22 09:00'}
  assert.equal(selection.openingPlan([next,r], now-1).next,r)
  assert.equal(selection.openingPlan([next,r], now).next,undefined)
  assert.equal(selection.openingPlan([{...r,id:'open'}], now).open.id,'open')
  assert.equal(selection.remainingTime(3600001),'01:00:01')
})

test('本地搜索允许跨字段多词匹配，单词内部按顺序匹配', () => {
  const c = {...selection.catalog()[0],code:'ABC123',room:'博学楼405'}
  assert.ok(selection.matches(c,'摄达 李溪 ac3 博5'))
  assert.ok(!selection.matches(c,'达摄'))
  assert.ok(!selection.matches(c,'达李'))
  assert.deepEqual(selection.searchTerms(' 林 ',' 数学 ',true),{course:'数学',teacher:'林'})
  assert.deepEqual(selection.searchTerms(' 数学 ',' 林 ',false),{course:'数学',teacher:'林'})
})

test('同名教学班按星期和节次区分，重复行不丢失详情，同格重名仍只读', () => {
  const a = {title:'数学',room:'101',schedule:'周三1-2',id:'a'}
  const b = {...a,id:'b',schedule:'周五3-4'}
  const entries = list => selection.cellEntries('数学\n101',list,'1-2',2)
  assert.equal(entries([a,a,b])[0].course.id,'a')
  assert.equal(entries([a,{...a,id:'b'}])[0].course,undefined)
})
test('已选列表忽略外围表格，区分 aria-disabled 的真假', () => {
  const row = flag => '<tr><td>A</td><td>数学</td><td>2</td><td></td><td></td><td></td><td></td><td><button aria-disabled="'+flag+'" onclick="tk(\'x\')">退课</button></td></tr>'
  const html = '<table><tr><td>导航</td><td>首页</td></tr></table><table>'+row('true')+row('false')+'</table><table><tr><td>合计</td><td>4</td></tr></table>'
  assert.deepEqual(selection.selectedRows(html).map(c=>c.id),['','x'])
})
