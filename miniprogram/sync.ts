// The caption belongs to the header. Mount it collapsed before starting the native
// transition, and retain its contents until the exit transition has finished.
type SyncHost = {
  data: { syncText: string; syncVisible: boolean }
  setData: (patch: { syncText?: string; syncVisible?: boolean }, done?: () => void) => void
}
type Stamp = { time: number; since: number; enter: number; exit: number }
const stamps = new WeakMap<SyncHost, Stamp>()

export function hideSync(page: SyncHost) {
  const stamp = stamps.get(page)
  if (stamp) {
    clearTimeout(stamp.enter)
    clearTimeout(stamp.exit)
  }
  stamps.delete(page)
  if (page.data.syncText) page.setData({ syncText: '', syncVisible: false })
}

export function showSync(page: SyncHost, millis: number, updating: boolean, caption?: string) {
  const date = new Date(millis)
  if (!(millis > 0) || !Number.isFinite(date.getTime())) return hideSync(page)
  const old = stamps.get(page)
  if (old) {
    clearTimeout(old.enter)
    clearTimeout(old.exit)
  }
  const stamp = {
    time: millis,
    since: old && old.time === millis ? old.since : Date.now(),
    enter: 0,
    exit: 0,
  }
  stamps.set(page, stamp)
  const day = date.getFullYear() + '年' + (date.getMonth() + 1) + '月' + date.getDate() + '日'
  const syncText = caption || '本地记录 · 上次同步 ' + day + ' ' + date.toTimeString().slice(0, 5) +
    (updating ? ' · 正在更新' : '')
  // Start the minimum display time when the label can actually be seen.
  // A long first render must not use up the timeout before the enter frame.
  const reveal = () => {
    if (stamps.get(page) !== stamp) return
    if (!page.data.syncVisible) {
      stamp.since = Date.now()
      page.setData({ syncVisible: true })
    }
    if (updating) return
    stamp.exit = setTimeout(() => {
      if (stamps.get(page) !== stamp) return
      page.setData({ syncVisible: false })
      stamp.exit = setTimeout(() => hideSync(page), 210)
    }, Math.max(0, stamp.since + 2000 - Date.now()))
  }
  page.setData({ syncText }, () => {
    if (stamps.get(page) !== stamp) return
    if (page.data.syncVisible) reveal()
    else stamp.enter = setTimeout(reveal, 16)
  })
}
