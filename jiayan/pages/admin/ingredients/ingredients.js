const data = require('../../../utils/data')

const ui = require('../../../utils/ui')
const UNITS = ['g', 'ml', '个', '碗']
const STOCKS = ['充足', '偏少', '需采购']

Page({
  data: {
    loading: true,
    error: '',
    list: [],
    filtered: [],
    cats: ['全部'],
    activeCat: '全部',
    showForm: false,
    editingId: null,
    form: { name: '', category: '其他', unit: 'g', price: '', stock: '充足' },
    categories: data.ING_CATS,
    catIndex: 0,
    units: UNITS,
    unitIndex: 0,
    stocks: STOCKS,
    stockIndex: 0,
    saving: false,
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
    const res = await data.listIngredients()
    if (res.error) {
      this.setData({ loading: false, error: data.errText(res.error) })
      return
    }
    const list = res.ingredients.map((item) => ({
      id: item.id,
      name: item.name,
      category: item.category,
      unit: item.unit,
      stock: item.stock,
      price: Number(item.price),
      priceText: '¥' + Number(item.price).toFixed(3),
    }))
    const cats = ['全部']
    list.forEach((item) => {
      if (cats.indexOf(item.category) === -1) cats.push(item.category)
    })
    this.setData({ loading: false, list, cats })
    this.apply()
  },

  apply() {
    const cat = this.data.activeCat
    const filtered = this.data.list.filter((item) => cat === '全部' || item.category === cat)
    this.setData({ filtered })
  },

  onCat(e) {
    this.setData({ activeCat: e.currentTarget.dataset.cat })
    this.apply()
  },

  onOpenForm(e) {
    const id = e.currentTarget.dataset.id
    if (id) {
      const item = this.data.list.find((row) => row.id === id)
      if (!item) return
      this.setData({
        showForm: true,
        editingId: id,
        form: {
          name: item.name,
          category: item.category,
          unit: item.unit,
          price: String(item.price),
          stock: item.stock,
        },
        catIndex: Math.max(0, data.ING_CATS.indexOf(item.category)),
        unitIndex: Math.max(0, UNITS.indexOf(item.unit)),
        stockIndex: Math.max(0, STOCKS.indexOf(item.stock)),
      })
      return
    }
    this.setData({
      showForm: true,
      editingId: null,
      form: { name: '', category: '其他', unit: 'g', price: '', stock: '充足' },
      catIndex: Math.max(0, data.ING_CATS.indexOf('其他')),
      unitIndex: 0,
      stockIndex: 0,
    })
  },

  onCloseForm() {
    this.setData({ showForm: false })
  },

  noop() {},

  onFormName(e) {
    this.setData({ 'form.name': e.detail.value })
  },

  onFormPrice(e) {
    this.setData({ 'form.price': e.detail.value })
  },

  onFormCat(e) {
    const catIndex = Number(e.detail.value)
    this.setData({ catIndex, 'form.category': data.ING_CATS[catIndex] })
  },

  onFormUnit(e) {
    const unitIndex = Number(e.detail.value)
    this.setData({ unitIndex, 'form.unit': UNITS[unitIndex] })
  },

  onFormStock(e) {
    const stockIndex = Number(e.detail.value)
    this.setData({ stockIndex, 'form.stock': STOCKS[stockIndex] })
  },

  async onSaveForm() {
    if (this.data.saving) return
    const form = this.data.form
    const name = (form.name || '').trim()
    const price = Number(form.price)
    if (!name) {
      ui.toast(this, '请填写食材名称')
      return
    }
    if (!price || price <= 0) {
      ui.toast(this, '请填写单价，如 0.042')
      return
    }
    this.setData({ saving: true })
    const res = await data.saveIngredient({
      id: this.data.editingId,
      name,
      category: form.category,
      unit: form.unit,
      price,
      stock: form.stock,
    })
    this.setData({ saving: false })
    if (res.error) {
      ui.toast(this, data.errText(res.error))
      return
    }
    ui.toast(this, '已保存')
    this.setData({ showForm: false })
    this.load()
  },

  async onDeleteCurrent() {
    if (!this.data.editingId) return
    const res0 = await ui.confirm(this, {
      title: '删除食材',
      content: '已使用该食材的菜品成本会同步变化，确定删除吗？',
      confirmText: '删除',
      danger: true,
    })
    if (!res0.confirm) return
    const res = await data.deleteIngredient(this.data.editingId)
    if (res.error) {
      ui.toast(this, data.errText(res.error))
      return
    }
    this.setData({ showForm: false })
    this.load()
  },
})
