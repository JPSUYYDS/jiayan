const data = require('../../utils/data')
const ui = require('../../utils/ui')
const cart = require('../../utils/cart')

Page({
  data: {
    items: [],
    count: 0,
    people: 3,
    note: '',
    submitting: false,
  },

  onShow() {
    this.sync()
  },

  onBackMenu() {
    wx.switchTab({ url: '/pages/index/index' })
  },

  sync() {
    const list = cart.readCart()
    const meta = cart.readMeta()
    const items = list.map((item) => ({
      id: item.id,
      name: item.name,
      emoji: item.emoji,
      gradient: item.gradient,
      qty: item.qty,
      note: item.note || '',
    }))
    const summary = cart.summary(list)
    let savedNote = String(meta.note || '')
    if (savedNote.length > 60) savedNote = savedNote.slice(0, 60)
    this.setData({
      items,
      count: summary.count,
      people: meta.people || 3,
      note: savedNote,
    })
  },

  onMinus(e) {
    const id = e.currentTarget.dataset.id
    const list = cart.readCart()
    const found = list.find((item) => item.id === id)
    if (!found) return
    cart.setQty(id, found.qty - 1)
    this.sync()
  },

  onPlus(e) {
    const id = e.currentTarget.dataset.id
    const list = cart.readCart()
    const found = list.find((item) => item.id === id)
    if (!found) return
    cart.setQty(id, found.qty + 1)
    this.sync()
  },

  onRemove(e) {
    const id = e.currentTarget.dataset.id
    cart.setQty(id, 0)
    this.sync()
  },

  onClear() {
    cart.clear()
    this.sync()
  },

  onPeopleMinus() {
    if (this.data.people <= 1) return
    const people = this.data.people - 1
    cart.saveMeta({ people, note: this.data.note })
    this.setData({ people })
  },

  onPeoplePlus() {
    const people = this.data.people + 1
    cart.saveMeta({ people, note: this.data.note })
    this.setData({ people })
  },

  onNote(e) {
    // maxlength 原生属性在部分机型/输入法下不可靠，JS 层强制截断兜底
    let note = String(e.detail.value || '')
    if (note.length > 60) note = note.slice(0, 60)
    this.setData({ note })
    cart.saveMeta({ people: this.data.people, note })
  },

  async onSubmit() {
    if (!this.data.items.length) return
    if (this.data.submitting) return

    // 浏览无需登录，保存菜单才需要：由用户主动选择去登录
    const member = await getApp().ensureMember()
    if (!member) {
      this.setData({ submitting: false })
      const res0 = await ui.confirm(this, {
        title: '需要登录',
        content: '保存菜单前请先微信登录，是否前往登录？',
        confirmText: '去登录',
      })
      if (res0.confirm) wx.navigateTo({ url: '/pages/login/login' })
      return
    }

    this.setData({ submitting: true })
    const items = cart.readCart().map((item) => ({
      name: item.name,
      qty: item.qty,
      note: item.note || '',
    }))

    const result = await data.createOrder({
      owner_name: (member && member.name) || '家人',
      people: this.data.people,
      items,
      status: '待备菜',
      note: this.data.note || '',
    })

    this.setData({ submitting: false })

    if (result.error) {
      ui.toast(this, data.errText(result.error))
      return
    }

    cart.clear()
    cart.saveMeta({ people: this.data.people, note: '' })
    wx.redirectTo({ url: '/pages/order/order?id=' + result.order.id })
  },
})
