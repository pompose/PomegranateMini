import type { Row } from './academic'
import { Course, semester } from './calendar'
import { Exam, validExam, localDate } from './study'

export type Choice = { teachers: string; row: number }
export type Table = { term: string; records: string[][]; choices: Record<string, Choice> }
const header = '课程编号 课程名称 开课院系 授课教师 教学班名称 考场所在校区 考试日期 考试时间'.split(' ')
function entry(record: string[]): Exam {
  const [from, to] = record[7].split(/[~～]/).map(s => s.trim().replace(/^(\d\d:\d\d):00$/, '$1'))
  return { id: record[0], date: record[6], from, to, room: '', campus: '', imported: true }
}
export function parseExamTable(rows: string[][]): Table {
  const title = rows.length && /(\d{4})-(\d{4})学年第([一二])学期/.exec(rows[0][0])
  if (!title || +title[1] < 1000 || +title[1] + 1 !== +title[2] || rows.length < 3 ||
      rows[1].length !== 8 || header.some((label, i) => rows[1][i] !== label)) throw Error('考试表格式不正确')
  const records = rows.slice(2)
  for (const row of records) {
    if (row.length !== 8 || !row[1].trim() || row[7].split(/[~～]/).length !== 2 ||
        !validExam(entry(row)) || !title.slice(1, 3).includes(row[6].slice(0, 4))) throw Error('考试记录不正确')
  }
  return { term: title[1] + '-' + title[2] + (title[3] === '一' ? '-1' : '-2'), records, choices: {} }
}

export function courseKey(name: string) {
  return name.replace(/\s/g, '').replace(/（/g, '(').replace(/）/g, ')')
    .replace(/Ⅰ/g, 'I').replace(/Ⅱ/g, 'II').replace(/Ⅲ/g, 'III').replace(/Ⅳ/g, 'IV')
}
function teacherKey(name: string) {
  const title = /(?:[（(]\s*)?(?:副教授|教授|讲师|助教|(?:助理|特聘|副)?研究员|研究实习员)\s*[）)]?$/
  const names = name.split(/[、,，;；/\r\n]+/).map(s => s.trim().replace(title, '').trim() || s.trim())
  return [...new Set(names.filter(Boolean))].sort().join(',')
}
export function covered(row: Row, published: Row[]) {
  return published.some(r => !!r.exam && !r.exam.imported &&
    (courseKey(row.title) === courseKey(r.title) || !!row.exam && !!row.exam.id && row.exam.id === r.exam.id))
}

export function matchExams(table: Table, courses: Course[]) {
  const enrolled = new Map<string, Course[]>()
  for (const course of courses) {
    if (course.badge === '蹭') continue
    const key = courseKey(course.title)
    if (!enrolled.has(key)) enrolled.set(key, [])
    enrolled.get(key)!.push(course)
  }
  // A time slot may contain several teachers and several classes on either campus.
  const slots = new Map<string, Map<string, number[]>>()
  table.records.forEach((record, i) => {
    const name = courseKey(record[1])
    const e = entry(record)
    const id = JSON.stringify([e.id, e.date, e.from, e.to])
    if (!slots.has(name)) slots.set(name, new Map())
    const byTime = slots.get(name)!
    if (!byTime.has(id)) byTime.set(id, [])
    byTime.get(id)!.push(i)
  })
  return [...slots].flatMap(([name, byTime]) => {
    const lessons = enrolled.get(name) || []
    const team = new Set(lessons.map(c => teacherKey(c.teacher || '')).filter(Boolean))
    const teachers = JSON.stringify([...team].sort())
    const matches = (i: number) => team.has(teacherKey(table.records[i][3]))
    const options = [...byTime.values()]
    const title = lessons.length ? lessons[0].title : table.records[options[0][0]][1]
    const candidates = !lessons.length ? [] : team.size ? options.filter(ids => ids.some(matches)) : options
    const key = 'course:' + name
    const saved = table.choices[key]
    const choice = saved && saved.teachers === teachers ? saved : null
    return options.map(ids => {
      const row = ids[0]
      const exam = entry(table.records[row])
      const preferred = ids.filter(matches)
      const campuses = (preferred.length ? preferred : ids).map(i => table.records[i][5]).filter(Boolean)
      exam.campus = [...new Set(campuses)].join('、')
      const classes = new Map<string, Set<string>>()
      const departments = new Set<string>()
      for (const i of ids.slice().sort((a, b) => Number(matches(b)) - Number(matches(a)))) {
        const [, , dept, teacher, group, campus] = table.records[i]
        if (dept) departments.add(dept)
        const label = [teacher || '未注明教师', campus].filter(Boolean).join(' · ')
        if (!classes.has(label)) classes.set(label, new Set())
        group.split(/[,，;；\n]/).map(g => g.trim()).filter(Boolean).forEach(g => classes.get(label)!.add(g))
      }
      const details = [...classes].map(([who, groups]) => [who, [...groups].sort().join('、')].filter(Boolean).join(' · ')).join('\n')
      const selected = choice ? choice.row === row : candidates.length === 1 && candidates[0] === ids
      return { title, exam, detail: details, department: [...departments].join('、'), key, row, teachers,
        enrolled: !!lessons.length, selected, review: !!lessons.length && !choice && candidates.length !== 1 }
    })
  }).sort((a, b) => (a.exam.date + a.exam.from).localeCompare(b.exam.date + b.exam.from) ||
    a.title.localeCompare(b.title) || a.exam.id.localeCompare(b.exam.id))
}
export type Options = ReturnType<typeof matchExams>

export function mergeExams(official: Row[], manual: Row[], options: Options, show: boolean, hasCourses: boolean) {
  const personal = official.concat(manual.filter(r => !covered(r, official)))
  const selected = options.filter(o => o.selected)
  const browse = !!options.length && !hasCourses && !personal.length && !selected.length
  const imports = browse ? options : !official.length || show ? selected : []
  const rows = personal.concat(imports.filter(r => !covered(r, personal)).map(({ title, exam, detail }) => ({ title, exam, detail })))
  return { rows, browse }
}

export function cetTimes(name: string, term: string, schedule?: { name: string; rows: Row[] }) {
  const text = name.toLowerCase().replace(/[\s()（）\-－–]+/g, '')
  const cet = /^(?:cet(set)?([46])|(?:全国)?(?:大学)?(?:英语)?([四六46])级)(?:考试)?(口语|口试|笔试)?(?:考试)?$/.exec(text)
  const other = /^(?:全国)?(?:大学)?(日语|德语|俄语|cjt|phd|crt)([四六46])级?(?:考试)?(?:笔试)?(?:考试)?$/.exec(text)
  if (!cet && !other) return null
  const four = /[四4]/.test(text)
  const oral = !!cet && !!(cet[1] || cet[4] && cet[4] !== '笔试')
  const row = schedule && schedule.rows[(oral ? 2 : 0) + (four ? 0 : 1)]
  let date = ''
  if (row && schedule) {
    const year = schedule.name.match(/\d{4}/)
    const day = row.detail.match(/^(?:(\d{4})[-年])?(\d{1,2})[-月](\d{1,2})/)
    if (day && (day[1] || year)) {
      const d = (day[1] || year![0]) + '-' + day[2].padStart(2, '0') + '-' + day[3].padStart(2, '0')
      const languages = [/日语|cjt/i, /德语|phd/i, /俄语|crt/i]
      if (semester(localDate(d)) === term && (!other || (+day[2] === 6 &&
          languages.some(re => re.test(other[1]) && re.test(row.detail))))) date = d
    }
  }
  return { date, oral, from: four ? '09:00' : '15:00', to: other ? (four ? '11:10' : '17:10') : four ? '11:20' : '17:25' }
}
