FROM node:20-alpine AS dependencies
WORKDIR /workspace
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN npm ci --ignore-scripts

FROM dependencies AS build
COPY tsconfig.base.json eslint.config.mjs ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build --workspace @trip/shared && npm run build --workspace @trip/api

FROM node:20-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /workspace
COPY --from=dependencies --chown=node:node /workspace/node_modules ./node_modules
COPY --from=build --chown=node:node /workspace/packages/shared/dist ./packages/shared/dist
COPY --from=build --chown=node:node /workspace/packages/shared/package.json ./packages/shared/package.json
COPY --from=build --chown=node:node /workspace/apps/api/dist ./apps/api/dist
COPY --from=build --chown=node:node /workspace/apps/api/package.json ./apps/api/package.json
COPY --chown=node:node infra/database/migrations ./infra/database/migrations
USER node
EXPOSE 3000
CMD ["node", "apps/api/dist/src/server.js"]
