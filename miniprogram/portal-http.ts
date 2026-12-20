import { Jar, auth, card, gateway, original, route, networkRevision } from './campus-network'

type Fields = Record<string,string>
type Result = { status: number; body: string; location: string }
function header(h: WechatMiniprogram.IAnyObject, name: string) {
  return h && h[Object.keys(h).find(k => k.toLowerCase() === name) || '']
}
export function param(url: string, key: string) {
  const pair = url.split('?').slice(1).join('?').split('&').find(s => s.startsWith(key + '='))
  return pair ? decodeURIComponent(pair.slice(key.length + 1)) : ''
}
export function parseObject(text: string) {
  try {
    const obj = JSON.parse(text.replace(/^\uFEFF/, ''))
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj as WechatMiniprogram.IAnyObject
  } catch {}
  throw Error('校园服务返回格式异常，请重新登录')
}
export function checkHost(url: string, vpn: boolean) {
  const hosts = vpn ? [gateway, auth, card, 'http://authserver.gdufe.edu.cn'] : [auth, card]
  if (!hosts.some(h => url.startsWith(h + '/')) || /[\\\s]/.test(url) ||
    /\/(?:\.|%2e){1,2}(?:\/|[?#]|$)/i.test(url)) throw Error('无效的统一认证地址')
}
function resolve(current: string, link: string, vpn: boolean) {
  let raw = link.trim().replace(/&amp;/g, '&').split('#')[0]
  if (/^\/\//.test(raw)) raw = 'https:' + raw
  if (vpn && /^\/(webvpn|rump_frontend|frontend_static)\//.test(raw)) raw = gateway + raw
  if (raw.startsWith('/')) raw = current.split('/').slice(0,3).join('/') + raw
  if (raw.startsWith('?')) raw = current.split('?')[0] + raw
  if (!/^https?:\/\//.test(raw) && /^[a-zA-Z0-9_-]/.test(raw)) raw = current.split('?')[0].replace(/[^/]+$/, '') + raw
  raw = original(raw.replace(/^https:\/\/sec\.gdufe\.edu\.cn:443\//, gateway + '/'))
  checkHost(raw, vpn)
  return raw
}

export class PortalHttp {
  private version: number
  private cancelled: boolean
  constructor(readonly vpn: boolean, readonly jar: Jar) {
    this.version = networkRevision()
    this.cancelled = false
  }
  cancel() { this.cancelled = true }
  check() {
    if (this.cancelled || networkRevision() !== this.version) throw Error('连接已切换，请重试')
  }
  async request(target: string, fields?: Fields, extra: Fields = {}, image = false) {
    this.check()
    checkHost(target, this.vpn)
    const runtime = wx as typeof wx & {getAppBaseInfo?: () => {SDKVersion:string}}
    const sdk = runtime.getAppBaseInfo ? runtime.getAppBaseInfo().SDKVersion : ''
    if (sdk) {
      const [major,minor,patch] = sdk.split('.').map(Number)
      if (major < 3 || (major === 3 && (minor < 2 || (minor === 2 && patch < 2))))
        throw Error('请更新微信后再使用统一认证')
    }
    const url = this.vpn ? route(target) : target
    if (!url.startsWith('https://')) throw Error('需要安全连接')
    const cookie = this.jar.header(url)
    const response = await new Promise<Result>((resolve, reject) => {
      let done = false
      const finish = (status: number, h: WechatMiniprogram.IAnyObject, data: unknown, cookies?: string[]) => {
        if (done) return
        done = true
        try {
          this.check()
          const set = header(h,'set-cookie')
          this.jar.receive(url, cookies && cookies.length ? cookies : Array.isArray(set) ? set :
            String(set || '').split(/,(?=\s*[^;,=\s]+=)/))
          const location = status >= 300 && status < 400 ? String(header(h,'location') || '') : ''
          let body = typeof data === 'string' ? data : JSON.stringify(data || {})
          if (image && !location) {
            if (!(data instanceof ArrayBuffer) || !data.byteLength || data.byteLength > 1024 * 1024)
              throw Error('图形验证码加载失败')
            const first = new Uint8Array(data)[0]
            const mime = first === 255 ? 'jpeg' : first === 137 ? 'png' : first === 71 ? 'gif' : ''
            if (!mime) throw Error('验证码格式异常')
            body = 'data:image/' + mime + ';base64,' + wx.arrayBufferToBase64(data)
          }
          resolve({status, body, location})
        } catch (e) { reject(e) }
      }
      const task = wx.request({
        url, ...{redirect: 'manual'}, timeout: 20000, method: fields ? 'POST' : 'GET',
        dataType: '其他', responseType: image ? 'arraybuffer' : 'text',
        header: { ...extra, ...(cookie ? { Cookie: cookie } : {}),
          ...(fields ? {'content-type':'application/x-www-form-urlencoded'} : {}) },
        data: fields && Object.keys(fields).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(fields[k])).join('&'),
        success: r => finish(r.statusCode, r.header, r.data, r.cookies),
        fail: e => reject(Error(/domain list/.test(e.errMsg) ? '微信未授权该校园服务域名' :
          /ssl|cert/i.test(e.errMsg) ? '校园服务证书校验失败' : '无法连接校园服务，请检查网络')),
      })
      // Manual redirects may finish via the headers callback without a response body.
      if (task && task.onHeadersReceived) task.onHeadersReceived(r => {
        if (header(r.header,'location')) finish((r as {statusCode?:number}).statusCode || 302, r.header, '')
      })
    })
    this.check()
    return response
  }
  async follow(url: string, form?: Fields) {
    let ticket = ''
    for (let i = 0; i < 15; i++) {
      const result = await this.request(url, form)
      if (result.status >= 400) throw Error('统一认证请求失败，请重试')
      if (form && [307,308].includes(result.status)) throw Error('认证地址已变更，请重新登录')
      form = undefined
      if (url.startsWith(card + '/')) ticket = param(url,'ticket') || ticket
      let link = result.location
      if (!link && this.vpn) {
        if (url.startsWith(gateway + '/frontend_static/frontend/login/cas_login.html'))
          link = param(url,'url')
        else link = (/<a\b[^>]*\bid=["']url["'][^>]*\bhref=["']([^"']+)/i.exec(result.body) || [])[1] ||
          (/<meta\b[^>]*refresh[^>]*url=([^"'>]+)/i.exec(result.body) || [])[1] || ''
      }
      if (!link) return {url, html: result.body, ticket}
      url = resolve(url, link, this.vpn)
    }
    throw Error('统一认证跳转次数过多')
  }
}
