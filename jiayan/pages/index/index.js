const data = require('../../utils/data')
const ui = require('../../utils/ui')
const cart = require('../../utils/cart')

Page({
  data: {
    loading: true,
    error: '',
    keyword: '',
    cats: ['全部'],
    activeCat: '全部',
    list: [],
    cart: { count: 0 },
    mode: 'menu', // menu 菜谱 | random 随机推荐
    randCat: '全部',
    randDish: null,
    rolling: false,
    isSample: false, // 正在浏览示例菜谱（游客或未选家庭）
    noFamily: false, // 已登录但还没加入任何家庭
    superMode: false, // 超级管理员模式（双击「我的」页版本号开启）
  },

  onLoad() {
    this.all = []
  },

  async onShow() {
    // 游客可直接浏览菜谱，登录延迟到保存菜单等主动操作时（微信审核要求）
    this.refreshCart()
    const app = getApp()
    // 先等登录态/家庭上下文就绪（幂等、内部有缓存）再判断数据源：
    // 否则刚进小程序时 boot 未完成，member/familyId 还是空，会误判为游客
    // 而沿用示例菜单缓存；boot 完成后没人通知首页，只有切 tab 才会刷新
    let member = null
    try {
      member = await app.ensureMember()
      if (member && !app.globalData.families.length) await app.ensureFamilies()
    } catch (e) {
      member = null
    }
    // 身份/家庭变了必须重拉：否则示例菜 id 拿去查自家家庭接口会 404；
    // 同时清空购物车，避免示例菜被带进自家菜单记录。
    // 数据版本号变了（改菜品/食材）也要重拉，但不清购物车
    const famKey =
      member && app.globalData.familyId ? 'f' + app.globalData.familyId : 'sample'
    const rev = app.globalData.dishesRev || 0
    if (this.loadedKey && this.loadedKey !== famKey) cart.clear()
    if (
      !this.all.length ||
      this.loadedKey !== famKey ||
      this.loadedRev !== rev
    ) {
      await this.loadData()
    }
  },

  onPullDownRefresh() {
    this.loadData().then(() => wx.stopPullDownRefresh())
  },

  async loadData() {
    this.setData({ loading: true, error: '' })
    const prevKey = this.loadedKey

    // 数据源：登录且有家庭 → 自家菜单；否则 → 公开示例菜单（游客可浏览）
    const app = getApp()
    const member = app.globalData.member
    this.loadedKey =
      member && app.globalData.familyId ? 'f' + app.globalData.familyId : 'sample'
    this.loadedRev = app.globalData.dishesRev || 0
    let dishesRes
    if (member && app.globalData.familyId) {
      dishesRes = await data.listDishes(true)
      this.setData({ isSample: false, noFamily: false, superMode: !!app.globalData.superMode })
    } else {
      dishesRes = await data.listSampleDishes()
      this.setData({ isSample: true, noFamily: !!member && !app.globalData.familyId, superMode: !!app.globalData.superMode })
    }

    if (dishesRes.error) {
      this.setData({ loading: false, error: data.errText(dishesRes.error) })
      return
    }
    const ingRes = member && app.globalData.familyId
      ? await data.listIngredients()
      : await data.listSampleIngredients()
    const priceMap = data.priceMapOf(ingRes.ingredients)

    this.all = dishesRes.dishes.map((dish) => {
      const cost = data.costOf(dish.recipe, priceMap)
      const names = (dish.recipe || []).map((r) => r.name).join('')
      return {
        id: dish.id,
        name: dish.name,
        category: dish.category,
        emoji: dish.emoji,
        gradient: dish.gradient,
        image: data.fullImage(dish.image),
        description: dish.description,
        sold: dish.sold || 0,
        costText: data.money(cost),
        hot: (dish.sold || 0) >= 120,
        keywords: (dish.name + names).toLowerCase(),
      }
    })

    const cats = ['全部']
    this.all.forEach((dish) => {
      if (cats.indexOf(dish.category) === -1) cats.push(dish.category)
    })
    this.setData({ loading: false, cats })
    this.applyFilter()

    // 家庭/身份切换后，上一个家庭的随机推荐结果作废；
    // 正停在「今天吃啥」就用新菜单重新摇一次
    if (prevKey && prevKey !== this.loadedKey && this.data.randDish) {
      this.setData({ randDish: null, randCat: '全部' })
      if (this.data.mode === 'random') this.onRoll()
    }
  },

  applyFilter() {
    const keyword = (this.data.keyword || '').trim().toLowerCase()
    const cat = this.data.activeCat
    const list = this.all.filter((dish) => {
      const catOk = cat === '全部' || dish.category === cat
      const keyOk = !keyword || dish.keywords.indexOf(keyword) >= 0
      return catOk && keyOk
    })
    this.setData({ list })
  },

  onRetry() {
    return this.loadData()
  },

  onGoFamily() {
    const app = getApp()
    if (!app.globalData.member) {
      wx.navigateTo({ url: '/pages/login/login' })
    } else {
      wx.navigateTo({ url: '/pages/family/family' })
    }
  },

  onSearch(e) {
    this.setData({ keyword: e.detail.value })
    this.applyFilter()
  },

  onCat(e) {
    this.setData({ activeCat: e.currentTarget.dataset.cat })
    this.applyFilter()
  },

  refreshCart() {
    const summary = cart.summary()
    this.setData({
      cart: { count: summary.count },
    })
  },

  onAdd(e) {
    const id = e.currentTarget.dataset.id
    const dish = this.all.find((item) => item.id === id)
    if (!dish) return
    cart.add(dish, 1)
    this.refreshCart()
    wx.vibrateShort({ type: 'light' })
  },

  onOpenDish(e) {
    wx.navigateTo({ url: '/pages/dish/dish?id=' + e.currentTarget.dataset.id })
  },

  onGoCart() {
    if (this.data.cart.count <= 0) return
    wx.navigateTo({ url: '/pages/cart/cart' })
  },

  // ---------- 随机推荐（今天吃啥） ----------
  onMode(e) {
    const mode = e.currentTarget.dataset.mode
    if (mode === this.data.mode) return
    this.setData({ mode })
    if (mode === 'random' && !this.data.randDish) this.onRoll()
  },

  onRandCat(e) {
    const cat = e.currentTarget.dataset.cat
    if (cat === this.data.randCat) return
    this.setData({ randCat: cat })
    this.onRoll()
  },

  randPool() {
    const cat = this.data.randCat
    return this.all.filter((d) => cat === '全部' || d.category === cat)
  },

  onRoll() {
    if (this.data.rolling) return
    const pool = this.randPool()
    if (!pool.length) {
      this.setData({ randDish: null, rolling: false })
      return
    }
    this.setData({ rolling: true })
    // 老虎机效果：先快后慢，滚动 20 拍定格，制造期待感
    let ticks = 0
    const total = 20
    const roll = () => {
      const dish = pool[Math.floor(Math.random() * pool.length)]
      this.setData({ randDish: dish })
      ticks++
      if (ticks >= total) {
        this.setData({ rolling: false })
        wx.vibrateShort({ type: 'light' })
        return
      }
      // 前 10 拍 90ms，之后逐拍放慢到 320ms
      const delay = ticks <= 10 ? 90 : Math.min(90 + (ticks - 10) * 26, 320)
      setTimeout(roll, delay)
    }
    roll()
  },

  onRandAdd() {
    const dish = this.data.randDish
    if (!dish || this.data.rolling) return
    cart.add(dish, 1)
    this.refreshCart()
    ui.toast(this, '已加入今日菜单')
  },
})
