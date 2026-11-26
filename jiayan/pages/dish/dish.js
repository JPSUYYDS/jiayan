const data = require('../../utils/data')
const ui = require('../../utils/ui')
const cart = require('../../utils/cart')

const OPTIONS = ['正常', '少油', '少盐', '多辣', '不要葱']

Page({
  data: {
    loading: true,
    error: '',
    dish: null,
    materials: [],
    costText: '¥0.0',
    options: OPTIONS,
    optIndex: 0,
    qty: 1,
    qtyText: '1 份',
  },

  async onLoad(options) {
    this.dishId = options.id
    await this.load()
  },

  async load() {
    this.setData({ loading: true, error: '' })
    // 游客/未选家庭 → 公开示例菜单；登录且有家庭 → 自家菜单
    const app = getApp()
    const isGuest = !(app.globalData.member && app.globalData.familyId)
    const dishRes = isGuest
      ? await data.getSampleDish(this.dishId)
      : await data.getDish(this.dishId)
    if (dishRes.error || !dishRes.dish) {
      this.setData({ loading: false, error: '菜品不存在或已下架' })
      return
    }
    const dish = dishRes.dish
    const ingRes = isGuest
      ? await data.listSampleIngredients()
      : await data.listIngredients()
    const priceMap = data.priceMapOf(ingRes.ingredients)
    const unitMap = {}
    ;(ingRes.ingredients || []).forEach((item) => {
      unitMap[item.name] = item.unit
    })

    const materials = (dish.recipe || []).map((item) => {
      const unitPrice = Number(priceMap[item.name] || 0)
      return {
        name: item.name,
        qty: item.qty,
        unit: unitMap[item.name] || 'g',
        costText: data.money(unitPrice * Number(item.qty || 0)),
      }
    })

    const cost = data.costOf(dish.recipe, priceMap)

    this.setData({
      loading: false,
      dish: {
        id: dish.id,
        name: dish.name,
        emoji: dish.emoji,
        gradient: dish.gradient,
        image: data.fullImage(dish.image),
        description: dish.description,
        category: dish.category,
        sold: dish.sold || 0,
      },
      materials,
      costText: data.money(cost),
    })
  },

  onOpt(e) {
    this.setData({ optIndex: Number(e.currentTarget.dataset.index) })
  },

  /** 点击大图全屏预览（可双指缩放） */
  onPreviewImage() {
    const img = this.data.dish && this.data.dish.image
    if (!img) return
    wx.previewImage({ urls: [img] })
  },

  onMinus() {
    if (this.data.qty <= 1) return
    const qty = this.data.qty - 1
    this.setData({ qty, qtyText: qty + ' 份' })
  },

  onPlus() {
    const qty = this.data.qty + 1
    this.setData({ qty, qtyText: qty + ' 份' })
  },

  onAdd() {
    const dish = this.data.dish
    if (!dish) return
    const note = this.data.optIndex === 0 ? '' : OPTIONS[this.data.optIndex]
    const list = cart.add(dish, this.data.qty)
    if (note) {
      list.forEach((item) => {
        if (item.id === dish.id) item.note = note
      })
      cart.saveCart(list)
    }
    ui.toast(this, '已加入今日菜单')
    setTimeout(() => wx.navigateBack(), 420)
  },

  onGoCart() {
    wx.navigateTo({ url: '/pages/cart/cart' })
  },
})
