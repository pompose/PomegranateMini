import { demo } from './state'

const key = 'androidThemeResume'
const allowed = new Set(
  '设置 紧急电话 教师信息 常用网站 校园地图 用电查询 图书馆 宣讲会 选课系统 全校课表 校历 考试安排 四六级 成绩 等级成绩 免听申请 教学通知 培养方案 执行计划 学业进度 学业预警 第二课堂 毕业审核'.split(
    ' ',
  ),
)
const routes: Record<string, string> = {
  'pages/electricity/electricity': '用电查询',
  'pages/program/program': '培养方案',
  'pages/enroll/enroll': '选课系统',
  'pages/activity/activity': '第二课堂',
}
type Position = { tab: number; week: number; day: number; daily: boolean; term: string }
type Entry = Position & { title: string; at: number; system: string; demo: boolean }
let pending: Entry | undefined
let system = ''
let android = false
let previous = ''
let changedAt = 0

export function systemTheme() {
  const api = wx as typeof wx & { getAppBaseInfo?: () => { theme?: string } }
  return (api.getAppBaseInfo && api.getAppBaseInfo().theme) || ''
}

export function beginSession(path: string, query: object = {}) {
  pending = undefined
  previous = ''
  const api = wx as typeof wx & { getDeviceInfo?: () => { platform: string } }
  android = !!api.getDeviceInfo && api.getDeviceInfo().platform === 'android'
  system = systemTheme()
  if (!android) return
  try {
    const last: Entry = wx.getStorageSync(key)
    if (!last) return
    wx.removeStorageSync(key)
    const elapsed = Date.now() - last.at
    if (
      path !== 'pages/index/index' ||
      Object.keys(query).length ||
      !(elapsed >= 0 && elapsed <= 90000) ||
      !['light', 'dark'].includes(system) ||
      !['light', 'dark'].includes(last.system) ||
      system === last.system ||
      last.demo !== demo() ||
      !/^\d{4}-\d{4}-[12]$/.test(last.term) ||
      ![0, 1, 2].includes(last.tab) ||
      !Number.isInteger(last.week) ||
      last.week < 0 ||
      last.week > 20 ||
      !Number.isInteger(last.day) ||
      last.day < 0 ||
      last.day > 6
    )
      return
    pending = { ...last, title: allowed.has(last.title) ? last.title : '' }
  } catch {
    /* Storage can be unavailable during host shutdown. */
  }
}

export function takePosition() {
  const saved = pending
  pending = undefined
  return saved
}

// Record only navigation coordinates. Never persist page data or query strings.
export function rememberPosition() {
  if (!android || !system) return
  const pages = getCurrentPages()
  const home = pages[0]
  if (!home || home.route !== 'pages/index/index') return
  const { tab, week, day, daily, term } = home.data as Position
  const top = pages[pages.length - 1]
  const title =
    routes[top.route] ||
    (['pages/study/study', 'pages/feature/feature'].includes(top.route) && top.data.title) ||
    ''
  try {
    wx.setStorageSync(key, {
      tab,
      week,
      day,
      daily,
      term,
      at: Date.now(),
      system: previous && Date.now() - changedAt < 5000 ? previous : system,
      demo: demo(),
      title: allowed.has(title) ? title : '',
    })
  } catch {
    /* A failed checkpoint must not interrupt a theme change. */
  }
}

export function foreground(theme: string) {
  // Some hosts notify the app before hiding it, others only after resuming.
  if (theme && system && theme !== system) {
    previous = system
    changedAt = Date.now()
    rememberPosition()
    system = theme
    return
  }
  if (theme) system = theme
  if (android) {
    try {
      wx.removeStorageSync(key)
    } catch {
      /* Best effort. */
    }
  }
}
