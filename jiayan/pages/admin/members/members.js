const data = require('../../../utils/data')

const ui = require('../../../utils/ui')
Page({
  data: {
    loading: true,
    error: '',
    members: [],
    isRoot: false,
    isAdmin: false,
    familyName: '',
    inviteCode: '',
  },

  async onShow() {
    const member = await getApp().adminGuard(this)
    if (!member) return
    await this.load()
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh())
  },

  async load() {
    const app = getApp()
    const family = app.currentFamily()
    if (!family) {
      this.setData({ loading: false, error: '请先在「我的家庭」里选择一个家庭' })
      return
    }

    this.setData({
      loading: true,
      error: '',
      familyName: family.name,
      inviteCode: family.invite_code || '',
      isAdmin: family.role === 'admin',
      isRoot: !!(app.globalData.member && app.globalData.member.is_root),
    })

    const res = await data.familyMembers(family.id)
    this.setData({ loading: false })
    if (res.error) {
      this.setData({ error: data.errText(res.error) })
      return
    }

    const members = res.members.map((item) => ({
      id: item.id,
      name: item.name,
      avatar: data.fullImage(item.avatar),
      isRoot: !!item.is_root,
      isFamilyAdmin: item.family_role === 'admin',
      initial: (item.name || '家').slice(0, 1),
      joined: data.timeText(item.joined_at || item.created_at),
      // 可执行的操作
      canSetRole:
        this.data.isRoot && !item.is_root && Number(item.id) !== Number(app.globalData.member.id),
      canRemove:
        !item.is_root &&
        Number(item.id) !== Number(app.globalData.member.id) &&
        (this.data.isRoot || !item.isFamilyAdmin),
    }))
    this.setData({ members })
  },

  onCopyInvite() {
    if (!this.data.inviteCode) return
    wx.setClipboardData({ data: this.data.inviteCode })
  },

  async onRegenInvite() {
    const app = getApp()
    const family = app.currentFamily()
    if (!family) return
    const res0 = await ui.confirm(this, {
      title: '重置家庭口令',
      content: '旧家庭口令立即失效，已拿到旧码的人无法再用它加入。确定重置？',
    })
    if (!res0.confirm) return
    const result = await data.regenerateInvite(family.id)
    if (result.error) {
      ui.toast(this, data.errText(result.error))
      return
    }
    this.setData({ inviteCode: result.invite_code })
    app.globalData.families = app.globalData.families.map((f) =>
      f.id === family.id ? Object.assign({}, f, { invite_code: result.invite_code }) : f
    )
    ui.toast(this, '已重置')
  },

  // 平台超管：设为/取消家庭超管
  async onToggleAdmin(e) {
    const { id, name, admin } = e.currentTarget.dataset
    const toRole = admin ? 'member' : 'admin'
    const tip = admin
      ? '取消「' + name + '」的家庭超级管理员？'
      : '把「' + name + '」设为家庭超级管理员？将可以增删菜品、管成员、看日志'
    const res0 = await ui.confirm(this, {
      title: '调整角色',
      content: tip,
    })
    if (!res0.confirm) return
    const app = getApp()
    const result = await data.setFamilyRole(app.globalData.familyId, id, toRole)
    if (result.error) {
      ui.toast(this, data.errText(result.error))
      return
    }
    ui.toast(this, '已调整')
    this.load()
  },

  // 移出成员（家庭超管只能移普通成员；平台超管可移任何人，root 除外）
  async onRemove(e) {
    const { id, name } = e.currentTarget.dataset
    const res0 = await ui.confirm(this, {
      title: '移出成员',
      content: '把「' + name + '」移出本家庭？其菜单记录保留，但不能再看本家庭菜谱。',
      confirmText: '移出',
      danger: true,
    })
    if (!res0.confirm) return
    const app = getApp()
    const result = await data.removeFamilyMember(app.globalData.familyId, id)
    if (result.error) {
      ui.toast(this, data.errText(result.error))
      return
    }
    ui.toast(this, '已移出')
    this.load()
  },
})
