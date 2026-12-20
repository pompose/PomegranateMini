import { semester } from './calendar'
import { demo, owner, languageIndex } from './state'
import { campusTime, readings, Reading, roomCode, shiftDay, usage, validDay } from './electricity'

export const defaults = {
  low: false, threshold: 20, daily: false, weekly: false, monthly: false,
  refresh: '10:05', report: '10:05',
}
export type Options = typeof defaults
export type Report = 'daily' | 'weekly' | 'monthly'
export type Notice = { kind: Report | 'low'; from: string; to: string; value: string; average: string }
export type Room = { code: string; options: Options; notices: Notice[]; checked: string; attempt: number; attemptedAt: number }
const storageKey = () => 'electricity:' + owner() + ':rooms'
export const holidays = () => wx.getStorageSync('electricity:holidays') !== false
export function newRoom(code: string): Room {
  return { code, options: { ...defaults }, notices: [], checked: '', attempt: 0, attemptedAt: 0 }
}
export function rooms(): Room[] {
  const saved = wx.getStorageSync(storageKey())
  if (!Array.isArray(saved)) return demo() ? [newRoom('14607')] : []
  return saved.filter(r => r && r.code && roomCode('', r.code) === r.code && r.options && Array.isArray(r.notices))
}
export function saveRooms(next: Room[]) {
  wx.setStorageSync(storageKey(), next)
}
export function active(o: Options) {
  return o.low || o.daily || o.weekly || o.monthly
}
export function paused(today: string) {
  if (holidays()) return false
  const d = new Date(today + 'T12:00:00')
  const ranges = [-1, 0, 1].map(i => wx.getStorageSync('dates:' + owner() + ':' + semester(d, i)))
  return ranges.some((a, i) => {
    const b = ranges[i + 1]
    return a && b && validDay(a.first) && validDay(a.last) && validDay(b.first) && validDay(b.last) &&
      a.first < a.last && a.last < today && today < b.first && b.first < b.last
  })
}
export function periods(today: string) {
  const yesterday = shiftDay(today, -1)
  const monday = shiftDay(today, -((new Date(today).getUTCDay() + 6) % 7))
  const lastMonth = shiftDay(today.slice(0, 8) + '01', -1)
  return {
    daily: { from: yesterday, to: yesterday },
    weekly: { from: shiftDay(monday, -7), to: shiftDay(monday, -1) },
    monthly: { from: lastMonth.slice(0, 8) + '01', to: lastMonth },
  }
}
const kinds: Report[] = ['daily', 'weekly', 'monthly']
function dueReports(room: Room, today: string, time: string) {
  const ranges = periods(today)
  return kinds.filter(k => room.options[k] && time >= room.options.report &&
    !room.notices.some(n => n.kind === k && n.to === ranges[k].to))
}
export function evaluate(room: Room, rows: Reading[], today: string, time: string) {
  const latest = rows[rows.length - 1]
  const notices = room.notices.filter(n => room.options[n.kind])
  const added: Notice[] = []
  const opt = room.options
  if (!latest || latest.day !== today) return { notices, added, complete: false }
  const low = opt.low && latest.remaining !== '' && +latest.remaining < opt.threshold
  if (low && !notices.some(n => n.kind === 'low'))
    added.push({ kind: 'low', from: today, to: today, value: latest.remaining, average: '' })
  const ranges = periods(today)
  let complete = !opt.low || latest.remaining !== ''
  for (const kind of dueReports(room, today, time)) {
    const period = ranges[kind]
    const result = usage(rows, period)
    if (result.known !== result.bars.length) {
      complete = false
      continue
    }
    added.push({ kind, ...period, value: result.total, average: result.average })
  }
  const keep = notices.filter(n => n.kind === 'low' ? low || !latest.remaining : !added.some(a => a.kind === n.kind))
  return { notices: [...added, ...keep], added, complete }
}
function minutes(time: string) {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
}
export function nextCheck(room: Room, today: string, time: string) {
  if (!active(room.options) || time < room.options.refresh) return 0
  const date = today + '/' + room.options.refresh
  if (room.checked === date && !dueReports(room, today, time).length) return 0
  const elapsed = minutes(time) - minutes(room.options.refresh)
  const attempt = [0, 10, 25, 60].filter(offset => elapsed >= offset).length
  const last = room.checked === date + '/retry' ? room.attempt : 0
  return attempt > last ? attempt : 0
}

let timer = 0
let foreground = false
let running = false
export function watchMeters(visible: boolean) {
  foreground = visible
  clearInterval(timer)
  if (!visible) return
  void pollMeters(true)
  timer = setInterval(() => void pollMeters(), 60000)
}

// No background service. Recheck the identity and saved settings after each asynchronous query.
export async function pollMeters(resumed = false) {
  if (!foreground || running) return
  running = true
  try {
    const { today, time } = campusTime()
    const id = owner()
    const due = rooms().filter(r => nextCheck(r, today, time) ||
      (resumed && active(r.options) && time >= r.options.refresh && r.checked.endsWith('/retry') &&
        Date.now() - r.attemptedAt >= 10 * 60000))
    if (!due.length || paused(today)) return
    const messages: string[] = []
    for (const room of due) {
      if (!foreground || id !== owner()) return
      const ranges = periods(today)
      const first = dueReports(room, today, time).map(k => ranges[k].from).sort()[0]
      let rows: Reading[] = []
      try {
        rows = await readings(room.code, { from: first ? shiftDay(first, -1) : today, to: today }, demo())
      } catch {
        // Network failures share the same bounded retry schedule as delayed meter readings.
      }
      if (!foreground || id !== owner() || paused(today) || campusTime().today !== today) return
      const list = rooms()
      const current = list.find(r => r.code === room.code)
      if (!current || JSON.stringify(current.options) !== JSON.stringify(room.options)) continue
      const result = evaluate(current, rows, today, time)
      current.attempt = nextCheck(current, today, time) || current.attempt
      current.attemptedAt = Date.now()
      current.checked = today + '/' + current.options.refresh + (result.complete ? '' : '/retry')
      current.notices = result.notices
      saveRooms(list)
      const label = Number(room.code.slice(0, 2)) + '-' + room.code.slice(2)
      const lang = languageIndex()
      for (const n of result.added) {
        const title = { low: ['剩余', '剩餘', 'Left'], daily: ['昨天用电', '昨天用電', 'Yesterday'],
          weekly: ['上周用电', '上週用電', 'Last week'], monthly: ['上月用电', '上月用電', 'Last month'] }[n.kind][lang]
        messages.push(label + ' ' + title + ' ' + n.value + (lang === 2 ? ' kWh' : ' 度'))
      }
      const page = getCurrentPages().slice(-1)[0] as { meterUpdated?: (code: string, rows: Reading[]) => void }
      if (page && page.meterUpdated) page.meterUpdated(current.code, rows)
    }
    if (messages.length && foreground && id === owner())
      wx.showToast({ title: messages.length === 1 ? messages[0] : messages.length + [' 条用电提醒', ' 條用電提醒', ' electricity alerts'][languageIndex()],
        icon: 'none', duration: 3500 })
  } catch (error) {
    console.warn('用电提醒本次检查未完成', (error as Error).message)
  } finally {
    running = false
  }
}
