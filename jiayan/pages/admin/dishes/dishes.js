const data = require('../../../utils/data')

const ui = require('../../../utils/ui')
Page({
  data: {
    loading: true,
    error: '',
    list: [],
    onlineCount: 0,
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
    const dishRes = await data.listDishes(false)
    if (dishRes.error) {
      this.setData({ loading: false, error: data.errText(dishRes.error) })
      return
    }
    const ingRes = await data.listIngredients()
    const priceMap = data.priceMapOf(ingRes.ingredients)

    let online = 0
    const list = dishRes.dishes.map((dish) => {
      if (dish.available !== false) online += 1
      const cost = data.costOf(dish.recipe, priceMap)
      return {
        id: dish.id,
        name: dish.name,
        category: dish.category,
        emoji: dish.emoji,
        gradient: dish.gradient,
        image: data.fullImage(dish.image),
        costText: data.money(cost),
        recipeCount: (dish.recipe || []).length,
        available: dish.available !== false,
      }
    })
    this.setData({ loading: false, list, onlineCount: online })
  },

  async onToggle(e) {
    const id = e.currentTarget.dataset.id
    const value = e.detail.value
    const res = await data.setDishAvailable(id, value)
    if (res.error) {
      ui.toast(this, data.errText(res.error))
      this.load()
      return
    }
    const list = this.data.list.map((item) =>
      item.id === id ? Object.assign({}, item, { available: value }) : item
    )
    this.setData({ list })
  },

  onEdit(e) {
    wx.navigateTo({ url: '/pages/admin/dish-edit/dish-edit?id=' + e.currentTarget.dataset.id })
  },

  onCreate() {
    wx.navigateTo({ url: '/pages/admin/dish-edit/dish-edit' })
  },

  noop() {},
})
