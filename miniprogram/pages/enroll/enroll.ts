import { sheetActions, sheetData } from '../../sheet'
import { courseColor, classicStyle, savedStyles } from '../../planner'
import { hours } from '../../fixtures'
import { refreshActions, disposeRefresh } from '../../refresh'
import {
  towardTop,
  backActions,
  waveActions,
  tabStrip,
  inputActions,
  promptActions,
  initialPrompt,
  enterLayer,
} from '../../navigation'
import { disposePager, pagerActions, pagerData } from '../../pager'
import { activeRules } from '../../rules'
import { request, clean } from '../../academic'
import { weekdays, semester, shorten } from '../../calendar'
import { chrome, choices, refresh } from '../../workspace'
import {
  prefs,
  account,
  demo,
  owner,
  Tap,
  Input,
  open,
  toast,
  updateNavigationTheme,
} from '../../state'
import {
  schoolTime,
  openingPlan,
  remainingTime,
  categories,
  periods,
  blank,
  Course,
  Round,
  Credit,
  Saved,
  catalog,
  initial,
  courseStatus,
  change,
  matches,
  fuzzy,
  searchTerms,
  credits,
  timetable,
  parseGrid,
  roomSummary,
  cellEntries,
  rounds,
  selectedRows,
  selectionLessons,
  parseCredits,
  searchPage,
  operate,
} from '../../enrollment'
const bar = () => {
  const info = chrome('选课系统', [{ icon: 'Info', label: '选课说明' }, refresh])
  const width = Math.min(640, info.barSpace + info.capWidth)
  const filterInset = Math.min(24, Math.max(16, 16 + (width - 320) / 10))
  return { ...info, strip: tabStrip(tabs, info, 'course'), filterInset, filterWidth: width - 2 * filterInset }
}
type Display = Course & {
  archive?: string
  wrapActions: boolean
  short: string
  place: string
  canRegister: boolean
  canDrop: boolean
  status: string
  star: boolean
  checked: boolean
}
type Pick = { currentTarget: { dataset: { k: string; i: number } }; detail: { value: string } }
const tabs = ['收藏', '选课', '已选课程', '课表', '学分', '退课记录']
const mock = catalog()
// Keep history outside the active list so a reused teaching-class ID cannot enter a batch.
function archivedFavorites(identity: string, active: string) {
  const prefix = 'favorites:' + identity + ':'
  const keys = wx.getStorageInfoSync ? wx.getStorageInfoSync().keys : []
  return keys.filter(k => k.startsWith(prefix) && k !== 'favorites:' + active && !k.startsWith('favorites:' + active + ':')).sort().reverse()
    .flatMap(k => {
      const scope = k.slice('favorites:'.length)
      const term = k.slice(prefix.length).split(':')[0]
      const round: Round | undefined = wx.getStorageSync('favoriteRound:' + scope)
      const rows: Course[] = wx.getStorageSync(k)
      if (!Array.isArray(rows) || !/^\d{4}-\d{4}-[12]$/.test(term)) return []
      const expired = round && round.end && Date.parse(round.end.replace(' ', 'T') + '+08:00') < Date.now()
      const status = (expired || term < semester() ? '已过期' : '非当前轮次') + (round ? ' · ' + round.name : '')
      return rows.map(course => ({ course, term, status, key: scope + ':' + course.id }))
    })
}
Page({
  ...inputActions,
  ...waveActions,
  ...refreshActions,
  ...pagerActions,
  ...backActions,
  ...sheetActions,
  ...promptActions,
  data: {
    ...sheetData,
    ...pagerData,
    focusedInput: '',
    sheetHeight: 0,
    completed: 0,
    operationError: '',
    prompt: initialPrompt,
    ...bar(),
    hours,
    queries: ['', '', '', '', '', ''],
    filterSummary: '',
    allChecked: false,
    canBatch: false,
    favoriteFilter: 0,
    favoriteCounts: [0, 0, 0],
    favoriteLabels: ['全部', '待选', '待退'],
    dropping: false,
    positions: [0, 0, 0, 0, 0, 0],
    showTop: [false, false, false, false, false, false],
    tabs,
    current: 1,
    categories,
    category: 2,
    byTeacher: false,
    word: '',
    weekdays,
    days: ['全部星期', ...weekdays.map((d) => '星期' + d)],
    periods,
    campuses: ['全部校区', '广州校区', '佛山校区'],
    draft: blank,
    filters: blank,
    countdown: '',
    waitingFor: '',
    round: null as Round | null,
    loading: false,
    pulling: false,
    listReady: false,
    busy: false,
    login: false,
    error: '',
    hasMore: false,
    list: [] as Display[],
    archived: [] as ReturnType<typeof archivedFavorites>,
    previews: {} as Record<number, Display[]>,
    previewSchedule: [] as string[][],
    cellColors: [] as string[][],
    classicCells: false,
    cellFaces: [] as { title: string; room: string; count: number }[][],
    cellClocks: [] as string[][],
    cellDetails: [] as Display[],
    cellIndex: 0,
    previewCredits: [] as Credit[],
    scheduleRows: [] as string[][],
    credits: [] as Credit[],
    sheet: '',
    detail: null as Display | null,
    pending: [] as Course[],
    batch: false,
    preference: false,
    ranks: [] as number[],
    rankNames: ['第一志愿', '第二志愿', '第三志愿'],
    result: '',
  },
  offsets: [0, 0, 0, 0, 0, 0],
  openingTimer: 0,
  openingAt: 0,
  earlyCheck: 0,
  retries: 0,
  hidden: false,
  searchTimer: 0,
  version: 0,
  identity: '',
  term: '',
  storage: '',
  favoriteKey: '',
  submitted: {} as Record<string, number>,
  source: [] as Course[],
  selected: [] as Course[],
  favorites: [] as Course[],
  history: [] as ReturnType<typeof archivedFavorites>,
  saved: null as Saved | null,
  page: 0,
  localPages: {} as Record<number, { rows: Course[]; more: boolean }[]>,
  lastSearch: '',
  onLoad(options) {
    this.term = options.term || semester()
    this.start()
  },
  onShow() {
    this.hidden = false
    updateNavigationTheme()
    this.setData(prefs())
    this.refreshCellPalette()
    if (this.identity !== owner() || (this.data.login && account())) this.start()
    else if (this.openingAt) this.tick()
    else if (!this.data.busy && !this.saved && this.data.round &&
      schoolTime(this.data.round.end) <= Date.now()) this.start()
  },
  onResize() {
    this.setData(bar())
    if (this.data.round) this.apply()
  },
  onHide() {
    this.hidden = true
    clearTimeout(this.openingTimer)
    if (!this.data.round && this.data.loading) {
      this.version++
      this.openingAt = this.openingAt || Date.now()
      this.setData({ loading: false })
    }
    this.sheetCancel()
    this.pagerSettled()
    this.pullCancel()
  },
  onUnload() {
    this.hidden = true
    clearTimeout(this.openingTimer)
    this.sheetCancel()
    clearTimeout(this.searchTimer)
    disposeRefresh(this)
    disposePager(this)
    this.stopWave()
    this.version++
  },
  back(origin?: unknown) {
    this.sheetCancel()
    if (this.data.prompt) return this.cancelPrompt()
    if (this.data.busy) return
    if (this.reviewSource && this.data.sheet) {
      const detail = this.reviewSource
      this.reviewSource = null
      this.setData({ detail, sheet: detail.title, pending: [], ranks: [], operationError: '' })
      this.openPanel()
      return
    }
    if (this.data.sheet) this.close()
    else if (this.data.batch) this.cancel()
    else if (origin !== 'native') wx.navigateBack()
  },
  login() {
    open(this.data.error.includes('WebVPN') ? 'WebVPN' : '登录')
  },
  noop() {},
  openPanel(dialog = false) {
    enterLayer(this, '.panel', dialog ? 'dialog' : 'sheet')
    if (!wx.nextTick || !this.createSelectorQuery) return
    const sheet = this.data.sheet
    this.setData({ sheetHeight: 0 })
    wx.nextTick(() =>
      this.createSelectorQuery()
        .select('#sheetBody')
        .boundingClientRect((rect) => {
          if (rect && rect.height && this.data.sheet === sheet)
            this.setData({ sheetHeight: Math.ceil(rect.height) })
        })
        .exec(),
    )
  },
  locate() {
    const c = this.data.detail
    if (c && c.room)
      wx.navigateTo({
        url:
          '/pages/feature/feature?title=' +
          encodeURIComponent('校园地图') +
          '&word=' +
          encodeURIComponent(c.room),
      })
  },
  close() {
    if (this.data.busy) return
    this.reviewSource = null
    this.setData({ sheet: '', detail: null, cellDetails: [], cellIndex: 0, operationError: '' })
    if (!this.data.batch && this.data.pending.length) this.cancel()
    if (this.data.batch) this.apply()
  },
  async start() {
    clearTimeout(this.openingTimer)
    this.openingAt = this.retries = this.earlyCheck = 0
    clearTimeout(this.searchTimer)
    const id = ++this.version
    this.localPages = {}
    this.lastSearch = ''
    this.identity = owner()
    this.source = []
    this.selected = []
    this.history = []
    this.favorites = []
    this.reviewSource = null
    this.submitted = {}
    this.saved = null
    this.setData({
      archived: [],
      filters: blank,
      draft: blank,
      filterSummary: '',
      byTeacher: false,
      favoriteFilter: 0,
      favoriteCounts: [0, 0, 0],
      dropping: this.data.current === 2,
      cellDetails: [],
      cellIndex: 0,
      preference: false,
      ranks: [],
      canBatch: false,
      allChecked: false,
      hasMore: false,
      countdown: '',
      waitingFor: '',
      ...bar(),
      queries: ['', '', '', '', '', ''],
      word: '',
      round: null,
      previews: {},
      previewSchedule: [],
      previewCredits: [],
      pulling: false,
      busy: false,
      listReady: false,
      loading: true,
      login: false,
      error: '',
      list: [],
      pending: [],
      batch: false,
      detail: null,
      sheet: '',
      credits: [],
      scheduleRows: [],
      result: '',
    })
    try {
      if (!demo() && !account()) throw Error('请先登录教务系统')
      if (demo()) {
        const y = +this.term.slice(0, 4)
        await this.enter({ id: 'demo-entrance', term: this.term, name: this.term + ' 演示选课',
          start: y + '-01-01 00:00', end: y + 1 + '-12-31 23:59' })
      } else await this.checkOpening()
    } catch (e) {
      if (id === this.version) this.fail(e)
    }
  },
  tick() {
    clearTimeout(this.openingTimer)
    if (this.hidden || !this.openingAt || this.data.round || this.identity !== owner()) return
    const ms = this.openingAt - Date.now()
    this.setData({ countdown: remainingTime(ms) })
    if (ms <= 0) {
      this.openingAt = 0
      this.checkOpening(true)
      return
    }
    const checks = this.data.waitingFor ? [5000, 2500, 1000, 500] : []
    if (ms <= checks[this.earlyCheck]) {
      while (ms <= checks[this.earlyCheck]) this.earlyCheck++
      if (!this.data.loading) this.checkOpening(true, true)
    }
    const next = checks[this.earlyCheck] || 0
    this.openingTimer = setTimeout(() => this.tick(), Math.min((ms - 1) % 1000 + 1, ms - next))
  },
  async checkOpening(automatic = false, early = false) {
    const id = ++this.version
    this.setData({ loading: true })
    try {
      const items = rounds(await request('xsxk/xklc_list?a=1&b=2'))
      if (id !== this.version || this.identity !== owner()) return
      const { open, next } = openingPlan(items, Date.now())
      const candidate = open || (early && next && schoolTime(next.start) === this.openingAt ? next : null)
      if (candidate && candidate.id) {
        const html = await request(candidate.entry || 'xsxk/xsxk_index?jx0502zbid=' + encodeURIComponent(candidate.id))
        if (id !== this.version || this.identity !== owner()) return
        if (!/当前未开放选课|选课操作失败/.test(clean(html))) {
          clearTimeout(this.openingTimer)
          this.openingAt = 0
          await this.enter(candidate)
          return
        }
      }
      if (early) return
      if (next) {
        this.openingAt = schoolTime(next.start)
        this.earlyCheck = this.retries = 0
        this.setData({ waitingFor: next.name + ' · ' + next.start })
      } else this.retryOpening(automatic)
    } catch (e) {
      if (id !== this.version) return
      const message = (e as Error).message
      if (/登录|WebVPN|切换/.test(message)) return this.fail(e)
      if (early) return
      if (!automatic || this.retries >= 3) return this.fail(e)
      this.retryOpening(true)
    } finally {
      if (id === this.version) {
        this.setData({ loading: false })
        if (!early && this.openingAt) this.tick()
      }
    }
  },
  retryOpening(automatic: boolean) {
    const fast = automatic && (this.data.waitingFor || this.retries > 0) && this.retries < 3
    const delay = fast ? 1000 * (1 << this.retries++) : 15000
    if (!fast) this.retries = 0
    this.openingAt = Date.now() + delay
    this.setData({ waitingFor: '' })
  },
  fail(e: unknown) {
    clearTimeout(this.openingTimer)
    this.openingAt = 0
    const error = (e as Error).message
    const login = /登录|WebVPN/.test(error)
    const message = /timeout|request:fail|直连失败/i.test(error)
      ? '无法直连选课系统，请连接校园网或学校 VPN 后刷新。' + (login ? '也可以登录 WebVPN。' : '')
      : error
    this.setData({ error: message, loading: false, login })
  },
  async enter(round: Round) {
    const id = ++this.version
    this.setData({ loading: true, error: '' })
    try {
      this.storage = this.identity + ':' + round.term + ':' + round.id
      this.favoriteKey = this.identity + ':' + round.term
      this.history = archivedFavorites(this.identity, this.favoriteKey)
      this.submitted = wx.getStorageSync('priorities:' + this.storage) || {}
      const key = 'favorites:' + this.favoriteKey
      const stored: Course[] = wx.getStorageSync(key)
      const keys = wx.getStorageInfoSync ? wx.getStorageInfoSync().keys : []
      const legacy = keys.filter(k => k.startsWith(key + ':'))
      const currentKey = 'favorites:' + this.storage
      legacy.sort((a, b) => Number(b === currentKey) - Number(a === currentKey))
      const merged = [...(stored || []), ...legacy.flatMap(k => {
        const courses: Course[] = wx.getStorageSync(k)
        return Array.isArray(courses) ? courses.filter(c => !c.term || c.term === round.term).map(c => ({ ...c, selected: false })) : []
      })]
      this.favorites = !stored && !legacy.length && demo() ? mock.slice(1, 3) :
        merged.filter((c, i) => merged.findIndex(v => v.id === c.id && v.category === c.category) === i)
      if (legacy.length) {
        wx.setStorageSync(key, this.favorites)
        legacy.forEach(k => {
          wx.removeStorageSync(k)
          wx.removeStorageSync('favoriteRound:' + k.slice('favorites:'.length))
        })
      }
      this.saved = demo() ? wx.getStorageSync('enrollment:' + this.storage) || initial(mock) : null
      this.setData({ round, preference: !!wx.getStorageSync('preference:' + this.storage) })
      await this.load()
    } catch (e) {
      if (id === this.version) this.fail(e)
    }
  },
  action(e: Tap) {
    const label = e.currentTarget.dataset.label
    if (label === '更多')
      return choices(
        this.data.buttons.map((b) => b.label),
        (v) => this.run(v),
      )
    this.run(label)
  },
  run(label: string) {
    if (this.data.busy) return
    if (!this.data.round || this.data.login) return this.start()
    if (label === '选课说明') {
      this.setData({ sheet: label })
      return this.openPanel()
    }
    this.localPages = {}
    this.load()
  },
  tab(e: Tap) {
    if (this.data.busy) return
    this.cancel()
    clearTimeout(this.searchTimer)
    const current = +e.currentTarget.dataset.i
    this.setData({ current, dropping: current === 2 || (current === 0 && this.data.favoriteFilter === 2), word: this.data.queries[current], result: '' })
    this.load()
  },
  category(e: Tap) {
    if (this.data.busy) return
    const category = +e.currentTarget.dataset.i
    if (category === this.data.category) return
    this.setData({ category, filters: blank, filterSummary: '' })
    this.toTop()
    this.load()
  },
  async pull() {
    const { round, listReady, current, loading, busy, batch, sheet, login } = this.data
    if (!round || !listReady || current === 3 || loading || busy || batch || sheet || login) return
    if (this.identity !== owner()) return
    this.localPages = {}
    await this.load(false, true)
  },
  async load(append = false, pulling = false) {
    if (!this.data.round || this.data.busy) return
    if (!this.saved && schoolTime(this.data.round.end) <= Date.now()) return this.start()
    clearTimeout(this.searchTimer)
    const id = ++this.version
    const { current, category, word, filters, byTeacher } = this.data
    const terms = searchTerms(word, filters.teacher, byTeacher)
    const cached = this.localPages[category] || []
    let page = append ? this.page + 1 : 0
    if (current === 1) this.lastSearch = JSON.stringify([category, terms, filters])
    this.setData({ loading: true, pulling, error: '', login: false, hasMore: false })
    if (!append && !pulling) {
      this.source = []
      this.setData({ listReady: false, list: [], scheduleRows: [], credits: [] })
    }
    try {
      const saved = this.saved
      let rows: Course[] = [],
        scheduleRows: string[][] = [],
        limits: Credit[] = [],
        hasMore = false
      if (saved) {
        this.selected = mock.filter((c) => saved.ids.includes(c.id))
        if (current === 1) rows = mock.filter((c) => c.category === category)
        if (current === 3) scheduleRows = timetable(this.selected)
        if (current === 4) limits = credits(this.selected)
        if (current === 5) rows = saved.logs
      } else {
        if (current <= 3 && !append && !(current === 1 && category < 2 && cached.length)) {
          const selected = selectedRows(await request('xsxkjg/comeXkjglb'))
          if (id !== this.version) return
          this.selected = selected
        }
        if (current === 1) {
          if (category >= 2) {
            const result = await searchPage(category, terms.course, { ...filters, teacher: terms.teacher }, page)
            rows = result.rows
            hasMore = result.more && (!append || rows.some(c => !this.source.some(old => old.id === c.id)))
          } else {
            const limit = append && word.trim() ? 3 : 1
            if (!append && cached.length) page = cached.length - 1
            for (let n = 0; n < limit; n++, page++) {
              const result = cached[page] || await searchPage(category, '', blank, page)
              if (id !== this.version) return
              if (page && result.rows.length && result.rows.every(c =>
                cached[page - 1].rows.some(previous => previous.id === c.id))) {
                page--
                cached[page].more = false
                hasMore = false
                break
              }
              cached[page] = result
              this.localPages[category] = cached
              hasMore = result.more
              if (!hasMore || result.rows.some(c => matches(c, word)) || n === limit - 1) break
            }
            rows = cached.flatMap(result => result.rows)
          }
        }
        if (current === 3) {
          const grid = await request('xsxkjg/xsxkkb').then(parseGrid).catch(() => [])
          scheduleRows = timetable(this.selected, grid)
        }
        if (current === 4) limits = parseCredits(await request('xsxk/xsxk_tzsm'))
        if (current === 5) rows = selectedRows(await request('xsxkjg/getTkrzList'), true)
      }
      if (id !== this.version) return
      const round = this.data.round
      // Same-semester favorites keep their IDs. Reuse normal search results without extra requests.
      if (!saved && current === 1 && this.identity === owner() && this.favorites.length) {
        const fresh = new Map(rows.filter(c => !c.term || c.term === round.term).map(c => [c.id, c]))
        const next = this.favorites.map(c => {
          const match = fresh.get(c.id)
          return match && match.category === c.category && match.code === c.code ? match : c
        })
        if (next.some((c, i) => c !== this.favorites[i])) {
          wx.setStorageSync('favorites:' + this.favoriteKey, next)
          this.favorites = next
        }
      }
      if ((saved || (current <= 3 && !append)) && this.identity === owner()) {
        const meetings = selectionLessons(this.selected)
        if (meetings.length || saved || this.selected.every(c => !c.schedule))
          wx.setStorageSync(
            'selectedLessons:' + this.identity + ':' + this.data.round.term,
            meetings,
          )
      }
      this.page = page
      this.source =
        current === 0
          ? this.favorites
          : current === 2
            ? this.selected
            : append && category >= 2
              ? this.source.concat(rows)
              : rows
      if (current === 1) this.source = [...new Map(this.source.map(c => [c.id, c])).values()]
      if (scheduleRows.every((row) => row.slice(1).every((v) => !v))) scheduleRows = []
      this.setData({ listReady: true, scheduleRows, credits: limits, hasMore, loading: false })
      this.apply()
    } catch (e) {
      if (id === this.version) this.fail(e)
    } finally {
      if (pulling && id === this.version) this.setData({ pulling: false })
    }
  },
  more(e?: Tap) {
    if (
      e &&
      e.currentTarget.dataset.pane != null &&
      +e.currentTarget.dataset.pane !== this.data.current
    )
      return
    if (this.data.hasMore && !this.data.loading) this.load(true)
  },
  displayRows(source: Course[], current: number, word: string) {
    const { filters, pending } = this.data
    const ids = new Set(this.selected.map(c => c.id).filter(Boolean)),
      stars = new Set(this.favorites.map(c => c.category + ':' + c.id)),
      chosen = new Set(pending.map((c) => c.id))
    const compact = prefs().compact
    const rules = activeRules(owner())
    return source
      .filter(c => {
        if (current !== 1 || this.data.category < 2) return matches(c, word)
        if (!this.saved) return true // The server already filtered this page.
        const terms = searchTerms(word, filters.teacher, this.data.byTeacher)
        return fuzzy(terms.course, [c.title, c.code]) && matches(c, '', { ...filters, teacher: terms.teacher })
      })
      .map((c, index, rows) => {
        const [date, clock] = (c.time || '').split(/[T ]+/)
        const selected = current === 2 || ids.has(c.id) || (current === 1 && !!c.selected)
        const priority = this.submitted[c.code + ':' + c.id]
        return {
          ...c,
          cardKey: c.id ? c.category + ':' + c.id : 'readonly-' + index,
          shortSchedule: c.schedule.replace(/星期/g, '周').trim(),
          logType: current === 5 ? (c.note || '').split(' · ')[0] : '',
          logDate: date || '未提供日期',
          firstOfDay:
            current === 5 && (!index || (rows[index - 1].time || '').split(/[T ]+/)[0] !== date),
          logClock: (clock || '').slice(0, 5),
          selected,
          short: compact ? shorten(c.title, rules, 1) : c.title,
          wrapActions:
            this.data.barSpace + this.data.capWidth < 312 ||
            Array.from(compact ? shorten(c.title, rules, 1) : c.title).reduce(
              (n, ch) => n + (ch.charCodeAt(0) < 128 ? 8 : 16),
              0,
            ) >
              this.data.barSpace + this.data.capWidth - 133,
          place: compact ? shorten(roomSummary(c.room), rules) : roomSummary(c.room),
          canRegister: current < 2 && !!c.id && !selected && !priority && !c.closed,
          canDrop: !!c.id && current <= 2 && ids.has(c.id),
          remaining:
            c.remaining === undefined
              ? undefined
              : Math.max(0, c.remaining - (demo() && selected ? 1 : 0)),
          status: selected ? '已选' : priority ? '已提交第' + priority + '志愿' : courseStatus(c),
          star: stars.has(c.category + ':' + c.id),
          checked: chosen.has(c.id),
        }
      })
  },
  cellPalette(rows: string[][]) {
    const entries = rows.map(row => row.map((v, i) => i && v ? cellEntries(v, this.selected, row[0], i - 1) : []))
    const titles = Array.from(new Set(entries.flat(2).map(c => c.title))).sort()
    const names = entries.map(row => row.map(list => list.length ? list[0].title : ''))
    const rules = activeRules(owner())
    const compact = prefs().compact
    const times = hours[this.data.campus]
    const { weekStyle } = savedStyles()
    const { dark, colors } = this.data
    return {
      classicCells: weekStyle === classicStyle,
      cellClocks: rows.map(row => {
        const ns = row[0].match(/\d+/g) || []
        const start = times[Number(ns[0]) - 1], end = times[Number(ns[ns.length - 1]) - 1]
        return [row[0].replace(/-/g, '–'), start && end ? start[0] : '', start && end ? end[1] : '']
      }),
      cellFaces: entries.map(row => row.map(list => {
        const first = list[0]
        return { count: list.length, title: !first ? '' : compact ? shorten(first.title, rules, 1) : first.title,
          room: !first ? '' : compact ? shorten(first.room, rules) : first.room }
      })),
      cellColors: names.map(row => row.map(name =>
        name ? courseColor(weekStyle, titles.indexOf(name), dark, colors, name) : '',
      )),
    }
  },
  refreshCellPalette() {
    if (this.data.previewSchedule.length) this.setData(this.cellPalette(this.data.previewSchedule))
  },
  apply() {
    const { current, word, category, scheduleRows, credits: limits } = this.data
    const rows = this.displayRows(this.source, current, word)
    const groups = [rows, rows.filter(c => c.canRegister), rows.filter(c => c.canDrop)]
    const list = current === 0 ? groups[this.data.favoriteFilter] : rows
    // Only send the leading cards for offscreen lists. The full active list
    // remains the sole source for selection, confirmations and batch actions.
    const patch: Record<string, unknown> = {}
    if (this.data.listReady) {
      if (current === 3) patch.previewSchedule = scheduleRows
      else if (current === 4) patch.previewCredits = limits
      else patch['previews.' + current] = list.slice(0, 20)
      for (const pane of [current - 1, current + 1]) {
        if (pane === 3 && this.saved) patch.previewSchedule = timetable(this.selected)
        if (pane === 4 && this.saved) patch.previewCredits = credits(this.selected)
        const source =
          pane === 0
            ? this.favorites
            : pane === 2
              ? this.selected
              : pane === 1 && this.saved
                ? mock.filter((c) => c.category === category)
                : pane === 5 && this.saved
                  ? this.saved.logs
                  : null
        if (source)
          patch['previews.' + pane] = this.displayRows(source, pane, this.data.queries[pane]).slice(
            0,
            20,
          )
      }
    }
    if (patch.previewSchedule) Object.assign(patch, this.cellPalette(patch.previewSchedule as string[][]))
    if (current === 0) patch.favoriteCounts = groups.map((g, index) =>
      index ? new Set(g.map(c => c.id)).size : g.length)
    const dropping = current === 0 && !this.data.batch
      ? this.data.favoriteFilter === 2 || (!groups[1].length && groups[2].length > 0)
      : this.data.dropping
    const available = list.filter(c => dropping ? c.canDrop : c.canRegister)
    this.setData({
      list,
      archived: this.data.favoriteFilter ? [] : this.history.filter(item => matches(item.course, this.data.queries[0], blank)),
      ...patch,
      dropping,
      canBatch: available.length > 0,
      allChecked: available.length > 0 && available.every((c) => c.checked),
    })
  },
  scrollList(e: { detail: { scrollTop: number }; currentTarget: { dataset: { pane: number } } }) {
    const i = +e.currentTarget.dataset.pane
    const y = e.detail.scrollTop
    const visible = towardTop(y, this.offsets[i], this.data.showTop[i])
    this.offsets[i] = y
    if (this.data.showTop[i] !== visible) this.setData({ ['showTop[' + i + ']']: visible })
  },
  toTop() {
    const i = this.data.current
    const key = 'positions[' + i + ']'
    this.setData({ [key]: this.offsets[i] }, () => this.setData({ [key]: 0 }))
  },
  type(e: Input) {
    const word = e.detail.value
    this.setData({ word, ['queries[' + this.data.current + ']']: word })
    this.toTop()
    clearTimeout(this.searchTimer)
    if (this.data.current === 1 && !demo()) {
      // Do not append or act on the previous query during the debounce window.
      this.version++
      this.lastSearch = ''
      this.source = []
      this.setData({ list: [], listReady: false, hasMore: false, loading: true, error: '' })
      this.searchTimer = setTimeout(() => this.search(), 400)
    } else this.apply()
  },
  switchSearch() {
    if (this.data.busy || this.data.current !== 1 || this.data.category < 2) return
    this.setData({ byTeacher: !this.data.byTeacher })
    this.updateFilters({ ...this.data.filters, teacher: '' })
    this.toTop()
    this.search()
  },
  search() {
    clearTimeout(this.searchTimer)
    const { current, word, category, filters, byTeacher, error } = this.data
    if (current !== 1 || demo()) return this.apply()
    const terms = searchTerms(word, filters.teacher, byTeacher)
    if (!error && this.lastSearch === JSON.stringify([category, terms, filters])) return
    this.load()
  },
  reset() {
    this.setData({ word: '', ['queries[' + this.data.current + ']']: '' })
    this.toTop()
    this.search()
  },
  filter() {
    this.setData({ sheet: '筛选课程', draft: { ...this.data.filters } })
    this.openPanel()
  },
  clearTeacher() {
    this.setData({ 'draft.teacher': '' })
  },
  teacher(e: Input) {
    this.setData({ 'draft.teacher': e.detail.value })
  },
  pickChip(e: Tap) {
    const key = e.currentTarget.dataset.k as 'day' | 'section' | 'campus'
    const i = +e.currentTarget.dataset.i
    this.setData({ ['draft.' + key]: this.data.draft[key] === i ? 0 : i })
  },
  showCell(e: Tap) {
    const { r, col } = e.currentTarget.dataset
    const row = this.data.scheduleRows[+r]
    if (!row || !row[+col] || this.data.current !== 3) return
    const cellDetails = cellEntries(row[+col], this.selected, row[0], +col - 1).map(entry => {
      if (entry.course) return this.displayRows([{ ...entry.course, room: entry.room }], 2, '')[0]
      return { title: entry.title, short: entry.title, room: entry.room, place: entry.room,
        schedule: '星期' + weekdays[+col - 1] + ' ' + row[0] + ' 节', canDrop: false } as Display
    })
    if (!cellDetails.length) return
    this.setData({ cellDetails, cellIndex: 0, detail: cellDetails[0], sheet: cellDetails[0].title })
    this.openPanel()
  },
  switchCell(e: Tap) {
    const cellIndex = +e.currentTarget.dataset.i
    const detail = this.data.cellDetails[cellIndex]
    if (!detail || this.data.busy) return
    this.setData({ cellIndex, detail, sheet: detail.title })
    this.openPanel()
  },
  quick(e: Tap) {
    const c = this.data.list[+e.currentTarget.dataset.i]
    if (
      !c ||
      this.data.pulling ||
      this.data.busy ||
      this.data.batch ||
      this.data.current > 2 ||
      (!c.canDrop && !c.canRegister)
    )
      return
    this.setData({ detail: c })
    this.review()
  },
  pick(e: Pick) {
    this.setData({ ['draft.' + e.currentTarget.dataset.k]: +e.detail.value })
  },
  flag(e: Tap) {
    const k = e.currentTarget.dataset.k as 'full' | 'conflict'
    this.setData({ ['draft.' + k]: !this.data.draft[k] })
  },
  resetFilter() {
    this.setData({ draft: { ...blank } })
  },
  updateFilters(f: typeof blank) {
    const summary = [
      f.teacher && (this.data.byTeacher ? '课程 · ' : '教师 · ') + f.teacher,
      f.day && this.data.days[f.day],
      f.section && periods[f.section] + ' 节',
      f.campus && this.data.campuses[f.campus],
      f.full && '只看有余位',
      f.conflict && '只看不冲突',
    ]
      .filter(Boolean)
      .join(' · ')
    this.setData({ filters: f, filterSummary: summary })
  },
  saveFilter() {
    const d = this.data.draft
    this.updateFilters({ ...d, teacher: d.teacher.trim(), full: !this.data.preference && d.full })
    this.toTop()
    this.close()
    this.load()
  },
  showArchive(e: Tap) {
    if (this.data.batch || this.data.busy || this.data.current !== 0 || this.identity !== owner()) return
    const row = this.data.archived[+e.currentTarget.dataset.i]
    if (!row) return
    const [record] = this.displayRows([row.course], 0, '')
    if (!record) return
    const detail = { ...record, archive: row.term + ' · ' + row.status, status: '历史记录，仅供参考',
      selected: false, star: false, checked: false, canRegister: false, canDrop: false }
    this.setData({ detail, sheet: detail.title })
    this.openPanel()
  },
  choose(e: Tap) {
    const c = this.data.list[+e.currentTarget.dataset.i]
    if (!c || this.data.busy || this.data.pulling) return
    if (this.data.batch) this.toggle(c)
    else {
      this.setData({ detail: c, sheet: c.title })
      this.openPanel()
    }
  },
  star(e: Tap) {
    this.toggleFavorite(this.data.list[+e.currentTarget.dataset.i])
  },
  toggleFavorite(c: Display) {
    if (!c || c.archive || this.data.busy || this.identity !== owner()) return
    const favorites = c.star
      ? this.favorites.filter(v => v.id !== c.id || v.category !== c.category)
      : [...this.favorites, this.source.find(v => v.id === c.id && v.category === c.category)!]
    try {
      wx.setStorageSync('favorites:' + this.favoriteKey, favorites)
    } catch {
      toast('收藏失败，请重试。')
      return
    }
    this.favorites = favorites
    if (this.data.current === 0) this.source = this.favorites
    this.apply()
  },
  starDetail() {
    const c = this.data.detail
    if (!c || c.archive || this.data.current > 1) return
    const i = this.data.list.findIndex(v => v.id === c.id && v.category === c.category)
    if (i < 0) return
    this.toggleFavorite(this.data.list[i])
    if (this.favorites.some(f => f.id === c.id && f.category === c.category) === c.star) return
    if (this.data.current === 0 && c.star) return this.close()
    this.setData({ detail: { ...c, star: !c.star } })
  },
  filterFavorites(e: Tap) {
    if (this.data.busy || this.data.batch || this.data.current !== 0) return
    const favoriteFilter = +e.currentTarget.dataset.i
    this.setData({ favoriteFilter, dropping: favoriteFilter === 2 })
    this.toTop()
    this.apply()
  },
  reviewFavorites(e: Tap) {
    if (this.data.current !== 0 || this.data.batch || this.data.busy || this.data.loading) return
    const dropping = +e.currentTarget.dataset.i === 2
    const pending = this.data.list.filter(c => dropping ? c.canDrop : c.canRegister)
    if (!pending.length) return
    this.setData({ dropping, pending })
    this.review()
  },
  startBatch() {
    if (this.data.canBatch && !this.data.loading && !this.data.busy) this.setData({ batch: true })
  },
  begin(e: Tap) {
    if (this.data.current === 1 || this.data.current > 2 || this.data.busy || this.data.pulling)
      return
    const c = this.data.list[+e.currentTarget.dataset.i]
    if (!c) return
    if (this.data.current === 0 && !this.data.batch) this.setData({ dropping: c.canDrop })
    if (this.data.dropping ? !c.canDrop : !c.canRegister) return
    this.setData({ batch: true })
    this.apply()
    this.toggle(this.data.list[+e.currentTarget.dataset.i])
  },
  toggle(c: Display) {
    if (this.data.dropping ? !c.canDrop : !c.canRegister) return toast(c.status || '不可选择')
    const pending = this.data.pending
    this.setData({ pending: c.checked ? pending.filter((v) => v.id !== c.id) : pending.concat(c) })
    this.apply()
  },
  cancel() {
    this.setData({ pending: [], batch: false, ranks: [],
      dropping: this.data.current === 2 || (this.data.current === 0 && this.data.favoriteFilter === 2) })
    this.apply()
  },
  all() {
    const list = this.data.list.filter((c) => (this.data.dropping ? c.canDrop : c.canRegister))
    const visible = new Set(list.map((c) => c.id))
    const keep = this.data.pending.filter((c) => !visible.has(c.id))
    const next = list.every(c => c.checked) ? keep : keep.concat(list)
    this.setData({ pending: [...new Map(next.map(c => [c.id, c])).values()] })
    this.apply()
  },
  preference() {
    this.setData({ preference: !this.data.preference })
    wx.setStorageSync('preference:' + this.storage, this.data.preference)
    if (this.data.preference && this.data.filters.full) {
      this.updateFilters({ ...this.data.filters, full: false })
      if (this.data.current === 1) this.load()
    }
  },
  rank(e: Pick) {
    if (this.data.busy) return
    this.setData({ ['ranks[' + e.currentTarget.dataset.i + ']']: +e.detail.value })
  },
  reviewSource: null as Display | null,
  review() {
    const detail = this.data.detail
    if (this.data.busy || (detail && !detail.canDrop && !detail.canRegister)) return
    const pending = detail ? [detail] : [...new Map(this.data.pending.map(c => [c.id, c])).values()]
    if (!pending.length) return toast('请先选择课程')
    const groups = new Map<string, Set<number>>()
    const ranks = pending.map((c) => {
      const used =
        groups.get(c.code) ||
        new Set(
          Object.keys(this.submitted)
            .filter((k) => k.startsWith(c.code + ':'))
            .map((k) => this.submitted[k] - 1),
        )
      const available = [0, 1, 2].find((i) => !used.has(i))
      const n = available == null ? 3 : available
      used.add(n)
      groups.set(c.code, used)
      return n
    })
    const drop = detail ? detail.canDrop : this.data.dropping
    if (!drop && this.data.preference && ranks.some(n => n > 2)) {
      if (!this.data.batch) {
        if (!this.data.sheet) this.setData({ detail: null })
        this.cancel()
      }
      return toast('每门课程最多三个志愿')
    }
    this.reviewSource = this.data.sheet ? this.data.detail : null
    this.setData({
      pending,
      ranks,
      detail: null,
      sheet: drop ? '确认退课' : this.data.preference ? '提交志愿' : '确认选课',
      completed: 0,
      operationError: '',
    })
    this.openPanel(true)
  },
  async submit() {
    const { pending, ranks, preference, sheet } = this.data,
      drop = sheet === '确认退课',
      ranked = !drop && preference
    if (
      this.data.busy ||
      !this.data.round ||
      !pending.length ||
      pending.some(c => !c.id) ||
      new Set(pending.map(c => c.id)).size !== pending.length ||
      (drop && !pending.every((c) => this.selected.some((m) => m.id === c.id))) ||
      !['确认选课', '确认退课', '提交志愿'].includes(sheet) ||
      this.identity !== owner()
    )
      return
    if (ranked && pending.some((_, i) => ![0, 1, 2].includes(ranks[i])))
      return toast('请为每门课程选择志愿顺序')
    if (ranked && new Set(pending.map((c, i) => c.code + ':' + ranks[i])).size !== pending.length)
      return toast('同一课程的志愿顺序不能重复')
    if (
      ranked &&
      pending.some((c, i) =>
        Object.entries(this.submitted).some(
          ([key, value]) => key.startsWith(c.code + ':') && value === ranks[i] + 1,
        ),
      )
    )
      return toast('志愿顺序与已提交课程重复')
    const id = ++this.version
    this.setData({ busy: true, operationError: '', completed: 0 })
    const failures: string[] = []
    let done = 0, completed = 0
    const end = schoolTime(this.data.round.end)
    await Promise.all(pending.map(async (c, i) => {
      if (id !== this.version || this.identity !== owner()) return
      try {
        if (!this.saved && Date.now() >= end) throw Error('本轮已结束，未提交')
        if (this.saved) {
          if (!ranked) {
            const next = change(this.saved, c, drop)
            wx.setStorageSync('enrollment:' + this.storage, next)
            this.saved = next
          }
        } else await operate(c, drop, ranked ? ranks[i] + 1 : 0)
        if (id !== this.version || this.identity !== owner()) return
        done++
        if (ranked || drop) {
          if (drop) {
            for (const key of Object.keys(this.submitted))
              if (key.endsWith(':' + c.id)) delete this.submitted[key]
          } else this.submitted[c.code + ':' + c.id] = ranks[i] + 1
          try {
            wx.setStorageSync('priorities:' + this.storage, this.submitted)
          } catch {
            toast('已提交，未能保存本地志愿记录')
          }
        }
      } catch (e) {
        failures[i] = c.title + ' · ' + (e as Error).message
      } finally {
        if (id === this.version && this.identity === owner()) this.setData({ completed: ++completed })
      }
    }))
    if (id !== this.version || this.identity !== owner()) return
    if (!done && failures.length) {
      this.setData({ busy: false, operationError: failures.join('\n') })
      this.openPanel(true)
      return
    }
    this.setData({
      busy: false,
      result: [
        (drop ? '退课' : ranked ? '志愿提交' : '选课') + '成功 ' + done + ' 门',
        ...failures,
      ]
        .filter(Boolean)
        .join('\n'),
    })
    this.close()
    this.cancel()
    this.localPages = {}
    await this.load()
  },
})
