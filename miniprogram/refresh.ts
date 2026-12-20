type PullDisc = { movePull(offset: number): void }
type Host = {
  selectComponent?(selector: string): unknown
  data: Record<string, any>
  createSelectorQuery(): WechatMiniprogram.SelectorQuery
  setData(values: Record<string, unknown>, done?: () => void): void
  pull(): Promise<void>
}
type Gesture = {
  x: number
  y: number
  fieldIndex?: number
  selector: string
  distance: number
  progress: number
  atTop?: boolean
  checking?: boolean
  released?: boolean
  active?: boolean
  lastOffset?: number
  disc?: PullDisc
  timer?: number
}
const gestures = new WeakMap<object, Gesture>()
// Compose consumes touch slop once before nested scrolling begins. Use
// logical pixels for the mini program's existing drag recognition distance.
const touchSlop = 8
const threshold = 80
const dragMultiplier = 0.5
export function pullFraction(dy: number) {
  const progress = (Math.max(0, dy) * dragMultiplier) / threshold
  if (progress <= 1) return progress
  const extra = Math.min(progress - 1, 2)
  return 1 + extra - (extra * extra) / 4
}
export function disposeRefresh(host: Host) {
  const g = gestures.get(host)
  if (g && g.timer) clearTimeout(g.timer)
  gestures.delete(host)
}
function hide(host: Host, g: Gesture) {
  if (gestures.get(host) !== g) return
  g.released = true
  if (!g.active) return disposeRefresh(host)
  host.setData({ pullOffset: 0, pullMoving: false })
  g.timer = setTimeout(() => {
    if (gestures.get(host) !== g) return
    host.setData({ pullVisible: false, pullRunning: false })
    disposeRefresh(host)
  }, 190)
}
function paint(host: Host, g: Gesture) {
  if (gestures.get(host) !== g || !g.atTop) return
  if (
    host.data.fieldIndex !== g.fieldIndex ||
    host.data.panDrag ||
    host.data.sheet ||
    host.data.prompt
  )
    return hide(host, g)
  const pullOffset = g.progress * threshold
  if (!g.active) {
    g.active = true
    g.lastOffset = pullOffset
    host.setData({ pullVisible: true, pullMoving: true, pullOffset }, () => {
      // Input can arrive before the new component is selectable.
      if (gestures.get(host) === g && !g.released) paint(host, g)
    })
  } else if (!g.released && g.lastOffset !== pullOffset) {
    if (!g.disc && host.selectComponent) {
      const disc = host.selectComponent('#pullDisc') as PullDisc | null
      if (!disc || typeof disc.movePull !== 'function') return
      g.disc = disc
    }
    g.lastOffset = pullOffset
    if (g.disc) g.disc.movePull(pullOffset)
    else host.setData({ pullOffset })
  }
  if (g.released) finish(host, g)
}
function finish(host: Host, g: Gesture) {
  if (g.distance * dragMultiplier <= threshold || !g.active) return hide(host, g)
  host.setData({ pullRunning: true, pullOffset: threshold, pullMoving: false })
  Promise.all([host.pull(), new Promise((resolve) => setTimeout(resolve, 400))]).then(
    () => hide(host, g),
    () => hide(host, g),
  )
}
export function trackingPull(host: object) {
  const g = gestures.get(host)
  // Ignore late native change events during the return animation too.
  return !!(g && g.checking)
}
function updatePull(
  host: Host,
  g: Gesture,
  point: { clientX: number; clientY: number },
) {
  const dy = point.clientY - g.y,
    dx = point.clientX - g.x
  if (!g.checking) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) <= touchSlop) return
    if (dy < 1.3 * Math.abs(dx)) return hide(host, g)
  }
  // Compose consumes vertical deltas. Once the indicator is hidden, upward
  // motion must not build a negative distance to repay on the next pull.
  g.distance = Math.max(0, g.distance + dy - (g.checking ? 0 : touchSlop))
  g.y = point.clientY
  g.progress = pullFraction(g.distance)
  if (g.checking) return paint(host, g)
  // Don't reserve space or move the list. Query only when a vertical pull starts.
  g.checking = true

  host
    .createSelectorQuery()
    .select(g.selector)
    .fields({ scrollOffset: true }, (r) => {
      if (gestures.get(host) !== g) return
      if (!r || !Number.isFinite(r.scrollTop) || r.scrollTop > 0.5) return hide(host, g)
      g.atTop = true
      paint(host, g)
    })
    .exec()
}
export const refreshActions = {
  // Stop move events above the refresh target, before they reach swiper.
  blockSwipe() {},
  pullStart(this: Host, e: WechatMiniprogram.TouchEvent) {
    if (this.data.pullRunning || this.data.pulling || this.data.alertRefresh) return
    disposeRefresh(this)
    if (this.data.pullVisible) this.setData({ pullVisible: false, pullMoving: false })
    if (!e.currentTarget.dataset.refresh || e.touches.length !== 1) return
    const { clientX: x, clientY: y } = e.touches[0]
    gestures.set(this, {
      x,
      y,
      fieldIndex: this.data.fieldIndex,
      selector: '#' + (e.currentTarget.dataset.scrollId || e.currentTarget.id),
      distance: 0,
      progress: 0,
    })
  },
  pullMove(this: Host, e: WechatMiniprogram.TouchEvent) {
    const g = gestures.get(this)
    if (!g || g.released) return
    if (e.touches.length !== 1 || this.data.panDrag) return hide(this, g)
    updatePull(this, g, e.touches[0])
  },
  pullEnd(this: Host, e?: WechatMiniprogram.TouchEvent) {
    const g = gestures.get(this)
    if (!g || g.released) return
    // A fast swipe can cross the threshold between the last move and lift.
    if (e && e.changedTouches && e.changedTouches.length === 1) {
      updatePull(this, g, e.changedTouches[0])
      if (g.released || gestures.get(this) !== g) return
    }
    g.released = true
    if (!g.checking || g.atTop) finish(this, g)
  },
  pullCancel(this: Host) {
    const g = gestures.get(this)
    if (g && !g.released) {
      g.released = true
      hide(this, g)
    }
  },
}
