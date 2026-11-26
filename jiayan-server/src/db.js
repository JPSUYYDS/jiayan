const { Pool } = require('pg')

// 连接串优先级：DATABASE_URL > DB_* 分项变量 > 默认值
// 这样 .env 里只需维护一份 DB_PASSWORD，不用手写连接串里的密码
function buildConfig() {
  if (process.env.DATABASE_URL) {
    return { connectionString: process.env.DATABASE_URL }
  }

  const host = process.env.DB_HOST || process.env.PGHOST || '127.0.0.1'
  const port = Number(process.env.DB_PORT || process.env.PGPORT || 5432)
  const database = process.env.DB_NAME || process.env.PGDATABASE || 'jiayan'
  const user = process.env.DB_USER || process.env.PGUSER || 'postgres'
  const password = process.env.DB_PASSWORD || process.env.PGPASSWORD || ''

  return { host, port, database, user, password }
}

const pool = new Pool(buildConfig())

pool.on('error', (err) => {
  console.error('[db] 连接池异常:', err.message)
})

/** 执行查询，返回行数组 */
async function many(sql, params) {
  const res = await pool.query(sql, params)
  return res.rows
}

/** 执行查询，返回第一行或 null */
async function one(sql, params) {
  const res = await pool.query(sql, params)
  return res.rows[0] || null
}

/** 执行写入，返回受影响行数 */
async function run(sql, params) {
  const res = await pool.query(sql, params)
  return res.rowCount
}

/** 事务包裹，fn 内使用 client.query */
async function tx(fn) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

module.exports = { pool, many, one, run, tx }
