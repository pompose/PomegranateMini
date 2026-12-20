import { insets, prefs, demo } from './state'
import { toolbar, Action } from './navigation'
export const refresh = { icon: 'Refresh', label: '刷新' }
export function chrome(title: string, buttons: Action[] = [refresh]) {
  const dimensions = insets()
  return {
    ...dimensions,
    ...prefs(),
    title,
    buttons,
    demo: demo(),
    bar: toolbar(title, buttons, dimensions.barSpace, demo()),
  }
}
export function choices(labels: string[], run: (label: string) => void) {
  wx.showActionSheet({ itemList: labels, success: ({ tapIndex }) => run(labels[tapIndex]) })
}
export const pct = (a: number, b: number) => (b > 0 ? Math.min(100, Math.max(0, (a / b) * 100)) : 0)
export function stamp(ms: number) {
  return new Date(ms + 28800000).toISOString().slice(0, 16).replace('T', ' ')
}
