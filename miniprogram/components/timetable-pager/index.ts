type Drag = {
  x: number
  y: number
  lastX: number
  time: number
  velocity: number
  horizontal: boolean
}
const gestures = new WeakMap<object, Drag>()

// No native horizontal recognizer here. Once a vertical drag wins, even
// changing scroll-y on the nested timetable cannot hand it to the pager.
Component({
  options: { virtualHost: true },
  properties: {
    current: {
      type: Number,
      value: 0,
      observer(next: number, old: number) {
        gestures.delete(this)
        this.setData({ dragging: false, dx: 0, animate: Math.abs(next - old) === 1 })
      },
    },
    width: Number,
    count: Number,
    locked: Boolean,
  },
  data: { dx: 0, dragging: false, animate: false },
  methods: {
    begin(e: WechatMiniprogram.TouchEvent) {
      this.cancel()
      if (this.data.locked || e.touches.length !== 1) return
      const { clientX: x, clientY: y } = e.touches[0]
      gestures.set(this, { x, y, lastX: x, time: e.timeStamp, velocity: 0, horizontal: false })
    },
    move(e: WechatMiniprogram.TouchEvent) {
      const g = gestures.get(this)
      if (!g) return
      const { width, current, count, locked } = this.data
      if (locked || e.touches.length !== 1 || !width) return this.cancel()
      const { clientX: x, clientY: y } = e.touches[0]
      const dx = x - g.x
      if (!g.horizontal) {
        const dy = Math.abs(y - g.y)
        if (Math.max(Math.abs(dx), dy) < 8) return
        if (Math.abs(dx) <= dy * 1.25) return this.cancel()
        g.horizontal = true
      }
      const elapsed = e.timeStamp - g.time
      if (elapsed > 0) g.velocity = (x - g.lastX) / elapsed
      g.time = e.timeStamp
      g.lastX = x
      const edge = (current === 0 && dx > 0) || (current === count - 1 && dx < 0)
      const distance = Math.min(Math.abs(dx), width)
      const shift = edge ? distance * 0.15 : distance
      this.setData({ dragging: true, dx: dx < 0 ? -shift : shift })
    },
    end(e: WechatMiniprogram.TouchEvent) {
      const g = gestures.get(this)
      if (!g || !g.horizontal || this.data.locked) return this.cancel()
      gestures.delete(this)
      const { dx, width, count, current } = this.data
      const fast = e.timeStamp - g.time < 100 && Math.abs(g.velocity) > 0.5 && g.velocity * dx > 0
      const next = current + (dx < 0 ? 1 : -1)
      if (next < 0 || next >= count || Math.abs(dx) < (fast ? 18 : width * 0.35))
        return this.cancel()
      // The current observer settles the track in the same update as the new date.
      this.triggerEvent('change', { current: next, source: 'touch' })
      // A pull or a sheet can reject the swipe before the page index changes.
      // Never leave the drag translation applied when no observer will run.
      if (this.data.dragging) this.cancel()
    },
    cancel() {
      gestures.delete(this)
      if (this.data.dragging) this.setData({ dx: 0, dragging: false, animate: true })
    },
  },
})
