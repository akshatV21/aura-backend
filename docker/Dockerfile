FROM node:22-slim AS builder

ARG APP
ARG INSTALL_FFMPEG=false

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends openssl \
  && if [ "$INSTALL_FFMPEG" = "true" ]; then apt-get install -y --no-install-recommends ffmpeg; fi \
  && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
RUN npm ci

COPY apps ./apps
COPY libs ./libs
COPY prisma ./prisma
COPY prisma.config.ts tsconfig*.json nest-cli.json ./

RUN npm run db:generate
RUN npm run build ${APP}
RUN npm prune --omit=dev

FROM node:22-slim AS production

ARG APP
ARG INSTALL_FFMPEG=false
ENV NODE_ENV=production
ENV APP=${APP}

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends openssl \
  && if [ "$INSTALL_FFMPEG" = "true" ]; then apt-get install -y --no-install-recommends ffmpeg; fi \
  && rm -rf /var/lib/apt/lists/*

COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/generated ./generated

RUN chown -R node:node /app
USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["sh", "-c", "node dist/apps/${APP}/main"]
