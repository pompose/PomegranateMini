const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
require.extensions['.ts'] = (m, path) =>
  m._compile(
    ts.transpileModule(require('node:fs').readFileSync(path, 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
    }).outputText,
    path,
  )
const fixture = require('./portal-fixture.cjs')
const {PortalLogin} = require('../miniprogram/portal-login.ts')
const {currentCard,clearCard,boundRoom} = require('../miniprogram/campus-card.ts')
const {PortalHttp} = require('../miniprogram/portal-http.ts')
const {Jar,connect,disconnectVpn,vpnUser,route,original,serviceRequest,changePolicy,gateway,auth} = require('../miniprogram/campus-network.ts')
const request = (url,method='GET',user='123') => new Promise((resolve,reject) =>
  serviceRequest({url,method,success:resolve,fail:e=>reject(Error(e.errMsg))},user))
test.beforeEach(() => { global.wx = fixture() })
test.afterEach(() => {clearCard(); disconnectVpn(); delete global.wx})

test('OTP 加密写入、重启恢复、容量不足回滚和删除',async () => {
  const file = require.resolve('../miniprogram/secure-store.ts')
  const first = require(file)
  await first.loadCodes()
  const codes = [{issuer:'A',label:'B',secret:'JBSWY3DPEHPK3PXP',digits:6,period:30}]
  await first.saveCodes(codes)
  delete require.cache[file]
  const second = require(file)
  await second.loadCodes()
  assert.deepEqual(second.personalCodes,codes)
  const save = wx.setStorage
  wx.setStorage = o => o.fail()
  await assert.rejects(second.saveCodes([]),/保存/)
  assert.deepEqual(second.personalCodes,codes)
  wx.setStorage = save
  await second.saveCodes([])
  assert.deepEqual(second.personalCodes,[])
})
test('加密存储损坏或不可用时不覆盖原始账户',async () => {
  const file = require.resolve('../miniprogram/secure-store.ts')
  delete require.cache[file]
  const mod = require(file)
  wx.storage.set('otp.accounts.v1','damaged')
  await assert.rejects(mod.loadCodes(), /保留/)
  await assert.rejects(mod.saveCodes([]))
  assert.equal(wx.storage.get('otp.accounts.v1'),'damaged')
  wx.getAppBaseInfo = () => ({SDKVersion:'2.21.2'})
  await assert.rejects(mod.loadCodes(),/更新微信/)
})
test('WebVPN 仅路由指定校园域名，网关地址不二次转换', () => {
  const input = 'http://jwxt.gdufe.edu.cn/jsxsd/test?a=1&a=2'
  const dest = route(input)
  assert.equal(dest,gateway+'/webvpn/LjIwMy4yMTUuMTY1LjE2MQ==/LjIwNS4yMTguMTY5LjE2NS45NC4xNTMuMTk5LjE2NS4xOTkuMTUxLjk0LjE1OC4xNTEuMjE5Ljk5LjE0OS4yMTE=/jsxsd/test?vpn-0=&a=1&a=2')
  assert.equal(original(dest),input)
  assert.equal(route(dest),dest)
  const other = 'https://jwxt.gdufe.edu.cn.example.com/path'
  assert.equal(route(other),other)
})
test('WebVPN 先完成图形验证和多因素验证，再检查网关会话', async () => {
  const session = new PortalLogin(true,'123')
  assert.equal((await session.start('fixture-password')).stage,'captcha')
  assert.ok((await session.refresh()).captcha.startsWith('data:image/png'))
  const verify = await session.submitPassword('7777')
  assert.deepEqual(verify.options,['OTP','短信'])
  session.choose(1)
  await session.send()
  session.choose(0)
  await assert.rejects(session.verify('111111'),/无效/)
  assert.equal(vpnUser(),'')
  assert.equal((await session.verify('123456')).stage,'ready')
  assert.equal(vpnUser(),'123')
  assert.equal(wx.storage.size,0)
  changePolicy(2)
  await assert.rejects(request('http://jwxt.gdufe.edu.cn/jsxsd/','GET','456'),/对应账号/)
})
test('统一认证拒绝跨站跳转，取消后不继续提交',async () => {
  wx.request = o => o.success({statusCode:302,header:{Location:'https://other.invalid/'}})
  const http = new PortalHttp(false,new Jar())
  await assert.rejects(http.follow(auth+'/authserver/login'),/地址/)
  http.cancel()
  await assert.rejects(http.follow(auth+'/authserver/login'),/连接已切换/)
})
test('自动模式按服务切换，失败的写入只提交一次，直连不带网关会话',async () => {
  const jar = new Jar()
  jar.receive(gateway+'/login',['gw=fixture; Path=/'])
  connect('123',jar)
  const calls = []
  wx.request = o => {
    calls.push(o)
    if (o.url.startsWith(gateway)) o.success({statusCode:200,data:'ok'})
    else o.fail({errMsg:'timeout'})
  }
  const url = 'http://jwxt.gdufe.edu.cn/jsxsd/'
  await assert.rejects(request(url,'POST'),/确认操作/)
  assert.equal(calls.length,1)
  await request(url)
  assert.ok(calls[1].url.startsWith(gateway))
  assert.equal(calls[1].header.Cookie,'gw=fixture')
  await request('https://lib.gdufe.edu.cn/meta-local/')
  assert.equal(calls.length,4)
  assert.ok(!calls[2].header.Cookie)
  changePolicy(1)
  await assert.rejects(request(url),/timeout/)
  assert.equal(calls.length,5)
})
test('一卡通按费用项目恢复学校绑定和本机记录，未匹配的房间不查询，过期后清理会话',async () => {
  const session = new PortalLogin(false,'123')
  assert.equal((await session.start('fixture-password')).stage,'ready')
  const api = currentCard('123')
  assert.equal(currentCard('456'),undefined)
  assert.deepEqual(boundRoom('campus:0;campus:1;building:2;room:3'),[])
  assert.equal((await api.initial(0)).amount,'42.60')
  assert.equal((await api.initial(1)).selected.length,0)
  assert.equal((await api.select(1,['0','4','9'])).selected.length,2)
  assert.equal((await api.select(1,['0','4','8'])).amount,'0')
  assert.equal((await api.initial(1)).amount,'0')
  assert.doesNotMatch(JSON.stringify([...wx.storage]),/fixture-password|fixture-card-token|mock-ticket/)
  wx.expired = true
  await assert.rejects(api.initial(1),/过期/)
  assert.equal(currentCard('123'),undefined)
})
test('选课与退课即使使用 GET，超时后也不重发', async () => {
  for (const path of ['xsxkkc/ggxxxkOper','xsxkjg/xstkOper']) {
    disconnectVpn()
    connect('123',new Jar())
    const urls = []
    wx.request = o => {
      urls.push(o.url)
      o.fail({errMsg:'timeout'})
    }
    const url = 'http://jwxt.gdufe.edu.cn/jsxsd/'+path+'?jx0404id=test'
    await assert.rejects(request(url),/确认操作/)
    assert.deepEqual(urls,[url])
  }
})
test('仅在选择保存后加密保留 WebVPN 会话，重启时验证，断开即清除',async () => {
  const network = require('../miniprogram/campus-network.ts')
  const jar = new Jar()
  jar.receive(gateway+'/login',['gw=verified; Path=/','cas=temporary; Path=/webvpn/other/'])
  network.connect('123',jar)
  assert.equal(wx.storage.size,0)
  await network.rememberGateway()
  assert.equal(wx.storage.size,1)
  assert.ok(!JSON.stringify([...wx.storage]).includes('temporary'))
  const snapshot = new Map(wx.storage)
  network.disconnectVpn()
  assert.equal(wx.storage.size,0)
  global.wx = fixture(snapshot)
  await network.restoreGateway()
  assert.equal(network.vpnUser(),'123')
  assert.equal(wx.calls[0].path,'/rump_frontend/getHomeParam/')
  network.disconnectVpn()
  assert.equal(wx.storage.size,0)
})
test('已失效的网关会话不会复用，未授权账号无法使用代理', async () => {
  wx.storage.set('vpn.gateway.v1',{user:'123',cookie:'gw=expired'})
  const network = require('../miniprogram/campus-network.ts')
  await network.restoreGateway()
  assert.equal(vpnUser(),'')
  assert.equal(wx.storage.size,0)
  changePolicy(2)
  await assert.rejects(request('https://lib.gdufe.edu.cn/'),/先登录/)
})
