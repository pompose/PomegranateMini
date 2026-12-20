export function campusPage(url: string) {
  return /^https:\/\/(?:jwc|grad|jwxt)\.gdufe\.edu\.cn\//i.test(url) && !/[\x00-\x20\\]/.test(url)
}

export function openDocumentLink(url: string) {
  if (!/^https?:\/\//i.test(url)) return
  const copy = () => wx.setClipboardData({ data: url })
  if (!campusPage(url)) {
    copy()
    return
  }
  wx.navigateTo({ url: '/pages/web/web?url=' + encodeURIComponent(url), fail: copy })
}
