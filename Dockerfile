FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=4311 HOST=0.0.0.0 DATA_DIR=/app/data/runtime
COPY --from=build --chown=node:node /app /app
RUN mkdir -p /app/data/runtime && chown node:node /app/data/runtime
USER node
EXPOSE 4311
CMD ["node", "server/index.mjs"]
