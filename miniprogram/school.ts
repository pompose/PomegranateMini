import { courses, names } from './fixtures'
import { Course, active, weekdays } from './calendar'
import type { Row } from './academic'
export type Meeting = Course & { clazz: string }
export function meetingKey(m: Meeting) {
  return JSON.stringify([m.title, m.clazz, m.teacher, m.day, m.sections, m.weeks, m.room])
}
export function meetingRow(m: Meeting): Row {
  return {
    title: m.title,
    meeting: m,
    detail: '周' + weekdays[m.day] + ' · 第 ' + m.sections.join('、') + ' 节 · ' + m.weeks,
    more: [m.teacher, m.room].filter(Boolean).join(' · '),
  }
}
export function schoolSamples(term: string, teachers: string[]) {
  const fixed: Meeting[] = courses.map((c, i) => ({
    ...c,
    clazz: i ? c.title + ' 1 班' : '计算机演示班',
  }))
  fixed.push(
    {
      title: '中国书法鉴赏',
      teacher: '陈思雨',
      weeks: '1-18周',
      room: '博学楼405',
      day: 0,
      sections: [3, 4],
      clazz: '通识演示 1 班',
    },
    {
      title: '电影赏析',
      teacher: '李若溪',
      weeks: '1-18周',
      room: '乐学楼503',
      day: 2,
      sections: [5, 6],
      clazz: '通识演示 2 班',
    },
    {
      title: '大学英语',
      teacher: '赵知行',
      weeks: '1-16周',
      room: '博学楼405',
      day: 2,
      sections: [7, 8],
      clazz: '外语演示 1 班',
    },
  )
  const subjects = names.filter((n) => !fixed.some((c) => c.title === n)),
    instructors = teachers.filter((n) => !fixed.some((c) => c.teacher === n))
  const rooms =
    '博学楼405 立德楼321 敏学楼206 乐学楼503 尚学楼307 励学楼409 拓新楼135 笃行楼217 同心楼304 厚德楼104'.split(
      ' ',
    )
  const ranges = ['1-16周', '1-17周(单)', '2-18周(双)', '3-16周', '1-18周']
  for (let i = 0; fixed.length < 163; i++) {
    const slot = (i + Number(term.slice(0, 4)) * 2 + Number(term.slice(-1)) - 1) % 25,
      day = slot % 5,
      start = Math.floor(slot / 5) * 2 + 1
    const title = subjects[i % subjects.length],
      round = Math.floor(i / subjects.length)
    const room = rooms
      .map((_, j) => rooms[(i + slot + j) % rooms.length])
      .find((r) => !fixed.some((c) => c.day === day && c.sections.includes(start) && c.room === r))!
    fixed.push({
      title,
      teacher: instructors[i % instructors.length],
      weeks: ranges[(i + round) % 5],
      room,
      day,
      sections: [start, start + 1],
      clazz: title + ' ' + (round + 1) + ' 班',
    })
  }
  return fixed.map(meetingRow)
}
export function parseMeeting(
  title: string,
  label: string,
  slot: string,
  lines: string[],
): Meeting | undefined {
  const day = weekdays.indexOf(label.replace('天', '日').slice(-1))
  const numbers = slot.match(/^([0-9]{2}){2,}$/) ? slot.match(/\d\d/g) : slot.match(/\d+/g)
  if (day < 0 || !numbers || lines.length < 2) return
  let sections = numbers.map(Number)
  if (sections.some((n) => n < 1 || n > 12)) return
  if (/[-—–]/.test(slot) && sections.length === 2 && sections[1] > sections[0])
    sections = Array.from({ length: sections[1] - sections[0] + 1 }, (_, i) => sections[0] + i)
  const separate = /^[（(]/.test(lines[2] || '')
  const info = lines[1] + (separate ? lines[2] : '')
  const pair = info.match(/^(.*?)[(（](.*)[)）]$/)
  return {
    title,
    day,
    sections,
    clazz: lines[0],
    teacher: pair ? pair[1] : info,
    weeks: (pair == null ? undefined : pair[2]) || '',
    room: lines[separate ? 3 : 2] || '',
  }
}
export const emptyFilters = { teacher: '', room: '', clazz: '', day: 0, week: 0, period: 0 }
export function schoolFilter(
  rows: Row[],
  q: string,
  f: typeof emptyFilters,
  format: (v: string, target?: number) => string = (v) => v,
) {
  const includes = (s: string, v: string) => s.toLowerCase().includes(v.trim().toLowerCase())
  return rows.filter((r) => {
    const m = r.meeting
    if (!m) return false
    return (
      (!f.day || m.day + 1 === f.day) &&
      (!f.week || active(m.weeks, f.week)) &&
      (!f.period || m.sections.some((s) => Math.ceil(s / 2) === f.period)) &&
      includes(m.teacher, f.teacher) &&
      (includes(m.room, f.room) || includes(format(m.room), f.room)) &&
      includes(m.clazz, f.clazz) &&
      [
        m.title,
        m.teacher,
        m.room,
        m.clazz,
        format(m.title, 1),
        format(m.room),
        m.weeks + ' · 星期' + weekdays[m.day] + ' · ' + m.sections.join('、') + '节',
      ].some((s) => includes(s, q))
    )
  })
}

// Preserve the original meeting for each class when adding it to the personal timetable.
export function groupSchool(rows: Row[], format: (v: string, target?: number) => string) {
  const grouped = new Map<string, Row[]>()
  for (const row of rows) {
    const m = row.meeting!
    const key = m.title
    const group = grouped.get(key)
    if (group) group.push(row)
    else grouped.set(key, [row])
  }
  return Array.from(grouped.keys())
    .sort()
    .map((name) => {
      const entries = grouped.get(name)!
      const teacher = Array.from(
        new Set(entries.map((r) => r.meeting!.teacher).filter(Boolean)),
      ).join('、')
      entries.sort(
        (a, b) =>
          a.meeting!.day - b.meeting!.day || a.meeting!.sections[0] - b.meeting!.sections[0],
      )
      const rooms = Array.from(new Set(entries.map((r) => r.meeting!.room).filter(Boolean)))
      const room =
        Array.from(new Set(rooms.slice(0, 2).map((v) => format(v)))).join('、') +
        (rooms.length > 2 ? ' …' : '')
      const first = entries[0].meeting!
      const sections = first.sections
      const same = entries.every(
        ({ meeting: m }) => m!.day === first.day && String(m!.sections) === String(sections),
      )
      const span =
        sections.length > 1 && sections[sections.length - 1] - sections[0] + 1 === sections.length
          ? sections[0] + '–' + sections[sections.length - 1]
          : sections.join('、')
      return {
        title: format(first.title, 1),
        detail: same
          ? '星期' + weekdays[first.day] + ' · ' + span + ' 节'
          : entries.length + ' 个课次',
        teacher,
        room,
        more: [teacher, room].filter(Boolean).join('　'),
        entries,
      }
    })
}
