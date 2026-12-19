FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends default-jre-headless && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY --chown=node:node server ./server
RUN node server/install-einvoice-validator.mjs && chown -R node:node server/einvoice-validator
COPY --chown=node:node db ./db
COPY --chown=node:node apps/web/public ./apps/web/public
USER node
ENV NODE_ENV=development
EXPOSE 3000
CMD ["node", "server/preview-start.js"]
