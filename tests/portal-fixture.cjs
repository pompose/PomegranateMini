// School services simulated locally. No transport is delegated to a real host.
const assert = require('node:assert/strict')
const {original,gateway,auth} = require('../miniprogram/campus-network.ts')
module.exports = function fixture(storage = new Map()) {
  let verified = false
  const calls = []
  const mock = {
    calls, storage,
    getStorageSync: key => storage.get(key) ?? '',
    setStorageSync: (key,v) => storage.set(key,v),
    removeStorageSync: key => storage.delete(key),
    getStorageInfoSync: () => ({keys:[...storage.keys()]}),
    getAppBaseInfo: () => ({SDKVersion:'3.8.0'}),
    getStorage({key,encrypt,success}) {
      assert.equal(encrypt,true)
      success({data:structuredClone(storage.get(key))})
    },
    setStorage({key,data,encrypt,success}) {
      assert.equal(encrypt,true)
      storage.set(key,structuredClone(data))
      success({})
    },
    getRandomValues({length,success}) { success({randomValues:new ArrayBuffer(length)}) },
    arrayBufferToBase64: b => Buffer.from(b).toString('base64'),
    request(o) {
      const url = new URL(original(o.url))
      const path = url.pathname
      const form = Object.fromEntries(new URLSearchParams(o.data))
      calls.push({path,form})
      const reply = (data,cookies=[]) => o.success({data,cookies,statusCode:200,header:{}})
      const redirect = (Location,cookie='') => ({
        onHeadersReceived(cb) {
          assert.equal(o.redirect,'manual')
          cb({header:{Location,'Set-Cookie':cookie}})
        },
      })
      if (path === '/rump_frontend/login/')
        return redirect(auth+'/authserver/login?service='+encodeURIComponent(gateway+'/rump_frontend/loginFromCas/'),'gw=initial; Path=/')
      if (path === '/authserver/login') {
        if (o.method === 'GET') {
          if (verified && o.url.startsWith(gateway)) return redirect(gateway+'/rump_frontend/loginFromCas/?ticket=fixture')
          return reply('<form id="pwdFromId"><input type="hidden" name="execution" value="e1s1"><input id="pwdEncryptSalt" value="0123456789abcdef"></form>', ['cas=test; Path=/'])
        }
        assert.equal(form.execution,'e1s1')
        assert.match(o.header.Cookie,/cas=test/)
        assert.ok(form.password && !form.password.includes('fixture-password'))
        if (o.url.startsWith(gateway)) {
          assert.equal(form.captcha,'7777')
          return reply('<script>var reAuthParams = {"reAuthUserId":"test"};</script><a href="?reAuthType=10">OTP</a><a href="?reAuthType=3">短信</a>')
        }
        throw Error('不应直接提交网关登录表单')
      }
      if (path.endsWith('checkNeedCaptcha.htl')) return reply({isNeed:true})
      if (path.endsWith('getCaptcha.htl')) return reply(Uint8Array.of(137,80,78,71).buffer)
      if (path.endsWith('getDynamicCodeByReauth.do')) {
        assert.equal(form.authCodeTypeName,'reAuthDynamicCodeType')
        return reply({res:'success'})
      }
      if (path.endsWith('reAuthSubmit.do')) {
        verified = form.otpCode === '123456'
        return reply({code:verified?'reAuth_success':'fail'})
      }
      if (path === '/rump_frontend/loginFromCas/') return reply('', ['gw=verified; Path=/'])
      if (path === '/rump_frontend/getHomeParam/') return reply({code:o.header.Cookie.includes('gw=verified')?0:11})
      throw Error('未模拟的请求 '+path)
    },
  }
  return mock
}
