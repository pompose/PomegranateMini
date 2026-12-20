import { Jar } from './campus-network'

export const meterUrl = 'http://172.31.140.90:9090/cgcSims'
const ids = ['', '1707', '1708', '1709', '1', '2', '3', '4', '5', '', '731', '732', '733',
  '1710', '1711', '1712', '734', '735', '736', '1713', '1714', '1715']
export const buildings = ids.map((id, i) => id ? String(i) : '').filter(Boolean)
export function roomCode(building: string, input: string) {
  const room = input.trim()
  const code = /^\d{3}$/.test(room) && /^\d{1,2}$/.test(building)
    ? building.padStart(2, '0') + room : room
  return /^\d{5}$/.test(code) && !/^(00|09|22)/.test(code) ? code : ''
}
export function campusTime(now = Date.now()) {
  const iso = new Date(now + 8 * 3600000).toISOString()
  return { today: iso.slice(0, 10), time: iso.slice(11, 16) }
}
export function shiftDay(day: string, offset: number) {
  return new Date(Date.parse(day + 'T00:00:00Z') + offset * 86400000).toISOString().slice(0, 10)
}
export function validDay(day: string) {
  return /^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(Date.parse(day + 'T00:00:00Z')) &&
    shiftDay(day, 0) === day
}
export type Reading = { day: string; time: string; remaining: string; total: string }
export type Period = { from: string; to: string }
export function usage(rows: Reading[], range: Period) {
  const byDate = new Map(rows.map(r => [r.day, r]))
  let total = 0, known = 0, maximum = 0
  const days = []
  for (let day = range.from; day <= range.to; day = shiftDay(day, 1)) {
    const row = byDate.get(day)
    const previous = byDate.get(shiftDay(day, -1))
    // Compare consecutive cumulative readings, so buying electricity never looks like negative usage.
    const diff = row && previous && row.total && previous.total
      ? Math.round((Number(row.total) - Number(previous.total)) * 100) : NaN
    const amount = Number.isFinite(diff) && diff >= 0 ? diff : null
    if (amount !== null) {
      total += amount
      maximum = Math.max(maximum, amount)
      known++
    }
    days.push({ day, remaining: row && row.remaining || '', amount, value: amount === null ? '' : (amount / 100).toFixed(2) })
  }
  const bars = days.map(r => ({ ...r, height: r.amount && maximum ? Math.max(3, Math.round(100 * r.amount / maximum)) : 0 }))
  return { ...range, bars, known, total: known ? (total / 100).toFixed(2) : '',
    average: known ? (total / known / 100).toFixed(2) : '' }
}

function attribute(tag: string, key: string) {
  const match = new RegExp('\\s' + key + '\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27|([^\\s>]+))', 'i').exec(tag)
  return match ? (match[1] || match[2] || match[3] || '') : ''
}
function text(html: string) {
  return html.replace(/<[^>]+>/g, '').replace(/&nbsp;/gi, ' ').trim()
}
export function resolveBuilding(html: string, prefix: string) {
  const select = (html.match(/<select\b[^>]*>[\s\S]*?<\/select>/ig) || []).find(s => {
    const tag = s.split('>')[0]
    return attribute(tag, 'name') === 'buildingId' || attribute(tag, 'id') === 'buildingId'
  })
  const options = select && select.match(/<option\b[^>]*>[\s\S]*?(?=<option\b|<\/select>)/ig) || []
  const matches = new Map<string, string>()
  for (const option of options) {
    const id = attribute(option.split('>')[0], 'value').trim()
    const number = text(option).match(/\d+/g)
    if (/^\d+$/.test(id) && number && number.length === 1 && number[0].padStart(2, '0') === prefix)
      matches.set(id, number[0])
  }
  if (!options.length && ids[+prefix]) matches.set(ids[+prefix], prefix)
  if (matches.size !== 1) throw Error('building')
  const [id, number] = Array.from(matches)[0]
  return { id, name: number + '栋' }
}
export function recordsPage(html: string, code: string) {
  const rows: Reading[] = []
  const table = /<table\b[^>]*\bid\s*=\s*["']?oTable\b[^>]*>([\s\S]*?)<\/table>/i.exec(html)
  for (const row of (table ? table[1] : html).match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) || []) {
    const cells = (row.match(/<td\b[^>]*>[\s\S]*?<\/td>/gi) || []).map(text)
    if (cells.length < 6 || !/^\d+$/.test(cells[0])) continue
    const day = cells[5].slice(0, 10)
    if (!validDay(day)) continue
    if (/^\d{5}$/.test(cells[1]) && cells[1] !== code) throw Error('room')
    rows.push({ day, time: (cells[5].match(/\d\d:\d\d/) || [])[0] || '',
      remaining: /^-?\d+(\.\d+)?$/.test(cells[2]) ? cells[2] : '',
      total: /^\d+(\.\d+)?$/.test(cells[3]) ? cells[3] : '' })
  }
  if (!table && !rows.length) throw Error('response')
  let count = 1
  for (const m of html.matchAll(/pageNo=(\d+)/gi)) count = Math.max(count, Number(m[1]))
  if (count > 100) throw Error('response')
  return { rows, count }
}

type Fields = Record<string, string>
function request(jar: Jar, path: string, fields?: Fields) {
  const url = meterUrl + path
  return new Promise<string>((resolve, reject) => wx.request<ArrayBuffer>({
    url, method: fields ? 'POST' : 'GET', responseType: 'arraybuffer', dataType: '其他', timeout: 20000,
    header: { Cookie: jar.header(url), 'content-type': 'application/x-www-form-urlencoded' },
    data: fields ? Object.keys(fields).map(k => k + '=' + encodeURIComponent(fields[k])).join('&') : '',
    success(r) {
      if (r.statusCode !== 200 || !(r.data instanceof ArrayBuffer) || r.data.byteLength > 2097152)
        return reject(Error('response'))
      const headers = r.header || {}
      const cookie = headers['Set-Cookie'] || headers['set-cookie']
      jar.receive(url, r.cookies && r.cookies.length ? r.cookies : Array.isArray(cookie) ? cookie :
        String(cookie || '').split(/,(?=\s*[^;,=\s]+=)/))
      // GB2312 page. Only ASCII tags, field names, numbers and dates are needed.
      const bytes = new Uint8Array(r.data)
      let html = ''
      for (let i = 0; i < bytes.length; i += 4096)
        html += String.fromCharCode(...bytes.subarray(i, i + 4096))
      resolve(html)
    },
    fail: e => reject(Error(/domain|https|url not in/i.test(e.errMsg) ? 'domain' : 'offline')),
  }))
}
async function query(code: string, range: Period) {
  const jar = new Jar()
  const login = await request(jar, '/login.do')
  const building = resolveBuilding(login, code.slice(0, 2))
  const detail = await request(jar, '/login.do', {
    buildingName: building.name, buildingId: building.id, roomName: code, select: ' 查询 ',
  })
  const fields: Fields = Object.create(null)
  for (const tag of detail.match(/<input\b[^>]*>/ig) || []) fields[attribute(tag, 'name')] = attribute(tag, 'value')
  const roomId = (fields.roomId || '').trim()
  const returned = (fields.roomName || '').trim()
  if (!roomId || (/^\d{5}$/.test(returned) && returned !== code)) throw Error('room')
  const rows = new Map<string, Reading>()
  let pages = 1
  for (let page = 1; page <= pages; page++) {
    const html = await request(jar, '/selectList.do' + (page > 1 ? '?pageNo=' + page : ''), {
      hiddenType: '0', isHost: '', beginTime: range.from, endTime: range.to, type: '2', client: '',
      roomId, roomName: fields.roomName || code, building: building.name,
    })
    const result = recordsPage(html, code)
    pages = Math.max(pages, result.count)
    for (const row of result.rows)
      if (row.day >= range.from && row.day <= range.to) rows.set(row.day, row)
  }
  return Array.from(rows.values()).sort((a, b) => a.day.localeCompare(b.day))
}
function sample(code: string, range: Period) {
  const { today, time } = campusTime()
  const latest = time < '10:00' ? shiftDay(today, -1) : today
  const rows: Reading[] = []
  for (let day = range.from; day <= range.to && day <= latest; day = shiftDay(day, 1)) {
    const n = (Date.parse(latest) - Date.parse(day)) / 86400000
    const low = code === '14607'
    const used = n * (low ? 2.86 : 4.2) + [0, 0, 0, 1.03, -0.63, 0.55, -0.08][n % 7]
    rows.push({ day, time: '10:00', remaining: ((low ? 16.32 : 49.05) + used).toFixed(2),
      total: ((low ? 454.67 : 300) - used).toFixed(2) })
  }
  return rows
}
export async function readings(code: string, range: Period, demo: boolean) {
  if (!code || roomCode('', code) !== code) throw Error('room')
  if (!validDay(range.from) || !validDay(range.to) || range.to < range.from) throw Error('response')
  if (demo) return sample(code, range)
  try {
    return await query(code, range)
  } catch (e) {
    if ((e as Error).message !== 'response') throw e
    // A login form in place of records means the SIMS session may have expired.
    return query(code, range)
  }
}
