# syntax=docker/dockerfile:1.7
# COPPA.ai — multi-stage image for the Next.js app (target: web) and BullMQ worker (target: worker).
ARG NODE_VERSION=24

FROM node:${NODE_VERSION}-alpine AS base
RUN npm install -g pnpm@12.25.1
WORKDIR /app

FROM base AS deps
# canvas (chartjs-node-canvas) needs native build tools + cairo/pango
RUN apk add --no-cache python3 make g++ pkgconfig cairo-dev pango-dev libjpeg-turbo-dev giflib-dev
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# pnpm 12 requires explicit build script approval; approve canvas then install
RUN pnpm approve-builds canvas esbuild && pnpm install --frozen-lockfile

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Public env is inlined at build time; pass it as build args.
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
ARG NEXT_PUBLIC_APP_URL
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

FROM node:${NODE_VERSION}-alpine AS web
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
# Runtime libs for canvas (chart generation in DOCX pipeline)
RUN apk add --no-cache cairo pango libjpeg-turbo giflib
RUN addgroup -S coppa && adduser -S coppa -G coppa
COPY --from=build --chown=coppa:coppa /app/.next/standalone ./
COPY --from=build --chown=coppa:coppa /app/.next/static ./.next/static
COPY --from=build --chown=coppa:coppa /app/public ./public
# DOCX templates for WhatsApp document generation
COPY --from=build --chown=coppa:coppa /app/src/lib/whatsapp/templates ./src/lib/whatsapp/templates
# Few-shot standards for WhatsApp document generation
COPY --from=build --chown=coppa:coppa /app/src/lib/whatsapp/standards ./src/lib/whatsapp/standards
# LibreOffice for DOCX→PDF conversion + fonts
RUN apk add --no-cache libreoffice font-noto font-noto-cjk
USER coppa
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]

FROM base AS worker
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY package.json tsconfig.json ./
COPY src ./src
USER node
CMD ["node_modules/.bin/tsx", "--conditions=react-server", "--tsconfig", "tsconfig.json", "src/worker/index.ts"]
