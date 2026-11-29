#!/bin/sh
# Builds the nginx site config from the template and starts nginx.
# SITE_PASSWORD comes from Secrets Manager through ECS. The site never starts without it.
set -eu

if [ -z "${SITE_PASSWORD:-}" ]; then
  echo "SITE_PASSWORD is required" >&2
  exit 1
fi
# Letters, digits and . _ - only: browsers send these unchanged in the login form URL, and they
# cannot break the nginx config.
case "$SITE_PASSWORD" in
  *[!A-Za-z0-9._-]*)
    echo "SITE_PASSWORD may only contain letters, digits and . _ -" >&2
    exit 1
    ;;
esac

# New random cookie value on every start; signing in again is needed after a restart.
TOKEN=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')

sed -e "s/__SITE_PASSWORD__/${SITE_PASSWORD}/g" -e "s/__COOKIE_TOKEN__/${TOKEN}/g" \
  /etc/nginx/mmil-site.conf.template > /tmp/mmil-site.conf

exec nginx -g 'daemon off;'
