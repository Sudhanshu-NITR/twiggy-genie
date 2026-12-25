FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# The app runs as the unprivileged node user: make sure it can read everything, whatever the checkout's file modes.
RUN chmod -R a+rX data web
RUN npm run build && npm prune --omit=dev && mkdir -p evals/results

# Litestream backs the SQLite file up to object storage on hosts without a persistent disk (see litestream.yml).
FROM node:24-slim AS litestream
ARG TARGETARCH=amd64
ARG LITESTREAM_VERSION=0.5.21
ADD https://github.com/benbjohnson/litestream/releases/download/v${LITESTREAM_VERSION}/litestream-${LITESTREAM_VERSION}-linux-x86_64.tar.gz /tmp/ls-amd64.tgz
ADD https://github.com/benbjohnson/litestream/releases/download/v${LITESTREAM_VERSION}/litestream-${LITESTREAM_VERSION}-linux-arm64.tar.gz /tmp/ls-arm64.tgz
RUN cd /tmp \
 && echo "c6bf22d41d4d33a1b7bdcab72babba74f412d20b3404ac4079dd32902c914cb6  ls-amd64.tgz" | sha256sum -c - \
 && echo "9633042e7586712b44412c8e4326175cb27ffd23f44696a2cea82100685be066  ls-arm64.tgz" | sha256sum -c - \
 && tar -xzf "ls-${TARGETARCH}.tgz" -C /usr/local/bin litestream
# Litestream (Go) verifies HTTPS against the system CA bundle, which the slim image lacks (Node ships its own).
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000 DB_PATH=/data/twiggy.db
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/web/dist ./web/dist
COPY --from=build /app/data ./data
COPY --from=build /app/evals/results ./evals/results
COPY package.json ./
COPY --from=litestream /usr/local/bin/litestream /usr/local/bin/litestream
COPY --from=litestream /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY litestream.yml ./
COPY scripts/start.sh ./start.sh
ENV LITESTREAM_CONFIG=/app/litestream.yml
RUN chmod a+rx start.sh && mkdir -p /data && chown -R node:node /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["./start.sh"]
