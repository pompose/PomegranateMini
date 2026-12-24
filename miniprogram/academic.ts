import { serviceRequest } from './campus-network'
import { enrollmentPlan, exemption, audit, reportPath, demoReport } from './records'
import { progress, course, numeric, alertRow } from './progress'
import { parseMeeting, meetingRow } from './school'
import { Grade, Exam, examRange, calendarRange } from './study'
import { monday, shift } from './calendar'
import { Course } from './calendar'
const base = 'http://jwxt.gdufe.edu.cn/jsxsd/'
export type Row = {
  groups?: string[]
  hint?: string
  landmark?: boolean
  roomQuery?: string
  author?: string
  company?: string
  application?: { teacher: string; date: string; reason: string; assessment: string; status: string }
  department?: string
  facts?: string[][]
  metrics?: string[][]
  report?: string
  code?: string
  progress?: ReturnType<typeof progress>['progress']
  term?: string
  pages?: number
  title: string
  detail: string
  value?: string
  more?: string
  url?: string
  resourceId?: string
  grade?: Grade
  exam?: Exam
  meeting?: Course & { clazz: string }
}
let cookies: Record<string, string> = {}
let generation = 0
export function clearSession() {
  cookies = {}
  generation++
}
// Keep an existing account usable if the user leaves the login page.
export function startLogin() {
  const previous = cookies
  clearSession()
  return () => {
    clearSession()
    cookies = previous
  }
}
export function request(
  path: string,
  form?: Record<string, string>,
  image = false,
  user?: string,
): Promise<string> {
  const version = generation
  const notice = path.startsWith('/4133/')
  return new Promise((resolve, reject) => {
    serviceRequest({
      url: notice ? 'https://jwc.gdufe.edu.cn' + path : base + path,
      method: form ? 'POST' : 'GET',
      responseType: image || path.startsWith('xsxk') ? 'arraybuffer' : 'text',
      dataType: '其他',
      timeout: 45000,
      data: form,
      header: notice
        ? {}
        : {
            'content-type': 'application/x-www-form-urlencoded',
            Cookie: Object.entries(cookies)
              .map(([k, v]) => k + '=' + v)
              .join('; '),
          },
      success: (r) => {
        if (version !== generation) return reject(new Error('会话已切换'))
        if (!notice)
          for (const entry of r.cookies || []) {
            const pair = entry.split(';')[0],
              at = pair.indexOf('=')
            if (at > 0) cookies[pair.slice(0, at)] = pair.slice(at + 1)
          }
        if (r.statusCode >= 400) return reject(new Error('请求失败 ' + r.statusCode))
        if (image) {
          const bytes = new Uint8Array(r.data as ArrayBuffer)
          const mime =
            bytes[0] === 255 && bytes[1] === 216
              ? 'jpeg'
              : bytes[0] === 137 && bytes[1] === 80
                ? 'png'
                : bytes[0] === 71 && bytes[1] === 73
                  ? 'gif'
                  : ''
          if (!mime) return reject(new Error('验证码响应异常'))
          return resolve(
            'data:image/' + mime + ';base64,' + wx.arrayBufferToBase64(r.data as ArrayBuffer),
          )
        }
        const html = String(r.data)
        if ((!form || !form.PASSWORD) && (/name=["']PASSWORD["']/i.test(html) ||
          (!path.startsWith('xsxk') && /LoginToXkLdap/i.test(html)) ||
          /<form\b[^>]*LoginToXkLdap/i.test(html)))
          return reject(new Error('请重新登录教务系统'))
        resolve(html)
      },
      fail: (e) => reject(new Error(e.errMsg)),
    }, notice ? undefined : user || (form && form.USERNAME) || (wx.getStorageSync && wx.getStorageSync('account')))
  })
}
export function clean(s: string) {
  return s
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
}
export async function login(USERNAME: string, PASSWORD: string, RANDOMCODE: string) {
  const html = await request('xk/LoginToXkLdap', { USERNAME, PASSWORD, RANDOMCODE })
  const msg = html.match(/<font[^>]*>([\s\S]*?)<\/font>/i)
  if (/LoginToXkLdap|验证码错误|密码错误|登录失败/i.test(html))
    throw Error(clean((msg == null ? undefined : msg[1]) || '登录失败'))
}
export function cells(html: string) {
  return Array.from(html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi), (r) =>
    Array.from(r[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi), (c) => c[1]),
  )
}
export function timetableData(html: string) {
  const body = html.match(/<table\b[^>]*\bid\s*=\s*["']?kbtable\b[^>]*>([\s\S]*?)<\/table>/i)
  if (!body) throw Error('未获取到课表，请检查登录状态')
  const table = cells(body[1])
  const last = table[table.length - 1]
  const value = last && last.length && last.length < 7 ? clean(last[last.length - 1]) : ''
  const note = /^未安排时间课程[：:]$/.test(value) ? '' : value
  const rows = table.filter((r) => r.length >= 7)
  if (!rows.length) throw Error('课表格式异常')
  const courses: Course[] = []
  rows.forEach((row) =>
    row.slice(-7).forEach((cell, day) => {
      const div = cell.match(/<div[^>]*\bkbcontent\b[^>]*>([\s\S]*?)<\/div>/i)
      if (!div) return
      for (const part of div[1].split(/-{2,}/)) {
        const fields: Record<string, string> = {}
        const text = clean(
          part.replace(
            /<font[^>]*title=["']([^"']+)["'][^>]*>([\s\S]*?)<\/font>/gi,
            (_, key, value) => {
              fields[key] = clean(value)
              return ''
            },
          ),
        )
        const title = text.split('[')[0].trim()
        if (!title) continue
        const range = (text + ' ' + fields['周次(节次)']).match(/\[([\d,，、－—–\- ]+)\]\s*节?/)
        if (!range) throw Error('无法识别课程节次：' + title)
        const sections = range[1].split(/[,，、]/).flatMap((s) => {
          const nums = s.split(/[-－—–]/).map(Number)
          const [a, b] = nums
          if (nums.length !== 2) return nums
          if (b <= a || a < 1 || b > 12) throw Error('节次超出范围')
          return Array.from({ length: b - a + 1 }, (_, i) => i + a)
        })
        if (sections.some((n, i) => n < 1 || n > 12 || (i > 0 && n <= sections[i - 1])))
          throw Error('节次超出范围')
        courses.push({
          day,
          title,
          sections,
          teacher: fields['老师'] || '',
          room: fields['教室'] || '',
          weeks: fields['周次(节次)'] || '',
        })
      }
    }),
  )
  return { courses: [...new Map(courses.map((c) => [JSON.stringify(c), c])).values()], note }
}
export function timetable(html: string) {
  return timetableData(html).courses
}
export const fetchCourses = async (term: string) =>
  timetableData(await request('xskb/xskb_list.do?xnxq01id=' + term))
export function records(html: string, type: string): Row[] {
  const tables = html.match(/<table\b[^>]*>[\s\S]*?<\/table>/gi)
  if (!tables) throw Error('未找到数据表，请检查登录状态')
  const result: Row[] = []
  if (type === '毕业审核') {
    const auditTables = tables.filter((t) => /Nsb_r_list/i.test(t))
    const table = auditTables[1] || auditTables[0]
    if (!table) return []
    for (const raw of cells(table).slice(1)) {
      if (raw.length < 8) continue
      const href = ((raw[8] || '').match(/href=["']([^>]*?)["'][^>]*>/i) || [])[1] || ''
      const link = ((raw[8] || '').match(/\(\s*['"]([^'"]+)['"]\s*\)/) || [])[1] || href
      result.push(audit(raw.map(clean), reportPath(link)))
    }
    return result
  }
  if (type === '学业进度' || type === '学业预警') {
    for (const table of tables) {
      if (!/Nsb_r_list/i.test(table)) continue
      const rows = cells(table).map((row) => row.map(clean))
      if (type === '学业预警') {
        const pages = Number((clean(html).match(/共\s*(\d+)\s*页/) || [])[1] || 1)
        for (const row of rows.slice(1))
          if (row.length >= 8) result.push(alertRow(row[1], row[4], row[6], row[7], pages))
      } else if (rows.length >= 3) {
        const totals = rows[rows.length - 1]
        const courses = rows
          .slice(2, -1)
          .filter((r) => r.length >= 9)
          .map((r, i) => course(i, r[2], r[3], r[1], numeric(r[4]), numeric(r[8]), r[5], r[6]))
        result.push(
          progress(
            rows[0][0],
            numeric(totals[totals.length - 2]),
            numeric(totals[totals.length - 1]),
            courses,
          ),
        )
      }
    }
    return result
  }
  if (type === '全校课表') {
    const grid = tables.find((t) => /kbtable/i.test(t))
    if (!grid) throw Error('未找到全校课表')
    const [days, slots, ...rows] = cells(grid)
    const labels = Array.from(grid.matchAll(/<th\b([^>]*)>([\s\S]*?)<\/th>/gi))
      .slice(0, days.length)
      .flatMap((m) =>
        /[一二三四五六日天]/.test(clean(m[2]))
          ? Array(Number((m[1].match(/colspan=["']?(\d+)/i) || [])[1] || 1)).fill(clean(m[2]))
          : [],
      )
    for (const row of rows)
      row.slice(1).forEach((cell, i) => {
        for (const entry of cell.matchAll(/<div[^>]*\bkbcontent1\b[^>]*>([\s\S]*?)<\/div>/gi)) {
          const lines = entry[1]
            .split(/<br\s*\/?\s*>|\n/i)
            .map(clean)
            .filter(Boolean)
          const m = parseMeeting(clean(row[0]), labels[i] || '', clean(slots[i + 1] || ''), lines)
          if (m) result.push(meetingRow(m))
        }
      })
    return result
  }
  const teacherPages =
    type === '教师信息' ? Number((clean(html).match(/共\s*(\d+)\s*页/) || [])[1]) || 1 : 1
  for (const table of tables) {
    if (['成绩', '考试安排', '全校课表'].includes(type) && !/(dataList|kbtable)/i.test(table))
      continue
    const [head, ...data] = cells(table).map((r) => r.map(clean))
    if (!head) continue
    for (const row of data) {
      if (row.length < 2 || !row.join('')) continue
      if (type === '执行计划' || type === '免听申请') {
        if (type === '执行计划' && row.length >= 10 && row[3] && Number.isFinite(+row[5]))
          result.push(enrollmentPlan(row))
        if (type === '免听申请' && row.length >= 12 && row[3] && Number.isFinite(+row[7]))
          result.push(exemption(row))
        continue
      }
      const more = row
        .map((v, i) => (v ? (head[i] || '') + '  ' + v : ''))
        .filter(Boolean)
        .join('\n')
      if (type === '教师信息' && row.length >= 4) {
        if (!row[1] || !row[2]) continue
        result.push({
          pages: teacherPages,
          title: row[2],
          department: row[3],
          detail: [row[3], '工号 ' + row[1]].filter(Boolean).join(' · '),
          resourceId: row[1],
          more,
        })
        continue
      }
      if (type === '等级成绩' && row.length >= 9) {
        result.push({ title: row[1], detail: row[8], value: row[4], more })
        continue
      }
      if (type === '成绩' && row.length >= 9)
        result.push({
          title: row[3],
          detail: row[1] + ' · ' + row[8] + ' 学分',
          value: row[7],
          grade: {
            term: row[1],
            id: row[2],
            regular: row[4], lab: row[5], final: row[6],
            hours: row[9], assessment: row[10], category: row[12], elective: row[13],
            credits: row[8],
            attribute: row[11] || '',
            kind: row[14] || '',
            mark: row[15] || '',
            note: row[16] || '',
          },
          more,
        })
      else if (type === '考试安排') {
        const range = examRange(row[3] || '')
        if (range && row.length >= 6)
          result.push({
            title: row[2],
            detail: row.slice(3, 6).join('  '),
            more,
            exam: {
              ...range,
              id: row[1],
              campus: row[4] === '佛山校区' ? row[4] : '广州校区',
              room: row[5],
            },
          })
      } else {
        const i = /^\d+$/.test(row[0]) ? 1 : 0
        if (row[i])
          result.push({
            title: row[i],
            detail: row
              .slice(i + 1)
              .filter(Boolean)
              .join(' · '),
            more,
          })
      }
    }
  }
  return result
}
export async function query(type: string, term: string, keyword = '', page = 1, field = 0) {
  if (type === '教学通知') {
    const html = await request('/4133/list' + page + '.psp')
    return notices(html)
  }
  const api: Record<string, [string, Record<string, string>?]> = {
    成绩: ['kscj/cjcx_list'],
    等级成绩: ['kscj/djkscj_list'],
    考试安排: ['xsks/xsksap_list', { xqlbmc: '', xnxqid: term, xqlb: '' }],
    免听申请: ['kscj/mtsq_list', { xnxqid: term }],
    全校课表: ['kbcx/kbxx_kc_ifr', { xnxqh: term }],
    教师信息: ['jsxx/jsxx_list', { jsxm: keyword, pageIndex: String(page) }],
    执行计划: ['pyfa/pyfa_query'],
    学业进度: ['pyfa/xyjdcx?type=cx', { xdlx: String(field) }],
    学业预警: ['xsxj/xsyjxx.do', { pageIndex: String(page) }],
  }
  if (!api[type]) throw Error('该功能尚未移植')
  return records(await request(...api[type]), type)
}
export async function fetchCalendar(term: string) {
  return calendarRange(await request('jxzl/jxzl_query', { xnxq01id: term }))
}
export function firstMonday(first: string) {
  const [y, m, d] = first.split('-').map(Number)
  return +monday(shift(new Date(y, m - 1, d), 3))
}

export function notices(html: string): Row[] {
  const list = (html.match(/<ul[^>]*news_list[^>]*list2[^>]*>([\s\S]*?)<\/ul>/i) || [])[1] || html
  const rows: Row[] = []
  for (const li of list.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
    const a = li[1].match(/<a\b([^>]*)>([\s\S]*?)<\/a>/i)
    if (!a) continue
    const href = (a[1].match(/href=["']([^"']+)["']/i) || [])[1]
    if (!href || !/^(?:https?:\/\/|\/(?!\/))/i.test(href)) continue
    const title = clean((a[1].match(/title=["']([^"']+)["']/i) || [])[1] || a[2])
    const date = ((clean(li[1]).match(/\d{4}[-./]\d{2}[-./]\d{2}/) || [])[0] || '').replace(
      /[./]/g,
      '-',
    )
    if (title && date)
      rows.push({
        title,
        detail: date,
        url: href.startsWith('/')
          ? 'https://jwc.gdufe.edu.cn' + href
          : href.replace('http://jwc.gdufe.edu.cn/', 'https://jwc.gdufe.edu.cn/'),
      })
  }
  return rows
}

export function clearReport() {
  const fs = wx.getFileSystemManager && wx.getFileSystemManager()
  if (fs) fs.unlink({ filePath: wx.env.USER_DATA_PATH + '/graduation-audit.pdf', fail: () => {} })
}
export async function openReport(path: string, minor: boolean, active: () => boolean) {
  const id = generation
  const data =
    path === 'demo'
      ? demoReport(minor)
      : await new Promise<ArrayBuffer>((resolve, reject) => {
          if (!path || path.includes('..') || path.startsWith('/') || path.includes(':'))
            return reject(Error('无效的报告地址'))
          serviceRequest({
            url: base + path,
            responseType: 'arraybuffer',
            header: {
              Cookie: Object.entries(cookies)
                .map(([k, v]) => k + '=' + v)
                .join('; '),
            },
            success: (r) => {
              const buffer = r.data as ArrayBuffer
              if (
                r.statusCode !== 200 ||
                String.fromCharCode(...new Uint8Array(buffer).slice(0, 5)) !== '%PDF-'
              )
                reject(Error('未获取到 PDF，请检查登录状态'))
              else resolve(buffer)
            },
            fail: (e) => reject(Error(e.errMsg)),
          }, wx.getStorageSync && wx.getStorageSync('account'))
        })
  if (!active()) return
  if (id !== generation) throw Error('会话已切换')
  const fs = wx.getFileSystemManager(),
    filePath = wx.env.USER_DATA_PATH + '/graduation-audit.pdf'
  fs.writeFileSync(filePath, data, 'utf8')
  return new Promise<void>((resolve, reject) =>
    wx.openDocument({
      filePath,
      fileType: 'pdf',
      success: () => resolve(),
      fail: (e) => {
        fs.unlink({ filePath })
        reject(Error(e.errMsg))
      },
    }),
  )
}
