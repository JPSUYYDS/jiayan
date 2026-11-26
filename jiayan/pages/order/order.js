const data = require('../../utils/data')

const ui = require('../../utils/ui')
const FLOW = ['待备菜', '备菜中', '开饭啦', '已完成']
const NEXT_LABEL = {
  待备菜: '开始备菜',
  备菜中: '标记开饭',
  开饭啦: '完成',
}

Page({
  data: {
    loading: true,
    error: '',
    order: null,
    items: [],
    steps: [],
    progress: 0,
    isAdmin: false,
    nextLabel: '',
    acting: false,
  },

  onLoad(options) {
    this.orderId = options.id
    this.load()
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh())
  },

  async load() {
    if (!this.orderId) {
      this.setData({ loading: false, error: '记录不存在' })
      return
    }
    const res = await data.getOrder(this.orderId)
    if (res.error || !res.order) {
      this.setData({ loading: false, error: '记录不存在或无权查看' })
      return
    }
    const order = res.order
    const idx = FLOW.indexOf(order.status)
    const steps = [
      { key: 'created', title: '已记菜单', sub: data.timeText(order.created_at), state: 'done' },
      {
        key: 'accepted',
        title: '菜单已确认',
        sub: idx >= 1 ? '主厨确认菜单，开始备料' : '等待主厨确认',
        state: idx >= 1 ? 'done' : 'now',
      },
      {
        key: 'cooking',
        title: '备菜中',
        sub: idx >= 1 ? '灶上正在做，稍等片刻' : '等待备菜',
        state: idx > 1 ? 'done' : idx === 1 ? 'now' : 'idle',
      },
      {
        key: 'served',
        title: '开饭啦',
        sub: idx >= 3 ? '吃饱喝足' : idx === 2 ? '已经端上桌了' : '等待开饭',
        state: idx >= 3 ? 'done' : idx === 2 ? 'now' : 'idle',
      },
    ]

    const items = (order.items || []).map((item) => ({
      name: item.name,
      qty: item.qty,
      note: item.note || '',
    }))

    this.setData({
      loading: false,
      error: '',
      order: {
        id: order.id,
        status: order.status,
        people: order.people,
        note: order.note || '',
        timeText: data.timeText(order.created_at),
        ownerName: order.owner_name || '家人',
      },
      items,
      steps,
      progress: Math.max(0, idx + 1) * 25,
      isAdmin: getApp().isAdmin(),
      nextLabel: NEXT_LABEL[order.status] || '',
    })
  },

  onUrge() {
    ui.toast(this, '已提醒大厨 👨‍🍳')
  },

  onAddMore() {
    wx.switchTab({ url: '/pages/index/index' })
  },

  async onAdvance() {
    const order = this.data.order
    if (!order || this.data.acting) return
    const idx = FLOW.indexOf(order.status)
    if (idx < 0 || idx >= FLOW.length - 1) return
    this.setData({ acting: true })
    const res = await data.updateOrder(order.id, { status: FLOW[idx + 1] })
    this.setData({ acting: false })
    if (res.error) {
      ui.toast(this, data.errText(res.error))
      return
    }
    ui.toast(this, '已更新为' + FLOW[idx + 1])
    this.load()
  },
})
