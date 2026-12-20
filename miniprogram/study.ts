import { monday, shift, weekdays, semester } from './calendar'
import type { Row } from './academic'

export type Grade = {
  id: string
  term: string
  credits: string
  attribute: string
  kind: string
  regular?: string
  lab?: string
  final?: string
  hours?: string
  assessment?: string
  category?: string
  elective?: string
  mark?: string
  note?: string
}
export type Exam = {
  id: string
  date: string
  from: string
  to: string
  campus: string
  room: string
  manual?: string
  imported?: boolean
}
const failures = [
  '不合格',
  '未通过',
  '不通过',
  '缺考',
  '旷考',
  '取消考试资格',
  '违纪',
  '作弊',
  '违纪作弊',
]
export function failed(row: Row) {
  const score = (row.value == null ? undefined : row.value.trim()) || '',
    flag = ((row.grade && row.grade.mark) || '').trim() || ''
  if (score === '缓考' || flag === '缓考') return false
  if (!score)
    return (
      failures.includes(flag) ||
      failures.includes(((row.grade && row.grade.note) || '').trim() || '')
    )
  const n = Number(score.replace(/分$/, '').trim())
  return Number.isFinite(n) ? n >= 0 && n < 60 : failures.includes(score)
}
export function transcriptAttempt(row: Row) {
  const g = row.grade
  const breakdown: {label: string; value: string}[] = []
  const info: {label: string; value: string}[] = []
  if (g) {
    // Older cached responses have only the labelled text.
    const fields = (row.more || '').split('\n').map(line => line.trim().split(/\s+/))
    const read = (label: string) => {
      const pair = fields.find(f => f[0] === label)
      return pair && pair[1]
    }
    const add = (label: string, value?: string, group = info) => {
      const text = value || read(label)
      if (text) group.push({ label, value: text })
    }
    add('平时成绩', g.regular, breakdown)
    add('实验成绩', g.lab, breakdown)
    add('期末成绩', g.final, breakdown)
    add('课程编号', g.id)
    add('学分', g.credits)
    add('学时', g.hours)
    add('考核方式', g.assessment)
    add('课程属性', g.attribute)
    add('课程性质', g.category)
    add('通选课分类', g.elective)
    add('成绩标识', g.mark)
    add('备注', g.note)
  }
  return { title: row.title, score: row.value || '待录入', failed: failed(row),
    term: g && g.term, kind: g && g.kind, breakdown, info, expanded: false }
}
export function grades(rows: Row[], term: string, keyword: string, failedOnly: boolean) {
  const map = new Map<string, Row[]>(),
    q = keyword.trim().toLowerCase()
  for (const r of rows) {
    const key = (r.grade == null ? undefined : r.grade.id.trim()) || 'name:' + r.title
    if (!map.has(key)) map.set(key, [])
    map.get(key)!.push(r)
  }
  const rank = (r: Row) => Number(/[补重]/.test((r.grade == null ? undefined : r.grade.kind) || ''))
  const result = []
  for (const [id, attempts] of map) {
    attempts.sort(
      (a, b) =>
        ((a.grade == null ? undefined : a.grade.term) || '').localeCompare(
          (b.grade == null ? undefined : b.grade.term) || '',
        ) || rank(a) - rank(b),
    )
    const last = attempts[attempts.length - 1],
      g = last.grade
    if (term && !attempts.some((r) => (r.grade == null ? undefined : r.grade.term) === term))
      continue
    if (failedOnly && !failed(last)) continue
    if (
      !attempts.some((r) =>
        [
          r.title,
          r.value,
          r.grade == null ? undefined : r.grade.id,
          r.grade == null ? undefined : r.grade.term,
          r.grade == null ? undefined : r.grade.attribute,
        ].some((s) => (s == null ? undefined : s.toLowerCase().includes(q))),
      )
    )
      continue
    result.push({
      id,
      title: last.title,
      term: (g == null ? undefined : g.term) || '',
      score: last.value || '待录入',
      failed: failed(last),
      description: [
        g == null ? undefined : g.id,
        g && g.credits && g.credits + ' 学分',
        g == null ? undefined : g.attribute,
      ]
        .filter(Boolean)
        .join(' · '),
      summary: [g == null ? undefined : g.term, g == null ? undefined : g.kind]
        .filter(Boolean)
        .join(' · '),
      attempts,
    })
  }
  return result.sort((a, b) => b.term.localeCompare(a.term))
}
export function gradeTerms(rows: Row[]) {
  return Array.from(
    new Set(rows.map((r) => (r.grade == null ? undefined : r.grade.term) || '').filter(Boolean)),
  )
    .sort()
    .reverse()
}
export const pad = (n: number) => String(n).padStart(2, '0')
export const iso = (d: Date) =>
  d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
export function localDate(s: string) {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export function beijing(ms = Date.now()) {
  return new Date(ms + 8 * 3600000).toISOString().slice(0, 10)
}
function instant(day: string, t: string) {
  return Date.parse(day + 'T' + t + ':00+08:00')
}
export function validExam(exam: Exam) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(exam.date) &&
    iso(localDate(exam.date)) === exam.date &&
    [exam.from, exam.to].every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)) &&
    exam.from < exam.to
  )
}
export function countdown(start: number, end: number, now: number) {
  if (now >= end) return '已结束'
  const upcoming = now < start
  const min = Math.ceil(((upcoming ? start : end) - now) / 60000)
  const d = Math.floor(min / 1440),
    h = Math.floor(min / 60) % 24,
    m = min % 60
  return (
    (d ? d + '天' : '') +
    (h ? h + '小时' : '') +
    (!d && m ? m + '分钟' : '') +
    (upcoming ? '后开考' : '后结束')
  )
}
export function exams(rows: Row[], filter: number, word: string, now = Date.now(), alias = (name: string) => name) {
  const q = word.trim().toLowerCase()
  const sorted = rows
    .flatMap((r) => {
      const e = r.exam
      if (!e || !validExam(e)) return []
      const start = instant(e.date, e.from),
        end = instant(e.date, e.to)
      if ((filter === 1 && end <= now) || (filter === 2 && end > now)) return []
      const date = e.date + ' · 星期' + weekdays[(localDate(e.date).getDay() + 6) % 7]
      if (
        q && ![r.title, alias(r.title), e.id, date, e.room, e.campus, e.from, e.to].some((v) =>
          v.toLowerCase().includes(q),
        )
      )
        return []
      return [
        {
          ...e,
          title: r.title,
          start,
          end,
          label: date,
          shortDate: date.slice(5),
          remaining: countdown(start, end, now),
          featured: false,
        },
      ]
    })
    .sort(
      (a, b) =>
        (filter === 2 ? b.start - a.start : a.start - b.start) ||
        Number(!!a.imported) - Number(!!b.imported) ||
        a.title.localeCompare(b.title) ||
        a.id.localeCompare(b.id),
    )
  const first = sorted.find((e) => e.end > now)
  if (first) first.featured = true
  return sorted
}
export function examRange(raw: string) {
  const match = raw.match(
    /(\d{4}-\d\d-\d\d)\s+(\d\d:\d\d)\s*[~～]\s*(?:(\d{4}-\d\d-\d\d)\s+)?(\d\d:\d\d)/,
  )
  if (!match || (match[3] && match[3] !== match[1])) return
  return { date: match[1], from: match[2], to: match[4] }
}

export interface Dates {
  first: string
  last: string
}
export function demoDates(term: string): Dates {
  const y = Number(term.slice(0, 4))
  const first = term.endsWith('1') ? shift(monday(new Date(y, 8, 1)), 6) : new Date(y + 1, 1, 20)
  return { first: iso(first), last: iso(shift(first, 125)) }
}
export function calendarRange(html: string) {
  const body =
    (html.match(/<table[^>]+\bid\s*=\s*['"]?kbtable\b[^>]*>([\s\S]*?)<\/table>/i) || [])[1] || html
  const dates = Array.from(
    body.matchAll(/title=["'](\d{4})年(\d{1,2})月(\d{1,2})日?["']/g),
    (m) => m[1] + '-' + pad(+m[2]) + '-' + pad(+m[3]),
  ).filter((s) => iso(localDate(s)) === s)
  const first = dates[0],
    last = dates[dates.length - 1]
  if (!first || last <= first || +localDate(last) - +localDate(first) > 366 * 86400000)
    throw Error('无法获取校历')
  return { first, last }
}
// Mirror NationalHolidayRepository. Keep unknown years unmarked.
const nationalDays: [number, string, number, number, number, number[]][] = [
  [2026, '元旦', 1, 1, 3, [104]],
  [2026, '春节', 2, 15, 23, [214, 228]],
  [2026, '清明节', 4, 4, 6, []],
  [2026, '劳动节', 5, 1, 5, [509]],
  [2026, '端午节', 6, 19, 21, []],
  [2026, '中秋节', 9, 25, 27, []],
  [2026, '国庆节', 10, 1, 7, [920, 1010]],
  [2027, '元旦', 1, 1, 3, []],
  [2027, '春节', 2, 5, 13, [131, 214]],
  [2027, '清明节', 4, 3, 5, []],
  [2027, '劳动节', 5, 1, 5, [508]],
  [2027, '端午节', 6, 9, 9, []],
  [2027, '中秋节', 9, 15, 15, []],
  [2027, '国庆节', 10, 1, 7, [926, 1009]],
]
function holidayLabel(date: Date) {
  const month = date.getMonth() + 1, day = date.getDate()
  for (const [year, name, m, first, last, work] of nationalDays) {
    if (year !== date.getFullYear()) continue
    if (work.includes(month * 100 + day)) return '班'
    if (m === month && day >= first && day <= last) return name + ' · 休'
  }
  return ''
}
export function calendarGrid(range: Dates, today = iso(new Date())) {
  const first = localDate(range.first),
    last = localDate(range.last)
  const anchor = monday(shift(first, 3)),
    rows = []
  let month = ''
  for (let date = monday(first); date <= last && rows.length < 54; date = shift(date, 7)) {
    const week = 1 + Math.round((+date - +anchor) / 604800000)
    const days = weekdays.map((_, i) => {
      const d = shift(date, i),
        value = iso(d)
      return {
        value,
        day: d >= first && d <= last ? String(d.getDate()) : '',
        previous: d >= first && d.getMonth() !== shift(date, 6).getMonth() && !i ? (d.getMonth()+1)+'月' : '',
        holiday: d >= first && d <= last ? holidayLabel(d) : '',
        work: false, span: 1,
        today: value === today,
      }
    })
    for (let i = 0; i < days.length; i++) {
      const day = days[i]
      if (!day.holiday) continue
      day.work = day.holiday === '班'
      while (i + 1 < days.length && days[i+1].holiday === day.holiday) {
        days[++i].holiday = ''
        day.span++
      }
      if (day.span === 1 && !day.work) day.holiday = '休'
    }
    const end = shift(date, 6) > last ? last : shift(date, 6)
    const title = end.getFullYear() + '年' + (end.getMonth() + 1) + '月'
    rows.push({
      week,
      days,
      month: month === title ? '' : title,
      highlight: days.some((v) => v.today && v.day),
    })
    month = title
  }
  return rows
}
export function distanceLabel(day: string, now = new Date()) {
  const d = localDate(day),
    diff = Math.round((+d - +shift(now, 0)) / 86400000)
  return (
    d.getMonth() +
    1 +
    '月' +
    d.getDate() +
    '日 · ' +
    (Math.abs(diff) <= 1
      ? ['昨天', '今天', '明天'][diff + 1]
      : Math.abs(diff) + '天' + (diff > 0 ? '后' : '前'))
  )
}
export const terms = () => Array.from({ length: 12 }, (_, i) => semester(new Date(), 1 - i))
