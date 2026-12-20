import { key, owner, lessons } from '../../state'
import type { Row } from '../../academic'
import { Options, Table, courseKey, covered, matchExams } from '../../exam-import'

export const manualExams = (term: string): Row[] => wx.getStorageSync('manual:' + key(term)) || []
const meta = (term: string) => 'examTable:' + key(term)
const file = (term: string) => {
  if (!/^\d{4}-\d{4}-[12]$/.test(term)) throw Error('无效学期')
  return wx.env.USER_DATA_PATH + '/exam-' + encodeURIComponent(owner()) + '-' + term + '.json'
}
export function readTable(term: string): Table | null {
  if (!wx.getStorageSync(meta(term))) return null
  const raw = wx.getFileSystemManager().readFileSync(file(term), 'utf8') as string
  const table = JSON.parse(raw) as Table
  if (table.term !== term || !Array.isArray(table.records)) throw Error('无效考试表')
  return table
}
// The school table can exceed the storage limit for a single preference.
export function saveTable(table: Table) {
  const fs = wx.getFileSystemManager()
  const path = file(table.term)
  const previous = wx.getStorageSync(meta(table.term))
  try {
    fs.writeFileSync(path + '.part', JSON.stringify(table), 'utf8')
    wx.setStorageSync(meta(table.term), table.records.length)
    fs.renameSync(path + '.part', path)
  } catch (e) {
    try { fs.unlinkSync(path + '.part') } catch {}
    if (previous) wx.setStorageSync(meta(table.term), previous)
    else wx.removeStorageSync(meta(table.term))
    throw e
  }
}
export function clearExamData(term: string, kind: string) {
  if (kind === '预排') {
    const fs = wx.getFileSystemManager()
    let exists = true
    try { fs.accessSync(file(term)) } catch { exists = false }
    if (exists) fs.unlinkSync(file(term))
    wx.removeStorageSync(meta(term))
  } else if (kind === '手动') wx.removeStorageSync('manual:' + key(term))
  else if (kind === '教务') {
    wx.removeStorageSync('study:考试安排:' + key(term))
    wx.removeStorageSync('study:考试安排:' + key(term) + ':time')
  }
}

export function examTerms(terms: string[]) {
  const all = new Set(terms)
  const keys = wx.getStorageInfoSync ? wx.getStorageInfoSync().keys : []
  for (const k of keys) {
    for (const prefix of ['manual:', 'study:考试安排:', 'examTable:']) {
      const start = prefix + owner() + ':'
      if (k.startsWith(start) && /^\d{4}-\d{4}-[12]$/.test(k.slice(start.length))) all.add(k.slice(start.length))
    }
  }
  return [...all].sort().reverse().map(term => {
    const cached = wx.getStorageSync('study:考试安排:' + key(term))
    const sources = [
      { kind: '教务', count: cached ? cached.length : 0 },
      { kind: '手动', count: manualExams(term).length },
      { kind: '预排', count: Number(wx.getStorageSync(meta(term))) },
    ].filter(s => s.count > 0)
    return { term, sources }
  })
}
export function examCourses(term: string) {
  return lessons(term).filter(c => c.badge !== '蹭')
}
export function examChoices(term: string, rows: Row[], hide: boolean) {
  const used = new Set(rows.map(row => courseKey(row.title)))
  return [...new Set(examCourses(term).map(c => c.title))].filter(t => !hide || !used.has(courseKey(t))).sort()
}
export function visibleOptions(options: Options, official: Row[], only: boolean, word: string) {
  const q = word.trim().toLowerCase()
  return options.filter(o => (!only || o.enrolled) &&
    (!q || [o.title, o.exam.id, o.detail, o.exam.date, o.department].some(s => s.toLowerCase().includes(q))))
    .map(o => ({ ...o, published: covered(o, official) }))
}
export function localExams(term: string) {
  const table = readTable(term)
  const courses = examCourses(term)
  return { table, options: table ? matchExams(table, courses) : [], hasCourses: !!courses.length }
}
