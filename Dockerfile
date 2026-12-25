FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY public ./public
ENV NODE_ENV=production DATA_DIR=/data PORT=8040
RUN mkdir /data && chown node:node /data
VOLUME /data
USER node
EXPOSE 8040
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8040/healthz || exit 1
CMD ["node", "src/server.js"]
