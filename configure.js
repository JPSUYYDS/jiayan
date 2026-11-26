#!/usr/bin/env node
/**
 * 一次配置，同步写入四处：
 *   server/.env                    服务端环境变量
 *   jiayan/utils/config.js         小程序 API 地址
 *   jiayan/project.config.json     小程序 appid
 *   deploy/nginx.conf              反代配置
 *
 * 用法：
 *   node configure.js --domain order.example.com --appid wx1234567890abcdef --secret <AppSecret>
 *   node configure.js --domain order.example.com --appid wx... --secret ... --dbpass 你的数据库密码
 *
 * 只填域名也能跑：AppID/Secret/数据库密码留占位，之后手改。
 */
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const ROOT = __dirname

function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a.startsWith('--')) continue
    const key = a.slice(2)
    const next = argv[i + 1]
    if (!next || next.startsWith('--')) out[key] = true
    else {
      out[key] = next
      i++
    }
  }
  return out
}

function fail(msg) {
  console.error('✗ ' + msg)
  process.exit(1)
}

/** 域名清洗：允许用户贴 https://xxx.com/ 这种，自动拆干净 */
function normalizeDomain(raw) {
  if (!raw || raw === true) fail('缺少 --domain，例：--domain order.example.com')
  let d = String(raw).trim()
  d = d.replace(/^https?:\/\//i, '')
  d = d.replace(/\/.*$/, '')
  d = d.replace(/:\d+$/, '')
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(d)) {
    fail('域名格式不对：' + d + '（要像 order.example.com，不能带端口和路径）')
  }
  return d.toLowerCase()
}

function writeFile(rel, content) {
  const abs = path.join(ROOT, rel)
  fs.mkdirSync(path.dirname(abs), { recursive: true })
  fs.writeFileSync(abs, content, 'utf8')
  console.log('  ✓ ' + rel)
}

const args = parseArgs(process.argv.slice(2))
const domain = normalizeDomain(args.domain || args.host)
const appid = args.appid && args.appid !== true ? String(args.appid).trim() : 'wx0000000000000000'
const secret = args.secret && args.secret !== true ? String(args.secret).trim() : 'REPLACE_WITH_WX_APPSECRET'
const dbName = args.db || 'jiayan'
const dbUser = args.dbuser || 'jiayan'
const dbPass = args.dbpass && args.dbpass !== true ? String(args.dbpass) : 'REPLACE_WITH_DB_PASSWORD'
const port = args.port && args.port !== true ? String(args.port) : '6532'
const apiBase = 'https://' + domain + '/api'

// JWT_SECRET：沿用已有 .env 里的，避免每次重跑都让所有人掉线
let jwtSecret = crypto.randomBytes(32).toString('hex')
const envPath = path.join(ROOT, 'server/.env')
if (fs.existsSync(envPath)) {
  const old = fs.readFileSync(envPath, 'utf8')
  const m = old.match(/^JWT_SECRET=(.+)$/m)
  if (m && m[1].trim().length >= 16) jwtSecret = m[1].trim()
}

console.log('\n配置域名：' + domain)
console.log('接口地址：' + apiBase + '\n')

// 1. server/.env
writeFile(
  'server/.env',
  `# 由 configure.js 生成，可手动修改后重启服务
PORT=${port}
PUBLIC_BASE_URL=https://${domain}

# ---------- 数据库 ----------
DATABASE_URL=postgres://${dbUser}:${encodeURIComponent(dbPass)}@127.0.0.1:5432/${dbName}

# ---------- 鉴权 ----------
JWT_SECRET=${jwtSecret}
JWT_EXPIRES_IN=30d

# ---------- 微信小程序 ----------
WX_APPID=${appid}
WX_SECRET=${secret}

# 第一位登录的人自动成为超级管理员
FIRST_USER_IS_ADMIN=true
`
)

// 2. 小程序 API 地址
writeFile(
  'jiayan/utils/config.js',
  `// 由 configure.js 生成：自建服务端地址（末尾不要带斜杠）
const apiBase = '${apiBase}'

module.exports = { apiBase }
`
)

// 3. 小程序 appid
const pcPath = path.join(ROOT, 'jiayan/project.config.json')
if (fs.existsSync(pcPath)) {
  let pc
  try {
    pc = JSON.parse(fs.readFileSync(pcPath, 'utf8'))
  } catch (e) {
    fail('jiayan/project.config.json 不是合法 JSON：' + e.message)
  }
  pc.appid = appid
  writeFile('jiayan/project.config.json', JSON.stringify(pc, null, 2) + '\n')
} else {
  console.log('  ! 跳过 jiayan/project.config.json（文件不存在）')
}

// 4. nginx 配置
writeFile(
  'deploy/nginx.conf',
  `# 家宴点餐 · 反向代理
# 生效：sudo cp deploy/nginx.conf /etc/nginx/sites-available/jiayan
#       sudo ln -sf /etc/nginx/sites-available/jiayan /etc/nginx/sites-enabled/jiayan
#       sudo nginx -t && sudo systemctl reload nginx
# 证书：sudo certbot --nginx -d ${domain}

server {
    listen 80;
    server_name ${domain};
    # certbot 会自动把 80 改成跳转，这里留着手动配置时用
    location /api/ {
        proxy_pass         http://127.0.0.1:${port};
        proxy_http_version 1.1;
        proxy_set_header   Host              $host;
        proxy_set_header   X-Real-IP         $remote_addr;
        proxy_set_header   X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header   X-Forwarded-Proto $scheme;
        proxy_read_timeout 30s;
    }
}

server {
    listen 443 ssl http2;
    server_name ${domain};

    ssl_certificate     /etc/letsencrypt/live/${domain}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/${domain}/privkey.pem;
    ssl_protocols       TLSv1.2 TLSv1.3;
    ssl_ciphers         HIGH:!aNULL:!MD5;
    ssl_session_cache   shared:SSL:10m;

    client_max_body_size 4m;

    location /api/ {
        proxy_pass         http://127.0.0.1:${port};
        proxy_http_version 1.1;
        proxy_set_header   Host              $host;
        proxy_set_header   X-Real-IP         $remote_addr;
        proxy_set_header   X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header   X-Forwarded-Proto $scheme;
        proxy_read_timeout 30s;
    }

    # 非 /api 路径一律 404，避免服务端被顺带暴露
    location / {
        return 404;
    }
}
`
)

// 5. 部署清单
writeFile(
  'deploy/部署命令.txt',
  `【家宴点餐 · 部署清单】域名 ${domain}

一、服务器（把 server/ 目录传上去后执行）
  cd /opt/jiayan-server
  npm install --omit=dev
  npm run db:init          # 首次执行：建表 + 24 食材 + 8 道菜
  npm i -g pm2
  pm2 start ecosystem.config.js && pm2 save && pm2 startup

二、Nginx
  sudo cp deploy/nginx.conf /etc/nginx/sites-available/jiayan
  sudo ln -sf /etc/nginx/sites-available/jiayan /etc/nginx/sites-enabled/jiayan
  sudo nginx -t && sudo systemctl reload nginx
  sudo certbot --nginx -d ${domain}

三、验证
  curl https://${domain}/api/health
  期望：{"ok":true,"db":true,...}

四、小程序后台（微信公众平台）
  开发管理 → 开发设置 → 服务器域名 → request 合法域名，加入：
    https://${domain}
  AppID 已写入 project.config.json：${appid}

五、本地打开小程序
  微信开发者工具导入 jiayan/ 目录，勾选「不校验合法域名」可直接联调
`
)

console.log('\n完成。')
if (appid === 'wx0000000000000000') console.log('⚠ AppID 还是占位值，登录会失败。拿到后重跑：--appid wx... --secret ...')
if (secret === 'REPLACE_WITH_WX_APPSECRET') console.log('⚠ AppSecret 还是占位值，微信登录会报 401。')
if (dbPass === 'REPLACE_WITH_DB_PASSWORD') console.log('⚠ 数据库密码还是占位值，启动会连不上库。')
console.log('\n下一步：看 deploy/部署命令.txt')
