import { localizedLabels } from './locale'
export { localizedLabels, languageIndex, weekLabel } from './locale'
import { colorScheme, defaultSeed, themeStyle } from './theme'
import { courses } from './fixtures'
import { Course, defaultStart, semester } from './calendar'
import { fetchCourses, firstMonday, fetchCalendar } from './academic'
// Mirror ModulesScreen.moduleTileWidth and Material 3 compact spacing.
export function moduleGrid(width: number, scale = 1) {
  const interpolate = (v: number, from: number, to: number) =>
    Math.max(0, Math.min(1, (v - from) / (to - from)))
  const tile = Math.max(
    76 * scale,
    width < 400 ? 76 + 12 * interpolate(width, 346, 400) : 88 + 8 * interpolate(width, 400, 1040),
  )
  const gap = 6 + 2 * interpolate(width, 400, 680)
  const side = 12 + 4 * interpolate(width, 400, 680)
  const inner = Math.min(1000, width) - side * 2
  const count = Math.max(1, Math.floor((inner + gap + 0.01) / (tile + gap)))
  return { tile: count === 1 ? inner : tile, gap, side, count }
}
export function bars(
  width: number,
  _height: number,
  status: number,
  safeBottom: number,
  capsule: { top: number; left: number; height: number; bottom: number },
) {
  const valid =
    capsule &&
    capsule.height >= 20 &&
    capsule.height <= 60 &&
    capsule.top - status <= 32 &&
    capsule.left >= width / 2 &&
    capsule.left <= width - 48 &&
    capsule.top >= status
  const capHeight = valid ? capsule.height : 32
  const capTop = valid ? capsule.top : status + 6
  const gap = Math.max(4, capTop - status)
  const top = Math.max(status + 44, capTop + capHeight + gap)
  const bottom = Math.max(0, safeBottom)
  const capWidth = valid ? width - capsule.left + 8 : 104
  const barSpace = width - capWidth
  const narrow = barSpace < 272
  // Custom selection bars share the same compact back button and 4-character title.
  const actionWidth = barSpace < 260 ? 36 : 40
  const actionSlots = Math.max(1, Math.floor((barSpace - 48 - 4 * 22 - 4) / actionWidth))
  const font = Math.max(9, Math.min(13, Math.floor(((width * 0.9) / 7 - 6) / 4)))
  return {
    top,
    statusHeight: status,
    bottom,
    capWidth,
    barSpace,
    actionWidth,
    actionSlots,
    barTop: capTop + (capHeight - 40) / 2,
    batchTitleSize: Math.min(22, Math.max(14, Math.floor((barSpace - 48 - 100 - 4) / 4))),
    narrow,
    font,
    capTop,
    capHeight,
    grid: moduleGrid(width),
  }
}
// safeArea uses screen coordinates. Only reserve the part of the bottom
// inset that actually overlaps this window (including split-screen windows).
export function bottomInset(w: {
  screenHeight: number
  windowHeight: number
  screenTop?: number
  safeArea?: { bottom: number }
}) {
  if (!w.safeArea || !(w.safeArea.bottom > 0)) return 0
  const end = Math.min(w.screenHeight, (w.screenTop || 0) + w.windowHeight)
  return Math.max(0, end - w.safeArea.bottom)
}
let lastWindowBounds = ''
export function insets() {
  const w = (
    wx as typeof wx & { getWindowInfo(): ReturnType<typeof wx.getSystemInfoSync> & { screenTop?: number } }
  ).getWindowInfo()
  // Distinguish space outside the host window from a list's own safe inset.
  if (wx.getAccountInfoSync && wx.getAccountInfoSync().miniProgram.envVersion === 'develop') {
    const screenTop = w.screenTop || 0
    const bounds = [w.screenHeight, screenTop, w.windowHeight, bottomInset(w)].join('/')
    if (bounds !== lastWindowBounds) {
      lastWindowBounds = bounds
      console.info('[窗口边界]', {
        屏幕高度: w.screenHeight,
        可绘制底边: screenTop + w.windowHeight,
        窗口下方高度: Math.max(0, w.screenHeight - screenTop - w.windowHeight),
        列表末尾安全距离: bottomInset(w),
      })
    }
  }
  return {
    labels: localizedLabels(),
    ...bars(
      w.windowWidth,
      w.windowHeight,
      w.statusBarHeight || 24,
      bottomInset(w),
      wx.getMenuButtonBoundingClientRect && wx.getMenuButtonBoundingClientRect(),
    ),
  }
}
export const palette = ['#4058bd', '#8260ac', '#a54475', '#b44a38', '#326d60', '#24668e']
export const defaults = {
  campus: 0,
  gender: 0,
  accent: palette[0],
  colorSeed: '',
  compact: true,
  showSelection: true,
  showAudit: true,
  hide: false,
  dark: false,
  theme: 0,
}
// Persist inputs only. Derived colors and image URLs must never become
// the next seed when a user changes an unrelated preference.
export function savePrefs(patch: Partial<typeof defaults>) {
  const stored = wx.getStorageSync('prefs') || {}
  const changed = { ...stored, ...patch }
  const next: Record<string, unknown> = {}
  for (const key of Object.keys(defaults)) if (changed[key] != null) next[key] = changed[key]
  wx.setStorageSync('prefs', next)
}
function themeSeed(cached: Partial<typeof defaults>) {
  const seed = cached.colorSeed || (cached.accent && cached.accent !== palette[0] ? cached.accent : defaultSeed)
  return /^#?(?:[a-f0-9]{2})?[a-f0-9]{6}$/i.test(seed) ? seed.replace('#', '').toUpperCase() : defaultSeed
}

// A foreground system theme change should not require reloading any page.
export function prefs(systemTheme?: string) {
  const cached = wx.getStorageSync('prefs') || {}
  const theme = cached.theme == null ? (cached.dark ? 2 : 0) : cached.theme
  const system = wx as typeof wx & { getAppBaseInfo?: () => { theme?: string } }
  const dark =
    theme === 2 ||
    (theme === 0 &&
      (systemTheme || (system.getAppBaseInfo && system.getAppBaseInfo().theme)) === 'dark')
  const colorSeed = themeSeed(cached)
  const colors = colorScheme(colorSeed, dark)
  return {
    ...defaults, ...(cached as Partial<typeof defaults>), theme, dark, colorSeed,
    colors, themeStyle: themeStyle(colors),
    accent: colors.primary, primaryText: colors.primary, onPrimary: colors.onPrimary,
    badgeColors: [colors.primaryContainer, colors.secondaryContainer, colors.tertiaryContainer],
    badgeInks: [colors.onPrimaryContainer, colors.onSecondaryContainer, colors.onTertiaryContainer],
    pullContainer: colors.primaryContainer, pullInk: colors.onPrimaryContainer,
  }
}
export function updateNavigationTheme(dark = prefs().dark, surface?: string) {
  if (!surface) {
    const saved = wx.getStorageSync ? wx.getStorageSync('prefs') || {} : {}
    surface = colorScheme(themeSeed(saved), dark).surface
  }
  if (wx.setBackgroundColor) {
    wx.setBackgroundColor({ backgroundColor: surface, backgroundColorBottom: surface })
  }
  wx.setNavigationBarColor &&
    wx.setNavigationBarColor({
      frontColor: dark ? '#ffffff' : '#000000',
      backgroundColor: surface,
    })
}
export function account(): string {
  return wx.getStorageSync('account') || ''
}
export function demo(): boolean {
  return wx.getStorageSync('demo') === true
}
export function owner() {
  return demo() ? 'demo' : 'user-' + account()
}
export function key(term: string) {
  return owner() + ':' + term
}
export function start(term: string): number {
  return (
    wx.getStorageSync('anchor:' + key(term)) ||
    wx.getStorageSync('calendar:' + key(term)) ||
    defaultStart(term)
  )
}
export function lessons(term: string): Course[] {
  const id = key(term)
  const result: Course[] = [...(demo() ? courses : wx.getStorageSync('lessons:' + id) || [])]
  const merge = (entries: Course[], badge: '蹭' | '选') => {
    for (const row of entries) {
      if (
        result.some(
          (c) =>
            c.title === row.title &&
            c.day === row.day &&
            row.sections.every((n) => c.sections.includes(n)) &&
            c.weeks === row.weeks,
        )
      )
        continue
      result.push({ ...row, badge })
    }
  }
  if (wx.getStorageSync('generate:' + owner()))
    merge(wx.getStorageSync('selectedLessons:' + id) || [], '选')
  merge(wx.getStorageSync('audits:' + id) || [], '蹭')
  return [...result, ...(wx.getStorageSync('added:' + id) || [])]
}
export async function sync(term = semester(), user = account()) {
  const result = await fetchCourses(term)
  const id = 'user-' + user + ':' + term
  wx.setStorageSync('lessons:' + id, result.courses)
  wx.setStorageSync('lessons:' + id + ':time', Date.now())
  wx.setStorageSync('timetableNote:' + id, result.note)
  const dates = await fetchCalendar(term).catch(() => null)
  if (dates) {
    wx.setStorageSync('dates:' + id, dates)
    wx.setStorageSync('dates:' + id + ':time', Date.now())
    wx.setStorageSync('calendar:' + id, firstMonday(dates.first))
  }
}
export function open(title: string, term = semester()) {
  const page =
    title === '用电查询' ? 'electricity' :
    title === '选课系统'
      ? 'enroll'
      : title === '培养方案'
        ? 'program'
        : title === '第二课堂'
          ? 'activity'
          : ['成绩', '等级成绩', '考试安排', '校历', '全校课表'].includes(title)
            ? 'study'
            : 'feature'
  wx.navigateTo({
    url: '/pages/' + page + '/' + page + '?title=' + encodeURIComponent(title) + '&term=' + term,
  })
}
export function toast(title: string) {
  wx.showToast({ title, icon: 'none' })
}
export type Tap = WechatMiniprogram.TouchEvent
export type Input = WechatMiniprogram.Input

// Compose stores ARGB and displays the seed in HSV coordinates.
export const seed = defaultSeed
export function hsvHex(h: number, s: number, v: number) {
  const byte = (n: number) => {
    const k = (n + h / 60) % 6
    return Math.round(255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))))
      .toString(16)
      .padStart(2, '0')
  }
  return (byte(5) + byte(3) + byte(1)).toUpperCase()
}
export function picker(hue: number, saturation: number, brightness: number, alpha = '') {
  const rgb = hsvHex(hue, saturation, brightness)
  return {
    hue,
    saturation,
    brightness,
    alpha,
    hex: alpha + rgb,
    validColor: true,
    hueColor: '#' + hsvHex(hue, 1, 1),
    preview: '#' + rgb + alpha,
  }
}
export function parsePicker(input: string) {
  const hex = input
    .replace(/^#/, '')
    .replace(/[^a-f0-9]/gi, '')
    .slice(0, 8)
    .toUpperCase()
  if (![6, 8].includes(hex.length)) return { hex, validColor: false }
  const rgb = hex.slice(-6)
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(rgb.slice(i, i + 2), 16) / 255)
  const v = Math.max(r, g, b),
    d = v - Math.min(r, g, b)
  const hue =
    d === 0
      ? 0
      : (((v === r ? (g - b) / d : v === g ? 2 + (b - r) / d : 4 + (r - g) / d) + 6) % 6) * 60
  return picker(hue, v ? d / v : 0, v, hex.slice(0, -6))
}

export const projectUrl = 'https://github.com/pompose/Pomegranate'
export function versionLabel() {
  try {
    const info = wx.getAccountInfoSync && wx.getAccountInfoSync().miniProgram
    if (info)
      return (
        info.version ||
        (info.envVersion === 'develop'
          ? '开发版'
          : info.envVersion === 'trial'
            ? '体验版'
            : '正式版')
      )
  } catch {}
  return '微信小程序'
}
