FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY --chown=node:node server.mjs seller-activity.mjs partner-review.mjs partner-sync.mjs catalog-images.mjs accounts.mjs storage.mjs postgres-schema.mjs db-backup.mjs build-info.mjs eracuni.mjs eracuni-gateway.mjs eracuni-order.mjs google-sso.mjs demo-data.mjs ./
COPY --chown=node:node public ./public
ARG TRACTO_GIT_REVISION
RUN node build-info.mjs > build-info.json
RUN mkdir /app/data && chown node:node /app/data
USER node
EXPOSE 8080
CMD ["node","server.mjs"]
