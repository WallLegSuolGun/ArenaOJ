#!/bin/bash
set -e

# 修复 codearena-api.service - WorkingDirectory 必须是 api/ 目录，让 dotenv 能读到 api/.env
cat > /etc/systemd/system/codearena-api.service <<'UNIT_EOF'
[Unit]
Description=CodeArena OJ API Server
After=network.target mysqld.service docker.service
Wants=mysqld.service docker.service

[Service]
Type=simple
User=root
WorkingDirectory=/home/Arena/oj/api
ExecStart=/bin/node dist/server.js
Restart=on-failure
RestartSec=3
MemoryMax=500M
Environment=NODE_ENV=production
StandardOutput=journal
StandardError=journal
SyslogIdentifier=oj-api

[Install]
WantedBy=multi-user.target
UNIT_EOF

# 修复 codearena-judge-worker.service
cat > /etc/systemd/system/codearena-judge-worker.service <<'UNIT_EOF'
[Unit]
Description=CodeArena OJ Judge Worker
After=network.target mysqld.service docker.service codearena-api.service
Wants=mysqld.service docker.service

[Service]
Type=simple
User=root
WorkingDirectory=/home/Arena/oj/api
ExecStart=/bin/node dist/worker/judge-worker.js
Restart=on-failure
RestartSec=3
MemoryMax=500M
Environment=NODE_ENV=production
StandardOutput=journal
StandardError=journal
SyslogIdentifier=oj-judge-worker

[Install]
WantedBy=multi-user.target
UNIT_EOF

systemctl daemon-reload
systemctl restart codearena-api
sleep 5

echo "=== Status ==="
systemctl status codearena-api --no-pager -l 2>&1 | head -8

echo ""
echo "=== journalctl ==="
journalctl -u codearena-api --no-pager -n 15

echo ""
echo "=== curl /api/health ==="
curl -s -o /dev/null -w "HTTP %{http_code}\n" http://localhost:4000/api/health
curl -s http://localhost:4000/api/health
echo ""

echo ""
echo "=== curl /api/auth/login ==="
curl -s -X POST http://localhost:4000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"Archer","password":"admin123"}' | head -c 400
echo ""
