import { ModeOfOperation, padding, utils } from './vendor/aes'
import { Jar, gateway, card, auth, connect, policy, useFallback } from './campus-network'
import { PortalHttp, param, parseObject } from './portal-http'
import { CampusCard, cardTransport } from './campus-card'

const callback = gateway + '/rump_frontend/loginFromCas/'
const cardService = card + '/berserker-auth/cas/login/wisedu?targetUrl=' + card + '/plat/?name=loginTransit'
const methods: Record<string,string[]> = {
  '3': ['短信','reAuthDynamicCodeType'], '4': ['微信','reAuthWChatDynamicCodeType'],
  '5': ['今日校园','reAuthCpdailyDynamicCodeType'], '7': ['密保问题'], '10': ['OTP'],
  '11': ['邮箱','reAuthEmailDynamicCodeType'], '12': ['钉钉','reAuthDingTalkDynamicCodeType'],
  '13': ['WeLink','reAuthWeLinkDynamicCodeType'],
}
type Fields = Record<string,string>
export const initialAuth = () => ({
  stage: 'password', captcha: '', options: [] as string[], method: '', canSend: false,
})
function attributes(tag: string) {
  const attrs: Fields = Object.create(null)
  for (const m of tag.matchAll(/\s([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))
    attrs[m[1].toLowerCase()] = (m[2] || m[3] || m[4] || '').replace(/&amp;/g,'&').replace(/&quot;/g,'"')
  return attrs
}
function passwordForm(html: string) {
  const form = (html.match(/<form\b[^>]*>[\s\S]*?<\/form>/gi) || []).find(v => /pwdEncryptSalt/.test(v))
  if (!form) throw Error('无法读取统一认证登录表单')
  const fields: Fields = Object.create(null)
  let salt = ''
  for (const m of form.matchAll(/<input\b[^>]*>/ig)) {
    const a = attributes(m[0])
    if (a.id === 'pwdEncryptSalt') salt = (a.value || '').trim()
    if (a.type && a.type.toLowerCase() === 'hidden' && a.name && a.name !== 'passwordText') fields[a.name] = a.value || ''
  }
  if (!salt) throw Error('统一认证登录表单不完整')
  const captcha = (/<[^>]*\bid=["']captchaDiv["'][^>]*>/i.exec(form) || [])[0]
  const required = (!!captcha && !/\bhide\b/.test(captcha)) || /\bneedCaptcha\s*=\s*["']?(true|1)\b/i.test(html)
  return { fields, salt, required, slider: /\bcaptchaSwitch\s*=\s*["']?2\b/.test(html) }
}
async function encryptPassword(key: string, password: string) {
  const bytes = await new Promise<Uint8Array>((resolve,reject) =>
    wx.getRandomValues({ length: 80, success: r => resolve(new Uint8Array(r.randomValues)),
      fail: () => reject(Error('无法生成认证随机数')) }))
  if (bytes.length !== 80) throw Error('无法生成认证随机数')
  const alphabet = 'ABCDEFGHJKMNPQRSTWXYZabcdefhijkmnprstwxyz2345678'
  const chars = Array.from(bytes, v => alphabet[v % alphabet.length]).join('')
  const utf8 = utils.utf8.toBytes
  const aes = new ModeOfOperation.cbc(utf8(key), utf8(chars.slice(64)))
  const result = aes.encrypt(padding.pkcs7.pad(utf8(chars.slice(0,64) + password)))
  return wx.arrayBufferToBase64(result.buffer as ArrayBuffer)
}

export class PortalLogin {
  private http: PortalHttp
  private service: string
  private origin: string
  private pending: Fields | undefined
  private recipient: string
  private types: string[]
  private method: string
  private failures: number
  private passed: Set<string>
  private complete: boolean
  constructor(readonly vpn: boolean, readonly user: string) {
    this.origin = auth
    this.recipient = ''
    this.types = []
    this.method = ''
    this.failures = 0
    this.passed = new Set<string>()
    this.complete = false
    this.http = vpn ? new PortalHttp(true, new Jar()) : cardTransport(user)
    this.service = vpn ? callback : cardService
  }
  cancel() {
    this.pending = undefined
    if (!this.complete) this.http.cancel()
  }
  private loginUrl() { return this.origin + '/authserver/login?service=' + encodeURIComponent(this.service) }
  async start(password: string) {
    let page
    try {
      page = await this.http.follow(this.vpn ? gateway + '/rump_frontend/login/' : this.loginUrl())
    } catch (e) {
      if (this.vpn || this.http.vpn || policy() !== 0 || !/无法连接校园服务|未授权该校园服务域名/.test((e as Error).message)) throw e
      this.http.check()
      useFallback('cardsp.gdufe.edu.cn')
      this.http = cardTransport(this.user)
      page = await this.http.follow(this.loginUrl())
    }
    if (this.vpn && page.url.startsWith('http://authserver.gdufe.edu.cn/')) this.origin = auth.replace('https:', 'http:')
    if (!page.url.startsWith(this.origin + '/authserver/login') &&
        !(this.vpn && page.url === gateway + '/rump_frontend/login/')) throw Error('统一认证入口异常')
    const form = passwordForm(page.html)
    let captcha = form.required
    if (!captcha && this.vpn) {
      const probe = await this.http.request(this.origin + '/authserver/checkNeedCaptcha.htl?username=' + encodeURIComponent(this.user))
      const flag = String(parseObject(probe.body).isNeed)
      if (!/^(true|false|0|1)$/.test(flag)) throw Error('无法确认验证码要求')
      captcha = /true|1/.test(flag)
    }
    if (captcha && form.slider) throw Error('学校要求滑块验证，请先在学校门户完成验证')
    this.pending = { ...form.fields, username: this.user, password: await encryptPassword(form.salt,password),
      _eventId:'submit', cllt:'userNameLogin', dllt:'generalLogin' }
    return captcha ? this.refresh() : this.submitPassword('')
  }
  async refresh() {
    if (!this.pending) throw Error('请重新登录')
    const image = await this.http.request(this.origin + '/authserver/getCaptcha.htl?t=' + Date.now(), undefined, {}, true)
    return {...initialAuth(), stage:'captcha', captcha:image.body}
  }
  async submitPassword(captcha: string) {
    if (!this.pending) throw Error('请重新登录')
    const form = {...this.pending, captcha:captcha.trim()}
    this.pending = undefined
    return this.finish(await this.http.follow(this.loginUrl(), form))
  }
  private async finish(page: { url:string; html:string; ticket:string }) {
    const {html, url, ticket} = page
    if (this.vpn) {
      const status = await this.http.request(gateway + '/rump_frontend/getHomeParam/')
      if (status.status === 200 && /^\s*\{/.test(status.body) && String(parseObject(status.body).code) === '0') {
        this.http.check()
        connect(this.user, this.http.jar)
        this.complete = true
      }
    } else if (ticket) {
      await new CampusCard(this.user,this.http).authorize(ticket)
      this.complete = true
    }
    if (this.complete) return {...initialAuth(),stage:'ready'}
    if (/pwdEncryptSalt/.test(html) || !/reAuth|otpCode|二次认证|多因子认证/.test(html))
      throw Error('未完成认证，请检查账号、密码或验证码')
    const json = (/\breAuthParams\s*=\s*(\{[\s\S]*?\})\s*(?:;|<\/script>|$)/.exec(html) || [])[1]
    const config = json ? parseObject(json) : {}
    const service = config.service || param(url,'service') || this.service
    if (![this.service, this.service.replace(/\/$/,''), ...(this.vpn ? [] : [callback])].includes(service))
      throw Error('无法识别验证回调地址')
    this.service = service
    this.recipient = config.reAuthUserId || this.user
    const fixed = config.reAuthType || (this.vpn && param(url,'reAuthType'))
    const types = new Set<string>()
    if (fixed) types.add(String(fixed))
    else {
      for (const m of html.matchAll(/<(?:a|input)\b[^>]*>|<select\b[^>]*>[\s\S]*?<\/select>|<script\b[^>]*>[\s\S]*?<\/script>/gi)) {
        const tag = m[0].split('>')[0]
        if (/\bdisabled\b/.test(tag)) continue
        const a = attributes(tag)
        if (a.name === 'reAuthType') {
          if (a.value) types.add(a.value)
          for (const opt of m[0].matchAll(/<option\b[^>]*>/gi))
            if (!/disabled/.test(opt[0])) types.add(attributes(opt[0]).value)
        }
        if (a.name === 'otpCode' && a.type !== 'hidden') types.add('10')
        for (const match of (a.href || (tag.startsWith('<script') ? m[0] : '')).matchAll(/reAuthType(?:=|%3D|["'\s:]+)(\d+)/gi))
          types.add(match[1])
      }
      if (!types.size && json) Object.keys(methods).forEach(k => types.add(k))
    }
    this.types = [...types].filter(t => methods[t] && !this.passed.has(t))
    if (!this.types.length) throw Error('当前验证方式不可用，请在学校门户完成验证')
    this.failures = 0
    return this.choose(this.types.length === 1 ? 0 : -1)
  }
  choose(index: number) {
    this.method = this.types[index] || ''
    return {...initialAuth(), stage:'verify', options:this.types.map(t => methods[t][0]),
      method:(methods[this.method] || [])[0] || '', canSend:!!(methods[this.method] || [])[1]}
  }
  async send() {
    const type = (methods[this.method] || [])[1]
    if (!type) throw Error('请先选择验证方式')
    const r = await this.http.request(this.origin + '/authserver/dynamicCode/getDynamicCodeByReauth.do',
      {userName:this.recipient, authCodeTypeName:type})
    if (!['success','wechat_success','cpdaily_success'].includes(parseObject(r.body).res)) throw Error('发送失败，请稍后再试')
  }
  async verify(input: string) {
    const type = this.method, code = input.trim()
    const otp = type === '10', question = type === '7'
    if (!type || !code || (otp && !/^\d{6}$/.test(code))) throw Error('请检查验证方式和验证码')
    if (this.failures >= 3) throw Error('请重新登录')
    const r = await this.http.request(this.origin + '/authserver/reAuthCheck/reAuthSubmit.do', {
      service:this.service, reAuthType:type, isMultifactor:'true', isMutifactor:'true', password:'',
      dynamicCode:otp || question ? '' : code, uuid:'', answer1:question ? code : '', answer2:'',
      otpCode:otp ? code : '', skipTmpReAuth:'true',
    })
    const result = /^\s*\{/.test(r.body) ? parseObject(r.body) : {code:r.body.trim()}
    if (r.status !== 200 || String(result.success) === 'false' || /fail|error|401|403/i.test(result.code) ||
        ![result.code,result.msg].some(v => /^(reauth_success|success|认证成功|验证成功|二次认证成功)$/i.test(v))) {
      this.failures++
      throw Error(this.failures >= 3 ? '验证失败，请重新登录' : '验证码无效，请重试')
    }
    this.passed.add(type)
    this.method = ''
    return this.finish(await this.http.follow(this.loginUrl()))
  }
}
