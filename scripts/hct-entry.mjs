import { Hct } from '@material/material-color-utilities/hct/hct.js'
export function seedHct(rgb) {
  const value = Hct.fromInt((0xff000000 | rgb) >>> 0)
  return [value.hue, value.chroma]
}
export function colorAt(hue, chroma, tone) {
  return Hct.from(hue, chroma, tone).toInt() & 0xffffff
}
