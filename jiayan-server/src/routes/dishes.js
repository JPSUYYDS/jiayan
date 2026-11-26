const express = require('express')
const { many, one } = require('../db')
const { authRequired, familyRequired, familyAdminRequired, logAction, wrap } = require('../auth')
const { dishOut } = require('../format')

const router = express.Router()

const FIELDS = `id, family_id, name, category, emoji, gradient, image,
                description, available, recipe, sold, created_at`

// 所有路由都要求登录 + 家庭上下文（游客浏览走 /api/sample 公开接口）
router.use(authRequired, familyRequired)

// GET /api/dishes?available=1  当前家庭的菜品
router.get(
  '/',
  wrap(async (req, res) => {
    const onlyAvailable = req.query.available === '1' || req.query.available === 'true'
    const sql = onlyAvailable
      ? `SELECT ${FIELDS} FROM dishes WHERE family_id = $1 AND available = true ORDER BY created_at ASC, id ASC`
      : `SELECT ${FIELDS} FROM dishes WHERE family_id = $1 ORDER BY created_at ASC, id ASC`
    res.json({ dishes: (await many(sql, [req.familyId])).map(dishOut) })
  })
)

// GET /api/dishes/:id  当前家庭的单个菜品
router.get(
  '/:id',
  wrap(async (req, res) => {
    const dish = await one(
      `SELECT ${FIELDS} FROM dishes WHERE id = $1 AND family_id = $2`,
      [req.params.id, req.familyId]
    )
    if (!dish) return res.status(404).json({ message: '菜品不存在' })
    res.json({ dish: dishOut(dish) })
  })
)

// POST /api/dishes  家庭超管
router.post(
  '/',
  familyAdminRequired,
  wrap(async (req, res) => {
    const body = req.body || {}
    if (!body.name) return res.status(400).json({ message: '菜名不能为空' })

    const dish = await one(
      `INSERT INTO dishes (family_id, name, category, emoji, gradient, image, description, available, recipe, sold)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING ${FIELDS}`,
      [
        req.familyId,
        body.name,
        body.category || '家常小炒',
        body.emoji || '🍽',
        body.gradient || 'linear-gradient(140deg,#F3E3D3,#C9A98A)',
        body.image || '',
        body.description || '',
        body.available !== false,
        JSON.stringify(body.recipe || []),
        Number(body.sold) || 0,
      ]
    )
    await logAction(req.familyId, req.member, '新增菜品', 'dish', body.name, `配方 ${ (body.recipe || []).length } 种食材`)
    res.status(201).json({ dish: dishOut(dish) })
  })
)

// POST/PATCH /api/dishes/:id  家庭超管（wx.request 不支持 PATCH，客户端走 POST）
const updateDish = wrap(async (req, res) => {
    const body = req.body || {}
    const sets = []
    const params = []

    const push = (column, value, cast) => {
      params.push(value)
      sets.push(`${column} = $${params.length}${cast || ''}`)
    }

    if (body.name !== undefined) push('name', body.name)
    if (body.category !== undefined) push('category', body.category)
    if (body.emoji !== undefined) push('emoji', body.emoji)
    if (body.gradient !== undefined) push('gradient', body.gradient)
    if (body.image !== undefined) push('image', body.image || '')
    if (body.description !== undefined) push('description', body.description)
    if (body.available !== undefined) push('available', !!body.available)
    if (body.recipe !== undefined) push('recipe', JSON.stringify(body.recipe || []), '::jsonb')
    if (body.sold !== undefined) push('sold', Number(body.sold) || 0)

    if (!sets.length) return res.status(400).json({ message: '没有要更新的字段' })

    params.push(req.params.id, req.familyId)
    const dish = await one(
      `UPDATE dishes SET ${sets.join(', ')} WHERE id = $${params.length - 1} AND family_id = $${params.length} RETURNING ${FIELDS}`,
      params
    )
    if (!dish) return res.status(404).json({ message: '菜品不存在' })

    await logAction(req.familyId, req.member, '修改菜品', 'dish', dish.name, '')
    res.json({ dish: dishOut(dish) })
})
router.post('/:id', familyAdminRequired, updateDish)
router.patch('/:id', familyAdminRequired, updateDish)

// DELETE /api/dishes/:id  家庭超管
router.delete(
  '/:id',
  familyAdminRequired,
  wrap(async (req, res) => {
    const dish = await one(
      `DELETE FROM dishes WHERE id = $1 AND family_id = $2 RETURNING name`,
      [req.params.id, req.familyId]
    )
    if (!dish) return res.status(404).json({ message: '菜品不存在' })
    await logAction(req.familyId, req.member, '删除菜品', 'dish', dish.name, '')
    res.json({ changed: 1 })
  })
)

module.exports = router
