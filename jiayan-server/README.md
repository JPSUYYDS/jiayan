# 家宴点餐 · 服务端

自建 Node.js + Express + PostgreSQL 服务，小程序通过 HTTPS 调用。
采用 **Docker Compose 部署，复用你现有的 PostgreSQL**（不另起数据库容器）。

## 目录

```
server/
├── src/
│   ├── index.js          # 入口：中间件、路由挂载、错误处理
│   ├── db.js             # pg 连接池
│   ├── auth.js           # JWT 签发/校验、微信 code2session
│   ├── format.js         # 出参整形（NUMERIC → 数字）
│   └── routes/
│       ├── auth.js       # 登录、我的资料、改昵称
│       ├── dishes.js     # 菜品 CRUD
│       ├── ingredients.js# 食材 CRUD
│       ├── orders.js     # 下单、我的订单、全部订单、改状态
│       └── members.js    # 成员列表、改角色、移除
├── sql/
│   ├── schema.sql        # 建表（表不存在才执行，不 DROP 数据）
│   └── seed.sql          # 24 种食材 + 8 道菜（ON CONFLICT 去重）
├── scripts/
│   ├── init-db.js        # 裸机一次性建表灌数据（非 docker 用）
│   ├── docker-init.sh    # 容器内初始化：建库 + 建表 + 灌数据
│   └── gen-seed.js       # 重新生成 seed.sql
├── Dockerfile            # Node 20-alpine 精简镜像
├── docker-compose.yml    # 编排：init / app / web（复用现有 PG）
├── Caddyfile             # 自动 HTTPS 反代
├── deploy.sh             # 一键部署脚本
└── test/smoke.js         # 离线冒烟测试（pg-mem，不需要真库）
```

## 一、部署（Docker Compose，复用现有数据库）

前提：你已有一台跑着 PostgreSQL 容器的服务器（例如卡拉OK项目）。

### 1. 确认现有网络名

```bash
docker network ls
```

默认是「现有项目目录名_default」，例如卡拉OK项目目录叫 `karaoke`，则网络名为 `karaoke_default`。

### 2. 一键部署

把 `server/` 传到服务器后：

```bash
cd /opt/jiayan-server

# 交互式：会逐步询问网络名、库账号密码、域名、AppID
bash deploy.sh

# 或非交互全参数
bash deploy.sh \
  --network karaoke_default \
  --dbhost db --dbuser karaoke --dbpass '你的库密码' \
  --domain order.example.com \
  --appid wx1234567890abcdef --secret '你的AppSecret'
```

脚本会：
1. 生成 `.env`（自动生成随机 `JWT_SECRET`，重跑不重置）
2. 校验网络存在
3. 构建 app 镜像
4. `init` 任务：**新建独立 `jiayan` 库** + 建表 + 灌 24 食材 8 菜品
5. 启动 app + Caddy

### 3. 手动分步（等价操作）

```bash
cp .env.example .env && nano .env   # 填 DB_NETWORK/DB_PASSWORD/JWT_SECRET/WX_APPID/WX_SECRET
docker compose build app
docker compose run --rm init         # 建库建表灌数据（幂等，可重复跑）
docker compose up -d app web         # 启动
```

验证：

```bash
curl https://order.example.com/api/health
# 期望 {"ok":true,"uptime":...}
```

## 二、数据隔离说明

- 家宴用**独立数据库 `jiayan`**，与卡拉OK的 `karaoke` 库完全隔离，互不影响。
- 建表采用幂等逻辑：表已存在则不执行 `schema.sql`（避免 DROP 清库）；seed 用 `ON CONFLICT` 去重。
- 数据落在你现有 PostgreSQL 容器里，备份沿用你现有的备份策略，也可单独：

```bash
docker compose exec <现有db容器名> pg_dump -U karaoke jiayan > jiayan-backup.sql
```

## 三、不使用 Caddy（用宿主机 Nginx）

`deploy.sh` 加 `--no-caddy`，或手动只 `docker compose up -d app`，然后在宿主机 Nginx 把 `/api` 反代到 `app:6532`（或映射端口后反代到 `127.0.0.1:6532`）。

Nginx 配置参考（把 `proxy_pass` 指到 app 容器）：

```nginx
server {
    listen 443 ssl http2;
    server_name order.example.com;
    ssl_certificate     /etc/letsencrypt/live/order.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/order.example.com/privkey.pem;

    location /api/ {
        proxy_pass         http://127.0.0.1:6532;
        proxy_http_version 1.1;
        proxy_set_header   Host              $host;
        proxy_set_header   X-Real-IP         $remote_addr;
        proxy_set_header   X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header   X-Forwarded-Proto $scheme;
    }
}
```

## 四、小程序端配置

1. **`jiayan/utils/config.js`** → `apiBase = 'https://order.example.com/api'`
2. **`jiayan/project.config.json`** → `appid` 改成真实 AppID
3. **小程序后台 → 开发设置 → request 合法域名**，加入 `https://order.example.com`

## 五、接口一览

除 `/api/health` 和 `/api/auth/login` 外，全部需要请求头 `Authorization: Bearer <token>`。

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | `/api/health` | 公开 | 健康检查（含数据库连通性） |
| POST | `/api/auth/login` | 公开 | `{code}` → `{token, member}` |
| GET | `/api/auth/me` | 登录 | 当前成员资料 |
| PATCH | `/api/auth/me` | 登录 | `{name}` 改昵称 |
| GET | `/api/dishes?available=1` | 登录 | 菜品列表 |
| GET | `/api/dishes/:id` | 登录 | 菜品详情 |
| POST | `/api/dishes` | 管理员 | 新增菜品 |
| PATCH | `/api/dishes/:id` | 管理员 | 改菜品（支持只传 `available` 上下架） |
| DELETE | `/api/dishes/:id` | 管理员 | 删菜品 |
| GET | `/api/ingredients` | 登录 | 食材列表 |
| POST/PATCH/DELETE | `/api/ingredients` | 管理员 | 食材增改删 |
| POST | `/api/orders` | 登录 | 下单 |
| GET | `/api/orders/mine` | 登录 | 我的订单 |
| GET | `/api/orders` | 管理员 | 全部订单 |
| GET | `/api/orders/:id` | 本人/管理员 | 订单详情 |
| PATCH | `/api/orders/:id` | 本人改备注；管理员改状态 | 更新订单 |
| GET | `/api/members` | 登录 | 成员列表 |
| PATCH | `/api/members/:id` | 管理员 | 改角色 |
| DELETE | `/api/members/:id` | 管理员 | 移除成员 |

## 六、账号规则

- 第一位用微信登录的人自动成为超级管理员，之后登录的都是普通成员。
- 角色变更即时生效（每次请求都回查数据库）。

## 七、测试

```bash
npm test
```

用 `pg-mem` 在内存里跑真实 DDL 和种子数据，验证建表、约束、订单写入、成本核算，**不需要真库**。

## 八、常见问题

| 现象 | 原因 | 处理 |
|---|---|---|
| `network karaoke_default not found` | 网络名不对 | `docker network ls` 查实际名，改 `.env` 的 `DB_NETWORK` |
| `permission denied to create database` | 现有账号无 CREATEDB 权限 | 用有权限的账号，或先手动 `CREATE DATABASE jiayan` |
| init 报 `password authentication failed` | `DB_PASSWORD` 不对 | 核对 `.env` |
| 小程序 `url not in domain list` | 域名没加白名单 | 小程序后台加 request 合法域名 |
| `/api/health` 返回 500 | app 连不上库 | `docker compose logs app`，核对 `DB_HOST` 是否等于现有 db 容器服务名 |
