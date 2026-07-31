#!/bin/bash
# 在生产服务器上执行 006_allowed_languages.sql 迁移
set -e
cd /www/oj
DB_NAME=$(grep -E '^DB_NAME=' api/.env | cut -d= -f2)
DB_USER=$(grep -E '^DB_USER=' api/.env | cut -d= -f2)
DB_PASS=$(grep -E '^DB_PASSWORD=' api/.env | cut -d= -f2-)
# 去掉可能的双引号包裹
DB_PASS="${DB_PASS#\"}"
DB_PASS="${DB_PASS%\"}"
echo "Database: $DB_NAME, User: $DB_USER"
mysql -h 127.0.0.1 -u "$DB_USER" -p"$DB_PASS" "$DB_NAME" < migrations/006_allowed_languages.sql
echo "Migration 006 applied successfully"
mysql -h 127.0.0.1 -u "$DB_USER" -p"$DB_PASS" "$DB_NAME" -e "SELECT \`key\`, \`value\` FROM site_config WHERE \`key\`='allowed_languages';"
