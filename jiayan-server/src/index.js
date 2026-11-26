// 配置文件通过 -v /data/jiayan/.env:/app/.env 挂载进容器，显式指定路径读它
require('dotenv').config({ path: '/app/.env' })

const path = require('path')
const express = require('express')
const { many, one } = require('./db')
const { dishOut, ingredientOut } = require('./format')
const { pool } = require('./db')

const app = express()
app.disable('x-powered-by')
app.set('trust proxy', 1)

app.use(express.json({ limit: '1mb' }))

// 请求日志：只记方法、路径、状态、耗时，不记 body（避免泄露 token）
app.use((req, res, next) => {
  const startedAt = Date.now()
  res.on('finish', () => {
    console.log(
      `${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - startedAt}ms`
    )
  })
  next()
})

// 健康检查：部署后先 curl 这个确认服务活着
app.get('/api/health', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT 1 AS ok')
    res.json({ ok: rows[0].ok === 1, uptime: Math.round(process.uptime()) })
  } catch (err) {
    res.status(500).json({ ok: false, message: '数据库连接失败：' + err.message })
  }
})

// ---------- 公开接口（游客可访问，无需登录） ----------
// 示例家庭（is_demo=true）的菜单：满足"游客可先浏览功能服务"的审核要求，
// 真实家庭数据全部走下面的鉴权接口，家庭之间互相隔离。
const SAMPLE_FIELDS = `id, name, category, emoji, gradient, image,
                       description, available, recipe, sold, created_at`

app.get('/api/sample/dishes', async (req, res, next) => {
  try {
    const demo = await one('SELECT id FROM families WHERE is_demo = true LIMIT 1')
    if (!demo) return res.json({ dishes: [], is_sample: true })
    const dishes = await many(
      `SELECT ${SAMPLE_FIELDS} FROM dishes WHERE family_id = $1 AND available = true ORDER BY created_at ASC, id ASC`,
      [demo.id]
    )
    res.json({ dishes: dishes.map(dishOut), is_sample: true })
  } catch (err) {
    next(err)
  }
})

app.get('/api/sample/ingredients', async (req, res, next) => {
  try {
    const demo = await one('SELECT id FROM families WHERE is_demo = true LIMIT 1')
    if (!demo) return res.json({ ingredients: [], is_sample: true })
    const ingredients = await many(
      `SELECT id, family_id, name, category, unit, price, stock, created_at
       FROM ingredients WHERE family_id = $1 ORDER BY category ASC, name ASC`,
      [demo.id]
    )
    res.json({ ingredients: ingredients.map(ingredientOut), is_sample: true })
  } catch (err) {
    next(err)
  }
})

// ---------- 鉴权接口 ----------
app.use('/api/auth', require('./routes/auth'))
app.use('/api/families', require('./routes/families'))
app.use('/api/dishes', require('./routes/dishes'))
app.use('/api/ingredients', require('./routes/ingredients'))
app.use('/api/orders', require('./routes/orders'))
app.use('/api/upload', require('./routes/upload'))

// 上传的菜品图片（公开只读；nginx/Caddy 需把 /uploads 一并反代）
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, '../uploads')
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d', immutable: true }))

app.use((req, res) => {
  res.status(404).json({ message: '接口不存在' })
})

// 统一错误处理：pg 的常见错误码翻译成人话
app.use((err, req, res, next) => {
  const status = err.status || 500
  let message = err.message || '服务器内部错误'

  if (err.code === '23505') message = '该记录已存在'
  else if (err.code === '23503') message = '关联数据不存在'
  else if (err.code === '23514') message = '数据不符合约束'
  else if (err.code === 'ECONNREFUSED') message = '数据库未启动或连接被拒绝'
  else if (err.code === 'LIMIT_FILE_SIZE') message = '图片超过 5MB 限制'
  else if (err.message && err.message.indexOf('仅支持') === 0) message = err.message

  if (status >= 500) console.error('[error]', err)

  res.status(status).json({ message })
})

const port = Number(process.env.PORT || 6532)
app.listen(port, () => {
  console.log(`[家宴] 服务已启动 → http://127.0.0.1:${port}`)
  console.log(`[家宴] 健康检查 → http://127.0.0.1:${port}/api/health`)
})
