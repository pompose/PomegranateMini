import { cells, clean, request } from './academic'
import { names } from './fixtures'
import { weekdays } from './calendar'
import { teachers, departments } from './data'
import { pct, stamp } from './workspace'
export const categories = ['基础与必修课', '选修课', '通识课', '专业计划课', '跨年级', '跨专业']
const codes = ['Basic', 'Optional', 'General', 'Professional', 'CrossGrade', 'Interprofessional']
const routes = ['Bx', 'Xx', 'Ggxxk', 'Bxqjh', 'Knj', 'Faw']
export const blank = { teacher: '', day: 0, section: 0, campus: 0, full: false, conflict: false }
export const periods = ['全部节次', '1-2', '3-4', '5-6', '7-8', '9-10', '11-12']
export type Course = {
  id: string
  code: string
  title: string
  teacher: string
  credits: number
  schedule: string
  room: string
  category: number
  campus?: number
  hours?: number
  department?: string
  remaining?: number
  capacity?: number
  conflict?: string
  closed?: boolean
  note?: string
  term?: string
  selected?: boolean
  time?: string
}
export type Round = { id: string; term: string; name: string; start: string; end: string; entry?: string }
export type Credit = {
  name: string
  selected: string
  limit: string
  progress: number
  valid: boolean
  balance: string
}
export type Saved = { ids: string[]; logs: Course[] }
const rooms = [
  '博学楼405 立德楼321 敏学楼206 乐学楼503 尚学楼307',
  '励学楼409 拓新楼135 笃行楼217 同心楼304 厚德楼104',
].map((x) => x.split(' '))
export function catalog(): Course[] {
  const special = ['摄影与视觉表达', '人工智能导论', '音乐鉴赏'].map((title, i) => {
    const id = 'demo-select-' + (i + 1)
    return {
      id,
      title,
      code: 'DEMO-' + id,
      teacher: ['李若溪', '林知远', '周明'][i],
      credits: 2,
      category: 2,
      campus: 2,
      hours: 32,
      department: '信息学院',
      remaining: 10,
      capacity: 40,
      schedule: '1-16周 星期' + '二四五'[i] + ' ' + ['5-6', '3-4', '7-8'][i] + '节',
      room: rooms[1][i],
    }
  })
  return [
    ...special,
    ...codes.flatMap((code, category) =>
      names.slice(0, 48).map((title, i) => {
        const id = 'demo-' + code + '-' + i,
          campus = i % 3 ? 2 : 1
        return {
          id,
          code: 'DEMO-' + id,
          title,
          teacher: teachers[i].title,
          category,
          credits: (category === 2 ? 1 : 2) + (i % 3),
          hours: 16 * (1 + (i % 4)),
          department: departments[i % 8],
          campus,
          room: rooms[campus - 1][i % 5],
          schedule: '1-16周 星期' + weekdays[i % 5] + ' ' + periods[(i % 6) + 1] + '节',
          remaining: i % 13 === 8 ? 0 : 2 + (i % 22),
          capacity: 40,
          conflict: i % 11 === 7 ? '与已选课程的上课时间冲突' : '',
          closed: i % 17 === 12,
          note: i % 9 === 0 ? '包含课堂展示与小组实践，请留意课程安排。' : '',
        }
      }),
    ),
  ]
}
export function initial(all: Course[], now = Date.now()): Saved {
  const ids = [
    all[0].id,
    ...[
      [2, 0, 9],
      [3, 20, 6],
      [5, 36, 2],
    ].flatMap(([c, start, count]) =>
      all
        .filter(
          (x) =>
            x.category === c &&
            x.id.startsWith('demo-' + codes[c] + '-') &&
            +x.id.split('-')[2] >= start &&
            !courseStatus(x),
        )
        .slice(0, count)
        .map((x) => x.id),
    ),
  ]
  const logs = all.slice(20, 50).map((c, i) => ({
    ...c,
    time: stamp(now - (Math.floor(i / 3) + 1) * 86400000 - (i % 3) * 3600000),
    note: ['调整课程安排', '更换上课时段', '调整学习计划'][i % 3],
  }))
  return { ids, logs }
}
export function courseStatus(c: Course) {
  return c.closed
    ? '未开放'
    : (c.remaining == null ? 1 : c.remaining) <= 0
      ? '已满'
      : c.conflict
        ? '时间冲突'
        : ''
}
export function change(saved: Saved, c: Course, drop: boolean): Saved {
  if (drop) {
    if (!saved.ids.includes(c.id)) throw Error('尚未选择这门课程')
    return {
      ids: saved.ids.filter((id) => id !== c.id),
      logs: [{ ...c, time: stamp(Date.now()), note: '演示操作' }, ...saved.logs],
    }
  }
  if (c.closed) throw Error('未开放')
  if (saved.ids.includes(c.id)) throw Error('已选过这门课程')
  return { ...saved, ids: [...saved.ids, c.id] }
}
export function fuzzy(word: string, fields: (string | undefined)[]) {
  return word.toLowerCase().trim().split(/\s+/).filter(Boolean).every(term =>
    fields.some(field => {
      if (!field) return false
      let i = 0
      for (const ch of field.toLowerCase()) {
        if (ch === term[i]) i++
        if (i === term.length) return true
      }
      return false
    }))
}

export function searchTerms(word: string, secondary: string, byTeacher: boolean) {
  return byTeacher ? { course: secondary.trim(), teacher: word.trim() }
    : { course: word.trim(), teacher: secondary.trim() }
}

export function matches(c: Course, word: string, f = blank) {
  return (
    fuzzy(word, [c.title, c.teacher, c.code, c.room, c.department, c.note, c.time]) &&
    fuzzy(f.teacher, [c.teacher]) &&
    (!f.day || c.schedule.includes('星期' + weekdays[f.day - 1])) &&
    (!f.section || c.schedule.includes(' ' + periods[f.section] + '节')) &&
    (!f.campus || f.campus === c.campus) &&
    (!f.full || (c.remaining == null ? 1 : c.remaining) > 0) &&
    (!f.conflict || !c.conflict)
  )
}
const credit = (name: string, selected = '', limit = '') => ({
  name,
  selected,
  limit,
  valid: !!selected.trim() && +selected >= 0 && +limit > 0,
  balance: String(+Math.abs(+selected - +limit).toFixed(4)),
  progress: pct(+selected, +limit),
})
export function credits(selected: Course[]) {
  return '本轮总学分 通识选修 专业计划 跨学科选修 通识核心 专业方向 文化与艺术 实践与创新 语言与交流 体育与健康'
    .split(' ')
    .map((name, i) => {
      const total = selected
        .filter(
          (c) =>
            [
              true,
              c.category === 2,
              c.category === 3,
              c.category >= 4,
              /^demo-General-[0-4]$/.test(c.id),
              /^demo-Professional-2[0-5]$/.test(c.id),
              /艺术|音乐|文化|摄影/.test(c.title),
              /实践|创新/.test(c.title),
              /英语|交流/.test(c.title),
              /体育|健康/.test(c.title),
            ][i],
        )
        .reduce((v, c) => v + c.credits, 0)
      return credit(name, String(total), String([60, 42, 24, 12, 18, 16, 10, 8, 10, 8][i]))
    })
}
function sections(label: string) {
  const numbers = (label.match(/\d+/g) || []).map(Number)
  if (numbers.some((n, i) => n < 1 || n > 12 || (i && numbers[i - 1] >= n))) return []
  return label.split(/[,，、]/).flatMap(part => {
    const ns = (part.match(/\d+/g) || []).map(Number)
    return ns.length === 2 ? Array.from({ length: ns[1] - ns[0] + 1 }, (_, i) => ns[0] + i) : ns
  })
}

function roomsFor(room: string) {
  return (room || '').split(/[\n\r;；,，、]+/).map(v => v.trim()).filter(Boolean).flatMap(line => {
    const words = line.split(/\s+/)
    return words.every(word => /\d/.test(word)) ? words : [line]
  })
}

export function roomSummary(room: string) {
  return [...new Set(roomsFor(room))].join('\n')
}

function meetings(c: Course) {
  const times = [...c.schedule.matchAll(/(?:星期|周)([一二三四五六日天])\s*第?\s*[\[【]?\s*(\d{1,2}(?:\s*[-~－—–,，、]\s*\d{1,2})*)\s*[\]】]?\s*节?/g)]
  const places = roomsFor(c.room)
  let offset = 0
  return times.flatMap((m, i) => {
    const weeks = c.schedule.slice(offset, m.index).replace(/^[\s;；,，]+|[\s;；,，]+$/g, '')
    offset = m.index! + m[0].length
    const slots = sections(m[2])
    return !slots.length ? [] : [{
      title: c.title, teacher: c.teacher, day: '一二三四五六日'.indexOf(m[1].replace('天','日')),
      weeks: weeks.includes('周') ? weeks : '', sections: slots,
      room: places.length === times.length ? places[i] : roomSummary(c.room),
    }]
  })
}

function uniqueCourses(selected: Course[]) {
  return [...new Map(selected.map(c => [JSON.stringify(c), c])).values()]
}

export function timetable(selected: Course[], grid: string[][] = []) {
  const courses = uniqueCourses(selected)
    .map(course => ({ course, times: meetings(course) }))
  const covered = grid.flatMap(row => sections(row[0]))
  const labels = covered.every((n,i) => !i || covered[i - 1] < n) && grid.length &&
    courses.every(c => c.times.every(t => t.sections.every(n => covered.includes(n))))
    ? grid.map(row => row[0]) : periods.slice(1)
  const fallback = courses.filter(c => !c.times.length && c.course.schedule).map(c => c.course)
  return labels.map(label => {
    const slots = sections(label)
    const row = grid.find(r => r[0] === label)
    return [label, ...weekdays.map((_, day) => {
      const entries = courses.flatMap(({ course, times }) => {
        const matches = times.filter(t => t.day === day && t.sections.some(n => slots.includes(n)))
        if (!matches.length) return []
        return [course.title + '\n' + roomSummary(matches.map(t => t.room).join('\n'))]
      })
      if (row && fallback.length) {
        const extra = cellEntries(row[day + 1], selected).filter(v => v.course && fallback.includes(v.course))
        entries.push(...new Set(extra.map(v => v.title + '\n' + v.room)))
      }
      return entries.join('\n\n')
    })]
  })
}
// Only a unique longest title match may expose actions on a registered course.
export function cellEntries(text: string, selected: Course[], label = '', day = -1) {
  const slots = sections(label)
  const entries: { title: string; room: string; course?: Course }[] = []
  let lines: string[] = [], matches: Course[] = []
  function finish() {
    if (!lines.length) return
    const course = matches.length === 1 ? matches[0] : undefined
    entries.push({ title: course ? course.title : lines[0], room: (!label && course && roomSummary(course.room)) || lines.slice(1).join('\n'), course })
    lines = []
    matches = []
  }
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line) { finish(); continue }
    const found = selected.filter(c => c.title && (line === c.title ||
      (line.startsWith(c.title) && ' （([【\t'.includes(line[c.title.length]))))
    if (found.length) {
      finish()
      const length = Math.max(...found.map(c => c.title.length))
      matches = found.filter(c => c.title.length === length)
      if (label && matches.length > 1) {
        matches = uniqueCourses(matches).filter(c => meetings(c).some(t =>
          t.day === day && t.sections.some(n => slots.includes(n))))
      }
    }
    lines.push(line)
  }
  finish()
  return entries
}
export function parseGrid(html: string) {
  const rows: { text: string }[][] = []
  Array.from(html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)).forEach((m, i) => {
    let j = 0
    for (const [, attrs, body] of m[1].matchAll(/<t[dh]\b([^>]*)>([\s\S]*?)<\/t[dh]>/gi)) {
      while ((rows[i] == null ? undefined : rows[i][j]) !== undefined) j++
      const h = Math.min(24, Number((attrs.match(/rowspan=["']?(\d+)/i) || [])[1] || 1)),
        w = Math.min(21, Number((attrs.match(/colspan=["']?(\d+)/i) || [])[1] || 1))
      const text = body
        .split(/<br\s*\/?\s*>/i)
        .map(clean)
        .join('\n').trim()
      const cell = { text }
      for (let r = 0; r < h; r++)
        for (let k = 0; k < w; k++) (rows[i + r] || (rows[i + r] = []))[j + k] = cell
      j += w
    }
  })
  return rows.flatMap(row => {
    if (!row[0]) return []
    const label = row[0].text.replace(/节$/, '').replace(/[\s,，、－—–-]+$/, '')
    if (!/^\d+(?:\s*[,，、－—–-]\s*\d+)*$/.test(label)) return []
    const cols = row.filter(v => v !== row[0])
    const unique = [...new Set(cols)]
    const width = cols.length / 7
    if (unique.length !== 7 && (!width || !Number.isInteger(width))) return []
    const days = unique.length === 7 ? unique.map(v => v.text) : weekdays.map((_, i) =>
      [...new Set(cols.slice(i * width, (i + 1) * width))].map(v => v.text).filter(Boolean).join('\n\n'))
    return [[label.replace(/\s*[,，、－—–-]\s*/g, '-'), ...days]]
  })
}
export function rounds(html: string): Round[] {
  const items = cells(html).flatMap(row => {
    const [term, name, start, end] = row.map(clean)
    if (!/^\d{4}-\d{4}-[12]$/.test(term) || !start || !end || !(schoolTime(start) < schoolTime(end))) return []
    const href = ((row[6] || '').match(/href\s*=\s*["']([^"']*[?&;]jx0502zbid=[^"']*)["']/i) || [])[1] || ''
    const query = href.replace(/&amp;/g, '&').split('#')[0].split('?')[1] || ''
    const ids = query.split('&').filter(v => v.startsWith('jx0502zbid='))
    if (href && ids.length !== 1) return []
    let id = ''
    try { if (href) id = decodeURIComponent(ids[0].split('=')[1]) } catch { return [] }
    if (href && !id) return []
    const path = href.match(/(?:^|\/)(xsxk_index(?:\.do)?)\?/)
    return [{ id, term, name, start, end, entry: path ? 'xsxk/' + path[1] + '?' + query : '' }]
  })
  if (!items.length && (/jx0502zbid/i.test(html) ||
    (!/id=["']?tbKxkc/i.test(html) && (html.match(/<td\b/gi) || []).length !== 1)))
    throw Error('无法读取选课轮次，请刷新后重试')
  return items
}

export function schoolTime(value: string) {
  return Date.parse(value.replace(' ', 'T') + '+08:00')
}

function dropId(html: string) {
  const ids = new Set<string>()
  for (const [,attrs,body] of html.matchAll(/<(?:a|button|input|span)\b([^>]*?)>([^<]*)/gi)) {
    const attr = (key: string) => {
      const match = new RegExp('(?:^|\\s)' + key + '\\s*=\\s*(["\'])(.*?)\\1', 'i').exec(attrs)
      return match ? match[2].replace(/&amp;/g,'&') : ''
    }
    const labels = [clean(body), attr('title'), attr('value'), attr('aria-label')]
    if (/(?:^|\s)disabled(?:\s|=|$)/i.test(attrs) || attr('aria-disabled') === 'true' ||
        attr('class').split(/\s+/).includes('disabled') || labels.some(l => /不可退|不能退|禁止退/.test(l))) continue
    const drop = labels.some(l => /^退[课选課選]$/.test(l.trim()))
    const data = attr('data-jx0404id')
    if (drop && /^[\w-]+$/.test(data)) ids.add(data)
    for (const source of [attr('href'), attr('onclick')]) {
      if (drop || /xstkOper\?/i.test(source)) {
        for (const [,raw] of source.matchAll(/[?&]jx0404id=([^&'"#)\s]+)/gi)) {
          try {
            const id = decodeURIComponent(raw)
            if (/^[\w-]+$/.test(id)) ids.add(id)
          } catch { return '' }
        }
      }
      const call = /^(?:javascript:\s*)?(?:return\s+)?(?:window\.)?(\w+)\(\s*(?:this\s*,\s*)?['"]([\w-]+)['"]\s*(?:,\s*this\s*)?\)\s*;?$/i.exec(source.trim())
      if (call && (/^(xstkOper|xsxktk|tuike|xstk|tk|deletexk)$/i.test(call[1]) ||
        (drop && call[2].length === 15 && /\d/.test(call[2])))) ids.add(call[2])
    }
  }
  return ids.size === 1 ? [...ids][0] : ''
}

export function selectedRows(html: string, drop = false): Course[] {
  // Ignore surrounding layout and summary tables. A valid empty table still has headers.
  const tables = drop ? [] : html.match(/<table\b[^>]*>[\s\S]*?<\/table>/gi) || []
  const table = tables.find(value => cells(value).some(row => row.length >= 7))
  const rows = cells(table || html)
  if (!drop && !rows.some(row => row.length >= 7)) throw Error('未找到已选课程列表')
  return rows.flatMap((row, i) => {
    const r = row.map(clean)
    const id = drop ? 'log-' + i : dropId(row.slice(7).join(' '))
    if (row.length <= 1 || (!i && !Number.isFinite(+r[2]))) return []
    if (row.length < 7 || !r[2] || !Number.isFinite(+r[2])) {
      if (drop) return []
      throw Error('已选课程格式异常')
    }
    const lines = (s: string) => s.split(/<br\s*\/?>/i).map(clean).filter(Boolean).join('\n')
    return [
      {
        id,
        code: r[0],
        title: r[1],
        credits: +r[2],
        teacher: r[4],
        schedule: lines(row[5]),
        category: -1,
        room: drop ? '' : lines(row[6]),
        time: drop ? r[8] : '',
        note: drop ? [r[7], r[9], r[10]].filter(Boolean).join(' · ') : r[3],
      },
    ]
  })
}
export function parseCredits(html: string) {
  const rows = cells(html).map((r) => r.map(clean))
  if (rows.length < 4) throw Error('未获取到学分限制')
  return rows[1].slice(1).map((name, i) => credit(name, rows[3][i + 1], rows[2][i + 1]))
}
export async function searchPage(category: number, word: string, f: typeof blank, page: number) {
  const params = {
    kcxx: encodeURIComponent(word.trim()),
    skls: encodeURIComponent(f.teacher),
    skxq: f.day || '',
    skjc: f.section ? periods[f.section] + '-' : '',
    sfym: f.full,
    sfct: f.conflict,
    ...(category === 2 ? { xq: f.campus || '' } : {}),
  }
  const suffix =
    category < 2
      ? ''
      : '?' +
        Object.entries(params)
          .map(([k, v]) => k + '=' + encodeURIComponent(String(v)))
          .join('&')
  const html = await request('xsxkkc/xsxk' + routes[category] + 'xk' + suffix, {
    iDisplayStart: String(page * 30),
    iDisplayLength: '30',
  })
  const result = JSON.parse(html) as {
    aaData: Record<string, string>[]
    iTotalDisplayRecords?: number
    iTotalRecords?: number
  }
  const rows: Course[] = result.aaData.map((r) => ({
    id: r.jx0404id,
    code: r.kch,
    term: r.xnxq01id,
    title: r.kcmc,
    teacher: r.skls || '',
    credits: +r.xf,
    category,
    schedule: r.sksj || '',
    room: r.skdd || '',
    department: r.dwmc,
    hours: +r.zxs,
    remaining: +r.syrs,
    capacity: +r.xxrs,
    campus: +r.xqid,
    // sfkfxk varies by round. Only a deleted class is unavailable for registration.
    closed: !!Number(r.isdel),
    selected: !!Number(r.sfYx),
    conflict: r.ctsm,
    note: r.bj,
  }))
  const count = Number(result.iTotalDisplayRecords == null ? result.iTotalRecords : result.iTotalDisplayRecords)
  return { rows, more: rows.length > 0 && (!(count >= 0) ? rows.length === 30 : page * 30 + rows.length < count) }
}
export async function operate(c: Course, drop: boolean, priority: number) {
  if (!c.id || (!drop && !routes[c.category])) throw Error('无效课程')
  const id = encodeURIComponent(c.id)
  const result = JSON.parse(
    await request(
      drop
        ? 'xsxkjg/xstkOper?jx0404id=' + id
        : 'xsxkkc/' +
            routes[c.category].toLowerCase() +
            'xkOper?jx0404id=' +
            id +
            '&xkzy=' +
            (priority || '') +
            '&trjf=&cxxdlx=1',
    ),
  )
  if (![true, 'true', 1, '1'].includes(result.success)) throw Error(result.message || '提交失败')
}

export function selectionLessons(selected: Course[]): import('./calendar').Course[] {
  return [...new Map(selected.flatMap(meetings).map(m => [JSON.stringify(m), m])).values()]
}

export function openingPlan(items: Round[], now: number) {
  const available = items.filter(r => schoolTime(r.end) > now)
  const active = available.filter(r => schoolTime(r.start) <= now)
  const open = active.filter(r => r.id).sort((a, b) => schoolTime(b.end) - schoolTime(a.end))[0]
  const next = active.length ? undefined : available.sort((a, b) => schoolTime(a.start) - schoolTime(b.start))[0]
  return { open, next }
}

export function remainingTime(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':')
}
