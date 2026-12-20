import { card, networkRevision, proxyFor, vpnJar, Jar } from './campus-network'
import { PortalHttp, parseObject } from './portal-http'
const authHeader = 'Basic bW9iaWxlX3NlcnZpY2VfcGxhdGZvcm06bW9iaWxlX3NlcnZpY2VfcGxhdGZvcm1fc2VjcmV0'
export type Choice = { id: string; name: string }
const fields = ['campus','building','room']
export function boundRoom(scene: string) {
  const parts = new Map<string,string>()
  for (const part of scene.split(';').filter(Boolean)) {
    const i = part.indexOf(':')
    const field = part.slice(0,i), id = part.slice(i+1).split('#$#')[0].trim()
    if (!fields.includes(field) || parts.has(field) || !id) return []
    parts.set(field,id)
  }
  return parts.size === 3 ? fields.map(f => parts.get(f)!) : []
}

export function cardTransport(user: string) {
  const vpn = proxyFor('cardsp.gdufe.edu.cn')
  return new PortalHttp(vpn, vpn ? vpnJar(user) : new Jar())
}
let current: CampusCard | undefined
export function currentCard(user: string) {
  if (current && current.revision === networkRevision() && (!user || current.user === user)) return current
  return undefined
}
export function clearCard() { if (current) current.http.cancel(); current = undefined }
export class CampusCard {
  readonly revision: number
  private token: string
  constructor(readonly user: string, readonly http: PortalHttp) {
    this.revision = networkRevision()
    this.token = ''
  }
  async authorize(ticket: string) {
    const r = await this.http.request(card + '/berserker-auth/oauth/token', {
      username:ticket, password:ticket, grant_type:'password', scope:'all',
      loginFrom:'app', logintype:'sso', device_token:'h5',
    }, {Authorization: authHeader})
    const token = parseObject(r.body).access_token
    if (r.status !== 200 || typeof token !== 'string' || !token || /\s/.test(token)) throw Error('一卡通登录失败，请重试')
    const profile = await this.http.request(card + '/berserker-base/user', undefined, {'synjones-auth':'bearer ' + token})
    const data = parseObject(profile.body).data
    if (profile.status !== 200 || !data || typeof data !== 'object' || !Object.keys(data).length)
      throw Error('无法验证一卡通身份')
    this.http.check()
    clearCard()
    this.token = token
    current = this
  }
  private async query(fee: number, params?: Record<string,string>) {
    const feeitemid = fee ? '5' : '1'
    const url = card + '/charge/feeitem/' + (params ? 'getThirdData' : 'singleFeeitem?feeitemid=' + feeitemid)
    if (this !== current || !this.token) throw Error('请重新登录一卡通')
    const r = await this.http.request(url, params && {...params,feeitemid}, {'synjones-auth':'Bearer ' + this.token})
    if (this !== current) throw Error('一卡通账号已切换')
    const expired = [401,403].includes(r.status) || !!r.location || /pwdFromId/.test(r.body)
    if (r.body.length > 1024*1024) throw Error('一卡通返回数据过大')
    const data = expired ? {} : parseObject(r.body)
    if (expired || ['401','403'].includes(String(data.code)) ||
        /未登录|登录失效|登录过期|token失效|token过期|unauthorized|invalid.token|token expired/i.test(data.msg || data.message || '')) {
      clearCard()
      throw Error('一卡通登录已过期，请重新登录')
    }
    if (r.status !== 200 || String(data.success) === 'false' ||
        (!['0','200'].includes(String(data.code)) && !(data.code == null && params && params.type === 'IEC')))
      throw Error('一卡通查询失败，请重试')
    return data
  }
  async initial(fee: number) {
    const data = await this.query(fee)
    if (String(data.feeitem && data.feeitem.feeitemid) !== (fee ? '5' : '1')) throw Error('费用项目不匹配')
    const saved = wx.getStorageSync(this.key(fee))
    const ids = String(data.feeitem.bindStatus) === '1' ? boundRoom(data.sceneinfo || '') : []
    return this.select(fee, ids.length ? ids : Array.isArray(saved) ? saved : [])
  }
  private key(fee: number) { return 'room:user-' + this.user + ':' + fee }
  async select(fee: number, ids: string[]) {
    const options: Choice[][] = []
    const selected: Choice[] = []
    const parents: Record<string,string> = {}
    for (let level=0; level<3; level++) {
      const result = await this.query(fee,{...parents,type:'select',level:String(level)})
      const rows = result.map && result.map.data
      if (!Array.isArray(rows)) throw Error('宿舍列表格式异常')
      const seen = new Set<string>()
      const list = rows.map(row => {
        const id = String(row && row.value != null ? row.value : '').trim()
        if (!id || (typeof row.value !== 'string' && !Number.isSafeInteger(row.value)) ||
            seen.has(id) || typeof row.name !== 'string' || !row.name.trim()) throw Error('宿舍列表格式异常')
        seen.add(id)
        return {id, name:row.name.trim()}
      })
      options.push(list)
      const item = list.find(v => v.id === ids[level])
      if (!item) break
      parents[fields[level]] = item.id
      selected.push(item)
    }
    let amount = ''
    if (selected.length === 3) {
      const data = await this.query(fee,{...parents,type:'IEC',level:'3'})
      amount = String(data.map && data.map.surplusCharge != null ? data.map.surplusCharge : '').trim()
      if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(amount) || !Number.isFinite(Number(amount))) throw Error('余额格式异常')
      wx.setStorageSync(this.key(fee), selected.map(v => v.id))
    }
    return { selected, options, amount }
  }
}
