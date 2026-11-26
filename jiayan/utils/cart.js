const CART_KEY = 'jy_cart'
const META_KEY = 'jy_order_meta'

function readCart() {
  return wx.getStorageSync(CART_KEY) || []
}

function saveCart(list) {
  wx.setStorageSync(CART_KEY, list)
  return list
}

function add(dish, qty) {
  const step = qty || 1
  const list = readCart()
  const found = list.find((item) => item.id === dish.id)
  if (found) {
    found.qty += step
  } else {
    list.push({
      id: dish.id,
      name: dish.name,
      emoji: dish.emoji,
      gradient: dish.gradient,
      qty: step,
      note: '',
    })
  }
  return saveCart(list)
}

function setQty(id, qty) {
  let list = readCart()
  if (qty <= 0) {
    list = list.filter((item) => item.id !== id)
  } else {
    list.forEach((item) => {
      if (item.id === id) item.qty = qty
    })
  }
  return saveCart(list)
}

function setNote(id, note) {
  const list = readCart()
  list.forEach((item) => {
    if (item.id === id) item.note = note
  })
  return saveCart(list)
}

function clear() {
  wx.removeStorageSync(CART_KEY)
  return []
}

function summary(list) {
  const items = list || readCart()
  const count = items.reduce((sum, item) => sum + item.qty, 0)
  return { count, items }
}

function readMeta() {
  return wx.getStorageSync(META_KEY) || { people: 3, note: '' }
}

function saveMeta(meta) {
  wx.setStorageSync(META_KEY, meta)
  return meta
}

module.exports = { readCart, saveCart, add, setQty, setNote, clear, summary, readMeta, saveMeta }
