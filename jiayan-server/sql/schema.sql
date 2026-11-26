-- 家宴菜谱 · PostgreSQL 表结构（多家庭版）
-- 家庭隔离：dishes/ingredients/orders/logs 都挂在 family_id 下
-- 角色体系：members.is_root 平台超管；family_members.role 家庭内角色（admin/member）
-- 定位：家庭菜谱工具，只记食材成本，无售价、无交易字段
-- 执行：psql -U postgres -d jiayan -f sql/schema.sql

BEGIN;

DROP TABLE IF EXISTS operation_logs;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS dishes;
DROP TABLE IF EXISTS ingredients;
DROP TABLE IF EXISTS family_members;
DROP TABLE IF EXISTS families;
DROP TABLE IF EXISTS members;

-- 成员：openid 由微信登录换取，一人一行；is_root 为平台超级管理员（唯一，不可被动操作）
CREATE TABLE members (
  id         BIGSERIAL PRIMARY KEY,
  openid     TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL DEFAULT '家人',
  avatar     TEXT NOT NULL DEFAULT '',
  is_root    BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 家庭：谁创建谁就是该家庭的超级管理员；invite_code 用于邀请加入
CREATE TABLE families (
  id          BIGSERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  invite_code TEXT NOT NULL UNIQUE,
  created_by  BIGINT REFERENCES members(id) ON DELETE SET NULL,
  is_demo     BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 家庭-成员关系：一人可加入多个家庭；role 是该家庭内的角色
CREATE TABLE family_members (
  id         BIGSERIAL PRIMARY KEY,
  family_id  BIGINT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  member_id  BIGINT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  role       TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (family_id, member_id)
);

-- 食材库：按家庭隔离；单价是成本核算的唯一来源
CREATE TABLE ingredients (
  id         BIGSERIAL PRIMARY KEY,
  family_id  BIGINT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  category   TEXT NOT NULL DEFAULT '其他',
  unit       TEXT NOT NULL DEFAULT 'g',
  price      NUMERIC(10, 4) NOT NULL DEFAULT 0 CHECK (price >= 0),
  stock      TEXT NOT NULL DEFAULT '充足',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (family_id, name)
);

-- 菜品：recipe 存 [{name, qty}]；image 为上传图片 URL（为空时用 emoji 展示）
-- 成本不落库：由 recipe × ingredients.price 实时估算
CREATE TABLE dishes (
  id          BIGSERIAL PRIMARY KEY,
  family_id   BIGINT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  category    TEXT NOT NULL DEFAULT '家常小炒',
  emoji       TEXT NOT NULL DEFAULT '🍽',
  gradient    TEXT NOT NULL DEFAULT '',
  image       TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  available   BOOLEAN NOT NULL DEFAULT true,
  recipe      JSONB NOT NULL DEFAULT '[]'::jsonb,
  sold        INTEGER NOT NULL DEFAULT 0 CHECK (sold >= 0),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (family_id, name)
);

-- 菜单记录：owner_member_id 关联成员；items 存 [{name, qty, note}]；按家庭隔离
-- status：待备菜 → 备菜中 → 开饭啦 → 已完成
CREATE TABLE orders (
  id              BIGSERIAL PRIMARY KEY,
  family_id       BIGINT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  owner_member_id BIGINT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  owner_name      TEXT NOT NULL DEFAULT '',
  people          INTEGER NOT NULL DEFAULT 1 CHECK (people > 0),
  items           JSONB NOT NULL DEFAULT '[]'::jsonb,
  status          TEXT NOT NULL DEFAULT '待备菜',
  note            TEXT NOT NULL DEFAULT '',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 操作日志：记录增删改等敏感操作，超管/家庭管理员可查
CREATE TABLE operation_logs (
  id          BIGSERIAL PRIMARY KEY,
  family_id   BIGINT REFERENCES families(id) ON DELETE CASCADE,
  actor_id    BIGINT REFERENCES members(id) ON DELETE SET NULL,
  actor_name  TEXT NOT NULL DEFAULT '',
  action      TEXT NOT NULL,
  target_type TEXT NOT NULL DEFAULT '',
  target_name TEXT NOT NULL DEFAULT '',
  detail      TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX fm_member_idx     ON family_members (member_id);
CREATE INDEX fm_family_idx     ON family_members (family_id);
CREATE INDEX ing_family_idx    ON ingredients (family_id);
CREATE INDEX dishes_family_idx ON dishes (family_id, available);
CREATE INDEX orders_family_idx ON orders (family_id, created_at DESC);
CREATE INDEX orders_owner_idx  ON orders (owner_member_id);
CREATE INDEX logs_family_idx   ON operation_logs (family_id, created_at DESC);
CREATE INDEX logs_actor_idx    ON operation_logs (actor_id);

COMMIT;
