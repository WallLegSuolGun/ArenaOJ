#!/bin/bash
# ============================================================
# CodeArena OJ 发布脚本
# 在已部署服务器 (140.210.13.62) 上运行：
#   1. 打包当前项目（含源码、迁移、配置）
#   2. 发布到 nginx 静态目录，供 install.sh 下载
# 使用: sudo bash prepare-release.sh
# ============================================================
set -e

# 自动检测项目位置（/home/Arena/oj 优先，向后兼容 /www/oj）
if [[ -d "/home/Arena/oj" ]]; then
    PROJECT_DIR="/home/Arena/oj"
elif [[ -d "/www/oj" ]]; then
    PROJECT_DIR="/www/oj"
else
    echo "[ERROR] 未找到项目目录（/home/Arena/oj 或 /www/oj）"
    exit 1
fi

RELEASE_DIR="${PROJECT_DIR}/dist/releases"
TARBALL_LATEST="${RELEASE_DIR}/oj-deploy-latest.tar.gz"
TARBALL_VERSIONED="${RELEASE_DIR}/oj-deploy-$(date +%Y%m%d-%H%M%S).tar.gz"

# 颜色
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

log()  { echo -e "${GREEN}[$(date +'%H:%M:%S')]${NC} $1"; }
warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
err()  { echo -e "${RED}[ERROR]${NC} $1"; exit 1; }

[[ $EUID -ne 0 ]] && err "请使用 root 权限运行: sudo bash $0"
[[ ! -d "$PROJECT_DIR" ]] && err "项目目录不存在: $PROJECT_DIR"

# 注意: 不能在 build 之前创建 dist/releases，因为 vite build 会清空 dist/
log "重新构建前端..."
cd "$PROJECT_DIR"
npm run build || err "前端构建失败"

log "重新构建后端..."
npm --prefix api run build || err "后端构建失败"

# build 完成后再创建发布目录（vite 会清空 dist/）
log "创建发布目录: $RELEASE_DIR"
mkdir -p "$RELEASE_DIR"

log "开始打包项目（排除 node_modules / data / logs）..."
TEMP_TARBALL="/tmp/oj-deploy-$(date +%s).tar.gz"

# 排除不需要的文件，保留构建产物
tar -czf "$TEMP_TARBALL" \
  --exclude="node_modules" \
  --exclude="api/node_modules" \
  --exclude="api/data/testcases/*" \
  --exclude="api/data/judge-work" \
  --exclude="api/data/uploads" \
  --exclude=".git" \
  --exclude="*.log" \
  --exclude=".env" \
  --exclude="oj-deploy.tar.gz" \
  -C "$(dirname $PROJECT_DIR)" \
  "$(basename $PROJECT_DIR)" \
  || err "打包失败"

FILE_SIZE=$(du -h "$TEMP_TARBALL" | cut -f1)
log "打包完成: $FILE_SIZE"

# 同时生成带时间戳的版本和 latest 版本
cp "$TEMP_TARBALL" "$TARBALL_VERSIONED"
cp "$TEMP_TARBALL" "$TARBALL_LATEST"
rm "$TEMP_TARBALL"

# 生成版本信息
cat > "${RELEASE_DIR}/latest.json" <<EOF
{
  "version": "$(date +%Y%m%d-%H%M%S)",
  "released_at": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "size_bytes": $(stat -c %s "$TARBALL_LATEST"),
  "filename": "oj-deploy-latest.tar.gz"
}
EOF

log "发布完成"
echo ""
echo -e "${GREEN}============================================${NC}"
echo -e "${GREEN}发布成功！${NC}"
echo -e "${GREEN}============================================${NC}"
echo ""
echo "版本归档: $TARBALL_VERSIONED"
echo "Latest:  $TARBALL_LATEST"
echo ""
echo "下载地址（install.sh 使用）:"
echo "  https://oj.mcrooms.xyz/releases/oj-deploy-latest.tar.gz"
echo ""
echo "在 nginx 配置中确保 /releases 路径可访问，例如:"
echo "  location /releases/ {"
echo "    alias /www/oj/dist/releases/;"
echo "    autoindex on;"
echo "  }"
