import { trackingPull } from './refresh'
import type { Tap } from './state'
import type { tabStrip } from './navigation'

type Strip = ReturnType<typeof tabStrip>
type Host = {
  data: Record<string, any>
  selectComponent?(selector: string): unknown
  setData(data: Record<string, unknown>, done?: () => void): void
  tab?(e: Tap): void
  segment?(e: Tap): void
  selectRecord?(e: Tap): void
  selectFee?(e: Tap): void
  ruleTab?(e: Tap): void
  changeLevel?(e: Tap): void
}
type Target = {
  index: number
  count: number
  method: 'tab' | 'segment' | 'changeLevel' | 'selectRecord' | 'selectFee' | 'ruleTab'
  key?: string
  strip?: Strip
  scales?: number[]
}
function target(d: Host['data']): Target | undefined {
  if (
    d.sheet ||
    d.prompt ||
    d.detail ||
    d.details ||
    d.progress ||
    d.notice ||
    d.busy ||
    d.batch ||
    d.compare ||
    d.menuIndex >= 0 ||
    d.pulling ||
    d.focusedInput ||
    (d.selection && d.selection.length)
  )
    return
  switch (d.title) {
    case '选课系统':
      if (!d.round) return
      break
    case '第二课堂':
      if (d.login) return
      break
    case '成绩':
      return { index: Number(d.level), count: 2, method: 'changeLevel' }
    case '名称替换':
      return { index: d.ruleTarget, count: 2, method: 'ruleTab', scales: [0.5, 1] }
    case '宿舍水电':
      return { index: d.fee, count: 2, method: 'selectFee', scales: [0.5, 0.75] }
    case '紧急电话':
      return { index: d.campus, count: 2, method: 'segment', key: 'campus' }
    case '宣讲会':
      return {
        index: Number(d.offCampus),
        count: 2,
        method: 'segment',
        key: 'offCampus',
        scales: [1.25, 1.25],
      }
    case '四六级':
      return { index: d.fieldIndex, count: 2, method: 'segment', key: 'fieldIndex' }
    case '学业进度':
      return { index: d.fieldIndex, count: 2, method: 'segment', key: 'fieldIndex' }
    case '毕业审核':
      return {
        index: d.fieldIndex,
        count: 2,
        method: 'segment',
        key: 'fieldIndex',
        scales: [0.5, 0.5],
      }
    case '执行计划':
      if (d.recordIndex < 0 || d.recordLabels.length < 2) return
      return {
        index: d.recordIndex,
        count: d.recordLabels.length,
        method: 'selectRecord',
        strip: d.recordStrip,
      }
    default:
      return
  }
  return { index: d.current, count: d.tabs.length, method: 'tab', strip: d.strip }
}
// The native swiper owns all translation and snapping. Only the tab indicator
// needs to follow fractional progress. Keep its origin stable across change,
// which may arrive before the last transition event.
export const pagerData = { panDrag: false, tabPreview: -1 }
type Ink = { x: number; scale: number; scroll: number }
type Rail = {
  moveInk(frame: Ink): void
  snapInk(frame: Ink, duration: number): void
  settleInk(): void
}
type Motion = {
  origin: Target
  programmatic: boolean
  pending?: number
  snapping?: boolean
  timer?: number
  rail?: Rail
  lastX?: number
  lastDx?: number
  start?: { clientX: number; clientY: number }
  direct?: boolean
}
const motions = new WeakMap<Host, Motion>()
const fingers = new WeakSet<Host>()
export function disposePager(host: Host) {
  const motion = motions.get(host)
  if (motion && motion.timer) clearTimeout(motion.timer)
  motions.delete(host)
  fingers.delete(host)
}
function settle(host: Host, current?: number) {
  const motion = motions.get(host)
  // A native change can fire as soon as the midpoint is crossed. Loading
  // lists here, after the slide, keeps that work off the drag path.
  if (motion && motion.pending != null && !trackingPull(host)) {
    const t = target(host.data)
    if (t && t.index === motion.origin.index)
      select(host, t, current == null ? motion.pending : current)
  }
  if (motion && motion.rail) motion.rail.settleInk()
  disposePager(host)
  if (host.data.panDrag || host.data.tabPreview >= 0) host.setData(pagerData)
}
// An interrupted snap may omit animationfinish. Arm the fallback only after
// release, never on every transition or while the user is holding a page.
function watchEnd(host: Host, motion: Motion) {
  if (motion.timer) clearTimeout(motion.timer)
  motion.timer = setTimeout(() => {
    if (motions.get(host) === motion) settle(host)
  }, 420)
}
function track(host: Host, origin: Target, programmatic: boolean) {
  const motion: Motion = { origin, programmatic }
  motions.set(host, motion)
  if (!fingers.has(host)) watchEnd(host, motion)
  return motion
}
function select(host: Host, t: Target, i: number) {
  if (!Number.isInteger(i) || i < 0 || i >= t.count || i === t.index) return
  const invoke = host[t.method]
  if (invoke) invoke.call(host, { currentTarget: { dataset: { i, k: t.key } } } as unknown as Tap)
}
function inkAt(origin: Target, width: number, position: number): Ink {
  const { strip, scales } = origin
  const start = Math.floor(position),
    end = Math.ceil(position)
  const blend = (a: number, b: number) => a + (b - a) * (position - start)
  const a = strip && strip.slots[start],
    b = strip && strip.slots[end]
  const x = a && b ? blend(a.offset, b.offset) : (position * Math.min(width, 560)) / 2
  return {
    x,
    scale: a && b ? blend(a.scale, b.scale) : scales ? blend(scales[start], scales[end]) : 1,
    scroll: a && b ? blend(a.scroll, b.scroll) : 0,
  }
}
// After release, dx may be rebased to the new page. Animate the remaining
// distance once on the rail, independent of list rendering and late dx events.
function snap(host: Host, motion: Motion) {
  if (fingers.has(host) || motion.pending == null || motion.snapping) return
  const width = host.data.barSpace + host.data.capWidth
  if (host.data.tabPreview !== motion.pending) host.setData({ tabPreview: motion.pending })
  if (!motion.rail || motion.lastDx == null || !(width > 0)) return
  motion.snapping = true
  const remaining = Math.abs(motion.pending - motion.origin.index - motion.lastDx / width)
  const duration = Math.max(60, Math.min(260, Math.round(260 * remaining)))
  motion.rail.snapInk(inkAt(motion.origin, width, motion.pending), duration)
}
function follow(host: Host, motion: Motion, dx: number) {
  const width = host.data.barSpace + host.data.capWidth
  if (!(width > 0) || !Number.isFinite(dx) || trackingPull(host)) return
  if (motion.lastX == null && Math.abs(dx) < 8) return
  const { index, count } = motion.origin
  const position = Math.max(0, Math.min(count - 1, index + Math.max(-1, Math.min(1, dx / width))))
  const frame = inkAt(motion.origin, width, position)
  const x = frame.x
  if (motion.lastX != null && Math.abs(x - motion.lastX) < 0.1) return
  if (!motion.rail && host.selectComponent) {
    const rail = host.selectComponent('#pagerRail') as Rail | null
    if (rail && typeof rail.moveInk === 'function') motion.rail = rail
  }
  // Only the label color crosses the midpoint. Keep swiper.current and
  // the list data bound to the committed page until animationfinish.
  const tabPreview = Math.abs(position - index) > 0.5 ? Math.round(position) : -1
  if (!host.data.panDrag || host.data.tabPreview !== tabPreview) {
    host.setData({
      ...(!host.data.panDrag ? { panDrag: true } : {}),
      ...(host.data.tabPreview !== tabPreview ? { tabPreview } : {}),
    })
  }
  motion.lastX = x
  motion.lastDx = dx
  if (motion.rail) motion.rail.moveInk(frame)
}
export const pagerActions = {
  pagerDown(this: Host, e?: WechatMiniprogram.TouchEvent) {
    // Never reuse the origin of a previous, interrupted snap.
    if (motions.has(this)) settle(this)
    const origin = target(this.data)
    if (!origin) return
    fingers.add(this)
    const motion = track(this, origin, false)
    if (e && e.touches && e.touches.length === 1) motion.start = e.touches[0]
  },
  pagerMove(this: Host, e: WechatMiniprogram.TouchEvent) {
    const motion = motions.get(this)
    if (
      !motion ||
      trackingPull(this) ||
      !motion.start ||
      motion.snapping ||
      !fingers.has(this) ||
      e.touches.length !== 1
    )
      return
    const dx = motion.start.clientX - e.touches[0].clientX
    const dy = motion.start.clientY - e.touches[0].clientY
    if (!motion.direct && (Math.abs(dx) < 8 || Math.abs(dx) <= Math.abs(dy))) return
    motion.direct = true
    follow(this, motion, dx)
  },
  pagerUp(this: Host) {
    fingers.delete(this)
    const motion = motions.get(this)
    if (motion) {
      snap(this, motion)
      watchEnd(this, motion)
    }
  },
  pagerTransition(this: Host, e: { detail: { dx: number } }) {
    const motion = motions.get(this)
    // A transition never starts a gesture. In particular late dx values after
    // change/animationfinish must not be relative to the newly selected page.
    if (!motion || motion.programmatic || motion.snapping) return
    let dx = e.detail.dx
    if (fingers.has(this)) {
      if (motion.direct) return
      // A native-only drag may report dx relative to its new page after
      // change. Keep the coordinate system closest to the previous sample.
      if (motion.pending != null && motion.lastDx != null) {
        const width = this.data.barSpace + this.data.capWidth
        const shifted = dx + (motion.pending - motion.origin.index) * width
        if (Math.abs(shifted - motion.lastDx) < Math.abs(dx - motion.lastDx)) dx = shifted
      }
      // Some native containers consume touchmove. Accept their initial
      // transition only if it is close to the origin, not a stale full page.
      if (
        motion.start &&
        motion.lastDx == null &&
        Math.abs(dx) > (this.data.barSpace + this.data.capWidth) / 2
      )
        return
    }
    if (!fingers.has(this)) {
      // Do not switch from finger coordinates to a rebased or reversed native
      // offset at release. The final change/finish still selects the actual tab.
      if (
        motion.lastDx == null ||
        Math.abs(dx) < 1 ||
        dx * motion.lastDx < 0 ||
        Math.abs(dx - motion.lastDx) > (this.data.barSpace + this.data.capWidth) * 0.4
      )
        return
    }
    follow(this, motion, dx)
  },
  pagerChanged(this: Host, e: { detail: { current: number; source: string } }) {
    if (trackingPull(this) || e.detail.source !== 'touch') return
    const motion = motions.get(this)
    if (motion && motion.programmatic) return
    const t = target(this.data)
    const next = e.detail.current
    if (!t || !Number.isInteger(next) || next < 0 || next >= t.count) return
    if (!motion || (!fingers.has(this) && motion.lastDx == null)) {
      select(this, t, next)
      return
    }
    if (motion.pending !== next) motion.snapping = false
    motion.pending = next
    snap(this, motion)
  },
  pagerSettled(this: Host, e?: { detail: { current: number } }) {
    if (e && fingers.has(this)) return
    settle(this, e && e.detail.current)
  },
  pagerTap(this: Host, e: Tap) {
    settle(this)
    const t = target(this.data)
    const i = Number(e.currentTarget.dataset.i)
    if (t && i >= 0 && i < t.count && i !== t.index) {
      track(this, t, true)
      return select(this, t, i)
    }
    const method = e.currentTarget.dataset.handler as Target['method']
    if (!['tab', 'segment', 'changeLevel', 'ruleTab', 'selectFee', 'selectRecord'].includes(method))
      return
    const fn = this[method]
    if (fn) fn.call(this, e)
  },
}
