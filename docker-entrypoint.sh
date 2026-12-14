#!/bin/sh
set -e

APP_DIR=/var/www/html
DATA_DIR="$APP_DIR/data"
SEED_DB="$APP_DIR/app/seed/app.sqlite"
DB_FILE="$DATA_DIR/app.sqlite"

mkdir -p "$DATA_DIR"

# أول تشغيل: انسخ قاعدة البيانات الأولية إن لم توجد قاعدة فعلية (وحدة تخزين فارغة).
if [ ! -f "$DB_FILE" ] && [ -f "$SEED_DB" ]; then
    cp "$SEED_DB" "$DB_FILE"
fi

# صلاحيات الكتابة لمستخدم Apache.
chown -R www-data:www-data "$DATA_DIR" 2>/dev/null || true
chmod -R u+rwX,g+rwX "$DATA_DIR" 2>/dev/null || true

exec "$@"
