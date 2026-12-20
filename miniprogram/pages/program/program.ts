import { showSync, hideSync } from '../../sync'
import { semester } from '../../calendar'
import { openDocumentLink } from '../../document-link'
import { refreshActions, disposeRefresh } from '../../refresh'
import { towardTop, backActions, waveActions, tabStrip, inputActions, enterLayer } from '../../navigation'
import { disposePager, pagerActions, pagerData } from '../../pager'
import { Tap, demo, account, open, updateNavigationTheme, prefs, owner } from '../../state'
import { request } from '../../academic'
import { chrome, choices, refresh } from '../../workspace'
import {
  Option,
  Part,
  demoOptions,
  demoMajors,
  demoProgram,
  selectOptions,
  parseProgram,
  otherProgram,
} from '../../program'
const tabs = ['我的方案', '其他专业']
const bar = (compare = false) => {
  const info = chrome('培养方案', [refresh])
  const width = info.barSpace + info.capWidth
  return {
    ...info,
    strip: tabStrip(tabs, info),
    wide: width >= 720,
    compactFilters: width < 592,
    // Each filter row is 48px plus 4px spacing, with 12px padding and a divider.
    filterInset: (width < 592 ? 2 : 1) * 52 + 13,
    readerWidth: Math.min(840, Math.floor(width / (compare ? 2 : 1))) - 34,
  }
}
const form = 'jspyfa/pyfa_find'
type Pick = { currentTarget: { dataset: { i: number } }; detail: { value: string } }
Page({
  ...inputActions,
  ...waveActions,
  ...refreshActions,
  ...pagerActions,
  ...backActions,
  data: {
    ...pagerData,
    syncText: '',
    syncVisible: false,
    focusedInput: '',
    ...bar(),
    tabs,
    current: 0,
    filters: ['入学年级', '院系', '专业'],
    menuIndex: -1,
    menuTop: 0,
    menuLeft: 0,
    menuWidth: 200,
    menuHeight: 200,
    menuAbove: false,
    menuOrigin: 0,
    positions: [0, 0],
    showTop: [false, false],
    filtersHidden: false,
    pulling: false,
    fitted: [false, false],
    options: [[], [], []] as Option[][],
    indexes: [-1, -1, -1],
    docs: [[], []] as Part[][],
    editing: false,
    compare: false,
    loading: false,
    error: '',
    login: false,
  },
  version: 0,
  identity: '',
  term: '',
  ownSync: 0,
  onLoad(query) {
    this.term = query.term || semester()
    this.load()
  },
  onShow() {
    updateNavigationTheme()
    this.setData(prefs())
    if (this.identity !== owner() || (this.data.login && account())) this.load()
  },
  onResize() {
    this.menuRequest++
    const compare = this.data.compare && bar().wide
    this.setData({ ...bar(compare), compare, menuIndex: -1 })
  },
  anchor: 0,
  offsets: [0, 0],
  read(e: { currentTarget: { dataset: { pane: number } }; detail: { scrollTop: number } }) {
    const y = e.detail.scrollTop,
      pane = +e.currentTarget.dataset.pane
    const visible = towardTop(y, this.offsets[pane], this.data.showTop[pane])
    this.offsets[pane] = y
    if (this.data.showTop[pane] !== visible) this.setData({ ['showTop[' + pane + ']']: visible })
    if (pane === 1 && !this.data.compare && !this.data.editing && this.data.menuIndex < 0) {
      if (y <= 0 || y - this.anchor >= 24 || this.anchor - y >= 12) {
        const hide = y > 0 && y > this.anchor
        this.anchor = y
        if (hide !== this.data.filtersHidden) this.setData({ filtersHidden: hide })
      }
    }
  },
  toTop(e: Tap) {
    const pane = +e.currentTarget.dataset.pane
    const key = 'positions[' + pane + ']'
    this.setData({ [key]: this.offsets[pane] }, () => this.setData({ [key]: 0 }))
  },
  async pull() {
    if (this.data.pulling || this.data.loading || this.data.compare || this.data.login) return
    this.setData({ pulling: true })
    try {
      await this.load()
    } finally {
      this.setData({ pulling: false })
    }
  },
  programPicture(e: Tap) {
    if (e.currentTarget.dataset.url) return this.programLink(e)
    const current = e.currentTarget.dataset.picture
    if (current) wx.previewImage({ current, urls: [current] })
  },
  programLink(e: Tap) {
    const url = e.currentTarget.dataset.url
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) openDocumentLink(url)
  },
  fit(e: Tap) {
    const { pane } = e.currentTarget.dataset
    const fitted = this.data.fitted.slice()
    fitted[pane] = !fitted[pane]
    this.setData({ fitted })
  },
  menuRequest: 0,
  noop() {},
  closeMenu() {
    this.menuRequest++
    if (this.data.menuIndex >= 0) this.setData({ menuIndex: -1 })
  },
  menu(e: Tap) {
    const i = +e.currentTarget.dataset.i
    const options = this.data.options[i]
    if (this.data.loading || !options || !options.length) return
    const requestId = ++this.menuRequest
    this.createSelectorQuery()
      .select('#filter' + i)
      .boundingClientRect((rect) => {
        if (
          !rect ||
          requestId !== this.menuRequest ||
          this.data.options[i] !== options ||
          this.data.current !== 1 ||
          this.data.compare ||
          this.data.filtersHidden
        )
          return
        const screen = (
          wx as typeof wx & { getWindowInfo(): ReturnType<typeof wx.getSystemInfoSync> }
        ).getWindowInfo()
        const longest = options.reduce((n, o) => Math.max(n, Array.from(o.label).length), 0)
        const menuWidth = Math.min(360, screen.windowWidth - 16, Math.max(200, longest * 16 + 32))
        const end = screen.windowWidth - menuWidth - 8
        const menuLeft = Math.max(
          8,
          Math.min(end, rect.left <= end ? rect.left : rect.right - menuWidth),
        )
        const minTop = this.data.top + 8
        const maxBottom = screen.windowHeight - this.data.bottom - 8
        const below = maxBottom - rect.bottom
        const above = rect.top - minTop
        const desired = Math.min(320, options.length * 48 + 16)
        const menuAbove = below < desired && above > below
        const menuHeight = Math.min(desired, Math.max(48, menuAbove ? above : below))
        const menuTop = Math.max(
          minTop,
          Math.min(maxBottom - menuHeight, menuAbove ? rect.top - menuHeight : rect.bottom),
        )
        const overlapCenter =
          (Math.max(menuLeft, rect.left) + Math.min(menuLeft + menuWidth, rect.right)) / 2
        this.setData({
          menuIndex: i,
          menuWidth,
          menuHeight,
          menuLeft,
          menuTop,
          menuAbove,
          menuOrigin: overlapCenter - menuLeft,
        })
        enterLayer(this, '.anchoredMenu', 'dialog')
      })
      .exec()
  },
  choose(e: Tap) {
    const i = this.data.menuIndex
    this.closeMenu()
    if (i >= 0)
      this.pick({
        currentTarget: { dataset: { i } },
        detail: { value: String(e.currentTarget.dataset.i) },
      })
  },
  onHide() {
    this.closeMenu()
    this.pagerSettled()
    this.pullCancel()
  },
  onUnload() {
    this.menuRequest++
    hideSync(this)
    disposeRefresh(this)
    disposePager(this)
    this.stopWave()
    this.version++
  },
  back(origin?: unknown) {
    if (this.data.menuIndex >= 0) this.closeMenu()
    else if (this.data.compare) this.setData({ ...bar(), compare: false })
    else if (origin !== 'native') wx.navigateBack()
  },
  login() {
    open('登录')
  },
  action(e: Tap) {
    const label = e.currentTarget.dataset.label
    if (label === '更多')
      return choices(
        this.data.bar.overflow.map((b) => b.label),
        (s) => this.run(s),
      )
    this.run(label)
  },
  run(label: string) {
    if (label === '刷新')
      return this.load(this.data.editing && this.data.indexes[0] >= 0 && this.data.indexes[1] >= 0)
    if (this.data.compare)
      return this.setData({ ...bar(), compare: false, positions: this.offsets.slice() })
    if (!this.data.docs[1].length) {
      this.setData({ current: 1, editing: true })
      return this.load()
    }
    if (this.ownSync) showSync(this, this.ownSync, false)
    this.setData({ ...bar(true), compare: true, editing: false, positions: this.offsets.slice() })
  },
  tab(e: Tap) {
    const current = +e.currentTarget.dataset.i
    hideSync(this)
    this.version++
    this.setData({
      current,
      filtersHidden: false,
      positions: this.offsets.slice(),
      editing: current === 1 && !this.data.docs[1].length,
      compare: false,
      error: '',
      loading: false,
    })
    if (
      !this.data.docs[current].length &&
      !(
        current === 1 &&
        this.data.options[0].length &&
        (this.data.indexes[0] < 0 || this.data.indexes[1] < 0 || this.data.options[2].length)
      )
    )
      this.load()
    else if (!current && this.ownSync) showSync(this, this.ownSync, false)
  },
  edit() {
    this.setData({
      ...bar(),
      current: 1,
      editing: false,
      compare: false,
      error: '',
      filtersHidden: false,
    })
  },
  async pick(e: Pick) {
    const i = +e.currentTarget.dataset.i,
      indexes = this.data.indexes.slice()
    const next = +e.detail.value
    if (!this.data.options[i][next] || indexes[i] === next) return
    indexes[i] = next
    if (i < 2) indexes[2] = -1
    this.anchor = 0
    this.offsets[1] = 0
    this.setData({
      indexes,
      filtersHidden: false,
      editing: true,
      docs: [this.data.docs[0], []],
      options: i < 2 ? [this.data.options[0], this.data.options[1], []] : this.data.options,
      positions: this.offsets.slice(),
      showTop: [this.data.showTop[0], false],
      fitted: [this.data.fitted[0], false],
    })
    if (i < 2 && indexes[0] >= 0 && indexes[1] >= 0) await this.load(true)
  },
  async submit() {
    if (this.data.loading || !this.data.options[2][this.data.indexes[2]]) return
    this.setData({ editing: false })
    await this.load()
  },
  async load(onlyMajor = false) {
    const version = ++this.version
    if (this.identity !== owner()) {
      this.ownSync = 0
      this.setData({
        ...bar(),
        docs: [[], []],
        indexes: [-1, -1, -1],
        options: [[], [], []],
        current: 0,
        editing: false,
        compare: false,
      })
    }
    this.identity = owner()
    const identity = this.identity
    const { current, indexes, editing, compare } = this.data
    const options = this.data.options.slice(),
      docs = this.data.docs.slice()
    // Only the personal programme has a sync timestamp. Never cache a second copy of its tables.
    const stamp =
      !demo() && account() && (!current || compare)
        ? 'program:' + identity + ':' + this.term + ':time'
        : ''
    const previous = stamp ? Number(wx.getStorageSync(stamp)) : 0
    let updating = !!previous && !this.data.pulling
    if (updating) showSync(this, previous, true)
    else hideSync(this)
    this.setData({ loading: true, error: '', login: false })
    try {
      if (!demo() && !account()) throw Error('请先登录教务系统')
      if (!current || compare || (!docs[0].length && !editing)) {
        docs[0] = demo() ? demoProgram() : parseProgram(await request('pyfa/pyfazd_query'))
        if (version !== this.version || identity !== owner()) return
        updating = false
        this.ownSync = 0
        if (demo() && docs[0].length && (!current || compare)) {
          this.ownSync = Date.now()
          showSync(this, this.ownSync, false)
        } else if (stamp && docs[0].length) {
          const synced = Date.now()
          try {
            wx.setStorageSync(stamp, synced)
            this.ownSync = synced
            showSync(this, synced, false)
          } catch {
            hideSync(this)
          }
        } else hideSync(this)
      }
      if (current || compare) {
        if (editing && !onlyMajor) {
          const html = demo() ? '' : await request(form)
          const [years, schools] = demo()
            ? demoOptions()
            : [selectOptions(html, 'xsnj'), selectOptions(html, 'xsyx')]
          options[0] = years
          options[1] = schools
        }
        const xsnj = options[0][indexes[0]] == null ? undefined : options[0][indexes[0]].value,
          xsyx = options[1][indexes[1]] == null ? undefined : options[1][indexes[1]].value
        if (editing) {
          options[2] =
            !xsnj || !xsyx
              ? []
              : demo()
                ? demoMajors(indexes[1])
                : selectOptions(await request(form, { xsnj, xsyx, xszy: '' }), 'xszy')
        } else {
          if (!xsnj || !xsyx) throw Error('请选择入学年级和院系')
          const major = options[2][indexes[2]]
          if (!major) throw Error('请选择专业')
          docs[1] = demo()
            ? demoProgram(+major.value, options[0][indexes[0]].label)
            : await otherProgram({ xsnj, xsyx, xszy: major.value })
        }
      }
      if (version === this.version && identity === owner()) this.setData({ docs, options })
    } catch (e) {
      const error = (e as Error).message
      if (version === this.version && identity === owner()) {
        if (updating) showSync(this, previous, false)
        this.setData({ error, login: error.includes('登录'), editing: current === 1 && !compare })
      }
    } finally {
      if (version === this.version) this.setData({ loading: false })
    }
  },
})
