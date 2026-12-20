import { PortalLogin, initialAuth } from '../../portal-login'
import { currentCard, clearCard, Choice } from '../../campus-card'
import { changePolicy, policy, vpnUser, disconnectVpn, networkRevision, rememberGateway, restoreGateway } from '../../campus-network'
import { loadCodes, personalCodes, saveCodes } from '../../secure-store'
import { attach, disconnect, signIn } from '../../activity'
import { sheetActions, sheetData } from '../../sheet'
import { showSync, hideSync } from '../../sync'
import { openDocumentLink } from '../../document-link'
import type { DocumentBlock } from '../../document'
import { refreshActions, disposeRefresh } from '../../refresh'
import {
  towardTop,
  backActions,
  waveActions,
  badgeActions,
  tabStrip,
  toolbar,
  inputActions,
  promptActions,
  initialPrompt,
  enterLayer,
} from '../../navigation'
import { disposePager, pagerActions, pagerData } from '../../pager'
import { places } from '../../fixtures'
import {
  mapDestination,
  mapCampus,
  mapSearch,
  uniqueLocation,
  focusScale,
  mapScene,
  mapMatches,
  mapGroups,
  overview,
} from '../../mapView'
import { dormChoices, dormFor, demoDorms } from '../../room'
import { shorten, courseDays, periods, editLesson, lessonFromDraft } from '../../calendar'
import { exemptionView } from '../../records'
import { terms } from '../../study'
import { auditCards } from './graduationAudit'
import { clearReport, openReport } from '../../academic'
import { savedIds, rememberId, logoutAccount } from '../../accounts'
import { filterCourses, statuses, levels } from '../../progress'
import { startLogin, clearSession, login, request, Row } from '../../academic'
import { Course, semester, monday, shift, currentWeek } from '../../calendar'
import { load } from '../../data'
import {
  account,
  versionLabel,
  projectUrl,
  demo,
  languageIndex,
  weekLabel,
  insets,
  key,
  open,
  updateNavigationTheme,
  prefs,
  savePrefs,
  owner,
  start,
  sync,
  Tap,
  Input,
  toast,
} from '../../state'
import { barForFeature } from '../../featureBar'
import {
  campuses,
  themes,
  siteGroups,
  contactList,
  pastNoticeRange,
  noticeFilters,
  filterNotices,
  readNotice,
  readCareer,
  libraryFields,
  talkStates,
  bookDetails,
  teacherDetails,
  TeacherSection,
  publicRequest,
  cetContent,
  openCet,
  Shelf,
} from '../../campus'
import { names } from '../../fixtures'
import { activeRules, defaults, readRules, rulesKey, RuleGroup } from '../../rules'
import { totp, parseOtp, OtpAccount } from '../../otp'
function careerRows(rows: Row[], previous: Row[], compact: boolean, offCampus: boolean) {
  const seen = new Set(previous.map(row => row.resourceId))
  const rules = compact && activeRules(owner())
  const fresh = []
  for (const row of rows) {
    const id = row.resourceId
    if (!id || seen.has(id)) continue
    seen.add(id)
    const [date, place = ''] = row.detail.split('\n')
    const venue = [...new Set(place.split(' · ').map(part => part.trim()).filter(Boolean))].join(' · ')
    const local = /^(广东财经大学|廣東財經大學)/.test(venue) || (!offCampus && !/大学|學院|学院|大學/.test(venue))
    const location = rules && local ? shorten(venue, rules) : venue
    const number = Number(id)
    fresh.push({
      ...row, schedule: date.trim(), location,
      badgeSeed: (number ^ Math.floor(number / 4294967296)) & 0x7fffffff,
    })
  }
  return previous.concat(fresh)
}

function contactLayout(width: number, minimumWidth = 320) {
  const api = wx as typeof wx & { getAppBaseInfo?: () => { fontSizeSetting?: number } }
  const scale = ((api.getAppBaseInfo && api.getAppBaseInfo().fontSizeSetting) || 16) / 16
  const minimum = Math.round(minimumWidth * Math.max(1, scale))
  const available = Math.min(1100, width) - 32
  const columns = Math.max(1, Math.floor((available + 12) / (minimum + 12)))
  const remaining = (columns + 1) * minimum + columns * 12 - available
  const cell = Math.floor(Math.min((available + 12) / columns - 12, minimum + remaining / (2 * columns)))
  const gridWidth = (cell + 12) * columns - 12
  return { cell, columns, width: gridWidth, inset: (width - gridWidth) / 2, stack: scale > 1.3 || cell - 28 < 280 }
}

function dialContact(phoneNumber: string) {
  wx.makePhoneCall({
    phoneNumber,
    fail: (err) => {
      if (!/cancel/i.test(err.errMsg)) toast('无法打开拨号界面。')
    },
  })
}

type Fields = Record<string, string>
function ruleView(target: number, selection: number[] = [], groups = readRules(owner()), ruleSelecting = false) {
  const group = groups[target]
  return {
    rulePages: groups.map((entry, lane) => ({
      aliases: defaults[lane],
      builtin: entry.builtin,
      selection: lane === target ? selection : [],
      rules: entry.entries.map((r, i) => ({
        ...r,
        selected: lane === target && selection.includes(i),
      })),
    })),
    ruleSelecting,
    ruleTarget: target,
    aliases: defaults[target],
    builtin: group.builtin,
    selection,
    rules: group.entries.map((r, i) => ({ ...r, selected: selection.includes(i) })),
  }
}
const settings = () => {
  const term = semester(),
    week = currentWeek(start(term))
  return {
    week,
    manualWeek: !!wx.getStorageSync('anchor:' + key(term)),
    draftWeek: week,
    currentWeekLabel: weekLabel(week),
    draftWeekLabel: weekLabel(week),
    versionLabel: versionLabel(),
    projectUrl,
    language: languageIndex(),
    connection: policy(), vpnAccount: vpnUser(),
  }
}
// Never mix user accounts with the isolated sample list.
const exampleCodes: OtpAccount[] = ['GitHub', 'Google', 'Microsoft'].map((issuer, index) => ({
  issuer, label: 'demo@example.com', period: 30, digits: 6,
  secret: ['JBSWY3DPEHPK3PXP', 'GEZDGNBVGY3TQOJQ', 'MZXW6YTBOI'][index],
}))
const otpAccounts = () => demo() ? exampleCodes : personalCodes
type Code = {
  display: string
  letter: string
  progress: number
  reset: boolean
  issuer: string
  label: string
  code: string
  remaining: number
}
const otpView = (): Code[] =>
  otpAccounts().map((a) => {
    const time = Math.floor(Date.now() / 1000)
    const code = totp(a.secret, a.digits, a.period, time),
      mid = Math.ceil(code.length / 2)
    return {
      label: a.label,
      issuer: a.issuer,
      letter: (a.issuer || a.label).slice(0, 1).toUpperCase(),
      code,
      display: code.slice(0, mid) + ' ' + code.slice(mid),
      reset: time % a.period === 0,
      progress: 100 * (1 - (time % a.period) / a.period),
      remaining: a.period - (time % a.period),
    }
  })
const saved = (term: string): Course[] => wx.getStorageSync('added:' + key(term)) || []
function cetBar(note: string) {
  return note
    ? barForFeature('四六级')
    : toolbar('四六级', [{ label: '刷新', icon: 'Refresh' }], insets().barSpace, demo())
}

function cetSchedule(cet: ReturnType<typeof cetContent>) {
  const year = cet.name.match(/^\d{4}/)
  const cetExam = cet.rows.map(({ title, detail }) => {
    const parts = detail.match(/^(\d{1,2})-(\d{1,2})\s*(上午|下午)?\s*[：:]\s*(.*)$/)
    const label = title.replace('口试', '口语')
    if (!parts) return { title: label, detail, languages: '' }
    const date = (year ? year[0] + '-' : '') + ('0' + parts[1]).slice(-2) + '-' + ('0' + parts[2]).slice(-2)
    return { title: label, detail: date + (parts[3] ? '  ' + parts[3] : ''), languages: parts[4] }
  })
  const cetNote = (cet.note || '').trim()
  return { cetExam, cetNote, cetName: cet.name, bar: cetBar(cetNote), pullReady: true }
}

Page({
  ...inputActions,
  ...waveActions,
  ...refreshActions,
  ...pagerActions,
  ...backActions,
  ...sheetActions,
  ...badgeActions,
  ...promptActions,
  data: {
    ...sheetData,
    badgeId: '' as string | number,
    badgeFrame: 0,
    ...pagerData,
    focusedInput: '',
    prompt: initialPrompt,
    book: null as Row | null,
    bookLoading: false,
    meta: null as { title: string; author: string; facts: string[][] } | null,
    groups: null as Shelf[] | null,
    cetGrid: contactLayout(360, 300),
    cetName: '',
    cetNote: '',
    cetExam: [] as Row[],
    courseDays,
    periods,
    lesson: editLesson(),
    editIndex: -1,
    rememberVpn:false,
    auth: initialAuth(), portalError:'', codeValue:'', otpNames:[] as string[],
    cardUser:'', roomItems:[] as Choice[], roomStep:0, roomSelected:'',
    dorm: [] as string[],
    fee: 0,
    ...dormChoices('广州校区'),
    paged: false,
    recordMode: false,
    contactGrid: contactLayout(360),
    contactPages: [contactList(0), contactList(1)],
    laneLists: [] as Row[][],
    recordLabels: [] as string[],
    recordStrip: tabStrip([], insets()),
    recordIndex: -1,
    exemptionStatus: null as string | null,
    exemptionCount: 0,
    exemptionOptions: [{ label: '全部', value: null, key: 'all' }] as { label: string; value: string | null; key: string }[],
    exemptionTerms: [] as { term: string; current: boolean; cached: boolean }[],
    exemptionDeleted: false,
    syncText: '',
    syncVisible: false,
    ...insets(),
    ...prefs(),
    bar: barForFeature('设置'),
    themes,
    siteGroups,
    ...ruleView(0),
    ruleSource: '',
    ruleReplacement: '',
    ruleIndex: -1,
    ruleReady: false,
    ruleError: '',
    siteUrl: '',
    sitePage: '',
    ...settings(),
    sheet: '',
    statuses,
    alertLabels: ['全部等级', '红色预警', '黄色预警', '蓝色预警'],
    alertRows: [] as Row[][],
    alertWidth: 0,
    alertGridWidth: 0,
    alertTop: false,
    alertExpanded: false,
    alertReady: false,
    alertRefresh: false,
    pullReady: false,
    pulling: false,
    alertScroll: 0,
    alertTerms: ['全部学期'],
    alertTerm: 0,
    level: 0,
    status: 0,
    progress: null as Row | null,
    courseWord: '',
    courses: [] as ReturnType<typeof filterCourses>,
    expandedId: -1,
    courseHeights: {} as Record<number, number>,
    remaining: 0,
    hasUnknown: false,
    progressY: 0,
    progressTop: false,
    campuses,
    contacts: contactList(prefs().campus),
    noticeFilters,
    noticeFilter: 0,
    noticeEnd: false,
    noticePending: false,
    noticeQuery: '',
    libraryFields,
    talkStates,
    fieldIndex: 0,
    libraryReady: false,
    librarySubmitted: false,
    offCampus: false,
    codes: [] as Code[],
    menuIndex: -1,
    recent: [] as string[][],
    teacher: null as Row | null,
    teacherLoading: false,
    teacherError: '',
    teacherSections: [] as TeacherSection[],
    teacherTop: false,
    laneTop: [] as boolean[],
    laneY: [] as number[],
    teacherListY: 0,
    teacherDetailY: 0,
    teacherWidth: 0,
    teacherColumns: 1,
    teacherStackLabels: false,
    languageMenu: null as null | { left: number; top: number; height: number; above: boolean },
    languages: ['简体中文', '繁體中文', 'English'],
    connections: ['自动', '直连', '代理'],
    connectionNotes: [
      ['优先使用直连', '仅通过校园网或系统 VPN 访问', '始终通过 WebVPN 访问'],
      ['優先使用直連', '僅透過校園網或系統 VPN 訪問', '始終透過 WebVPN 訪問'],
      ['Try a direct connection first', 'Use the campus network or your device VPN', 'Always use WebVPN'],
    ],
    otpBusy: false,
    otpError: '',
    otpIndex: -1,
    otpSecret: '',
    otpImported: false,
    otpVisible: false,
    otpWidth: 0,
    otpColumns: 1,
    otpSubmitted: false,
    otpSecretError: false,
    otpIssuer: '',
    otpLabel: '',
    otpDigits: '',
    otpPeriod: '',
    otpSelection: [] as number[],
    otpForm: false,
    advanced: false,
    notice: null as Row | null,
    careerError: '', careerDate: '',
    body: '',
    blocks: [] as DocumentBlock[],
    employer: '',
    articleDate: '',
    venue: '',
    venueLocation: '',
    pictures: [] as string[],
    attachments: [] as { url: string; label: string }[],
    siteCopied: {} as Record<string, boolean>,
    siteId: -1,
    siteColumns: 1,
    siteWidth: 0,
    siteStack: false,
    hasMore: true,
    placeholder: '',
    needsLogin: false,
    title: '',
    term: semester(),
    demo: false,
    user: '',
    verify: '',
    captcha: '',
    error: '',
    loading: false,
    list: [] as Row[],
    word: '',
    appendFailed: false,
    page: 1,
    search: false,
    remote: false,
    selectedPlace: null as Row | null,
    directoryRows: [] as Row[],
    mapResults: false,
    mapSubtitle: '',
    mapRows: [] as Row[],
    mapHits: [] as ReturnType<typeof mapSearch>,
    wideMap: false,
    mapTop: 0,
    mapLeft: 16,
    scene: mapScene(0, 320, 240, overview, [], '', false),
    categories: [] as string[],
    categoryIcons: [] as number[],
    category: '全部',
    place: '',
    details: null as Row | null,

    showPassword: false,
    submittingLogin: false,
    loginIds: [] as string[],
    loginTargets: ['全部登录', '仅教务系统', '仅第二课堂'],
    loginTarget: 1,
    retryActivity: false,
    showActivityPassword: false,
    saveId: false,
    passwordVersion: 0,
  },
  gesture: null as null | {
    x: number
    y: number
    distance: number
    centerX: number
    centerY: number
    zoom: number
    w: number
    h: number
  },
  fields: {} as Fields,
  portal: null as PortalLogin | null,
  otpChoices: [] as OtpAccount[],
  roomOptions: [] as Choice[][],
  roomIds: [] as string[],
  dormRequest: 0,
  connectionRevision: 0,
  submittedWord: '',
  items: [] as Row[],
  timer: 0,
  siteTimers: {} as Record<string, number>,
  noticeTimer: 0,
  noticePage: [] as Row[],
  noticeLoadedPage: 1,
  version: 0,
  cancelLogin: null as null | (() => void),
  mapOriginal: '',
  mapBoth: false,
  mapReady: false,
  onLoad(options) {
    const title = decodeURIComponent(options.title || '')
    this.connectionRevision = networkRevision()
    const word = decodeURIComponent(options.word || '')
    const destination =
      title === '校园地图'
        ? { ...mapDestination(places, prefs().campus, word), word }
        : title === '紧急电话'
          ? { campus: 0, contacts: contactList(0), word: '' }
          : { word: title === '教师信息' ? word : '' }
    if (title === '校园地图') {
      this.mapOriginal = word
      this.mapBoth = !!word.trim() && mapCampus(word) < 0
    }
    const remote = ['宣讲会', '图书馆', '教师信息'].includes(title)
    this.expandedApplications = new Set<string>()
    this.applicationTimers = new Map<string, number>()
    this.applicationHeights = new Map<string, number>()
    const loginIds = title === '登录' ? savedIds() : []
    const user = options.user && loginIds.includes(options.user) ? options.user : account()
    this.fields = { user }
    this.setData({
      title,
      ...(title === '名称替换' ? ruleView(0) : {}),
      ...(title === '四六级' ? { cetGrid: contactLayout(this.data.barSpace + this.data.capWidth, 300) } : {}),
      paged:
        ['紧急电话', '名称替换', '宣讲会', '毕业审核', '学业进度', '执行计划', '四六级'].includes(
          title,
        ) ||
        title === '宿舍水电',
      recordMode: title === '执行计划',
      bar: title === '四六级' ? cetBar('') : barForFeature(title),
      pullReady: ['教学通知', '宣讲会', '毕业审核'].includes(title) || title === '宿舍水电',
      contacts: contactList(prefs().campus),
      ...settings(),
      placeholder:
        (
          {
            执行计划: '搜索课程、编号或开课单位',
            免听申请: '搜索免听申请',
            教学通知: '搜索通知',
            教师信息: '搜索教师姓名',
            图书馆: '搜索馆藏',
            宣讲会: '搜索宣讲会或单位',
            校园地图: '搜索楼栋、教室或快递点',
          } as Record<string, string>
        )[title] || '搜索' + title,
      term: options.term || semester(),
      ...prefs(),
      ...destination,
      user, loginIds, saveId: loginIds.includes(user),
      demo: demo(),
      remote,
      search: ![
        '毕业审核',
        '学业预警',
        '学业进度',
        '设置', 'WebVPN', '一卡通登录',
        '名称替换',
        '常用网站',
        '四六级',
        '登录',
        '自定义课程',
        '紧急电话',
        'OTP',
        '宿舍水电',
      ].includes(title),
    })
    if (title === '图书馆') {
      this.setData({ hasMore: false })
      return
    }
    if (title === 'WebVPN' || title === '一卡通登录') return
    if (title === '宿舍水电') {
      if (!demo()) return
      this.setData({ dorm: dormFor(prefs().campus, wx.getStorageSync('demo-dorm')) })
      return
    }
    if (title === '登录') {
      this.cancelLogin = startLogin()
      this.captcha()
    } else if (!['设置', '名称替换', '紧急电话', '常用网站', 'OTP'].includes(title)) this.reload()
  },
  onResize() {
    this.applicationHeights.clear()
    if (this.data.progress) {
      this.setData({ courseHeights: {} }, () => {
        this.measureSummary()
        this.measureCourse(this.data.expandedId)
      })
    }
    this.dismissLanguage()
    const bounds = insets()
    if (this.data.title === '四六级') this.setData({ cetGrid: contactLayout(bounds.barSpace + bounds.capWidth, 300) })
    if (this.data.title === '紧急电话')
      this.setData({ contactGrid: contactLayout(bounds.barSpace + bounds.capWidth) })
    this.setData({
      ...bounds,
      bar: this.data.title === '四六级' ? cetBar(this.data.cetNote) : barForFeature(this.data.title),
      recordStrip: tabStrip(
        this.data.recordLabels,
        bounds,
        this.data.title === '执行计划' ? 'scroll' : 'auto',
      ),
    })
    if (this.data.title === '常用网站') this.siteLayout(bounds.barSpace + bounds.capWidth)
    if (this.data.title === '校园地图') this.mapRender()
    if (['学业预警', '教师信息', '免听申请', '毕业审核'].includes(this.data.title)) this.apply()
  },
  visible: true,
  onShow() {
    this.visible = true
    if (this.data.title === '常用网站') this.siteLayout(this.data.barSpace + this.data.capWidth)
    if (this.data.noticePending) this.apply()
    updateNavigationTheme()
    if (this.data.title === '紧急电话' || this.data.title === '校园地图') {
      this.setData({
        ...prefs(),
        campus: this.data.campus,
        contactGrid: contactLayout(this.data.barSpace + this.data.capWidth),
      })
    } else this.setData(prefs())
    if (this.data.title === '毕业审核' && this.auditOwner && this.auditOwner !== owner()) {
      clearReport()
      this.setData({ user: account(), demo: demo() })
      this.reload()
    } else if (this.data.needsLogin && account()) {
      this.setData({
        user: account(),
        demo: demo(),
        remote: this.data.title === '教师信息' || this.data.remote,
        bar: barForFeature(this.data.title),
      })
      this.reload()
    }
    const changed = this.connectionRevision !== networkRevision()
    this.connectionRevision = networkRevision()
    if (changed) this.setData({ vpnAccount:vpnUser() })
    if (!demo() && ['登录','设置','一卡通登录'].includes(this.data.title)) {
      const pending = restoreGateway()
      if (pending) pending.then(() => {
        if (this.visible) this.setData({vpnAccount:vpnUser()})
      })
    }
    if (this.data.title === '登录' && changed && this.data.loginTarget !== 2) {
      if (vpnUser() && !this.fields.user) {
        this.fields.user = vpnUser()
        this.setData({user:vpnUser()})
      }
      this.cancelLogin = startLogin()
      this.setData({loading:false, vpnAccount:vpnUser(), captcha:''})
      this.captcha()
    }
    if (this.data.title === '宿舍水电' && !demo()) {
      const card = currentCard(account())
      if (changed || this.data.cardUser !== (card ? card.user : '')) this.loadDorm()
    }
    if (this.data.title === '一卡通登录' && changed) this.resetPortal()
    if (this.data.title === 'OTP') {
      this.loadOtp()
      clearInterval(this.timer)
      this.timer = setInterval(() => this.tick(), 1000)
    }
    if (this.data.title === '设置')
      this.setData({
        ...settings(),
        ...prefs(),
        demo: demo(),
        user: account(),
        bar: barForFeature('设置'),
      })
  },
  onHide() {
    this.sheetCancel()
    this.pagerSettled()
    this.pullCancel()
    this.dismissLanguage()
    this.stopWave()
    this.resetBadge()
    this.visible = false
    this.pullSequence++
    if (this.data.pulling) this.setData({ pulling: false })
    clearTimeout(this.noticeTimer)
    clearInterval(this.timer)
    this.setData({ codes: [] })
  },
  onUnload() {
    this.visible = false
    if (this.portal) this.portal.cancel()
    this.portal = null
    this.otpChoices = []
    this.dormRequest++
    Object.keys(this.siteTimers).forEach(key => clearTimeout(this.siteTimers[key]))
    this.sheetCancel()
    this.resetApplicationMotion()
    hideSync(this)
    disposeRefresh(this)
    disposePager(this)
    clearTimeout(this.teacherDebounce)
    this.teacherVersion++
    this.stopWave()
    this.resetBadge()
    this.pullSequence++
    clearTimeout(this.noticeTimer)
    if (this.data.title === '毕业审核') clearReport()
    clearInterval(this.timer)
    this.version++
    this.bookVersion++
    const cancelLogin = this.cancelLogin
    this.cancelLogin = null
    if (cancelLogin) cancelLogin()
    this.fields = {}
  },
  back(origin?: unknown) {
    this.sheetCancel()
    if (this.data.prompt) return this.cancelPrompt()
    if (this.data.languageMenu) return this.dismissLanguage()
    if (this.data.teacher) return this.close()
    if (this.data.alertExpanded) return this.alertClose()
    if (this.data.ruleSelecting && !this.data.sheet) {
      this.setData(ruleView(this.data.ruleTarget))
      return
    }
    if (this.data.otpSelection.length && !this.data.otpForm && !this.data.sheet) {
      this.setData({ otpSelection: [] })
      this.tick()
      return
    }
    if (this.data.otpForm) {
      this.cancelOtp()
      return
    }
    if (this.data.sheet || this.data.details) {
      this.close()
      return
    }
    if (this.data.book) {
      this.bookVersion++
      this.setData({ book: null, meta: null, groups: null, bookLoading: false, teacherListY: this.teacherListOffset })
      return
    }
    if (this.data.progress) {
      this.stopWave()
      this.setData({ progress: null, courses: [], courseHeights: {}, focusedInput: '' })
      return
    }
    if (this.data.notice) {
      this.version++
      this.setData({
        notice: null, teacherTop: false, teacherDetailY: 0, teacherListY: this.teacherListOffset,
        careerError: '', careerDate: '',
        body: '',
        attachments: [],
        pictures: [],
        blocks: [],
        employer: '',
        loading: false,
        error: '',
      })
      return
    }
    if (this.data.mapResults && !this.data.wideMap) {
      this.setData({ mapResults: false })
      return
    }
    if (origin !== 'native') wx.navigateBack()
  },
  noop() {},
  go(e: Tap) {
    open(e.currentTarget.dataset.name, this.data.term)
  },
  field(e: Input) {
    if (e.currentTarget.dataset.k === 'portalUser' && e.detail.value !== this.fields.portalUser) {
      this.fields.portalPassword = ''
      this.setData({passwordVersion:this.data.passwordVersion + 1,showPassword:false})
    }
    this.fields[e.currentTarget.dataset.k] = e.detail.value
    if (e.currentTarget.dataset.k === 'verify') this.setData({ verify: e.detail.value })
  },
  pickLoginId(e: { detail: { value: string } }) {
    const user = this.data.loginIds[+e.detail.value]
    if (!user || this.data.submittingLogin || this.data.retryActivity) return
    this.fields.user = user
    this.fields.password = ''
    this.fields.activityPassword = ''
    this.fields.verify = ''
    this.setData({ user, verify:'', saveId: true, showPassword: false, showActivityPassword: false, passwordVersion: this.data.passwordVersion + 1 })
  },
  toggleSaveId() {
    if (!this.data.submittingLogin) this.setData({ saveId: !this.data.saveId })
  },
  loginUserInput(e: Input) {
    const user = e.detail.value.replace(/\D/g, '').slice(0, 11)
    const saved = this.data.loginIds.includes(this.fields.user)
    const changed = user !== this.fields.user
    this.fields.user = user
    if (changed) {
      this.fields.password = ''
      this.fields.activityPassword = ''
      this.fields.verify = ''
      this.setData({verify:'', showPassword:false,showActivityPassword:false})
    }
    this.setData({ user, saveId: this.data.loginIds.includes(user) || (!saved && this.data.saveId),
      passwordVersion: this.data.passwordVersion + Number(changed) })
    return user
  },
  laneOffset: [] as number[],
  laneScroll(e: { currentTarget: { dataset: { lane: number } }; detail: { scrollTop: number } }) {
    const lane = +e.currentTarget.dataset.lane
    const y = e.detail.scrollTop
    const previous = !!this.data.laneTop[lane]
    const visible = towardTop(y, this.laneOffset[lane] || 0, previous)
    this.laneOffset[lane] = y
    if (previous !== visible) this.setData({ ['laneTop[' + lane + ']']: visible })
  },
  laneToTop(e: Tap) {
    const lane = +e.currentTarget.dataset.lane
    const key = 'laneY[' + lane + ']'
    this.setData({ [key]: this.laneOffset[lane] || 0 }, () => {
      this.setData({ [key]: 0, ['laneTop[' + lane + ']']: false })
    })
  },
  progressOffset: 0,
  summaryHeight: 0,
  progressScroll(e: { detail: { scrollTop: number } }) {
    const progressTop = towardTop(e.detail.scrollTop, this.progressOffset, this.data.progressTop)
    this.progressOffset = e.detail.scrollTop
    if (this.data.progressTop !== progressTop) this.setData({ progressTop })
  },
  jumpProgress(y: number) {
    if (!this.data.progress) return
    this.setData({ progressY: this.progressOffset }, () => {
      if (this.data.progress) this.setData({ progressY: y })
    })
  },
  progressToTop() {
    this.jumpProgress(0)
  },
  measureSummary() {
    this.createSelectorQuery().select('#progressSummary').boundingClientRect(rect => {
      if (rect && this.data.progress) this.summaryHeight = rect.height
    }).exec()
  },
  showCourses(pin = true) {
    const { progress, status, courseWord, compact } = this.data
    const raw = progress && progress.progress ? progress.progress.courses : []
    const courses = filterCourses(raw, status, courseWord)
    const rules = compact && activeRules(owner())
    this.setData({
      courses: rules ? courses.map(c => ({ ...c, name: shorten(c.name, rules, 1) })) : courses,
    }, () => {
      if (pin) this.jumpProgress(this.summaryHeight)
      // A resize can invalidate the height while the expanded row is filtered out.
      const expanded = this.data.expandedId
      if (expanded >= 0 && courses.some(c => c.index === expanded)) this.measureCourse(expanded)
    })
  },
  courseSearch(e: Input) {
    this.setData({ courseWord: e.detail.value })
    this.showCourses()
  },
  clearCourseSearch() {
    this.setData({ courseWord: '' })
    this.showCourses()
  },
  measureCourse(i: number) {
    if (i < 0 || this.data.courseHeights[i]) return
    const detail = this.data.progress
    this.createSelectorQuery().select('#fields' + i).boundingClientRect(rect => {
      if (!rect || !rect.height || this.data.progress !== detail || this.data.expandedId !== i) return
      this.setData({ ['courseHeights.' + i]: Math.ceil(rect.height) })
    }).exec()
  },
  expandCourse(e: Tap) {
    const i = Number(e.currentTarget.dataset.i)
    const expandedId = i === this.data.expandedId ? -1 : i
    this.setData({ expandedId }, () => this.measureCourse(expandedId))
  },
  alertOpen() {
    this.setData({ alertExpanded: true })
    this.more()
  },
  alertClose() {
    this.setData({ alertExpanded: false })
  },
  alertPick(e: Tap) {
    const alertTerm = Number(e.currentTarget.dataset.i)
    if (alertTerm === this.data.alertTerm) return this.alertClose()
    this.setData({ alertTerm, alertExpanded: false })
    this.alertToTop()
    this.apply()
  },
  alertPosition: 0,
  onAlertScroll(e: { detail: { scrollTop: number } }) {
    const alertTop = towardTop(e.detail.scrollTop, this.alertPosition, this.data.alertTop)
    this.alertPosition = e.detail.scrollTop
    if (alertTop !== this.data.alertTop) this.setData({ alertTop })
  },
  alertToTop() {
    if (!this.alertPosition) return
    this.setData({ alertScroll: this.alertPosition }, () =>
      this.setData({ alertScroll: 0, alertTop: false }),
    )
  },
  pullSequence: 0,
  async pull() {
    const {
      title,
      pulling,
      loading,
      needsLogin,
      pullReady,
      alertExpanded,
      notice,
      book,
      details,
      progress,
      sheet,
      prompt,
    } = this.data
    if (pulling || this.data.alertRefresh || this.data.teacher) return
    if (
      !pullReady ||
      loading ||
      needsLogin ||
      alertExpanded ||
      notice ||
      book ||
      details ||
      progress ||
      sheet ||
      prompt
    ) {
      this.setData({ pulling: false })
      return
    }
    const token = ++this.pullSequence
    this.setData({ pulling: true })
    // Keep separate render frames even for synchronous demo and cached results.
    const settled = new Promise<void>((resolve) => setTimeout(resolve, 220))
    try {
      if (title === '宿舍水电') {
        if (demo()) {
          this.refreshDorm()
          await new Promise<void>((resolve) => setTimeout(resolve, 500))
        } else await this.loadDorm()
      } else {
        if (title === '教学通知') {
          clearTimeout(this.noticeTimer)
        }
        await this.reload(false, true)
      }
    } finally {
      await settled
      if (token === this.pullSequence) this.setData({ pulling: false })
    }
  },
  alertReload() {
    if (this.data.alertRefresh || this.data.pulling || this.data.loading) return
    this.setData({ alertRefresh: true })
    this.reload(false, true)
  },
  editLibrary(word: string) {
    if (word.trim()) {
      this.setData({ word, libraryReady: true })
      return
    }
    // Invalidate pending pages so clearing never resurrects the old results.
    this.version++
    this.items = []
    this.submittedWord = ''
    this.teacherListOffset = 0
    this.setData({
      teacherListY: 0, word, libraryReady: false, librarySubmitted: false, list: [], page: 1,
      loading: false, hasMore: false, error: '', appendFailed: false, teacherTop: false,
    })
  },
  scheduleTeacherSearch() {
    clearTimeout(this.teacherDebounce)
    this.teacherDebounce = setTimeout(() => {
      if (this.data.word.trim() !== this.submittedWord) this.search()
    }, 400)
  },
  filter(e: Input) {
    if (this.data.title === '图书馆') return this.editLibrary(e.detail.value)
    if (this.data.title === '宣讲会') {
      if (this.data.word === e.detail.value) return
      this.setData({ word: e.detail.value, page: 1 })
      this.reload(false, false, !!e.detail.value.trim())
      return
    }
    this.setData({ word: e.detail.value })
    if (this.data.title === '教师信息') return this.scheduleTeacherSearch()
    if (this.data.title === '免听申请') this.teacherToTop()
    if (!this.data.remote) this.apply()
  },
  selectRecord(e: Tap) {
    this.setData({ recordIndex: +e.currentTarget.dataset.i })
    this.apply()
  },
  expandedApplications: new Set<string>(),
  showExemptionTerms() {
    const current = semester()
    const prefix = 'rows:' + key('')
    const suffix = ':免听申请'
    const savedTerms = new Set<string>()
    if (!demo() && account()) {
      for (const name of wx.getStorageInfoSync().keys) {
        if (!name.startsWith(prefix) || !name.endsWith(suffix)) continue
        const term = name.slice(prefix.length, -suffix.length)
        if (/^\d{4}-\d{4}-[12]$/.test(term)) savedTerms.add(term)
      }
    }
    const exemptionTerms = Array.from(new Set([...terms(), this.data.term, ...savedTerms]))
      .sort().reverse()
      .map(term => ({ term, current: term === current, cached: savedTerms.has(term) }))
    this.setData({ sheet: '切换学期', exemptionTerms })
    enterLayer(this, '.panel')
  },
  deleteExemptionCache(e: Tap) {
    const entry = this.data.exemptionTerms[+e.currentTarget.dataset.i]
    if (!entry || !entry.cached) return
    const term = entry.term
    const cache = 'rows:' + key(term) + ':免听申请'
    this.ask({
      title: '删除免听申请缓存？',
      content: '仅删除本机上 ' + term + ' 的免听申请缓存，不会撤回教务系统中的申请。',
      success: ({ confirm }) => {
        if (!confirm || cache !== 'rows:' + key(term) + ':免听申请') return
        wx.removeStorageSync(cache)
        wx.removeStorageSync(cache + ':time')
        this.setData({ exemptionTerms: this.data.exemptionTerms.map(t =>
          t.term === term ? { ...t, cached: false } : t) })
        if (term !== this.data.term) return
        this.version++
        this.items = []
        this.expandedApplications.clear()
        this.applicationHeights.clear()
        hideSync(this)
        this.setData({ exemptionDeleted: true, error: '', loading: false })
        this.apply()
      },
    })
  },
  exemptionTerm(e: Tap) {
    const entry = this.data.exemptionTerms[+e.currentTarget.dataset.i]
    if (!entry) return
    this.setData({ sheet: '' })
    if (entry.term === this.data.term) {
      if (this.data.exemptionDeleted) this.reload()
      return
    }
    this.expandedApplications.clear()
    this.applicationHeights.clear()
    this.items = []
    this.setData({ term: entry.term, word: '', exemptionStatus: null, pullReady: false })
    this.teacherToTop()
    this.apply()
    this.reload()
  },
  filterExemptions(e: Tap) {
    const option = this.data.exemptionOptions[+e.currentTarget.dataset.i]
    if (!option) return
    this.setData({ exemptionStatus: option.value })
    this.apply()
    this.teacherToTop()
  },
  applicationTimers: new Map<string, number>(),
  applicationHeights: new Map<string, number>(),
  applicationKey(row: ReturnType<typeof exemptionView>['list'][number]) {
    return JSON.stringify([row.identity, row.application!.reason, row.department, row.more])
  },
  applicationLayout: 0,
  resetApplicationMotion() {
    this.applicationLayout++
    this.applicationTimers.forEach(timer => clearTimeout(timer))
    this.applicationTimers.clear()
  },
  measureApplication(index: number) {
    const layout = this.applicationLayout
    const query = this.createSelectorQuery()
    query.select('#summary' + index).boundingClientRect()
    query.select('#full' + index).boundingClientRect()
    query.exec(([summary, full]) => {
      if (layout !== this.applicationLayout || !summary || !full) return
      const row = this.data.list[index] as ReturnType<typeof exemptionView>['list'][number]
      if (!row || !row.expanded) return
      const height = Math.ceil(full.height - summary.height)
      this.applicationHeights.set(this.applicationKey(row), height)
      this.setData({ ['list[' + index + '].extraHeight']: height })
    })
  },
  expandExemption(e: Tap) {
    const index = Number(e.currentTarget.dataset.i)
    const row = this.data.list[index] as ReturnType<typeof exemptionView>['list'][number] & { extraHeight?: number }
    if (!row || !row.identity) return
    const { identity } = row
    const path = 'list[' + index + '].'
    clearTimeout(this.applicationTimers.get(identity) || 0)
    this.applicationTimers.delete(identity)
    if (!row.expanded) {
      this.expandedApplications.add(identity)
      this.setData({ [path + 'expanded']: true, [path + 'closing']: false }, () => {
        if (!row.extraHeight) this.measureApplication(index)
      })
      return
    }
    this.expandedApplications.delete(identity)
    this.setData({ [path + 'expanded']: false, [path + 'closing']: true })
    // Keep the full text mounted until the clip has reached the two-line summary.
    this.applicationTimers.set(identity, setTimeout(() => {
      this.applicationTimers.delete(identity)
      this.setData({ [path + 'closing']: false })
    }, 225))
  },
  auditOwner: '',
  auditVisits: [] as number[],
  async report(e: Tap) {
    if (Number(e.currentTarget.dataset.lane) !== this.data.fieldIndex) return
    const source = this.auditOwner
    if (source !== owner() || (!demo() && !account())) return toast('请从当前账号的毕业审核记录打开报告')
    const row = this.data.list[+e.currentTarget.dataset.i]
    if (!row || !row.report || this.data.loading) return
    this.setData({ loading: true })
    const version = this.version
    try {
      await openReport(row.report, !!this.data.fieldIndex, () =>
        this.version === version && this.visible && owner() === source)
    } catch (e) {
      if (this.version === version) toast((e as Error).message)
    } finally {
      if (this.version === version) this.setData({ loading: false })
    }
  },
  apply() {
    const w = this.data.word.trim().toLowerCase()
    if (this.data.title === '毕业审核') {
      const width = this.data.barSpace + this.data.capWidth
      const list = auditCards(this.items, width)
      const lanes = this.data.laneLists.slice()
      lanes[this.data.fieldIndex] = list
      const next = 1 - this.data.fieldIndex
      if (lanes[next]) lanes[next] = auditCards(lanes[next], width)
      this.setData({ list, laneLists: lanes })
      return
    }
    if (this.data.title === '校园地图') {
      const { campus, word, category } = this.data
      const mapHits = mapSearch(places, campus, word, this.mapOriginal, this.mapBoth)
      this.setData({ mapHits, mapResults: !!w })
      if (!this.mapReady) {
        this.mapReady = true
        const match = uniqueLocation(mapHits)
        if (match) this.mapBoth = false
        this.updateMapRows(campus, category, match || (!w ? places[campus][0] : null))
        this.mapRender(overview)
        if (match) this.focusPlace(match)
      }
      return
    }
    if (this.data.title === '免听申请') {
      this.resetApplicationMotion()
      const view = exemptionView(this.items, w, this.data.exemptionStatus, this.expandedApplications)
      // A background response or filter change must not collapse and reopen unchanged cards.
      const list = view.list.map(row => ({
        ...row, extraHeight: this.applicationHeights.get(this.applicationKey(row)) || 0,
      }))
      const layout = this.applicationLayout
      const exemptionOptions = view.exemptionOptions.map(option => ({
        ...option, key: option.value === null ? 'all' : 'status:' + option.value,
      }))
      this.setData({ ...view, exemptionOptions, list }, () => {
        if (layout !== this.applicationLayout) return
        list.forEach((row, i) => {
          if (row.expanded && !row.extraHeight) this.measureApplication(i)
        })
      })
      return
    }
    if (this.data.title === '执行计划') {
      const label = (r: Row) => r.term || ''
      const recordLabels = [
        '全部学期',
        ...new Set(this.items.map(label).filter(Boolean)),
      ]
      const recordIndex =
        this.data.recordIndex < 0
          ? Math.max(0, recordLabels.indexOf(this.data.term))
          : Math.min(this.data.recordIndex, recordLabels.length - 1)
      const matches = this.items.filter((r) =>
        [r.title, r.detail, r.value, r.more].join(' ').toLowerCase().includes(w),
      )
      const laneLists = recordLabels.map((name, i) =>
        !i ? matches : matches.filter((r) => label(r) === name),
      )
      const list = laneLists[recordIndex]
      this.setData({
        laneLists,
        recordLabels,
        recordIndex,
        recordStrip: tabStrip(recordLabels, this.data, 'scroll'),
        list,
      })
      return
    }
    if (this.data.title === '教师信息') {
      const available = Math.min(1100, this.data.barSpace + this.data.capWidth) - 32
      const api = wx as typeof wx & { getAppBaseInfo?(): { fontSizeSetting?: number } }
      const scale = Math.max(1, ((api.getAppBaseInfo && api.getAppBaseInfo().fontSizeSetting) || 16) / 16)
      const columns = Math.max(1, Math.floor((available + 10) / (300 * scale + 10)))
      const version = this.version
      this.setData({
        list: this.items,
        teacherColumns: columns,
        teacherWidth: Math.floor((available + 10) / columns) - 10,
        teacherStackLabels: available - 32 < 260 || scale > 1.3,
      }, () => {
        // A wide grid can fit a whole page without ever firing scrolltolower.
        if (!this.data.hasMore || !this.items.length || this.data.error || this.data.loading) return
        const query = this.createSelectorQuery()
        query.select('#refreshList').boundingClientRect()
        query.select('#teacherNearEnd').boundingClientRect()
        query.exec(([viewport, card]) => {
          if (this.visible && version === this.version && viewport && card && card.top < viewport.bottom) this.more()
        })
      })
      return
    }
    if (this.data.title === '学业预警') {
      // A refresh starts at page one. Keep the selected semester while later pages load.
      const selected = this.data.alertTerms[this.data.alertTerm]
      const terms = new Set(this.items.map((r) => r.term || '').filter(Boolean))
      if (this.data.alertTerm && selected) terms.add(selected)
      const alertTerms = ['全部学期', ...Array.from(terms).sort().reverse()]
      const alertTerm = Math.max(0, alertTerms.indexOf(selected))
      const list = this.items.filter(
        (r) =>
          (!alertTerm || r.term === alertTerms[alertTerm]) &&
          (!this.data.level || r.value === levels[this.data.level]),
      )
      const available = Math.min(1100, this.data.barSpace + this.data.capWidth) - 32
      const api = wx as typeof wx & { getAppBaseInfo?(): { fontSizeSetting?: number } }
      const fontSize = (api.getAppBaseInfo && api.getAppBaseInfo().fontSizeSetting) || 16
      // Match AnimatedGrids.cardWidths as the next column becomes possible.
      const minimum = Math.round(300 * Math.max(1, fontSize / 16))
      const columns = Math.max(1, Math.floor((available + 12) / (minimum + 12)))
      const remaining = (columns + 1) * minimum + columns * 12 - available
      const alertWidth = Math.floor(Math.min(
        (available + 12) / columns - 12,
        minimum + remaining / (2 * columns),
      ))
      const alertRows: Row[][] = []
      for (let i = 0; i < list.length; i += columns) alertRows.push(list.slice(i, i + columns))
      this.setData({
        list,
        alertTerms,
        alertTerm,
        alertRows,
        alertWidth,
        alertGridWidth: columns * (alertWidth + 12) - 12 + 32,
      })
      if ((!list.length || this.data.alertExpanded) && !this.data.error) this.more()
      return
    }
    if (this.data.title === '教学通知') {
      clearTimeout(this.noticeTimer)
      const { noticeFilter, loading, error, notice, hasMore } = this.data
      const list = filterNotices(this.items, w, noticeFilter)
      const noticeEnd = pastNoticeRange(this.noticePage, noticeFilter)
      const noticePending = !!(
        hasMore &&
        !loading &&
        !error &&
        !notice &&
        !list.length &&
        !noticeEnd &&
        (w || noticeFilter)
      )
      this.setData({ list, noticeEnd, noticePending, noticeQuery: this.data.word.trim() })
      if (this.visible && noticePending) this.noticeTimer = setTimeout(() => this.more(), 350)
      return
    }
    this.setData({
      list: this.data.remote
        ? this.items
        : this.items.filter((r) => (r.title + r.detail + (r.more || '')).toLowerCase().includes(w)),
    })
  },
  continueNotices() {
    this.more()
  },
  search() {
    if (this.data.title === '校园地图') {
      const [first, second] = this.data.mapHits
      if (first && (!second || first.rank > second.rank)) this.focusPlace(first, first.campus)
      else wx.hideKeyboard()
      return
    }
    if (this.data.title === '图书馆') {
      if (!this.data.word.trim()) return
      if (wx.hideKeyboard) wx.hideKeyboard()
      this.items = []
      this.setData({ list: [], hasMore: false, librarySubmitted: true, focusedInput: '' })
      this.teacherToTop()
    }
    if (this.data.title === '教师信息') {
      clearTimeout(this.teacherDebounce)
      if (this.data.word.trim() === this.submittedWord && !this.data.error) return
      if (this.data.word.trim() !== this.submittedWord) {
        this.items = []
        this.setData({ list: [], hasMore: false, pullReady: false })
      }
      this.teacherToTop()
    }
    if (this.data.title === '教学通知' && this.data.word.trim() && !this.data.error) {
      this.apply()
      return
    }
    if (this.data.title === '学业预警') {
      this.reload()
      return
    }
    this.setData({ page: 1 })
    this.reload()
  },
  paginate(e: Tap) {
    if (this.data.word.trim() !== this.submittedWord) return this.search()
    this.setData({ page: Math.max(1, this.data.page + Number(e.currentTarget.dataset.n)) })
    this.reload()
  },
  laneMore(e: Tap) {
    const { lane, current } = e.currentTarget.dataset
    if (lane === current) this.more()
  },
  // Keep the neighbouring pane available while native swiper moves both lists.
  // Academic requests stay user-initiated; only read their existing per-account cache.
  async warmLane(id: number) {
    const { title, term, fieldIndex, offCampus, campus, demo: sample } = this.data
    const talks = title === '宣讲会'
    if (!talks && title !== '学业进度' && title !== '毕业审核') return
    const index = talks ? Number(offCampus) : fieldIndex
    const next = 1 - index
    const lanes = this.data.laneLists.slice()
    lanes[index] = title === '毕业审核'
      ? auditCards(this.items, this.data.barSpace + this.data.capWidth)
      : this.items
    this.setData({ laneLists: lanes })
    if (lanes[next]) return
    try {
      const rows =
        talks || sample
          ? await load(
              title,
              term,
              this.submittedWord,
              1,
              talks ? fieldIndex : next,
              talks && !offCampus,
              campus,
            )
          : wx.getStorageSync('rows:' + key(term) + ':' + title + ':' + next)
      if (id !== this.version || !Array.isArray(rows)) return
      if (title === '毕业审核') {
        lanes[next] = auditCards(rows, this.data.barSpace + this.data.capWidth)
      } else lanes[next] = talks ? careerRows(rows, [], this.data.compact, !offCampus) : rows
      this.setData({ laneLists: lanes })
    } catch {
      // The normal foreground request owns error reporting and retry controls.
    }
  },
  async reload(append = false, refresh = false, debounceCareer = false) {
    const { title, term, word } = this.data
    if (title === '免听申请') this.setData({ exemptionDeleted: false })
    const page = refresh || (title === '学业预警' && !append) ? 1 : this.data.page
    const id = ++this.version
    if (title === '宣讲会') {
      if (word.trim() !== this.submittedWord) {
        this.items = []
        this.setData({ list: [], laneLists: [], hasMore: false })
      } else if (refresh) this.setData({ laneLists: [] })
      if (debounceCareer) {
        this.setData({ loading: true, error: '', appendFailed: false })
        await new Promise<void>(resolve => setTimeout(() => resolve(), 350))
        if (id !== this.version) return
      }
    }
    if (!append && (!refresh || title === '宣讲会')) this.submittedWord = word.trim()
    this.setData({ loading: true, error: '', needsLogin: false, appendFailed: false })
    if (title === '毕业审核' && this.auditOwner !== owner()) {
      this.auditOwner = owner()
      this.auditVisits = []
      this.items = []
      this.setData({ laneLists: [], list: [] })
    }
    const cacheOwner = key(term)
    const cache =
      'rows:' +
      cacheOwner +
      ':' +
      title +
      (['学业进度', '毕业审核'].includes(title) ? ':' + this.data.fieldIndex : '')
    const academic = [
      '成绩',
      '等级成绩',
      '考试安排',
      '免听申请',
      '执行计划',
      '学业进度',
      '学业预警',
      '毕业审核',
    ].includes(title)
    const store = academic && !demo() && account() && !this.data.remote
    const saved = store && !append ? wx.getStorageSync(cache) : null
    const cetKey = 'cet:dates'
    const cet = title === '四六级' && !demo() && wx.getStorageSync(cetKey)
    const previous = cet ? cet.time : Array.isArray(saved) ? Number(wx.getStorageSync(cache + ':time')) : 0
    let synced = 0
    if (!append) {
      if (previous && !refresh) showSync(this, previous, true)
      else hideSync(this)
      if (cet && !this.data.cetExam.length) this.setData(cetSchedule(cet))
      if (!refresh && Array.isArray(saved)) {
        this.items = saved
        this.setData({ pullReady: true, alertReady: title === '学业预警', hasMore: false })
        this.apply()
      }
    }
    try {
      let rows = await load(
        title,
        term,
        this.submittedWord,
        page,
        this.data.fieldIndex,
        this.data.offCampus,
        this.data.campus,
      )
      if (title === '四六级') {
        try {
          const cet = cetContent(
            await publicRequest<string>('https://resource.neea.edu.cn/project/CET/IndexEdu.css'),
          )
          if (id === this.version) {
            this.setData(cetSchedule(cet))
            if (!demo() && cet.rows.length) {
              const now = Date.now()
              wx.setStorageSync(cetKey, { ...cet, time: now })
              synced = now
            }
          }
        } catch {
          if (id !== this.version) return
          if (!this.data.cetExam.length)
            this.setData({ error: '暂时无法获取考试日期，可查看原始通知。' })
          else if (refresh || this.items.length) toast('刷新失败，已保留当前考试安排')
        }
      }
      if (id !== this.version) return
      if (title === '毕业审核') {
        if (cacheOwner !== key(term)) return
        this.auditVisits[this.data.fieldIndex] = Date.now()
      }
      if (refresh) this.setData({ page: 1 })
      if (
        ['学业预警', '教师信息', '学业进度', '执行计划', '免听申请', '毕业审核'].includes(
          title,
        )
      )
        this.setData({ pullReady: true })
      if (title === '教师信息') {
        const teacherKey = (row: Row) => row.resourceId || row.detail
        const seen = new Set(append ? this.items.map(teacherKey) : [])
        const fresh = rows.filter((row) => {
          const key = teacherKey(row)
          if (seen.has(key)) return false
          seen.add(key)
          return true
        })
        this.items = append ? this.items.concat(fresh) : fresh
        this.setData({ hasMore: !!fresh.length && page < (rows[0].pages || 1) })
      } else if (title === '宣讲会') {
        this.items = careerRows(rows, append ? this.items : [], this.data.compact, this.data.offCampus)
        this.setData({ hasMore: !!rows.length && page < (rows[0].pages || 1) })
      } else if (title === '图书馆') {
        const books = append ? this.items.slice() : []
        const seen = new Set(books.map((book) => book.resourceId))
        for (const row of rows) {
          const key = row.resourceId
          if (!key || seen.has(key)) continue
          seen.add(key)
          // Match Compose's book.id.hashCode().and(Int.MAX_VALUE).
          let hash = 0
          for (let i = 0; i < key.length; i++) hash = (31 * hash + key.charCodeAt(i)) | 0
          const book = { ...row, catalogBadge: hash & 0x7fffffff }
          books.push(book)
        }
        this.items = books
        this.setData({ hasMore: page < ((rows[0] && rows[0].pages) || 1) })
      } else if (title === '学业预警') {
        if (!append) this.alertToTop()
        this.setData({ alertReady: true, page })
        this.items = append ? this.items.concat(rows) : rows
        this.setData({ hasMore: page < ((rows[0] == null ? undefined : rows[0].pages) || 1) })
      } else if (title === '教学通知') {
        this.noticeLoadedPage = page
        this.noticePage = rows
        const seen = new Set(append ? this.items.map((r) => r.url) : [])
        const fresh = rows.filter((r) => {
          if (seen.has(r.url)) return false
          seen.add(r.url)
          return true
        }).map((r) => {
          // Match Kotlin String.hashCode so filtering preserves the badge shape and color.
          let hash = 0
          for (let i = 0; i < r.title.length; i++) hash = (hash * 31 + r.title.charCodeAt(i)) | 0
          return { ...r, noticeVariant: hash & 0x7fffffff }
        })
        this.items = append ? [...this.items, ...fresh] : fresh
        this.setData({ hasMore: fresh.length > 0 })
      } else this.items = rows
      this.warmLane(id)
      if (store && key(term) === cacheOwner && (rows.length || title === '免听申请' || title === '学业预警')) {
        wx.setStorageSync(cache, this.items)
        const now = Date.now()
        wx.setStorageSync(cache + ':time', now)
        synced = now
      }
    } catch (err) {
      if (id !== this.version) return
      if (title === '学业预警' && !append && this.data.alertReady) {
        this.setData({ error: '刷新失败，已保留当前预警' })
        return
      }
      if (refresh && this.items.length) {
        this.setData({
          error: '刷新失败，已保留当前列表',
          needsLogin: (err as Error).message.includes('登录'),
        })
        return
      }
      if (!append) {
        this.items = (store && wx.getStorageSync(cache)) || []
        if (this.items.length && store) this.setData({ pullReady: true })
        if (title === '学业预警' && this.items.length)
          this.setData({ alertReady: true, hasMore: false })
      } else this.setData({ appendFailed: true, page: Math.max(1, page - 1) })
      this.setData({
        needsLogin: (err as Error).message.includes('登录'),
        error:
          ((err as Error).message.includes('url not in domain list')
            ? '请求域名未获微信授权，请检查小程序服务器域名配置。'
            : (err as Error).message) + (store && this.items.length ? ' · 正在显示本地记录' : ''),
      })
    } finally {
      if (id === this.version) {
        if (!append && (title === '四六级' || key(term) === cacheOwner)) {
          if (synced || previous) showSync(this, synced || previous, false)
          else if (demo() && academic && !this.data.error) showSync(this, Date.now(), false)
        }
        this.setData({ loading: false, alertRefresh: false })
        this.apply()
      }
    }
  },
  captchaFailed(e: { currentTarget: { dataset: { src: string } } }) {
    if (!this.cancelLogin || this.data.loading || e.currentTarget.dataset.src !== this.data.captcha) return
    this.fields.verify = ''
    this.setData({ captcha: '', verify: '', error: '验证码无法显示，点击图片重试。' })
  },
  captcha() {
    return this.loadCaptcha('')
  },
  async loadCaptcha(error: string) {
    const session = this.cancelLogin
    if (!session || this.data.loading) return
    this.fields.verify = ''
    this.setData({
      loading: true,
      captcha: '',
      verify: '',
      error,
    })
    try {
      const captcha = await request('verifycode.servlet', undefined, true, vpnUser() || this.fields.user)
      if (this.cancelLogin === session) {
        this.fields.verify = ''
        this.setData({ captcha, verify: '' })
      }
    } catch (e) {
      if (this.cancelLogin === session)
        this.setData({
          error: (e as Error).message.includes('WebVPN') ? (e as Error).message : (e as Error).message.includes('url not in domain list')
            ? '教务系统域名未获微信授权。'
            : '暂时无法连接教务系统，请检查校园网连接后重试。',
        })
    } finally {
      if (this.cancelLogin === session) this.setData({ loading: false })
    }
  },
  reveal() {
    if (this.data.submittingLogin) return
    this.setData({ showPassword: !this.data.showPassword })
  },
  selectLoginTarget(e: Tap) {
    if (this.data.submittingLogin || this.data.retryActivity) return
    const loginTarget = +e.currentTarget.dataset.i
    if (loginTarget === this.data.loginTarget) return
    this.setData({ loginTarget, error: '', showPassword: false, showActivityPassword: false })
    if (loginTarget === 2) {
      // Restore the previous academic session when only Second Classroom was requested.
      if (this.cancelLogin) this.cancelLogin()
      this.cancelLogin = null
      this.fields.password = ''
      this.fields.verify = ''
      this.setData({ captcha: '', verify: '', loading: false })
    } else if (!this.cancelLogin) {
      this.cancelLogin = startLogin()
      this.captcha()
    }
    if (loginTarget === 1) this.fields.activityPassword = ''
  },
  revealActivity() {
    if (!this.data.submittingLogin) this.setData({ showActivityPassword: !this.data.showActivityPassword })
  },
  saveLoginId(user: string) {
    try { rememberId(user, this.data.saveId) } catch { toast('未能保存登录列表') }
  },
  async submit() {
    if (this.data.loading || this.data.submittingLogin) return
    const { loginTarget, retryActivity } = this.data
    const academic = loginTarget !== 2
    const { password, verify, activityPassword } = this.fields
    const user = (this.fields.user || '').trim()
    if (academic && !this.data.captcha) return this.captcha()
    if (!/^\d+$/.test(user)) return toast('请输入学号')
    if (academic && (!password || !verify || verify.length !== 4)) return toast('请填写密码和四位验证码')
    if (!academic && account() && account() !== user) return toast('请先切换至对应的教务账号')
    const requestId = ++this.version
    this.setData({ loading: true, submittingLogin: true, error: '' })
    if (academic) {
      try {
        await login(user, password, verify)
        if (requestId !== this.version || !this.cancelLogin) return
        await sync(this.data.term, user)
        if (requestId !== this.version || !this.cancelLogin) return
        if (user !== account()) { disconnect(); clearCard() }
        wx.setStorageSync('account', user)
        wx.setStorageSync('demo', false)
        this.cancelLogin = null
        this.fields.password = ''
        this.fields.verify = ''
        this.saveLoginId(user)
      } catch (e) {
        if (requestId !== this.version || !this.cancelLogin) return
        clearSession()
        this.setData({ loading: false, submittingLogin: false })
        return this.loadCaptcha((e as Error).message)
      }
    }
    if (loginTarget !== 1) {
      const previous = account()
      try {
        const session = await signIn(user, activityPassword || user)
        if (requestId !== this.version) return
        if (previous !== account()) throw Error('账号已切换，请重试。')
        wx.setStorageSync('demo', false)
        attach(owner(), session)
        if (!academic) this.saveLoginId(user)
      } catch (e) {
        if (requestId !== this.version) return
        const partial = academic || retryActivity
        this.setData({
          loading: false, submittingLogin: false, loginTarget: 2, retryActivity: partial,
          captcha: '', verify: '', showActivityPassword: false,
          error: (partial ? '教务已登录，第二课堂登录失败。' : '') + (e as Error).message,
        })
        return
      }
    }
    this.fields = {}
    wx.navigateBack()
  },
  openProject() {
    wx.navigateTo({
      url: '/pages/github/github',
      fail: () => wx.showModal({
        title: '无法打开 GitHub',
        content: projectUrl,
        confirmText: '复制链接',
        success: ({ confirm }) => {
          if (confirm) wx.setClipboardData({ data: projectUrl })
        },
      }),
    })
  },
  languageRequest: 0,
  dismissLanguage() {
    this.languageRequest++
    if (this.data.languageMenu) this.setData({ languageMenu: null })
  },
  openLanguage() {
    const request = ++this.languageRequest
    this.createSelectorQuery()
      .select('#languageAnchor')
      .boundingClientRect((rect) => {
        if (!rect || request !== this.languageRequest || this.data.sheet || !this.visible) return
        const windowInfo = (wx as typeof wx & {
          getWindowInfo(): ReturnType<typeof wx.getSystemInfoSync>
        }).getWindowInfo()
        const margin = 8
        const minTop = this.data.top + margin
        const maxBottom = windowInfo.windowHeight - this.data.bottom - margin
        const height = Math.min(16 + this.data.languages.length * 48, Math.max(48, maxBottom - minTop))
        const left = Math.max(margin, Math.min(rect.right - 136, windowInfo.windowWidth - 136 - margin))
        const preferred = rect.bottom + height <= maxBottom ? rect.bottom : rect.top - height
        const top = Math.max(minTop, Math.min(preferred, maxBottom - height))
        this.setData({ languageMenu: { left, top, height, above: top < rect.top } })
        enterLayer(this, '.anchoredMenu', 'dialog')
      })
      .exec()
  },
  settingsMenu(e: Tap) {
    const sheet = e.currentTarget.dataset.name
    if (sheet === '语言') return this.openLanguage()
    this.dismissLanguage()
    this.setData({ sheet })
    enterLayer(this, '.panel')
  },
  selectSetting(e: Tap) {
    const index = Number(e.currentTarget.dataset.i)
    const language = !!this.data.languageMenu
    if (!Number.isInteger(index) || index < 0 || index > 2) return
    if (language) {
      this.dismissLanguage()
      if (index === this.data.language) return
    } else {
      if (this.data.sheet !== '连接方式') return
    }
    try {
      if (language) wx.setStorageSync('language', index)
      else if (index !== policy()) {
        changePolicy(index)
        clearCard()
        clearSession()
        disconnect()
      }
      this.setData({ ...settings(), ...insets(), bar: barForFeature(this.data.title) })
    } catch {
      toast('保存失败，请重试')
    }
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
        this.setData({ user: '' })
      },
    })
  },
  toggle(e: Tap) {
    const name = e.currentTarget.dataset.k
    if (name === 'demo') {
      wx.setStorageSync('demo', !demo())
      this.setData({ demo: demo(), ...settings(), bar: barForFeature('设置') })
      return
    }
    const p = prefs()
    savePrefs({ [name]: !p[name as 'dark'] })
    this.setData(prefs())
  },
  disconnectNetwork() {
    disconnectVpn()
    clearCard()
    disconnect()
    clearSession()
    this.setData({ vpnAccount: '' })
  },
  toggleRememberVpn() {
    if (!this.data.loading) this.setData({ rememberVpn:!this.data.rememberVpn })
  },
  resetPortal() {
    if (this.data.loading) return
    if (this.portal) this.portal.cancel()
    this.portal = null
    this.fields = {}
    this.setData({ auth: initialAuth(), portalError: '', codeValue:'', showPassword:false,
      passwordVersion:this.data.passwordVersion + 1 })
  },
  async portalSubmit(e: Tap) {
    if (this.data.loading || !['WebVPN','一卡通登录'].includes(this.data.title)) return
    const operation = e.currentTarget.dataset.op
    const {stage} = this.data.auth
    const vpn = this.data.title === 'WebVPN'
    const user = (this.fields.portalUser == null ? this.data.user : this.fields.portalUser).trim()
    const password = this.fields.portalPassword || ''
    const code = this.fields.portalCode || ''
    const revision = this.version
    this.setData({loading:true, portalError:''})
    try {
      let auth
      if (stage === 'password') {
        if (!/^\d{1,11}$/.test(user) || !password) throw Error('请填写学号和统一认证密码')
        if (!vpn && account() && user !== account()) throw Error('请使用当前教务账号登录一卡通')
        if (this.portal) this.portal.cancel()
        this.portal = new PortalLogin(vpn,user)
        auth = await this.portal.start(password)
      } else {
        if (!this.portal) throw Error('请重新登录')
        if (operation === 'send') {
          await this.portal.send()
          if (revision === this.version) toast('验证码已发送')
          return
        }
        if (operation === 'refresh') auth = await this.portal.refresh()
        else {
          if (!code.trim()) throw Error('请输入验证码或密保答案')
          auth = stage === 'captcha' ? await this.portal.submitPassword(code) : await this.portal.verify(code)
        }
      }
      if (revision !== this.version) return
      this.fields = {portalUser:user}
      if (auth.stage === 'ready') {
        if (vpn) {
          if (this.data.rememberVpn) {
            try { await rememberGateway() } catch { toast('网关会话仅在本次运行有效') }
          }
          if (revision !== this.version) return
          clearCard()
          clearSession()
          disconnect()
        }
        this.portal = null
        wx.navigateBack()
        return
      }
      this.setData({auth, user, codeValue:'',showPassword:false})
    } catch (e) {
      if (revision !== this.version) return
      const message = (e as Error).message
      if ((stage === 'captcha' && operation !== 'refresh' && code.trim()) || /重新登录/.test(message)) {
        if (this.portal) this.portal.cancel()
        this.portal = null
        this.fields = {portalUser:user}
        this.setData({auth:initialAuth(), user, codeValue:'', showPassword:false})
      }
      this.setData({portalError:message})
    } finally {
      if (revision === this.version) this.setData({loading:false})
    }
  },
  portalMethod(e: { detail:{value:string} }) {
    if (!this.portal || this.data.loading) return
    this.fields.portalCode = ''
    this.setData({auth:this.portal.choose(+e.detail.value), codeValue:'', portalError:''})
  },
  async pickPortalCode() {
    const session = this.portal
    if (!session || this.data.auth.method !== 'OTP' || this.data.loading) return
    try {
      await loadCodes()
      if (session !== this.portal) return
      const list = personalCodes.filter(a => a.digits === 6)
      if (!list.length) return toast('暂无六位 OTP 账户')
      this.otpChoices = list
      this.setData({sheet:'选择 OTP 账户',otpNames:list.map(a => a.issuer + ' · ' + a.label)})
    } catch (e) { toast((e as Error).message) }
  },
  choosePortalCode(e: Tap) {
    const a = this.otpChoices[+e.currentTarget.dataset.i]
    if (!a || !personalCodes.includes(a) || this.data.auth.method !== 'OTP') return
    this.otpChoices = []
    this.fields.portalCode = totp(a.secret,a.digits,a.period)
    this.setData({codeValue:this.fields.portalCode, sheet:''})
  },
  async loadDorm(ids?: string[]) {
    const request = ++this.dormRequest
    const session = currentCard(account())
    const fee = this.data.fee
    if (!session) {
      this.roomOptions = []
      this.roomIds = []
      this.setData({cardUser:'', dorm:[], choices:[], roomItems:[], loading:false, sheet:'', error:''})
      return
    }
    this.setData({cardUser:session.user,loading:true,error:''})
    try {
      const result = await (ids ? session.select(fee,ids) : session.initial(fee))
      if (request !== this.dormRequest || currentCard(account()) !== session) return
      this.roomOptions = result.options
      this.roomIds = result.selected.map(c => c.id)
      const dorm = result.selected.map(c => c.name)
      if (result.amount) dorm.push(fee ? '' : result.amount, fee ? result.amount : '')
      this.setData({dorm})
      if (this.data.sheet === '选择宿舍') {
        if (result.amount) this.setData({sheet:''})
        else this.roomLevel(this.roomIds.length)
      }
    } catch (e) {
      if (request !== this.dormRequest) return
      const error = (e as Error).message
      if (!currentCard(account())) this.setData({cardUser:'',dorm:[],sheet:''})
      this.setData({error})
    } finally {
      if (request === this.dormRequest) this.setData({loading:false})
    }
  },
  roomLevel(level: number) {
    if (level < 0 || level > 2 || !this.roomOptions[level]) return
    this.setData({roomStep: level, roomItems: this.roomOptions[level], roomSelected: this.roomIds[level] || ''})
  },
  changeRoom(e: Tap) {
    if (this.data.loading || this.data.sheet !== '选择宿舍') return
    const { level, id } = e.currentTarget.dataset
    if (level != null) return this.roomLevel(+level)
    if (!this.data.roomItems.some(c => c.id === id)) return
    this.loadDorm([...this.roomIds.slice(0,this.data.roomStep), id])
  },
  cardLogout() {
    clearCard()
    this.loadDorm()
  },
  selectFee(e: Tap) {
    const fee = Number(e.currentTarget.dataset.i)
    if (fee === this.data.fee) return
    this.setData({ fee })
    if (!demo()) {
      this.setData({dorm:[]})
      this.roomOptions = []
      this.loadDorm()
    }
  },
  refreshDorm() {
    const dorm = this.data.dorm
    if (dorm.length && !dorm[2]) return
    this.setData({ dorm: dormFor(this.data.campus, wx.getStorageSync('demo-dorm')) })
  },
  pickDorm() {
    if (!this.data.demo) {
      if (!this.data.cardUser) return open('一卡通登录')
      if (this.data.loading) return
      if (!this.roomOptions.length) return this.loadDorm()
      this.roomLevel(Math.min(2,this.roomIds.length))
      this.setData({sheet:'选择宿舍'})
      return
    }
    const [campus, building] = this.data.dorm
    this.setData({ sheet: '选择宿舍', ...dormChoices(campus, building) })
  },
  dormTab(e: Tap) {
    const campus = e.currentTarget.dataset.name
    if (campus === this.data.dormCampus) return
    this.setData({ ...dormChoices(campus), dorm: [campus] })
  },
  dormBuilding() {
    this.setData(dormChoices(this.data.dormCampus))
  },
  dormChoice(e: Tap) {
    if (!demo() || this.data.sheet !== '选择宿舍') return
    const { building, dormCampus } = this.data
    const name = String(e.currentTarget.dataset.name)
    if (!building) {
      const dorm = this.data.dorm
      this.setData({
        ...dormChoices(dormCampus, name),
        dorm: dorm[1] === name ? dorm : [dormCampus, name],
      })
      return
    }
    const dorm = demoDorms.find((r) => r[0] === dormCampus && r[1] === building && r[2] === name)
    if (!dorm) return
    wx.setStorageSync('demo-dorm', dorm.slice(0, 3))
    this.setData({ dorm, sheet: '' })
  },
  editCourse(i = -1) {
    enterLayer(this, '.panel')
    const record = i < 0 ? undefined : saved(this.data.term)[i]
    this.setData({
      lesson: editLesson(record),
      sheet: record ? '编辑课程' : '添加课程',
      editIndex: record ? i : -1,
    })
  },
  editLessonField(e: Input) {
    const k = e.currentTarget.dataset.k
    const v = e.detail.value
    if (['day', 'from', 'to'].includes(k)) {
      const lesson = { ...this.data.lesson, [k]: Number(v) }
      if (lesson.from > lesson.to) {
        if (k === 'from') lesson.to = lesson.from
        else lesson.from = lesson.to
      }
      this.setData({ lesson })
    } else this.setData({ ['lesson.' + k]: v })
  },
  removeCourse() {
    const { term, editIndex } = this.data
    const id = key(term)
    const courses = saved(term)
    if (!courses[editIndex]) return
    this.ask({
      title: '删除课程',
      content: '确定从课表中删除「' + courses[editIndex].title + '」吗？',
      confirmText: '删除',
      success: (r) => {
        if (!r.confirm || key(term) !== id) return
        const rows = saved(term)
        if (JSON.stringify(rows[editIndex]) !== JSON.stringify(courses[editIndex])) return
        rows.splice(editIndex, 1)
        wx.setStorageSync('added:' + id, rows)
        this.close()
        this.reload()
      },
    })
  },
  save() {
    const { term, lesson, editIndex } = this.data
    try {
      const c = lessonFromDraft(lesson)
      const rows = saved(term)
      if (
        rows.some(
          (r, i) =>
            i !== editIndex &&
            r.title === c.title &&
            r.day === c.day &&
            r.weeks === c.weeks &&
            String(r.sections) === String(c.sections),
        )
      )
        return toast('课程已存在')
      if (editIndex >= 0) rows[editIndex] = c
      else rows.push(c)
      wx.setStorageSync('added:' + key(term), rows)
      this.close()
      this.reload()
      toast(editIndex >= 0 ? '已更新课程' : '已添加到课表')
    } catch (e) {
      toast((e as Error).message)
    }
  },
  choose(e: Tap) {
    const i = +e.currentTarget.dataset.i,
      item = this.data.list[i],
      type = this.data.title
    if (!item) return
    if (type === '教师信息') {
      this.openTeacher(item)
      return
    }
    if (item.progress) {
      const { earned, required, courses } = item.progress
      this.progressOffset = this.summaryHeight = 0
      enterLayer(this, '.progressPane', 'content')
      this.setData({
        progress: item, status: 0, courseWord: '', expandedId: -1, courseHeights: {},
        progressTop: false, progressY: 0, hasUnknown: courses.some(c => c.status === 3),
        remaining: required == null || earned == null ? 0 : Math.max(0, +(required - earned).toFixed(6)),
      }, () => this.measureSummary())
      this.showCourses(false)
      return
    }
    if (type === '教学通知' || type === '宣讲会') {
      // Opening a detail invalidates any in-flight list request. Resume from the last completed page.
      if (type === '教学通知') this.setData({ page: this.noticeLoadedPage, appendFailed: false })
      this.noticeDetail(item)
      return
    }
    if (type === '图书馆' && item.resourceId) {
      this.remoteDetail(item)
      return
    }
    if (type === '校园地图') {
      this.focusPlace(item)
      return
    }
    if (item.url) {
      wx.setClipboardData({ data: item.url })
      return
    }
    if (type === '紧急电话') {
      dialContact(item.detail)
      return
    }

    if (type === '自定义课程') {
      this.editCourse(i)
      return
    }
    this.setData({ details: item })
  },

  close() {
    if (this.data.sheet === '切换学期') return this.setData({ sheet: '' })
    if (this.data.languageMenu) return this.dismissLanguage()
    if (this.data.teacher) {
      this.teacherVersion++
      this.setData({
        teacher: null,
        teacherSections: [],
        teacherError: '',
        teacherLoading: false,
        teacherTop: false,
      })
      return
    }
    this.version++
    this.setData({ loading: false, details: null, sheet: '' })
  },
  action(e: Tap) {
    if (this.data.title === '学业预警') return this.alertReload()
    const label = e.currentTarget.dataset.label
    if (label === '选择账户') {
      if (this.data.otpSelection.length) this.setData({ otpSelection: [] })
      else if (this.data.codes.length) this.setData({ otpSelection: [0] })
      this.tick()
      return
    }
    if (label === '添加课程') {
      this.editCourse()
      return
    }
    if (this.data.title === '宿舍水电') {
      if (!demo()) return this.data.cardUser ? this.loadDorm() : open('一卡通登录')
      this.refreshDorm()
      toast('已刷新演示数据')
      return
    }
    if (label === '更多' && this.data.title === '四六级') {
      const itemList = ['考试提醒', '刷新']
      wx.showActionSheet({
        itemList,
        success: (r) => (r.tapIndex === 0 ? this.showCetNote() : this.search()),
      })
      return
    }
    if (label === '考试提醒') {
      this.showCetNote()
      return
    }
    if (label === '登录') return open('登录')
    if (label === '添加账户') {
      this.openOtp()
      return
    }
    if (label === '新增规则') {
      this.editRule()
      return
    }
    if (this.data.title === '教学通知' && !this.data.notice) {
      this.setData({ page: 1 })
      this.reload()
      return
    }
    if (this.data.progress) this.setData({ progress: null })
    if (this.data.notice) {
      this.noticeDetail(this.data.notice)
      return
    }
    this.search()
  },
  focusMapSearch() {
    this.setData({ focusedInput: 'more1feature', mapResults: !!this.data.word.trim() })
  },
  updateMapRows(campus: number, category: string, selectedPlace: Row | null) {
    this.items = places[campus]
    const mapRows = mapMatches(this.items, category, '')
    const categories = mapGroups.filter(
      (g) => g === '全部' || this.items.some((r) => (r.groups || []).includes(g)),
    )
    this.setData({ campus, category, categories, categoryIcons: categories.map(g => mapGroups.indexOf(g)), mapRows, selectedPlace,
      mapSubtitle: selectedPlace ? selectedPlace.detail.split(' · ')[0] : '',
      place: selectedPlace ? selectedPlace.title : '' })
  },
  mapRender(camera?: { x: number; y: number; zoom: number }) {
    const { campus, barSpace, capWidth, place, category, mapRows, top } = this.data
    const win = (
      wx as typeof wx & { getWindowInfo(): ReturnType<typeof wx.getSystemInfoSync> }
    ).getWindowInfo()
    const wideMap = barSpace + capWidth >= 600
    const width = barSpace + capWidth - 32 - (wideMap ? 258 : 0)
    const height = Math.max(110, win.windowHeight - top - (wideMap ? 148 : 248))
    this.setData({
      wideMap,
      mapLeft: wideMap ? 274 : 16,
      mapTop: top + (wideMap ? 132 : 176),
      scene: mapScene(
        campus,
        width,
        height,
        camera || this.data.scene,
        mapRows,
        place,
        category !== '全部',
        category,
        this.data.dark,
        this.data.accent,
      ),
    })
  },
  focusPlace(item: Row, requestedCampus?: number) {
    const campus = requestedCampus == null ? this.data.campus : requestedCampus
    if (!item || !item.more) return
    const [x, y] = item.more.split(',').map(Number)
    const { category } = this.data
    const switched = campus !== this.data.campus
    this.updateMapRows(campus, (item.groups || []).includes(category) ? category : '全部', item)
    this.setData({ sheet: '', mapResults: false })
    if (this.data.focusedInput) wx.hideKeyboard()
    if (switched) this.mapRender(overview)
    this.mapRender({ x, y, zoom: focusScale(campus, this.items, x, y) / this.data.scene.fit })
  },
  mapPick(e: Tap) {
    const i = Number(e.currentTarget.dataset.i)
    if (this.data.mapResults) {
      const match = this.data.mapHits[i]
      if (match) this.focusPlace(match, match.campus)
    } else this.focusPlace(this.data.mapRows[i])
  },
  pinTap(e: Tap) {
    const pin = this.data.scene.pins[+e.currentTarget.dataset.i]
    if (!pin) return
    if (pin.members.length === 1) {
      if (pin.active) return this.placeDetails()
      const selectedPlace = this.data.mapRows[pin.i]
      this.setData({ selectedPlace, place: selectedPlace.title, mapSubtitle: selectedPlace.detail.split(' · ')[0], mapResults: false })
      this.mapRender()
      return
    }
    this.setData({
      sheet: '附近地点（' + pin.members.length + '）',
      directoryRows: pin.members.map((i) => this.data.mapRows[i]),
    })
    enterLayer(this, '.panel')
  },
  directory() {
    this.setData({
      sheet: '查看地点（' + this.data.mapRows.length + '）',
      directoryRows: this.data.mapRows,
    })
    enterLayer(this, '.panel')
  },
  directoryPick(e: Tap) {
    this.focusPlace(this.data.directoryRows[+e.currentTarget.dataset.i])
  },
  placeDetails() {
    const place = this.data.selectedPlace
    if (place) {
      this.setData({ sheet: place.title, directoryRows: [] })
      enterLayer(this, '.panel')
    }
  },
  mapZoom(e: Tap) {
    const { x, y, zoom } = this.data.scene,
      factor = Number(e.currentTarget.dataset.factor)
    this.mapRender(factor ? { x, y, zoom: zoom * factor } : overview)
  },
  mapGroup(e: Tap) {
    const category = e.currentTarget.dataset.name
    const { campus, selectedPlace } = this.data
    const keep = selectedPlace && (category === '全部' || (selectedPlace.groups || []).includes(category))
    this.updateMapRows(campus, category, keep ? selectedPlace : null)
    this.mapRender()
  },
  startPan(e: Tap) {
    const [a, b] = e.touches
    if (!a) return
    const { x, y, zoom, w, h } = this.data.scene
    this.gesture = {
      x: b ? (a.clientX + b.clientX) / 2 : a.clientX,
      y: b ? (a.clientY + b.clientY) / 2 : a.clientY,
      distance: b ? Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) : 0,
      centerX: x,
      centerY: y,
      zoom,
      w,
      h,
    }
  },
  panMap(e: Tap) {
    const [a, b] = e.touches,
      g = this.gesture
    if (!a || !g) return
    if (!!b !== !!g.distance) return this.startPan(e)
    const zoom = b
      ? Math.min(
          this.data.scene.maxZoom,
          Math.max(
            1,
            (g.zoom * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)) / g.distance,
          ),
        )
      : g.zoom
    const { mapLeft, mapTop, scene } = this.data
    const cx = mapLeft + scene.width / 2,
      cy = mapTop + scene.height / 2
    const x = b ? (a.clientX + b.clientX) / 2 : a.clientX,
      y = b ? (a.clientY + b.clientY) / 2 : a.clientY
    this.mapRender({
      x: g.centerX + (100 * (g.x - cx - ((x - cx) * g.zoom) / zoom)) / g.w,
      y: g.centerY + (100 * (g.y - cy - ((y - cy) * g.zoom) / zoom)) / g.h,
      zoom,
    })
  },
  setCampus(e: Tap) {
    const campus = Number(e.currentTarget.dataset.i)
    if (this.data.title === '校园地图') {
      if (campus === this.data.campus && !this.mapBoth) return
      this.mapBoth = false
      const { category } = this.data
      this.updateMapRows(campus, category, mapMatches(places[campus], category, '')[0] || null)
      this.apply()
      this.mapRender(overview)
      wx.hideKeyboard()
      return
    }
    this.setData({ campus, contacts: contactList(campus), category: '全部', place: '' })
  },
  dial(e: Tap) {
    dialContact(e.currentTarget.dataset.phone)
  },
  copyValue(e: Tap) {
    const { value } = e.currentTarget.dataset
    if (value) wx.setClipboardData({ data: value })
  },
  reset() {
    if (this.data.title === '图书馆') return this.editLibrary('')
    if (this.data.title === '免听申请') this.teacherToTop()
    this.setData({ word: '' })
    if (this.data.title === '教师信息') return this.scheduleTeacherSearch()
    if (this.data.remote) this.search()
    else this.apply()
  },
  segment(e: Tap) {
    const k = e.currentTarget.dataset.k,
      i = Number(e.currentTarget.dataset.i)
    if (k === 'fieldIndex' && this.data.title === '四六级') {
      this.setData({ fieldIndex: i })
      return
    }
    if (k === 'fieldIndex' && this.data.title === '图书馆') {
      if (this.data.fieldIndex === i) return
      this.setData({ fieldIndex: i })
      if (this.data.librarySubmitted) this.search()
      return
    }
    if (k === 'fieldIndex' && this.data.title === '宣讲会') {
      if (this.data.fieldIndex === i) return
      this.items = []
      this.setData({ list: [], laneLists: [], hasMore: false })
    }
    if (
      (k === 'fieldIndex' && (this.data.title === '毕业审核' || this.data.title === '学业进度')) ||
      (k === 'offCampus' && this.data.title === '宣讲会')
    ) {
      if (this.data.title === '毕业审核' && this.auditOwner === owner() && this.auditVisits[i]) {
        this.version++
        this.items = this.data.laneLists[i] || []
        this.setData({ fieldIndex: i, list: this.items, loading: false, error: '', needsLogin: false })
        showSync(this, this.auditVisits[i], false)
        return
      }
      this.items = this.data.laneLists[i] || []
      this.setData({ list: this.items, hasMore: false })
    }
    if (k === 'status') {
      this.setData({ status: i })
      this.showCourses()
      return
    }
    if (k === 'level') {
      if (i === this.data.level) return
      this.alertToTop()
      this.setData({ level: i })
      this.apply()
      return
    }
    if (k === 'noticeFilter') {
      this.setData({ noticeFilter: i })
      this.apply()
      return
    }
    if (k === 'campus') {
      this.setCampus(e)
      return
    }
    this.setData({ [k]: k === 'offCampus' ? !!i : i })
    this.search()
  },
  retryList() {
    if (this.data.title === '宿舍水电') return void this.loadDorm()
    if (this.data.appendFailed) {
      this.setData({ error: '', appendFailed: false })
      this.more()
    } else if (this.data.title === '图书馆') this.reload(false, true)
    else if (this.data.notice) this.noticeDetail(this.data.notice)
    else this.search()
  },
  more() {
    clearTimeout(this.noticeTimer)
    if (this.data.noticeEnd) return
    if (
      !!this.data.teacher ||
      !['教学通知', '学业预警', '图书馆', '宣讲会', '教师信息'].includes(this.data.title) ||
      this.data.loading ||
      this.data.error ||
      this.data.book ||
      this.data.details ||
      this.data.notice ||
      !this.data.hasMore
    )
      return
    this.setData({ page: this.data.page + 1 })
    this.reload(true)
  },
  articleImageLoaded(e: { currentTarget: { dataset: { part: number; url: string } }; detail: { width: number } }) {
    const { part, url } = e.currentTarget.dataset
    const block = this.data.blocks[part]
    if (block && block.kind === 'image' && !block.width && this.data.pictures[block.image] === url && e.detail.width > 0)
      this.setData({ ['blocks[' + part + '].width']: e.detail.width })
  },
  openOriginal(e: Tap) {
    openDocumentLink(e.currentTarget.dataset.value)
  },
  previewArticle(e: Tap) {
    const link = Number(e.currentTarget.dataset.link)
    if (link >= 0) return this.openAttachment(link)
    const current = this.data.pictures[Number(e.currentTarget.dataset.i)]
    if (!current) return
    const urls = this.data.blocks.length
      ? this.data.blocks.filter(b => b.kind === 'image' && b.link < 0).map(b => b.kind === 'image' ? this.data.pictures[b.image] : '')
      : this.data.pictures
    wx.previewImage({ current, urls })
  },
  attachment(e: Tap) {
    this.openAttachment(Number(e.currentTarget.dataset.i))
  },
  openAttachment(index: number) {
    const a = this.data.attachments[index]
    if (!a) return
    const fileType = (
      (a.url.match(/\.(pdf|docx?|xlsx?|pptx?)(?:[?#]|$)/i) || [])[1] || ''
    ).toLowerCase()
    if (!fileType || !/^https:\/\/jwc\.gdufe\.edu\.cn\//i.test(a.url)) {
      openDocumentLink(a.url)
      return
    }
    const fail = () => {
      wx.hideLoading()
      this.ask({
        title: '附件打开失败',
        content: '可以复制链接后在浏览器中打开。',
        confirmText: '复制链接',
        success: (r) => {
          if (r.confirm) wx.setClipboardData({ data: a.url })
        },
      })
    }
    const id = this.version
    wx.showLoading({ title: '下载附件', mask: true })
    wx.downloadFile({
      url: a.url,
      success: (r) => {
        wx.hideLoading()
        if (this.version !== id) return
        if (r.statusCode !== 200) return fail()
        wx.openDocument({
          filePath: r.tempFilePath,
          fileType: fileType as WechatMiniprogram.OpenDocumentOption['fileType'],
          showMenu: true,
          fail,
        })
      },
      fail,
    })
  },
  openVenue() {
    const { venueLocation, venue } = this.data
    if (!venueLocation) return
    const campus = (venue.match(/佛山校区|三水校区|广州校区|广州本部|校本部/) || [])[0] || ''
    wx.navigateTo({url:'/pages/feature/feature?title='+encodeURIComponent('校园地图')+'&word='+encodeURIComponent(campus+venueLocation)})
  },
  retryCareer() {
    const { notice, loading, title } = this.data
    if (notice && !loading && title === '宣讲会') this.noticeDetail(notice)
  },
  async noticeDetail(notice: Row) {
    const id = ++this.version
    const [articleDate, venue = ''] = notice.detail.split('\n')
    const venueLocation = this.data.title === '宣讲会' && /^(广东财经大学|廣東財經大學)/.test(venue) ? venue.split(' · ').reverse().find(label => {
      const destination = mapDestination(places, this.data.campus, label)
      if (!destination.word) return false
      const [hit] = mapMatches(places[destination.campus], '全部', destination.word)
      return hit && hit.rank >= 3
    }) || '' : ''
    this.setData({
      notice, loading: true, error: '', careerError: '', careerDate: '', body: '', attachments: [], pictures: [], blocks: [],
      employer: '', articleDate, venue, venueLocation,
    })
    try {
      const result =
        this.data.title === '宣讲会'
          ? await readCareer(notice.resourceId!)
          : await readNotice(notice.url!, notice.title)
      if (this.version === id) this.setData(result)
    } catch (e) {
      if (this.version !== id) return
      if (this.data.title === '宣讲会') {
        this.setData({
          body: notice.more || '',
          careerError: (e as Error).message || '招聘简章加载失败',
        })
        return
      }
      if (this.version === id) this.setData({ error: (e as Error).message })
    } finally {
      if (this.version === id) this.setData({ loading: false })
    }
  },
  showCetNote() {
    if (!this.data.cetNote) return
    this.setData({ sheet: '考试提醒' })
    enterLayer(this, '.panel')
  },
  openCet() {
    openCet()
  },
  copyCatalogSearch() {
    const field = ['keyword', 'titles', 'authors', 'isbns'][this.data.fieldIndex]
    wx.setClipboardData({
      data: 'https://lib.gdufe.edu.cn/space/searchList?strSearchType=' + field +
        '&strText=' + encodeURIComponent(this.submittedWord),
    })
  },
  libraryMap(e: Tap) {
    const campus = e.currentTarget.dataset.value
    wx.navigateTo({ url: '/pages/feature/feature?title=' + encodeURIComponent('校园地图') +
      '&word=' + encodeURIComponent(campus + '图书馆') })
  },
  // Opening a book must not invalidate an in-flight catalog page.
  bookVersion: 0,
  retryBook() {
    if (this.data.book && !this.data.bookLoading) this.remoteDetail(this.data.book)
  },
  async remoteDetail(row: Row) {
    const id = ++this.bookVersion
    const { meta, groups } = this.data
    this.setData({ book: row, bookLoading: true })
    try {
      const result = await bookDetails(row.resourceId!, 0)
      if (id === this.bookVersion)
        this.setData({ meta: meta || result.meta, groups: groups || result.groups })
    } catch {
      if (id === this.bookVersion) toast('无法读取书目')
    } finally {
      if (id === this.bookVersion) this.setData({ bookLoading: false })
    }
  },
  teacherVersion: 0,
  teacherDebounce: 0,
  teacherListOffset: 0,
  teacherDetailOffset: 0,
  teacherScroll(e: { detail: { scrollTop: number } }) {
    const detail = !!(this.data.teacher || this.data.notice)
    if (!detail && !['教师信息', '图书馆', '免听申请', '教学通知', '常用网站', 'OTP'].includes(this.data.title)) return
    const y = e.detail.scrollTop
    const previous = detail ? this.teacherDetailOffset : this.teacherListOffset
    const teacherTop = towardTop(y, previous, this.data.teacherTop)
    if (detail) this.teacherDetailOffset = y
    else this.teacherListOffset = y
    if (this.data.teacherTop !== teacherTop) this.setData({ teacherTop })
  },
  teacherToTop() {
    const detail = !!(this.data.teacher || this.data.notice)
    const key = detail ? 'teacherDetailY' : 'teacherListY'
    this.setData({ [key]: detail ? this.teacherDetailOffset : this.teacherListOffset }, () =>
      this.setData({ [key]: 0, teacherTop: false }),
    )
  },
  async openTeacher(item: Row) {
    const id = ++this.teacherVersion
    this.teacherDetailOffset = 0
    this.setData({
      teacher: item,
      teacherTop: false,
      teacherDetailY: 0,
      teacherError: '',
      teacherSections: [],
      teacherLoading: true,
    })
    if (demo()) {
      const recent = names
        .slice(0, 24)
        .map((name, i) => [
          name,
          (i % 3 === 0 ? '通识选修' : '专业必修') + ' · ' + semester(new Date(), i < 12 ? 0 : -1),
        ])
      this.setData({
        recent,
        teacherLoading: false,
        teacherSections: [
          { heading: '教师资料', fields: item.facts || [] },
          { heading: '近四学期主讲课程', fields: recent },
          {
            heading: '关于教师',
            fields: [
              ['个人简介', item.more || ''],
              ['教学理念', '知行合一'],
              ['寄语', '保持好奇，持续学习。'],
            ],
          },
        ],
      })
      return
    }
    try {
      if (!item.resourceId) throw Error('未找到教师工号')
      const teacherSections = await teacherDetails(item.resourceId)
      if (this.teacherVersion === id) this.setData({ teacherSections, teacherLoading: false })
    } catch (err) {
      if (this.teacherVersion === id)
        this.setData({ teacherError: (err as Error).message, teacherLoading: false })
    }
  },
  retryTeacher() {
    if (this.data.teacher) this.openTeacher(this.data.teacher)
  },
  theme(e: Tap) {
    savePrefs({ theme: Number(e.currentTarget.dataset.i) })
    this.setData(prefs())
    updateNavigationTheme()
  },
  openWeek() {
    enterLayer(this, '.panel')
    this.setData({ ...settings(), sheet: '设置当前周次' })
  },
  adjust(e: Tap) {
    const draftWeek = Math.min(
      20,
      Math.max(0, this.data.draftWeek + Number(e.currentTarget.dataset.n)),
    )
    this.setData({ draftWeek, draftWeekLabel: weekLabel(draftWeek) })
  },
  slide(e: { detail: { value: number } }) {
    this.setData({ draftWeek: e.detail.value, draftWeekLabel: weekLabel(e.detail.value) })
  },
  applyWeek(e: Tap) {
    const k = 'anchor:' + key(semester())
    if (e.currentTarget.dataset.reset) wx.removeStorageSync(k)
    else wx.setStorageSync(k, +shift(monday(), (1 - this.data.draftWeek) * 7))
    this.setData({ ...settings(), sheet: '' })
  },
  ruleTab(e: Tap) {
    this.setData(ruleView(+e.currentTarget.dataset.i))
  },
  toggleRuleCompact(e: Tap) {
    if (!this.data.ruleSelecting) this.toggle(e)
  },
  startRuleSelection() {
    this.setData(ruleView(this.data.ruleTarget, [], readRules(owner()), true))
  },
  showBuiltins() {
    if (this.data.ruleSelecting) return
    enterLayer(this, '.panel')
    this.setData({ sheet: '内置规则' })
  },
  persistRules(groups: RuleGroup[]) {
    wx.setStorageSync(rulesKey(owner()), groups)
    this.setData({ ...ruleView(this.data.ruleTarget, [], groups), sheet: '' })
  },
  toggleBuiltins() {
    if (this.data.ruleSelecting) return
    const groups = readRules(owner()),
      group = groups[this.data.ruleTarget]
    group.builtin = !group.builtin
    this.persistRules(groups)
  },
  selectRule(e: Tap) {
    const i = +e.currentTarget.dataset.i,
      { ruleTarget, selection } = this.data
    this.setData(
      ruleView(
        ruleTarget,
        selection.includes(i) ? selection.filter((n) => n !== i) : [...selection, i],
        readRules(owner()), true,
      ),
    )
  },
  selectAllRules() {
    const { rules, selection, ruleTarget } = this.data
    this.setData(
      ruleView(ruleTarget, selection.length === rules.length ? [] : rules.map((_, i) => i), readRules(owner()), true),
    )
  },
  toggleRules(e: Tap) {
    if (this.data.ruleSelecting) return
    const groups = readRules(owner())
    const row = groups[this.data.ruleTarget].entries[+e.currentTarget.dataset.i]
    row.enabled = !row.enabled
    this.persistRules(groups)
  },
  editRule(e?: Tap) {
    if (this.data.ruleSelecting) return e && this.selectRule(e)
    const ruleIndex = e ? +e.currentTarget.dataset.i : -1
    const rule = this.data.rules[ruleIndex]
    this.fields = {
      source: (rule == null ? undefined : rule.source) || '',
      target: (rule == null ? undefined : rule.replacement) || '',
    }
    enterLayer(this, '.panel')
    this.setData({
      ruleReady: !!(this.fields.source.trim() && this.fields.target.trim()),
      sheet: rule ? '编辑替换规则' : '添加替换规则',
      ruleIndex,
      ruleSource: this.fields.source,
      ruleReplacement: this.fields.target,
      ruleError: '',
    })
  },
  ruleInput(e: Input) {
    this.fields[e.currentTarget.dataset.k] = e.detail.value
    const ruleReady = !!(this.fields.source.trim() && this.fields.target.trim())
    if (this.data.ruleReady !== ruleReady || this.data.ruleError)
      this.setData({ ruleReady, ruleError: '' })
  },
  saveRule() {
    if (!this.data.ruleReady || !this.data.sheet) return
    const source = this.fields.source == null ? undefined : this.fields.source.trim(),
      replacement = this.fields.target == null ? undefined : this.fields.target.trim()
    const { ruleTarget, ruleIndex } = this.data
    const groups = readRules(owner()),
      entries = groups[ruleTarget].entries
    const fail = (ruleError: string) => this.setData({ ruleError })
    if (!source || !replacement) return fail('请填写原文字和替换后的文字。')
    if (source.length > 100 || replacement.length > 100) return fail('每项文字最多 100 个字符。')
    if (source === replacement) return fail('替换后的文字应与原文字不同。')
    if (entries.some((r, i) => i !== ruleIndex && r.source === source))
      return fail('已有相同原文字的规则，请编辑原规则。')
    if (ruleIndex < 0) {
      if (groups.reduce((n, g, i) => n + g.entries.length + defaults[i].length, 0) >= 100)
        return fail('最多添加 100 条规则。')
      entries.push({ source, replacement, enabled: true })
    } else entries[ruleIndex] = { source, replacement, enabled: entries[ruleIndex].enabled }
    this.persistRules(groups)
  },
  confirmRemoveRules() {
    if (!this.data.selection.length) return
    this.ask({
      title: '删除 ' + this.data.selection.length + ' 条规则？',
      content: '删除后立即生效。',
      success: (r) => {
        if (r.confirm) this.removeRules()
      },
    })
  },
  removeRules() {
    const groups = readRules(owner()),
      { ruleTarget, selection } = this.data
    const group = groups[ruleTarget]
    group.entries = group.entries.filter((_, i) => !selection.includes(i))
    this.persistRules(groups)
  },
  siteLayout(width: number) {
    const api = wx as typeof wx & { getAppBaseInfo?(): { fontSizeSetting?: number } }
    const scale = Math.max(1, ((api.getAppBaseInfo && api.getAppBaseInfo().fontSizeSetting) || 16) / 16)
    const available = Math.min(width, 1100) - 32
    const siteColumns = Math.max(1, Math.floor((available + 12) / (320 * scale + 12)))
    const siteWidth = Math.floor((available + 12) / siteColumns) - 12
    this.setData({ siteColumns, siteWidth, siteStack: scale > 1.3 || siteWidth < 268 })
  },
  copySite(e: Tap) {
    const { value, id } = e.currentTarget.dataset
    if (!value) return
    const key = 'site' + id
    wx.setClipboardData({
      data: value,
      success: () => {
        if (!this.visible) return
        clearTimeout(this.siteTimers[key])
        this.setData({ ['siteCopied.' + key]: true })
        this.siteTimers[key] = setTimeout(() => {
          this.setData({ ['siteCopied.' + key]: false })
        }, 2000)
      },
      fail: () => toast('复制失败，请重试。'),
    })
  },
  siteInfo(e: Tap) {
    enterLayer(this, '.panel')
    const site = siteGroups.flatMap((g) => g.items).find((s) => s.id === +e.currentTarget.dataset.i)
    if (site)
      this.setData({
        siteId: site.id,
        siteUrl: site.url,
        sheet: site.title,
        sitePage: [1, 5].includes(site.id) ? site.title : '',
      })
  },
  enterSite() {
    const name = this.data.sitePage
    this.close()
    if (name) open(name)
  },
  loadOtp() {
    if (demo()) return this.tick()
    if (this.data.otpBusy) return
    this.setData({ otpBusy: true, otpError: '' })
    loadCodes().then(() => {
      this.setData({ otpBusy: false })
      this.tick()
    }, e => this.setData({ otpBusy: false, otpError: (e as Error).message }))
  },
  persistOtp(next: OtpAccount[], done: () => void) {
    if (this.data.otpBusy || this.data.otpError) return
    if (demo()) {
      exampleCodes.splice(0, exampleCodes.length, ...next)
      return done()
    }
    this.setData({ otpBusy: true })
    saveCodes(next).then(() => {
      this.setData({ otpBusy: false })
      done()
    }, e => {
      this.setData({ otpBusy: false })
      toast((e as Error).message)
    })
  },
  tick() {
    if (!this.visible) return
    const width = Math.min(1200, this.data.barSpace + this.data.capWidth) - 32
    const columns = Math.max(1, Math.floor((width + 12) / 312))
    this.setData({
      otpColumns: columns,
      otpWidth: Math.floor((width + 12) / columns) - 12,
      codes: otpView().map((v, i) => ({ ...v, selected: this.data.otpSelection.includes(i) })),
    })
  },
  openOtp(i = -1) {
    if (this.data.otpBusy || this.data.otpError) return toast(this.data.otpError || '请稍候')
    enterLayer(this, '.panel')
    const a = otpAccounts()[i]
    this.fields = a
      ? { issuer: a.issuer, label: a.label, digits: String(a.digits), period: String(a.period) }
      : { digits: '6', period: '30' }
    this.setData({
      otpIndex: i,
      otpSecret: '',
      otpImported: false,
      otpVisible: false,
      otpSubmitted: false,
      otpSecretError: false,
      otpIssuer: (a == null ? undefined : a.issuer) || '',
      otpLabel: (a == null ? undefined : a.label) || '',
      otpDigits: this.fields.digits || '',
      otpPeriod: this.fields.period || '',
      otpForm: true,
      advanced: false,
    })
  },
  otpTap(e: Tap) {
    if (this.data.otpSelection.length) return this.selectOtp(e)
    const account = otpAccounts()[Number(e.currentTarget.dataset.i)]
    if (!account) return
    const code = totp(account.secret, account.digits, account.period)
    wx.setClipboardData({ data: code, fail: () => toast('复制失败') })
  },
  otpMenu(e: Tap) {
    this.setData({ menuIndex: +e.currentTarget.dataset.i, sheet: '账户操作' })
  },
  editOtp(e: Tap) {
    this.setData({ sheet: '' })
    this.openOtp(Number(e.currentTarget.dataset.i))
  },
  scanOtp() {
    wx.scanCode({
      scanType: ['qrCode'],
      success: (r) => { if (this.data.otpForm) this.readOtp(r.result) },
      fail: (e) => {
        if (!e.errMsg.includes('cancel')) toast('未能读取二维码')
      },
    })
  },
  readOtp(uri: string) {
    try {
      const account = parseOtp(uri)
      if (!this.data.otpForm) this.openOtp()
      this.fields = { ...account, digits: String(account.digits), period: String(account.period) }
      this.setData({
        otpVisible: false,
        otpSecret: '',
        otpImported: true,
        otpSubmitted: false,
        otpSecretError: false,
        otpIssuer: account.issuer,
        otpLabel: account.label,
        otpDigits: String(account.digits),
        otpPeriod: String(account.period),
      })
    } catch {
      toast('无法识别此 OTP 链接或二维码')
    }
  },
  selectOtp(e: Tap) {
    const i = Number(e.currentTarget.dataset.i),
      set = new Set(this.data.otpSelection)
    if (set.has(i)) set.delete(i)
    else set.add(i)
    this.setData({ otpSelection: [...set] })
    this.tick()
  },
  allOtp() {
    this.setData({
      otpSelection: this.data.otpSelection.length === otpAccounts().length ? [] : otpAccounts().map((_, i) => i),
    })
    this.tick()
  },
  deleteSelected() {
    const ids = this.data.otpSelection.slice().sort((a, b) => b - a)
    if (!ids.length) return
    this.ask({
      title:
        ids.length === otpAccounts().length
          ? '删除全部账户？'
          : ids.length === 1
            ? '删除账户？'
            : '删除所选账户？',
      content:
        (ids.length === otpAccounts().length ? '将删除全部 ' : '将删除以下 ') +
        ids.length +
        ' 个 OTP 账户：\n' +
        ids
          .slice().reverse().slice(0, 3)
          .map((i) => otpAccounts()[i].issuer + ' · ' + otpAccounts()[i].label)
          .join('\n') +
        (ids.length > 3 ? '\n另 ' + (ids.length - 3) + ' 个账户' : '') +
        '\n删除后无法恢复，请确保已备份密钥。',
      confirmText: '删除',
      success: (r) => {
        if (!r.confirm) return
        this.persistOtp(otpAccounts().filter((_, i) => !ids.includes(i)), () => {
          toast('已删除 ' + ids.length + ' 个账户。')
          this.setData({ otpSelection: [] })
          this.tick()
        })
      },
    })
  },
  advanced() {
    this.setData({ advanced: !this.data.advanced })
  },
  otpField(e: Input) {
    const key = e.currentTarget.dataset.k
    const value = e.detail.value
    this.fields[key] = value
    if (key === 'digits') this.setData({ otpDigits: value })
    if (key === 'period') this.setData({ otpPeriod: value })
    if (key === 'issuer') this.setData({ otpIssuer: value })
    if (key === 'label') this.setData({ otpLabel: value })
    if (key === 'secret') this.setData({ otpImported: false, otpSecretError: false })
  },
  revealOtp() {
    const otpVisible = !this.data.otpVisible
    this.setData({ otpVisible, otpSecret: otpVisible ? this.fields.secret || '' : '', otpImported: !otpVisible && !!this.fields.secret })
  },
  cancelOtp() {
    this.fields = {}
    this.setData({
      otpForm: false,
      otpSecret: '',
      otpImported: false,
      otpVisible: false,
      otpIndex: -1,
      otpIssuer: '',
      otpLabel: '',
      otpDigits: '',
      otpPeriod: '',
    })
  },
  addOtp(a: OtpAccount) {
    if (!a.issuer || !a.label) throw Error('请填写服务名称和账户名称')
    const i = this.data.otpIndex
    totp(a.secret, a.digits, a.period)
    if (otpAccounts().some((m, n) => n !== i && m.issuer === a.issuer && m.label === a.label))
      throw Error('该账户已存在')
    const next = otpAccounts().slice()
    next[i < 0 ? next.length : i] = { ...a, secret: a.secret.toUpperCase().replace(/[\s=-]/g, '') }
    this.persistOtp(next, () => {
      this.cancelOtp()
      this.tick()
    })
  },
  generate() {
    const { issuer, label, secret, digits, period } = this.fields
    const previous = otpAccounts()[this.data.otpIndex]
    const key = secret || (previous ? previous.secret : '')
    const invalidOptions = ![6, 7, 8].includes(Number(digits)) ||
      !Number.isSafeInteger(Number(period)) || Number(period) < 1
    let otpSecretError = false
    try {
      totp(key)
    } catch {
      otpSecretError = true
    }
    this.setData({
      otpSubmitted: true,
      otpSecretError,
      advanced: invalidOptions || this.data.advanced,
      otpIssuer: (issuer || '').trim(),
      otpLabel: (label || '').trim(),
    })
    if (invalidOptions || otpSecretError || !(issuer || '').trim() || !(label || '').trim()) return
    try {
      this.addOtp({
        issuer: (issuer || '').trim(),
        label: (label || '').trim(),
        secret: key,
        digits: Number(digits),
        period: Number(period),
      })
    } catch (e) {
      toast((e as Error).message)
    }
  },
  importOtp() {
    wx.getClipboardData({
      success: (r) => { if (this.data.otpForm) this.readOtp(r.data) },
      fail: () => toast('无法读取剪贴板'),
    })
  },
  deleteOtp(e: Tap) {
    this.setData({ sheet: '' })
    const i = Number(e.currentTarget.dataset.i)
    this.ask({
      title: '删除账户？',
      content: otpAccounts()[i].issuer + ' · ' + otpAccounts()[i].label + '\n删除后无法恢复，请确保已备份密钥。',
      success: (r) => {
        if (r.confirm) {
          this.persistOtp(otpAccounts().filter((_, n) => n !== i), () => {
            toast('已删除 1 个账户。')
            this.tick()
          })
        }
      },
    })
  },
})
