import { serviceRequest } from './campus-network'
import { fetchedAt, remarks } from './career-preview'
import { documentContent } from './document'
import { Row, clean, request } from './academic'
import { phones, sites } from './fixtures'
import { iso } from './study'
import { monday, shift } from './calendar'
export const campuses = ['广州校区', '佛山校区']
export const themes = [
  ['自动', 'AutoMode'],
  ['浅色', 'LightMode'],
  ['深色', 'DarkMode'],
]
export const noticeFilters = ['全部', '今天', '昨天', '本周', '本月']
export const libraryFields = ['关键词', '书名', '作者', 'ISBN']
export const talkStates = ['全部', '待开始', '进行中', '已结束']
export const contactList = (campus: number) =>
  (campus ? phones.slice(4) : phones.slice(0, 4)).map(([title, detail], i) => ({
    title,
    detail,
    icon: ['LocalHospital', 'NotificationImportant', 'LocalPolice', 'LocalPolice'][i],
    hours: i === 2 ? '工作时间 08:30–17:30' : '',
  }))
const icons =
  'NetworkWifi LocalLibrary Portrait Ballot School Stadium OndemandVideo SpaceDashboard AttachMoney AppSettingsAlt'.split(
    ' ',
  )
export const siteGroups = [
  [1, 4, 5, 6, 7],
  [0, 2, 3, 8, 9],
].map((group, i) => ({
  title: ['学习与教务', '校园服务'][i],
  items: group.map((id) => ({
    id,
    title: sites[id][0],
    url: sites[id][1],
    icon: icons[id],
    domain: sites[id][1].split('/')[2],
  })),
}))
// Pinned notices can appear out of order. Stop only when the whole page is old.
export function pastNoticeRange(rows: Row[], filter: number, now = new Date()) {
  const today = iso(now)
  const start = ['', today, iso(shift(now, -1)), iso(monday(now)), today.slice(0, 8) + '01'][filter]
  return (
    !!start &&
    rows.length > 0 &&
    rows.every((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.detail) && r.detail < start)
  )
}
export function filterNotices(rows: Row[], q: string, filter: number, now = new Date()) {
  const today = iso(now),
    yesterday = iso(shift(now, -1)),
    first = iso(monday(now))
  return rows.filter((r) => {
    if (
      ![r.title, r.detail, r.url || ''].some((v) =>
        v.toLowerCase().includes(q.trim().toLowerCase()),
      )
    )
      return false
    const day = r.detail
    return (
      !filter ||
      [
        false,
        day === today,
        day === yesterday,
        day >= first && day <= today,
        day.slice(0, 7) === today.slice(0, 7),
      ][filter]
    )
  })
}
export function publicRequest<T>(url: string, header?: Record<string, string>): Promise<T> {
  return new Promise((resolve, reject) =>
    serviceRequest({
      url,
      header,
      timeout: 20000,
      success: (r) =>
        r.statusCode === 200
          ? resolve(r.data as unknown as T)
          : reject(Error('请求失败 ' + r.statusCode)),
      fail: (e) => reject(Error(e.errMsg)),
    }),
  )
}
export function noticeText(html:string,base='https://jwc.gdufe.edu.cn/',title='') {
  const section = html.split(/<div[^>]*\bid=["']d-container["'][^>]*>/i)[1]
  if (!section) throw Error('未找到通知正文')
  const article =
    section.split(/<div[^>]*(?:wp_articlecontent|v_news_content)[^>]*>/i)[1] || section
  let depth = 1,
    end = article.length
  for (const tag of article.matchAll(/<\/?div\b[^>]*>/gi)) {
    depth += tag[0][1] === '/' ? -1 : 1
    if (!depth) {
      end = tag.index!
      break
    }
  }
  const content = article.slice(0, end)
  const body = content
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .split(/<br\b[^>]*>|<\/(?:p|tr|li|h\d|div)>/i)
    .map(clean)
    .filter(Boolean)
    .join('\n\n')
  return {body,...documentContent(content,base,title)}
}
export async function readNotice(url:string,title='') {
  if (!url.startsWith('https://jwc.gdufe.edu.cn/')) throw Error('请复制原文链接查看')
  return noticeText(await publicRequest<string>(url),url,title)
}
type BookResponse = {
  code: number
  data: {
    holdings?: unknown
    map?: {
      detailInfo?: { map: Record<string, string> }
      baseInfo?: { map: Record<string, string> }
    }
  }
}
export type Copy = { location: string; call: string; mark: string; status: string; due: string }
export type Shelf = { campus: string; copies: Copy[] }
export function parseShelves(encoded: unknown, preferred: number): Shelf[] {
  const books = typeof encoded === 'string' ? JSON.parse(encoded) : encoded
  if (!Array.isArray(books)) throw Error('馆藏明细格式异常')
  const groups = [...campuses, '其他馆藏'].map((campus) => ({ campus, copies: [] as Copy[] }))
  const value = (v: unknown) => clean(String(v == null ? '' : v))
  for (const b of books) {
    const location = value(
      (b == null ? undefined : b.locationName) || (b == null ? undefined : b.location),
    )
    const index = /广州校区|廣州校區/.test(location)
      ? 0
      : /佛山校区|佛山校區/.test(location)
        ? 1
        : 2
    const item = {
      location,
      call: value(b == null ? undefined : b.callNo),
      mark: value(b == null ? undefined : b.shelfMark),
      status: value(b == null ? undefined : b.status),
      due: value(b == null ? undefined : b.dueDate),
    }
    if (/^借出(?: |$)/.test(item.status)) item.status = '已借出'
    if (Object.values(item).some(Boolean)) groups[index].copies.push(item)
  }
  if (preferred === 1) [groups[0], groups[1]] = [groups[1], groups[0]]
  return groups.filter((g) => g.copies.length)
}
export async function bookDetails(id: string, preferred: number) {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) throw Error('馆藏编号无效')
  const base = 'https://lib.gdufe.edu.cn/meta-local/opac/bibs/' + id
  const info = publicRequest<BookResponse>(base + '/infos?detail=true&isMobile=0')
    .then((r) => {
      if (+r.code !== 0 || !r.data.map) throw Error()
      const meta = r.data.map,
        entries = (meta.detailInfo == null ? undefined : meta.detailInfo.map) || {},
        fields = (meta.baseInfo == null ? undefined : meta.baseInfo.map) || {}
      const val = (v: unknown) =>
        clean(Array.isArray(v) ? v.join('、') : String(v == null ? '' : v))
      return {
        title: val(fields.title),
        author: val(fields.author),
        facts: [
          ['出版信息', val(entries['出版发行项'])],
          ['ISBN', val(fields.isbn)],
          ['版次', val(entries['版本说明'])],
          ['载体形态', val(entries['载体形态项'])],
          ['中图分类号', val(entries['中图法分类号'])],
          ['内容简介', val(entries['提要文摘附注'])],
        ].filter((pair) => pair[1]),
      }
    })
    .catch(() => null)
  const shelves = publicRequest<BookResponse>(base + '/holdings?isMobile=0&relateStat=1')
    .then((r) => {
      if (+r.code !== 0) throw Error()
      return parseShelves(r.data.holdings, preferred)
    })
    .catch(() => null)
  const [meta, groups] = await Promise.all([info, shelves])
  return { meta, groups }
}
export type TeacherSection = { heading: string; fields: string[][] }
export function teacherSections(html: string, id: string): TeacherSection[] {
  const table = /<table\b[^>]*no_border_table[^>]*>/i.exec(html)
  if (!table) throw Error('未找到教师信息')
  const body = html.slice(table.index + table[0].length)
  // Keep nested course tables separate from the outer profile rows.
  const rows: string[][] = []
  const rowHtml: string[] = []
  let depth = 0,
    start = 0
  for (const token of body.matchAll(/<\/?(?:table|tr)\b[^>]*>/gi)) {
    const tag = token[0].toLowerCase()
    if (tag.startsWith('<table')) depth++
    else if (tag.startsWith('</table')) {
      if (!depth) break
      depth--
    } else if (!depth) {
      if (tag.startsWith('<tr')) start = token.index || 0
      else {
        rowHtml.push(body.slice(start, token.index))
        rows.push(
          Array.from(
            body.slice(start, token.index).matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi),
            (m) => m[1],
          ),
        )
      }
    }
  }
  if (rows.length < 17) throw Error('教师资料格式有误，请重试')
  const at = (r: number, c: number) => clean((rows[r] || [])[c] || '')
  const last = rows.length - 1
  const courses = (row: number) => {
    const text = rowHtml[row].replace(/^[\s\S]*?<table\b[^>]*>/i, '')
    const result = Array.from(text.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi), (m) => clean(m[1]))
    const fields: string[][] = []
    for (let j = 0; j + 3 < result.length; j += 4)
      fields.push([result[j + 1], result[j + 2] + ' · ' + result[j + 3]])
    return fields
  }
  const sections: TeacherSection[] = []
  function add(heading: string, fields: string[][]) {
    const present = fields.filter((pair) => pair[1] && pair[1] !== '暂无数据')
    if (present.length) sections.push({ heading, fields: present })
  }
  if (at(7, 1) !== '联系方式：')
    add('联系方式', [
      ['电话', at(7, 2)],
      ['邮箱', at(8, 4)],
      ['QQ', at(7, 4)],
      ['微信', at(8, 2)],
    ])
  add('教师资料', [
    ['工号', id],
    ['院系', at(4, 3)],
    ['科室', at(5, 1) === '无' ? '' : at(5, 1)],
    ['职称', at(3, 3)],
    ['职务', at(3, 1)],
    ['教职工类别', at(4, 1)],
    ['学历', at(5, 3)],
    ['学位', at(6, 2)],
    ['研究方向', at(6, 4)],
    ['性别', at(1, 4) === '未说明的性别' ? '' : at(1, 4)],
    ['政治面貌', at(2, 1)],
    ['民族', at(2, 3)],
  ])
  add('近四学期主讲课程', courses(last - 6))
  add('计划开设课程', courses(last - 4))
  add('关于教师', [
    ['个人简介', clean(rows[last - 8].join(' '))],
    ['教学理念', clean(rows[last - 2].join(' '))],
    ['寄语', clean(rows[last].join(' '))],
  ])
  return sections
}
export async function teacherDetails(id: string) {
  return teacherSections(
    await request('jsxx/jsxx_query_detail?jg0101id=' + encodeURIComponent(id)),
    id,
  )
}
export function cetRows(html: string): Row[] {
  const box = html.split(/<div[^>]*main_info_l[^>]*>/i)[1]
  if (!box) throw Error('未找到考试日期')
  const entries = Array.from(box.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi), (m) => m[1])
  const written = clean(entries[0] || '')
    .split('：')
    .pop()
  const oral = Array.from((entries[4] || '').matchAll(/<span[^>]*>([\s\S]*?)<\/span>/gi), (m) =>
    clean(m[1]),
  )
  if (!written || !entries[2]) throw Error('未找到考试日期')
  return ['四级笔试', '六级笔试', '四级口试', '六级口试'].map((title, i) => ({
    title,
    detail: i < 2 ? written + '　' + clean(entries[i + 1]) : oral[i - 2] || '待公布',
  }))
}

export function careerText(html: string, id: string) {
  const json = (html.match(/window\.PAGE_DATA\s*=\s*(\{[^\r\n]*\})\s*;/) || [])[1]
  if (!json) throw Error('未找到招聘简章，可复制原文链接查看')
  return brochure(JSON.parse(json).career, id)
}
type Talk = { career_talk_id: number | string; remark?: string; company_name?: string }
function brochure(talk: Talk, id: string) {
  if (String(talk == null ? undefined : talk.career_talk_id) !== id) throw Error('宣讲会信息不匹配')
  const body = String(talk.remark || '').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
  const text = body
    .split(/<\/?(?:p|div|br|li|tr|h[1-6])\b[^>]*>/gi)
    .map(clean)
    .filter(Boolean)
    .join('\n')
  return {
    ...documentContent(body, 'https://grad.gdufe.edu.cn/detail/career?id='+id),
    employer:talk.company_name||'',
    body: [talk.company_name, '招聘简章', text || '就业网暂未发布文字简章。']
      .filter(Boolean)
      .join('\n\n'),
  }
}
export async function readCareer(id: string) {
  if (!/^\d+$/.test(id)) throw Error('无效的宣讲会编号')
  try {
    return { ...await liveCareer(id), careerDate: '' }
  } catch (error) {
    const age = Date.now() - fetchedAt
    if (remarks[id] == null || age < 0 || age > 7 * 86400000 ||
        !wx.getAccountInfoSync || wx.getAccountInfoSync().miniProgram.envVersion !== 'develop') throw error
    const careerDate = new Date(fetchedAt + 8 * 3600000).toISOString().slice(0, 10)
    return { ...brochure({ career_talk_id: id, remark: remarks[id] }, id), careerDate }
  }
}
async function liveCareer(id: string) {
  const html = await publicRequest<string>('https://grad.gdufe.edu.cn/detail/career?id=' + id)
  // Mobile clients get a JS redirect instead of the desktop PAGE_DATA block.
  const mobile = html.match(
    /location\.href\s*=\s*['"]https:\/\/m\.bysjy\.com\.cn\/student\/chance\/preachmeetingdetails\.html\?([^'"<>]+)['"]/i,
  )
  if (!mobile) return careerText(html, id)
  const query = mobile[1].replace(/&amp;/g, '&')
  const token = (query.match(/(?:^|&)token=([a-zA-Z0-9_-]+)(?:&|$)/) || [])[1]
  if (!token || (query.match(/(?:^|&)career_id=(\d+)(?:&|$)/) || [])[1] !== id)
    throw Error('宣讲会信息不匹配')
  const result = await publicRequest<{ code: number; data: Talk } | string>(
    'https://m.bysjy.com.cn/index.php?r=career/ajaxgetcareerdetail&career_id=' +
      id +
      '&token=' +
      token,
    { Accept: 'application/json' },
  )
  if (typeof result === 'string')
    throw Error('就业网返回了网页，未取得招聘简章')
  if (+result.code !== 1) throw Error('暂时无法读取招聘简章，可复制原文链接查看')
  return brochure(result.data, id)
}
export function availability(book: Record<string, unknown>) {
  if (book.itemsAvailable != null && book.itemsAvailable !== '') return Number(book.itemsAvailable)
  try {
    const copies = typeof book.holdings === 'string' ? JSON.parse(book.holdings) : book.holdings
    if (
      Array.isArray(copies) &&
      copies.length === Number(book.itemCount) &&
      copies.every((c) => c.itemsAvailable != null && Number.isFinite(+c.itemsAvailable))
    )
      return copies.reduce((n, c) => n + Number(c.itemsAvailable), 0)
  } catch {}
  return null
}

export const cetPdf = 'https://resource.neea.edu.cn/project/CET/News/TestDataPlan-CET.pdf'
export function cetContent(html: string) {
  const parts = html.split(/<div[^>]*main_info_l[^>]*>/i)
  const name = clean((parts[1] || '').split(/<ul/i)[0]).replace(/：$/, '')
  const note = (parts[2] || '')
    .split(/<\/div>/i)[0]
    .split(/<br\s*\/?>|<\/(?:h[1-6]|p|li)>/gi)
    .map(clean)
    .filter(Boolean)
    .join('\n\n')
  return { name: name || '考试安排', note, rows: cetRows(html) }
}
export function openCet() {
  wx.downloadFile({
    url: cetPdf,
    timeout: 60000,
    success: (r) => {
      if (r.statusCode !== 200) {
        wx.showToast({ title: '下载失败，请重试', icon: 'none' })
        return
      }
      wx.openDocument({
        filePath: r.tempFilePath,
        fileType: 'pdf',
        showMenu: true,
        fail: () => wx.showToast({ title: '无法打开考试安排', icon: 'none' }),
      })
    },
    fail: () => wx.showToast({ title: '下载失败，请重试', icon: 'none' }),
  })
}
