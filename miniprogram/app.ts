import { watchMeters } from './meter-reminders'
import { restoreGateway } from './campus-network'
import { beginSession, foreground, rememberPosition, systemTheme } from './theme-resume'
import { demo, prefs, updateNavigationTheme } from './state'

type ThemePage = {
  data: { dark?: boolean; title?: string; campus?: number }
  setData: (value: ReturnType<typeof prefs>) => void
  render?: () => void
  refreshCellPalette?: () => void
  mapRender?: () => void
}
let hidden = false
App({
  onLaunch(options) {
    hidden = false
    beginSession(options.path, options.query)
    if (!demo()) restoreGateway()
    // WeChat owns the vConsole surface. Leave trial and release preferences untouched.
    if (
      !wx.setEnableDebug ||
      !wx.getAccountInfoSync ||
      wx.getAccountInfoSync().miniProgram.envVersion !== 'develop'
    )
      return
    const system = wx as typeof wx & { getAppBaseInfo?: () => { enableDebug?: boolean } }
    if (system.getAppBaseInfo && system.getAppBaseInfo().enableDebug) return
    wx.setEnableDebug({ enableDebug: true, fail: () => console.warn('微信未开启预览调试') })
  },
  onHide() {
    hidden = true
    watchMeters(false)
    rememberPosition()
  },
  onShow() {
    hidden = false
    applySystemTheme(systemTheme())
    watchMeters(true)
  },
  onThemeChange({ theme }) {
    if (!hidden) applySystemTheme(theme)
  },
})

function applySystemTheme(theme: string) {
  foreground(theme)
  const pages = getCurrentPages() as unknown as ThemePage[]
  const current = pages[pages.length - 1]
  if (!current || !theme) return
  const next = prefs(theme)
  if (next.theme !== 0 || current.data.dark === next.dark) return
  updateNavigationTheme(next.dark, next.colors.surface)
  // Campus is also the selected tab on the contact and map screens.
  if (current.data.campus != null) next.campus = current.data.campus
  current.setData(next)
  if (current.render) current.render()
  if (current.refreshCellPalette) current.refreshCellPalette()
  if (current.data.title === '校园地图' && current.mapRender) current.mapRender()
}
