# Aurora Connector relay (README "Relay"): the website controllers use with the AuroraAgent.exe on their
# own PC. One broker; per connected agent it starts its own process of the connector backend.
# Build from the project root - the JSON lists lying there (telephony, airports, runways) and airports/ go into the image:
#   docker compose up -d --build

# --- build: UI bundle and data files ------------------------------------------
FROM node:22-slim AS build
WORKDIR /app

# manifests first: the dependency layers stay cached while only the source changes
COPY backend/package.json backend/package-lock.json backend/
COPY frontend/package.json frontend/package-lock.json frontend/
RUN npm ci --omit=dev --prefix backend && npm ci --prefix frontend

COPY . .
# the steps of `npm run build:exe` without the .exe: Vite bundle -> backend/public,
# data lists + airport profiles -> backend/assets
RUN npm run build:frontend \
 && npm run stage:release-assets

# --- run ------------------------------------------------------------------------
FROM node:22-slim
ENV NODE_ENV=production \
    RELAY_PORT=8080 \
    DATA_DIR=/data
WORKDIR /app/backend
COPY --from=build /app/backend/package.json ./
COPY --from=build /app/backend/node_modules node_modules
COPY --from=build /app/backend/src src
COPY --from=build /app/backend/public public
COPY --from=build /app/backend/assets assets
# the settings profiles of every session live in the volume, not in the container
RUN mkdir /data && chown node:node /data
VOLUME /data
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.RELAY_PORT+'/healthz').then((r)=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "src/relay/broker.js"]
