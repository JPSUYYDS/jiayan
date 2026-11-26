// 一次性初始化：建表 + 灌初始数据
// 用法：npm run db:init
// 幂等：表已存在则跳过建表（不 DROP，避免清库），seed 用 ON CONFLICT 去重
require('dotenv').config()

const fs = require('fs')
const path = require('path')
const { pool } = require('../src/db')

// schema.sql 里带 DROP TABLE IF EXISTS，直接整文件执行会清空已有数据。
// 这里拆成「建表」与「灌数据」两步：只在表不存在时才建表。
const CREATE_MARKER = 'CREATE TABLE'
const DROP_RE = /^\s*DROP TABLE[^;]*;\s*$/gm

async function main() {
  const sqlDir = path.join(__dirname, '..', 'sql')

  // 1. 检测表是否已存在
  const { rows } = await pool.query(
    `SELECT to_regclass('public.members') AS members,
            to_regclass('public.ingredients') AS ingredients,
            to_regclass('public.dishes') AS dishes,
            to_regclass('public.orders') AS orders`
  )
  const r = rows[0]
  const tablesExist = !!(r.members && r.ingredients && r.dishes && r.orders)

  if (!tablesExist) {
    // 首次：执行 schema.sql（含 DROP，因为是空库/新库，安全）
    const schema = fs.readFileSync(path.join(sqlDir, 'schema.sql'), 'utf8')
    process.stdout.write('建表 … ')
    await pool.query(schema)
    console.log('OK')
  } else {
    console.log('表已存在，跳过建表（不重复 DROP，保护数据）')
  }

  // 2. 灌初始数据（seed 用 ON CONFLICT，重复执行不会重复插入）
  const seed = fs.readFileSync(path.join(sqlDir, 'seed.sql'), 'utf8')
  process.stdout.write('灌初始数据 … ')
  await pool.query(seed)
  console.log('OK')

  const counts = await pool.query(
    `SELECT (SELECT count(*) FROM ingredients)::int AS ingredients,
            (SELECT count(*) FROM dishes)::int AS dishes,
            (SELECT count(*) FROM members)::int AS members`
  )
  console.log('完成：', counts.rows[0])
  console.log('下一步：启动服务，再用小程序登录（第一个登录者成为超级管理员）')
}

async function run() {
  const client = await pool.connect()
  try {
    await main()
  } finally {
    client.release()
    await pool.end()
  }
}

run().catch((err) => {
  console.error('初始化失败：', err.message)
  process.exit(1)
})
