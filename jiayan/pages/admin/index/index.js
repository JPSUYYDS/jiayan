const data = require('../../../utils/data')

const ui = require('../../../utils/ui')
function isToday(iso) {
  if (!iso) return false
  const d = new Date(iso)
  const now = new Date()
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  )
}

Page({
  data: {
    loading: true,
    error: '',
    orderCount: 0,
    recordCount: 0,
    pendingCount: 0,
    pending: [],
    today: '',
  },

  async onShow() {
    const member = await getApp().adminGuard(this)
    if (!member) return
    this.load()
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh())
  },

  async load() {
    this.setData({ loading: true, error: '' })
    const res = await data.allOrders()
    if (res.error) {
      this.setData({ loading: false, error: data.errText(res.error) })
      return
    }
    const all = res.orders
    const todayList = all.filter((order) => isToday(order.created_at))
    const pending = all
      .filter((order) => order.status === '待备菜')
      .map((order) => ({
        id: order.id,
        no: data.orderNo(order.id),
        who: order.owner_name || '家人',
        people: order.people,
        itemsText: (order.items || []).map((item) => item.name + ' ×' + item.qty).join('、'),
        timeText: data.timeText(order.created_at),
      }))

    const now = new Date()
    this.setData({
      loading: false,
      orderCount: todayList.length,
      recordCount: all.length,
      pendingCount: pending.length,
      pending,
      today: now.getMonth() + 1 + '月' + now.getDate() + '日',
    })
  },

  async onAccept(e) {
    const id = e.currentTarget.dataset.id
    const res = await data.updateOrder(id, { status: '备菜中' })
    if (res.error) {
      ui.toast(this, data.errText(res.error))
      return
    }
    ui.toast(this, '已开始备菜')
    this.load()
  },

  async onReject(e) {
    const id = e.currentTarget.dataset.id
    const res = await data.updateOrder(id, { status: '已完成', note: '已取消' })
    if (res.error) {
      ui.toast(this, data.errText(res.error))
      return
    }
    this.load()
  },

  onOpenOrders() {
    wx.navigateTo({ url: '/pages/admin/orders/orders' })
  },

  onOpenDishes() {
    wx.navigateTo({ url: '/pages/admin/dishes/dishes' })
  },

  onOpenIngredients() {
    wx.navigateTo({ url: '/pages/admin/ingredients/ingredients' })
  },

  onOpenMembers() {
    wx.navigateTo({ url: '/pages/admin/members/members' })
  },

  onOpenLogs() {
    wx.navigateTo({ url: '/pages/admin/logs/logs' })
  },

  onOpenFamilies() {
    wx.navigateTo({ url: '/pages/family/family' })
  },

  onOpenOrder(e) {
    wx.navigateTo({ url: '/pages/order/order?id=' + e.currentTarget.dataset.id })
  },
})
