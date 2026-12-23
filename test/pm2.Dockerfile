# A server like a typical VPS: Ubuntu, PostgreSQL, PM2 on an older Node for other projects, Node 24 beside it.
FROM node:20-slim AS old
FROM node:24-slim AS new
FROM ubuntu:24.04
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends postgresql ffmpeg curl ca-certificates procps
COPY --from=old /usr/local /usr/local
COPY --from=new /usr/local /opt/node24
RUN npm i -g pm2 --no-audit --no-fund
