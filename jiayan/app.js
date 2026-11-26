const data = require('./utils/data')
const cart = require('./utils/cart')
const api = require('./utils/api')
const ui = require('./utils/ui')

App({
  globalData: {
    appName: '家宴菜谱',
    version: '1.2.0',
    superMode: false, // 超级管理员模式：双击「我的」页版本号切换，默认隐藏家庭/管理入口
    member: null,
    families: [], // 我加入的家庭列表
    familyId: 0, // 当前家庭
    bootPromise: null,
    famPromise: null,
  },

  onLaunch() {
    // 恢复上一次的超级管理员模式开关
    try {
      this.globalData.superMode = wx.getStorageSync('superMode') === 1
    } catch (e) {}
    this.globalData.bootPromise = this.boot()
  },

  /** 切换超级管理员模式并持久化 */
  setSuperMode(v) {
    this.globalData.superMode = !!v
    try {
      wx.setStorageSync('superMode', v ? 1 : 0)
    } catch (e) {}
  },

  async boot() {
    this.globalData.member = null
    const { session } = await data.getSession()
    if (!session) return null
    const { member, error } = await data.loadProfile(session)
    if (error) {
      console.error('[家宴] 读取成员资料失败', error.message || error)
      return null
    }
    this.globalData.member = member
    // 登录有效则顺带恢复家庭上下文
    await this.ensureFamilies()
    return member
  },

  async ensureMember() {
    if (this.globalData.member) return this.globalData.member
    if (!this.globalData.bootPromise) this.globalData.bootPromise = this.boot()
    return this.globalData.bootPromise
  },

  /** 拉家庭列表并确定当前家庭（一人多家庭：优先用上一次选择的） */
  async ensureFamilies() {
    const { families, error } = await data.listFamilies()
    if (error) return []
    this.globalData.families = families

    const stored = api.getFamilyId()
    const valid = families.find((f) => f.id === stored)
    const familyId = valid ? stored : families.length ? families[0].id : 0
    this.globalData.familyId = familyId
    if (familyId) api.setFamilyId(familyId)
    return families
  },

  /** 切换当前家庭 */
  switchFamily(familyId) {
    this.globalData.familyId = familyId
    api.setFamilyId(familyId)
  },

  /** 当前家庭对象（含我在该家庭的角色） */
  currentFamily() {
    const { families, familyId } = this.globalData
    return families.find((f) => f.id === familyId) || null
  },

  /** 是否有管理权限（平台超管 或 当前家庭超管） */
  isAdmin() {
    const member = this.globalData.member
    if (member && member.is_root) return true
    const family = this.currentFamily()
    return !!family && family.role === 'admin'
  },

  async refresh() {
    this.globalData.bootPromise = this.boot()
    const member = await this.globalData.bootPromise
    if (member) await this.ensureFamilies()
    return member
  },

  // 页面通用守卫：未登录跳登录页（仅管理类页面使用；浏览类页面不强制）
  async guard() {
    const member = await this.ensureMember()
    if (!member) {
      wx.reLaunch({ url: '/pages/login/login' })
      return null
    }
    return member
  },

  // 管理页守卫：登录 + 管理权限（传入页面实例时用自定义弹窗提示）
  async adminGuard(page) {
    const member = await this.guard()
    if (!member) return null
    if (!this.globalData.families.length) await this.ensureFamilies()
    if (!this.isAdmin()) {
      if (page) {
        ui.toast(page, '没有管理权限')
      } else {
        wx.showToast({ title: '没有管理权限', icon: 'none' })
      }
      return null
    }
    return member
  },

  clearClientState() {
    this.globalData.member = null
    this.globalData.families = []
    this.globalData.familyId = 0
    this.globalData.bootPromise = null
    this.globalData.famPromise = null
    api.setFamilyId(0)
    cart.clear()
  },
})
