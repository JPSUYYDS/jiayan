const data = require('../../utils/data')

const ui = require('../../utils/ui')
Page({
  data: {
    loading: true,
    error: '',
    member: null,
    families: [], // 我的家庭
    familyId: 0,
    allFamilies: [], // 平台超管：全部家庭
    isRoot: false,
    showRoot: false,
    newFamilyName: '',
    inviteInput: '',
    acting: false,
  },

  async onShow() {
    const member = await getApp().ensureMember()
    if (!member) {
      // 游客也能看这个页（先浏览后登录），但操作会引导登录
      this.setData({ loading: false, member: null, isRoot: false, families: [], familyId: 0 })
      return
    }
    this.setData({ member })
    await this.reload()
  },

  async reload() {
    const app = getApp()
    this.setData({ loading: true, error: '', member: app.globalData.member })
    const families = await app.ensureFamilies()
    const isRoot = !!(this.data.member && this.data.member.is_root) ||
      !!(app.globalData.member && app.globalData.member.is_root)

    this.setData({
      loading: false,
      families,
      familyId: app.globalData.familyId,
      isRoot,
      showRoot: this.data.showRoot && isRoot,
    })

    if (isRoot && this.data.showRoot) {
      const res = await data.allFamilies()
      this.setData({ allFamilies: res.families || [] })
    }
  },

  onToggleRoot() {
    if (!this.data.isRoot) return
    const showRoot = !this.data.showRoot
    this.setData({ showRoot })
    if (showRoot && !this.data.allFamilies.length) {
      data.allFamilies().then((res) => this.setData({ allFamilies: res.families || [] }))
    }
  },

  // 切换当前家庭
  async onSwitch(e) {
    const id = Number(e.currentTarget.dataset.id)
    if (id === this.data.familyId) return
    const app = getApp()
    app.switchFamily(id)
    this.setData({ familyId: id })
    ui.toast(this, '已切换家庭')
    // 菜单数据全部失效，回到首页重新拉
    setTimeout(() => wx.switchTab({ url: '/pages/index/index' }), 500)
  },

  onCreateInput(e) {
    this.setData({ newFamilyName: e.detail.value })
  },

  async onCreate() {
    if (this.data.acting) return
    const name = (this.data.newFamilyName || '').trim()
    if (!name) {
      ui.toast(this, '请填写家庭名')
      return
    }
    this.setData({ acting: true })
    const res = await data.createFamily(name)
    this.setData({ acting: false, newFamilyName: '' })
    if (res.error) {
      ui.toast(this, data.errText(res.error))
      return
    }
    ui.toast(this, '已创建，你是该家庭超管')
    await this.reload()
  },

  onInviteInput(e) {
    this.setData({ inviteInput: e.detail.value })
  },

  async onJoin() {
    if (this.data.acting) return
    const code = (this.data.inviteInput || '').trim()
    if (!code) {
      ui.toast(this, '请输入家庭口令')
      return
    }
    this.setData({ acting: true })
    const res = await data.joinFamily(code)
    this.setData({ acting: false, inviteInput: '' })
    if (res.error) {
      ui.toast(this, data.errText(res.error))
      return
    }
    ui.toast(this, '已加入「' + res.family.name + '」')
    await this.reload()
  },

  // 复制当前家庭口令（仅超管可见）
  onCopyInvite() {
    const family = this.data.families.find((f) => f.id === this.data.familyId)
    if (!family || !family.invite_code) {
      ui.toast(this, '只有家庭超管能查看家庭口令')
      return
    }
    this.copyCode(family.invite_code)
  },

  // 通用复制口令（家庭列表 / 平台超管列表共用）
  onCopyCode(e) {
    const code = e.currentTarget.dataset.code
    if (!code) {
      ui.toast(this, '暂无口令')
      return
    }
    this.copyCode(code)
  },

  copyCode(code) {
    wx.setClipboardData({
      data: code,
      success: () => ui.toast(this, '口令已复制'),
    })
  },

  // 平台超管：切到任意家庭做管理（等于临时切换上下文）
  async onRootManage(e) {
    const id = Number(e.currentTarget.dataset.id)
    const app = getApp()
    app.switchFamily(id)
    this.setData({ familyId: id })
    ui.toast(this, '已切入该家庭管理视角')
  },

  // 平台超管：删除家庭
  async onDeleteFamily(e) {
    const id = Number(e.currentTarget.dataset.id)
    const family = this.data.allFamilies.find((f) => f.id === id)
    const res0 = await ui.confirm(this, {
      title: '删除家庭',
      content: '删除「' + (family ? family.name : '') + '」将清空其菜谱、菜单记录与成员关系，不可恢复！',
      confirmText: '删除',
      danger: true,
    })
    if (!res0.confirm) return
    const result = await data.deleteFamily(id)
    if (result.error) {
      ui.toast(this, data.errText(result.error))
      return
    }
    ui.toast(this, '已删除')
    await this.reload()
  },

  // 成员本人退出家庭（唯一超管由服务端拦截）
  async onLeave(e) {
    const id = Number(e.currentTarget.dataset.id)
    const name = e.currentTarget.dataset.name || ''
    const family = this.data.families.find((f) => f.id === id)
    const isAdmin = !!(family && family.role === 'admin')
    const res0 = await ui.confirm(this, {
      title: '退出家庭',
      content:
        '确定退出「' + name + '」吗？退出后需要家庭口令才能重新加入' +
        (isAdmin ? '。若你是该家庭唯一的超级管理员，需先转让超级管理员才能退出' : ''),
      confirmText: '退出',
      danger: true,
    })
    if (!res0.confirm) return
    const result = await data.leaveFamily(id)
    if (result.error) {
      const msg = data.errText(result.error)
      // 唯一超管被服务端拦截 → 弹窗引导转让，不用转瞬即逝的 toast
      if (msg.indexOf('唯一的超级管理员') >= 0 || msg.indexOf('超管') >= 0) {
        await ui.confirm(this, {
          title: '无法退出',
          content:
            '你是「' + name + '」唯一的超级管理员，退出后家庭将无人管理。' +
            '请先联系平台超级管理员，把其他家人设为家庭超管（转让）后，再来退出。',
          confirmText: '知道了',
          showCancel: false,
        })
        return
      }
      ui.toast(this, msg)
      return
    }
    // 退的是当前家庭 → 切到剩余第一个，避免带着失效上下文
    if (getApp().globalData.familyId === id) {
      const rest = this.data.families.filter((f) => f.id !== id)
      getApp().switchFamily(rest.length ? rest[0].id : 0)
    }
    ui.toast(this, '已退出')
    await this.reload()
  },

  onGoLogin() {
    wx.navigateTo({ url: '/pages/login/login' })
  },
})
