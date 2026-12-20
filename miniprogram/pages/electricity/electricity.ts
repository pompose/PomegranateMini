import { demo, owner, prefs, toast, updateNavigationTheme, Tap, Input } from '../../state'
import { chrome } from '../../workspace'
import { backActions, promptActions, initialPrompt, enterLayer, towardTop, tabStrip, toolbar, waveActions } from '../../navigation'
import { sheetActions, sheetData } from '../../sheet'
import { disposeRefresh, refreshActions } from '../../refresh'
import { pagerActions, pagerData, disposePager } from '../../pager'
import { hideSync, showSync } from '../../sync'
import { buildings, campusTime, Period, Reading, readings, roomCode, shiftDay, usage, validDay } from '../../electricity'
import { defaults, Room, rooms, newRoom, saveRooms, holidays, pollMeters, Options, active } from '../../meter-reminders'
import { meterLabels } from './labels'

// Keep a long custom query out of the view layer. Only mount one month of bars and rows at a time.
type Result = ReturnType<typeof usage>
function panelFor(result: Result, page = 0) {
  const bars = result.bars.slice(page * 31, (page + 1) * 31)
  return { ...result, bars, length: result.bars.length, page, pages: Math.ceil(result.bars.length / 31),
    first: bars[0].day.slice(5), last: bars[bars.length - 1].day.slice(5) }
}
type Panel = ReturnType<typeof panelFor>
type Change = { currentTarget: { dataset: { key: string } }; detail: { value: string } }
type Sheet = '' | 'rooms' | 'add' | 'settings' | 'threshold' | 'dates' | 'more'
function layout() {
  const l = meterLabels()
  const buttons = [{ label: l.info, icon: 'Info' }, { label: l.reload, icon: 'Refresh' },
    { label: l.more, icon: 'MoreVert' }]
  const view = chrome('用电查询', buttons)
  const tabs = [l.yesterday, l.week, l.month, l.range]
  return { ...view, l, tabs, strip: tabStrip(tabs, view),
    bar: toolbar(view.labels[view.title] || view.title, buttons, view.barSpace, view.demo),
    viewport: Math.max(200, (wx as typeof wx & { getWindowInfo(): { windowHeight: number } }).getWindowInfo().windowHeight - view.top - 48),
    buildingNames: [...buildings.map(n => n + l.block), l.custom] }
}
function summary(list: Room[]) {
  const l = meterLabels()
  const room = list[0]
  const options = room && room.options || defaults
  const threshold = options.low ? options.threshold : 20
  const saved = list.map(({ code }) => ({ code, label: +code.slice(0, 2) + l.block + ' · ' + code.slice(2) }))
  return { saved, code: room && room.code || '', options, threshold, enabled: active(options),
    warning: l.warning.replace('{n}', String(threshold)), notices: room && room.notices || [], holidays: holidays() }
}
function ranges(today: string, custom: Period | null) {
  const to = shiftDay(today, -1)
  return [1, 7, 30].map(days => ({ from: shiftDay(today, -days), to }) as Period | null).concat(custom)
}
function message(e: unknown) {
  const l = meterLabels()
  const errors: Record<string, string> = { building: l.building, room: l.missing, offline: l.offline, domain: l.domain }
  return errors[(e as Error).message] || l.response
}
const initialPanels = () => [null, null, null, null] as (Panel | null)[]
Page({
  ...waveActions, ...sheetActions, ...refreshActions, ...pagerActions, ...promptActions, ...backActions,
  data: {
    ...layout(), ...summary([]), ...sheetData, ...pagerData,
    prompt: initialPrompt, sheet: '' as Sheet, rearmingBack: false,
    periods: [] as (Period | null)[], today: '', custom: null as Period | null, from: '', to: '', fieldIndex: 0,
    block: -1, building: '', number: '', limit: '',
    latest: null as Reading | null, panels: initialPanels(), failed: [false, false, false, false],
    loading: false, error: false, pulling: false, syncText: '', syncVisible: false,
    scrollY: 0, showTop: false, height: 400, selected: '',
  },
  customResult: null as Result | null,
  revision: 0,
  position: 0,
  identity: '',
  pending: new Map<number, number>(),
  sequence: 0,
  visible: false,
  onLoad() {
    this.pending = new Map<number, number>()
    this.identity = owner()
    this.visible = true
    this.setData({ ...layout(), ...summary(rooms()) })
    void this.reload()
  },
  onShow() {
    this.visible = true
    updateNavigationTheme()
    const changed = this.identity !== owner()
    this.identity = owner()
    this.setData({ ...prefs(), demo: demo(), ...summary(rooms()) })
    if (changed || this.data.today !== campusTime().today) void this.reload()
  },
  onResize() {
    this.setData(layout(), () => this.measure())
  },
  onHide() {
    this.visible = false
    hideSync(this)
    this.stopWave()
    this.sheetCancel()
    this.pullCancel()
  },
  onUnload() {
    this.onHide()
    this.revision++
    disposePager(this)
    disposeRefresh(this)
  },
  back() {
    this.sheetCancel()
    if (this.data.prompt) return this.cancelPrompt()
    if (this.data.sheet === 'add' && this.data.code) return this.show('rooms')
    if (this.data.sheet === 'threshold') return this.show('settings')
    if (this.data.sheet) return this.setData({ sheet: '' })
    wx.navigateBack()
  },
  show(sheet: Sheet) {
    this.setData({ sheet })
    enterLayer(this, '.panel')
  },
  action(e: Tap) {
    const label = e.currentTarget.dataset.label
    const { l } = this.data
    if (label === l.reload) return this.pull()
    if (label === l.info) return this.ask({ title: l.info, content: l.explanation, showCancel: false })
    this.show('more')
  },
  pickRoom() {
    if (this.data.code) this.show('rooms')
    else this.addRoom()
  },
  addRoom() {
    this.setData({ block: -1, building: '', number: '' })
    this.show('add')
  },
  changeBuilding(e: Change) {
    this.setData({ block: +e.detail.value, building: buildings[+e.detail.value] || '' })
  },
  edit(e: Input) {
    this.setData({ [e.currentTarget.dataset.key]: e.detail.value })
  },
  saveRoom() {
    const { building, number, l } = this.data
    const code = roomCode(building, number)
    if (!code) return toast(['09', '22'].includes(number.length === 5 ? number.slice(0, 2) : building.padStart(2, '0'))
      ? l.unsupported : l.invalid)
    const list = rooms()
    if (!list.some(r => r.code === code)) list.push(newRoom(code))
    this.persist(list, list.length > 1 ? 'rooms' : '')
  },
  choose(e: Tap) {
    const list = rooms()
    const target = list.find(r => r.code === e.currentTarget.dataset.code)
    if (target) this.persist([target, ...list.filter(r => r !== target)], '')
  },
  remove(e: Tap) {
    const code = e.currentTarget.dataset.code
    const { l, saved } = this.data
    this.ask({ title: l.remove, content: saved.find(r => r.code === code)!.label + '\n' + l.removeHint,
      confirmText: l.remove, success: ({ confirm }) => {
        if (!confirm) return
        const list = rooms().filter(r => r.code !== code)
        this.persist(list, list.length ? 'rooms' : '')
      } })
  },
  persist(list: Room[], sheet: Sheet) {
    const changed = this.data.code !== (list[0] && list[0].code || '')
    try { saveRooms(list) } catch { return toast(this.data.l.fail) }
    this.setData({ ...summary(list), sheet })
    if (changed) void this.reload()
    else this.measure()
  },
  settings() {
    this.show('settings')
  },
  changeOptions(patch: Partial<Options>) {
    const list = rooms()
    const room = list[0]
    if (!room || room.code !== this.data.code) return
    room.options = { ...room.options, ...patch }
    room.checked = ''
    room.notices = room.notices.filter(n => room.options[n.kind] && !(n.kind === 'low' && patch.threshold))
    this.persist(list, 'settings')
    void pollMeters()
  },
  toggle(e: Tap) {
    const key = e.currentTarget.dataset.key as 'daily' | 'weekly' | 'monthly' | 'low'
    this.changeOptions({ [key]: !this.data.options[key] })
  },
  toggleHolidays() {
    try { wx.setStorageSync('electricity:holidays', !this.data.holidays) }
    catch { return toast(this.data.l.fail) }
    this.setData({ holidays: holidays() })
    void pollMeters()
  },
  changeTime(e: Change) {
    this.changeOptions({ [e.currentTarget.dataset.key]: e.detail.value })
  },
  editThreshold() {
    this.setData({ limit: String(this.data.options.threshold) })
    this.show('threshold')
  },
  saveThreshold() {
    const limit = this.data.limit.trim()
    if (!/^\d{1,5}(\.\d{1,2})?$/.test(limit) || Number(limit) <= 0) return toast(this.data.l.limit)
    this.changeOptions({ threshold: Number(limit) })
  },
  tapRange() {
    if (this.data.fieldIndex === 3) this.dates()
  },
  dates() {
    const range = this.data.custom || { from: shiftDay(this.data.today, -1), to: shiftDay(this.data.today, -1) }
    this.setData(range)
    this.show('dates')
  },
  changeDate(e: Change) {
    const date = e.detail.value
    if (e.currentTarget.dataset.key === 'from') this.setData({ from: date, to: date > this.data.to ? date : this.data.to })
    else this.setData({ to: date })
  },
  query() {
    const { from, to, today, custom } = this.data
    if (!validDay(from) || !validDay(to) || from < '2020-01-01' || to > today || to < from)
      return toast(this.data.l.dates)
    if (custom && custom.from === from && custom.to === to) {
      this.setData({ sheet: '', fieldIndex: 3 })
      return void this.loadPeriod(3)
    }
    this.setData({ periods: ranges(today, { from, to }), custom: { from, to }, sheet: '', fieldIndex: 3, selected: '' })
    this.customResult = null
    this.setData({ 'panels[3]': null })
    this.pending.delete(3)
    void this.loadPeriod(3)
  },
  segment(e: Tap) {
    const i = +e.currentTarget.dataset.i
    if (i === 3 && this.data.fieldIndex === 3) return this.dates()
    this.setData({ fieldIndex: i, selected: '' }, () => this.measure())
    if (i === 3 && !this.data.custom) return this.dates()
    void this.loadPeriod(i)
  },
  async pull() {
    this.setData({ sheet: '' })
    if (!this.data.code) return this.addRoom()
    if (!this.data.loading && !this.data.pulling) await this.reload(true)
  },
  async reload(refresh = false) {
    const version = ++this.revision
    this.pending.clear()
    if (!refresh) this.customResult = null
    const today = campusTime().today
    const { code, demo: example } = this.data
    hideSync(this)
    if (!refresh || today !== this.data.today) {
      this.setData({ latest: null, panels: initialPanels(), selected: '', fieldIndex: code ? this.data.fieldIndex : 0 })
    }
    this.setData({ today, periods: ranges(today, this.data.custom), loading: !!code, pulling: refresh, error: false, failed: [false, false, false, false] })
    if (!code) return
    try {
      const rows = await readings(code, { from: shiftDay(today, -8), to: today }, example)
      if (version !== this.revision) return
      const panels = initialPanels()
      const windows = ranges(today, this.data.custom)
      for (const i of [0, 1]) panels[i] = panelFor(usage(rows, windows[i]!))
      this.customResult = null
      this.setData({ latest: rows[rows.length - 1] || null, panels, loading: false })
      await this.loadPeriod(this.data.fieldIndex)
      if (version !== this.revision) return
      this.setData({ pulling: false })
      if (this.visible) showSync(this, Date.now(), false, this.data.l.updated + ' · ' + campusTime().time)
    } catch (e) {
      if (version !== this.revision) return
      this.setData({ loading: false, pulling: false, error: true })
      if (this.visible) toast(message(e))
    }
  },
  async loadPeriod(i: number) {
    const { today, custom, code, panels } = this.data
    const range = ranges(today, custom)[i]
    if (this.data.loading || !code || !range || this.pending.has(i)) return
    if (panels[i]) return this.measure()
    const version = this.revision
    const token = ++this.sequence
    const current = () => version === this.revision && this.pending.get(i) === token
    this.pending.set(i, token)
    this.setData({ ['failed[' + i + ']']: false })
    try {
      const rows = await readings(code, { from: shiftDay(range.from, -1), to: range.to }, demo())
      if (current()) {
        const result = usage(rows, range)
        if (i === 3) this.customResult = result
        this.setData({ ['panels[' + i + ']']: panelFor(result) })
      }
    } catch (e) {
      if (!current()) return
      this.setData({ ['failed[' + i + ']']: true })
      if (this.visible && this.data.fieldIndex === i) toast(message(e))
    } finally {
      if (current()) {
        this.pending.delete(i)
        if (this.data.fieldIndex === i) this.measure()
      }
    }
  },
  retryPeriod() { void this.loadPeriod(this.data.fieldIndex) },
  meterUpdated(code: string, rows: Reading[]) {
    if (code !== this.data.code) return
    this.setData(summary(rooms()))
    const latest = rows[rows.length - 1]
    if (latest && latest.day === campusTime().today && !this.data.loading &&
      (this.data.today !== latest.day || !this.data.latest || this.data.latest.day !== latest.day)) void this.reload(true)
  },
  turn(e: Tap) {
    const result = this.customResult
    const page = +e.currentTarget.dataset.page
    if (!result || page < 0 || page * 31 >= result.bars.length) return
    this.setData({ 'panels[3]': panelFor(result, page), selected: '' }, () => this.measure())
  },
  selectDay(e: Tap) {
    const day = e.currentTarget.dataset.day
    const panel = this.data.panels[this.data.fieldIndex]
    const bar = panel && panel.bars.find(b => b.day === day)
    if (!bar) return
    this.setData({ selected: this.data.selected === day ? '' : day,
      marker: day.slice(5) + ' · ' + (bar.value ? bar.value + ' ' + this.data.l.unit : this.data.l.unknown) })
  },
  periodSettled(e: { detail: { current: number } }) {
    this.pagerSettled(e)
    // Skyline can report a zero-sized item until the swiper finishes mounting it.
    if (e.detail.current === this.data.fieldIndex) this.measure()
  },
  measure() {
    const i = this.data.fieldIndex
    this.createSelectorQuery().select('#meterBody' + i).boundingClientRect().exec(results => {
      const body = results[0]
      if (this.data.fieldIndex !== i || !body || !body.height) return
      const hasRange = i > 0 && !!this.data.periods[i]
      const height = Math.max(this.data.viewport - (hasRange ? 43 : 3), Math.ceil(body.height))
      if (height !== this.data.height) this.setData({ height })
    })
  },
  scroll(e: { detail: { scrollTop: number } }) {
    const showTop = towardTop(e.detail.scrollTop, this.position, this.data.showTop)
    this.position = e.detail.scrollTop
    if (showTop !== this.data.showTop) this.setData({ showTop })
  },
  toTop() {
    this.setData({ scrollY: this.position }, () => this.setData({ scrollY: 0, showTop: false }))
  },
})
