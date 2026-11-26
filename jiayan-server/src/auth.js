const jwt = require('jsonwebtoken')
const { one, run } = require('./db')

const SECRET = process.env.JWT_SECRET
const EXPIRES_IN = process.env.JWT_EXPIRES_IN || '30d'

if (!SECRET || SECRET.length < 16) {
  console.error('[auth] JWT_SECRET 未配置或过短，请检查 .env')
  process.exit(1)
}

function signToken(member) {
  return jwt.sign({ mid: member.id }, SECRET, { expiresIn: EXPIRES_IN })
}

function readToken(req) {
  const header = req.headers.authorization || ''
  if (header.startsWith('Bearer ')) return header.slice(7).trim()
  return ''
}

const MEMBER_FIELDS = 'id, openid, name, avatar, is_root, created_at'

async function loadMember(id) {
  return one(`SELECT ${MEMBER_FIELDS} FROM members WHERE id = $1`, [id])
}

/** 必须登录：解析 token → 查库拿最新 member（角色变更即时生效） */
async function authRequired(req, res, next) {
  const token = readToken(req)
  if (!token) return res.status(401).json({ message: '未登录' })

  let payload
  try {
    payload = jwt.verify(token, SECRET)
  } catch (err) {
    const expired = err.name === 'TokenExpiredError'
    return res.status(401).json({ message: expired ? '登录已过期，请重新进入' : '登录状态无效' })
  }

  const member = await loadMember(payload.mid)
  if (!member) return res.status(401).json({ message: '账号不存在，请重新进入' })

  req.member = member
  next()
}

/**
 * 家庭上下文：从 X-Family-Id 头（或 ?family_id=）取目标家庭，
 * 校验请求者是该家庭成员；平台超管（is_root）可访问任意家庭，权限等同家庭超管。
 */
async function familyRequired(req, res, next) {
  const fid = Number(req.headers['x-family-id'] || req.query.family_id || 0)
  if (!fid) return res.status(400).json({ message: '缺少家庭上下文，请先选择家庭' })

  const family = await one('SELECT id, name, is_demo FROM families WHERE id = $1', [fid])
  if (!family) return res.status(404).json({ message: '家庭不存在' })

  if (req.member.is_root) {
    req.familyId = fid
    req.familyRole = 'admin'
    req.familyName = family.name
    return next()
  }

  const fm = await one(
    'SELECT role FROM family_members WHERE family_id = $1 AND member_id = $2',
    [fid, req.member.id]
  )
  if (!fm) return res.status(403).json({ message: '你还不在这个家庭里' })

  req.familyId = fid
  req.familyRole = fm.role
  req.familyName = family.name
  next()
}

/** 必须是平台超级管理员 */
function rootRequired(req, res, next) {
  if (!req.member || !req.member.is_root) {
    return res.status(403).json({ message: '只有平台超级管理员能执行该操作' })
  }
  next()
}

/** 必须是家庭超管（家庭内 admin 角色；平台超管天然满足） */
function familyAdminRequired(req, res, next) {
  if (req.familyRole !== 'admin') {
    return res.status(403).json({ message: '只有家庭超级管理员能执行该操作' })
  }
  next()
}

/** 平台超管账号受保护：任何人都不能改/删 root 本人 */
function assertNotRoot(targetMember) {
  if (targetMember && targetMember.is_root) {
    const err = new Error('平台超级管理员账号不可被操作')
    err.status = 403
    throw err
  }
}

/** 操作日志：记录敏感操作 */
async function logAction(familyId, actor, action, targetType, targetName, detail) {
  try {
    await run(
      `INSERT INTO operation_logs (family_id, actor_id, actor_name, action, target_type, target_name, detail)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        familyId || null,
        actor ? actor.id : null,
        actor ? actor.name : '',
        action,
        targetType || '',
        targetName || '',
        detail || '',
      ]
    )
  } catch (err) {
    console.error('[log] 写操作日志失败:', err.message)
  }
}

/** 邀请码：8 位大写字母数字（去掉易混淆的 0/O/1/I） */
function genInviteCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let code = ''
  for (let i = 0; i < 8; i++) code += chars[Math.floor(Math.random() * chars.length)]
  return code
}

/** 微信 code 换 openid */
async function wxCode2Session(code) {
  const appid = process.env.WX_APPID
  const secret = process.env.WX_SECRET
  if (!appid || !secret) {
    const err = new Error('服务端未配置 WX_APPID / WX_SECRET')
    err.status = 500
    throw err
  }

  const url =
    'https://api.weixin.qq.com/sns/jscode2session' +
    `?appid=${encodeURIComponent(appid)}` +
    `&secret=${encodeURIComponent(secret)}` +
    `&js_code=${encodeURIComponent(code)}` +
    '&grant_type=authorization_code'

  const resp = await fetch(url)
  const data = await resp.json()

  if (data.errcode) {
    const err = new Error(`微信登录失败：${data.errmsg || data.errcode}`)
    err.status = 401
    err.code = data.errcode
    throw err
  }
  if (!data.openid) {
    const err = new Error('微信未返回 openid')
    err.status = 401
    throw err
  }
  return data.openid
}

/** 异步路由的错误兜底，避免 unhandled rejection */
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)

module.exports = {
  signToken,
  authRequired,
  familyRequired,
  rootRequired,
  familyAdminRequired,
  assertNotRoot,
  logAction,
  genInviteCode,
  wxCode2Session,
  wrap,
  MEMBER_FIELDS,
}
