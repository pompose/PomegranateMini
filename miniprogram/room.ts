// Mirrors DemoCampusCard. Never substitute these values for signed-in account data.
export const demoDorms = [
  ['广州校区', '01', '301', '42.60', '18.50'],
  ['广州校区', '01', '302', '26.30', '12.00'],
  ['广州校区', '02', '403', '17.80', '8.20'],
  ['佛山校区', '03', '205', '58.40', '24.60'],
  ['佛山校区', '04', '412', '31.20', '16.40'],
]
export function dormChoices(campus: string, building = '') {
  const matches = demoDorms.filter((r) => r[0] === campus && (!building || r[1] === building))
  return {
    dormCampus: campus,
    building,
    choices: Array.from(new Set(matches.map((r) => r[building ? 2 : 1]))),
  }
}
export function dormFor(campus: number, stored?: string[]) {
  const initial = demoDorms.find(
    (r) => stored && stored.length === 3 && stored.every((v, i) => r[i] === v),
  )
  return initial || demoDorms[campus === 1 ? 3 : 0]
}
