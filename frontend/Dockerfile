FROM node:24-alpine AS build

WORKDIR /app
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/package.json
COPY backend/shared/package.json backend/shared/package.json
COPY backend/core-api/package.json backend/core-api/package.json
COPY backend/validation-service/package.json backend/validation-service/package.json
COPY backend/notification-service/package.json backend/notification-service/package.json
RUN npm ci

COPY frontend/ frontend/
ARG VITE_COMMIT_SHA=dev
RUN VITE_COMMIT_SHA="$VITE_COMMIT_SHA" npm run build --workspace frontend

FROM nginx:stable-alpine
ENV CORE_API_UPSTREAM=core-api:3001 NOTIFICATIONS_UPSTREAM=notification-service:3003 VALIDATION_UPSTREAM=validation-service:3002
COPY frontend/nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/frontend/dist /usr/share/nginx/html
EXPOSE 80
