import { showSync, hideSync } from '../../sync'
import { activityArtwork } from './artwork'
import { activityTones } from './tones'
import { refreshActions, disposeRefresh } from '../../refresh'
import {
  badgeActions,
  backActions,
  waveActions,
  tabStrip,
  enterLayer,
  inputActions,
  promptActions,
  initialPrompt,
} from '../../navigation'
import { disposePager, pagerActions, pagerData } from '../../pager'
import {
  Item,
  activityList,
  activitySnapshot,
  activityIcon,
  connected,
  disconnect,
  signIn,
  attach,
  eventFields,
} from '../../activity'
import { chrome, refresh, choices } from '../../workspace'
import {
  owner,
  account,
  open,
  demo,
  Input,
  Tap,
  toast,
  updateNavigationTheme,
  prefs,
} from '../../state'
const tabs = ['成绩', '活动', '记录', '我的活动']
function activitySeed(p: ReturnType<typeof prefs>) {
  return p.colorSeed
}
const bar = (heading = '第二课堂') => {
  const info = chrome(
    heading,
    demo() || !connected(owner()) ? [refresh] : [{ label: '退出第二课堂', icon: 'Face' }, refresh],
  )
  return {
    ...info,
    primaryText: activityTones(activitySeed(info), info.dark).primary,
    strip: tabStrip(tabs, info, 'scroll'),
  }
}
Page({
  ...inputActions,
  ...badgeActions,
  ...waveActions,
  ...refreshActions,
  ...pagerActions,
  ...backActions,
  ...promptActions,
  data: {
    badgeId: '' as string | number,
    badgeFrame: 0,
    ...pagerData,
    focusedInput: '',
    prompt: initialPrompt,
    ...bar(),
    art: null as ReturnType<typeof activityArtwork> | null,
    tabs,
    states: ['已报名', '未开始', '进行中', '已结束'],
    current: 0,
    state: 0,
    word: '',
    list: [] as Item[],
    previews: {} as Record<number, Item[]>,
    previewWords: ['', '', '', ''],
    detail: null as Item | null,
    loading: false,
    pulling: false,
    syncText: '',
    syncVisible: false,
    error: '',
    hasMore: false,
    login: false,
    vpnError:false,
    user: '',
  },
  version: 0,
  items: [] as Item[],
  page: 0,
  queries: ['', '', '', ''],
  user: '',
  password: '',
  onLoad() {
    this.user = account()
    this.setData({ user: this.user })
    this.load()
  },
  onShow() {
    this.setData(prefs())
    this.render()
    updateNavigationTheme(this.data.dark, this.data.art ? this.data.art.surface : undefined)
  },
  artKey: '',
  render() {
    const { dark, art: cached } = this.data
    const rgb = activitySeed(this.data)
    const key = rgb + String(dark)
    if (key === this.artKey && cached) {
      if (this.data.primaryText !== cached.primary) this.setData({ primaryText: cached.primary })
      return
    }
    const art = activityArtwork(rgb, dark)
    this.artKey = key
    this.setData({ art, primaryText: art.primary })
  },
  onResize() {
    this.setData(bar(this.data.title))
  },
  onHide() {
    this.pagerSettled()
    this.pullCancel()
  },
  onUnload() {
    hideSync(this)
    disposeRefresh(this)
    disposePager(this)
    this.resetBadge()
    this.stopWave()
    this.version++
    this.password = ''
  },
  back(origin?: unknown) {
    if (this.data.prompt) return this.cancelPrompt()
    if (this.data.detail) {
      this.version++
      this.setData({ ...bar(), detail: null, error: '', loading: false })
      enterLayer(this, '.eventGrid', 'content')
    } else if (origin !== 'native') wx.navigateBack()
  },
  action(e: Tap) {
    const label = e.currentTarget.dataset.label
    if (label === '更多')
      return choices(
        this.data.bar.overflow.map((b) => b.label),
        (v) => this.run(v),
      )
    this.run(label)
  },
  run(label: string) {
    if (label === '退出第二课堂')
      return this.ask({
        title: label,
        content: '退出当前第二课堂账号？',
        success: (r) => {
          if (r.confirm) {
            disconnect()
            this.setData({ ...bar(), detail: null })
            this.load()
          }
        },
      })
    const detail = this.data.detail
    if (detail) {
      const source = this.data.list.find((i) =>
        detail.id
          ? i.id === detail.id
          : i === detail ||
            (i.title === detail.title &&
              i.subtitle === detail.subtitle &&
              i.category === detail.category),
      )
      return this.show(source || detail)
    }
    this.load()
  },
  field(e: Input) {
    if (e.currentTarget.dataset.k === 'user') this.user = e.detail.value.trim()
    else this.password = e.detail.value
  },
  openVpn() { open('WebVPN') },
  async login() {
    if (this.data.loading) return
    if (!this.user) return toast('请填写学号')
    if (account() && account() !== this.user) return toast('请先切换至对应的教务账号')
    const id = ++this.version,
      identity = owner()
    this.setData({ loading: true, error: '' })
    try {
      const result = await signIn(this.user, this.password || this.user)
      if (id !== this.version || identity !== owner()) return
      attach(identity, result)
      this.password = ''
      this.setData({ ...bar(), login: false })
      this.load()
    } catch (e) {
      if (id === this.version) this.setData({ error: (e as Error).message, vpnError:(e as Error).message.includes('WebVPN'), loading: false })
    }
  },
  tab(e: Tap) {
    const current = +e.currentTarget.dataset.i
    if (this.data.current === current) return
    this.setData({ current, word: this.queries[current] })
    this.load()
  },
  filter(e: Tap) {
    if (this.data.state === +e.currentTarget.dataset.i) return
    this.setData({ state: +e.currentTarget.dataset.i })
    this.load()
  },
  search(e: Input) {
    this.queries[this.data.current] = e.detail.value
    this.setData({ word: e.detail.value })
    this.apply()
  },
  reset() {
    this.queries[this.data.current] = ''
    this.setData({ word: '' })
    this.apply()
  },
  displayRows(items: Item[], pane: number, word: string) {
    const q = word.trim().toLowerCase()
    const rows = items
      .filter((i) =>
        [i.title, i.category, i.subtitle, i.fields[1] == null ? undefined : i.fields[1][1]]
          .join(' ')
          .toLowerCase()
          .includes(q),
      )
      .map((i) => {
        const required = pane === 0 ? Number(i.subtitle.split(' ')[1]) : 0
        return {
          ...i,
          icon: activityIcon(i.category, pane === 0),
          required,
          met: i.score >= required,
        }
      })
    if (pane === 0) rows.sort((a, b) => Number(a.met) - Number(b.met))
    return rows
  },
  apply() {
    const { current, word } = this.data
    const rows = this.displayRows(this.items, current, word)
    this.setData({
      list: rows,
      ['previews.' + current]: rows.slice(0, 24),
      previewWords: this.queries.slice(),
    })
  },
  async prepareNeighbor(pane: number, version: number) {
    if (pane < 0 || pane >= tabs.length || this.data.previews[pane]) return
    try {
      const items = await activityList(demo(), pane, this.data.state, 1)
      if (this.version !== version || this.data.login) return
      const preview = this.displayRows(items, pane, this.queries[pane])
      this.setData({ ['previews.' + pane]: preview.slice(0, 24) })
    } catch {
      // Only the active tab reports request failures.
    }
  },
  more(e?: Tap) {
    if (
      e &&
      e.currentTarget.dataset.pane != null &&
      +e.currentTarget.dataset.pane !== this.data.current
    )
      return
    if (this.data.hasMore && !this.data.loading && !this.data.detail) this.load(true)
  },
  async pull() {
    if (this.data.loading || this.data.pulling || this.data.detail || this.data.login) return
    this.setData({ pulling: true })
    try {
      await this.load(false, true)
    } finally {
      this.setData({ pulling: false })
    }
  },
  async load(append = false, refreshing = false) {
    const id = ++this.version,
      page = append ? this.page + 1 : 1
    if (!append && !refreshing) {
      this.items = []
      this.setData({ list: [], hasMore: false })
    }
    const { current, state } = this.data
    const login = !demo() && !connected(owner())
    this.setData({ loading: !login, error: '', login })
    if (!append) hideSync(this)
    if (login) {
      this.setData({ previews: {} })
      return
    }
    const previous = !demo() && !append && activitySnapshot(owner(), current, state)
    if (previous && !refreshing) {
      this.items = previous.items
      this.apply()
      showSync(this, previous.time, true)
    }
    try {
      const items = await activityList(demo(), current, state, page)
      if (id !== this.version) return
      if (!append && current !== 1) {
        const saved = !demo() && activitySnapshot(owner(), current, state)
        if (saved) showSync(this, saved.time, false)
        else if (demo()) showSync(this, Date.now(), false)
      }
      this.page = page
      this.items = append ? this.items.concat(items) : items
      this.setData({ hasMore: (current === 1 || current === 3) && items.length === 20 })
      this.apply()
      this.prepareNeighbor(current - 1, id)
      this.prepareNeighbor(current + 1, id)
    } catch (e) {
      if (id === this.version) {
        if (previous && connected(owner())) showSync(this, previous.time, false)
        else hideSync(this)
        this.setData({ error: (e as Error).message, login: !demo() && !connected(owner()) })
      }
    } finally {
      if (id === this.version) this.setData({ loading: false })
    }
  },
  choose(e: Tap) {
    const entry = this.data.list[+e.currentTarget.dataset.i]
    if (!entry) return
    if (this.data.current) this.show(entry)
    else {
      this.setData({ current: 2, word: entry.category })
      this.load()
    }
  },
  async show(item: Item) {
    const id = ++this.version
    this.setData({
      ...bar(item.id ? '活动详情' : '获取记录'),
      detail: item,
      loading: !!item.id,
      error: '',
    })
    enterLayer(this, '.activityDetail', 'content')
    if (!item.id) return
    try {
      const fields = item.fields.concat(await eventFields(item.id, demo()))
      if (id === this.version) this.setData({ detail: { ...item, fields } })
    } catch (e) {
      if (id === this.version) this.setData({ error: (e as Error).message })
    } finally {
      if (id === this.version) this.setData({ loading: false })
    }
  },
})
