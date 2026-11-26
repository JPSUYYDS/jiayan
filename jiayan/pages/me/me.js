const data = require('../../utils/data')
const ui = require('../../utils/ui')
const cart = require('../../utils/cart')
const api = require('../../utils/api')

Page({
  data: {
    member: null,
    isAdmin: false,
    isRoot: false,
    familyName: '',
    initial: '家',
    superMode: false,
    version: '',
  },

  async onShow() {
    const app = getApp()
    const member = await app.ensureMember()
    if (!member) {
      // 未登录：页面内展示登录引导，用户自行选择
      this.setData({ member: null, isAdmin: false, familyName: '', superMode: false, version: app.globalData.version })
      return
    }
    if (!app.globalData.families.length) await app.ensureFamilies()
    const family = app.currentFamily()
    this.setData({
      member,
      isAdmin: app.isAdmin(),
      isRoot: !!member.is_root,
      familyName: family ? family.name : '',
      initial: (member.name || '家').slice(0, 1),
      avatarUrl: member.avatar ? data.fullImage(member.avatar) : '',
      superMode: !!app.globalData.superMode,
      version: app.globalData.version,
    })
  },

  /** 三击版本号（800ms 内）切换家庭/管理入口显示 */
  onVersionTap() {
    const now = Date.now()
    this._tapCount = now - (this._lastVerTap || 0) <= 800 ? (this._tapCount || 0) + 1 : 1
    this._lastVerTap = now
    if (this._tapCount >= 3) {
      this._tapCount = 0
      this._toggleSuperMode()
    }
  },

  _toggleSuperMode() {
    const app = getApp()
    // 三击对所有人开放：普通用户开启后可见「我的家庭」，管理员另见「菜谱管理」
    const next = !app.globalData.superMode
    app.setSuperMode(next)
    this.setData({ superMode: next })
    ui.toast(this, next ? '已显示家庭入口' : '已隐藏家庭入口')
  },

  /** 微信选头像（open-type=chooseAvatar）→ 上传 → 更新资料 */
  async onChooseAvatar(e) {
    let tempPath = e.detail && e.detail.avatarUrl
    if (!tempPath) return
    // 选「用微信头像」时返回的是网络 URL（https://thirdwx.qlogo.cn/...），
    // wx.uploadFile 只收本地文件，需先下载成临时文件。
    // 注意：开发者工具的本地临时文件是 http://tmp/ 开头，不能当网络 URL 误判
    if (/^https:\/\//i.test(tempPath) && tempPath.indexOf('http://tmp/') !== 0) {
      const local = await new Promise((resolve) => {
        wx.downloadFile({
          url: tempPath,
          success: (r) => resolve(r.filePath || ''),
          fail: () => resolve(''),
        })
      })
      if (!local) {
        ui.toast(this, '头像下载失败，请重试或从相册选')
        return
      }
      tempPath = local
    }
    ui.loading(this, '上传中…')
    const up = await api.uploadFile(tempPath)
    if (up.error) {
      ui.hideLoading(this)
      const st = up.error.status ? ' (' + up.error.status + ')' : ''
      ui.toast(this, (up.error.message || '头像上传失败') + st)
      return
    }
    const res = await data.updateMe({ avatar: up.url })
    ui.hideLoading(this)
    if (res.error) {
      ui.toast(this, data.errText(res.error))
      return
    }
    getApp().globalData.member = res.member
    this.setData({ member: res.member, avatarUrl: data.fullImage(res.member.avatar) })
    ui.toast(this, '头像已更新')
  },

  /** 昵称输入完成（失焦或确认）→ 保存 */
  async onNameBlur(e) {
    const name = String(e.detail.value || '').trim()
    const member = this.data.member
    if (!member || !name || name === member.name) return
    const res = await data.updateMe({ name })
    if (res.error) {
      ui.toast(this, data.errText(res.error))
      // 保存失败回滚输入框显示，避免「看起来改了其实没存上」
      this.setData({ member, initial: (member.name || '家').slice(0, 1) })
      return
    }
    getApp().globalData.member = res.member
    this.setData({
      member: res.member,
      initial: (res.member.name || '家').slice(0, 1),
    })
    ui.toast(this, '昵称已更新')
  },

  onLogin() {
    wx.navigateTo({ url: '/pages/login/login' })
  },

  onGoFamily() {
    wx.navigateTo({ url: '/pages/family/family' })
  },

  onGoAdmin() {
    wx.navigateTo({ url: '/pages/admin/index/index' })
  },

  onGoOrders() {
    wx.switchTab({ url: '/pages/orders/orders' })
  },

  onClearCart() {
    cart.clear()
    ui.toast(this, '已清空')
  },

  onDiagnose() {
    wx.navigateTo({ url: '/pages/diag/diag' })
  },

  async onLogout() {
    const res0 = await ui.confirm(this, {
      title: '退出登录',
      content: '退出后需要重新登录',
    })
    if (!res0.confirm) return
    await data.logout()
    getApp().clearClientState()
    wx.reLaunch({ url: '/pages/login/login' })
  },
})
