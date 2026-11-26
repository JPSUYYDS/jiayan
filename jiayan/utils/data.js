// 数据层：全部走自建服务端 REST API
// 对外函数签名与返回结构保持不变（{ xxx, error }），页面代码无需改动
const api = require('./api')

const DISH_CATS = ['招牌热菜', '家常小炒', '汤羹', '主食']
const ING_CATS = ['肉类', '蔬菜', '蛋奶', '干货', '调味', '主食', '饮品', '其他']
const STATUS_FLOW = ['待备菜', '备菜中', '开饭啦', '已完成']

function errText(error) {
  if (!error) return ''
  if (error.status === 401) return '登录已过期，请重新进入'
  if (error.status === 403) return '没有权限执行该操作'
  if (error.status === 404) return error.message || '内容不存在'
  return error.message || '操作失败，请重试'
}

/** 本地是否有登录凭证 */
async function getSession() {
  const token = api.getToken()
  if (!token) return { session: null, error: null }
  return { session: { token }, error: null }
}

/** 拉当前成员资料 */
async function loadProfile() {
  const { data, error } = await api.request('/auth/me')
  if (error) return { member: null, error }
  return { member: (data && data.member) || null, error: null }
}

/** 服务端图片相对路径 → 完整 URL（服务端域名去掉尾部 /api） */
function fullImage(path) {
  if (!path) return ''
  if (path.indexOf('http') === 0) return path
  return api.apiBase.replace(/\/api\/?$/, '') + path
}

// ---------- 家庭（多家庭隔离） ----------

async function listFamilies() {
  const { data, error } = await api.request('/families')
  if (error) return { families: [], error }
  return { families: (data && data.families) || [], error: null }
}

/** 平台超管：所有家庭（含成员数/菜品数） */
async function allFamilies() {
  const { data, error } = await api.request('/families/all')
  if (error) return { families: [], error }
  return { families: (data && data.families) || [], error: null }
}

async function createFamily(name) {
  const { data, error } = await api.request('/families', { method: 'POST', data: { name } })
  if (error) return { family: null, error }
  return { family: (data && data.family) || null, error: null }
}

async function joinFamily(inviteCode) {
  const { data, error } = await api.request('/families/join', {
    method: 'POST',
    data: { invite_code: inviteCode },
  })
  if (error) return { family: null, error }
  return { family: (data && data.family) || null, error: null }
}

async function familyMembers(fid) {
  const { data, error } = await api.request('/families/' + fid + '/members')
  if (error) return { members: [], error }
  return { members: (data && data.members) || [], error: null }
}

/** 平台超管：设置家庭成员角色 role: 'admin' | 'member'（wx.request 不支持 PATCH，统一走 POST） */
async function setFamilyRole(fid, memberId, role) {
  const { error } = await api.request('/families/' + fid + '/members/' + memberId, {
    method: 'POST',
    data: { role },
  })
  if (error) return { changed: 0, error }
  return { changed: 1, error: null }
}

async function removeFamilyMember(fid, memberId) {
  const { error } = await api.request('/families/' + fid + '/members/' + memberId, {
    method: 'DELETE',
  })
  if (error) return { changed: 0, error }
  return { changed: 1, error: null }
}

async function regenerateInvite(fid) {
  const { data, error } = await api.request('/families/' + fid + '/invite', { method: 'POST' })
  if (error) return { invite_code: '', error }
  return { invite_code: (data && data.invite_code) || '', error: null }
}

async function familyLogs(fid, limit) {
  const { data, error } = await api.request('/families/' + fid + '/logs?limit=' + (limit || 100))
  if (error) return { logs: [], error }
  return { logs: (data && data.logs) || [], error: null }
}

async function deleteFamily(fid) {
  const { error } = await api.request('/families/' + fid, { method: 'DELETE' })
  if (error) return { changed: 0, error }
  return { changed: 1, error: null }
}

/** 成员本人退出家庭 */
async function leaveFamily(fid) {
  const { error } = await api.request('/families/' + fid + '/leave', { method: 'POST' })
  if (error) return { changed: 0, error }
  return { changed: 1, error: null }
}

/** 微信一键登录：wx.login → code 换 token */
async function loginWithWechat() {
  let code
  try {
    code = await api.wxLogin()
  } catch (err) {
    return { member: null, error: { message: err.message || '微信登录失败', status: 0 } }
  }

  const { data, error } = await api.request('/auth/login', {
    method: 'POST',
    data: { code },
  })
  if (error) return { member: null, error }

  api.setToken(data.token)
  return { member: data.member, error: null }
}

async function logout() {
  await api.request('/auth/logout', { method: 'POST' })
  api.clearToken()
}

/** 更新我的资料：{ name?, avatar? }（avatar 为服务端相对路径或空串清除）
 * 注意：wx.request 不支持 PATCH，统一走 POST */
async function updateMe(patch) {
  const { data, error } = await api.request('/auth/me', { method: 'POST', data: patch })
  if (error) return { member: null, error }
  return { member: data.member, error: null }
}

// ---------- 菜品 ----------

/** 游客公开示例菜单（无需登录，服务端只返回示例家庭的菜） */
async function listSampleDishes() {
  const { data, error } = await api.request('/sample/dishes')
  if (error) return { dishes: [], error }
  return { dishes: (data && data.dishes) || [], error: null }
}

async function listSampleIngredients() {
  const { data, error } = await api.request('/sample/ingredients')
  if (error) return { ingredients: [], error }
  return { ingredients: (data && data.ingredients) || [], error: null }
}

async function listDishes(onlyAvailable) {
  const path = onlyAvailable ? '/dishes?available=1' : '/dishes'
  const { data, error } = await api.request(path)
  if (error) return { dishes: [], error }
  return { dishes: (data && data.dishes) || [], error: null }
}

async function getDish(id) {
  const { data, error } = await api.request('/dishes/' + id)
  if (error) return { dish: null, error }
  return { dish: (data && data.dish) || null, error: null }
}

/** 游客版菜品详情：从公开示例菜单中取（无需登录和家庭上下文） */
async function getSampleDish(id) {
  const { data, error } = await api.request('/sample/dishes')
  if (error) return { dish: null, error }
  const dish = ((data && data.dishes) || []).find((d) => String(d.id) === String(id)) || null
  return { dish, error: null }
}

function dishPayload(dish) {
  return {
    name: dish.name,
    category: dish.category,
    emoji: dish.emoji || '🍽',
    gradient: dish.gradient || 'linear-gradient(140deg,#F3E3D3,#C9A98A)',
    image: dish.image || '',
    description: dish.description || '',
    available: dish.available !== false,
    recipe: dish.recipe || [],
  }
}

/** 菜品/食材数据版本号：任何变更成功后 +1，列表页缓存据此检测数据变化自动重拉 */
function bumpDishesRev() {
  try {
    const app = getApp()
    if (app && app.globalData) app.globalData.dishesRev = (app.globalData.dishesRev || 0) + 1
  } catch (e) {}
}

async function saveDish(dish) {
  const { data, error } = dish.id
    ? await api.request('/dishes/' + dish.id, { method: 'POST', data: dishPayload(dish) })
    : await api.request('/dishes', { method: 'POST', data: dishPayload(dish) })
  if (error) return { dish: null, error }
  bumpDishesRev()
  return { dish: (data && data.dish) || null, error: null }
}

async function setDishAvailable(id, available) {
  const { error } = await api.request('/dishes/' + id, {
    method: 'POST',
    data: { available: !!available },
  })
  if (error) return { changed: 0, error }
  bumpDishesRev()
  return { changed: 1, error: null }
}

async function deleteDish(id) {
  const { data, error } = await api.request('/dishes/' + id, { method: 'DELETE' })
  if (error) return { changed: 0, error }
  bumpDishesRev()
  return { changed: (data && data.changed) || 0, error: null }
}

// ---------- 食材 ----------

async function listIngredients() {
  const { data, error } = await api.request('/ingredients')
  if (error) return { ingredients: [], error }
  return { ingredients: (data && data.ingredients) || [], error: null }
}

async function saveIngredient(item) {
  const payload = {
    name: item.name,
    category: item.category || '其他',
    unit: item.unit || 'g',
    price: Number(item.price) || 0,
    stock: item.stock || '充足',
  }
  const { data, error } = item.id
    ? await api.request('/ingredients/' + item.id, { method: 'POST', data: payload })
    : await api.request('/ingredients', { method: 'POST', data: payload })
  if (error) return { item: null, error }
  bumpDishesRev()
  return { item: (data && data.item) || null, error: null }
}

async function deleteIngredient(id) {
  const { data, error } = await api.request('/ingredients/' + id, { method: 'DELETE' })
  if (error) return { changed: 0, error }
  bumpDishesRev()
  return { changed: (data && data.changed) || 0, error: null }
}

// ---------- 菜单记录 ----------

async function createOrder(payload) {
  const { data, error } = await api.request('/orders', { method: 'POST', data: payload })
  if (error) return { order: null, error }
  return { order: (data && data.order) || null, error: null }
}

async function myOrders() {
  const { data, error } = await api.request('/orders/mine')
  if (error) return { orders: [], error }
  return { orders: (data && data.orders) || [], error: null }
}

async function allOrders() {
  const { data, error } = await api.request('/orders')
  if (error) return { orders: [], error }
  return { orders: (data && data.orders) || [], error: null }
}

async function getOrder(id) {
  const { data, error } = await api.request('/orders/' + id)
  if (error) return { order: null, error }
  return { order: (data && data.order) || null, error: null }
}

async function updateOrder(id, patch) {
  const { data, error } = await api.request('/orders/' + id, { method: 'POST', data: patch })
  if (error) return { changed: 0, error }
  return { changed: (data && data.changed) || 0, error: null }
}

// ---------- 成员 ----------

/** 当前家庭成员列表（走家庭上下文） */
async function listMembers() {
  const { data, error } = await api.request('/families/' + api.getFamilyId() + '/members')
  if (error) return { members: [], error }
  return { members: (data && data.members) || [], error: null }
}

// ---------- 操作日志 ----------

async function logs(limit) {
  return familyLogs(api.getFamilyId(), limit)
}

// ---------- 成本核算（纯前端计算） ----------

/** 成本：Σ(用量 × 食材单价) */
function costOf(recipe, priceMap) {
  if (!recipe || !recipe.length) return 0
  return recipe.reduce((sum, item) => {
    const unitPrice = Number(priceMap[item.name] || 0)
    return sum + unitPrice * Number(item.qty || 0)
  }, 0)
}

function priceMapOf(ingredients) {
  const map = {}
  ;(ingredients || []).forEach((item) => {
    map[item.name] = Number(item.price) || 0
  })
  return map
}

function money(value) {
  const num = Number(value) || 0
  const rounded = Math.round(num * 100) / 100
  if (Math.abs(rounded - Math.round(rounded)) < 0.005) return '¥' + Math.round(rounded)
  return '¥' + rounded.toFixed(2)
}

function orderNo(id) {
  let s = String(id)
  while (s.length < 3) s = '0' + s
  return '#A1' + s
}

function timeText(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  const pad = (n) => (n < 10 ? '0' + n : '' + n)
  return (
    pad(date.getMonth() + 1) +
    '-' +
    pad(date.getDate()) +
    ' ' +
    pad(date.getHours()) +
    ':' +
    pad(date.getMinutes())
  )
}

module.exports = {
  DISH_CATS,
  ING_CATS,
  STATUS_FLOW,
  errText,
  getSession,
  loadProfile,
  loginWithWechat,
  logout,
  updateMe,
  fullImage,
  listFamilies,
  allFamilies,
  createFamily,
  joinFamily,
  familyMembers,
  setFamilyRole,
  removeFamilyMember,
  regenerateInvite,
  familyLogs,
  deleteFamily,
  leaveFamily,
  listSampleDishes,
  listSampleIngredients,
  listDishes,
  listIngredients,
  getDish,
  getSampleDish,
  createOrder,
  myOrders,
  allOrders,
  getOrder,
  updateOrder,
  saveDish,
  setDishAvailable,
  deleteDish,
  saveIngredient,
  deleteIngredient,
  listMembers,
  logs,
  costOf,
  priceMapOf,
  money,
  orderNo,
  timeText,
}
