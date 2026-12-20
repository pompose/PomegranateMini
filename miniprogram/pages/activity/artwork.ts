import { glyphs, shapes } from './vectors'
import { activityTones } from './tones'

function svg(source: string) {
  const bytes = new Uint8Array(source.length)
  for (let i = 0; i < source.length; i++) bytes[i] = source.charCodeAt(i)
  return 'data:image/svg+xml;base64,' + wx.arrayBufferToBase64(bytes.buffer)
}
function icon(name: string, fill: string) {
  return svg(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="' +
      fill +
      '" d="' +
      glyphs[name] +
      '"/></svg>',
  )
}
export function activityArtwork(seed: string, dark: boolean) {
  const colors = activityTones(seed, dark)
  const { inks, fills, card, border, text, muted } = colors
  const icons: Record<string, string[]> = {}
  for (const name of Object.keys(glyphs)) {
    if (!['Check', 'CheckCircle', 'PendingActions', 'ArrowForward'].includes(name))
      icons[name] = inks.map((ink) => icon(name, ink))
  }
  return {
    ...colors,
    icons,
    shapes: fills.map((fill) => svg(shapes.replace('CURRENT_COLOR', fill))),
    cardStyle: 'background:' + card + ';border-color:' + border + ';color:' + text,
    tagStyle: fills.map((color, i) => 'background:' + color + ';color:' + inks[i]),
    next: icon('ArrowForward', muted),
    check: icon('Check', inks[1]),
    met: icon('CheckCircle', inks[1]),
    pending: icon('PendingActions', inks[2]),
  }
}
