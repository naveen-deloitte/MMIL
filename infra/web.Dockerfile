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
USER root
COPY infra/nginx-ecs.conf /etc/nginx/mmil-site.conf.template
COPY infra/login /usr/share/nginx/login
COPY infra/web-start.sh /usr/local/bin/web-start.sh
# The real site config is generated into /tmp at start (the nginx user cannot write /etc/nginx).
RUN echo 'include /tmp/mmil-site.conf;' > /etc/nginx/conf.d/default.conf \
    && sed -i 's/\r$//' /usr/local/bin/web-start.sh /etc/nginx/mmil-site.conf.template \
    && chmod 755 /usr/local/bin/web-start.sh
COPY --from=build /app/dist /usr/share/nginx/html
USER 101
EXPOSE 8080
ENTRYPOINT []
CMD ["/usr/local/bin/web-start.sh"]
