import { ActiveRules, defaultRules, replaceName } from './rules'
import { hours } from './fixtures'
export interface Course {
  badge?: '选' | '蹭'
  title: string
  teacher: string
  room: string
  day: number
  sections: number[]
  weeks: string
}
export const weekdays = [...'一二三四五六日']
export const colors = [
  '#f6cdd4',
  '#f3e0c9',
  '#f7dfca',
  '#d6f3c8',
  '#d6f3c8',
  '#d1cbfa',
  '#f6f1c6',
  '#ccf6df',
  '#cce1f7',
  '#e9cdf7',
]
export function semester(d = new Date(), offset = 0) {
  const md = (d.getMonth() + 1) * 100 + d.getDate()
  const half = (d.getFullYear() - (md < 720 ? 1 : 0)) * 2 + Number(md >= 120 && md < 720) + offset
  const y = Math.floor(half / 2)
  return y + '-' + (y + 1) + '-' + ((half % 2) + 1)
}
export function shift(date: Date, n: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n)
}
export function monday(date = new Date()) {
  return shift(date, -((date.getDay() + 6) % 7))
}
export function currentWeek(start: number) {
  return Math.max(0, Math.min(20, 1 + Math.round((+monday() - start) / 604800000)))
}
export function defaultStart(term: string) {
  const y = Number(term.slice(0, 4))
  return term.endsWith('1') ? +shift(monday(new Date(y, 8, 1)), 7) : +monday(new Date(y + 1, 1, 23))
}
export function active(raw: string, w: number) {
  let known = false
  const parts = (raw || '').replace(/[０-９]/g, ch => String(ch.charCodeAt(0) - 65296))
    .replace(/\s/g, '').replace(/[－–—−~～至到]/g, '-').split(/[,，、;；]/)
  for (const part of parts) {
    const text = part.replace(/(?:[\[【]\d+(?:-\d+)*[\]】]节|[(（]\d+(?:-\d+)*节[)）])$/, '')
    const m = text.match(/^[(（]?第?(\d+)(?:-第?(\d+))?周?[(（]?([单双])?周?[)）]?$/)
    if (!m) continue
    const first = +m[1], last = +(m[2] || m[1])
    if (!first || last < first) continue
    known = true
    if (w >= first && w <= last && (!m[3] || w % 2 === (m[3] === '单' ? 1 : 0))) return true
  }
  return !known
}
export function shorten(s: string, rules: ActiveRules = defaultRules, target = 0) {
  return replaceName(s, rules[target] || defaultRules[target])
}
export function slots(campus: number) {
  const h = hours[campus]
  return [0, 2, 4, 6, 8, 10].map((i) => ({
    label: i + 1 + '–' + (i + 2),
    times: campus === 0 ? h[i].concat(h[i + 1]) : [h[i][0], h[i + 1][1]],
    ranges: campus === 0 ? [h[i], h[i + 1]] : [[h[i][0], h[i + 1][1]]],
  }))
}
export function compactRoom(value: string) {
  const match = /^([\u4e00-\u9fff]+[楼樓教]|北[二三四五2345])[ 　]*(?:(?:\([A-Z]{2,4}\d{0,2}\)|（[A-Z]{2,4}\d{0,2}）)[ 　]*)?([A-Za-z]*\d.*)$/.exec(value)
  if (!match) return value
  const room = match[2].replace(/^([A-Za-z]*\d+[A-Za-z]?(?:-\d+)?)\s*[-－—]\s*[\u4e00-\u9fff].*$/, '$1')
  return match[1] + '\n' + room
}
export function layout(
  list: (Course & { original?: string; originalRoom?: string })[],
  week: number,
  campus: number,
  compact: boolean,
  hide: boolean,
  rules: ActiveRules = defaultRules,
) {
  const result = list
    .flatMap((c, id) => {
      const groups: number[][] = []
      for (const n of Array.from(new Set(c.sections)).sort((a, b) => a - b)) {
        const last = groups[groups.length - 1]
        if (last && last[last.length - 1] + 1 === n) last.push(n)
        else groups.push([n])
      }
      return groups.map((g) => {
        const from = g[0],
          to = g[g.length - 1]
        const customRoom = c.originalRoom != null && c.originalRoom !== c.room
        const fullRoom = compact && !customRoom ? shorten(c.room, rules) : c.room
        const keepRoom = customRoom || (rules[0] || defaultRules[0]).some(([source, to, type]) =>
          type !== 'builtin' && /[（(]/.test(to) && c.room.includes(source))
        return {
          ...c,
          id,
          from,
          to,
          short: compact && (c.original == null || c.original === c.title) ? shorten(c.title, rules, 1) : c.title,
          fullRoom,
          place: keepRoom ? fullRoom : compactRoom(fullRoom),
          time: hours[campus][from - 1][0] + '–' + hours[campus][to - 1][1],
          on: active(c.weeks, week),
          color: colors[id % colors.length],
          top: ((from - 1) * 100) / 12,
          height: (g.length * 100) / 12,
        }
      })
    })
    .sort((a, b) => Number(b.on) - Number(a.on))
  // Keep the active course in front, then show any uncovered periods of overlapping classes.
  const layers = result.filter((c) => c.on || !hide)
  return layers.flatMap((c, i) => {
    const day = layers.filter((x) => x.day === c.day)
    const spans: { from: number; to: number }[] = []
    for (let n = c.from; n <= c.to; n++) {
      if (layers.slice(0, i).some((x) => x.day === c.day && x.from <= n && x.to >= n)) continue
      const last = spans[spans.length - 1]
      if (last && last.to === n - 1) last.to = n
      else spans.push({ from: n, to: n })
    }
    return spans.map(({ from, to }) => {
      // Only the background extends under adjacent active periods. Hit details
      // and labels continue to describe the visible part of the back card.
      const occupied = (n: number) => day.some(x => x.on && x.from <= n && x.to >= n)
      let first = from, last = to
      if (!c.on) {
        while (first > c.from && occupied(first - 1)) first--
        while (last < c.to && occupied(last + 1)) last++
      }
      return {
        ...c, from, to, first, last,
        top: ((from - 1) * 100) / 12,
        height: ((to - from + 1) * 100) / 12,
        span: last - first + 1,
        layerTop: (first - 1) * 100 / 12,
        layerHeight: (last - first + 1) * 100 / 12,
        insetTop: (from - first) * 100 / (last - first + 1),
        insetBottom: (last - to) * 100 / (last - first + 1),
        matches: Array.from(new Set(day.filter(x => x.from <= to && x.to >= from).map(x => x.id))),
      }
    })
  })
}

export const courseDays = weekdays.map((d) => '星期' + d)
export const periods = Array.from({ length: 12 }, (_, i) => '第 ' + (i + 1) + ' 节')
export function editLesson(c?: Course) {
  return {
    course: (c == null ? undefined : c.title) || '',
    room: (c == null ? undefined : c.room) || '',
    teacher: (c == null ? undefined : c.teacher) || '',
    day: (c == null ? undefined : c.day) || 0,
    from: ((c == null ? undefined : c.sections[0]) || 1) - 1,
    to: ((c == null ? undefined : c.sections.slice(-1)[0]) || 2) - 1,
    weeks: (c == null ? undefined : c.weeks) || '1-18周',
  }
}
export function lessonFromDraft(d: ReturnType<typeof editLesson>): Course {
  const weeks = d.weeks.replace(/\s/g, '').replace(/[，、;；]/g, ',') || '1-18周'
  if (!d.course.trim()) throw Error('请输入课程名称')
  if (
    ![d.day, d.from, d.to].every(Number.isInteger) ||
    d.day < 0 ||
    d.day > 6 ||
    d.from < 0 ||
    d.to > 11 ||
    d.from > d.to
  )
    throw Error('请检查星期和节次')
  for (const part of weeks.split(',')) {
    const m = part.match(/^(\d{1,2})(?:[-~～至](\d{1,2}))?周?(?:[（(]?[单双]周?[）)]?)?$/)
    if (!m || +m[1] < 1 || +(m[2] || m[1]) > 20 || +(m[2] || m[1]) < +m[1])
      throw Error('请输入有效的周次，例如 1-8周,10-16周')
  }
  if (!Array.from({ length: 20 }, (_, i) => active(weeks, i + 1)).some(Boolean))
    throw Error('周次与单双周不匹配')
  return {
    title: d.course.trim(),
    teacher: d.teacher.trim(),
    room: d.room.trim(),
    day: d.day,
    sections: Array.from({ length: d.to - d.from + 1 }, (_, i) => d.from + i + 1),
    weeks,
  }
}

// TimetableScreen uses six two-period rows, with a smaller gap inside each row.
export function weekGrid(width: number, height: number, scale = 1) {
  const progress = Math.max(0, Math.min(1, (width - 600) / 200))
  const inset = 4 + progress * 12
  const gutter = (36 + progress * 8) * scale
  const gap = 2 + progress * 2
  const column = (width - 2 * inset - gutter) / 7
  const row = (height - 12 - 5 * 8) / 6
  return { inset, gutter, gap, column, row, stride: row + 8, wide: width >= 700, height }
}
export function weekBox(grid: ReturnType<typeof weekGrid>, card: {
  from: number; to: number; first?: number; last?: number; day: number
}) {
  const top = (n: number) => 6 + Math.floor((n - 1) / 2) * grid.stride + (n % 2 ? 0 : grid.row / 2 + 1)
  const end = (n: number) => top(n) + grid.row / 2 - 1
  const y = top(card.first || card.from)
  const bottom = end(card.last || card.to)
  return {
    x: grid.inset + grid.gutter + grid.gap + card.day * grid.column, y,
    width: grid.column - grid.gap, height: bottom - y,
    insetTop: top(card.from) - y, insetBottom: bottom - end(card.to),
    faceHeight: end(card.to) - top(card.from),
  }
}
