const data = require('../../../utils/data')
const ui = require('../../../utils/ui')
const api = require('../../../utils/api')

const EMOJIS = ['🍖', '🍗', '🍅', '🥔', '🥬', '🥣', '🍚', '🍜', '🥘', '🍲', '🥗', '🍤', '🍳', '🥟', '🍰', '🍵']

const GRADIENTS = [
  'linear-gradient(140deg,#F9C98F,#E2542C)',
  'linear-gradient(140deg,#F5B27A,#C93F1E)',
  'linear-gradient(140deg,#FFD08A,#EE6B3B)',
  'linear-gradient(140deg,#F7E2A8,#D9A93C)',
  'linear-gradient(140deg,#BFE3A0,#5E9E4A)',
  'linear-gradient(140deg,#CFE6E4,#4E8A86)',
]

Page({
  data: {
    loading: true,
    saving: false,
    error: '',
    id: null,
    name: '',
    category: '家常小炒',
    categories: data.DISH_CATS,
    catIndex: 0,
    description: '',
    available: true,
    image: '', // 上传的菜品图（服务端相对路径，保存时用）
    imageDisplay: '', // 完整 URL，仅用于预览
    uploading: false,
    recipe: [],
    ingNames: [],
    ingIndex: 0,
    ingSearch: '', // 食材搜索关键字
    ingResults: [], // 搜索结果（最多 12 条）
    showIngPicker: false,
    emojis: EMOJIS,
    emojiIndex: 0,
    gradients: GRADIENTS,
    gradIndex: 0,
    costText: '¥0.0',
  },

  async onLoad(options) {
    const ingRes = await data.listIngredients()
    this.ingredients = ingRes.ingredients || []
    this.priceMap = data.priceMapOf(this.ingredients)
    this.unitMap = {}
    this.ingredients.forEach((item) => {
      this.unitMap[item.name] = item.unit
    })

    const ingNames = this.ingredients.map((item) => item.name)

    if (options.id) {
      const res = await data.getDish(options.id)
      if (res.error || !res.dish) {
        this.setData({ loading: false, error: '菜品不存在' })
        return
      }
      const dish = res.dish
      const catIndex = Math.max(0, data.DISH_CATS.indexOf(dish.category))
      let emojiIndex = EMOJIS.indexOf(dish.emoji)
      if (emojiIndex < 0) emojiIndex = 0
      let gradIndex = GRADIENTS.indexOf(dish.gradient)
      if (gradIndex < 0) gradIndex = 0
      const recipe = (dish.recipe || []).map((item) => this.decorate(item))
      this.setData({
        loading: false,
        id: dish.id,
        name: dish.name,
        category: dish.category,
        catIndex,
        description: dish.description || '',
        available: dish.available !== false,
        image: dish.image || '',
        imageDisplay: data.fullImage(dish.image),
        emojiIndex,
        gradIndex,
        ingNames,
        recipe,
      })
      this.recalc(recipe)
      return
    }

    this.setData({ loading: false, ingNames })
    this.recalc([])
  },

  decorate(item) {
    const unitPrice = Number(this.priceMap[item.name] || 0)
    return {
      name: item.name,
      qty: String(item.qty),
      unit: this.unitMap[item.name] || 'g',
      costText: data.money(unitPrice * (Number(item.qty) || 0)),
    }
  },

  recalc(recipe) {
    const list = recipe || this.data.recipe
    const total = list.reduce((sum, item) => {
      const unitPrice = Number(this.priceMap[item.name] || 0)
      return sum + unitPrice * (Number(item.qty) || 0)
    }, 0)
    this.setData({
      recipe: list,
      costText: data.money(total),
    })
  },

  onName(e) {
    this.setData({ name: e.detail.value })
  },

  onCat(e) {
    const catIndex = Number(e.detail.value)
    this.setData({ catIndex, category: data.DISH_CATS[catIndex] })
  },

  onDesc(e) {
    this.setData({ description: e.detail.value })
  },

  onAvailable(e) {
    this.setData({ available: e.detail.value })
  },

  onEmoji(e) {
    this.setData({ emojiIndex: Number(e.detail.value) })
  },

  onGradient(e) {
    this.setData({ gradIndex: Number(e.currentTarget.dataset.index) })
  },

  onPickIng(e) {
    const index = Number(e.detail.value)
    const ing = this.ingredients[index]
    if (!ing) return
    const recipe = this.data.recipe.slice()
    const found = recipe.find((item) => item.name === ing.name)
    if (found) {
      found.qty = String(Number(found.qty || 0) + 50)
    } else {
      recipe.push(this.decorate({ name: ing.name, qty: 100 }))
    }
    this.recalc(recipe)
  },

  // ---------- 食材搜索选择（替代长列表滚动） ----------

  onToggleIngPicker() {
    const show = !this.data.showIngPicker
    this.setData({ showIngPicker: show, ingSearch: '' })
    if (show) this.filterIngs('')
  },

  onIngSearch(e) {
    this.filterIngs(e.detail.value)
  },

  filterIngs(keyword) {
    const kw = (keyword || '').trim().toLowerCase()
    const matched = this.ingredients.filter((item) => {
      if (!kw) return true
      return (
        item.name.toLowerCase().indexOf(kw) >= 0 ||
        (item.category || '').toLowerCase().indexOf(kw) >= 0
      )
    })
    const results = matched.slice(0, 12).map((item) => ({
      name: item.name,
      category: item.category,
      unit: item.unit,
      priceText: data.money(item.price) + '/' + item.unit,
      inRecipe: !!this.data.recipe.find((r) => r.name === item.name),
    }))
    this.setData({ ingSearch: keyword, ingResults: results })
  },

  onPickIngRow(e) {
    const name = e.currentTarget.dataset.name
    const ing = this.ingredients.find((item) => item.name === name)
    if (!ing) return
    const recipe = this.data.recipe.slice()
    const found = recipe.find((item) => item.name === ing.name)
    if (found) {
      found.qty = String(Number(found.qty || 0) + 50)
    } else {
      recipe.push(this.decorate({ name: ing.name, qty: 100 }))
    }
    this.recalc(recipe)
    this.filterIngs(this.data.ingSearch) // 刷新"已在配方中"标记
  },

  // ---------- 菜品图片上传 ----------

  onPickImage() {
    if (this.data.uploading) return
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['compressed'],
      success: (res) => {
        const file = res.tempFiles && res.tempFiles[0]
        if (!file) return
        if (file.size > 5 * 1024 * 1024) {
          ui.toast(this, '图片超过 5MB，请压缩后再传')
          return
        }
        this.uploadImage(file.tempFilePath)
      },
    })
  },

  async uploadImage(filePath) {
    this.setData({ uploading: true })
    ui.loading(this, '上传中…')
    const res = await api.uploadFile(filePath)
    ui.hideLoading(this)
    this.setData({ uploading: false })
    if (res.error) {
      ui.toast(this, data.errText(res.error))
      return
    }
    this.setData({ image: res.url, imageDisplay: data.fullImage(res.url) })
    ui.toast(this, '图片已上传')
  },

  onRemoveImage() {
    this.setData({ image: '', imageDisplay: '' })
  },

  onQty(e) {
    const index = Number(e.currentTarget.dataset.index)
    const value = e.detail.value
    const recipe = this.data.recipe.map((item, i) => {
      if (i !== index) return item
      const unitPrice = Number(this.priceMap[item.name] || 0)
      return Object.assign({}, item, {
        qty: value,
        costText: data.money(unitPrice * (Number(value) || 0)),
      })
    })
    this.recalc(recipe)
  },

  onRemoveIng(e) {
    const index = Number(e.currentTarget.dataset.index)
    const recipe = this.data.recipe.filter((item, i) => i !== index)
    this.recalc(recipe)
  },

  async onSave() {
    if (this.data.saving) return
    const name = (this.data.name || '').trim()
    if (!name) {
      ui.toast(this, '请填写菜名')
      return
    }
    if (!this.data.recipe.length) {
      ui.toast(this, '至少添加一种食材')
      return
    }

    this.setData({ saving: true })
    const res = await data.saveDish({
      id: this.data.id,
      name,
      category: this.data.category,
      emoji: this.data.emojis[this.data.emojiIndex],
      gradient: this.data.gradients[this.data.gradIndex],
      image: this.data.image,
      description: this.data.description,
      available: this.data.available,
      recipe: this.data.recipe.map((item) => ({ name: item.name, qty: Number(item.qty) || 0 })),
    })
    this.setData({ saving: false })

    if (res.error) {
      ui.toast(this, data.errText(res.error))
      return
    }
    ui.toast(this, '已保存')
    setTimeout(() => wx.navigateBack(), 600)
  },

  async onDelete() {
    const id = this.data.id
    if (!id) return
    const res0 = await ui.confirm(this, {
      title: '删除菜品',
      content: '删除后不可恢复，确定删除「' + this.data.name + '」吗？',
      confirmText: '删除',
      danger: true,
    })
    if (!res0.confirm) return
    const res = await data.deleteDish(id)
    if (res.error) {
      ui.toast(this, data.errText(res.error))
      return
    }
    ui.toast(this, '已删除')
    setTimeout(() => wx.navigateBack(), 500)
  },
})
