#!/usr/bin/env bash
# 家宴点餐 · 日常部署脚本（复用现有 PostgreSQL）
#
# 所有 compose 命令统一用 --env-file /data/jiayan/.env 做变量替换，
# 项目目录里的 .env / shell 环境变量不再参与，避免 DB_NETWORK 等旧值残留报错。
#
# 用法（在 jiayan-server 目录下执行）：
#   bash deploy.sh             # 构建并启动（日常更新代码后用）
#   bash deploy.sh --init      # 构建并启动，额外跑一次 init（表结构变更/首次部署）
#   bash deploy.sh --restart   # 只重启容器（改了 /data/jiayan/.env 配置后用）
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"

ENV_FILE="${ENV_FILE:-/data/jiayan/.env}"
DO_INIT=0
DO_RESTART=0
for a in "$@"; do
  case "$a" in
    --init) DO_INIT=1 ;;
    --restart) DO_RESTART=1 ;;
    -h|--help) grep '^#' "$0" | sed 's/^# //'; exit 0 ;;
    *) echo "未知参数 $a（--help 查看用法）" >&2; exit 1 ;;
  esac
done

log()  { printf '\n\033[1;36m▶ %s\033[0m\n' "$*"; }
ok()   { printf '\033[1;32m  ✓ %s\033[0m\n' "$*"; }

[ -f "$ENV_FILE" ] || { echo "✗ 配置文件不存在：$ENV_FILE" >&2; exit 1; }
ok "配置文件 $ENV_FILE"

# compose 变量替换统一指向 /data/jiayan/.env（项目目录 .env 被忽略）
DC="docker compose --env-file $ENV_FILE"

# 校验 DB_NETWORK 指向的 docker 网络确实存在
NETWORK="$(grep -E '^DB_NETWORK=' "$ENV_FILE" | head -1 | cut -d= -f2- | tr -d '[:space:]')"
NETWORK="${NETWORK:-shared-postgres}"
if docker network ls --format '{{.Name}}' | grep -qx "$NETWORK"; then
  ok "docker 网络 $NETWORK 存在"
else
  echo "✗ docker 网络不存在：$NETWORK（来自 $ENV_FILE 的 DB_NETWORK）" >&2
  echo "  现有网络：" >&2
  docker network ls --format '{{.Name}}' >&2
  echo "  修改 $ENV_FILE 里 DB_NETWORK= 为上面列表中的名字后重试" >&2
  exit 1
fi

if [ "$DO_RESTART" = "1" ]; then
  log "重启 app（读取最新 /data/jiayan/.env）"
  $DC restart app
else
  log "构建镜像"
  $DC build app

  if [ "$DO_INIT" = "1" ]; then
    log "初始化数据库（建表 + 灌种子数据，会清空旧数据）"
    $DC run --rm init
  fi

  log "启动 app"
  $DC up -d app
fi

log "健康检查（最多等 20 秒）"
HEALTH_URL="http://127.0.0.1:6532/api/health"
for i in 1 2 3 4 5 6 7 8 9 10; do
  if curl -fsS "$HEALTH_URL" 2>/dev/null; then
    printf '  ← 服务健康\n'
    ok "部署完成。改小程序端代码无需部署服务端。"
    exit 0
  fi
  sleep 2
done

echo "! 健康检查未通过，查看日志：" >&2
echo "    $DC logs app --tail 50" >&2
exit 1
