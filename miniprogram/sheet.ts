// Material 3 SheetDefaults, in logical pixels and pixels per millisecond.
const distanceThreshold = 56
const velocityThreshold = 0.125
const slop = 8
type Host = {
  data: Record<string, any>
  setData(patch: Record<string, unknown>, done?: () => void): void
  createSelectorQuery(): WechatMiniprogram.SelectorQuery
  back(origin?: unknown): void
}
type Drag = {
  key: unknown
  x: number
  y: number
  last: number
  time: number
  velocity: number
  offset: number
  list: boolean
  waiting: boolean
  scroll: number
  active: boolean
  timer?: number
}
const drags = new WeakMap<Host, Drag>()
export const sheetData = { sheetStyle: '', sheetDragging: false }

function layer(d: Host['data']) {
  if (d.prompt || d.schoolMenu || d.languageMenu || d.busy) return
  return d.otpForm || d.sheet || d.details
}
function reset(host: Host) {
  const g = drags.get(host)
  if (g && g.timer) clearTimeout(g.timer)
  drags.delete(host)
  if (host.data.sheetStyle) host.setData(sheetData)
}
function move(host: Host, g: Drag) {
  if (g.waiting || g.timer) return
  if (g.key !== layer(host.data)) return reset(host)
  if (!g.active) {
    if (g.scroll > 0.5 || g.last - g.y <= slop) return
    g.active = true
  }
  const offset = Math.max(0, g.last - g.y - slop)
  if (offset === g.offset) return
  g.offset = offset
  host.setData({
    ...(!host.data.sheetDragging ? { sheetDragging: true } : {}),
    sheetStyle: 'transition:none;transform:translateY(' + offset + 'px)',
  })
}
export const sheetActions = {
  sheetStart(this: Host, e: WechatMiniprogram.TouchEvent) {
    const old = drags.get(this)
    if (old && old.timer) return
    reset(this)
    const key = layer(this.data)
    if (
      !key ||
      e.touches.length !== 1 ||
      e.currentTarget.dataset.dialog ||
      (e.mark && e.mark.control)
    )
      return
    const { clientX: x, clientY: y } = e.touches[0]
    const id = e.mark && e.mark.sheetlist
    const g: Drag = {
      key,
      x,
      y,
      last: y,
      time: e.timeStamp,
      velocity: 0,
      offset: 0,
      list: !!id,
      waiting: !!id,
      scroll: 0,
      active: false,
    }
    drags.set(this, g)
    if (!id) return
    this.createSelectorQuery()
      .select('#' + id)
      .fields({ scrollOffset: true }, (r) => {
        if (drags.get(this) !== g || !g.waiting) return
        if (!r || !Number.isFinite(r.scrollTop)) return reset(this)
        g.waiting = false
        g.scroll = r.scrollTop
        move(this, g)
      })
      .exec()
  },
  sheetScroll(this: Host, e: WechatMiniprogram.ScrollViewScroll) {
    const g = drags.get(this)
    if (!g || !g.list || g.active) return
    const top = e.detail.scrollTop
    // Start a fresh drag when the nested list reaches its first row.
    if (top > 0.5 || g.scroll > 0.5) {
      g.y = g.last
      g.velocity = 0
    }
    g.scroll = top
    g.waiting = false
  },
  sheetMove(this: Host, e: WechatMiniprogram.TouchEvent) {
    const g = drags.get(this)
    if (!g || g.timer) return
    if (e.touches.length !== 1) return reset(this)
    const { clientX: x, clientY: y } = e.touches[0]
    if (!g.active && Math.abs(x - g.x) > Math.max(slop, Math.abs(y - g.y))) return reset(this)
    const elapsed = e.timeStamp - g.time
    if (elapsed > 0) g.velocity = (y - g.last) / elapsed
    g.time = e.timeStamp
    g.last = y
    move(this, g)
  },
  sheetEnd(this: Host, e: WechatMiniprogram.TouchEvent) {
    const g = drags.get(this)
    if (!g || g.timer) return
    if (!g.active || g.key !== layer(this.data)) return reset(this)
    const speed = e.timeStamp - g.time < 100 ? g.velocity : 0
    const dismiss = Math.abs(speed) >= velocityThreshold ? speed > 0 : g.offset >= distanceThreshold
    if (!dismiss || !g.offset) return reset(this)
    this.setData({ sheetStyle: 'transition:transform 180ms ease-in;transform:translateY(100%)' })
    g.timer = setTimeout(() => {
      if (drags.get(this) !== g) return
      reset(this)
      if (g.key === layer(this.data)) this.back('native')
    }, 185)
  },
  sheetCancel(this: Host) {
    reset(this)
  },
}
