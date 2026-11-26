// 自定义弹窗/轻提示的页面侧辅助封装
// 页面需在 wxml 放置 <ui-feedback id="ui-feedback" /> 并在 json 注册组件
// 用法：
//   const ui = require('...utils/ui')
//   const res = await ui.confirm(this, { title: '删除', content: '...', confirmText: '删除', danger: true })
//   if (res.confirm) { ... }
//   ui.toast(this, '已保存')
function comp(page) {
  return page.selectComponent('#ui-feedback')
}

function toast(page, title, opts) {
  const c = comp(page)
  if (c) {
    c.toast(Object.assign({ title: title }, opts || {}))
    return
  }
  // 组件缺失时兜底，避免静默失败
  wx.showToast({ title: title, icon: 'none' })
}

function confirm(page, opts) {
  const c = comp(page)
  if (c) return c.confirm(opts)
  return new Promise((resolve) => {
    wx.showModal({
      title: opts.title,
      content: opts.content,
      confirmText: opts.confirmText || '确定',
      cancelText: opts.cancelText || '取消',
      confirmColor: '#E2542C',
      editable: !!opts.editable,
      placeholderText: opts.placeholder || '',
      success: (res) => resolve({ confirm: !!res.confirm, value: res.content || '' }),
      fail: () => resolve({ confirm: false, value: '' }),
    })
  })
}

function hideLoading(page) {
  const c = comp(page)
  if (c) {
    c.hideLoading()
    return
  }
  wx.hideLoading()
}

function loading(page, title) {
  const c = comp(page)
  if (c) {
    c.loading(title)
    return
  }
  // 组件缺失时兜底，避免静默失败
  wx.showLoading({ title: title || '加载中…', mask: true })
}

module.exports = { toast, confirm, loading, hideLoading }
