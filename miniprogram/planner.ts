import { colorScheme, ColorScheme, defaultSeed } from './theme'
import { Course, active, layout, weekdays, shorten } from './calendar'
import { hours } from './fixtures'

// These IDs are persisted. Display order is independent of older installs.
export const classicStyle = 4
const labels = ['纯色', '主题多色', '按课程配色', '默认底色', '经典（2025）']
export const weekStyles = [classicStyle, 0, 1, 2]
export const dayStyles = [classicStyle, 0, 3, 2]
export function savedStyles() {
  const saved = wx.getStorageSync('cardStyles') || {}
  return {
    weekStyle: weekStyles.includes(saved.week) ? Number(saved.week) : classicStyle,
    dayStyle: dayStyles.includes(saved.day) ? Number(saved.day) : 3,
  }
}
// Composite before painting so stacked courses cannot show through the card.
function blendSurface(fill: string, surface: string, alpha: number) {
  return '#' + [1, 3, 5].map(i => {
    const fg = parseInt(fill.slice(i, i + 2), 16)
    const bg = parseInt(surface.slice(i, i + 2), 16)
    return Math.round(fg * alpha + bg * (1 - alpha)).toString(16).padStart(2, '0')
  }).join('')
}
export function cardOptions(styles: number[], colors: ColorScheme, dark: boolean) {
  return styles.map(id => ({
    id, label: labels[id],
    swatches: id === classicStyle
      ? [blendSurface(colors.secondaryContainer, colors.surface, 0.4), colors.surfaceVariant, colors.primary]
      : [0, 1, 2].map(index => courseColor(id, index, dark, colors)),
  }))
}
function nameHash(name: string) {
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = (31 * hash + name.charCodeAt(i)) | 0
  return hash & 0x7fffffff
}
const hues = [211, 149, 29, 282, 178, 348, 56, 248, 108, 6, 195, 315, 78, 265, 132, 330]
export type LessonEdit = { title: string; room: string; note: string }
export type Edits = Record<string, LessonEdit>
export function lessonId(c: Course) {
  return JSON.stringify([
    c.title,
    c.teacher,
    c.day,
    c.sections,
    c.weeks,
    c.room,
    (c as Course & { clazz?: string }).clazz,
  ])
}
export function decorate(courses: Course[], edits: Edits, week: number, campus: number) {
  return courses.map((c, i) => {
    const id = lessonId(c),
      edit = edits[id],
      times =
        hours[
          c.badge === '蹭' && /佛山|三水/.test(c.room)
            ? 1
            : c.badge === '蹭' && /广州/.test(c.room)
              ? 0
              : campus
        ]
    const sections = c.sections.slice().sort((a, b) => a - b)
    const first = sections[0], last = sections[sections.length - 1]
    const consecutive = sections.every((period, i) => period === first + i)
    const periods = consecutive && sections.length > 1 ? first + '–' + last : sections.join('、')
    const start = times[first - 1], end = times[last - 1]
    const time = consecutive && start && end
      ? start[0] + '–' + end[1]
      : sections.map(i => times[i - 1]).filter(Boolean).map(t => t[0] + '–' + t[1]).join(' · ')
    return {
      ...c,
      index: i,
      lessonId: id,
      title: (edit == null ? undefined : edit.title) || c.title,
      room: edit ? edit.room : c.room,
      note: (edit == null ? undefined : edit.note) || '',
      original: c.title,
      originalRoom: c.room,
      periods,
      meeting: '星期' + weekdays[c.day] + ' · ' + periods + ' 节',
      changed: !!edit,
      time,
      sectionText: sections.join('、'),
      on: active(c.weeks, week),
    }
  })
}
export function courseColor(style: number, index: number, dark: boolean, colors: ColorScheme, name?: string) {
  if (style === classicStyle) return blendSurface(colors.secondaryContainer, colors.surface, 0.4)
  if (style === 0) return colors.primaryContainer
  if (style === 3) return colors.surfaceContainerLow
  if (style === 1) {
    const key = name == null ? index : nameHash(name)
    return [colors.primaryContainer, colors.tertiaryContainer, colors.secondaryContainer][key % 3]
  }
  const hue = hues[index % hues.length]
  const s = dark ? 0.48 : 0.66,
    l = dark ? 0.22 : 0.88,
    a = s * Math.min(l, 1 - l)
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
      .toString(16)
      .padStart(2, '0')
  }
  return '#' + channel(0) + channel(8) + channel(4)
}
export function planner(
  courses: Course[],
  edits: Edits,
  opts: {
    week: number
    campus: number
    compact: boolean
    hide: boolean
    showSelection?: boolean
    showAudit?: boolean
    day: number
    weekStyle: number
    dayStyle: number
    accent: string
    colors?: ColorScheme
    dark: boolean
  },
  rules: string[][][],
) {
  const { week, campus, compact, hide, day, weekStyle, dayStyle, dark } = opts
  const colors = opts.colors || colorScheme(defaultSeed, dark)
  const rows = decorate(courses, edits, week, campus)
  const names = Array.from(new Set(courses.map((c) => c.title))).sort()
  const badge = (row: Course) =>
    row.badge === '选' && opts.showSelection !== false
      ? '选'
      : row.badge === '蹭' && opts.showAudit !== false
        ? '蹭'
        : ''
  const color = (row: (typeof rows)[number], style: number) => {
    const base = courseColor(style, names.indexOf(row.original), dark, colors, row.original)
    return row.badge === '蹭' ? blendSurface(base, colors.surface, 0.65) : base
  }
  const cards = layout(rows, week, campus, compact, hide, rules).map((c) => ({
    ...c,
    badge: badge(rows[c.id]),
    color: c.on ? color(rows[c.id], weekStyle) : colors.surfaceContainerLow,
  }))
  const dailyRows = rows
    .filter((r) => r.day === day && (r.on || !hide))
    .sort((a, b) => Number(b.on) - Number(a.on) || a.sections[0] - b.sections[0])
    .map((r) => ({
      ...r,
      dayRoom: compact && r.room === r.originalRoom ? shorten(r.room, rules) : r.room,
      dayTitle: compact && r.title === r.original ? shorten(r.title, rules, 1) : r.title,
      badge: badge(r),
      color: color(r, dayStyle),
    }))
  return { dailyRows, cards }
}
