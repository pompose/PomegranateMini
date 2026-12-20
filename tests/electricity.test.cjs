const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
require.extensions['.ts'] = (m, file) => m._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
}).outputText, file)
const { roomCode, resolveBuilding, readings, usage, campusTime, shiftDay, meterUrl, recordsPage } =
  require('../miniprogram/electricity.ts')
const { periods, rooms, newRoom, saveRooms, paused, evaluate, nextCheck, watchMeters, pollMeters } =
  require('../miniprogram/meter-reminders.ts')
const range = { from: '2026-12-18', to: '2026-12-20' }
const encode = s => new TextEncoder().encode(s).buffer
const store = new Map()
const tick = () => new Promise(resolve => setImmediate(resolve))
const original = Date.now
test.beforeEach(() => {
  store.clear()
  global.wx = { getStorageSync: k => structuredClone(store.get(k)), setStorageSync: (k, v) => store.set(k, structuredClone(v)) }
  global.getCurrentPages = () => []
})
test.afterEach(() => {
  watchMeters(false)
  Date.now = original
  delete global.wx
  delete global.getCurrentPages
})

test('房间号补零、完整编号覆盖楼栋选择，自定义楼栋只接受唯一匹配', () => {
  assert.equal(roomCode('8', '507'), '08507')
  assert.equal(roomCode('8', '14607'), '14607')
  for (const invalid of ['00507', '09507', '22507', '0507', 'abcde', '507'])
    assert.equal(roomCode('', invalid), '')
  assert.equal(resolveBuilding('<form/>', '08').id, '5')
  const html = '<select id=buildingId><option value=123>29栋</option></select>'
  assert.equal(resolveBuilding(html,'29').id, '123')
  assert.throws(() => resolveBuilding(html,'08'), /building/)
  assert.throws(() => resolveBuilding('', '29'), /building/)
  assert.throws(() => resolveBuilding(html.replace('</select>', '<option value="1">29栋</select>'), '29'), /building/)
})
test('校园网独立会话，过期重登一次，按原样回传房名并读取所有分页', async () => {
  let opened = 0, pages = 0
  store.set('connection', 2)
  wx.request = o => {
    assert.ok(o.url.startsWith(meterUrl + '/'))
    const reply = (html, cookies = []) => o.success({ statusCode: 200, data: encode(html), cookies })
    if (o.method === 'GET') {
      assert.equal(o.header.Cookie, '')
      return reply('<select name="buildingId"><option value="1711">14栋</option></select>',
        ['sid=' + ++opened + '; Path=/cgcSims'])
    }
    assert.equal(o.header.Cookie, 'sid=' + opened)
    const data = new URLSearchParams(o.data)
    if (o.url.endsWith('/login.do')) {
      assert.equal(data.get('buildingId'), '1711')
      assert.equal(data.get('roomName'), '14607')
      return reply('<input value="1852" name="roomId"><input name="roomName" value="14607   ">')
    }
    assert.equal(data.get('roomId'), '1852')
    assert.equal(data.get('roomName'), '14607   ')
    assert.equal(data.get('beginTime'), range.from)
    assert.equal(data.get('endTime'), range.to)
    assert.equal(data.get('type'), '2')
    if (opened === 1) return reply('<form name=loginForm></form>')
    const second = ++pages === 2
    assert.equal(o.url, meterUrl + '/selectList.do' + (second ? '?pageNo=2' : ''))
    return reply('<table id="oTable"><tr><td>1</td><td>14607</td><td>54.94</td><td>448.78</td>' +
      '<td>503.72</td><td>2026-12-' + (second ? '19' : '18') + ' 10:00:01.0</td></tr></table><a href="?pageNo=2">')
  }
  const rows = await readings('14607', range, false)
  assert.equal(opened, 2)
  assert.equal(pages, 2)
  assert.deepEqual(rows.map(r => r.day), ['2026-12-18', '2026-12-19'])
  assert.equal(rows[0].time, '10:00')
  assert.equal(rows[1].total, '448.78')
  assert.equal(store.size, 1)
})
test('房间不匹配、分页异常、校园网不可达时拒绝结果', async () => {
  assert.throws(() => recordsPage('<table id=oTable></table>?pageNo=999', '14607'), /response/)
  wx.request = o => o.success({statusCode:200, data:encode(o.method === 'GET' ? '<form/>' :
    '<input name=roomId value=1><input name=roomName value=08507>')})
  await assert.rejects(readings('14607', range, false), /room/)
  wx.request = o => o.fail({errMsg:'request:fail url not in domain list'})
  await assert.rejects(readings('14607', range, false), /domain/)
  wx.request = o => o.fail({errMsg:'timeout'})
  await assert.rejects(readings('14607', range, false), /offline/)
})
test('充值不影响累计差值，抄表缺日或回退不按零计算，真实零用电可统计', () => {
  const rows = [
    { day:'2026-12-17', total:'100', remaining:'9' },
    { day:'2026-12-18', total:'102.86', remaining:'56.14' },
    { day:'2026-12-19', total:'102.86', remaining:'56.14' },
    { day:'2026-12-20', total:'0', remaining:'0' },
  ]
  const result = usage(rows, range)
  assert.deepEqual(result.bars.map(d => d.value), ['2.86', '0.00', ''])
  assert.equal(result.total,'2.86')
  assert.equal(result.average,'1.43')
  assert.equal(usage([rows[0],rows[2]], range).known,0)
})
test('演示读数按北京时间 10 点切换，和真实账号的宿舍及提醒隔离', async () => {
  Date.now = () => Date.parse('2026-12-20T01:59:00Z')
  assert.equal(campusTime().time,'09:59')
  store.set('demo',true)
  const list = rooms()
  list[0].options.daily = true
  saveRooms(list)
  assert.equal((await readings(list[0].code, range, true)).at(-1).day, '2026-12-19')
  Date.now = () => Date.parse('2026-12-20T02:00:00Z')
  assert.equal((await readings('14607', range, true)).at(-1).day, '2026-12-20')
  store.set('demo',false)
  assert.deepEqual(rooms(),[])
  saveRooms([newRoom('08507')])
  store.set('account','other')
  assert.deepEqual(rooms(),[])
  store.set('demo',true)
  assert.ok(rooms()[0].options.daily)
})
test('上周和上月按自然周期，跨年和闰日正确', () => {
  assert.deepEqual(periods('2027-01-01').weekly, { from:'2026-12-21', to:'2026-12-27' })
  assert.deepEqual(periods('2024-03-04').monthly, { from:'2024-02-01', to:'2024-02-29' })
  assert.equal(shiftDay('2024-03-01',-1),'2024-02-29')
})
test('低电量即时去重，报告等指定时刻且读数完整后生成，恢复后可再次提醒', async () => {
  const room = newRoom('14607')
  Object.assign(room.options, {low:true, daily:true, weekly:true, monthly:true, report:'12:30'})
  Date.now = () => Date.parse('2026-12-20T05:00:00Z')
  const rows = await readings('14607',{from:'2026-10-31',to:range.to},true)
  const check = time => evaluate(room,rows,range.to,time)
  const early = check('10:05')
  assert.deepEqual(early.added.map(n => n.kind),['low'])
  room.notices = early.notices
  assert.equal(check('10:06').added.length,0)
  assert.equal(evaluate(room,rows.slice(-2),range.to,'12:30').complete,false)
  const full = check('12:30')
  assert.deepEqual(full.added.map(n => n.kind),['daily','weekly','monthly'])
  room.notices = full.notices
  assert.deepEqual(check('12:31').added,[])
  rows.at(-1).remaining = '20'
  room.notices = check('13:00').notices
  rows.at(-1).remaining = '19.99'
  assert.deepEqual(check('13:00').added.map(n => n.kind),['low'])
})
test('默认寒暑假继续，关闭后只暂停相邻校历之间的空档', () => {
  store.set('account','1')
  store.set('dates:user-1:2025-2026-2',{first:'2026-03-01',last:'2026-07-18'})
  store.set('dates:user-1:2026-2027-1',{first:'2026-09-04',last:'2027-01-12'})
  assert.equal(paused('2026-08-20'),false)
  store.set('electricity:holidays',false)
  assert.equal(paused('2026-08-20'),true)
  assert.equal(paused('2026-10-01'),false)
  assert.equal(paused('2026-10-03'),false)
  store.delete('dates:user-1:2025-2026-2')
  assert.equal(paused('2026-08-20'),false)
})
test('前台补查多个宿舍，隐藏时暂停，重新进入不重复提醒', async () => {
  const notices = []
  wx.showToast = o => notices.push(o.title)
  store.set('demo',true)
  Date.now = () => Date.parse('2026-12-20T03:00:00Z')
  const list = rooms().concat(newRoom('08507'))
  list[0].options.low = true
  list[1].options.daily = true
  saveRooms(list)
  assert.equal(nextCheck(list[0],range.to,'10:04'),0)
  assert.equal(nextCheck(list[0],range.to,'10:05'),1)
  await pollMeters()
  assert.equal(notices.length,0)
  watchMeters(true)
  await tick()
  assert.equal(notices.length,1)
  assert.deepEqual(rooms().map(r => r.notices[0].kind),['low','daily'])
  watchMeters(false)
  watchMeters(true)
  await tick()
  assert.equal(notices.length,1)
})
