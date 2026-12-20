import { cetTimes, covered, matchExams, mergeExams, parseExamTable, Table, Options } from '../../exam-import'
import { maxWorkbookSize, readExamRows } from '../../exam-workbook'
import { cetContent, publicRequest } from '../../campus'
import {
  manualExams, readTable, saveTable, clearExamData, examTerms, examChoices, examCourses,
  visibleOptions, localExams,
} from './exam-data'
import { sheetActions, sheetData } from '../../sheet'
import { showSync, hideSync } from '../../sync'
import { schoolFilterActions, schoolFilterData } from './school-filter'
import { schoolDetail, schoolDetailData, schoolDetailActions } from './school-detail'
import { schoolSavedAt, isImported, schoolDataActions, schoolData, readSchool, saveSchool } from './school-data'
import { refreshActions, disposeRefresh } from '../../refresh'
import {
  badgeActions,
  towardTop,
  backActions,
  waveActions,
  inputActions,
  promptActions,
  initialPrompt,
  enterLayer,
  Action,
  toolbar,
} from '../../navigation'
import { disposePager, pagerActions, pagerData } from '../../pager'
import { activeRules } from '../../rules'
import { Row, fetchCalendar, firstMonday } from '../../academic'
import { semester, weekdays, shorten } from '../../calendar'
import { load } from '../../data'
import {
  lessons,
  updateNavigationTheme,
  account,
  demo,
  prefs,
  owner,
  insets,
  open,
  key,
  Tap,
  Input,
  toast,
} from '../../state'
import {
  terms,
  calendarGrid,
  demoDates,
  Dates,
  distanceLabel,
  iso,
  beijing,
  grades,
  transcriptAttempt,
  gradeTerms,
  exams,
  validExam,
  Exam,
} from '../../study'
import {
  groupSchool,
  schoolFilter,
  emptyFilters,
  meetingKey,
  meetingRow,
  Meeting,
} from '../../school'
type Pick = { detail: { value: string }; currentTarget: { dataset: Record<string, string> } }
const tabs = ['课程成绩', '等级成绩']
const filters = ['全部', '待考', '已结束']
const periods = ['不限', '1-2', '3-4', '5-6', '7-8', '9-10', '11-12']
const days = ['全部', ...weekdays.map((d) => '星期' + d)]
const weeks = ['全部', ...Array.from({ length: 20 }, (_, i) => '第 ' + (i + 1) + ' 周')]
function blankExam() {
  return {
    title: '',
    id: '',
    date: beijing(Date.now() + (new Date(Date.now() + 28800000).toISOString().slice(11, 16) >= '08:40' ? 86400000 : 0)),
    from: '08:40',
    to: '10:40',
    room: '',
    campus: '',
    manual: '',
    displayTitle: '',
    displayRoom: '',
    label: '',
    remaining: '',
  }
}
const actions: Record<string, Action[]> = {
  成绩: [
    { label: '课程概览', icon: 'Info' },
    { label: '切换布局', icon: 'DensitySmall' },
  ],
  考试安排: [
    { label: '搜索', icon: 'Search' },
    { label: '学期与考试安排', icon: 'Storage' },
    { label: '新增考试', icon: 'Add' },
  ],
  校历: [{ label: '今天', icon: 'Today' }],
  全校课表: [],
}
function begin(title: string, level: boolean, compact: boolean) {
  const options = level ? [] : actions[title] || []
  const buttons = [
    ...options.map((a) => (compact && a.label === '切换布局' ? { ...a, icon: 'ViewAgenda' } : a)),
    { label: '刷新', icon: 'Refresh' },
  ]
  const dims = insets()
  const width = Math.min(640, dims.barSpace + dims.capWidth)
  const filterInset = Math.min(24, Math.max(16, 16 + (width - 320) / 10))
  return {
    ...dims, buttons, bar: toolbar(title, buttons, dims.barSpace, demo()),
    filterInset, filterWidth: width - 2 * filterInset,
  }
}
const audits = (term: string): Meeting[] => wx.getStorageSync('audits:' + key(term)) || []
Page({
  ...schoolFilterActions,
  ...schoolDetailActions,
  ...schoolDataActions,
  ...inputActions,
  ...badgeActions,
  ...waveActions,
  ...refreshActions,
  ...pagerActions,
  ...backActions,
  ...sheetActions,
  ...promptActions,
  data: {
    ...sheetData,
    syncText: '',
    syncVisible: false,
    badgeId: '' as string | number,
    badgeFrame: 0,
    ...pagerData,
    ...schoolFilterData,
    ...schoolDetailData,
    ...schoolData,
    schoolBatch: false,
    schoolY: 0,
    resultY: [0, 0],
    resultTop: [false, false],
    schoolColumns: 1,
    schoolWidth: 0,
    schoolSummary: '',
    pickedCourses: 0,
    addCount: 0,
    removeCount: 0,
    allVisible: false,
    schoolActions: [
      { label: '切换学期', icon: 'CalendarMonthRounded' },
      { label: '管理本地课表', icon: 'Storage' },
      { label: '刷新', icon: 'Refresh' },
    ],
    reviewRows: [] as { title: string; detail: string; more: string; checked: boolean }[],
    reviewCount: 0,
    reviewAll: false,
    focusedInput: '',
    prompt: initialPrompt,
    ...prefs(),
    ...begin('成绩', false, false),
    title: '',
    demo: false,
    tabs,
    level: false,
    gradePending: false,
    gradePreviewError: '',
    filters,
    filter: 1,
    compactGrades: false,
    word: '',
    failedOnly: false,
    searchVisible: false,
    term: semester(),
    terms: terms(),
    termIndex: 1,
    gradeTerms: [] as string[],
    gradeIndex: 0,
    groups: [] as ReturnType<typeof grades>,
    levels: [] as Row[],
    exams: [] as (ReturnType<typeof exams>[number] & {displayRoom: string; displayTitle: string})[],
    rows: [] as Row[],
    meetingRows: [] as Row[],

    onlyAudited: false,
    matchCount: 0,
    total: 0,
    passed: 0,

    expanded: false,
    calendar: [] as ReturnType<typeof calendarGrid>,
    weekdays,
    selection: '',
    caption: '',

    sheet: '',
    detail: null as Row | null,
    attempts: [] as ReturnType<typeof transcriptAttempt>[],
    exam: blankExam(),
    examBrowse: false,
    showImports: false,
    examSaved: [] as ReturnType<typeof examTerms>,
    examOptions: [] as ReturnType<typeof visibleOptions>,
    examOptionCount: 0,
    examFileCount: 0,
    examQuery: '',
    examOnly: false,
    examHasCourses: false,
    examClasses: '',
    examCourses: [] as string[],
    hideScheduled: true,
    examConflict: false,
    cetHint: '',
    examLimit: 50,
    examTotal: 0,
    manualList: [] as Row[],
    examManager: false,
    editing: false,
    needsLogin: false,
    loading: false,
    pulling: false,
    error: '',
    ready: false,
    refreshable: false,
    empty: '',
    logged: false,
    days,
    periods,
    weeks,
    school: { ...emptyFilters },
    schoolFields: [
      { key: 'teacher', title: '教师' },
      { key: 'room', title: '教室' },
      { key: 'clazz', title: '班级' },
    ],
    filterOptions: { teacher: [] as string[], room: [] as string[], clazz: [] as string[] },
    draft: { ...emptyFilters },

    bottomGap: 0,
    calendarAnchor: '',
    calendarTerms: [] as { term: string; current: boolean; saved: boolean }[],
  },
  examTable: null as Table | null,
  importOptions: [] as Options,
  examResults: [] as (ReturnType<typeof exams>[number] & {displayRoom: string; displayTitle: string})[],
  examMatches: [] as ReturnType<typeof visibleOptions>,
  pickedTime: new Set<string>(),
  cetRequest: 0,
  resultOffsets: [0, 0],
  resultScroll(e: { currentTarget: { dataset: { lane: number } }; detail: { scrollTop: number } }) {
    const lane = +e.currentTarget.dataset.lane
    const y = e.detail.scrollTop
    const visible = towardTop(y, this.resultOffsets[lane], this.data.resultTop[lane])
    this.resultOffsets[lane] = y
    if (visible !== this.data.resultTop[lane]) this.setData({ ['resultTop[' + lane + ']']: visible })
  },
  resultToTop() {
    const lane = this.data.level ? 1 : 0
    const key = 'resultY[' + lane + ']'
    const y = this.resultOffsets[lane]
    if (y > 0) this.setData({ [key]: y }, () => this.setData({ [key]: 0, ['resultTop[' + lane + ']']: false }))
  },
  schoolOffset: 0,
  previousSchoolSheet: '',
  reviewOrigin: '',
  reviewMeetings: [] as Meeting[],
  picked: new Map<string, Meeting>(),
  eligible: new Set<string>(),
  savedKeys: new Set<string>(),
  enrolledKeys: new Set<string>(),
  matches: [] as Row[],
  schoolGroups: [] as ReturnType<typeof groupSchool>,
  identity: '',
  source: [] as Row[],
  gradeSources: [] as (Row[] | undefined)[],
  gradeWords: ['', ''],
  version: 0,
  timer: 0,
  calendarTimer: 0,
  range: null as Dates | null,
  onLoad(options) {
    this.picked = new Map()
    const name = decodeURIComponent(options.title || '成绩'),
      level = name === '等级成绩',
      title = level ? '成绩' : name
    const term = options.term || semester(),
      allTerms = terms()
    if (!allTerms.includes(term)) allTerms.push(term)
    const compactGrades = !!wx.getStorageSync('compactGrades')
    this.setData({
      ...begin(title, level, compactGrades),
      title,
      term,
      level,
      compactGrades,
      terms: allTerms,
      termIndex: allTerms.indexOf(term),
    })
    this.reload()
  },
  onShow() {
    updateNavigationTheme()
    this.setData(prefs())
    if (this.identity !== key(this.data.term) || (this.data.needsLogin && account()))
      this.reload(true)
    if (this.data.title === '考试安排') {
      if (this.data.ready) this.apply()
      clearInterval(this.timer)
      this.timer = setInterval(() => {
        if (this.identity === key(this.data.term) && this.data.ready) this.apply()
      }, 30000)
    }
  },
  onHide() {
    this.sheetCancel()
    this.pagerSettled()
    this.pullCancel()
    this.stopWave()
    clearInterval(this.timer)
  },
  onUnload() {
    this.sheetCancel()
    hideSync(this)
    disposeRefresh(this)
    disposePager(this)
    this.resetBadge()
    this.stopWave()
    clearTimeout(this.calendarTimer)
    this.version++
    this.cetRequest++
    this.identity = ''
    clearInterval(this.timer)
  },
  onResize() {
    this.setData(begin(this.data.title, this.data.level, this.data.compactGrades))
    if (this.data.title === '全校课表' && this.data.ready) this.apply()
  },
  back(origin?: unknown) {
    this.sheetCancel()
    if (this.data.prompt) return this.cancelPrompt()
    if (this.data.sheet === '本地课表' && this.previousSchoolSheet) {
      this.setData({ sheet: this.previousSchoolSheet })
      this.previousSchoolSheet = ''
      return
    }
    if (this.data.schoolMenu) return this.hideSchoolMenu()
    if (this.reviewOrigin) {
      this.setData({ sheet: this.reviewOrigin })
      this.reviewOrigin = ''
      return
    }
    if (this.data.schoolBatch && !this.data.sheet) return this.finishSchoolBatch()
    if (this.data.examManager && ['集中考试安排', '手动添加'].includes(this.data.sheet)) return this.manageExams()
    if (this.data.examManager && this.data.sheet === '考试详情') return this.listManual()
    if (this.data.sheet === '编辑考试' && this.beforeEdit) {
      this.setData({ sheet: '考试详情', editing: false, exam: this.beforeEdit })
      this.beforeEdit = null
      return
    }
    if (this.data.sheet) return this.close()
    if (origin !== 'native') wx.navigateBack()
  },
  login() {
    open('登录', this.data.term)
  },
  noop() {},
  close() {
    this.reviewOrigin = ''
    this.reviewMeetings = []
    this.beforeEdit = null
    this.cetRequest++
    this.setData({
      examManager: false,
      examOptions: [],
      manualList: [],
      sheet: '',
      detail: null,
      meetingRows: [],
      reviewRows: [],
      schoolSessions: [],
      attempts: [],
      editing: false,
    })
  },
  async pull() {
    const { loading, refreshable, logged, needsLogin, sheet, term } = this.data
    if (
      this.data.schoolBatch ||
      loading ||
      !refreshable ||
      !logged ||
      needsLogin ||
      sheet ||
      this.identity !== key(term)
    )
      return
    await this.reload(true, true)
  },
  // A native swiper exposes both lists during a drag. Populate the neighbour
  // independently, without changing the active toolbar, search or error state.
  async preloadGrades(level: boolean, version: number) {
    const { term } = this.data
    const kind = level ? '等级成绩' : '成绩'
    const cache = 'study:' + kind + ':' + key(term)
    const stored = !demo() && wx.getStorageSync(cache)
    try {
      const rows: Row[] = stored || (await load(kind, term, '', 1))
      if (version !== this.version || key(term) !== this.identity) return
      if (!stored && !demo()) {
        wx.setStorageSync(cache, rows)
        wx.setStorageSync(cache + ':time', Date.now())
      }
      this.gradeSources[Number(level)] = rows
      if (level) this.setData({ levels: rows })
      else {
        this.setGradeTerms(rows)
        const { gradeIndex, gradeTerms: labels, failedOnly } = this.data
        this.setData({ groups: grades(rows, gradeIndex ? labels[gradeIndex] : '', '', failedOnly) })
      }
    } catch (error) {
      if (version === this.version) this.setData({ gradePreviewError: (error as Error).message })
    } finally {
      if (version === this.version) this.setData({ gradePending: false })
    }
  },
  setGradeTerms(rows: Row[]) {
    const available = gradeTerms(rows)
    const labels = ['全部学期', ...available]
    const old = this.data.gradeTerms[this.data.gradeIndex]
    const gradeIndex = old ? Math.max(0, labels.indexOf(old)) : available.indexOf(semester()) + 1
    this.setData({ gradeTerms: labels, gradeIndex })
  },
  async reload(event?: unknown, pulling = false) {
    const { title, term, level } = this.data,
      kind = level ? '等级成绩' : title
    const id = ++this.version
    const cache = (title === '校历' ? 'dates:' : 'study:' + kind + ':') + key(term)
    const logged = demo() || !!account()
    const file = title === '全校课表' ? readSchool(term) : null
    const stored = file || (!demo() && logged ? wx.getStorageSync(cache) : null)
    const timed = !demo() && logged && title !== '全校课表'
    const previous = file ? schoolSavedAt(term) : timed && stored ? Number(wx.getStorageSync(cache + ':time')) : 0
    hideSync(this)
    if (previous && !pulling) showSync(this, previous, !!event && !(file && (!logged || demo() || isImported(term))))
    if (title === '全校课表' && this.identity !== key(term)) {
      this.picked.clear()
      this.setData({ onlyAudited: false, schoolBatch: false, schoolSummary: '' })
    }
    if (title === '成绩' && this.identity !== key(term)) {
      this.gradeSources = []
      this.gradeWords = ['', '']
      this.setData({ groups: [], levels: [], gradeTerms: [], gradeIndex: 0, word: '' })
    }
    if (title === '考试安排' && this.identity !== key(term)) {
      this.close()
      this.examResults = []
      this.readImports()
      this.setData({ examLimit: 50, showImports: !!wx.getStorageSync('showExamImports') })
    }
    this.identity = key(term)
    const neighbour = title === '成绩' && logged && !this.gradeSources[Number(!level)]
    if (title === '成绩') this.setData({ gradePending: neighbour, gradePreviewError: '' })
    if (pulling) {
      // Keep the same scroll-view mounted, particularly the calendar.
      this.setData({ loading: true, pulling: true, error: '' })
    } else {
      this.matches = []
      this.source = []
      clearTimeout(this.calendarTimer)
      this.range = null
      this.setData({ calendarAnchor: '' })
      this.setData({
        ...begin(title, level, this.data.compactGrades),
        demo: demo(),
        needsLogin: false,
        loading: true,
        pulling: false,
        error: '',
        logged,
        ready: false,
        refreshable: false,
        calendar: [],
        rows: [],
        exams: [],
        ...(title === '成绩' ? (level ? { levels: [] } : { groups: [] }) : {}),
        selection: '',
        caption: '',
      })
    }
    const accept = (result: Dates | Row[]) => {
      if (Array.isArray(result))
        this.source = title === '全校课表' ? result.filter((r) => !!r.meeting) : result
      else this.range = result
      if (title === '成绩') {
        this.gradeSources[Number(level)] = this.source
        if (!level) this.setGradeTerms(this.source)
      }
      this.apply()
      this.setData({ refreshable: true })
      if (demo() && !file) showSync(this, Date.now(), false)
    }
    try {
      if (file && (!event || !logged || demo() || isImported(term))) {
        accept(file)
        return
      }
      if (!logged && title === '考试安排') return accept([])
      if (!logged) throw Error('请先登录教务系统')
      const saved = title === '成绩' && this.gradeSources[Number(level)]
      if ((saved || stored) && !event) {
        accept(saved || stored!)
        return
      }
      const result =
        title === '校历'
          ? demo()
            ? demoDates(term)
            : await fetchCalendar(term)
          : await load(kind, term, '', 1)
      if (id !== this.version || this.identity !== key(term)) return
      accept(result)
      if (!demo()) {
        // A large university-wide schedule may exceed WeChat's per-key storage quota.
        if (title === '全校课表') {
          if (this.source.length && this.identity === key(term)) {
            try {
              saveSchool(term, this.source)
            } catch {
              toast('课表已加载，未能保存本地副本')
            }
          }
          showSync(this, schoolSavedAt(term), false)
          return
        }
        const now = Date.now()
        wx.setStorageSync(cache, result)
        wx.setStorageSync(cache + ':time', now)
        showSync(this, now, false)
        if (!Array.isArray(result))
          wx.setStorageSync('calendar:' + key(term), firstMonday(result.first))
      }
    } catch (e) {
      if (id !== this.version) return
      if (!pulling) {
        if (previous) showSync(this, previous, false)
        if (stored) accept(stored)
        else this.apply()
      }
      this.setData({
        needsLogin: (e as Error).message.includes('登录'),
        error:
          (e as Error).message +
          (pulling ? ' · 保留上次结果' : stored ? ' · 当前显示本地记录' : ''),
      })
    } finally {
      if (this.version === id) {
        this.setData({ loading: false, ready: true, pulling: false })
        if (neighbour && !this.data.needsLogin) this.preloadGrades(!level, id)
        else if (neighbour) this.setData({ gradePending: false })
      }
    }
  },
  apply() {
    const {
      title,
      term,
      filter,
      word,
      gradeTerms: labels,
      gradeIndex,
      failedOnly,
      level,
      school,
    } = this.data
    if (title === '成绩') {
      if (level) {
        const q = word.trim().toLowerCase()
        const levels = this.source.filter((r) =>
          [r.title, r.value, r.detail.replace(/\//g, '-')].some((s) =>
            s == null ? undefined : s.toLowerCase().includes(q),
          ),
        )
        this.setData({ levels, empty: levels.length ? '' : '没有匹配的等级成绩' })
      } else {
        const all = grades(this.source, '', '', false)
        const groups = grades(this.source, gradeIndex ? labels[gradeIndex] : '', word, failedOnly)
        this.setData({
          groups,
          total: all.length,
          passed: all.filter((g) => !g.failed).length,
          empty: groups.length ? '' : '没有匹配的课程成绩',
        })
      }
    } else if (title === '考试安排') {
      const { rows, browse } = mergeExams(this.source, manualExams(term), this.importOptions, this.data.showImports, this.data.examHasCourses)
      const rules = activeRules(owner())
      const list = exams(rows, filter, word, Date.now(), name => shorten(name, rules, 1))
        .map(e => ({ ...e, displayTitle: shorten(e.title, rules, 1), displayRoom: shorten(e.room, rules) }))
      if (browse) list.forEach(e => { e.featured = false })
      if (this.data.sheet === '考试详情') {
        const current = this.data.exam
        const match = list.find(e => e.title === current.title && e.from === current.from && e.date === current.date)
        if (match && match.remaining !== current.remaining) this.setData({ 'exam.remaining': match.remaining })
      }
      if (this.data.sheet === '集中考试安排') this.filterOptions(Math.max(30, this.data.examOptions.length))
      this.examResults = list
      this.setData({
        examBrowse: browse,
        examTotal: list.length,
        exams: list.slice(0, this.data.examLimit),
        empty: list.length
          ? ''
          : word
            ? '没有匹配的记录'
            : ['暂无考试安排', '暂无待考考试', '暂无已结束的考试'][filter],
      })
    } else if (title === '全校课表') {
      const saved = audits(term)
      const added = new Set(saved.map(meetingKey))
      const enrolled = lessons(term).filter((c) => c.badge !== '蹭')
      const available = new Set<string>(),
        existing = new Set<string>()
      const sourceKeys = new Set(this.source.map((r) => meetingKey(r.meeting!)))
      const all = this.data.onlyAudited
        ? saved.map(meetingRow)
        : this.source.concat(saved.filter((m) => !sourceKeys.has(meetingKey(m))).map(meetingRow))
      const rules = activeRules(owner())
      const format = (v: string, target = 0) => (this.data.compact ? shorten(v, rules, target) : v)
      const rows = schoolFilter(all, word, school, format)
      this.schoolGroups = groupSchool(rows, format)
      const width = Math.min(1100, this.data.barSpace + this.data.capWidth) - 32
      const cols = Math.max(1, Math.floor((width + 10) / 310))
      const schoolWidth = (width + 10) / cols - 10
      const usable = schoolWidth - (this.data.schoolBatch ? 74 : 28)
      this.matches = this.schoolGroups.map(({ title, detail, teacher, room, entries }) => {
        const ids = entries.map((r) => {
          const m = r.meeting!,
            id = meetingKey(m)
          if (
            !added.has(id) &&
            enrolled.some(
              (c) =>
                c.title === m.title &&
                c.day === m.day &&
                c.weeks === m.weeks &&
                m.sections.every((n) => c.sections.includes(n)),
            )
          )
            existing.add(id)
          else if (m.sections.some((n) => n >= 1 && n <= 12)) available.add(id)
          return id
        })
        const labelWidth = Array.from(detail).reduce(
          (sum, c) => sum + (c.charCodeAt(0) > 255 ? 14 : 8),
          0,
        )
        return {
          id: entries[0].title,
          title,
          detail,
          teacher,
          room,
          split: usable >= 240,
          stacked: usable < labelWidth + 106,
          checked: ids.some((k) => this.picked.has(k)),
          partial:
            ids.some((k) => this.picked.has(k)) &&
            ids.some((k) => available.has(k) && !this.picked.has(k)),
          saved: ids.filter((k) => added.has(k)).length,
          available: ids.some((k) => available.has(k)),
        }
      })
      this.savedKeys = added
      this.enrolledKeys = existing
      const allVisible =
        available.size > 0 && Array.from(available).every((k) => this.picked.has(k))
      for (const k of this.picked.keys()) available.add(k)
      this.eligible = available
      const picked = Array.from(this.picked.values())
      const removeCount = picked.filter((m) => added.has(meetingKey(m))).length
      const schoolSummary = [
        school.teacher,
        format(school.room),
        school.clazz,
        days[school.day] && school.day ? days[school.day] : '',
        school.period ? periods[school.period] + ' 节' : '',
        school.week ? '第 ' + school.week + ' 周' : '',
      ]
        .filter(Boolean)
        .join(' · ')
      this.setData({
        schoolWidth,
        schoolColumns: cols,
        schoolSummary,
        allVisible,
        removeCount,
        addCount: picked.length - removeCount,
        pickedCourses: new Set(picked.map((m) => m.title)).size,
        rows: this.matches.slice(0, Math.max(40, this.data.rows.length)),
        matchCount: rows.length,
        empty: rows.length
          ? ''
          : word || schoolSummary || this.data.onlyAudited
            ? '没有符合条件的课次'
            : '暂无记录',
      })
    } else if (this.range) {
      const keepPosition = this.data.pulling
      const calendar = calendarGrid(this.range),
        current = calendar.find((r) => r.highlight)
      const index = current ? calendar.indexOf(current) : 0
      const anchor = calendar[Math.max(0, index - 2)]
      this.setData(
        { calendar, caption: this.range.first + ' 至 ' + this.range.last, empty: '' },
        () => {
          if (keepPosition || !current || !anchor) return
          clearTimeout(this.calendarTimer)
          this.calendarTimer = setTimeout(
            () => this.setData({ calendarAnchor: 'week' + anchor.week }),
            160,
          )
        },
      )
    }
  },
  more() {
    if (this.data.title === '考试安排') {
      if (this.data.loading) return
      if (this.data.examLimit < this.examResults.length) {
        const examLimit = this.data.examLimit + 50
        const patch: Record<string, unknown> = { examLimit }
        this.examResults.slice(this.data.examLimit, examLimit).forEach((row, i) => {
          patch['exams[' + (this.data.examLimit + i) + ']'] = row
        })
        this.setData(patch)
      }
      return
    }
    const offset = this.data.rows.length
    if (offset >= this.matches.length) return
    const next: Record<string, Row> = {}
    this.matches.slice(offset, offset + 40).forEach((row, i) => {
      next['rows[' + (offset + i) + ']'] = row
    })
    this.setData(next)
  },
  action(e: Tap) {
    const label = e.currentTarget.dataset.label
    if (label === '更多') {
      const itemList = this.data.bar.overflow.map((b) => b.label)
      wx.showActionSheet({ itemList, success: (r) => this.run(itemList[r.tapIndex]) })
    } else this.run(label)
  },
  run(label: string) {
    switch (label) {
      case '刷新':
        this.reload(true)
        break
      case '切换学期':
      case '课程概览':
        this.setData({ sheet: label })
        break
      case '切换布局': {
        const compactGrades = !this.data.compactGrades
        wx.setStorageSync('compactGrades', compactGrades)
        this.setData({ compactGrades, ...begin('成绩', false, compactGrades) })
        break
      }
      case '搜索':
        this.setData({ searchVisible: !this.data.searchVisible, word: '' })
        this.apply()
        break
      case '学期与考试安排':
        this.manageExams()
        break
      case '新增考试':
      case '添加考试':
        this.beginEditor(false)
        break
      case '筛选':
        if (!this.data.refreshable) return
        let lastWeek = 0
        for (const r of this.source) {
          if (!r.meeting) continue
          for (const v of r.meeting.weeks.match(/\d+/g) || [])
            lastWeek = Math.max(lastWeek, Number(v))
        }
        const count = Math.min(30, lastWeek || 20)
        enterLayer(this, '.panel')
        const options = (k: 'teacher' | 'room' | 'clazz') => [
          '全部',
          ...new Set(
            this.source
              .map((r) => (r.meeting == null ? undefined : r.meeting[k]) || '')
              .filter(Boolean)
              .sort(),
          ),
        ]
        this.setData({
          weeks: ['全部', ...Array.from({ length: count }, (_, i) => '第 ' + (i + 1) + ' 周')],
          filterOptions: {
            teacher: options('teacher'),
            room: options('room'),
            clazz: options('clazz'),
          },
          draft: { ...this.data.school },
          schoolHint: { raw: '', display: '' },
          sheet: label,
        })
        break
      case '今天':
        if (this.data.term !== semester()) {
          this.setData({ term: semester(), termIndex: this.data.terms.indexOf(semester()) })
          this.reload()
        } else {
          this.setData({ selection: '', calendarAnchor: '' }, () => this.apply())
        }
    }
  },
  type(e: Input) {
    this.schoolTop()
    this.setData({ word: e.detail.value })
    this.apply()
  },
  reset() {
    this.schoolTop()
    this.setData({ word: '' })
    this.apply()
  },
  changeLevel(e: Tap) {
    const level = !!Number(e.currentTarget.dataset.i)
    if (level === this.data.level) return
    this.gradeWords[Number(!level)] = this.data.word
    this.setData({ level, word: this.gradeWords[Number(level)] })
    const source = this.gradeSources[Number(level)]
    if (!source || !this.gradeSources[Number(!level)] || this.data.loading || this.data.error) {
      this.reload()
      return
    }
    // Do not briefly empty a populated swiper item; doing so loses its scroll position.
    this.source = source
    hideSync(this)
    if (demo()) showSync(this, Date.now(), false)
    else if (account()) {
      const cache = 'study:' + (level ? '等级成绩' : '成绩') + ':' + key(this.data.term)
      const time = Number(wx.getStorageSync(cache + ':time'))
      if (time) showSync(this, time, false)
    }
    this.setData(begin('成绩', level, this.data.compactGrades))
    this.apply()
  },
  selectGrade(e: Pick) {
    this.resultToTop()
    this.setData({ gradeIndex: Number(e.detail.value) })
    this.apply()
  },
  toggleFailed() {
    this.resultToTop()
    this.setData({ failedOnly: !this.data.failedOnly })
    this.apply()
  },
  calendarMenu() {
    const prefix = 'dates:' + owner() + ':'
    const saved = new Set((wx.getStorageInfoSync ? wx.getStorageInfoSync().keys : [])
      .filter(k => k.startsWith(prefix)).map(k => k.slice(prefix.length))
      .filter(t => /^\d{4}-\d{4}-[12]$/.test(t)))
    const terms = [...new Set([...this.data.terms, ...saved])].sort().reverse()
    const calendarTerms = terms.map(term => ({ term, current: term === semester(), saved: saved.has(term) }))
    enterLayer(this, '.panel')
    this.setData({ terms, calendarTerms, sheet: '切换学期', termIndex: terms.indexOf(this.data.term) })
  },
  deleteCalendar(e: Tap) {
    const term = e.currentTarget.dataset.term
    const id = key(term)
    if (term === semester() || !wx.getStorageSync('dates:' + id)) return
    this.ask({
      title: '删除校历缓存？',
      content: '仅删除本机上 ' + term + ' 的校历缓存。再次打开该学期时将重新获取。',
      confirmText: '删除',
      success: r => {
        if (!r.confirm || id !== key(term) || term === semester()) return
        if (term === this.data.term) {
          this.version++
          this.setData({ loading: false, pulling: false, ready: true })
          hideSync(this)
        }
        for (const k of ['dates:' + id, 'dates:' + id + ':time', 'calendar:' + id]) wx.removeStorageSync(k)
        this.calendarMenu()
      },
    })
  },
  selectTerm(e: Pick) {
    const i = Number(e.detail.value)
    this.setData({ termIndex: i, term: this.data.terms[i], word: '', school: { ...emptyFilters } })
    this.reload()
  },
  selectFilter(e: Tap) {
    this.resultToTop()
    this.setData({ filter: +e.currentTarget.dataset.i, examLimit: 50 })
    this.apply()
  },
  selectDay(e: Tap) {
    const day = e.currentTarget.dataset.day
    if (!day || !this.range) return
    const selection = day === this.data.selection || day === iso(new Date()) ? '' : day
    this.setData({
      selection,
      caption: selection ? distanceLabel(selection) : this.range.first + ' – ' + this.range.last,
    })
  },
  toggleAttempt(e: Tap) {
    const i = Number(e.currentTarget.dataset.i)
    const row = this.data.attempts[i]
    if (i > 0 && row && row.breakdown.length)
      this.setData({ ['attempts[' + i + '].expanded']: !row.expanded })
  },
  view(e: Tap) {
    if (!this.data.schoolBatch) enterLayer(this, '.panel', this.data.level ? 'dialog' : 'sheet')
    const i = Number(e.currentTarget.dataset.i)
    if (this.data.title === '成绩') {
      if (this.data.level) this.setData({ sheet: '等级成绩', detail: this.data.levels[i] })
      else {
        const g = this.data.groups[i]
        this.setData({ sheet: '成绩详情', attempts: g.attempts.slice().reverse().map(transcriptAttempt) })
      }
    } else if (this.data.title === '考试安排') {
      const exam = this.data.exams[i]
      const match = exam.imported && this.importOptions.find(o => o.exam.id === exam.id && o.title === exam.title &&
        o.exam.date === exam.date && o.exam.from === exam.from && o.exam.to === exam.to)
      this.setData({ sheet: '考试详情', exam: { ...exam, manual: exam.manual || '' },
        examClasses: match ? [match.department, match.detail].filter(Boolean).join('\n') : '' })
    } else {
      const group = this.schoolGroups[i]
      if (!group) return
      if (this.data.schoolBatch)
        this.openReview(
          group.entries.map((r) => r.meeting!),
          '选择课次',
        )
      else this.openMeeting(group)
    }
  },
  schoolMore() {
    this.setData({ sheet: '更多操作' })
  },
  schoolAction(e: Tap) {
    const origin = this.data.sheet
    this.close()
    this.previousSchoolSheet = origin === '切换学期' ? origin : ''
    const label = e.currentTarget.dataset.label
    if (label === '管理本地课表') return this.openSchoolData()
    if (label === '切换学期') {
      this.setData({ sheet: label })
      return enterLayer(this, '.panel')
    }
    this.run(label)
  },
  schoolTerm(e: Tap) {
    this.close()
    const i = +e.currentTarget.dataset.i
    if (i !== this.data.termIndex)
      this.selectTerm({ detail: { value: String(i) }, currentTarget: { dataset: {} } })
  },
  clearSchool() {
    this.setData({ school: { ...emptyFilters } })
    this.schoolTop()
    this.apply()
  },
  trackSchool(e: { detail: { scrollTop: number } }) {
    if (this.data.title === '考试安排')
      return this.resultScroll({ currentTarget: { dataset: { lane: 0 } }, detail: e.detail })
    if (this.data.title === '全校课表') this.schoolOffset = e.detail.scrollTop
  },
  schoolTop() {
    if (this.data.title === '成绩' || this.data.title === '考试安排') return this.resultToTop()
    if (this.schoolOffset)
      this.setData({ schoolY: this.schoolOffset }, () => this.setData({ schoolY: 0 }))
  },
  startSchoolBatch() {
    if (!this.data.logged || this.data.loading) return
    this.setData({ schoolBatch: true })
    this.apply()
  },
  finishSchoolBatch() {
    this.picked.clear()
    this.setData({ schoolBatch: false })
    this.apply()
  },
  holdSchool(e: Tap) {
    if (!this.data.logged || this.data.loading) return
    if (!this.data.schoolBatch) this.setData({ schoolBatch: true })
    this.toggleSchool(e)
  },
  toggleSchool(e: Tap) {
    const group = this.schoolGroups[+e.currentTarget.dataset.i]
    if (group) this.toggleMeetings(group.entries)
  },
  selectVisible() {
    this.toggleMeetings(this.schoolGroups.flatMap((g) => g.entries))
  },
  toggleMeetings(rows: Row[]) {
    const available = rows.map((r) => r.meeting!).filter((m) => this.eligible.has(meetingKey(m)))
    if (!available.length) {
      this.apply()
      return toast('没有可操作的课次')
    }
    const remove = available.every((m) => this.picked.has(meetingKey(m)))
    for (const m of available) {
      if (remove) this.picked.delete(meetingKey(m))
      else this.picked.set(meetingKey(m), m)
    }
    this.apply()
  },
  toggleAudited() {
    this.setData({ onlyAudited: !this.data.onlyAudited })
    this.schoolTop()
    this.apply()
  },
  openMeeting(group: ReturnType<typeof groupSchool>[number]) {
    this.setData(
      {
        sheet: '全校课程详情',
        meetingRows: group.entries,
        ...schoolDetail(group, this.savedKeys, this.enrolledKeys),
      },
      () => this.measureSchoolDetail(),
    )
  },
  audit(e?: Tap) {
    const row = this.data.meetingRows[e ? Number(e.currentTarget.dataset.i) : 0]
    if (!row || !row.meeting || !this.data.logged) return
    const m = row.meeting
    if (this.savedKeys.has(meetingKey(m))) {
      this.ask({
        title: '移除蹭课',
        content: '从个人课表移除「' + m.title + '」？仅移出本机课表，不影响教务选课。',
        confirmText: '移除',
        success: ({ confirm }) => {
          if (confirm) this.saveAudits([m], true)
        },
      })
    } else this.saveAudits([m], false)
  },
  reviewGroup(e: Tap) {
    this.openReview(
      this.data.meetingRows.map((r) => r.meeting!),
      e.currentTarget.dataset.remove ? '批量移除' : '批量蹭课',
    )
  },
  reviewBatch(e: Tap) {
    this.openReview(
      Array.from(this.picked.values()),
      e.currentTarget.dataset.remove ? '批量移除' : '批量蹭课',
    )
  },
  openReview(meetings: Meeting[], sheet: string) {
    const edit = sheet === '选择课次'
    const rows = meetings.filter(
      (m) =>
        this.eligible.has(meetingKey(m)) &&
        (edit || this.savedKeys.has(meetingKey(m)) === (sheet === '批量移除')),
    )
    if (!rows.length) return toast('没有可操作的课次')
    this.reviewOrigin = this.data.sheet
    this.reviewMeetings = rows
    const reviewRows = rows.map((m) => ({
      title: m.title,
      detail: meetingRow(m).detail,
      more: [m.teacher, m.room, m.clazz, this.savedKeys.has(meetingKey(m)) ? '已蹭课' : '']
        .filter(Boolean)
        .join(' · '),
      checked: !edit || this.picked.has(meetingKey(m)),
    }))
    const reviewCount = reviewRows.filter((r) => r.checked).length
    this.setData({ sheet, reviewRows, reviewCount, reviewAll: reviewCount === rows.length })
    enterLayer(this, '.panel')
  },
  checkReview(e: Tap) {
    const i = +e.currentTarget.dataset.i
    const checked = !this.data.reviewRows[i].checked
    const reviewCount = this.data.reviewCount + (checked ? 1 : -1)
    this.setData({
      ['reviewRows[' + i + '].checked']: checked,
      reviewCount,
      reviewAll: reviewCount === this.data.reviewRows.length,
    })
  },
  checkReviewAll() {
    const checked = !this.data.reviewAll
    this.setData({
      reviewAll: checked,
      reviewCount: checked ? this.data.reviewRows.length : 0,
      reviewRows: this.data.reviewRows.map((r) => ({ ...r, checked })),
    })
  },
  confirmReview() {
    const { sheet, reviewRows } = this.data
    const chosen = this.reviewMeetings.filter((_, i) => reviewRows[i].checked)
    if (sheet === '选择课次') {
      this.reviewMeetings.forEach((m) => this.picked.delete(meetingKey(m)))
      chosen.forEach((m) => this.picked.set(meetingKey(m), m))
      this.close()
      this.apply()
    } else if (chosen.length) this.saveAudits(chosen, sheet === '批量移除')
  },
  saveAudits(chosen: Meeting[], remove: boolean) {
    const { term, logged, schoolBatch } = this.data
    if (!logged || this.identity !== key(term)) return
    const saved = new Map(audits(term).map((m) => [meetingKey(m), m] as const))
    for (const m of chosen) {
      const k = meetingKey(m)
      if (!this.eligible.has(k)) continue
      if (remove) saved.delete(k)
      else saved.set(k, m)
    }
    try {
      wx.setStorageSync('audits:' + key(term), Array.from(saved.values()))
    } catch {
      return toast('保存失败，请检查可用空间')
    }
    toast(remove ? '已从个人课表移除' : '已添加到个人课表')
    this.close()
    if (schoolBatch) this.finishSchoolBatch()
    else this.apply()
  },
  pickSchool(e: Pick) {
    const k = e.currentTarget.dataset.k as 'teacher' | 'room' | 'clazz'
    const index = Number(e.detail.value)
    this.setData({ ['draft.' + k]: index ? this.data.filterOptions[k][index] : '' })
  },
  changeDraft(e: Pick) {
    const k = e.currentTarget.dataset.k
    this.setData({
      ['draft.' + k]: ['week', 'day', 'period'].includes(k)
        ? Number(e.detail.value)
        : e.detail.value,
    })
  },
  clearDraft() {
    this.setData({ draft: { ...emptyFilters }, schoolHint: { raw: '', display: '' } })
  },
  saveDraft() {
    const d = this.data.draft
    this.setData({
      school: { ...d, teacher: d.teacher.trim(), room: d.room.trim(), clazz: d.clazz.trim() },
    })
    this.schoolTop()
    this.close()
    this.apply()
  },
  examMap() {
    const { room, campus } = this.data.exam
    if (room) wx.navigateTo({ url: '/pages/feature/feature?title=' + encodeURIComponent('校园地图') +
      '&word=' + encodeURIComponent(campus && !room.includes('校区') ? campus + room : room) })
  },
  readImports() {
    try {
      const { table, options, hasCourses } = localExams(this.data.term)
      this.examTable = table
      this.importOptions = options
      this.setData({ examHasCourses: hasCourses, examFileCount: table ? table.records.length : 0 })
    } catch {
      this.examTable = null
      this.importOptions = []
      this.setData({ examFileCount: 0, examHasCourses: false })
      toast('无法读取预排，请重新导入')
    }
  },
  manageExams() {
    enterLayer(this, '.panel')
    this.setData({ sheet: '学期与考试安排', examManager: true, examSaved: examTerms(this.data.terms) })
  },
  changeExamTerm(e: Tap) {
    const { term, kind } = e.currentTarget.dataset
    const terms = this.data.examSaved.map(t => t.term)
    this.close()
    if (term !== this.data.term) {
      this.setData({ terms, term, termIndex: terms.indexOf(term), word: '' })
      this.reload()
    }
    if (kind === '预排') this.openOptions(true)
    if (kind === '手动') this.listManual()
  },
  listManual() {
    const manualList = manualExams(this.data.term).slice().sort((a, b) =>
      (a.exam!.date + a.exam!.from).localeCompare(b.exam!.date + b.exam!.from))
    this.setData({ manualList, sheet: '手动添加', examManager: true })
  },
  viewManual(e: Tap) {
    const item = this.data.manualList[+e.currentTarget.dataset.i]
    if (!item) return
    const exam = exams([item], 0, '')[0]
    if (!exam) return
    const rules = activeRules(owner())
    this.setData({ sheet: '考试详情', exam: { ...exam, manual: exam.manual || '',
      displayTitle: shorten(exam.title, rules, 1), displayRoom: shorten(exam.room, rules) }, examClasses: '' })
  },
  deleteExams(e: Tap) {
    const { term, kind } = e.currentTarget.dataset
    const id = key(term)
    const label = kind === '预排' ? '导入表和场次选择' : kind === '教务' ? '教务考试缓存' : '全部手动考试'
    this.ask({
      title: '删除 ' + term + ' 的' + label + '？',
      content: '仅删除本机该学期的' + label + '，其他来源的考试安排不受影响。',
      confirmText: '删除',
      success: r => {
        if (!r.confirm || id !== key(term) || this.identity !== key(this.data.term)) return
        try { clearExamData(term, kind) } catch { return toast('删除失败，请重试') }
        if (term === this.data.term) {
          if (kind === '预排') this.readImports()
          if (kind === '教务') {
            this.version++
            this.source = []
            hideSync(this)
            this.setData({ loading: false, pulling: false, ready: true })
          }
          this.apply()
        }
        this.manageExams()
      },
    })
  },
  importExams() {
    const identity = this.identity
    wx.chooseMessageFile({
      count: 1, type: 'file', extension: ['xls'],
      success: result => {
        if (identity !== this.identity || identity !== key(this.data.term)) return
        const f = result.tempFiles[0]
        if (!f || f.size > maxWorkbookSize) return toast('请选择不超过 16 MB 的 .xls 文件')
        let table: Table
        try {
          const file = wx.getFileSystemManager().readFileSync(f.path) as ArrayBuffer
          table = parseExamTable(readExamRows(file))
        } catch { return toast('无法读取，请选择学校原始 .xls 考试安排表') }
        const term = table.term
        const save = () => {
          if (identity !== this.identity || identity !== key(this.data.term)) return
          try { saveTable(table) } catch { return toast('保存失败，请检查可用空间') }
          const terms = [...new Set([...this.data.terms, term])].sort().reverse()
          this.close()
          if (term !== this.data.term) {
            this.setData({ term, terms, termIndex: terms.indexOf(term), word: '', filter: 0 })
            this.reload()
          } else {
            this.readImports()
            this.apply()
          }
          this.openOptions(false)
          toast('已导入 ' + term + ' 学期的考试安排')
        }
        let previous: Table | null = null
        try { previous = readTable(term) } catch {}
        if (previous && JSON.stringify(previous.records) === JSON.stringify(table.records)) table = previous
        if (previous && previous !== table) {
          this.ask({ title: '替换 ' + term + ' 的预排？', content: '新文件会替换原有导入表和场次选择。',
            success: r => { if (r.confirm) save() } })
        } else save()
      },
      fail: e => { if (!/cancel/i.test(e.errMsg)) toast('无法选择文件，请重试') },
    })
  },
  toggleImports() {
    const showImports = !this.data.showImports
    try { wx.setStorageSync('showExamImports', showImports) } catch { return toast('保存失败，请重试') }
    this.setData({ showImports })
    this.apply()
  },
  openOptions(manager: boolean) {
    if (!this.examTable) return
    this.setData({ sheet: '集中考试安排', examManager: manager, examQuery: '', examOnly: this.data.examHasCourses })
    this.filterOptions()
  },
  queryOptions(e: Input) {
    this.setData({ examQuery: e.detail.value })
    this.filterOptions()
  },
  toggleOnly() {
    this.setData({ examOnly: !this.data.examOnly })
    this.filterOptions()
  },
  filterOptions(limit = 30) {
    this.examMatches = visibleOptions(this.importOptions, this.source, this.data.examOnly, this.data.examQuery)
    this.setData({ examOptions: this.examMatches.slice(0, limit), examOptionCount: this.examMatches.length })
  },
  moreOptions() {
    if (this.data.sheet !== '集中考试安排') return
    const offset = this.data.examOptions.length
    if (offset >= this.examMatches.length) return
    const patch: Record<string, unknown> = {}
    this.examMatches.slice(offset, offset + 30).forEach((o, i) => { patch['examOptions[' + (offset + i) + ']'] = o })
    this.setData(patch)
  },
  chooseOption(e: Tap) {
    const option = this.examMatches[+e.currentTarget.dataset.i]
    if (!option || !this.examTable || this.identity !== key(this.data.term)) return
    if (covered(option, this.source)) return toast('教务已公布，无需导入')
    const choice = { teachers: option.teachers, row: option.selected ? -1 : option.row }
    const table = { ...this.examTable, choices: { ...this.examTable.choices, [option.key]: choice } }
    try { saveTable(table) } catch { return toast('保存失败，请重试') }
    this.examTable = table
    this.importOptions = matchExams(table, examCourses(this.data.term))
    this.apply()
  },
  beforeEdit: null as ReturnType<typeof blankExam> | null,
  beginEditor(edit: boolean) {
    this.beforeEdit = edit ? { ...this.data.exam } : null
    this.pickedTime = new Set()
    this.setData({
      exam: this.beforeEdit || blankExam(), sheet: edit ? '编辑考试' : '新增考试', editing: true,
      hideScheduled: true, cetHint: '', examConflict: false,
    })
    this.updateChoices()
  },
  edit() {
    this.beginEditor(true)
  },
  updateChoices() {
    const { term, hideScheduled } = this.data
    this.setData({ examCourses: examChoices(term, [...this.source, ...manualExams(term), ...this.importOptions.filter(o => o.selected)], hideScheduled) })
  },
  toggleScheduled() {
    this.setData({ hideScheduled: !this.data.hideScheduled })
    this.updateChoices()
  },
  pickCourse(e: Pick) {
    this.setData({ 'exam.title': this.data.examCourses[+e.detail.value] })
    this.updateExam()
  },
  changeExam(e: Pick) {
    const k = e.currentTarget.dataset.k
    if (['date', 'from', 'to'].includes(k)) this.pickedTime.add(k)
    this.setData({ ['exam.' + k]: e.detail.value })
    if (k === 'title' || k === 'id') this.updateExam()
  },
  examCet() {
    if (this.beforeEdit && this.beforeEdit.title === this.data.exam.title) return null
    return cetTimes(this.data.exam.title, this.data.term, wx.getStorageSync('cet:dates'))
  },
  updateExam(fetch = true) {
    const request = ++this.cetRequest
    const { exam } = this.data
    const cet = this.examCet()
    const patch: Record<string, unknown> = { examConflict: covered({ title: exam.title, detail: '', exam }, this.source), cetHint: '' }
    if (cet) {
      if (!cet.oral) {
        if (!this.pickedTime.has('from')) patch['exam.from'] = cet.from
        if (!this.pickedTime.has('to')) patch['exam.to'] = cet.to
      }
      if (cet.date && !this.pickedTime.has('date')) patch['exam.date'] = cet.date
      patch.cetHint = cet.oral ? '口试请按准考证填写时间。' : '四六级考试 · ' + cet.from + '–' + cet.to + '，请核对时间。'
      if (!cet.date) {
        patch.cetHint += '请手动选择考试日期。'
        if (fetch && !demo()) {
          publicRequest<string>('https://resource.neea.edu.cn/project/CET/IndexEdu.css').then(html => {
            if (request !== this.cetRequest || !this.data.editing || this.identity !== key(this.data.term)) return
            const schedule = cetContent(html)
            if (schedule.rows.length) wx.setStorageSync('cet:dates', { ...schedule, time: Date.now() })
            this.updateExam(false)
          }).catch(() => {})
        }
      }
    }
    this.setData(patch)
  },
  changeCampus(e: Tap) {
    const campus = e.currentTarget.dataset.campus
    this.setData({ 'exam.campus': this.data.exam.campus === campus ? '' : campus })
  },
  storeManual(rows: Row[]) {
    if (this.identity !== key(this.data.term)) return
    try {
      wx.setStorageSync('manual:' + this.identity, rows)
    } catch { return toast('保存失败，请重试') }
    this.setData({ filter: 0, word: '', examLimit: 50 })
    this.close()
    this.apply()
  },
  saveExam() {
    const { title, id, date, from, to, campus, room, manual } = this.data.exam
    if (!title.trim()) return toast('请输入课程名称')
    const cet = this.examCet()
    if (cet && !cet.date && !this.pickedTime.has('date')) return toast('请核对本学期的四六级考试日期')
    if (cet && cet.oral && (!this.pickedTime.has('from') || !this.pickedTime.has('to'))) return toast('请按准考证填写口试时间')
    const exam: Exam = { id: id.trim(), date, from, to, campus, room: room.trim(), manual: manual || String(Date.now()) }
    if (!validExam(exam)) return toast('结束时间须晚于开始时间')
    const rows = manualExams(this.data.term).filter(
      (r) => (r.exam == null ? undefined : r.exam.manual) !== exam.manual,
    )
    this.storeManual([...rows, { title: title.trim(), detail: date, exam }])
  },
  removeExam() {
    const { manual, title } = this.data.exam
    if (!manual) return
    this.ask({
      title: '删除考试',
      content: title,
      success: (r) => {
        if (r.confirm)
          this.storeManual(
            manualExams(this.data.term).filter(
              (x) => (x.exam == null ? undefined : x.exam.manual) !== manual,
            ),
          )
      },
    })
  },
})
