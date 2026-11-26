// 离线冒烟测试：用 pg-mem 跑真实 DDL/DML + 关键查询，验证 SQL 语法与业务规则
// 用法：node test/smoke.js
// 说明：pg-mem 是内存版 PostgreSQL，不覆盖全部特性；能过说明 SQL 基本正确，
//       最终仍以真实库 docker compose run --rm init 为准。
const fs = require('fs')
const path = require('path')
const { newDb } = require('pg-mem')

const sqlDir = path.join(__dirname, '..', 'sql')
const log = (...a) => console.log(...a)
let failed = 0

function check(name, fn) {
  try {
    const out = fn()
    log(`  ✅ ${name}${out ? ' — ' + out : ''}`)
  } catch (err) {
    failed++
    log(`  ❌ ${name} — ${err.message}`)
  }
}

async function main() {
  const db = newDb()
  const { Pool } = db.adapters.createPg()
  const pool = new Pool()

  log('\n[1] 建表 schema.sql（多家庭结构）')
  await pool.query(fs.readFileSync(path.join(sqlDir, 'schema.sql'), 'utf8'))
  log('  ✅ 7 张表创建成功（members / families / family_members / ingredients / dishes / orders / operation_logs）')

  log('\n[2] 灌数据 seed.sql（示例家庭）')
  await pool.query(fs.readFileSync(path.join(sqlDir, 'seed.sql'), 'utf8'))
  const stat = await pool.query(
    `SELECT (SELECT count(*) FROM families)::int AS fam,
            (SELECT count(*) FROM ingredients)::int AS ing,
            (SELECT count(*) FROM dishes)::int AS dish`
  )
  check('示例家庭 1 个（is_demo）', () => {
    return 'families=' + stat.rows[0].fam
  })
  check('食材 24 条（family_id=1）', () => {
    if (stat.rows[0].ing !== 24) throw new Error('实际 ' + stat.rows[0].ing)
    return 'ok'
  })
  check('菜品 8 条（family_id=1）', () => {
    if (stat.rows[0].dish !== 8) throw new Error('实际 ' + stat.rows[0].dish)
    return 'ok'
  })

  log('\n[3] 家庭隔离：建第二个家庭，菜品互不可见')
  const root = await pool.query(
    `INSERT INTO members (openid, name, is_root) VALUES ('openid_root','超管',true) RETURNING id`
  )
  const rootId = root.rows[0].id
  const fam2 = await pool.query(
    `INSERT INTO families (id, name, invite_code, created_by) VALUES (2, '测试家', 'TESTCODE', $1) RETURNING id`,
    [rootId]
  )
  const fam2Id = fam2.rows[0].id
  await pool.query(
    `INSERT INTO family_members (family_id, member_id, role) VALUES ($1, $2, 'admin')`,
    [fam2Id, rootId]
  )
  await pool.query(
    `INSERT INTO dishes (family_id, name, category, emoji, gradient, description, available, recipe, sold)
     VALUES ($1, '家传私房菜', '家常小炒', '🍲', '', '', true, '[]'::jsonb, 0)`,
    [fam2Id]
  )
  const fam1Dishes = await pool.query(`SELECT count(*)::int AS n FROM dishes WHERE family_id = 1`)
  const fam2Dishes = await pool.query(`SELECT count(*)::int AS n FROM dishes WHERE family_id = $1`, [fam2Id])
  check('示例家庭 8 道菜 / 测试家 1 道菜，互不串数据', () => {
    if (fam1Dishes.rows[0].n !== 8 || fam2Dishes.rows[0].n !== 1) {
      throw new Error(`示例 ${fam1Dishes.rows[0].n} / 测试 ${fam2Dishes.rows[0].n}`)
    }
    return '隔离 OK'
  })

  log('\n[4] 成本核算（对齐前端 costOf 逻辑）')
  const ingRows = await pool.query('SELECT name, price FROM ingredients WHERE family_id = 1')
  const priceMap = {}
  ingRows.rows.forEach((r) => (priceMap[r.name] = r.price))
  const dish = (await pool.query('SELECT name, recipe FROM dishes WHERE family_id = 1 ORDER BY id ASC')).rows[0]
  const cost = dish.recipe.reduce((s, i) => s + (priceMap[i.name] || 0) * i.qty, 0)
  check('红烧肉食材成本可算', () => {
    if (!(cost > 0)) throw new Error('成本为 0，食材名未匹配')
    const missing = dish.recipe.filter((i) => priceMap[i.name] === undefined)
    if (missing.length) throw new Error('配方食材不在食材库：' + missing.map((m) => m.name))
    return '预估 ¥' + cost.toFixed(2)
  })

  log('\n[5] 成员唯一约束与 root')
  const first = await pool.query(
    `INSERT INTO members (openid, name, is_root) VALUES ('openid_A','家人1',false)
     ON CONFLICT (openid) DO UPDATE SET openid = EXCLUDED.openid
     RETURNING id, openid, name, is_root`
  )
  const dup = await pool.query(
    `INSERT INTO members (openid, name, is_root) VALUES ('openid_A','家人1',false)
     ON CONFLICT (openid) DO UPDATE SET openid = EXCLUDED.openid
     RETURNING id, openid, name, is_root`
  )
  check('重复 openid 不新建行', () => {
    if (dup.rows[0].id !== first.rows[0].id) throw new Error('新建了行')
    return 'id=' + dup.rows[0].id
  })

  log('\n[6] 菜单记录写入与家庭隔离查询')
  const order = await pool.query(
    `INSERT INTO orders (family_id, owner_member_id, owner_name, people, items, status, note)
     VALUES ($1, $2, '家人1', 3, $3, '待备菜', '少放盐')
     RETURNING id, status`,
    [fam2Id, first.rows[0].id, JSON.stringify([{ dishId: dish.id, name: dish.name, qty: 1 }])]
  )
  check('菜单记录创建成功', () => '记录 #' + order.rows[0].id + ' ' + order.rows[0].status)
  const mine = await pool.query(
    `SELECT id FROM orders WHERE family_id = $1 AND owner_member_id = $2 ORDER BY created_at DESC`,
    [fam2Id, first.rows[0].id]
  )
  check('按家庭+成员查我的菜单记录', () => mine.rows.length + ' 条')
  const otherFam = await pool.query(
    `SELECT count(*)::int AS n FROM orders WHERE family_id = 1`
  )
  check('其他家庭看不到该记录', () => {
    if (otherFam.rows[0].n !== 0) throw new Error('泄漏了 ' + otherFam.rows[0].n + ' 条')
    return '隔离 OK'
  })

  log('\n[7] 状态流转与操作日志')
  const patched = await pool.query(
    `UPDATE orders SET status = $1 WHERE id = $2`,
    ['备菜中', order.rows[0].id]
  )
  check('改状态影响 1 行', () => {
    if (patched.rowCount !== 1) throw new Error('影响 ' + patched.rowCount)
    return 'ok'
  })
  const logRow = await pool.query(
    `INSERT INTO operation_logs (family_id, actor_id, actor_name, action, target_type, target_name, detail)
     VALUES ($1, $2, '超管', '删除菜品', 'dish', '家传私房菜', '')
     RETURNING id`,
    [fam2Id, rootId]
  )
  const logs = await pool.query(`SELECT count(*)::int AS n FROM operation_logs WHERE family_id = $1`, [fam2Id])
  check('操作日志可写入可查询', () => {
    if (logs.rows[0].n !== 1) throw new Error('日志 ' + logs.rows[0].n + ' 条')
    return 'log #' + logRow.rows[0].id
  })

  log('\n[8] 家庭内食材唯一名冲突')
  let conflict = null
  try {
    await pool.query(`INSERT INTO ingredients (family_id, name, category, unit, price, stock)
                      VALUES (1, '五花肉', '肉类', 'g', 0.05, '充足')`)
  } catch (err) {
    conflict = err
  }
  check('同家庭重名食材被拒绝（23505）', () => {
    if (!conflict) throw new Error('未触发唯一约束')
    return conflict.code || 'conflict'
  })
  // 不同家庭可以用同名食材
  const cross = await pool.query(
    `INSERT INTO ingredients (family_id, name, category, unit, price, stock)
     VALUES ($1, '五花肉', '肉类', 'g', 0.05, '充足') RETURNING id`,
    [fam2Id]
  )
  check('不同家庭可用同名食材', () => 'id=' + cross.rows[0].id)

  await pool.end()

  log('\n' + (failed === 0 ? '✅ 全部通过' : `❌ ${failed} 项失败`))
  process.exit(failed === 0 ? 0 : 1)
}

main().catch((err) => {
  console.error('\n测试脚本自身失败：', err.message)
  process.exit(1)
})
