type Frame = { x: number; scale: number; scroll: number }
type Pending = { next?: Frame; timer: number }
const pending = new WeakMap<object, Pending>()

function cancel(rail: object) {
  const batch = pending.get(rail)
  if (batch) clearTimeout(batch.timer)
  pending.delete(rail)
}

Component({
  options: { virtualHost: true },
  properties: {
    color: String,
    strip: Object,
    current: Number,
    offset: Number,
    scale: { type: Number, value: 1 },
  },
  data: { tracking: false, snapMs: 0, x: 0, zoom: 1, scroll: 0 },
  lifetimes: {
    detached() {
      cancel(this)
    },
  },
  methods: {
    // Send the first sample immediately. Coalesce bursts without waiting for
    // a renderer acknowledgement, which may take several display frames.
    moveInk(frame: Frame) {
      const queued = pending.get(this)
      if (queued) {
        queued.next = frame
        return
      }
      const batch: Pending = { timer: 0 }
      pending.set(this, batch)
      this.setData({
        ...(this.data.tracking ? {} : { tracking: true }),
        x: frame.x,
        ...(frame.scale === this.data.zoom ? {} : { zoom: frame.scale }),
        ...(frame.scroll === this.data.scroll ? {} : { scroll: frame.scroll }),
      })
      batch.timer = setTimeout(() => {
        if (pending.get(this) !== batch) return
        pending.delete(this)
        if (batch.next) this.moveInk(batch.next)
      }, 16)
    },
    snapInk(frame: Frame, duration: number) {
      cancel(this)
      this.setData({ tracking: true, snapMs: duration, x: frame.x, zoom: frame.scale, scroll: frame.scroll })
    },
    settleInk() {
      cancel(this)
      if (this.data.tracking) this.setData({ tracking: false, snapMs: 0 })
    },
  },
})
