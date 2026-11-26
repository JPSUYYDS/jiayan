const express = require('express')
const { many, one, run, tx } = require('../db')
const {
  authRequired,
  familyRequired,
  rootRequired,
  familyAdminRequired,
  assertNotRoot,
  logAction,
  genInviteCode,
  wrap,
} = require('../auth')

const router = express.Router()

const FAMILY_FIELDS = 'id, name, invite_code, created_by, is_demo, created_at'

// GET /api/families  我加入的家庭（含我在该家庭的角色）
router.get(
  '/',
  authRequired,
  wrap(async (req, res) => {
    const families = await many(
      `SELECT f.id, f.name, f.invite_code, f.is_demo, f.created_at, fm.role
       FROM family_members fm
       JOIN families f ON f.id = fm.family_id
       WHERE fm.member_id = $1
       ORDER BY f.created_at ASC`,
      [req.member.id]
    )
    res.json({
      families: families.map((f) => ({
        id: Number(f.id),
        name: f.name,
        invite_code: req.member.is_root || f.role === 'admin' ? f.invite_code : '',
        is_demo: !!f.is_demo,
        role: f.role,
        created_at: f.created_at,
      })),
    })
  })
)

// GET /api/families/all  平台超管：所有家庭（含成员数）
router.get(
  '/all',
  authRequired,
  rootRequired,
  wrap(async (req, res) => {
    const families = await many(
      `SELECT f.id, f.name, f.invite_code, f.is_demo, f.created_at, f.created_by,
              (SELECT count(*)::int FROM family_members fm WHERE fm.family_id = f.id) AS member_count,
              (SELECT count(*)::int FROM dishes d WHERE d.family_id = f.id) AS dish_count
       FROM families f
       ORDER BY f.created_at ASC`
    )
    res.json({
      families: families.map((f) => ({
        id: Number(f.id),
        name: f.name,
        invite_code: f.invite_code,
        is_demo: !!f.is_demo,
        member_count: Number(f.member_count),
        dish_count: Number(f.dish_count),
        created_by: f.created_by ? Number(f.created_by) : null,
        created_at: f.created_at,
      })),
    })
  })
)

// POST /api/families  { name }  创建家庭，创建者自动成为该家庭超管
router.post(
  '/',
  authRequired,
  wrap(async (req, res) => {
    const name = String((req.body && req.body.name) || '').trim()
    if (!name || name.length > 20) {
      return res.status(400).json({ message: '家庭名需为 1-20 个字' })
    }

    const family = await tx(async (client) => {
      // 邀请码冲突时重试几次
      let fam = null
      for (let i = 0; i < 5 && !fam; i++) {
        try {
          fam = await client.query(
            `INSERT INTO families (name, invite_code, created_by) VALUES ($1, $2, $3)
             RETURNING ${FAMILY_FIELDS}`,
            [name, genInviteCode(), req.member.id]
          )
        } catch (err) {
          if (err.code !== '23505') throw err // 唯一冲突则换码重试
        }
      }
      if (!fam) throw new Error('邀请码生成失败，请重试')

      await client.query(
        `INSERT INTO family_members (family_id, member_id, role) VALUES ($1, $2, 'admin')`,
        [fam.rows[0].id, req.member.id]
      )
      return fam.rows[0]
    })

    await logAction(family.id, req.member, '创建家庭', 'family', name, '')
    res.status(201).json({
      family: {
        id: Number(family.id),
        name: family.name,
        invite_code: family.invite_code,
        is_demo: !!family.is_demo,
        role: 'admin',
        created_at: family.created_at,
      },
    })
  })
)

// POST /api/families/join  { invite_code }  凭邀请码加入，普通成员身份
router.post(
  '/join',
  authRequired,
  wrap(async (req, res) => {
    const code = String((req.body && req.body.invite_code) || '').trim().toUpperCase()
    if (!code) return res.status(400).json({ message: '请输入邀请码' })

    const family = await one(`SELECT ${FAMILY_FIELDS} FROM families WHERE invite_code = $1`, [code])
    if (!family) return res.status(404).json({ message: '邀请码无效' })

    const exists = await one(
      'SELECT id FROM family_members WHERE family_id = $1 AND member_id = $2',
      [family.id, req.member.id]
    )
    if (exists) return res.status(409).json({ message: '你已经在这个家庭里了' })

    await run(
      `INSERT INTO family_members (family_id, member_id, role) VALUES ($1, $2, 'member')`,
      [family.id, req.member.id]
    )
    await logAction(family.id, req.member, '加入家庭', 'family', family.name, '')
    res.json({
      family: {
        id: Number(family.id),
        name: family.name,
        is_demo: !!family.is_demo,
        role: 'member',
        created_at: family.created_at,
      },
    })
  })
)

// POST /api/families/:id/leave  成员本人退出家庭
// 规则：家庭唯一超管不可退（避免家庭无人管理），需先由平台超管转让角色
router.post(
  '/:id/leave',
  authRequired,
  wrap(async (req, res) => {
    const fid = Number(req.params.id)
    const family = await one('SELECT id, name, is_demo FROM families WHERE id = $1', [fid])
    if (!family) return res.status(404).json({ message: '家庭不存在' })

    const fm = await one(
      'SELECT id, role FROM family_members WHERE family_id = $1 AND member_id = $2',
      [fid, req.member.id]
    )
    if (!fm) return res.status(404).json({ message: '你还不在这个家庭里' })

    if (fm.role === 'admin') {
      const adminCount = await one(
        `SELECT count(*)::int AS n FROM family_members WHERE family_id = $1 AND role = 'admin'`,
        [fid]
      )
      if (adminCount && adminCount.n <= 1) {
        return res.status(400).json({
          message: '你是这个家庭唯一的超级管理员，请先让平台超级管理员把其他人设为超管后再退出',
        })
      }
    }

    await run('DELETE FROM family_members WHERE id = $1', [fm.id])
    await logAction(fid, req.member, '退出家庭', 'family', family.name, '')
    res.json({ ok: true })
  })
)

// GET /api/families/:id/members  家庭成员列表（成员可看，管理员多看 openid 无必要，略）
router.get(
  '/:id/members',
  authRequired,
  wrap(async (req, res) => {
    const fid = Number(req.params.id)
    const me = await one(
      'SELECT role FROM family_members WHERE family_id = $1 AND member_id = $2',
      [fid, req.member.id]
    )
    if (!me && !req.member.is_root) {
      return res.status(403).json({ message: '你还不在这个家庭里' })
    }

    const rows = await many(
      `SELECT m.id, m.name, m.avatar, m.is_root, m.created_at,
              fm.role AS family_role, fm.created_at AS joined_at
       FROM family_members fm
       JOIN members m ON m.id = fm.member_id
       WHERE fm.family_id = $1
       ORDER BY fm.role DESC, fm.created_at ASC`,
      [fid]
    )
    res.json({
      members: rows.map((m) => ({
        id: Number(m.id),
        name: m.name,
        avatar: m.avatar,
        is_root: !!m.is_root,
        family_role: m.family_role,
        created_at: m.created_at,
        joined_at: m.joined_at,
      })),
    })
  })
)

// POST/PATCH /api/families/:id/members/:mid  { role }  仅平台超管：指定/调整家庭角色
//（wx.request 不支持 PATCH，客户端走 POST）
const setMemberRole = wrap(async (req, res) => {
    const role = String((req.body && req.body.role) || '')
    if (role !== 'admin' && role !== 'member') {
      return res.status(400).json({ message: '角色只能是 admin 或 member' })
    }

    const target = await one('SELECT id, name, is_root FROM members WHERE id = $1', [req.params.mid])
    if (!target) return res.status(404).json({ message: '成员不存在' })
    assertNotRoot(target) // root 本人角色不可被动改

    const fm = await one(
      'SELECT id FROM family_members WHERE family_id = $1 AND member_id = $2',
      [req.familyId, target.id]
    )
    if (!fm) return res.status(404).json({ message: '该成员不在这个家庭里' })

    await run('UPDATE family_members SET role = $1 WHERE id = $2', [role, fm.id])
    await logAction(
      req.familyId, req.member, role === 'admin' ? '设为家庭超管' : '取消家庭超管',
      'member', target.name, ''
    )
    res.json({ ok: true })
})
router.post('/:id/members/:mid', authRequired, familyRequired, rootRequired, setMemberRole)
router.patch('/:id/members/:mid', authRequired, familyRequired, rootRequired, setMemberRole)

// DELETE /api/families/:id/members/:mid  移出成员
//   家庭超管：只能移除普通成员；平台超管：可移除任何人（root 本人除外）
router.delete(
  '/:id/members/:mid',
  authRequired,
  familyRequired,
  familyAdminRequired,
  wrap(async (req, res) => {
    const target = await one('SELECT id, name, is_root FROM members WHERE id = $1', [req.params.mid])
    if (!target) return res.status(404).json({ message: '成员不存在' })
    assertNotRoot(target) // root 不可被移出

    if (Number(req.params.mid) === Number(req.member.id)) {
      return res.status(400).json({ message: '不能移除自己，可退出登录后由他人处理' })
    }

    const fm = await one(
      'SELECT id, role FROM family_members WHERE family_id = $1 AND member_id = $2',
      [req.familyId, target.id]
    )
    if (!fm) return res.status(404).json({ message: '该成员不在这个家庭里' })

    // 家庭超管（非 root）不能动其他管理员
    if (!req.member.is_root && fm.role === 'admin') {
      return res.status(403).json({ message: '家庭超管不能移除其他管理员，只有平台超级管理员可以' })
    }

    await run('DELETE FROM family_members WHERE id = $1', [fm.id])
    await logAction(req.familyId, req.member, '移出成员', 'member', target.name, '')
    res.json({ ok: true })
  })
)

// POST /api/families/:id/invite  重新生成邀请码（家庭超管）
router.post(
  '/:id/invite',
  authRequired,
  familyRequired,
  familyAdminRequired,
  wrap(async (req, res) => {
    const family = await one(`SELECT ${FAMILY_FIELDS} FROM families WHERE id = $1`, [req.familyId])
    if (family.is_demo) return res.status(400).json({ message: '示例家庭不支持邀请' })

    let code = null
    for (let i = 0; i < 5 && !code; i++) {
      const candidate = genInviteCode()
      const dup = await one('SELECT id FROM families WHERE invite_code = $1', [candidate])
      if (!dup) code = candidate
    }
    if (!code) throw new Error('邀请码生成失败，请重试')

    await run('UPDATE families SET invite_code = $1 WHERE id = $2', [code, req.familyId])
    await logAction(req.familyId, req.member, '重置邀请码', 'family', req.familyName, '')
    res.json({ invite_code: code })
  })
)

// GET /api/families/:id/logs  操作日志（家庭超管看本家庭；平台超管可看任意家庭）
router.get(
  '/:id/logs',
  authRequired,
  familyRequired,
  familyAdminRequired,
  wrap(async (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 100, 200)
    const rows = await many(
      `SELECT id, actor_name, action, target_type, target_name, detail, created_at
       FROM operation_logs WHERE family_id = $1
       ORDER BY created_at DESC LIMIT $2`,
      [req.familyId, limit]
    )
    res.json({
      logs: rows.map((r) => ({
        id: Number(r.id),
        actor_name: r.actor_name,
        action: r.action,
        target_type: r.target_type,
        target_name: r.target_name,
        detail: r.detail,
        created_at: r.created_at,
      })),
    })
  })
)

// DELETE /api/families/:id  平台超管：删除整个家庭（级联清数据）
router.delete(
  '/:id',
  authRequired,
  rootRequired,
  wrap(async (req, res) => {
    const family = await one(`SELECT ${FAMILY_FIELDS} FROM families WHERE id = $1`, [req.params.id])
    if (!family) return res.status(404).json({ message: '家庭不存在' })
    if (family.is_demo) return res.status(400).json({ message: '示例家庭不可删除' })

    await run('DELETE FROM families WHERE id = $1', [family.id])
    await logAction(null, req.member, '删除家庭', 'family', family.name, '')
    res.json({ ok: true })
  })
)

module.exports = router
