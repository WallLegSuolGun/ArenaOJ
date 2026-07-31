# CodeArena OJ 自动安装脚本

本目录包含自动化部署 CodeArena OJ 系统所需的脚本。

## 文件说明

| 文件 | 用途 |
|---|---|
| `prepare-release.sh` | 在已部署服务器（140.210.13.62）上运行，打包项目并发布为可下载的 tarball |
| `install.sh` | 在新服务器上运行，自动安装所有依赖并部署项目 |
| `.env.example` | 配置文件模板，复制为 `.env` 并填入实际配置后使用 |

## 安装位置

所有服务统一安装到 `/home/Arena/` 下：

```
/home/Arena/
├── oj/                  # 项目代码（前后端）
│   ├── api/             # 后端 Express + TSX
│   ├── dist/            # 前端构建产物
│   ├── migrations/      # 数据库迁移 SQL
│   └── ecosystem.config.cjs
└── docker-data/         # Docker 镜像与容器数据（data-root）

/dev/shm/codearena-judge/  # 判题 tmpfs 工作目录（内存级 IO，重启清空）
```

## 流程概览

```
┌─────────────────────────┐         ┌─────────────────────────┐
│  已部署服务器 (140.210) │         │  新服务器                │
│  prepare-release.sh      │ ──→    │  install.sh              │
│  打包代码 → tarball      │  HTTPS  │  下载 → 配置 → 启动      │
└─────────────────────────┘         └─────────────────────────┘
```

## 步骤 1：发布版本（在已部署服务器上执行）

在 140.210.13.62 服务器上：

```bash
# 把 prepare-release.sh 上传到服务器（或从仓库拉取）
scp scripts/prepare-release.sh root@140.210.13.62:/root/
ssh root@140.210.13.62

# 配置 nginx 使 /releases 路径可访问
cat > /etc/nginx/conf.d/oj-releases.conf <<'EOF'
location /releases/ {
    alias /www/oj/dist/releases/;
    autoindex on;
    expires 1h;
}
EOF
nginx -s reload

# 执行打包脚本
sudo bash /root/prepare-release.sh
```

执行后会输出：
- `版本归档: /www/oj/dist/releases/oj-deploy-YYYYMMDD-HHMMSS.tar.gz`
- `Latest: /www/oj/dist/releases/oj-deploy-latest.tar.gz`

验证可下载：
```bash
curl -I https://oj.mcrooms.xyz/releases/oj-deploy-latest.tar.gz
# HTTP/1.1 200 OK
```

## 步骤 2：在新服务器上安装

**前提条件**：
- **支持的系统**：
  - Ubuntu 20.04+ / Debian 11+
  - CentOS 8+ / RHEL 8+ / Rocky Linux 8+ / AlmaLinux 8+ / Fedora
- root 权限
- 2GB+ 内存
- 10GB+ 可用磁盘

**执行步骤**：

```bash
# 1. 准备 .env 配置文件
cat > .env <<'EOF'
DB_HOST=localhost
DB_PORT=3306
DB_USER=oj
DB_PASSWORD="YourActualPassword123"
DB_NAME=codearena
JWT_SECRET=$(openssl rand -hex 32)
JWT_EXPIRES_IN=7d
PORT=4000
CLIENT_ORIGIN=http://localhost:5173
EOF

# 2. 上传 install.sh（从本仓库 scripts/install.sh）

# 3. 运行安装脚本
sudo bash install.sh
```

脚本会自动识别系统发行版（Ubuntu/Debian 走 apt，CentOS/RHEL/Rocky/Alma 走 dnf/yum），并完成 12 步：
1. 更新系统 & 安装基础工具
2. 安装 Node.js 20+ LTS
3. 安装 Docker Engine（配置国内镜像源，data-root → `/home/Arena/docker-data`）
4. 安装 MySQL 8.0 & 创建数据库/用户（CentOS 自动处理随机 root 密码）
5. 验证 systemd（用于替代 PM2 的进程管理）
6. 下载项目代码（从 140.210.13.62）
7. 配置 .env
8. 安装项目依赖
9. 构建前后端
10. 应用数据库迁移（5 个 SQL 文件）
11. 从生产服务器下载预打包 Docker 镜像 tarball（失败回退 docker pull）
12. 创建 tmpfs 工作目录 + 启动 systemd 服务（`codearena-api` / `codearena-judge-worker`）

> **CentOS/RHEL 用户注意**：MySQL 8.0 安装时会生成随机 root 密码，脚本会自动检测并修改为 `.env` 中的 `DB_PASSWORD`，无需手动处理。

## 步骤 3：配置 Nginx 反向代理（可选，用于域名访问）

```bash
cat > /etc/nginx/conf.d/oj.conf <<'EOF'
server {
    listen 80;
    server_name your-domain.com;

    location / {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }

    client_max_body_size 100M;  # 允许上传大文件（zip 测试数据）
}
EOF
nginx -s reload
```

## 步骤 4：申请 SSL 证书（可选）

```bash
apt install -y certbot python3-certbot-nginx
certbot --nginx -d your-domain.com
```

## 常用命令

```bash
# 查看服务状态
systemctl status codearena-api codearena-judge-worker

# 实时查看 API 日志
journalctl -u codearena-api -f

# 重启服务
systemctl restart codearena-api codearena-judge-worker

# 查看 Docker 容器
docker ps

# 备份数据库
mysqldump -u oj -p codearena > backup-$(date +%Y%m%d).sql

# 恢复数据库
mysql -u oj -p codearena < backup-YYYYMMDD.sql
```

## 升级到新版本

1. 在已部署服务器上重新运行 `prepare-release.sh` 发布新版本
2. 在目标服务器上重新运行 `install.sh`（会自动备份旧安装到 `/home/Arena/oj.backup.<timestamp>`）

## 故障排查

### API 启动失败
```bash
journalctl -u codearena-api -n 100
```
常见原因：
- MySQL 没启动：`systemctl start mysqld`
- .env 配置错误：检查 `DB_PASSWORD` 引号是否正确
- 端口被占用：`lsof -i :4000`

### Docker 镜像拉取失败
```bash
# 检查镜像加速器配置
cat /etc/docker/daemon.json

# 手动拉取
docker pull gcc:14-bookworm
```

### 判题很慢
```bash
# 确认 /dev/shm 已挂载且可写
df -h /dev/shm
ls -la /dev/shm/codearena-judge

# 检查 warm 容器状态
docker ps | grep warm
```

### 数据库连接失败
```bash
# 测试 MySQL 连接
mysql -u oj -p -e "SELECT 1"

# 检查用户权限
mysql -u root -e "SHOW GRANTS FOR 'oj'@'localhost';"
```
