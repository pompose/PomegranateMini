import { serviceRequest } from './campus-network'
import { semester } from './calendar'
import { clean } from './academic'
import { pct, stamp } from './workspace'
export type Entry = {
  id: number
  name: string
  category: string
  hours: number
  startTime: number
  endTime: number
  orgName: string
  typeName: string
  oto: boolean
  canyuNum?: number
  audit_remark?: string
  enrollEndTime?: number
}
type Log = {
  actName?: string
  proName?: string
  optName?: string
  className: string
  score: number
  sendTime: number
  xueqiName: string
  note?: string
}
type Score = {
  classifyName: string
  classifyHours: number
  classifySchoolMinHours: number
  classActHours?: number
  classProHours?: number
  classAwardHours?: number
}
export type Item = {
  id?: number
  title: string
  subtitle: string
  score: number
  status?: string
  category: string
  progress?: number
  fields: string[][]
}
const categories = '思想引领 创新创业 志愿公益 实践实习 文体艺术 技能培训 菁英成长'.split(' ')
const points = [
  [2, 2, 2, 2, 1, 1],
  [1, 1, 1, 1],
  [3, 3, 3, 3, 2, 2],
  [1, 1, 1, 1, 1, 1],
  [2, 1, 1, 1, 1, 1, 1],
  [1, 1, 1, 1],
  [1, 1, 1, 1, 1],
]
export function fixtures(now: number) {
  const day = 86400000,
    hour = 3600000
  function entry(
    id: number,
    name: string,
    i: number,
    hours: number,
    startTime: number,
    endTime: number,
    canyuNum: number,
    oto = false,
    typeName = '实践活动',
    orgName = '学生发展中心',
  ): Entry {
    return {
      id,
      name: name + '（演示）',
      category: categories[i],
      hours,
      startTime,
      endTime,
      canyuNum,
      oto,
      typeName,
      orgName: orgName + '（演示）',
    }
  }
  const history = points.flatMap((values, i) =>
    values.map((v, j) => {
      const start = now - (30 + i * 7 + j * 2) * day
      return entry(
        2000 + i * 100 + j,
        '青年理论研学 创新实践训练 社区志愿服务 社会实践工作坊 校园艺术体验 应急救护培训 学生骨干服务'.split(
          ' ',
        )[i] +
          ' · 第 ' +
          (j + 1) +
          ' 场',
        i,
        v,
        start,
        start + 2 * hour,
        32,
      )
    }),
  )
  const events = [
    entry(
      1001,
      '校园志愿服务体验',
      2,
      2,
      now + day,
      now + day + 2 * hour,
      36,
      false,
      '志愿服务',
      '青年志愿者协会',
    ),
    entry(
      1002,
      '创新实践工作坊',
      1,
      3,
      now + 3 * day,
      now + 3 * day + 3 * hour,
      24,
      false,
      '实践活动',
      '创新实践中心',
    ),
    entry(1003, '学生骨干交流会', 6, 1, now - hour, now + hour, 72, true, '专题讲座'),
    entry(
      1004,
      '校园文化分享会',
      4,
      2,
      now - 7 * day,
      now - 7 * day + 2 * hour,
      48,
      false,
      '文化活动',
      '校园文化社',
    ),
    ...Array.from({ length: 60 }, (_, i) => {
      const delta = (Math.floor(i / 3) + 2) * day,
        m = (i + 1) * 60000,
        start = now + [delta, -m, -delta][i % 3]
      return entry(
        1100 + i,
        '青年理论学习分享 创新创意工坊 社区志愿行动 社会实践交流 校园艺术展 计算机技能培训 学生骨干成长交流'.split(
          ' ',
        )[i % 7] +
          ' · 第 ' +
          (Math.floor(i / 7) + 1) +
          ' 期',
        i % 7,
        (i % 3) + 1,
        start,
        i % 3 === 1 ? now + m : start + 2 * hour,
        20 + i,
        i % 4 === 0,
        i % 2 ? '专题讲座' : '实践活动',
      )
    }),
    ...history,
  ]
  const scores = categories.map((classifyName, i) => {
    const classActHours = points[i].reduce((a, b) => a + b, 0)
    return {
      classifyName,
      classActHours,
      classProHours: 2,
      classAwardHours: 0,
      classifyHours: classActHours + 2,
      classifySchoolMinHours: 10,
    }
  })
  function log(
    className: string,
    score: number,
    sendTime: number,
    name: string,
    project = false,
  ): Log {
    const term = semester(new Date(stamp(sendTime).slice(0, 10) + 'T12:00:00'))
    return {
      className,
      score,
      sendTime,
      ...(project ? { proName: name } : { actName: name }),
      xueqiName:
        term.slice(0, 9).replace('-', '～') +
        ' 年度第' +
        (term.endsWith('1') ? '一' : '二') +
        '学期',
      note: '虚构的' + (project ? '项目' : '活动') + '成绩记录，仅供演示。',
    }
  }
  const logs = categories
    .map((c, i) => log(c, 2, now - (i + 1) * day, c + '实践项目（演示）', true))
    .concat(history.map((e) => log(e.category, e.hours, e.endTime + day, e.name)))
    .sort((a, b) => b.sendTime - a.sendTime)
  return { events, scores, logs }
}
const now = Date.now()
let sample: ReturnType<typeof fixtures> | undefined
type ActivitySnapshot = { items: Item[]; time: number }
let session: { owner: string; account?:string; id: string; token: string; snapshots: Map<string, ActivitySnapshot> } | undefined
export function activitySnapshot(owner: string, tab: number, state: number) {
  if (!session || session.owner !== owner) return
  return session.snapshots.get(tab + ':' + (tab === 3 ? state : 0))
}
export function connected(owner: string) {
  return !!session && session.owner === owner
}
export function disconnect() {
  session = undefined
}
function api<T>(path: string, params?: object, login = false): Promise<{ data: T; token: string }> {
  const active = session
  if (!login && !active) return Promise.reject(Error('请登录第二课堂'))
  const para = JSON.stringify(params)
  return new Promise((resolve, reject) =>
    serviceRequest({
      url:
        'http://2ketang.gdufe.edu.cn/apps/' +
        path +
        (params && !login ? '?para=' + encodeURIComponent(para) : ''),
      method: login ? 'POST' : 'GET',
      header: login
        ? { 'content-type': 'application/x-www-form-urlencoded' }
        : { 'X-Token': active!.token },
      data: login ? { para } : undefined,
      success: (r) => {
        if (active !== session) return reject(Error('会话已切换'))
        const response = r.data as { code: number; msg: string; data: T }
        if (
          !login &&
          (r.statusCode === 401 || (response == null ? undefined : response.code) === 401)
        )
          disconnect()
        if (
          (response == null ? undefined : response.code) !== 200 ||
          response.data == null ||
          r.statusCode >= 400
        )
          return reject(Error((response == null ? undefined : response.msg) || '第二课堂请求失败'))
        const key = Object.keys(r.header || {}).find((k) => k.toLowerCase() === 'x-token')
        resolve({ data: response.data, token: key ? r.header[key] : '' })
      },
      fail: (e) => reject(Error(e.errMsg)),
    }, login ? (params as {account:string}).account : active!.account || active!.owner.slice(5)),
  )
}
export async function signIn(account: string, password: string) {
  const { data, token } = await api<{ id: string }>(
    'common/login',
    { account, password, school: '10018' },
    true,
  )
  if (!data.id || !token) throw Error('未获得第二课堂会话')
  return { id: data.id, token, account }
}
export function attach(owner: string, value: { id: string; token: string; account?:string }) {
  session = { owner, ...value, snapshots: new Map() }
}
export function eventTime(raw: string | number) {
  const value = String(raw).trim().replace(' ', 'T')
  if (/^\d+$/.test(value)) return +value < 1e11 ? +value * 1000 : +value
  const t = Date.parse(/Z$|[+-]\d\d:?\d\d$/i.test(value) ? value : value + '+08:00')
  if (!Number.isFinite(t)) throw Error('无法识别活动时间')
  return t
}
const phase = (e: Entry, t: number) =>
  eventTime(e.startTime) > t ? 1 : eventTime(e.endTime) > t ? 2 : 3
const format = (time: number | string) => stamp(eventTime(time))
const icons = [
  'Verified',
  'Lightbulb',
  'VolunteerActivism',
  'Work',
  'Palette',
  'Build',
  'WorkspacePremium',
]
export function activityIcon(name: string, grade = false) {
  const category = name
    .trim()
    .replace(/类?(模块)?$/, '')
    .trim()
  const preferred = icons[categories.indexOf(category)]
  if (preferred) return preferred
  if (grade) {
    if (/思想|道德/.test(category)) return 'Verified'
    if (/创新/.test(category)) return 'Lightbulb'
    if (/志愿|社会/.test(category)) return 'VolunteerActivism'
    if (/协作|交流/.test(category)) return 'Forum'
    if (/艺术|文化/.test(category)) return 'Palette'
    if (/健康|体育/.test(category)) return 'FitnessCenter'
    if (/职业/.test(category)) return 'Work'
  }
  return 'Groups'
}
// Only keep first pages for the active login. Signing out discards the snapshots.
export async function activityList(demo: boolean, tab: number, state: number, page: number) {
  const active = session
  const items = await fetchActivityList(demo, tab, state, page)
  if (!demo && active && active === session && page === 1 && tab !== 1)
    active.snapshots.set(tab + ':' + (tab === 3 ? state : 0), { items, time: Date.now() })
  return items
}
async function fetchActivityList(
  demo: boolean,
  tab: number,
  state: number,
  page: number,
): Promise<Item[]> {
  const mock = demo ? sample || (sample = fixtures(now)) : null
  if (tab === 0) {
    const grades = mock
      ? mock.scores
      : (
          await api<Score[]>('user/achievement/by-classify-list', {
            userId: session == null ? undefined : session.id,
          })
        ).data
    return grades.map((g) => ({
      title: g.classifyName,
      category: g.classifyName,
      score: g.classifyHours,
      progress: pct(g.classifyHours, g.classifySchoolMinHours),
      subtitle: '要求 ' + g.classifySchoolMinHours + ' 分',
      fields: [
        ['活动', String(g.classActHours == null ? '—' : g.classActHours)],
        ['项目', String(g.classProHours == null ? '—' : g.classProHours)],
        ['奖励', String(g.classAwardHours == null ? '—' : g.classAwardHours)],
      ],
    }))
  }
  if (tab === 2) {
    const logs = mock
      ? mock.logs
      : (await api<Log[]>('user/achievement/by-classify-list-detail')).data
    return logs.map((l) => ({
      title: l.actName || l.proName || l.optName || l.className,
      category: l.className,
      score: l.score,
      subtitle: format(l.sendTime),
      fields: [
        ['发放时间', format(l.sendTime)],
        ['学期', l.xueqiName],
        ['备注', l.note || '—'],
      ],
    }))
  }
  const mine = tab === 3
  const events = mock
    ? mock.events
        .filter((e) => !mine || !state || phase(e, now) === state)
        .slice((page - 1) * 20, page * 20)
    : (
        await api<{ records: Entry[] }>(
          mine ? 'activityImpl/getmyjoinactivitylist' : 'activityImpl/list/getActivityByUser',
          { cur: page, size: 20, ...(mine ? { type: state } : {}) },
        )
      ).data.records
  return events.map((e) => {
    const fields = [
      ['活动时间', format(e.startTime) + ' 至 ' + format(e.endTime)],
      ['主办单位', e.orgName || '—'],
      ['活动类型', e.typeName],
    ]
    if (mine) fields.push(['审核备注', mock ? '演示报名记录' : e.audit_remark || '—'])
    return {
      id: e.id,
      title: e.name,
      category: e.category,
      score: e.hours,
      status: ['', '未开始', '进行中', '已结束'][phase(e, mock ? now : Date.now())],
      subtitle: format(e.startTime) + ' · ' + (Number(e.oto) === 1 ? '线上' : '线下'),
      fields,
    }
  })
}
export async function eventFields(id: number, demo: boolean): Promise<string[][]> {
  if (demo) {
    const e = sample!.events.find((v) => v.id === id)!
    return [
      [
        '地点',
        e.oto
          ? '线上会议室（演示）'
          : id === 1002
            ? '广州校区勤学楼 506室'
            : '学生活动中心（演示）',
      ],
      ['报名截止', stamp(e.startTime - 3600000)],
      ['参与人数', e.canyuNum + ' / 100'],
      ['指导老师', '演示指导老师'],
      ['管理员', '演示管理员'],
      ['培训学时', String(e.hours)],
      ['提交作业', id === 1002 ? '需要' : '无需'],
      [
        '活动介绍',
        '本活动及参与记录均为虚构数据，用于预览第二课堂功能。无需报名，不产生真实学分。',
      ],
    ]
  }
  const { data: d } = await api<Record<string, string>>('activityImpl/detail', { activityId: id })
  return [
    ['地点', d.pitchAddress],
    ['报名截止', d.enrollEndTime],
    ['参与人数', d.peopleCount + ' / ' + d.peopleLimit],
    ['指导老师', d.teacherName],
    ['管理员', d.adminName],
    ['联系电话', d.adminContact],
    ['活动介绍', clean(d.introduce || '')],
    ['备注', d.remark],
  ].filter((r) => r[1])
}
