import { campusPage } from '../../document-link'

Page({
  data: { url: '', failed: false },
  onLoad(query) {
    let url = ''
    try {
      url = decodeURIComponent(query.url || '')
    } catch {
      // Malformed shared page path.
    }
    if (!campusPage(url)) return this.setData({ failed: true })
    this.setData({ url })
  },
  loadFailed() {
    this.setData({ failed: true })
  },
  copyLink() {
    if (this.data.url) wx.setClipboardData({ data: this.data.url })
  },
})
