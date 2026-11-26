#!/bin/sh
# 容器内一次性初始化脚本：新建 jiayan 库 + 建表 + 灌种子数据
# 幂等：库/表已存在则跳过，seed 用 ON CONFLICT 去重，不会清数据
#
# 配置从挂载进来的 /app/.env 读取（与 app 共用同一份配置）
#   DB_HOST / DB_PORT —— 现有 PostgreSQL 容器地址（默认 db:5432）
#   DB_NAME           —— 要新建的库名（默认 jiayan）
#   DB_USER           —— 现有库的管理账号（默认 postgres，需有 CREATEDB 权限）
#   DB_PASSWORD       —— 该账号密码
set -e

# 加载挂载进来的 .env（兼容 KEY=VALUE 格式，跳过注释和空行）
if [ -f /app/.env ]; then
  set -a
  . /app/.env
  set +a
fi

DB_HOST="${DB_HOST:-db}"
DB_PORT="${DB_PORT:-5432}"
DB_NAME="${DB_NAME:-jiayan}"
DB_USER="${DB_USER:-postgres}"
export PGPASSWORD="${DB_PASSWORD}"

echo "▶ 连接现有 PostgreSQL ${DB_HOST}:${DB_PORT}（用户 ${DB_USER}）"
until pg_isready -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" >/dev/null 2>&1; do
  sleep 1
done
echo "  ✓ 数据库实例已就绪"

# 1. 新建独立库（不存在才建）
DB_EXISTS=$(psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d postgres -tAc \
  "SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'")
if [ "$DB_EXISTS" = "1" ]; then
  echo "  ✓ 数据库 ${DB_NAME} 已存在，跳过创建"
else
  echo "▶ 创建独立数据库 ${DB_NAME}"
  psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d postgres -v ON_ERROR_STOP=1 \
    -c "CREATE DATABASE ${DB_NAME}" >/dev/null
  echo "  ✓ 已创建 ${DB_NAME}"
fi

# 2. 建表
#    - 旧单家庭结构（有 members 但没有 families）→ 重建为多家庭结构（旧数据弃用）
#    - 带售价列的旧多家庭结构（dishes 有 price 列）→ 重建为菜谱工具结构（旧数据弃用）
#    - 新结构已存在 → 跳过（保护现有数据）
OLD_SCHEMA=$(psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -tAc \
  "SELECT to_regclass('public.members') IS NOT NULL AND to_regclass('public.families') IS NULL")
LEGACY_PRICE=$(psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -tAc \
  "SELECT to_regclass('public.families') IS NOT NULL AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='dishes' AND column_name='price')")
NEW_SCHEMA=$(psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -tAc \
  "SELECT to_regclass('public.families') IS NOT NULL AND to_regclass('public.family_members') IS NOT NULL AND to_regclass('public.operation_logs') IS NOT NULL")

if [ "$NEW_SCHEMA" = "t" ]; then
  echo "  ✓ 表结构已存在，跳过建表（保护现有数据）"
elif [ "$OLD_SCHEMA" = "t" ] || [ "$LEGACY_PRICE" = "t" ]; then
  echo "▶ 检测到旧表结构，重建为菜谱工具结构（旧数据弃用）"
  psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f /sql/schema.sql >/dev/null
  echo "  ✓ 重建完成"
else
  echo "▶ 建表（schema.sql）"
  psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f /sql/schema.sql >/dev/null
  echo "  ✓ 建表完成"
fi

# 3. 灌初始数据（ON CONFLICT 去重）
echo "▶ 灌初始数据（seed.sql）"
psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f /sql/seed.sql >/dev/null
echo "  ✓ 种子数据就绪"

# 3.5 seed 里示例家庭用显式 id=1 插入，修正 families 序列避免后续主键冲突
psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -tAc \
  "SELECT setval(pg_get_serial_sequence('families', 'id'), (SELECT max(id) FROM families));" >/dev/null

echo "▶ 统计："
psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -c \
  "SELECT (SELECT count(*) FROM families) AS families, (SELECT count(*) FROM ingredients) AS ingredients, (SELECT count(*) FROM dishes) AS dishes, (SELECT count(*) FROM members) AS members;"

echo "✅ 初始化完成"
