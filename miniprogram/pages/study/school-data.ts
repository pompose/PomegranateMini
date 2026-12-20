import type { Row } from '../../academic'
import { emptyFilters, meetingRow } from '../../school'
import { owner, key, toast, Tap } from '../../state'
import { enterLayer, promptActions } from '../../navigation'

const days = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY']
const limit = 16 * 1024 * 1024
type Summary = { term: string; courses: number; sessions: number }
type Entry = {
  name: string
  teacher: string | null
  classroom: string | null
  clazz?: string | null
  weeksString: string
  dayOfWeek: string
  sections: number[]
  isAudited?: boolean
  isFromSelection?: boolean
}
function check(ok: unknown): asserts ok {
  if (!ok) throw Error('无效的全校课表文件')
}
function text(v: unknown) {
  check(v == null || typeof v === 'string')
  return v || ''
}
export function decodeSchool(raw: string) {
  const file = JSON.parse(raw)
  check(file.version === 1)
  const { semester, courses } = file.schoolTimetable
  const { year, term } = semester
  check(
    Number.isInteger(year) && year >= 1000 && year <= 9998 && ['First', 'Second'].includes(term),
  )
  check(Array.isArray(courses) && courses.length)
  const rows = courses.map((c: Entry) => {
    const day = days.indexOf(c.dayOfWeek)
    check(day >= 0 && text(c.name).trim() && typeof c.weeksString === 'string')
    check(
      !c.isAudited &&
        !c.isFromSelection &&
        Array.isArray(c.sections) &&
        c.sections.every((n) => Number.isInteger(n) && n > 0 && n <= 99),
    )
    return meetingRow({
      title: c.name,
      day,
      teacher: text(c.teacher),
      room: text(c.classroom),
      weeks: c.weeksString,
      clazz: text(c.clazz),
      sections: c.sections,
    })
  })
  return { term: year + '-' + (year + 1) + '-' + (term === 'First' ? 1 : 2), rows }
}
function directory() {
  return wx.env.USER_DATA_PATH + '/school-' + encodeURIComponent(owner())
}
function path(term: string) {
  check(/^\d{4}-\d{4}-[12]$/.test(term))
  return directory() + '/小石榴-全校课表-' + term + '.json'
}
function summary(term: string, rows: Row[]) {
  return { term, courses: new Set(rows.map((r) => r.title)).size, sessions: rows.length }
}
const prefix = () => 'schoolMeta:' + owner() + ':'
export function schoolSavedAt(term: string) {
  return Number((wx.getStorageSync(prefix() + term) || {}).savedAt) || 0
}
export function isImported(term: string) {
  return !!(wx.getStorageSync(prefix() + term) || {}).imported
}
export function saveSchool(term: string, rows: Row[], imported = false) {
  const year = Number(term.slice(0, 4))
  const semester = { year, term: term.endsWith('-1') ? 'First' : 'Second' }
  const courses = rows.map(({ meeting: m }) => {
    check(m && days[m.day] && m.title.trim())
    return {
      name: m.title,
      teacher: m.teacher || null,
      classroom: m.room || null,
      clazz: m.clazz || null,
      weeksString: m.weeks,
      dayOfWeek: days[m.day],
      sections: m.sections,
    }
  })
  check(courses.length)
  const raw = JSON.stringify({ version: 1, schoolTimetable: { semester, courses } })
  const fs = wx.getFileSystemManager(),
    dest = path(term),
    tmp = dest + '.part'
  try {
    fs.accessSync(directory())
  } catch {
    fs.mkdirSync(directory(), true)
  }
  fs.writeFileSync(tmp, raw, 'utf8')
  try {
    const stat = fs.statSync(tmp) as WechatMiniprogram.Stats
    check(stat.size <= limit)
    fs.renameSync(tmp, dest)
  } catch (e) {
    fs.unlinkSync(tmp)
    throw e
  }
  wx.setStorageSync(prefix() + term, { ...summary(term, rows), imported, savedAt: Date.now() })
}
export function readSchool(term: string): Row[] | null {
  try {
    const raw = wx.getFileSystemManager().readFileSync(path(term), 'utf8') as string
    const result = decodeSchool(raw)
    return result.term === term ? result.rows : null
  } catch {
    return null
  }
}
function saved(): Summary[] {
  const p = prefix()
  if (!wx.getStorageInfoSync) return []
  return wx
    .getStorageInfoSync()
    .keys.filter((k) => k.startsWith(p))
    .sort()
    .reverse()
    .map((k) => wx.getStorageSync(k) as Summary)
    .filter((s) => s && s.term)
}
type Host = {
  data: { terms: string[]; sheet: string; schoolBusy: boolean }
  setData(data: Record<string, unknown>): void
  ask(p: Parameters<typeof promptActions.ask>[0]): void
  reload(): void
}
function select(h: Host, term: string) {
  const terms = [...new Set([...h.data.terms, term])].sort().reverse()
  h.setData({
    terms,
    term,
    termIndex: terms.indexOf(term),
    word: '',
    sheet: '',
    school: { ...emptyFilters },
  })
  h.reload()
}
export const schoolData = { schoolDisk: false, schoolSaved: [] as Summary[], schoolBusy: false }
export const schoolDataActions = {
  openSchoolData(this: Host) {
    enterLayer(this, '.panel')
    this.setData({
      sheet: '本地课表',
      schoolSaved: saved(),
      schoolDisk: !!wx.canIUse && wx.canIUse('saveFileToDisk'),
    })
  },
  importSchool(this: Host) {
    if (this.data.schoolBusy) return
    const who = owner()
    this.setData({ schoolBusy: true })
    wx.chooseMessageFile({
      count: 1,
      type: 'file',
      extension: ['json'],
      success: (res) => {
        if (owner() !== who || this.data.sheet !== '本地课表') return
        try {
          const f = res.tempFiles[0]
          check(f.size <= limit)
          const { term, rows } = decodeSchool(
            wx.getFileSystemManager().readFileSync(f.path, 'utf8') as string,
          )
          this.ask({
            title: '导入全校课表',
            content:
              '导入 ' + term + ' 学期的 ' + rows.length + ' 次排课？这会替换本地同学期的全校课表。',
            success: (r) => {
              if (!r.confirm || owner() !== who) return
              try {
                saveSchool(term, rows, true)
                select(this, term)
              } catch {
                toast('保存失败，请检查可用空间')
              }
            },
          })
        } catch {
          toast('请选择全校课表 JSON 文件（最大 16 MB）')
        }
      },
      fail: (e) => {
        if (!e.errMsg.includes('cancel')) toast('打开文件失败')
      },
      complete: () => this.setData({ schoolBusy: false }),
    })
  },
  schoolFile(this: Host, e: Tap) {
    if (this.data.schoolBusy) return
    const { term, action } = e.currentTarget.dataset
    const who = owner()
    if (action === 'delete') {
      this.ask({
        title: '删除本地课表',
        content: '确定删除 ' + term + ' 学期的本地全校课表？',
        success: (r) => {
          if (!r.confirm || owner() !== who) return
          try {
            wx.getFileSystemManager().unlinkSync(path(term))
            wx.removeStorageSync(prefix() + term)
            wx.removeStorageSync('study:全校课表:' + key(term))
            this.setData({ schoolSaved: saved() })
            toast('已删除本地课表')
          } catch {
            toast('删除失败')
          }
        },
      })
      return
    }
    if (!action) return select(this, term)
    const filePath = path(term)
    if (action === 'export' && wx.saveFileToDisk && wx.canIUse('saveFileToDisk')) {
      wx.saveFileToDisk({
        filePath,
        success: () => toast('已导出全校课表'),
        fail: (e) => {
          if (!e.errMsg.includes('cancel')) toast('导出失败，可使用复制 JSON')
        },
      })
      return
    }
    try {
      const data = wx.getFileSystemManager().readFileSync(filePath, 'utf8') as string
      wx.setClipboardData({ data, fail: () => toast('复制失败，请使用电脑版导出') })
    } catch {
      toast('读取课表失败')
    }
  },
}
