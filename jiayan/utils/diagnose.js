// 服务端连接自检：把网络层的真实失败点暴露出来
// 用法：pages/diag/diag 调用 run()
const { apiBase } = require('./config')
const api = require('./api')

function summarize(data) {
  if (data === null || data === undefined) return '(空)'
  const text = typeof data === 'string' ? data : JSON.stringify(data)
  return text.length > 140 ? text.slice(0, 140) + '…' : text
}

function probe(name, path, options) {
  const opts = options || {}
  return new Promise((resolve) => {
    const startedAt = Date.now()
    const header = { 'Content-Type': 'application/json' }
    const token = api.getToken()
    if (token) header.Authorization = 'Bearer ' + token

    wx.request({
      url: apiBase + path,
      method: opts.method || 'GET',
      data: opts.data,
      header,
      timeout: 15000,
      success(res) {
        // 只要能拿到 HTTP 状态码，就说明服务端可达；401/400 是业务层正常响应
        resolve({
          name,
          ok: res.statusCode < 500,
          status: res.statusCode,
          ms: Date.now() - startedAt,
          detail: summarize(res.data),
        })
      },
      fail(err) {
        resolve({
          name,
          ok: false,
          status: 0,
          ms: Date.now() - startedAt,
          detail: (err && err.errMsg) || 'unknown error',
        })
      },
    })
  })
}

function readEnv() {
  const env = { appId: '未知', envVersion: '', sdk: '', platform: '', system: '' }
  try {
    const info = wx.getAccountInfoSync ? wx.getAccountInfoSync() : null
    if (info && info.miniProgram) {
      env.appId = info.miniProgram.appId || '未知'
      env.envVersion = info.miniProgram.envVersion || ''
    }
  } catch (e) {}
  try {
    const sys = wx.getSystemInfoSync ? wx.getSystemInfoSync() : {}
    env.sdk = sys.SDKVersion || ''
    env.platform = sys.platform || ''
    env.system = sys.system || ''
  } catch (e) {}
  return env
}

async function run() {
  const steps = []

  // 0. 配置是否还停留在占位符
  const notConfigured = /your-domain\.com/.test(apiBase)
  steps.push({
    name: '服务端地址',
    ok: !notConfigured,
    status: notConfigured ? 0 : 200,
    ms: 0,
    detail: notConfigured ? '还是占位符，请改 utils/config.js 里的 apiBase' : apiBase,
  })

  // 1. 健康检查：服务是否活着 + 数据库是否连通
  steps.push(await probe('服务健康', '/health'))
  // 2. 数据接口：无 token 时返回 401 说明鉴权生效，接口本身是通的
  steps.push(await probe('数据接口', '/dishes'))
  // 3. 登录接口：缺 code 返回 400 说明路由与微信配置可读
  steps.push(await probe('登录接口', '/auth/login', { method: 'POST', data: {} }))

  const env = readEnv()
  const health = steps[1]
  const dishes = steps[2]

  let advice = ''
  if (notConfigured) {
    advice = '请先打开 utils/config.js，把 apiBase 改成你自己的服务端域名（https://你的域名/api）。'
  } else if (health.status === 0) {
    const detail = health.detail || ''
    if (detail.indexOf('domain list') >= 0) {
      advice =
        '域名未加入「request 合法域名」。到小程序后台 → 开发管理 → 开发设置 → 服务器域名，把该域名加上。'
    } else if (detail.indexOf('Failed to fetch') >= 0) {
      advice =
        '请求没建立连接。检查：① 服务器安全组/防火墙是否放通 443；② nginx 是否在跑；③ 开发者工具 设置→代理设置 选「不使用任何代理」。'
    } else if (detail.indexOf('timeout') >= 0) {
      advice = '请求超时。检查服务器带宽或 nginx 反向代理是否卡住。'
    } else {
      advice = '连不上服务端：' + detail
    }
  } else if (health.status === 500) {
    advice =
      '服务端活着，但数据库连不上。到服务器执行 pm2 logs jiayan 看具体错误，并确认 PostgreSQL 已启动、.env 里 DATABASE_URL 正确。'
  } else if (dishes.status === 401) {
    advice = '服务端和数据库都正常，接口鉴权生效。可以正常登录使用了。'
  } else if (dishes.status === 404) {
    advice =
      '域名通了但找不到接口：检查 nginx 是否把 /api 反代到 Node 服务，以及 apiBase 是否带 /api 后缀。'
  } else {
    advice = '服务端可用。'
  }

  return { env, steps, advice, endpoint: apiBase }
}

module.exports = { run, readEnv }
