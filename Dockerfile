FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS base
WORKDIR /app

FROM base AS dependencies
COPY package.json package-lock.json ./
RUN npm ci --no-fund --no-audit

FROM dependencies AS migrate
COPY prisma.config.ts ./
COPY prisma ./prisma
COPY docker/grants.sql ./docker/grants.sql
USER node
CMD ["./node_modules/.bin/prisma", "migrate", "deploy"]

FROM dependencies AS build
COPY prisma.config.ts nest-cli.json tsconfig*.json ./
COPY prisma ./prisma
COPY src ./src
RUN npm run build

FROM build AS test
COPY eslint.config.mjs .prettierrc ./
COPY tests ./tests
RUN npm run lint && node --test tests/*.test.mjs
COPY README.md ./

FROM base AS production-deps
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --omit=optional --no-fund --no-audit

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=production-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
