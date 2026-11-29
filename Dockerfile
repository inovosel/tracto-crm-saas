FROM node:22-bookworm-slim
WORKDIR /app
COPY --chown=node:node server.mjs accounts.mjs db-backup.mjs ./
COPY --chown=node:node public ./public
RUN mkdir /app/data && chown node:node /app/data
USER node
EXPOSE 8080
CMD ["node","server.mjs"]
