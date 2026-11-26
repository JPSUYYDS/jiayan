const data = require('../../../utils/data')

const ui = require('../../../utils/ui')
const NEXT = {
  待备菜: '备菜中',
  备菜中: '开饭啦',
  开饭啦: '已完成',
}

const NEXT_TEXT = {
  待备菜: '开始备菜',
  备菜中: '标记开饭',
  开饭啦: '完成',
}

Page({
  data: {
    tabs: ['待备菜', '备菜中', '开饭啦', '已完成'],
    active: '待备菜',
    loading: true,
    error: '',
    list: [],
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
    this.all = res.orders.map((order) => ({
      id: order.id,
      status: order.status,
      no: data.orderNo(order.id),
      who: order.owner_name || '家人',
      people: order.people,
      note: order.note || '',
      itemsText: (order.items || []).map((item) => item.name + ' ×' + item.qty).join('、'),
      timeText: data.timeText(order.created_at),
    }))
    this.setData({ loading: false })
    this.apply()
  },

  apply() {
    const active = this.data.active
    const list = (this.all || [])
      .filter((order) => order.status === active)
      .map((order) =>
        Object.assign({}, order, {
          nextText: NEXT_TEXT[order.status] || '',
        })
      )
    this.setData({ list })
  },

  onTab(e) {
    this.setData({ active: e.currentTarget.dataset.tab })
    this.apply()
  },

  async onAdvance(e) {
    const id = e.currentTarget.dataset.id
    const status = e.currentTarget.dataset.status
    const next = NEXT[status]
    if (!next) return
    const res = await data.updateOrder(id, { status: next })
    if (res.error) {
      ui.toast(this, data.errText(res.error))
      return
    }
    ui.toast(this, '已更新为' + next)
    this.load()
  },

  onOpen(e) {
    wx.navigateTo({ url: '/pages/order/order?id=' + e.currentTarget.dataset.id })
  },
})
