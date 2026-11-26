// 与自有服务端通信的统一入口：注入 token、统一错误结构、401 自动清理登录态
const { apiBase } = require('./config')

const TOKEN_KEY = 'jiayan_token'
const FAMILY_KEY = 'jiayan_family_id'

function getToken() {
  try {
    return wx.getStorageSync(TOKEN_KEY) || ''
  } catch (e) {
    return ''
  }
}

function setToken(token) {
  try {
    wx.setStorageSync(TOKEN_KEY, token || '')
  } catch (e) {}
}

function clearToken() {
  try {
    wx.removeStorageSync(TOKEN_KEY)
  } catch (e) {}
}

function getFamilyId() {
  try {
    return wx.getStorageSync(FAMILY_KEY) || 0
  } catch (e) {
    return 0
  }
}

function setFamilyId(id) {
  try {
    wx.setStorageSync(FAMILY_KEY, Number(id) || 0)
  } catch (e) {}
}

/**
 * @returns {Promise<{data:any,error:{message:string,status:number}|null}>}
 * 调用方永远拿 { data, error }，不需要 try/catch
 */
function request(path, options) {
  const opts = options || {}
  return new Promise((resolve) => {
    const header = { 'Content-Type': 'application/json' }
    const token = getToken()
    if (token) header.Authorization = 'Bearer ' + token
    // 家庭上下文：服务端按这个头做数据隔离
    const familyId = getFamilyId()
    if (familyId) header['X-Family-Id'] = String(familyId)

    wx.request({
      url: apiBase + path,
      method: opts.method || 'GET',
      data: opts.data,
      header,
      timeout: 15000,
      success(res) {
        const body = res.data

        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve({ data: body, error: null })
          return
        }

        // token 失效：清掉本地凭证，让页面走回登录
        if (res.statusCode === 401) clearToken()

        const message =
          (body && body.message) ||
          (res.statusCode === 404 ? '接口不存在，请检查服务端地址' : '请求失败（' + res.statusCode + '）')
        resolve({ data: null, error: { message, status: res.statusCode } })
      },
      fail(err) {
        resolve({
          data: null,
          error: { message: err.errMsg || '网络异常，请检查服务端是否可访问', status: 0 },
        })
      },
    })
  })
}

/** wx.login 拿 code，失败抛错由调用方处理 */
function wxLogin() {
  return new Promise((resolve, reject) => {
    wx.login({
      success(res) {
        if (res.code) resolve(res.code)
        else reject(new Error('微信登录未返回 code'))
      },
      fail(err) {
        reject(new Error(err.errMsg || '微信登录失败'))
      },
    })
  })
}

/** 上传图片文件，返回 { url, error }，url 为服务端相对路径（/uploads/xx.jpg） */
function uploadFile(filePath) {
  return new Promise((resolve) => {
    const header = {}
    const token = getToken()
    if (token) header.Authorization = 'Bearer ' + token
    const familyId = getFamilyId()
    if (familyId) header['X-Family-Id'] = String(familyId)

    wx.uploadFile({
      url: apiBase + '/upload',
      filePath,
      name: 'file',
      header,
      timeout: 30000,
      success(res) {
        let body = null
        try {
          body = JSON.parse(res.data)
        } catch (e) {
          resolve({ url: '', error: { message: '上传返回异常', status: res.statusCode } })
          return
        }
        if (res.statusCode >= 200 && res.statusCode < 300 && body && body.url) {
          resolve({ url: body.url, error: null })
        } else {
          resolve({
            url: '',
            error: { message: (body && body.message) || '上传失败', status: res.statusCode },
          })
        }
      },
      fail(err) {
        resolve({ url: '', error: { message: err.errMsg || '上传失败，请检查网络', status: 0 } })
      },
    })
  })
}

module.exports = {
  request,
  wxLogin,
  uploadFile,
  getToken,
  setToken,
  clearToken,
  getFamilyId,
  setFamilyId,
  apiBase,
}
