// Local SVG images do not inherit the WXSS foreground. Run after changing the source SVGs.
const fs = require('node:fs')
const path = require('node:path')
const root = path.join(__dirname, '../miniprogram/assets')
const target = path.join(root, 'night')
fs.mkdirSync(target, { recursive: true })
const icon = {
  '#494957': '#d5d4e1',
  '#41414c': '#d5d4e1',
  '#2842ae': '#bdc6ff',
  '#863773': '#ffb4df',
  '#4058bd': '#bdc6ff',
  '#e0e2f9': '#424559',
  '#ffd8ee': '#633c55',
  '#dce2ff': '#33437c',
}
const map = {
  '#a2d9f8': '#284456',
  '#b2dfab': '#334e40',
  '#b9bfd4': '#535665',
  '#c7e5bf': '#334439',
  '#d9bbac': '#65564f',
  '#ecefe6': '#22272c',
  '#fff8df': '#60594d',
  '#ffffff': '#41444d',
}
for (const file of fs.readdirSync(root).filter((x) => x.endsWith('.svg'))) {
  const colors = file === 'avatar-ink.svg' ? { '#1b1b25': '#e5e1ec' } : file.startsWith('map') ? map : icon
  const svg = fs.readFileSync(path.join(root, file), 'utf8')
  fs.writeFileSync(
    path.join(target, file),
    svg.replace(/#[a-f0-9]{6}/gi, (x) => colors[x.toLowerCase()] || x),
  )
}
// Keep the alpha of each TwoTone path. Skyline image elements cannot inherit text color.
for (const [folder, fill] of [['on-light', '#ffffff'], ['on-dark', '#101329']]) {
  const dir = path.join(root, folder)
  fs.mkdirSync(dir, { recursive: true })
  for (const name of ['AutoMode.svg', 'LightMode.svg', 'DarkMode.svg', 'Face4.svg', 'FaceRetouchingNatural.svg', 'ViewModule.svg', 'Schedule.svg']) {
    const svg = fs.readFileSync(path.join(root, name), 'utf8')
    fs.writeFileSync(path.join(dir, name), svg.replace(/fill="#494957"/g, 'fill="' + fill + '"'))
  }
}
