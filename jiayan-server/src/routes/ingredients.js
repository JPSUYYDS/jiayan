const express = require('express')
const { many, one } = require('../db')
const { authRequired, familyRequired, familyAdminRequired, logAction, wrap } = require('../auth')
const { ingredientOut } = require('../format')

const router = express.Router()

const FIELDS = `id, family_id, name, category, unit, price, stock, created_at`

router.use(authRequired, familyRequired)

// GET /api/ingredients  当前家庭的食材库
router.get(
  '/',
  wrap(async (req, res) => {
    res.json({
      ingredients: (
        await many(
          `SELECT ${FIELDS} FROM ingredients WHERE family_id = $1 ORDER BY category ASC, name ASC`,
          [req.familyId]
        )
      ).map(ingredientOut),
    })
  })
)

// POST /api/ingredients  家庭超管
router.post(
  '/',
  familyAdminRequired,
  wrap(async (req, res) => {
    const body = req.body || {}
    const name = String(body.name || '').trim()
    if (!name) return res.status(400).json({ message: '食材名不能为空' })

    const exists = await one(
      'SELECT id FROM ingredients WHERE family_id = $1 AND name = $2',
      [req.familyId, name]
    )
    if (exists) return res.status(409).json({ message: '该食材已存在' })

    const item = await one(
      `INSERT INTO ingredients (family_id, name, category, unit, price, stock)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING ${FIELDS}`,
      [
        req.familyId,
        name,
        body.category || '其他',
        body.unit || 'g',
        Number(body.price) || 0,
        body.stock || '充足',
      ]
    )
    await logAction(
      req.familyId, req.member, '新增食材', 'ingredient',
      name, `${body.unit || 'g'} 单价 ¥${item.price}`
    )
    res.status(201).json({ item: ingredientOut(item) })
  })
)

// POST/PATCH /api/ingredients/:id  家庭超管（wx.request 不支持 PATCH，客户端走 POST）
const updateIngredient = wrap(async (req, res) => {
    const body = req.body || {}
    const sets = []
    const params = []

    const push = (column, value) => {
      params.push(value)
      sets.push(`${column} = $${params.length}`)
    }

    if (body.name !== undefined) push('name', String(body.name).trim())
    if (body.category !== undefined) push('category', body.category)
    if (body.unit !== undefined) push('unit', body.unit)
    if (body.price !== undefined) push('price', Number(body.price) || 0)
    if (body.stock !== undefined) push('stock', body.stock)

    if (!sets.length) return res.status(400).json({ message: '没有要更新的字段' })

    params.push(req.params.id, req.familyId)
    const item = await one(
      `UPDATE ingredients SET ${sets.join(', ')} WHERE id = $${params.length - 1} AND family_id = $${params.length} RETURNING ${FIELDS}`,
      params
    )
    if (!item) return res.status(404).json({ message: '食材不存在' })
    await logAction(req.familyId, req.member, '修改食材', 'ingredient', item.name, '')
    res.json({ item: ingredientOut(item) })
})
router.post('/:id', familyAdminRequired, updateIngredient)
router.patch('/:id', familyAdminRequired, updateIngredient)

// DELETE /api/ingredients/:id  家庭超管
router.delete(
  '/:id',
  familyAdminRequired,
  wrap(async (req, res) => {
    const item = await one(
      `DELETE FROM ingredients WHERE id = $1 AND family_id = $2 RETURNING name`,
      [req.params.id, req.familyId]
    )
    if (!item) return res.status(404).json({ message: '食材不存在' })
    await logAction(req.familyId, req.member, '删除食材', 'ingredient', item.name, '')
    res.json({ changed: 1 })
  })
)

module.exports = router
