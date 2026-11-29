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
# htpasswd builds the password file for the sign-in prompt at container start.
RUN apk add --no-cache apache2-utils
USER 101
COPY infra/nginx-ecs.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
ENTRYPOINT []
# BASIC_AUTH_USER / BASIC_AUTH_PASSWORD come from ECS (the password from Secrets Manager).
# The container refuses to start without them, so the site is never served without a password.
CMD ["/bin/sh", "-c", "[ -n \"$BASIC_AUTH_USER\" ] && [ -n \"$BASIC_AUTH_PASSWORD\" ] || { echo 'BASIC_AUTH_USER and BASIC_AUTH_PASSWORD are required' >&2; exit 1; }; htpasswd -bc /tmp/htpasswd \"$BASIC_AUTH_USER\" \"$BASIC_AUTH_PASSWORD\" >/dev/null 2>&1 && exec nginx -g 'daemon off;'"]
