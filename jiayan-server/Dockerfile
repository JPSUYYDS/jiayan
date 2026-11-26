# 家宴点餐 · 服务端
# Node 20 精简镜像（Alpine 体积小、启动快）
FROM node:20-alpine AS base
WORKDIR /app
ENV NODE_ENV=production

# ---- 依赖层（利用缓存，只装生产依赖）----
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# ---- 运行层 ----
FROM base AS runtime
# 以非 root 运行，提升容器安全性
RUN addgroup -S nodejs && adduser -S nodejs -G nodejs
# 上传图片目录（compose 挂载卷 jiayan-uploads 到这里）
RUN mkdir -p /app/uploads && chown nodejs:nodejs /app/uploads
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY sql ./sql
COPY scripts ./scripts
USER nodejs
EXPOSE 3000
CMD ["node", "src/index.js"]
