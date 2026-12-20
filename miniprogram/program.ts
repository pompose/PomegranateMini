import { clean, cells, request } from './academic'
import { documentContent } from './document'
import { semester } from './calendar'
export type Option = { label: string; value: string }
type Cell = {
  text: string
  span: number
  rows: number
  align: string
  header: boolean
  bold: boolean
}
type GridCell = {
  text: string
  align: string
  header: boolean
  singleLine: boolean
  bold: boolean
  left: number
  top: number
  width: number
  height: number
}
export type Part = {
  align?: string
  runs?: { text: string; style: string; url: string }[]
  picture?: string
  pictureLink?: string
  level?: number
  wide?: boolean
  boxes?: GridCell[]
  subtitle?: string
  heading?: string
  body?: string
  table?: string[][]
  width?: number
  height?: number
  heights?: number[]
}
const colleges = ['信息学院', '设计学院']
const targets = ['计算系统设计与数据处理', '软件设计与交付', '交互设计与数字内容制作']
const subjects = [
  '计算系统基础 算法实验 数据库应用 网络工程实践 数据可视化',
  '软件需求分析 应用架构设计 软件质量验证 团队开发实践 系统部署',
  '图形创作基础 交互设计实验 数字影像编辑 动画制作 媒体项目实践',
]
const majors = ['计算机科学与技术', '软件工程', '数字媒体技术']
const options = (a: string[]) => a.map((label, i) => ({ label, value: String(i) }))
export function demoOptions() {
  return [
    options(Array.from({ length: 4 }, (_, i) => String(Number(semester().slice(0, 4)) - i) + '级')),
    options(colleges),
  ]
}
export function demoMajors(college: number) {
  return options(majors).filter((_, i) => (college ? i === 2 : i !== 2))
}
// A table is one horizontal scroll child. Measure the logical grid once so
// rowspan / colspan also survive the document-wide fit toggle.
function grid(table: string[][], source?: Cell[][], declared = 0): Part {
  const rows =
    source ||
    table.map((row, y) =>
      row.map((text, x) => ({
        text,
        span: 1,
        rows: 1,
        align: !y || x ? 'center' : 'left',
        header: y === 0,
        bold: y === 0,
      })),
    )
  const occupied: number[] = []
  const slots: { x: number; y: number; cell: Cell }[] = []
  let columns = 1
  rows.forEach((row, y) => {
    let x = 0
    for (const cell of row) {
      while (occupied[x] > y) x++
      cell.rows = Math.min(rows.length - y, cell.rows)
      slots.push({ x, y, cell })
      for (let i = 0; i < cell.span; i++) occupied[x++] = y + cell.rows
    }
    columns = Math.max(columns, x)
  })
  const wide = columns >= 5 || declared >= 360
  const minimum = wide
    ? Math.min(1440, Math.max(560, columns * 72, declared))
    : Math.max(256, columns * 72, declared)
  // Demo tables have no declared column widths. Give short numeric columns
  // less space than course names, including room for CJK bold and borders.
  const sizes = Array<number>(columns).fill(source ? 1 : 56)
  if (!source) {
    for (const { x, cell } of slots) {
      const textWidth = Array.from(cell.text).reduce(
        (sum, char) => sum + (/[ -~]/.test(char) ? 9 : 16),
        0,
      )
      sizes[x] = Math.max(sizes[x], textWidth + 18)
    }
  }
  const edges = [0]
  for (const size of sizes) edges.push(edges[edges.length - 1] + size)
  const total = edges[columns]
  const width = source ? minimum : Math.max(minimum, total)
  const heights = rows.map(() => 30)
  for (const { y, cell } of slots) {
    if (!source) break
    const capacity = Math.max(1, Math.floor(((width * cell.span) / columns - 14) / 14))
    const lines = cell.text
      .split('\n')
      .reduce((n, line) => n + Math.max(1, Math.ceil(Array.from(line).length / capacity)), 0)
    const available = heights.slice(y, y + cell.rows).reduce((n, h) => n + h, 0)
    heights[y + cell.rows - 1] += Math.max(0, lines * 20 + 10 - available)
  }
  const offsets = [0]
  for (const h of heights) offsets.push(offsets[offsets.length - 1] + h)
  const boxes = slots.map(({ x, y, cell }) => ({
    text: cell.text,
    header: cell.header,
    singleLine: !source && cell.header,
    bold: cell.bold,
    align: cell.align,
    left: (100 * edges[x]) / total,
    top: offsets[y],
    width: (100 * (edges[x + cell.span] - edges[x])) / total,
    height: offsets[y + cell.rows] - offsets[y],
  }))
  return { table, wide, boxes, width, heights, height: offsets[rows.length] }
}
export function demoProgram(index = 0, year = demoOptions()[0][0].label): Part[] {
  const focus = subjects[index].split(' '),
    courses = ['计算思维', '数学建模入门', '专业写作', ...focus, '综合项目设计']
  return [
    {
      heading: majors[index] + '专业培养方案（演示）',
      subtitle: colleges[index === 2 ? 1 : 0] + ' · ' + year,
      body: '本方案为虚构数据，仅用于演示。',
    },
    {
      heading: '一、培养目标',
      body: '围绕' + targets[index] + '，培养能够分析需求、设计方案并验证结果的学生。',
    },
    {
      heading: '二、毕业要求',
      body: '学生应能独立完成专业实践，在团队中清楚记录方案、过程和结果。',
    },
    {
      heading: '三、毕业要求与培养目标',
      body: '通过专业课程、团队项目和毕业设计评价学生对培养目标的达成情况。',
    },
    { heading: '四、专业核心课程', body: focus.join('、') + '。' },
    { heading: '五、标准修业年限', body: '本方案按四学年安排。' },
    { heading: '六、授予学位', body: '学位审核包括课程、实践与毕业项目三部分。' },
    { heading: '七、课程体系及相应学分占比' },
    grid([
      ['课程模块', '示例学分'],
      ['通识教育', '40'],
      ['专业课程', '82'],
      ['实践教学', '30'],
    ]),
    {
      heading: '八、修读要求',
      body: '示例毕业要求为 152 学分。学生还需提交一项能展示方案设计与验证过程的综合项目。',
    },
    { heading: '九、课程设置对毕业要求支撑矩阵' },
    grid([
      ['课程', ...courses.map((_, i) => '要求 ' + (i + 1))],
      ...courses.map((c, i) => [c, ...courses.map((_, j) => ['H', 'M', 'L', '', ''][(i + j) % 5])]),
    ]),
    { body: 'H、M、L 分别表示高、中、低支撑。' },
    { heading: '课程教学计划' },
    grid([
      '课程编号 课程名称 课程类别 课程性质 学分 总学时 理论学时 实践学时 建议学期 考核方式'.split(
        ' ',
      ),
      ...courses.map((c, i) => {
        const n = 2 + (i % 2)
        return [
          'DEMO-' + (i + 1),
          c,
          i < 3 ? '基础课程' : '专业课程',
          '必修',
          n,
          n * 16,
          n * 8,
          n * 8,
          Math.floor(i / 2) + 1,
          '项目考核',
        ].map(String)
      }),
    ]),
  ]
}
export function selectOptions(html: string, name: string): Option[] {
  const select = Array.from(html.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/gi)).find((m) =>
    new RegExp('(?:name|id)\\s*=\\s*["\']?' + name + '\\b', 'i').test(m[1]),
  )
  const options = new Map<string, string>()
  for (const [, attrs, text] of ((select == null ? undefined : select[2]) || '').matchAll(
    /<option\b([^>]*)>([\s\S]*?)<\/option>/gi,
  )) {
    const value = (
      (attrs.match(/\bvalue\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i) || [])
        .slice(1)
        .find(Boolean) || ''
    ).trim()
    const label = clean(text)
    if (
      value &&
      value !== '-1' &&
      label &&
      !label.includes('请选择') &&
      !/\bdisabled\b/i.test(attrs) &&
      !options.has(value)
    )
      options.set(value, label)
  }
  return Array.from(options, ([value, label]) => ({ label, value }))
}
function alignment(attrs: string) {
  const m = attrs.match(/(?:\balign\s*=\s*["']?|text-align\s*:\s*)(left|right|center|justify)\b/i)
  return m ? m[1].toLowerCase() : ''
}
function readable(html: string) {
  return html
    .split(/<br\b[^>]*>|<\/p\s*>/i)
    .map(clean)
    .filter(Boolean)
    .join('\n')
    .replace(/&quot;/gi, '"')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(x[\da-f]+|\d+);/gi, (_, v: string) => {
      const code = Number(v.replace(/^x/i, '0x'))
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
    })
}
function programTable(html: string) {
  const attrs = html.slice(0, html.indexOf('>'))
  const style = attrs.match(/\bwidth\s*:\s*([\d.]+)(px|pt)/i)
  const width = style
    ? Math.floor(+style[1] * (style[2].toLowerCase() === 'pt' ? 4 / 3 : 1))
    : Number((attrs.match(/\bwidth\s*=\s*["']?(\d+)(?:px)?(?=\s|["']|$)/i) || [])[1] || 0)
  const rows: Cell[][] = []
  let inHead = false
  for (const m of html.matchAll(/<\/?thead\b[^>]*>|<tr\b([^>]*)>([\s\S]*?)<\/tr>/gi)) {
    if (!m[2]) {
      if (/thead/i.test(m[0])) inHead = m[0][1] !== '/'
      continue
    }
    const row: Cell[] = []
    for (const [, tag, props, line] of m[2].matchAll(/<t([dh])\b([^>]*)>([\s\S]*?)<\/t[dh]>/gi)) {
      const bold = tag.toLowerCase() === 'h' || /<(?:b|strong)\b/i.test(line)
      const header =
        inHead || (tag.toLowerCase() === 'h' && !/scope\s*=\s*["']?row(?:group)?\b/i.test(props))
      row.push({
        text: readable(line),
        bold,
        header,
        span: Math.min(24, Number((props.match(/colspan\s*=\s*["']?(\d+)/i) || [])[1]) || 1),
        rows: Number((props.match(/rowspan\s*=\s*["']?(\d+)/i) || [])[1]) || 1,
        align: alignment(props) || alignment(m[1]) || (header ? 'center' : 'left'),
      })
    }
    if (row.length) rows.push(row)
  }
  if (!rows.some((row) => row.length > 1 || row[0].span > 1)) return
  return grid(
    rows.map((row) => row.map((cell) => cell.text)),
    rows,
    width,
  )
}
export function parseProgram(html: string, path = 'pyfa/pyfazd_query'): Part[] {
  const base = 'http://jwxt.gdufe.edu.cn/jsxsd/' + path
  const parts: Part[] = []
  const tables: Part[] = []
  const body = ((html.match(/<form\b[^>]*>([\s\S]*?)<\/form>/i) || [])[1] || html)
    .replace(/<(script|style|select|button|head)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<table\b[^>]*>(?:(?!<table\b)[\s\S])*?<\/table>/gi, (t) => {
      const table = programTable(t)
      if (!table) return t
      return '\n#table' + (tables.push(table) - 1) + '\n'
    })
  // Outer one-column tables are layout wrappers in the teaching system.
  const stack: string[] = []
  let level = 0
  for (const line of body.split(/(<\/?(?:h[1-6]|p|li|tr|td|div|table)\b[^>]*>|\n#table\d+\n)/gi)) {
    if (/^<\//.test(line) && /^<\/(?:h[1-6]|p|li|tr|td|div|table)\b/i.test(line)) {
      stack.pop()
      level = 0
      continue
    }
    if (/^<(?:h[1-6]|p|li|tr|td|div|table)\b/i.test(line)) {
      stack.push(alignment(line) || stack[stack.length - 1] || '')
      level = Number((line.match(/^<h(\d)/i) || [])[1]) || 0
      continue
    }
    if (/^\n#table\d+\n$/.test(line)) {
      parts.push(tables[Number(line.slice(7))])
      continue
    }
    if (!line.trim()) continue
    const parsed = documentContent(line, base)
    for (const block of parsed.blocks) {
      if (block.kind === 'image') {
        parts.push({
          picture: parsed.pictures[block.image],
          width: block.width,
          pictureLink: block.link >= 0 ? parsed.attachments[block.link].url : '',
        })
        continue
      }
      if (block.kind !== 'text') continue
      const align = block.align || stack[stack.length - 1] || 'left'
      const runs = block.runs.map((r) => ({
        text: r.text,
        style: r.style,
        url: r.link < 0 ? '' : parsed.attachments[r.link].url,
      }))
      const text = runs
        .map((r) => r.text)
        .join('')
        .trim()
      if (!text) continue
      parts.push(level ? { heading: text, level, align } : { body: text, align, runs })
    }
  }
  return parts
}
function isDocument(html: string) {
  return (
    /mxhDiv|id=["']nr|<h[12]\b/i.test(html) ||
    cells(html).some(
      (r) => r.some((v) => /^课程名(称)?$/.test(clean(v))) && r.some((v) => clean(v) === '学分'),
    )
  )
}
export async function otherProgram(params: Record<string, string>) {
  const html = await request('jspyfa/zypyfa_query', params)
  if (isDocument(html)) return parseProgram(html, 'jspyfa/zypyfa_query')
  const paths = new Set(
    Array.from(
      html.matchAll(
        /["'](?:https?:\/\/jwxt\.gdufe\.edu\.cn)?(?:\/jsxsd\/|\.\.\/)?((?:jspyfa|pyfa)\/[\w./?=&%;+-]+)["']/gi,
      ),
      (m) => m[1].replace(/&amp;/g, '&'),
    ),
  )
  for (const path of paths) {
    if (/\.\.|pyfa_find|zypyfa_query|%2e/i.test(path)) continue
    const detail = await request(path)
    if (isDocument(detail)) return parseProgram(detail, path)
  }
  if (/没有|暂无|无记录|未查询到/.test(clean(html))) return []
  throw Error('未能读取教务系统返回的培养方案')
}
