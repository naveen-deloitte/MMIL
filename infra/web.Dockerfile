# Static frontend served by nginx. /api is proxied to the API container in the same ECS task.
FROM node:22.14.0-alpine3.21 AS build
WORKDIR /app
COPY frontend/package*.json ./
RUN npm ci
COPY frontend ./
RUN npm run build

# The unprivileged nginx image already runs as a non-root user and keeps its pid and temp files
# in /tmp. The stock image needs root to write /run/nginx.pid, so it exits when started as nginx.
FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY infra/nginx-ecs.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
ENTRYPOINT []
CMD ["nginx", "-g", "daemon off;"]
