const data = require('../../utils/data')

Page({
  data: {
    loading: false,
    error: '',
  },

  onLoad() {
    getApp()
      .ensureMember()
      .then((member) => {
        if (member) wx.reLaunch({ url: '/pages/index/index' })
      })
  },

  async onWechatLogin() {
    if (this.data.loading) return
    this.setData({ loading: true, error: '' })

    const { error } = await data.loginWithWechat()
    if (error) {
      this.setData({ loading: false, error: data.errText(error) })
      return
    }

    await getApp().refresh()
    this.setData({ loading: false })
    // 从其他页面跳来登录时，登录完返回原页面
    const pages = getCurrentPages()
    if (pages.length > 1) {
      wx.navigateBack()
    } else {
      wx.reLaunch({ url: '/pages/index/index' })
    }
  },

  onDiagnose() {
    wx.navigateTo({ url: '/pages/diag/diag' })
  },
})
