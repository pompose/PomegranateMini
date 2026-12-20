import { drawIndicator, indicatorSvg } from './shape'
const dragTargets = new WeakMap<object, number>()
const active = new WeakMap<object, () => void>()
const api = wx as typeof wx & { getDeviceInfo?: () => { platform: string } }
const simulator =
  (api.getDeviceInfo ? api.getDeviceInfo() : wx.getSystemInfoSync()).platform === 'devtools'
Component({
  data: { simulator, svg: '', dragOffset: -1 },
  properties: {
    progress: { type: Number, value: -1 },
    disc: Boolean,
    tracking: Boolean,
    running: Boolean,
    container: String,
    offset: Number,
    size: { type: Number, value: 48 },
    color: { type: String, value: '#4058bd' },
  },
  lifetimes: {
    ready() {
      this.startAnimation()
    },
    detached() {
      this.stopAnimation()
    },
  },
  pageLifetimes: {
    hide() {
      this.stopAnimation()
    },
    show() {
      this.startAnimation()
    },
  },
  methods: {
    movePull(offset: number) {
      dragTargets.set(this, offset)
    },
    stopAnimation() {
      const stop = active.get(this)
      if (stop) stop()
      active.delete(this)
    },
    startAnimation() {
      if (active.has(this)) return
      // Keep the same canvas across dragging, overshoot and release. Read the
      // latest input once per display frame, even if multiple moves arrived.
      let start = Date.now()
      let last = -1
      let previousColor = ''
      let position = -1
      let sampledAt = start
      let lastTarget = -1
      let destination = -1
      let from = 0
      let since = 0
      let previousContainer = ''
      const sample = (paint: (elapsed: number, color: string, pull?: number) => void) => {
        const { color, disc, tracking, running, offset } = this.data
        const now = Date.now()
        let progress = this.data.progress
        const previous = position
        if (disc) {
          // The phone paints the disc and its glyph in the same canvas frame.
          // DevTools uses the SVG fallback and its CSS release transition.
          const target = tracking ? dragTargets.get(this) : undefined
          if (tracking || simulator || position < 0) {
            const next = target == null ? offset : target
            const elapsed = Math.max(1, now - sampledAt)
            sampledAt = now
            // The ten lobes repeat every 36 degrees. A sparse touch stream can
            // appear to reverse the rotation when a frame skips half a lobe.
            // Resample on the display clock, keeping position, angle and morph
            // on the same fraction. Never queue old frames across a reversal.
            // The fully morphed shape must agree with the release threshold,
            // even if the user reverses direction on the crossing frame.
            if (tracking && position >= 0 && Math.abs(next - position) > 0.25) {
              const gap = next - position
              const reversed = (next - lastTarget) * gap < 0
              const residual = Math.min(7, Math.abs(gap) * Math.exp(-elapsed / 14))
              const sampled = reversed ? position : next - Math.sign(gap) * residual
              position = next > 80 ? Math.max(80, sampled) : Math.min(80, sampled)
            } else position = next
            lastTarget = next
            destination = position
          } else if (position !== offset) {
            if (destination !== offset) {
              from = position
              since = now
              destination = offset
            }
            const remaining = Math.max(0, 1 - (now - since) / 180)
            position = offset + (from - offset) * remaining ** 3
          }
          progress = running ? -1 : position / 80
        }
        if (
          progress >= 0 &&
          progress === last &&
          previous === position &&
          color === previousColor &&
          previousContainer === this.data.container
        )
          return
        previousContainer = this.data.container
        if (progress < 0 && last >= 0) start = now
        last = progress
        previousColor = color
        paint(now - start, color, progress < 0 ? undefined : progress)
      }
      if (simulator) {
        const render = () =>
          sample((elapsed, color, pull) =>
            this.setData({ svg: indicatorSvg(elapsed, color, pull), dragOffset: position }),
          )
        render()
        const id = setInterval(render, this.data.disc ? 16 : 25)
        active.set(this, () => clearInterval(id))
        return
      }
      let stopped = false
      active.set(this, () => {
        stopped = true
      })
      this.createSelectorQuery()
        .select('#shape')
        .node((result) => {
          if (stopped || !result || !result.node) return
          const canvas = result.node as WechatMiniprogram.Canvas
          const ctx = canvas.getContext('2d')
          const side = this.data.size * 3
          canvas.width = side
          canvas.height = this.data.disc ? 160 * 3 : side
          start = Date.now()
          const paint = (elapsed: number, color: string, pull?: number) =>
            drawIndicator(
              ctx,
              side,
              elapsed,
              color,
              pull,
              this.data.disc ? position : undefined,
              this.data.container,
            )
          let frame = 0
          const render = () => {
            if (stopped) return
            sample(paint)
            frame = canvas.requestAnimationFrame(render)
          }
          active.set(this, () => {
            stopped = true
            canvas.cancelAnimationFrame(frame)
          })
          render()
        })
        .exec()
    },
  },
})
