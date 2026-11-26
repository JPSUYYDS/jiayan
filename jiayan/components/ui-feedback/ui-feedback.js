// 自定义弹窗 + 轻提示（替代 wx.showModal / wx.showToast）
// 用法：页面 wxml 放 <ui-feedback id="ui-feedback" />
//   js: const ui = require('../../utils/ui')
//       await ui.confirm(this, { title, content })  →  { confirm: true/false }
//       ui.toast(this, '已保存')
Component({
  data: {
    modal: null, // { title, content, confirmText, cancelText, showCancel, danger }
    closing: false,
    toast: null, // { title }
    toastShow: false,
    loadingTitle: '',
  },

  lifetimes: {
    detached() {
      this._clearTimer()
    },
  },

  methods: {
    // 确认弹窗，返回 Promise<{ confirm: boolean, value?: string }>
    // opts.editable=true 时带输入框，确认后 value 为输入内容
    confirm(opts) {
      opts = opts || {}
      return new Promise((resolve) => {
        this._resolve = resolve
        this._inputValue = opts.value || ''
        this.setData({
          closing: false,
          modal: {
            title: opts.title || '提示',
            content: opts.content || '',
            confirmText: opts.confirmText || '确定',
            cancelText: opts.cancelText || '取消',
            showCancel: opts.showCancel !== false,
            danger: !!opts.danger,
            editable: !!opts.editable,
            placeholder: opts.placeholder || '',
            value: opts.value || '',
            focus: !!opts.focus,
          },
        })
      })
    },

    // 轻提示，默认 2 秒消失
    toast(opts) {
      if (typeof opts === 'string') opts = { title: opts }
      this._clearTimer()
      this.setData({
        toast: { title: (opts && opts.title) || '' },
        toastShow: true,
      })
      this._timer = setTimeout(() => {
        this.setData({ toastShow: false })
        this._timer = null
      }, (opts && opts.duration) || 2000)
    },

    // 全屏加载中（替代 wx.showLoading）
    loading(title) {
      this.setData({ loadingTitle: title || '加载中…' })
    },

    hideLoading() {
      this.setData({ loadingTitle: '' })
    },

    onConfirm() {
      this._close(true)
    },

    onCancel() {
      this._close(false)
    },

    onInput(e) {
      this._inputValue = e.detail.value
    },

    _close(confirm) {
      if (this.data.closing || !this.data.modal) return
      this.setData({ closing: true })
      setTimeout(() => {
        this.setData({ modal: null, closing: false })
        const resolve = this._resolve
        this._resolve = null
        const value = confirm ? (this._inputValue || '') : ''
        this._inputValue = ''
        if (resolve) resolve({ confirm, value })
      }, 140)
    },

    _clearTimer() {
      if (this._timer) {
        clearTimeout(this._timer)
        this._timer = null
      }
    },

    // 挡住穿透点击
    noop() {},
  },
})
