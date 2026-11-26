const data = require('../../../utils/data')

const ACTION_ICONS = {
  新增菜品: '➕',
  修改菜品: '✏️',
  删除菜品: '🗑',
  新增食材: '➕',
  修改食材: '✏️',
  删除食材: '🗑',
  保存菜单: '🧾',
  更新菜单状态: '🔄',
  创建家庭: '🏠',
  加入家庭: '👋',
  删除家庭: '🗑',
  设为家庭超管: '⭐',
  取消家庭超管: '☆',
  移出成员: '🚪',
  重置邀请码: '🔑',
}

Page({
  data: {
    loading: true,
    error: '',
    logs: [],
  },

  async onShow() {
    const app = getApp()
    const member = await app.adminGuard(this)
    if (!member) return
    await this.load()
  },

  async load() {
    this.setData({ loading: true, error: '' })
    const res = await data.logs(150)
    this.setData({ loading: false })
    if (res.error) {
      this.setData({ error: data.errText(res.error) })
      return
    }
    const logs = (res.logs || []).map((item) => ({
      id: item.id,
      icon: ACTION_ICONS[item.action] || '📝',
      actor: item.actor_name || '未知',
      action: item.action,
      target: item.target_name,
      detail: item.detail,
      timeText: data.timeText(item.created_at),
    }))
    this.setData({ logs })
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh())
  },
})
