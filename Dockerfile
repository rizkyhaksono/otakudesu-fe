# Bun installs and builds; Node runs the standalone server.
FROM oven/bun:1.4-alpine AS deps
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

FROM oven/bun:1.4-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# The sitemap and listing pages are prerendered, so the API should be reachable
# at build time for a complete first render. Both self-heal via ISR if not.
ARG API_BASE_URL=http://localhost:3000
ARG NEXT_PUBLIC_SITE_URL=https://otakudesu.natee.my.id
# Movies need TMDB_ACCESS_TOKEN on the backend; pass `false` to hide the section.
ARG NEXT_PUBLIC_ENABLE_MOVIE=true
# Self-hosted Umami; the tracker loads only when the website id is set.
ARG NEXT_PUBLIC_UMAMI_WEBSITE_ID=
ENV API_BASE_URL=$API_BASE_URL NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    NEXT_PUBLIC_ENABLE_MOVIE=$NEXT_PUBLIC_ENABLE_MOVIE \
    NEXT_PUBLIC_UMAMI_WEBSITE_ID=$NEXT_PUBLIC_UMAMI_WEBSITE_ID
# A build secret, unlike an ARG, is not stored in the image.
RUN --mount=type=secret,id=internal_api_token \
    INTERNAL_API_TOKEN="$(cat /run/secrets/internal_api_token 2>/dev/null || true)" bun run build

FROM node:24-alpine AS runner
WORKDIR /app
RUN apk add --no-cache libc6-compat
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3001 \
    HOSTNAME=0.0.0.0 \
    TMPDIR=/tmp

RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3001/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["node"]
CMD ["server.js"]
