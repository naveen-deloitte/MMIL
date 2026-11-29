# Static frontend served by nginx. /api is proxied to the API container in the same ECS task.
FROM node:22.14.0-alpine3.21 AS build
WORKDIR /app
COPY frontend/package*.json ./
RUN npm ci
COPY frontend ./
RUN npm run build

FROM nginx:1.27.4-alpine3.21
COPY infra/nginx-ecs.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
RUN chown -R nginx:nginx /var/cache/nginx /var/log/nginx /var/run /usr/share/nginx/html
EXPOSE 8080
USER nginx
ENTRYPOINT []
CMD ["nginx", "-g", "daemon off;"]
