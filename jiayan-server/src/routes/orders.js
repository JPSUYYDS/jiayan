const express = require('express')
const { many, one, run } = require('../db')
const { authRequired, familyRequired, familyAdminRequired, logAction, wrap } = require('../auth')
const { orderOut } = require('../format')

const router = express.Router()

const FIELDS = `id, family_id, owner_member_id, owner_name, people, items,
                status, note, created_at`

// POST /api/orders  保存菜单记录（当前家庭成员）
router.post(
  '/',
  authRequired,
  familyRequired,
  wrap(async (req, res) => {
    const body = req.body || {}
    const items = Array.isArray(body.items) ? body.items : []
    if (!items.length) return res.status(400).json({ message: '菜单里没有菜品' })
    const note = String(body.note || '').slice(0, 60)

    const order = await one(
      `INSERT INTO orders (family_id, owner_member_id, owner_name, people, items, status, note)
       VALUES ($1, $2, $3, $4, $5, '待备菜', $6)
       RETURNING ${FIELDS}`,
      [
        req.familyId,
        req.member.id,
        req.member.name,
        Math.max(1, Number(body.people) || 1),
        JSON.stringify(items),
        note,
      ]
    )
    await logAction(
      req.familyId, req.member, '保存菜单', 'order',
      `${req.member.name} 的菜单记录`, `${items.length} 个菜品 · ${Math.max(1, Number(body.people) || 1)} 人`
    )
    res.status(201).json({ order: orderOut(order) })
  })
)

// GET /api/orders/mine  我在当前家庭的菜单记录
router.get(
  '/mine',
  authRequired,
  familyRequired,
  wrap(async (req, res) => {
    const rows = await many(
      `SELECT ${FIELDS} FROM orders WHERE family_id = $1 AND owner_member_id = $2 ORDER BY created_at DESC`,
      [req.familyId, req.member.id]
    )
    res.json({ orders: rows.map(orderOut) })
  })
)

// GET /api/orders  当前家庭全部菜单记录（家庭超管）
router.get(
  '/',
  authRequired,
  familyRequired,
  familyAdminRequired,
  wrap(async (req, res) => {
    const rows = await many(
      `SELECT ${FIELDS} FROM orders WHERE family_id = $1 ORDER BY created_at DESC LIMIT 60`,
      [req.familyId]
    )
    res.json({ orders: rows.map(orderOut) })
  })
)

// GET /api/orders/:id  本人或家庭超管
router.get(
  '/:id',
  authRequired,
  familyRequired,
  wrap(async (req, res) => {
    const order = await one(
      `SELECT ${FIELDS} FROM orders WHERE id = $1 AND family_id = $2`,
      [req.params.id, req.familyId]
    )
    if (!order) return res.status(404).json({ message: '记录不存在' })
    if (Number(order.owner_member_id) !== Number(req.member.id) && req.familyRole !== 'admin') {
      return res.status(403).json({ message: '无权查看该记录' })
    }
    res.json({ order: orderOut(order) })
  })
)

// POST/PATCH /api/orders/:id  改状态/备注；本人或家庭超管
//（wx.request 不支持 PATCH，客户端走 POST）
const updateOrder = wrap(async (req, res) => {
    const order = await one(
      'SELECT id, owner_member_id, owner_name, status FROM orders WHERE id = $1 AND family_id = $2',
      [req.params.id, req.familyId]
    )
    if (!order) return res.status(404).json({ message: '记录不存在' })

    const isOwner = Number(order.owner_member_id) === Number(req.member.id)
    const isAdmin = req.familyRole === 'admin'
    if (!isOwner && !isAdmin) return res.status(403).json({ message: '无权修改该记录' })

    const body = req.body || {}
    const sets = []
    const params = []

    const push = (column, value, cast) => {
      params.push(value)
      sets.push(`${column} = $${params.length}${cast || ''}`)
    }

    // 只有家庭超管能改状态和人数；本人只能改备注
    if (body.status !== undefined) {
      if (!isAdmin) return res.status(403).json({ message: '只有管理员能改状态' })
      push('status', body.status)
    }
    if (body.people !== undefined && isAdmin) push('people', Math.max(1, Number(body.people) || 1))
    if (body.items !== undefined && isAdmin) push('items', JSON.stringify(body.items), '::jsonb')
    if (body.note !== undefined) push('note', String(body.note).slice(0, 60))

    if (!sets.length) return res.status(400).json({ message: '没有要更新的字段' })

    params.push(req.params.id)
    const changed = await run(
      `UPDATE orders SET ${sets.join(', ')} WHERE id = $${params.length}`,
      params
    )
    if (body.status !== undefined && isAdmin && body.status !== order.status) {
      await logAction(
        req.familyId, req.member, '更新菜单状态', 'order',
        `${order.owner_name} 的菜单记录`, `${order.status} → ${body.status}`
      )
    }
    res.json({ changed })
})
router.post('/:id', authRequired, familyRequired, updateOrder)
router.patch('/:id', authRequired, familyRequired, updateOrder)

module.exports = router
