// 出参整形：pg 对 NUMERIC / BIGINT 返回字符串，统一转成数字，
// 避免前端拿到 "38.00" 这类值后在计算或比较里出错。
// 各接口的 SQL 保持纯标准写法，不依赖数据库方言的 ::float8。

const num = (v) => (v === null || v === undefined ? v : Number(v))

function dishOut(row) {
  if (!row) return null
  return {
    id: num(row.id),
    family_id: row.family_id ? num(row.family_id) : undefined,
    name: row.name,
    category: row.category,
    emoji: row.emoji,
    gradient: row.gradient,
    image: row.image || '',
    description: row.description,
    available: !!row.available,
    recipe: Array.isArray(row.recipe) ? row.recipe : [],
    sold: num(row.sold),
    created_at: row.created_at,
  }
}

function ingredientOut(row) {
  if (!row) return null
  return {
    id: num(row.id),
    name: row.name,
    category: row.category,
    unit: row.unit,
    price: num(row.price),
    stock: row.stock,
    created_at: row.created_at,
  }
}

function orderOut(row) {
  if (!row) return null
  return {
    id: num(row.id),
    family_id: row.family_id ? num(row.family_id) : undefined,
    owner_id: row.owner_member_id ? num(row.owner_member_id) : row.owner_id,
    owner_name: row.owner_name,
    people: num(row.people),
    items: Array.isArray(row.items) ? row.items : [],
    status: row.status,
    note: row.note,
    created_at: row.created_at,
  }
}

function memberOut(row) {
  if (!row) return null
  return {
    id: num(row.id),
    name: row.name,
    avatar: row.avatar,
    is_root: !!row.is_root,
    role: row.is_root ? 'root' : 'user',
    created_at: row.created_at,
  }
}

module.exports = { dishOut, ingredientOut, orderOut, memberOut, num }
