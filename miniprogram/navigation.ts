export type Action = { label: string; icon: string }
// Keep the title, navigation icon and every tap target to the left of WeChat's menu.
export function toolbar(title: string, actions: Action[], width: number, demo: boolean) {
  const titleUnits = Array.from(title).reduce((v, c) => v + (/[ -~]/.test(c) ? 0.65 : 1), 0)
  // First reclaim the extra back-button gutter. Keep leading actions visible
  // and put only the remaining actions in the overflow menu.
  const fit = Math.max(1, Math.floor((width - 48 - titleUnits * 22 - 4) / 40))
  const keep = actions.length > fit ? fit - 1 : actions.length
  const overflow = actions.slice(keep)
  const shown = actions.slice(0, keep)
  if (overflow.length) shown.push({ label: '更多', icon: 'MoreVert' })
  const compact = width < 60 + shown.length * 40 + titleUnits * 22 + 4
  const remaining = width - (compact ? 48 : 60) - shown.length * 40
  const size = Math.max(14, Math.min(22, Math.floor((remaining - 4) / Math.max(1, titleUnits))))
  return { compact, actions: shown, overflow, size, badge: demo && remaining - size * titleUnits >= 50 }
}

// Share the space left of the capsule continuously. The week number always
// has room for two digits, so stepping from week 9 to 10 keeps buttons still.
export function timetableToolbar(room: number) {
  const blend = (from: number, to: number) =>
    Math.min(1, Math.max(0, (room - from) / (to - from)))
  const compact = blend(210, 244)
  const wide = blend(244, 284)
  const titleWidth = 62 + 8 * compact + 12 * wide
  const toggleWidth = 54 + 10 * compact + 20 * wide
  // Reserve 2px on both edges and a flexible gap between the two groups.
  const gap = 2 + 4 * compact
  const buttonWidth = Math.min(36, (room - titleWidth - toggleWidth - 4 - gap) / 3)
  return {
    titleWidth,
    toggleWidth,
    buttonWidth,
    buttonIcon: 24,
    toolbarTight: titleWidth < 68,
  }
}

// Compose shows the small FAB only while moving back toward the start.
// Equal offsets also occur on layout updates and must preserve direction.
export function towardTop(y: number, previous: number, visible: boolean) {
  return y > 0 && (y < previous || (y === previous && visible))
}

// Material confirmation dialogs shared by page controllers.
type Prompt = {
  title: string
  content: string
  confirmText?: string
  showCancel?: boolean
  success?: (result: { confirm: boolean }) => void
}
type TransitionHost = { setData: (data: { layerTransition: string }, done?: () => void) => void }
type Host = TransitionHost & {
  setData: (values: { prompt: ReturnType<typeof describe> | null }) => void
}
function describe({ title, content, confirmText, showCancel }: Prompt) {
  const destructive = /删除|退出/.test(title)
  return {
    title,
    content,
    destructive,
    confirmText:
      confirmText || (title.includes('删除') ? '删除' : title.includes('退出') ? '退出' : '确定'),
    showCancel: showCancel !== false,
  }
}
// Keep callbacks out of setData, scoped to each page instance.
const pending = new WeakMap<Host, Prompt>()
function finish(host: Host, confirm: boolean) {
  const p = pending.get(host)
  if (!p) return
  pending.delete(host)
  host.setData({ prompt: null })
  p.success && p.success({ confirm })
}
export const promptActions = {
  ask(this: Host, p: Prompt) {
    if (pending.has(this)) return
    pending.set(this, p)
    this.setData({ prompt: describe(p) })
    enterLayer(this, '.promptBox', 'dialog')
  },
  cancelPrompt(this: Host) {
    finish(this, false)
  },
  acceptPrompt(this: Host) {
    finish(this, true)
  },
  holdPrompt() {},
}
export const initialPrompt = null as ReturnType<typeof describe> | null

type FieldHost = { setData: (diff: { focusedInput: string }) => void }
export const inputActions = {
  focusField(this: FieldHost, e: WechatMiniprogram.Input) {
    this.setData({ focusedInput: e.currentTarget.dataset.focus })
  },
  blurField(this: FieldHost) {
    this.setData({ focusedInput: '' })
  },
}
// Skyline exposes animate() but throws when it is called on a page instance.
// Start in the same render batch as the content, then transition after layout.
const starts = new WeakMap<TransitionHost, number>()
export function enterLayer(
  page: TransitionHost,
  selector: string,
  kind: 'sheet' | 'dialog' | 'content' = 'sheet',
) {
  if (!wx.nextTick) return
  const token = (starts.get(page) || 0) + 1
  starts.set(page, token)
  const layerTransition = 'from-' + selector.slice(1) + '-' + kind
  page.setData({ layerTransition }, () =>
    wx.nextTick(() => {
      setTimeout(() => {
        if (starts.get(page) === token) page.setData({ layerTransition: '' })
      }, 24)
    }),
  )
}

// Keep the indicator and its labels in one coordinate system inside the scroll view.
export function tabStrip(
  labels: string[],
  bounds: { barSpace: number; capWidth: number },
  mode: 'auto' | 'scroll' | 'course' = 'auto',
) {
  const width = Math.min(560, bounds.barSpace + bounds.capWidth)
  const ink = labels.map((label) =>
    Math.max(
      24,
      Array.from(label).reduce((sum, c) => sum + (/[ -~]/.test(c) ? 8 : 14), 0),
    ),
  )
  const scroll = mode !== 'auto' || (Math.max(0, ...ink) + 32) * labels.length > width
  const sizes = ink.map((n) =>
    scroll ? Math.max(mode === 'course' ? 90 : 72, n + 32) : width / labels.length,
  )
  let left = scroll ? 16 : 0
  const content = sizes.reduce((total, n) => total + n, left * 2)
  const slots = sizes.map((size, index) => {
    const center = left + size / 2
    left += size
    return {
      size,
      offset: center - 28,
      scale: (mode === 'course' ? 24 : ink[index]) / 56,
      scroll: Math.max(0, Math.min(center - width / 2, content - width)),
    }
  })
  return { width, content, slots, scroll }
}

// Only the pressed icon advances through the polygon-to-circle frames.
// Reversing a press starts from the current outline, including on scroll cancel.
type BadgeHost = { setData: (patch: { badgeId: string | number; badgeFrame: number }) => void }
type Press = { id: string | number; frame: number; timer: number; started: number; release: number }
const motion = new WeakMap<BadgeHost, Press>()
function moveBadge(page: BadgeHost, press: Press, target: number) {
  clearTimeout(press.timer)
  const initial = press.frame,
    start = Date.now(),
    duration = Math.max(42, Math.abs(initial - target) * (target ? 15 : 21))
  const step = () => {
    const t = Math.min(1, (Date.now() - start) / duration)
    const frame = Math.round(initial + (target - initial) * (1 - Math.pow(1 - t, 2)))
    if (frame !== press.frame) {
      press.frame = frame
      page.setData({ badgeId: frame ? press.id : '', badgeFrame: frame })
    }
    if (t < 1) press.timer = setTimeout(step, 16)
    else if (!target) motion.delete(page)
  }
  step()
}
export const badgeActions = {
  pressBadge(this: BadgeHost, e: WechatMiniprogram.TouchEvent) {
    const id = e.currentTarget.dataset.badge
    const old = motion.get(this)
    if (old) {
      clearTimeout(old.timer)
      clearTimeout(old.release)
    }
    const press = {
      id,
      frame: old && old.id === id ? old.frame : 2,
      timer: 0,
      started: Date.now(),
      release: 0,
    }
    this.setData({ badgeId: id, badgeFrame: press.frame })
    motion.set(this, press)
    moveBadge(this, press, 8)
  },
  releaseBadge(this: BadgeHost) {
    const press = motion.get(this)
    if (!press) return
    clearTimeout(press.release)
    const delay = Math.max(0, 112 - (Date.now() - press.started))
    if (!delay) moveBadge(this, press, 0)
    else
      press.release = setTimeout(() => {
        if (motion.get(this) === press) moveBadge(this, press, 0)
      }, delay)
  },
  resetBadge(this: BadgeHost) {
    const press = motion.get(this)
    if (!press) return
    clearTimeout(press.timer)
    clearTimeout(press.release)
    motion.delete(this)
    this.setData({ badgeId: '', badgeFrame: 0 })
  },
}

// Resolve the actual touched instance of a repeated row without adding a
// wrapper around each gesture target. Never consume the scroll/tap event.
type Wave = {
  layer: string
  local?: string
  shiftX?: number
  shiftY?: number
  left: number
  top: number
  width: number
  height: number
  radius: number
  x: number
  y: number
  size: number
  spread: boolean
  fading: boolean
}
type WaveHost = {
  createSelectorQuery: () => WechatMiniprogram.SelectorQuery
  setData: (patch: { wave: Wave | null }, done?: () => void) => void
}
type WaveTouch = { x: number; y: number; released: boolean; started: number; wave?: Wave }
const touches = new WeakMap<WaveHost, WaveTouch>()
const stopWave = (host: WaveHost) => {
  if (!touches.has(host)) return
  touches.delete(host)
  host.setData({ wave: null })
}
function fadeWave(host: WaveHost, touch: WaveTouch) {
  touch.released = true
  if (!touch.wave || !touch.wave.spread) return
  setTimeout(
    () => {
      if (touches.get(host) !== touch || !touch.wave) return
      host.setData({ wave: { ...touch.wave, fading: true } })
      setTimeout(() => {
        if (touches.get(host) === touch) stopWave(host)
      }, 155)
    },
    Math.max(0, (touch.wave.local ? 225 : 155) - (Date.now() - touch.started)),
  )
}
export const waveActions = {
  stopWave(this: WaveHost) {
    stopWave(this)
  },
  beginWave(this: WaveHost, e: WechatMiniprogram.TouchEvent) {
    stopWave(this)
    const profile = e.mark && e.mark.profile
    // Moving surfaces own their ink and clip it to their current bounds.
    const target = profile || (e.mark && (e.mark.local || e.mark.lesson))
    const ink = typeof target === 'string' ? target + ':0:' + target : e.mark && e.mark.ink
    if (typeof ink !== 'string' || !e.touches || e.touches.length !== 1) return
    // Capture the originating layer before the async bounds query. A sheet
    // may already have opened or closed by the time its callback runs.
    const layer = (e.mark && e.mark.layer) || 'page'
    const [selector, corners, local] = ink.split(':')
    const { clientX: x, clientY: y } = e.touches[0]
    const t: WaveTouch = { x, y, released: false, started: Date.now() }
    touches.set(this, t)
    this.createSelectorQuery()
      .selectAll('.' + selector)
      .boundingClientRect((rects) => {
        if (touches.get(this) !== t) return
        const boxes = Array.isArray(rects) ? rects : [rects]
        // A tab can start scrolling between touchstart and layout measurement.
        const r = local && boxes.length === 1 ? boxes[0] : boxes
          .filter((b) => b && x >= b.left && y >= b.top && x <= b.right && y <= b.bottom)
          .pop()
        if (!r || !r.width || !r.height) return stopWave(this)
        const { left, top, width, height } = r
        const dx = Math.max(0, Math.min(width, x - left)),
          dy = Math.max(0, Math.min(height, y - top))
        const size = local
          ? Math.hypot(width, height) + 20
          : 2 * Math.hypot(Math.max(dx, width - dx), Math.max(dy, height - dy))
        t.wave = {
          layer,
          ...(local ? { local, shiftX: width / 2 - dx, shiftY: height / 2 - dy } : {}),
          left,
          top,
          width,
          height,
          radius: Math.min(Number(corners), width / 2, height / 2),
          x: dx - size / 2,
          y: dy - size / 2,
          size,
          spread: false,
          fading: false,
        }
        this.setData({ wave: t.wave }, () => {
          setTimeout(() => {
            if (touches.get(this) !== t || !t.wave) return
            t.wave.spread = true
            this.setData({ wave: t.wave })
            if (t.released) fadeWave(this, t)
          }, 16)
        })
      })
      .exec()
  },
  moveWave(this: WaveHost, e: WechatMiniprogram.TouchEvent) {
    const t = touches.get(this)
    if (!t) return
    const p = e.touches[0]
    if (!p || Math.hypot(t.x - p.clientX, t.y - p.clientY) > 9) stopWave(this)
  },
  endWave(this: WaveHost) {
    const t = touches.get(this)
    if (t) fadeWave(this, t)
  },
}

// The native back gesture consumes one page-container. Recreate it if the
// dismissed layer revealed another modal, without pushing duplicate pages.
type BackHost = {
  data: { rearmingBack?: boolean }
  setData: (v: { rearmingBack: boolean }, cb?: () => void) => void
  back: (origin: string) => void
}
export const backActions = {
  nativeBack(this: BackHost) {
    if (this.data.rearmingBack) return
    this.setData({ rearmingBack: true }, () =>
      wx.nextTick(() => this.setData({ rearmingBack: false })),
    )
    this.back('native')
  },
}
