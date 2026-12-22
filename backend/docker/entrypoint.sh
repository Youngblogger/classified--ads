#!/bin/sh
set -e

chown -R www-data:www-data storage bootstrap/cache

if [ -z "$APP_KEY" ] || [ "$APP_KEY" = "base64:" ]; then
  if [ -f .env ]; then
    EXISTING_APP_KEY="$(sed -n 's/^APP_KEY=//p' .env | head -n 1)"
  fi

  if [ -n "$EXISTING_APP_KEY" ] && [ "$EXISTING_APP_KEY" != "base64:" ]; then
    export APP_KEY="$EXISTING_APP_KEY"
  else
    php artisan key:generate --force --no-ansi >/dev/null
    export APP_KEY="$(sed -n 's/^APP_KEY=//p' .env | head -n 1)"
  fi
fi

php artisan config:clear
php artisan storage:link || true

if [ "${RUN_MIGRATIONS:-false}" = "true" ]; then
  php artisan migrate --force
fi

exec php-fpm
