# Pinned to the exact @playwright/test version in pnpm-lock.yaml by
# scripts/screenshots.mjs (--build-arg PLAYWRIGHT_VERSION=...) so local runs
# and CI render fonts and SVGs identically.
ARG PLAYWRIGHT_VERSION
FROM mcr.microsoft.com/playwright:v${PLAYWRIGHT_VERSION}-noble

ARG PLAYWRIGHT_VERSION
WORKDIR /app/server
RUN npm init -y >/dev/null \
 && npm install --no-audit --no-fund "playwright-core@${PLAYWRIGHT_VERSION}"

COPY container-server.mjs /app/server/container-server.mjs

EXPOSE 3000
ENTRYPOINT ["node", "/app/server/container-server.mjs"]
