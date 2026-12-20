import { takePosition } from '../../theme-resume'
import { sheetActions, sheetData } from '../../sheet'
import { showSync, hideSync } from '../../sync'
import { refreshActions, disposeRefresh, trackingPull } from '../../refresh'
import {
  backActions,
  timetableToolbar,
  waveActions,
  badgeActions,
  inputActions,
  promptActions,
  initialPrompt,
  enterLayer,
} from '../../navigation'
import { logoutAccount, rememberId, savedProfiles } from '../../accounts'
import { activeRules } from '../../rules'
import { colorScheme } from '../../theme'
import { paintSchedule, posterSize, ratios } from '../../poster'
import { classicStyle, weekStyles, dayStyles, savedStyles, cardOptions, lessonId, decorate, planner, Edits } from '../../planner'
const changes = (term: string): Edits => wx.getStorageSync('edits:' + key(term)) || {}
import {
  Course,
  shorten,
  currentWeek,
  monday,
  semester,
  shift,
  slots, weekGrid, weekBox,
  weekdays,
} from '../../calendar'
import {
  versionLabel,
  parsePicker,
  picker,
  seed,
  account,
  demo,
  insets,
  moduleGrid,
  key,
  lessons,
  open,
  owner,
  palette,
  updateNavigationTheme,
  prefs,
  savePrefs,
  start,
  sync,
  Tap,
  Input,
  toast,
} from '../../state'
function lessonRoom(value: string, original: string, rules: ReturnType<typeof activeRules>) {
  return value.trim() === original.trim() ? shorten(original, rules) : value.trim()
}

function lessonDetails(rows: ReturnType<typeof decorate>, ids: number[]) {
  const rules = activeRules(owner())
  return rows
    .filter((c) => ids.includes(c.index))
    .sort((a, b) => Number(b.on) - Number(a.on))
    .map((c) => ({
      ...c,
      displayTitle: c.title === c.original ? shorten(c.title, rules, 1) : c.title,
      displayRoom: lessonRoom(c.room, c.originalRoom, rules),
      teachers: (c.teacher || '')
        .split(/[、,，;；/\n]+/)
        .map((name) => name.trim())
        .filter((name, i, all) => name && all.indexOf(name) === i),
    }))
}

const sections: [string, string, string, number[]][] = [
  [
    '校园工具',
    'OTP 紧急电话 教师信息 常用网站 校园地图 宿舍水电 图书馆 宣讲会',
    'Security Phone ContactPage Web Map ElectricBolt LocalLibrary Campaign',
    [0, 1, 12, 3, 4, 6, 5, 21],
  ],
  [
    '日常教务',
    '选课系统 全校课表 校历 考试安排 四六级 成绩 免听申请 教学通知',
    'School CalendarMonth CalendarMonth ContactPage Verified Assignment Assignment NotificationsActive',
    [10, 14, 13, 7, 8, 9, 19, 2],
  ],
  [
    '学业管理',
    '培养方案 执行计划 学业进度 学业预警 第二课堂 毕业审核',
    'MenuBook RocketLaunch TrendingUp NotificationsActive Groups School',
    [20, 15, 16, 18, 11, 17],
  ],
]
const modules = sections.map(([title, items, icons, ordinals]) => ({
  title,
  items: items.split(' ').map((name, i) => ({
    name,
    icon: icons.split(' ')[i] + ['', 'Blue', 'Pink'][ordinals[i] % 3],
    ink: 'moduleInk' + ordinals[i],
    shape: ordinals[i] % 12,
    experimental: ordinals[i] === 6,
  })),
}))
// Keep related pairs on the same grid row. The selection entrance spans two columns.
function moduleLayout(grid: ReturnType<typeof moduleGrid>, expanded: boolean) {
  return modules.map((section, i) => {
    const spans = expanded && grid.count > 1
      ? [[], [1, 2, 2, 2, 1], [2, 2, 1, 1]][i] : []
    let offset = 0
    let column = 0
    const groups = []
    while (offset < section.items.length) {
      const count: number = spans[groups.length] || 1
      const items = section.items.slice(offset, offset + count)
      const span = expanded && i === 1 && offset === 0 ? Math.min(2, grid.count) : count
      if (column + span > grid.count) column = 0
      groups.push({
        key: items[0].name, items, wide: span > count || grid.count === 1,
        left: column ? grid.gap : 0,
        width: span * grid.tile + (span - 1) * grid.gap,
      })
      offset += count
      column += span
    }
    return { ...section, groups }
  })
}
// Use a vector outline so the dash length and rounded corners survive Skyline rendering.
function otherWeekStroke(width: number, height: number, color: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect x=".5" y=".5" width="${width-1}" height="${height-1}" rx="12" fill="none" stroke="${color}" stroke-dasharray="4 3"/></svg>`
  return 'data:image/svg+xml;base64,' + wx.arrayBufferToBase64(new Uint8Array(Array.from(svg, c => c.charCodeAt(0))).buffer)
}
// The capsule is a reserved area, not part of the timetable toolbar's usable width.
function timetableInsets() {
  const metrics = insets()
  const { capWidth, statusHeight, capTop, capHeight } = metrics
  const windowWidth = metrics.barSpace + capWidth
  const railWidth = windowWidth >= 600 ? 80 : 0
  const w = windowWidth - railWidth
  const barSpace = w - capWidth
  const platform = wx as typeof wx & { getAppBaseInfo?(): { fontSizeSetting?: number } }
  const base = platform.getAppBaseInfo && platform.getAppBaseInfo()
  const fontScale = Math.max(1, ((base && base.fontSizeSetting) || 16) / 16)
  const grid = moduleGrid(w, fontScale)
  const expandedGrid = w >= 680
  const api = wx as typeof wx & { getWindowInfo(): ReturnType<typeof wx.getSystemInfoSync> }
  const windowInfo = api.getWindowInfo()
  const height = windowInfo.windowHeight
  const dockBottom = metrics.bottom + 16
  const compactHeight = height < 480
  const dateRowHeight = compactHeight ? 40 : 52
  // Reserve the 64px floating toolbar and 16px above it inside the list.
  const dockClearance = railWidth ? metrics.bottom + 16 : dockBottom + 64 + 16
  const below = barSpace < 210
  const toolbar = timetableToolbar(below ? w : barSpace)
  const barHeight = compactHeight ? 48 : 56
  const timetableTop = below
    ? metrics.top + barHeight
    : Math.max(metrics.top, statusHeight + barHeight)
  const toolbarCenter = below ? metrics.top + barHeight / 2 : capTop + capHeight / 2
  return {
    ...metrics,
    railWidth, paneWidth: w, grid, expandedGrid,
    modules: moduleLayout(grid, expandedGrid),
    dockBottom,
    dockClearance,
    dateRowHeight,
    timetableTop,
    toolbarCenter,
    moduleTop: Math.max(statusHeight + 8, capTop + capHeight / 2 - 12),
    versionTop: Math.max(16, capTop + capHeight + 6 - (statusHeight + 16)),
    ...toolbar,
    compactDates: compactHeight,
    ...dayStripLayout(w, false, 0),
    dateDiameter: Math.min(32, Math.floor((Math.min(w * 0.86, 336) - 32) / 7) - 2),
    toolbarBelow: below,
    menuRight: below ? 8 : Math.max(8, Math.min(capWidth, w - 272)),
    menuMaxHeight: Math.max(96, height - timetableTop - metrics.bottom - 8),
    fontScale,
    gridHeight: Math.max(480 * fontScale + 52, height - timetableTop - dateRowHeight - dockClearance),
  }
}
// Day zero is the Monday of academic week 0, including after manual calibration.
const timetableDays = 21 * 7
// TimetableDayDates sizes seven chips with six 4px gaps, then centers
// the selected item using the actual number visible on narrow screens.
function dayStripLayout(width: number, historical: boolean, selected: number) {
  const dayInset = 8 + 8 * Math.min(1, Math.max(0, (width - 600) / 200))
  const available = width - 2 * dayInset - (historical ? 0 : 40)
  const dayStride = Math.max(44, (available + 4) / 7)
  const count = Math.max(1, Math.round((available + 4) / dayStride))
  const first = Math.max(0, Math.min(timetableDays - count, selected - Math.floor(count / 2)))
  return { dayInset, dayStride, dayScroll: first * dayStride }
}
function monthGrid(origin: number, selection: number, page: number) {
  const first = new Date(origin)
  const last = shift(first, timetableDays - 1)
  const chosen = shift(first, selection)
  const month = new Date(page)
  const startOfMonth = new Date(month.getFullYear(), month.getMonth(), 1)
  const nextMonth = new Date(month.getFullYear(), month.getMonth() + 1, 1)
  const start = monday(startOfMonth)
  const monthLabel = (d: Date) => d.getFullYear() + '年' + (d.getMonth() + 1) + '月'
  const dateLabel = (d: Date) => monthLabel(d) + d.getDate() + '日'
  // Count civil days, independent of changes to the local UTC offset.
  const dayNumber = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000
  return {
    origin,
    selection,
    page: +startOfMonth,
    label: monthLabel(month),
    chosen: dateLabel(chosen),
    previous: +startOfMonth > origin,
    next: +nextMonth <= +last,
    rows: Array.from({ length: 6 }, (_, row) =>
      weekdays.map((_, column) => {
        const date = shift(start, row * 7 + column)
        const index = dayNumber(date) - dayNumber(first)
        const visible = date.getMonth() === month.getMonth()
        return {
          index,
          label: visible ? dateLabel(date) : '',
          date: visible ? date.getDate() : 0,
          allowed: visible && index >= 0 && index < timetableDays,
        }
      }),
    ),
  }
}
const today = () => (new Date().getDay() + 6) % 7
function semesterChoices(selected: string, visibleTerms = 12) {
  const now = new Date()
  const current = semester(now)
  const names = new Set(Array.from({ length: visibleTerms }, (_, i) => semester(now, -i)))
  names.add(selected)
  const keys = new Set<string>(wx.getStorageInfoSync().keys)
  for (const prefix of ['lessons:', 'selectedLessons:', 'audits:']) {
    const base = prefix + key('')
    keys.forEach((k) => {
      if (!k.startsWith(base)) return
      const term = k.slice(base.length)
      if (/^\d{4}-\d{4}-[12]$/.test(term)) names.add(term)
    })
  }
  const terms = Array.from(names).sort().reverse().map((term) => {
    const id = key(term)
    const generated = keys.has('selectedLessons:' + id)
    return { term, current: term === current, generated, saved: generated || keys.has('lessons:' + id) }
  })
  return { terms, visibleTerms }
}

Page({
  ...inputActions,
  ...waveActions,
  ...refreshActions,
  ...backActions,
  ...sheetActions,
  ...badgeActions,
  ...promptActions,
  data: {
    ...sheetData,
    badgeId: '' as string | number,
    badgeFrame: 0,
    focusedInput: '',
    prompt: initialPrompt,
    ...timetableInsets(),
    timetableNote: '',
    termCaption: '',
    showReturn: false,
    hasSchedule: false,
    weekLayout: weekGrid(390, 560),
    otherWeekStrokes: {} as Record<number, string>,
    ...prefs(),
    palette,
    terms: [] as ReturnType<typeof semesterChoices>['terms'],
    visibleTerms: 12,
    autoGenerate: false,
    avatar: '',
    poster: '',
    ...picker(0, 1, 1),
    resetColorDraft: false,
    nickDraft: '',
    wallpaper: '',
    rotation: 0,
    avatarDialog: false,
    avatarProblem: '',
    avatarBusy: false,
    profileHeight: 180,
    profileScrollable: false,
    stackProfile: false,
    miniVersion: '',
    classicStyle,
    weekStyle: classicStyle,
    dayStyle: 3,
    weekOptions: [] as ReturnType<typeof cardOptions>,
    dayOptions: [] as ReturnType<typeof cardOptions>,
    exportStyle: classicStyle,
    ratios, exportModes: ['跟随主题','浅色','深色'],
    exportRatio: 0, exportMode: 0, reserveTop: true,
    editId: '',
    canRestore: false,
    invalidName: false,
    draft: { title: '', room: '', note: '' },
    dailyRows: [] as ReturnType<typeof planner>['dailyRows'],
    tab: 1,
    syncText: '',
    syncVisible: false,
    leavingTab: false,
    nav: ['ViewModule', 'Schedule', 'Face4'],
    navLabels: ['模块', '课表', '我'],
    dockCollapsed: false,
    demo: false,
    week: 1,
    displayWeek: 1,
    day: today(),
    daily: false,
    slide: 0,
    slideDaily: false,
    animateSlide: false,
    timetablePages: [] as {
      pageKey: string
      offset: number
      index: number
      cards: (ReturnType<typeof planner>['cards'][number] & { box: ReturnType<typeof weekBox> })[]
      dailyRows: ReturnType<typeof planner>['dailyRows']
    }[],
    term: semester(),
    weeks: Array.from({ length: 21 }, (_, i) => i),
    days: [] as { name: string; date: number; today: boolean }[],
    month: 1,
    dateDialog: null as ReturnType<typeof monthGrid> | null,
    dateOrigin: 0,
    dateStrip: [] as { name: string; date: number; month: number; today: boolean }[],
    dateLabels: weekdays,
    historical: false,
    slots: slots(0),
    cards: [] as ReturnType<typeof planner>['cards'],
    sheet: '',
    details: [] as ReturnType<typeof lessonDetails>,
    sharedTime: true,
    detailLimit: 0,
    roomPreview: '',
    name: '',
    user: '',
    savedProfiles: [] as ReturnType<typeof savedProfiles>,
    current: 1,
    identity: '',
    loading: false,
    pulling: false,
  },
  onResize() {
    const bounds = timetableInsets()
    this.setData({
      ...bounds,
      dockCollapsed: false,
      ...dayStripLayout(bounds.paneWidth, this.data.historical, this.data.slide),
    })
    this.render()
    if (this.data.tab === 2) this.profileLayout()
  },
  homeVisible: false,
  refreshingSchedule: '',
  demoLoadedAt: 0,
  // Keep this on the home page instance across tab changes, never in storage.
  lastShownTimestamp: 0,
  timetableStamp() {
    if (!this.homeVisible || this.data.tab !== 1 || this.data.pulling) return
    const id = key(this.data.term)
    const cache = 'lessons:' + id
    let time = 0
    if (demo()) {
      if (this.data.hasSchedule) {
        if (!this.demoLoadedAt) this.demoLoadedAt = Date.now()
        time = this.demoLoadedAt
      }
    } else if (account() && wx.getStorageSync(cache)) {
      time = Number(wx.getStorageSync(cache + ':time'))
    }
    if (!(time > 0)) {
      this.lastShownTimestamp = 0
      return hideSync(this)
    }
    const updating = this.refreshingSchedule === id
    // An existing progress caption must still finish if refresh kept the old cache.
    if (time === this.lastShownTimestamp && !updating && !this.data.syncText) return
    this.lastShownTimestamp = time
    showSync(this, time, updating)
  },
  onLoad() {
    const saved = takePosition()
    if (!saved) return
    const { tab, week, day, daily, term, title } = saved
    this.setData({ tab, week, day, daily, term, identity: owner(), current: currentWeek(start(term)) })
    if (title) wx.nextTick(() => {
      if (this.homeVisible && this.data.identity === owner()) open(title, term)
    })
  },
  onShow() {
    this.homeVisible = true
    updateNavigationTheme()
    if (this.data.tab === 2) this.startProfile()
    const reset = this.data.identity !== owner()
    if (reset) {
      this.demoLoadedAt = 0
      this.lastShownTimestamp = 0
      hideSync(this)
    }
    const term = reset ? semester() : this.data.term
    const now = currentWeek(start(term))
    this.setData({
      ...prefs(),
      ...timetableInsets(),
      identity: owner(),
      autoGenerate: !!wx.getStorageSync('generate:' + owner()),
      avatar: wx.getStorageSync('avatar:' + owner()) || '',
      poster: '',
      ...savedStyles(),
      demo: demo(),
      term,
      user: demo() ? '演示账号' : account(),
      name: wx.getStorageSync('nickname:' + owner()) || '小石榴',
      ...(reset ? { daily: !!wx.getStorageSync('timetableDayView') } : {}),
      ...(reset || now !== this.data.current ? { week: now, day: today(), sheet: '' } : {}),
    })
    this.render()
    this.timetableStamp()
  },
  render() {
    const { term, week, campus, colors, dark } = this.data
    const current = currentWeek(start(term))
    const origin = shift(monday(), -7 * current)
    const first = shift(origin, 7 * week)
    const dateStrip =
      this.data.dateOrigin === +origin && this.data.dateStrip[current * 7 + today()].today
        ? {}
        : {
            dateOrigin: +origin,
            dateStrip: Array.from({ length: timetableDays }, (_, i) => {
              const date = shift(origin, i)
              return {
                name: weekdays[i % 7],
                date: date.getDate(),
                month: date.getMonth() + 1,
                today: i === current * 7 + today(),
              }
            }),
          }
    const days = weekdays.map((name, i) => ({
      name,
      date: shift(first, i).getDate(),
      today: +first === +monday() && today() === i,
    }))
    const entries = lessons(term)
    const archived = term !== semester()
    const { daily, day } = this.data
    const slide = daily ? week * 7 + day : week
    const edits = changes(term),
      rules = activeRules(owner())
    // Keep the previous and next dates mounted throughout a horizontal drag.
    const currentPage = planner(entries, edits, this.data, rules)
    const count = daily ? timetableDays : 21
    const firstPage = Math.max(0, slide - 1)
    const length = Math.min(count, slide + 2) - firstPage
    const termCaption = entries.length && entries[0].badge === '选' ? term + ' · 选课生成' : archived ? term : ''
    const height = Math.max(480 * this.data.fontScale + 52, this.data.gridHeight - (termCaption ? 24 : 0))
    const weekLayout = weekGrid(this.data.paneWidth, height, this.data.fontScale)
    const otherWeekStrokes: Record<number, string> = {}
    const timetablePages = Array.from({ length }, (_, offset) => {
      const index = firstPage + offset
      const slot =
        index === slide
          ? currentPage
          : planner(
              entries,
              edits,
              {
                ...this.data,
                week: daily ? Math.floor(index / 7) : index,
                day: daily ? index % 7 : day,
              },
              rules,
            )
      return {
        // Week and day indices overlap. Keep their vertical scroll positions separate.
        pageKey: daily ? term + '-day-' + index : 'week-' + index,
        index,
        offset: index - slide,
        cards: daily ? [] : slot.cards.map(card => {
          const box = weekBox(weekLayout, card)
          const outline = Math.round(box.height)
          if (!card.on && !otherWeekStrokes[outline])
            otherWeekStrokes[outline] = otherWeekStroke(Math.round(box.width), outline, colors.outline)
          return { ...card, box, outline }
        }),
        dailyRows: daily ? slot.dailyRows.map((row) =>
          this.data.dayStyle === 3 && entries[row.index].badge !== '蹭'
            ? { ...row, color: '' }
            : row,
        ) : [],
      }
    })
    this.setData({
      weekLayout, otherWeekStrokes,
      hasSchedule: entries.length > 0,
      termCaption,
      timetableNote: wx.getStorageSync('timetableNote:' + key(term)) || '',
      days,
      ...dateStrip,
      ...dayStripLayout(this.data.paneWidth, archived, week * 7 + day),
      historical: archived,
      month: first.getMonth() + 1,
      slots: slots(campus),
      current,
      weekOptions: cardOptions(weekStyles, colors, dark),
      dayOptions: cardOptions(dayStyles, colors, dark),
      animateSlide: this.data.slideDaily === daily && Math.abs(slide - this.data.slide) === 1,
      slideDaily: daily,
      slide,
      timetablePages,
      ...currentPage,
    })
  },
  // Match FloatingToolbarDefaults.ScrollDistanceThreshold. Only the timetable
  // and profile use nested scrolling in Compose. The modules grid stays expanded.
  dockTop: 0,
  dockAnchor: 0,
  dockScroll(e: WechatMiniprogram.ScrollViewScroll) {
    if (this.data.railWidth || this.data.tab === 0 || this.data.sheet || this.data.dateDialog) return
    const top = Math.max(0, e.detail.scrollTop)
    this.dockTop = top
    if (this.data.dockCollapsed) {
      this.dockAnchor = Math.max(this.dockAnchor, top)
      if (top === 0 || this.dockAnchor - top >= 40) this.expandDock()
    } else {
      this.dockAnchor = Math.min(this.dockAnchor, top)
      if (top - this.dockAnchor >= 40) {
        this.dockAnchor = top
        this.setData({ dockCollapsed: true })
      }
    }
  },
  expandDock() {
    this.dockAnchor = this.dockTop
    if (this.data.dockCollapsed) this.setData({ dockCollapsed: false })
  },
  dockTimer: 0,
  tapDock(e: Tap) {
    if (this.data.railWidth) return this.tab(e)
    if (this.data.dockCollapsed) return this.expandDock()
    clearTimeout(this.dockTimer)
    if (+e.currentTarget.dataset.i === this.data.tab) return this.setData({ leavingTab: false })
    this.setData({ leavingTab: true })
    this.dockTimer = setTimeout(() => this.tab(e), 60)
  },
  tab(e: Tap) {
    const tab = +e.currentTarget.dataset.i
    if (tab === this.data.tab) return
    this.dockTop = this.dockAnchor = 0
    this.setData({ tab, sheet: '', dockCollapsed: false, leavingTab: false })
    if (tab === 1) this.timetableStamp()
    else hideSync(this)
    if (tab === 2) this.startProfile()
    else this.stopProfile()
  },
  onHide() {
    this.sheetCancel()
    this.homeVisible = false
    hideSync(this)
    this.pullCancel()
    clearTimeout(this.dockTimer)
    if (this.data.leavingTab) this.setData({ leavingTab: false })
    this.stopWave()
    this.resetBadge()
    this.stopProfile()
  },
  onUnload() {
    this.sheetCancel()
    this.homeVisible = false
    hideSync(this)
    disposeRefresh(this)
    clearTimeout(this.dockTimer)
    this.stopWave()
    this.resetBadge()
    this.stopProfile()
  },
  spinTimer: 0,
  dayTimer: 0,
  wallpaperRequest: 0,
  stopProfile() {
    clearInterval(this.spinTimer)
    clearInterval(this.dayTimer)
    this.wallpaperRequest++
  },
  profileLayout() {
    const api = wx as typeof wx & {
      getWindowInfo(): ReturnType<typeof wx.getSystemInfoSync>
      getAppBaseInfo?(): { fontSizeSetting?: number }
    }
    const w = api.getWindowInfo()
    const fontSize = (api.getAppBaseInfo && api.getAppBaseInfo().fontSizeSetting) || 16
    this.setData(
      {
        stackProfile: w.windowWidth - 32 < 320 || fontSize > 16 * 1.3,
        profileHeight: Math.round(
          144 + 36 * Math.min(1, Math.max(0, (w.windowHeight - this.data.top - 360) / 280)),
        ),
      },
      () => {
        if (this.data.tab !== 2) return
        const query = this.createSelectorQuery()
        query.select('.meScroll').boundingClientRect()
        query.select('.profile').boundingClientRect()
        query.exec(([viewport, content]) => {
          if (this.data.tab !== 2 || !viewport || !content) return
          const profileScrollable = content.height > viewport.height + 0.5
          if (profileScrollable !== this.data.profileScrollable) {
            this.setData({ profileScrollable })
            if (!profileScrollable) this.expandDock()
          }
        })
      },
    )
  },
  startProfile() {
    this.profileLayout()
    this.stopProfile()
    this.setData({ miniVersion: versionLabel() })
    // Keep each step below half a turn so the renderer cannot interpolate a full turn to zero.
    const spin = () => this.setData({ rotation: this.data.rotation - 45 })
    if (wx.nextTick)
      wx.nextTick(() => {
        if (this.data.tab === 2) spin()
      })
    this.spinTimer = setInterval(spin, 500)
    this.refreshWallpaper()
    this.dayTimer = setInterval(() => this.refreshWallpaper(), 60000)
  },
  refreshWallpaper() {
    const now = new Date()
    const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].join('-')
    const saved = wx.getStorageSync('dailyWallpaper')
    if ((saved == null ? undefined : saved.day) === day && saved.url) {
      if (!this.data.wallpaper) this.setData({ wallpaper: saved.url })
      return
    }
    const id = ++this.wallpaperRequest
    wx.request({
      url: 'https://cn.bing.com/HPImageArchive.aspx?format=js&idx=0&n=1&mkt=zh-CN',
      timeout: 10000,
      success: (r) => {
        if (id !== this.wallpaperRequest) return
        const images = (r.data as { images?: { urlbase: string }[] }).images
        const path = images && images[0] && images[0].urlbase
        if (path == null ? undefined : path.startsWith('/th?id=')) {
          const url = 'https://cn.bing.com' + path + '_UHD.jpg'
          this.setData({ wallpaper: url })
          wx.setStorageSync('dailyWallpaper', { day, url })
        } else this.dailyFallback()
      },
      fail: () => {
        if (id === this.wallpaperRequest) this.dailyFallback()
      },
    })
  },
  dailyFallback() {
    const url = 'https://cn.bing.com/th?id=OHR.' // Only use cached Bing archive entries.
    const saved = wx.getStorageSync('dailyWallpaper')
    if (
      !this.data.wallpaper &&
      ((saved == null ? undefined : saved.url) == null
        ? undefined
        : (saved == null ? undefined : saved.url).startsWith(url))
    )
      this.setData({ wallpaper: saved.url })
  },
  fallback() {
    const url = this.data.wallpaper
    if (url.endsWith('_UHD.jpg')) {
      this.setData({ wallpaper: url.replace('_UHD.jpg', '_1366x768.jpg') })
    } else this.setData({ wallpaper: '' })
    wx.removeStorageSync('dailyWallpaper')
  },
  show(e: Tap) {
    const sheet = e.currentTarget.dataset.name
    if (sheet === '课表备注' && !this.data.hasSchedule) return
    if (sheet === '课表设置') {
      const { week, current, term, day, daily } = this.data
      this.setData({
        showReturn: term === semester() && (week !== current || (daily && day !== today())),
      })
    }
    if (sheet === '卡片配色') {
      this.setData({ sheet })
      return enterLayer(this, '.promptBox', 'dialog')
    }
    if (sheet === '选择学期') {
      this.setData({ sheet, ...semesterChoices(this.data.term) })
    } else if (sheet === '喜欢的颜色') {
      this.setData({
        sheet,
        resetColorDraft: false,
        ...parsePicker(this.data.colorSeed.replace(/^FF(?=[A-F0-9]{6}$)/i, '')),
      })
    } else this.setData({ sheet, displayWeek: this.data.week })
    enterLayer(
      this,
      sheet === '课表设置' ? '.weekMenu' : '.sheet',
      sheet === '课表设置' ? 'dialog' : 'sheet',
    )
  },
  back(_origin?: unknown) {
    this.sheetCancel()
    if (this.data.prompt) return this.cancelPrompt()
    if (this.data.dateDialog) return this.cancelDates()
    if (this.data.avatarDialog) return this.closeAvatar()
    if (this.data.sheet === '修改课程信息') {
      this.setData({ sheet: '课程详情', editId: '', focusedInput: '' }, () => this.measureLessons())
      return
    }
    if (this.data.sheet === '修改昵称' && this.renameFromAccount) {
      this.setData({ sheet: '账号管理', focusedInput: '' })
      return
    }
    if (this.data.sheet) this.close()
  },
  close() {
    this.posterVersion++
    this.setData({ sheet: '', poster: '' })
  },
  posterVersion: 0,
  exportSchedule() {
    if (!this.data.hasSchedule) return
    this.setData({ exportRatio: 0, exportMode: 0, reserveTop: true })
    this.makePoster(this.data.weekStyle)
    enterLayer(this, '.sheet')
  },
  posterOption(e: Tap) {
    const { kind, i } = e.currentTarget.dataset
    if (kind === 'ratio') this.setData({ exportRatio: Number(i) })
    else if (kind === 'mode') this.setData({ exportMode: Number(i) })
    else if (!this.data.exportRatio) this.setData({ reserveTop: !this.data.reserveTop })
    else return
    this.makePoster(this.data.exportStyle)
  },
  sharePoster() {
    if (!this.data.poster) return
    if (!wx.showShareImageMenu) return this.previewPoster()
    wx.showShareImageMenu({ path: this.data.poster, fail: r => {
      if (!/cancel/.test(r.errMsg)) this.previewPoster()
    } })
  },
  exportPalette(e: Tap) {
    const style = Number(e.currentTarget.dataset.i)
    if (style !== this.data.exportStyle && weekStyles.includes(style)) this.makePoster(style)
  },
  makePoster(exportStyle: number) {
    const id = ++this.posterVersion
    this.setData({ sheet: '导出课表图片', poster: '', exportStyle })
    const valid = () => this.data.sheet === '导出课表图片' && id === this.posterVersion
    const fail = () => {
      if (valid()) {
        this.close()
        toast('图片生成失败，请重试')
      }
    }
    try {
      const create = wx.createOffscreenCanvas as unknown as (options: {
        type: '2d'
        width: number
        height: number
      }) => WechatMiniprogram.Canvas
      const { term, exportMode, exportRatio, reserveTop, timetableTop, statusHeight, bottom, colorSeed } = this.data
      const info = (wx as typeof wx & { getWindowInfo(): ReturnType<typeof wx.getSystemInfoSync> }).getWindowInfo()
      const size = posterSize(exportRatio, info.windowWidth, info.windowHeight, info.pixelRatio,
        reserveTop ? timetableTop : statusHeight, bottom)
      const canvas = create.call(wx, { type: '2d', width: size.width, height: size.height })
      const dark = exportMode ? exportMode === 2 : this.data.dark
      const snapshot = { ...this.data, hide: false, dark, colors: colorScheme(colorSeed, dark), weekStyle: exportStyle }
      const { cards } = planner(lessons(term), changes(term), snapshot, activeRules(owner()))
      paintSchedule(canvas, { ...snapshot, cards }, size)
      wx.canvasToTempFilePath({
        canvas,
        fileType: 'png',
        destWidth: size.width,
        destHeight: size.height,
        success: (r) => {
          if (valid()) this.setData({ poster: r.tempFilePath })
        },
        fail,
      })
    } catch {
      fail()
    }
  },
  previewPoster() {
    if (this.data.poster) wx.previewImage({ urls: [this.data.poster] })
  },
  savePoster() {
    if (!this.data.poster) return
    wx.saveImageToPhotosAlbum({
      filePath: this.data.poster,
      success: () => toast('图片已保存'),
      fail: () => toast('未保存图片，请检查相册权限'),
    })
  },
  changeAvatar() {
    this.setData({ avatarDialog: true, avatarProblem: '' })
    enterLayer(this, '.promptBox', 'dialog')
  },
  closeAvatar() {
    if (!this.data.avatarBusy) this.setData({ avatarDialog: false })
  },
  pickAvatar(e: Tap) {
    if (this.data.avatarBusy) return
    this.setData({ avatarBusy: true, avatarProblem: '' })
    const fail = (avatarProblem: string) => this.setData({ avatarBusy: false, avatarProblem })
    const key = 'avatar:' + owner(),
      old = this.data.avatar,
      fs = wx.getFileSystemManager()
    const commit = (path: string) => {
      if (key !== 'avatar:' + owner()) return fail('账号已切换，请重新选择。')
      try {
        wx.setStorageSync(key, path)
      } catch {
        if (path) fs.unlink({ filePath: path, fail: () => {} })
        return fail('头像保存失败，请重试。')
      }
      this.setData({ avatar: path, sheet: '', avatarBusy: false, avatarDialog: false })
      toast(path ? '头像已更新。' : '已恢复默认头像。')
      if (old && old !== path && old.startsWith(wx.env.USER_DATA_PATH + '/pom-avatar-'))
        fs.unlink({ filePath: old, fail: () => {} })
    }
    if (e.currentTarget.dataset.restore && old) return commit('')
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album'],
      sizeType: ['compressed'],
      fail: (r) => fail(r.errMsg.includes('cancel') ? '' : '无法选择头像，请重试。'),
      success: (result) => {
        const temp = result.tempFiles[0] == null ? undefined : result.tempFiles[0].tempFilePath
        if (!temp || key !== 'avatar:' + owner()) return fail('无法选择头像，请重试。')
        if (result.tempFiles[0].size > 10 * 1024 * 1024) return fail('头像图片不能超过 10 MB。')
        const path = wx.env.USER_DATA_PATH + '/pom-avatar-' + Date.now() + '.jpg'
        fs.copyFile({
          srcPath: temp,
          destPath: path,
          success: () => commit(path),
          fail: () => fail('头像保存失败，请重试。'),
        })
      },
    })
  },
  avatarError() {
    this.setData({ avatar: '' })
  },
  setHex(e: Input) {
    const state = parsePicker(e.detail.value)
    this.setData({ ...state, resetColorDraft: false })
    return state.hex
  },
  tone(e: WechatMiniprogram.TouchEvent) {
    const touch = e.touches[0] || e.changedTouches[0]
    if (!touch) return
    const { barSpace, capWidth, hue, alpha } = this.data
    const width = Math.min(640, barSpace + capWidth) - 48
    const clamp = (x: number) => Math.max(0, Math.min(1, x))
    // Measure after layout to account for keyboard, landscape and error hint changes.
    const x = touch.clientX,
      y = touch.clientY
    this.createSelectorQuery()
      .select('#tone')
      .boundingClientRect((rect) => {
        if (!rect || this.data.sheet !== '喜欢的颜色') return
        this.setData({
          resetColorDraft: false,
          ...picker(
            hue,
            clamp((x - rect.left - 12) / Math.max(1, (rect.width || width) - 24)),
            1 - clamp((y - rect.top - 12) / Math.max(1, rect.height - 24)),
            alpha === 'FF' ? '' : alpha,
          ),
        })
      })
      .exec()
  },
  hueChange(e: { detail: { value: number } }) {
    const { saturation, brightness, alpha } = this.data
    this.setData({
      resetColorDraft: false,
      ...picker(+e.detail.value, saturation, brightness, alpha === 'FF' ? '' : alpha),
    })
  },
  resetColor() {
    this.setData({ ...parsePicker(seed), resetColorDraft: true })
  },
  applyColor() {
    if (this.data.sheet !== '喜欢的颜色' || !this.data.validColor) return
    try {
      if (this.data.resetColorDraft) savePrefs({ colorSeed: '', accent: palette[0] })
      else savePrefs({ colorSeed: this.data.hex })
    } catch {
      return toast('颜色保存失败，请重试。')
    }
    updateNavigationTheme()
    this.setData({ ...prefs(), sheet: '' })
    this.render()
  },
  noop() {},
  go(e: Tap) {
    this.close()
    open(e.currentTarget.dataset.name, this.data.term)
  },
  mode(e: Tap) {
    if (this.data.daily === !!+e.currentTarget.dataset.i) return
    enterLayer(this, +e.currentTarget.dataset.i ? '.dayList' : '.grid', 'content')
    const daily = !!+e.currentTarget.dataset.i
    wx.setStorageSync('timetableDayView', daily)
    this.setData({ daily })
    this.render()
  },
  openDates() {
    const { historical, week, day, dateOrigin } = this.data
    if (historical) return
    const selected = week * 7 + day
    this.setData({
      dateDialog: monthGrid(dateOrigin, selected, +shift(new Date(dateOrigin), selected)),
    })
    enterLayer(this, '.promptBox', 'dialog')
  },
  monthStep(e: Tap) {
    const dialog = this.data.dateDialog
    const change = Number(e.currentTarget.dataset.n)
    if (!dialog || !(change === 1 ? dialog.next : change === -1 && dialog.previous)) return
    const page = new Date(dialog.page)
    page.setMonth(page.getMonth() + change)
    this.setData({ dateDialog: monthGrid(dialog.origin, dialog.selection, +page) })
  },
  pickDate(e: Tap) {
    const dialog = this.data.dateDialog
    const index = Number(e.currentTarget.dataset.i)
    if (
      !dialog ||
      !dialog.rows.some((row) => row.some((cell) => cell.allowed && cell.index === index))
    )
      return
    this.setData({ dateDialog: monthGrid(dialog.origin, index, dialog.page) })
  },
  cancelDates() {
    this.setData({ dateDialog: null })
  },
  confirmDate() {
    const dialog = this.data.dateDialog
    if (!dialog) return
    this.cancelDates()
    if (dialog.origin === this.data.dateOrigin && !this.data.historical)
      this.goToDay(dialog.selection)
  },
  stripSelect(e: Tap) {
    this.goToDay(Number(e.currentTarget.dataset.i))
  },
  goToDay(index: number) {
    if (!Number.isInteger(index) || index < 0 || index >= timetableDays) return
    this.setData({ week: Math.floor(index / 7), day: index % 7 })
    this.render()
  },
  selectDay(e: Tap) {
    enterLayer(this, '.dayList', 'content')
    this.setData({ day: +e.currentTarget.dataset.i, daily: true })
    this.render()
  },
  change(n: number) {
    if (this.data.daily) return this.goToDay(this.data.slide + n)
    const week = this.data.week + n
    if (week < 0 || week > 20) return
    this.setData({ week })
    this.render()
  },
  step(e: Tap) {
    this.change(+e.currentTarget.dataset.n)
  },
  slideTimetable(e: { detail: { source: string; current: number } }) {
    const { current, source } = e.detail
    if (trackingPull(this) || source !== 'touch' || current === this.data.slide || this.data.sheet) return
    if (this.data.daily) this.goToDay(current)
    else if (current >= 0 && current <= 20) {
      this.setData({ week: current })
      this.render()
    }
  },
  displayStep(e: Tap) {
    this.setData({
      displayWeek: Math.max(
        0,
        Math.min(20, this.data.displayWeek + Number(e.currentTarget.dataset.n)),
      ),
    })
  },
  displaySlide(e: { detail: { value: number } }) {
    this.setData({ displayWeek: +e.detail.value })
  },
  jump(e: Tap) {
    const week = +e.currentTarget.dataset.i
    if (this.data.sheet === '校准当前周')
      wx.setStorageSync('anchor:' + key(this.data.term), +shift(monday(), (1 - week) * 7))
    this.setData({ week, sheet: '', day: this.data.sheet === '选择周次' ? this.data.day : today() })
    this.render()
  },
  olderTerms() {
    this.setData(semesterChoices(this.data.term, this.data.visibleTerms + 12))
  },
  deleteTerm(e: Tap) {
    const entry = this.data.terms[Number(e.currentTarget.dataset.i)]
    const identity = owner()
    if (!entry || !entry.saved || identity !== this.data.identity) return
    const term = entry.term
    this.ask({
      title: '删除本地课表？',
      content: term + ' 的课表将从本机移除，需要时可重新下载。',
      confirmText: '删除',
      success: (r) => {
        if (!r.confirm || identity !== owner() || this.data.sheet !== '选择学期') return
        const id = key(term)
        wx.removeStorageSync('lessons:' + id)
        wx.removeStorageSync('lessons:' + id + ':time')
        wx.removeStorageSync('timetableNote:' + id)
        wx.removeStorageSync('selectedLessons:' + id)
        this.setData(semesterChoices(this.data.term, this.data.visibleTerms))
        if (term === this.data.term) {
          this.render()
          this.timetableStamp()
        }
      },
    })
  },
  term(e: Tap) {
    const term = e.currentTarget.dataset.name
    const historical = term !== semester()
    const position = this.data.daily && term === this.data.term
      ? {}
      : {
          week: historical ? (this.data.daily ? 1 : 0) : currentWeek(start(term)),
          ...(this.data.daily ? { day: historical ? 0 : today() } : {}),
        }
    this.setData({ term, ...position, sheet: '' })
    this.render()
    this.timetableStamp()
    if (!demo() && account() && !wx.getStorageSync('lessons:' + key(term))) this.refresh()
  },
  detail(e: Tap) {
    // A departing Sunday can still receive a tap while Monday slides into place.
    const dataset = e.currentTarget.dataset
    if (dataset.page != null && Number(dataset.page) !== this.data.slide) return
    if (!!dataset.daily !== this.data.daily) return
    enterLayer(this, '.sheet')
    const i = +e.currentTarget.dataset.i
    const ids = e.currentTarget.dataset.daily
      ? [i]
      : this.data.cards[i] == null
        ? undefined
        : this.data.cards[i].matches
    if (!ids) return
    this.showLessonDetails(ids)
  },
  showLessonDetails(ids: number[]) {
    const { term, week, campus } = this.data
    const details = lessonDetails(decorate(lessons(term), changes(term), week, campus), ids)
    if (!details.length) return
    const sharedTime = details.every(
      (c) => c.meeting === details[0].meeting && c.time === details[0].time,
    )
    this.setData({ sheet: '课程详情', details, sharedTime, detailLimit: 0 }, () =>
      this.measureLessons(),
    )
  },
  measureLessons() {
    if (this.data.sheet !== '课程详情' || !this.createSelectorQuery) return
    this.createSelectorQuery()
      .select('#lessonContent')
      .boundingClientRect((rect) => {
        if (!rect || this.data.sheet !== '课程详情') return
        const w = (
          wx as typeof wx & { getWindowInfo(): ReturnType<typeof wx.getSystemInfoSync> }
        ).getWindowInfo()
        const limit = Math.max(120, w.windowHeight - this.data.top - this.data.bottom - 108)
        if (rect.height > limit) this.setData({ detailLimit: limit })
      })
      .exec()
  },
  lessonLink(e: Tap) {
    const { name, word } = e.currentTarget.dataset
    if (!word) return
    wx.navigateTo({
      url:
        '/pages/feature/feature?title=' +
        encodeURIComponent(name) +
        '&word=' +
        encodeURIComponent(word),
    })
  },
  removeAudit(e: Tap) {
    const c = this.data.details[Number(e.currentTarget.dataset.i)],
      term = this.data.term,
      id = owner()
    if (!c || c.badge !== '蹭' || id !== this.data.identity) return
    this.ask({
      title: '移除蹭课',
      content: '从课表移除「' + c.title + '」？',
      confirmText: '移除',
      success: (r) => {
        if (!r.confirm || owner() !== id) return
        const k = 'audits:' + key(term),
          rows: Course[] = wx.getStorageSync(k) || []
        wx.setStorageSync(
          k,
          rows.filter((row) => lessonId(row) !== c.lessonId),
        )
        this.close()
        this.render()
      },
    })
  },
  logout() {
    const user = account()
    if (!user || demo()) return
    this.ask({
      title: '退出登录',
      content: '清除此账号的本地教务记录？',
      success: (r) => {
        if (!r.confirm || user !== account() || demo()) return
        logoutAccount()
        this.close()
        this.onShow()
      },
    })
  },
  editInfo(e: Tap) {
    const c = this.data.details[Number(e.currentTarget.dataset.i)]
    if (!c) return
    enterLayer(this, '.sheet')
    this.setData({
      sheet: '修改课程信息',
      canRestore: c.changed,
      invalidName: false,
      editId: c.lessonId,
      roomPreview: lessonRoom(c.room, c.originalRoom, activeRules(owner())),
      draft: { title: c.title, room: c.room, note: c.note },
    })
  },
  restoreInfo() {
    const c = this.data.details.find((r) => r.lessonId === this.data.editId)
    if (!c || !c.changed) return
    this.setData({
      draft: { title: c.original, room: c.originalRoom, note: '' },
      invalidName: false,
      roomPreview: shorten(c.originalRoom, activeRules(owner())),
    })
  },
  editText(e: Input) {
    if (e.currentTarget.dataset.k === 'title') this.setData({ invalidName: !e.detail.value.trim() })
    if (e.currentTarget.dataset.k === 'room') {
      const c = this.data.details.find((row) => row.lessonId === this.data.editId)
      if (c) this.setData({ roomPreview: lessonRoom(e.detail.value, c.originalRoom, activeRules(owner())) })
    }
    this.setData({ ['draft.' + e.currentTarget.dataset.k]: e.detail.value })
  },
  saveInfo() {
    const { editId, draft, term } = this.data
    if (!editId || this.data.identity !== owner()) return
    const edits = changes(term)
    const c = this.data.details.find((r) => r.lessonId === editId)
    if (!c || !draft.title.trim()) return
    if (
      draft.title.trim() === c.original &&
      draft.room.trim() === c.originalRoom &&
      !draft.note.trim()
    )
      delete edits[editId]
    else {
      edits[editId] = {
        title: draft.title.trim(),
        room: draft.room.trim(),
        note: draft.note.trim(),
      }
    }
    try {
      wx.setStorageSync('edits:' + key(term), edits)
    } catch (error) {
      toast('保存失败，请重试')
      return
    }
    const ids = this.data.details.map((row) => row.index)
    this.setData({ editId: '', focusedInput: '' })
    this.render()
    this.showLessonDetails(ids)
    toast('已保存课程信息')
  },
  setStyle(e: Tap) {
    const i = Number(e.currentTarget.dataset.i)
    if (!(this.data.daily ? dayStyles : weekStyles).includes(i)) return
    const styles = { week: this.data.weekStyle, day: this.data.dayStyle }
    if (this.data.daily) styles.day = i
    else styles.week = i
    wx.setStorageSync('cardStyles', styles)
    this.setData({ weekStyle: styles.week, dayStyle: styles.day, sheet: '' })
    this.render()
  },
  toggleBadge(e: Tap) {
    const k = e.currentTarget.dataset.k as 'showSelection' | 'showAudit'
    savePrefs({ [k]: !this.data[k] })
    this.setData(prefs())
    this.render()
  },
  toggleGenerate() {
    const autoGenerate = !this.data.autoGenerate
    wx.setStorageSync('generate:' + owner(), autoGenerate)
    this.setData({ autoGenerate })
    this.render()
    if (autoGenerate) {
      this.close()
      toast('请在「选课系统」中点击「刷新」，同步已选课程。')
    }
  },
  toggleOutside() {
    savePrefs({ hide: !this.data.hide })
    this.setData(prefs())
    this.render()
  },
  async pull() {
    if (this.data.loading || this.data.pulling || this.data.sheet || this.data.dateDialog) return
    this.setData({ pulling: true })
    try {
      await Promise.all([this.refresh(), new Promise((resolve) => setTimeout(resolve, 550))])
    } finally {
      this.setData({ pulling: false })
      this.timetableStamp()
    }
  },
  async refresh() {
    this.close()
    if (this.data.loading) return
    if (demo()) {
      this.demoLoadedAt = Date.now()
      this.render()
      if (!this.data.pulling) this.timetableStamp()
      if (!this.data.pulling) toast('演示数据已加载')
      return
    }
    if (!account()) {
      open('登录', this.data.term)
      return
    }
    const { term } = this.data
    const id = key(term)
    this.refreshingSchedule = id
    this.setData({ loading: true })
    if (this.data.pulling) hideSync(this)
    else this.timetableStamp()
    try {
      await sync(term)
      if (key(this.data.term) !== id) return
      this.render()

      toast('课表已更新')
    } catch (e) {
      if (key(this.data.term) !== id) return
      this.ask({
        title: '更新失败',
        content: (e as Error).message,
        confirmText: '登录',
        success: (r) => {
          if (r.confirm) open('登录', this.data.term)
        },
      })
    } finally {
      this.refreshingSchedule = ''
      this.setData({ loading: false })
      if (!this.data.pulling) this.timetableStamp()
    }
  },
  update(e: Tap) {
    const { name, value } = e.currentTarget.dataset
    const p = prefs()
    const v = name === 'accent' ? value : 1 - Number(p[name as 'gender'])
    savePrefs(name === 'accent' ? { colorSeed: String(value) } : { [name]: v })
    this.setData({ ...prefs(), sheet: '' })
    this.render()
  },
  accountMenu() {
    if (!this.data.user) return open('登录', this.data.term)
    this.setData({ sheet: '账号管理', savedProfiles: demo() ? [] : savedProfiles() })
    enterLayer(this, '.sheet')
  },
  useAccount(e: Tap) {
    const id = e.currentTarget.dataset.id
    if (!this.data.savedProfiles.some(p => p.id === id)) return
    this.close()
    wx.navigateTo({ url: '/pages/feature/feature?title=' + encodeURIComponent('登录') + '&user=' + id })
  },
  forgetAccount(e: Tap) {
    const id = e.currentTarget.dataset.id
    this.ask({
      title: '删除已保存的学号？', content: id + ' 将从登录列表移除，本机教务记录会保留。', confirmText: '删除',
      success: r => {
        if (!r.confirm || demo() || this.data.identity !== owner()) return
        rememberId(id, false)
        this.setData({ savedProfiles: savedProfiles() })
      },
    })
  },
  exitDemo() {
    if (!demo()) return
    wx.setStorageSync('demo', false)
    this.close()
    this.onShow()
  },
  renameFromAccount: false,
  rename() {
    this.renameFromAccount = this.data.sheet === '账号管理'
    enterLayer(this, '.sheet')
    this.setData({ sheet: '修改昵称', nickDraft: wx.getStorageSync('nickname:' + owner()) || '' })
  },
  editNick(e: Input) {
    this.setData({ nickDraft: e.detail.value.slice(0, 24) })
  },
  saveNick() {
    if (this.data.identity !== owner()) return this.close()
    const nick = this.data.nickDraft.trim(),
      key = 'nickname:' + owner()
    try {
      if (nick) wx.setStorageSync(key, nick)
      else wx.removeStorageSync(key)
    } catch {
      return toast('昵称保存失败，请重试。')
    }
    this.setData({ sheet: '', name: nick || '小石榴' })
  },
})
