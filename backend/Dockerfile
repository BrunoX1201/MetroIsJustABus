FROM node:24-alpine AS build

WORKDIR /app
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/package.json
COPY backend/shared/package.json backend/shared/package.json
COPY backend/core-api/package.json backend/core-api/package.json
COPY backend/validation-service/package.json backend/validation-service/package.json
COPY backend/notification-service/package.json backend/notification-service/package.json
RUN npm ci

COPY tsconfig.base.json ./
COPY backend/ backend/
ARG SERVICE
RUN case "$SERVICE" in core-api|validation-service|notification-service) ;; *) exit 1 ;; esac \
    && npm run build --workspace @metro/shared \
    && npm run build --workspace "backend/$SERVICE" \
    && mkdir -p "backend/$SERVICE/migrations" "/runtime-assets/backend/$SERVICE" \
    && cp -R "backend/$SERVICE/migrations" "/runtime-assets/backend/$SERVICE/" \
    && if [ "$SERVICE" = core-api ]; then \
      mkdir -p /runtime-assets/backend/core-api/seed/metrobus \
      && cp backend/core-api/seed/metrobus/stops.json \
            backend/core-api/seed/metrobus/trips-DU.json \
            backend/core-api/seed/metrobus/trips-Sab.json \
            backend/core-api/seed/metrobus/trips-Dom.json \
            /runtime-assets/backend/core-api/seed/metrobus/; \
    fi

FROM node:24-alpine AS runtime

WORKDIR /app
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/package.json
COPY backend/shared/package.json backend/shared/package.json
COPY backend/core-api/package.json backend/core-api/package.json
COPY backend/validation-service/package.json backend/validation-service/package.json
COPY backend/notification-service/package.json backend/notification-service/package.json
ARG SERVICE
RUN case "$SERVICE" in core-api|validation-service|notification-service) ;; *) exit 1 ;; esac \
    && npm ci --omit=dev --workspace "backend/$SERVICE" \
    && npm cache clean --force

COPY --from=build /app/backend/shared/dist /app/backend/shared/dist
COPY --from=build /app/backend/${SERVICE}/dist /app/backend/${SERVICE}/dist
# One-shot assets: service migrations and, for the Core only, the operational seed inputs.
COPY --from=build /runtime-assets/ /app/
ENV NODE_ENV=production HOST=0.0.0.0 SERVICE=${SERVICE}
USER node
CMD ["sh", "-c", "node backend/${SERVICE}/dist/index.js"]
