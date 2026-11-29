FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY --chown=node:node server.mjs accounts.mjs storage.mjs postgres-schema.mjs db-backup.mjs eracuni.mjs eracuni-order.mjs ./
COPY --chown=node:node public ./public
RUN mkdir /app/data && chown node:node /app/data
USER node
EXPOSE 8080
CMD ["node","server.mjs"]
