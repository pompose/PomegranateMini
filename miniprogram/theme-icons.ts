import { shapes } from './pages/activity/vectors'

// Image SVGs cannot inherit currentColor. Keep large sprite URLs in the
// icon component, out of the page data sent on each navigation/theme update.
const urls = new Map<string, string>()
const originals = new Map<string, string>()
export function tintIcon(name: string, tint: string) {
  if (!/^[a-zA-Z0-9_-]+$/.test(name) || !/^#[a-f0-9]{6}$/i.test(tint)) return ''
  const key = name + tint
  const cached = urls.get(key)
  if (cached) return cached
  let source = originals.get(name)
  if (name === 'press') source = shapes.replace('CURRENT_COLOR', tint)
  if (!source) {
    const path = 'assets/' + name + '.svg'
    try {
      source = wx.getFileSystemManager().readFileSync(path, 'utf8') as string
      originals.set(name, source)
    } catch {
      return '/' + path
    }
  }
  const svg = source.replace(/#[0-9a-f]{6}/gi, tint)
  const bytes = new Uint8Array(svg.length)
  for (let i = 0; i < svg.length; i++) bytes[i] = svg.charCodeAt(i)
  const url = 'data:image/svg+xml;base64,' + wx.arrayBufferToBase64(bytes.buffer)
  if (urls.size >= 220) urls.clear()
  urls.set(key, url)
  return url
}
