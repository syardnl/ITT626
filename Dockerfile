# One image runs the web server, the queue worker and the scheduler (see compose.yaml).

# ---- Stage 1: build the React frontend into public/build ----
FROM node:26-slim AS frontend
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---- Stage 2: PHP + Laravel ----
FROM php:8.4-cli

# PHP extensions: pdo_mysql (MariaDB), gd (Complaint photos), zip (Composer), opcache (speed)
COPY --from=mlocati/php-extension-installer /usr/bin/install-php-extensions /usr/local/bin/
RUN install-php-extensions pdo_mysql gd zip bcmath opcache

# Same PHP limits as the README asks for locally: 5 photos x 10 MB
RUN printf 'upload_max_filesize = 10M\npost_max_size = 60M\nopcache.enable_cli = 1\n' \
    > /usr/local/etc/php/conf.d/99-itt626.ini

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
WORKDIR /var/www/html

# Install PHP packages first, so Docker can reuse this layer when only app code changes.
# Dev packages are kept: the demo seeder (`composer demo`) needs them.
COPY composer.json composer.lock ./
RUN composer install --no-scripts --no-autoloader --no-interaction

COPY . .
COPY --from=frontend /app/public/build ./public/build

# storage/ is excluded by .dockerignore, so recreate the folders Laravel writes to.
RUN mkdir -p storage/app/private storage/app/public storage/logs \
        storage/framework/cache/data storage/framework/sessions storage/framework/views bootstrap/cache \
    && composer dump-autoload --optimize --no-interaction

EXPOSE 8000
ENV PHP_CLI_SERVER_WORKERS=4
CMD ["php", "artisan", "serve", "--host=0.0.0.0", "--port=8000"]
