const data = require('../../utils/data')

const TAG = {
  待备菜: 'tag-warn',
  备菜中: 'tag-hot',
  开饭啦: 'tag-ok',
  已完成: 'tag-gray',
}

Page({
  data: {
    loading: true,
    error: '',
    orders: [],
    needLogin: false,
    noFamily: false,
    superMode: false,
  },

  async onShow() {
    const member = await getApp().ensureMember()
    if (!member) {
      // 未登录：页面内展示登录引导，用户自行选择
      this.setData({ loading: false, needLogin: true, noFamily: false, orders: [], superMode: false })
      return
    }
    const app = getApp()
    this.setData({ superMode: !!app.globalData.superMode })
    if (!app.globalData.familyId) {
      // 已登录但还没加入任何家庭：不能查菜单记录
      this.setData({ loading: false, needLogin: false, noFamily: true, orders: [] })
      return
    }
    this.setData({ needLogin: false, noFamily: false })
    this.load()
  },

  onLogin() {
    wx.navigateTo({ url: '/pages/login/login' })
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh())
  },

  async load() {
    this.setData({ loading: true, error: '' })
    const res = await data.myOrders()
    if (res.error) {
      this.setData({ loading: false, error: data.errText(res.error) })
      return
    }
    const orders = res.orders.map((order) => ({
      id: order.id,
      status: order.status,
      tagClass: TAG[order.status] || 'tag-gray',
      no: data.orderNo(order.id),
      timeText: data.timeText(order.created_at),
      people: order.people,
      itemsText: (order.items || []).map((item) => item.name + ' ×' + item.qty).join('、'),
    }))
    this.setData({ loading: false, orders })
  },

  onOpen(e) {
    wx.navigateTo({ url: '/pages/order/order?id=' + e.currentTarget.dataset.id })
  },

  onGoMenu() {
    wx.switchTab({ url: '/pages/index/index' })
  },

  onGoFamily() {
    wx.navigateTo({ url: '/pages/family/family' })
  },
})
