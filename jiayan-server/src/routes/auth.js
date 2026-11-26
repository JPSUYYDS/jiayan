const express = require('express')
const { one } = require('../db')
const { signToken, authRequired, wxCode2Session, wrap, MEMBER_FIELDS } = require('../auth')
const { memberOut } = require('../format')

const router = express.Router()

// POST /api/auth/login  { code }
// 微信一键登录：code → openid → 查/建成员 → 发 JWT
// 第一位注册的成员自动成为平台超级管理员（is_root）
router.post(
  '/login',
  wrap(async (req, res) => {
    const { code } = req.body || {}
    if (!code) return res.status(400).json({ message: '缺少登录 code' })

    const openid = await wxCode2Session(code)

    let member = await one(`SELECT ${MEMBER_FIELDS} FROM members WHERE openid = $1`, [openid])

    if (!member) {
      const stat = await one('SELECT count(*)::int AS n FROM members')
      const total = stat ? stat.n : 0
      const isFirst = total === 0
      const isRoot = isFirst && process.env.FIRST_USER_IS_ADMIN !== 'false'
      const name = isFirst ? '超管' : `家人${total}`

      // 并发同一 openid 同时首次登录时，靠 ON CONFLICT 保证只建一行
      member = await one(
        `INSERT INTO members (openid, name, is_root)
         VALUES ($1, $2, $3)
         ON CONFLICT (openid) DO UPDATE SET openid = EXCLUDED.openid
         RETURNING ${MEMBER_FIELDS}`,
        [openid, name, isRoot]
      )
    }

    res.json({ token: signToken(member), member: memberOut(member) })
  })
)

// GET /api/auth/me
router.get(
  '/me',
  authRequired,
  wrap(async (req, res) => {
    res.json({ member: memberOut(req.member) })
  })
)

// POST /api/auth/logout —— 无状态 JWT，客户端丢弃 token 即可
router.post('/logout', authRequired, (req, res) => {
  res.json({ ok: true })
})

// POST/PATCH /api/auth/me  { name?, avatar? }  改昵称/头像（只改自己）
// avatar 传服务端相对路径（/uploads/xx.jpg），空串表示清除头像
// 注意：微信 wx.request 不支持 PATCH，客户端走 POST；PATCH 保留兼容
const updateMeHandler = wrap(async (req, res) => {
  const body = req.body || {}
  const name = body.name === undefined ? undefined : String(body.name || '').trim()
  const avatar = body.avatar === undefined ? undefined : String(body.avatar || '').trim()

  if (name !== undefined && (!name || name.length > 20)) {
    return res.status(400).json({ message: '昵称需为 1-20 个字' })
  }
  if (avatar !== undefined && avatar && !/^\/uploads\/[A-Za-z0-9._-]+$/.test(avatar)) {
    return res.status(400).json({ message: '头像地址不合法' })
  }
  if (name === undefined && avatar === undefined) {
    return res.status(400).json({ message: '没有要修改的内容' })
  }

  const member = await one(
    `UPDATE members SET
       name = COALESCE($1, name),
       avatar = COALESCE($2, avatar)
     WHERE id = $3
     RETURNING ${MEMBER_FIELDS}`,
    [name === undefined ? null : name, avatar === undefined ? null : avatar, req.member.id]
  )
  res.json({ member: memberOut(member) })
})
router.post('/me', authRequired, updateMeHandler)
router.patch('/me', authRequired, updateMeHandler)

module.exports = router
