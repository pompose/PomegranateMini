import type { Row } from './academic'
export type Camera = { x: number; y: number; zoom: number }
export const overview = { x: 50, y: 50, zoom: 1 }
const limit = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))
export function mapScene(
  campus: number,
  width: number,
  height: number,
  camera: Camera,
  items: Row[],
  selected: string,
  filtered: boolean,
  group = '',
  dark = false,
  accent = '#4058bd',
) {
  const aspect = campus === 1 ? 1436 / 1338 : 598 / 996
  const fit = Math.min(width - 28, (height - 28) * aspect) / (campus ? 1436 : 598)
  const maxZoom = group ? Math.max(5, 10 / fit) : 10
  if (!(camera.zoom > 0)) camera = overview
  const zoom = limit(camera.zoom, 1, maxZoom)
  const w = (campus ? 1436 : 598) * fit * zoom,
    h = w / aspect
  const metersPerPixel = (campus ? 1436 : 598) / w
  const scaleMeters = [200, 100, 50, 20, 10, 5, 2, 1].find((n) => n / metersPerPixel <= 104) || 1
  const scaleWidth = scaleMeters / metersPerPixel
  const x = limit(camera.x, 0, 100)
  const y = limit(camera.y, 0, 100)
  const left = width / 2 - (w * x) / 100,
    top = height / 2 - (h * y) / 100
  const pins: {
    title: string
    left: number
    top: number
    i: number
    active: boolean
    label: boolean
    labelX: number
    labelY: number
    labelW: number
    icon: number
    members: number[]
    color: string
  }[] = []
  const order = items
    .map((r, i) => ({ i, r, active: r.title === selected }))
    .sort(
      (a, b) =>
        Number(b.active) - Number(a.active) || Number(!!b.r.landmark) - Number(!!a.r.landmark),
    )
  const colors = dark
    ? [
        accent,
        accent,
        '#d7baff',
        '#ffb875',
        '#ff9dac',
        '#a4d8f5',
        '#a4d8f5',
        '#afd7a6',
        accent,
        '#daddc3',
        '#93d7c5',
      ]
    : [
        accent,
        accent,
        '#6750a4',
        '#94501b',
        '#a73146',
        '#32627a',
        '#32627a',
        '#3a644a',
        accent,
        '#5c604e',
        '#18715f',
      ]
  const kind = (i: number) => (items[i].groups || [])[0]
  // Build clusters before clipping so panning never changes the anchor or count.
  for (const { r, i, active } of order) {
    const [u, v] = (r.more || '').split(',').map(Number),
      px = left + (w * u) / 100,
      py = top + (h * v) / 100
    if (!Number.isFinite(px + py)) continue
    let nearest = 36 * 36
    let neighbor: (typeof pins)[number] | undefined
    for (const pin of pins) {
      const distance = (pin.left - px) ** 2 + (pin.top - py) ** 2
      if (distance < nearest) {
        nearest = distance
        neighbor = pin
      }
    }
    if (neighbor) {
      neighbor.members.push(i)
      continue
    }
    pins.push({
      i,
      title: r.title,
      active,
      left: px,
      top: py,
      label: false,
      labelX: 0,
      labelY: 0,
      labelW: 0,
      icon: 0,
      members: [i],
      color: '',
    })
  }
  type Box = [number, number, number, number]
  const occupied: Box[] = [
    [width - 54, 8, width, 39],
    [0, height - 52, 140, height],
    height < 220 && width >= 210
      ? [0, 0, 124, 52]
      : [width - 53, height - 132, width, height],
  ]
  const fits = ([l, t, r, b]: Box) =>
    l >= 0 &&
    t >= 0 &&
    r <= width &&
    b <= height &&
    !occupied.some(([x, y, a, c]) => x < r && y < b && l < a && t < c)
  const visible = pins.filter((p) => fits([p.left - 18, p.top - 18, p.left + 18, p.top + 18]))
  const radius = (p: (typeof pins)[number]) => (p.members.length > 1 ? 18 : p.active ? 15 : 12)
  for (const p of visible) {
    const r = radius(p)
    occupied.push([p.left - r, p.top - r, p.left + r, p.top + r])
  }
  for (const p of visible) {
    const cluster = p.members.length > 1
    const category =
      cluster && filtered && group && group !== '全部'
        ? group
        : p.members.every((i) => kind(i) === kind(p.i))
          ? kind(p.i)
          : '全部'
    p.icon =
      !cluster && items[p.i].detail.startsWith('图书馆')
        ? 10
        : Math.max(0, mapGroups.indexOf(category))
    p.color = p.active ? accent : colors[p.icon]
    const d = radius(p) + 3
    const size = Math.min(
      limit(width * 0.37, 100, 168),
      8 + Array.from(p.title).reduce((v, c) => v + (c.charCodeAt(0) > 127 ? 11 : 7), 0),
    )
    const x = p.left,
      y = p.top
    for (const [l, t] of [
      [x + d, y - 10],
      [x - d - size, y - 10],
      [x - size / 2, y - d - 20],
      [x - size / 2, y + d],
    ]) {
      if (!fits([l, t, l + size, t + 20])) continue
      p.label = true
      p.labelX = l - x + 18
      p.labelY = t - y + 18
      p.labelW = size
      occupied.push([l - 3, t - 3, l + size + 3, t + 23])
      break
    }
  }
  return {
    w,
    h,
    width,
    height,
    left,
    top,
    x,
    y,
    zoom,
    pins: visible,
    scaleWidth,
    scaleMeters,
    maxZoom,
    fit,
  }
}
export const mapGroups = [
  '全部',
  '教学',
  '宿舍',
  '餐饮',
  '快递',
  '厕所',
  '生活',
  '运动',
  '地标',
  '交通',
]
export function mapMatches(items: Row[], category: string, word: string, contextual = false) {
  const normalize = (s: string) =>
    s
      .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
      .toLowerCase()
      .replace(/[·•、,:()\s]/g, '')
      .replace(/北([2345])/g, (_, n) => '北' + '二三四五'[Number(n) - 2])
  const q = normalize(word)
  return items
    .filter(
      (r) =>
        category === '全部' ||
        (r.groups || []).includes(category) ||
        r.detail.split(' · ')[0] === category,
    )
    .map((r) => {
      let rank = 0,
        roomQuery = ''
      if (!q) return { ...r, rank, roomQuery }
      const fields = r.detail.split(' · ')
      for (const alias of [r.title, ...fields.slice(1)]) {
        const name = normalize(alias)
        if (!name) continue
        const start = q.indexOf(name)
        const hit = start >= 0 && (r.groups || []).includes('教学')
          ? q.slice(start + name.length).match(/^-*(?:教室)?([a-z]?\d[0-9a-z-]*)室?$/)
          : null
        const score = q === name ? (alias === r.title ? 5 : 4)
          : hit || (contextual && start >= 0 && name.length >= 3) ? 3
          : !contextual && name.includes(q) ? 2 : 0
        if (score > rank) {
          rank = score
          roomQuery = hit ? hit[1].toUpperCase() : ''
        }
      }
      if (!contextual && fields[0].includes(q)) rank = Math.max(1, rank)
      return { ...r, rank, roomQuery }
    })
    .filter((r) => !word.trim() || r.rank)
    .sort((a, b) => b.rank - a.rank)
}

export function mapCampus(location: string) {
  if (/佛山校区|三水校区/.test(location)) return 1
  if (/广州校区|广州本部|校本部/.test(location)) return 0
  return -1
}

function locationTerm(location: string) {
  return location.replace(/广东财经大学|广州校区|佛山校区|三水校区|广州本部|校本部/g, '').trim()
}

export function mapSearch(campuses: Row[][], current: number, query: string, original: string, both: boolean) {
  const explicit = mapCampus(query)
  const contextual = explicit >= 0 || query === original
  const term = contextual ? locationTerm(query) : query.trim()
  const scope = explicit >= 0 ? [explicit] : both ? [0, 1] : [current]
  return scope.flatMap((campus) =>
    term ? mapMatches(campuses[campus], '全部', term, contextual).map((r) => ({ ...r, campus })) : [],
  ).sort((a, b) => b.rank - a.rank)
}

export function uniqueLocation(matches: ReturnType<typeof mapSearch>) {
  const best = matches[0]
  if (!best || best.rank < 3 || matches.slice(1).some((r) =>
    r.rank === best.rank || (r.rank >= 3 && r.campus !== best.campus))) return undefined
  return best
}

export function mapDestination(campuses: Row[][], preferred: number, location: string) {
  const explicit = mapCampus(location)
  const match = uniqueLocation(mapSearch(campuses, preferred, location, location, true))
  return { word: locationTerm(location), campus: match ? match.campus : explicit >= 0 ? explicit : preferred }
}

export function focusScale(campus: number, places: Row[], x: number, y: number) {
  let nearest = Infinity
  for (const place of places) {
    if (!place.more) continue
    const [u, v] = place.more.split(',').map(Number)
    const distance =
      Math.hypot((x - u) * (campus ? 1436 : 598), (y - v) * (campus ? 1338 : 996)) / 100
    if (distance > 0) nearest = Math.min(nearest, distance)
  }
  return Math.max(1.5, 44 / nearest)
}
