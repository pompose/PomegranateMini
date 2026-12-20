import { colorAt, seedHct } from './utils/hct'

export const defaultSeed = '2642A4'

// MaterialKolor 5.0.1 TonalSpot(primary = seed, isAmoled = true).
// The explicit primary override preserves the seed chroma. The remaining
// palettes use the standard TonalSpot chromas and tertiary hue rotation.
function generate(rgb: number, dark: boolean) {
  const [hue, chroma] = seedHct(rgb)
  const palette =
    (c: number, rotation = 0) =>
    (light: number, night: number) =>
      '#' +
      ('000000' + colorAt((hue + rotation) % 360, c, dark ? night : light).toString(16)).slice(-6)
  const p = palette(chroma),
    s = palette(16),
    t = palette(24, 60)
  const n = palette(6),
    v = palette(8)
  const surface = dark ? '#000000' : n(98, 6)
  const onSurface = dark ? '#ffffff' : n(10, 90)
  return {
    primary: p(40, 80),
    onPrimary: p(100, 20),
    primaryContainer: p(90, 30),
    onPrimaryContainer: p(30, 90),
    secondary: s(40, 80),
    onSecondary: s(100, 20),
    secondaryContainer: s(90, 30),
    onSecondaryContainer: s(30, 90),
    tertiary: t(40, 80),
    onTertiary: t(100, 20),
    tertiaryContainer: t(90, 30),
    onTertiaryContainer: t(30, 90),
    surface,
    onSurface,
    background: surface,
    onBackground: onSurface,
    surfaceDim: n(87, 6),
    surfaceBright: n(98, 24),
    surfaceContainerLowest: n(100, 4),
    surfaceContainerLow: n(96, 10),
    surfaceContainer: n(94, 12),
    surfaceContainerHigh: n(92, 17),
    surfaceContainerHighest: n(90, 22),
    surfaceVariant: v(90, 30),
    onSurfaceVariant: v(30, 80),
    outline: v(50, 60),
    outlineVariant: v(80, 30),
    inverseSurface: n(20, 90),
    inverseOnSurface: n(95, 20),
    inversePrimary: p(80, 40),
    error: dark ? '#ffb4ab' : '#ba1a1a',
    onError: dark ? '#690005' : '#ffffff',
    errorContainer: dark ? '#93000a' : '#ffdad6',
    onErrorContainer: dark ? '#ffdad6' : '#93000a',
    scrim: '#000000',
  }
}
export type ColorScheme = ReturnType<typeof generate>
const cache = new Map<string, ColorScheme>()
export function colorScheme(seed: string, dark: boolean): ColorScheme {
  const hex = /^(?:#)?(?:[0-9a-f]{2})?[0-9a-f]{6}$/i.test(seed)
    ? seed.slice(-6).toUpperCase()
    : defaultSeed
  const key = hex + (dark ? 'D' : 'L')
  let colors = cache.get(key)
  if (!colors) {
    colors = generate(parseInt(hex, 16), dark)
    if (cache.size >= 8) cache.clear()
    cache.set(key, colors)
  }
  return colors
}

export function themeStyle(colors: ColorScheme) {
  return (
    (Object.keys(colors) as (keyof ColorScheme)[])
      .map((key) => '--' + key + ':' + colors[key] + ';')
      .join('') +
    'background-color:' +
    colors.surface +
    ';color:' +
    colors.onSurface +
    ';'
  )
}
