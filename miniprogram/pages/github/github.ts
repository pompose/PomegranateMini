import { projectUrl, prefs, updateNavigationTheme } from '../../state'

Page({
  data: { ...prefs(), projectUrl, failed: false },
  onShow() { this.setData(prefs()); updateNavigationTheme() },
  loadFailed() {
    this.setData({ failed: true })
  },
  retry() {
    this.setData({ failed: false })
  },
  copyProject() {
    wx.setClipboardData({ data: projectUrl })
  },
})
