import { courseText } from './course-text'
import { readEncrypted, writeEncrypted } from './secure-store'
// Fixed service allowlist. Wire values follow WebVpnUrlRouter for sec.gdufe.edu.cn:443.
const codes: Record<string,string> = {
  'http': 'LjIwMy4yMTUuMTY1LjE2MQ==',
  'https': 'LjIwMy4yMTUuMTY1LjE2MS4xNjM=',
  'jwxt.gdufe.edu.cn': 'LjIwNS4yMTguMTY5LjE2NS45NC4xNTMuMTk5LjE2NS4xOTkuMTUxLjk0LjE1OC4xNTEuMjE5Ljk5LjE0OS4yMTE=',
  '2ketang.gdufe.edu.cn': 'LjE0OS4yMDYuMTUwLjE2NS4xNDUuMTYwLjIwMi45NC4yMDAuMTUwLjE2NS4xNTkuMTUyLjE0OC4xNTQuMTUwLjIxOC45NS4xNDcuMjEw',
  'lib.gdufe.edu.cn': 'LjIwNy4yMDQuMTQ3Ljk1LjE1MS4xNTAuMjE2LjE1MC4xOTguOTYuMTQ5LjE1Ny4xNjguMTQ4LjE1Mi4xNjA=',
  'authserver.gdufe.edu.cn': 'LjE5Ni4yMTYuMTY1LjE1My4xNjMuMTUxLjIxMy4xNjYuMTk4LjE2NC45NC4xNjAuMTUxLjIxOS4xNTUuMTUxLjE0Ny4xNTAuMTQ4LjIxNy4xMDAuMTU2LjE2MQ==',
}

export const gateway = 'https://sec.gdufe.edu.cn'
export const auth = 'https://authserver.gdufe.edu.cn'
const prefix = gateway + '/webvpn/'
export function route(url: string) {
  const parts = /^(https?):\/\/([a-z0-9.]+)(\/[^?#]*)?(?:\?([^#]*))?(#.*)?$/.exec(url)
  if (!parts || !parts[2].endsWith('.gdufe.edu.cn') || !codes[parts[2]]) return url
  return prefix + codes[parts[1]] + '/' + codes[parts[2]] + (parts[3] || '/') +
    '?vpn-0=' + (parts[4] ? '&' + parts[4] : '') + (parts[5] || '')
}
export function original(url: string) {
  if (!url.startsWith(prefix)) return url
  const [scheme, domain, ...path] = url.slice(prefix.length).split('/')
  const resolve = (v: string) => Object.keys(codes).find(k => codes[k] === v)
  const protocol = resolve(scheme), host = resolve(domain)
  if (!host || !host.endsWith('.gdufe.edu.cn') || !protocol || !/^https?$/.test(protocol))
    throw Error('无法识别校园服务地址')
  return protocol + '://' + host + '/' + path.join('/').replace(/\?vpn-0=?(&|$)/, (_, sep) => sep ? '?' : '')
}

type Cookie = { origin: string; path: string; pair: string }
export class Jar {
  private entries: Cookie[]
  constructor() { this.entries = [] }
  header(url: string) {
    return this.entries.filter(c => url.startsWith(c.origin + '/') &&
      (url.split('?')[0] + '/').startsWith(c.origin + c.path.replace(/\/?$/, '/')))
      .sort((a,b) => b.path.length - a.path.length).map(c => c.pair).join('; ')
  }
  receive(url: string, cookies: string[]) {
    const origin = url.split('/').slice(0,3).join('/')
    for (const raw of cookies) {
      const pair = raw.split(';')[0].trim()
      const name = pair.split('=')[0]
      if (!name || !pair.includes('=') || /[\r\n]/.test(pair)) continue
      const path = (/;\s*path=(\/[^;]*)/i.exec(raw) || [])[1] || '/'
      this.entries = this.entries.filter(c =>
        c.origin !== origin || c.path !== path || !c.pair.startsWith(name + '='))
      if (pair !== name + '=' && !/;\s*max-age=0\b/i.test(raw))
        this.entries.push({ origin, path, pair })
    }
  }
}

let gatewaySession: { user: string; jar: Jar } | undefined
let revision = 0
const switched = new Set<string>()
export function policy() {
  const mode = wx.getStorageSync && wx.getStorageSync('connection')
  return mode === 2 || mode === 1 ? mode : 0
}
export function proxyFor(service: string) {
  return policy() === 2 || (policy() === 0 && switched.has(service))
}
export function vpnUser() { return gatewaySession ? gatewaySession.user : '' }
export function networkRevision() { return revision }
export function connect(user: string, jar: Jar) {
  forgetGateway()
  gatewaySession = {user, jar}
  revision++
}
export function disconnectVpn() {
  gatewaySession = undefined
  forgetGateway()
  switched.clear()
  revision++
}
export function changePolicy(mode: number) {
  if (mode === policy()) return
  wx.setStorageSync('connection', mode)
  switched.clear()
  revision++
}
export function vpnJar(user?: string) {
  if (!gatewaySession) throw Error('请先登录 WebVPN')
  if (user && gatewaySession.user !== user) throw Error('请切换至对应账号的 WebVPN')
  return gatewaySession.jar
}
const savedKey = 'vpn.gateway.v1'
let restoring: Promise<void> | undefined
let pendingWrite = Promise.resolve()
function forgetGateway() {
  if (wx.removeStorageSync) wx.removeStorageSync(savedKey)
}
export function rememberGateway() {
  const active = gatewaySession
  if (!active) return Promise.resolve()
  // Save only the verified gateway cookies, before any business request.
  const cookie = active.jar.header(gateway + '/rump_frontend/getHomeParam/')
  if (!cookie) return Promise.reject(Error('未取得可保存的网关会话'))
  const next = pendingWrite.then(async () => {
    if (active !== gatewaySession) return
    await writeEncrypted(savedKey,{ user:active.user, cookie })
    if (active !== gatewaySession) forgetGateway()
  })
  pendingWrite = next.catch(() => {})
  return next
}
export function restoreGateway() {
  if (gatewaySession || restoring || policy() === 1 || !wx.getStorageInfoSync ||
      !wx.getStorageInfoSync().keys.includes(savedKey)) return restoring
  const version = revision
  restoring = (async () => {
    const saved = await readEncrypted(savedKey) as { user:string; cookie:string }
    if (!saved || !/^\d{1,11}$/.test(saved.user) || typeof saved.cookie !== 'string' ||
        !saved.cookie || /[\r\n]/.test(saved.cookie) || version !== revision) return
    const jar = new Jar()
    const url = gateway + '/rump_frontend/getHomeParam/'
    jar.receive(url,saved.cookie.split('; '))
    await new Promise<void>(resolve => {
      wx.request({
        url, timeout:10000, ...{redirect:'manual'}, header:{Cookie:jar.header(url)},
        success(r) {
          if (version !== revision) return resolve()
          const result = r.data as {code?:number}
          if (r.statusCode === 200 && result && String(result.code) === '0') {
            jar.receive(url,r.cookies || [])
            gatewaySession = {user:saved.user,jar}
          } else if (r.statusCode === 401 || r.statusCode === 403 || (result && String(result.code) === '11')) {
            forgetGateway()
          }
          resolve()
        },
        fail: () => resolve(),
        complete: () => resolve(),
      })
    })
  })().catch(() => {}).finally(() => { restoring = undefined })
  return restoring
}
function readOnly(o: WechatMiniprogram.RequestOption) {
  const path = o.url.split(/[?#]/)[0]
  if (/(?:xkOper|xstkOper)$/i.test(path)) return false
  if (!o.method || o.method === 'GET' || o.method === 'HEAD') return true
  return o.method === 'POST' && (
    path === 'https://lib.gdufe.edu.cn/meta-local/opac/search/' ||
    /^https?:\/\/jwxt\.gdufe\.edu\.cn\/jsxsd\/(?:xsxkkc\/xsxk\w+xk|jspyfa\/(?:pyfa_find|zypyfa_query))$/.test(path)
  )
}
export function useFallback(service: string) {
  if (policy() === 0) switched.add(service)
}
export function serviceRequest(o: WechatMiniprogram.RequestOption, user?: string) {
  const dest = route(o.url)
  if (dest === o.url) { wx.request(o); return }
  const service = o.url.split('/')[2]
  if (restoring && policy() !== 1) {
    const before = revision
    restoring.then(() => {
      if (before === revision) serviceRequest(o,user)
      else if (o.fail) o.fail({errMsg:'连接已切换，请重试'})
    })
    return
  }
  // A later read may run on campus Wi-Fi. Never replay a failed write or
  // interrupt an authenticated gateway session.
  if (!gatewaySession && policy() === 0 && readOnly(o)) switched.delete(service)
  const version = revision
  const fail = (errMsg: string) => o.fail && o.fail({errMsg})
  function send(proxy: boolean) {
    const url = proxy ? dest : o.url
    const header = {...o.header}
    let jar: Jar | undefined
    if (proxy) {
      try { jar = vpnJar(user) } catch (e) { return fail((e as Error).message) }
      header.Cookie = jar.header(url)
    }
    const isolated = /(?:xkOper|xstkOper)(?:[?#]|$)/i.test(o.url)
    const task = wx.request({
      ...o, url, header, ...(isolated ? {redirect:'manual'} : {}),
      success(r) {
        if (version !== revision || proxy !== proxyFor(service)) return fail('连接已切换，请重试')
        if (isolated && r.statusCode >= 300 && r.statusCode < 400)
          return fail('登录状态已改变，请核实操作结果')
        if (/\/jsxsd\/xsxk/.test(o.url) && r.data instanceof ArrayBuffer)
          r = {...r, data: courseText(r.data)}
        if (jar) {
          if (typeof r.data === 'string' && /rump_frontend\/login|id=["']pwdFromId["']/.test(r.data)) {
            disconnectVpn()
            return fail('WebVPN 已过期，请重新连接')
          }
          jar.receive(url, r.cookies || [])
          // Gateway cookies must never enter the direct service's cookie jar.
          r = {...r, cookies: []}
        }
        if (o.success) o.success(r)
      },
      fail(e) {
        if (version !== revision) return fail('连接已切换，请重试')
        if (!proxy && policy() === 0 && !/abort|cert|ssl/i.test(e.errMsg)) {
          useFallback(service)
          if (!gatewaySession) return fail('直连失败，请登录 WebVPN')
          // Selection and withdrawal are writes even though the school accepts GET.
          if (readOnly(o)) return send(true)
          return fail('已切换到 WebVPN，请确认操作结果后重试')
        }
        if (o.fail) o.fail(e)
      },
    })
    if (isolated && task && task.onHeadersReceived) task.onHeadersReceived(r => {
      if (r.header && (r.header.Location || r.header.location)) fail('登录状态已改变，请核实操作结果')
    })
  }
  send(proxyFor(service))
}
