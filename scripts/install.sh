#!/bin/bash
# ============================================================
# CodeArena OJ 自动安装脚本（支持 Ubuntu/Debian/CentOS/RHEL）
#
# 所有服务统一安装到 /home/Arena/ 下：
#   /home/Arena/oj            — 项目代码（前后端）
#   /home/Arena/docker-data   — Docker 镜像与容器数据
#   /dev/shm/codearena-judge  — 判题 tmpfs 工作目录（内存级 IO）
#
# 功能:
#   1. 安装 Node.js 20+ LTS
#   2. 安装 Docker Engine（data-root 指向 /home/Arena/docker-data）
#   3. 安装 MySQL 8.0
#   4. 验证 systemd（用于服务自启，已替代 PM2）
#   5. 从生产服务器下载预打包的判题 Docker 镜像 tarball（失败时回退 docker pull）
#   6. 从已部署服务器下载项目代码
#   7. 配置 .env、安装依赖、构建前后端
#   8. 应用数据库迁移
#   9. 配置 systemd 服务（codearena-api / codearena-judge-worker）
#  10. 创建 /dev/shm tmpfs 工作目录
#
# 使用方法:
#   1. 在项目根目录创建 .env 文件（参考 .env.example）—— 不存在时脚本自动生成
#   2. 以 root 权限运行: sudo bash install.sh
#
# 系统要求:
#   - Ubuntu 20.04+ / Debian 11+ / CentOS 8+ / RHEL 8+ / Rocky 8+ / Alma 8+
#   - 2GB+ 内存
#   - 10GB+ 可用磁盘（/home 分区）
# ============================================================
set -e

# ===== 配置 =====
DEPLOY_SERVER="https://oj.mcrooms.xyz"
TARBALL_URL="${DEPLOY_SERVER}/releases/oj-deploy-latest.tar.gz"
TARBALL_FALLBACKS=(
    "${DEPLOY_SERVER}/releases/oj-deploy-latest.tar.gz"
    "http://140.210.13.62/releases/oj-deploy-latest.tar.gz"
)
# 所有服务（包括 Docker）统一安装到 /home/Arena 下
ARENA_ROOT="/home/Arena"
INSTALL_DIR="${ARENA_ROOT}/oj"
DOCKER_DATA_ROOT="${ARENA_ROOT}/docker-data"
# 将 .env 路径解析为绝对路径（脚本运行期间会 cd 到其他目录）
ENV_FILE_PATH="${ENV_FILE:-.env}"
if [[ "$ENV_FILE_PATH" != /* ]]; then
    ENV_FILE_PATH="$(pwd)/$ENV_FILE_PATH"
fi

# Docker 国内镜像源
DOCKER_REGISTRY_MIRRORS=(
    "https://docker.xuanyuan.me"
    "https://docker.m.daocloud.io"
    "https://dockerproxy.com"
)

# 判题所需的 Docker 镜像
JUDGE_IMAGES=(
    "gcc:14-bookworm"
    "python:3.12-slim-bookworm"
    "openjdk:21-slim"
    "node:22-bookworm-slim"
)

# 颜色
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

log()  { echo -e "${GREEN}[$(date +'%H:%M:%S')]${NC} $1"; }
info() { echo -e "${BLUE}[INFO]${NC} $1"; }
warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
err()  { echo -e "${RED}[ERROR]${NC} $1"; exit 1; }

# ===== 前置检查 =====
[[ $EUID -ne 0 ]] && err "此脚本需要 root 权限运行，请使用: sudo bash $0"

# 检测系统类型
if [[ -f /etc/os-release ]]; then
    . /etc/os-release
    OS_ID=$ID
    OS_VERSION=$VERSION_ID
    OS_FAMILY=""
else
    err "无法识别系统类型，仅支持 Ubuntu/Debian/CentOS/RHEL"
fi

# 判断发行版家族
case "$OS_ID" in
    ubuntu|debian)
        OS_FAMILY="debian"
        ;;
    centos|rhel|rocky|almalinux|fedora|ol)
        OS_FAMILY="rhel"
        # fedora/centos-stream 可能需要 dnf
        if command -v dnf &> /dev/null; then
            PKG_MGR="dnf"
        else
            PKG_MGR="yum"
        fi
        ;;
    *)
        # 尝试通过包管理器识别
        if command -v apt-get &> /dev/null; then
            OS_FAMILY="debian"
        elif command -v dnf &> /dev/null || command -v yum &> /dev/null; then
            OS_FAMILY="rhel"
            if command -v dnf &> /dev/null; then
                PKG_MGR="dnf"
            else
                PKG_MGR="yum"
            fi
        else
            err "不支持的系统: $OS_ID（仅支持 Ubuntu/Debian/CentOS/RHEL/Rocky/Alma）"
        fi
        ;;
esac

log "检测到系统: $OS_ID $OS_VERSION (family=$OS_FAMILY, pkg=${PKG_MGR:-apt})"

# ============================================================
# 发行版相关的安装函数
# ============================================================

install_base_tools_debian() {
    export DEBIAN_FRONTEND=noninteractive
    apt-get update -qq
    apt-get install -y -qq curl wget gnupg ca-certificates lsb-release \
        build-essential git unzip tar gzip xxd rsync > /dev/null
}

install_base_tools_rhel() {
    $PKG_MGR install -y -q curl wget gnupg2 ca-certificates tar gzip git unzip \
        gcc gcc-c++ make rsync xxd 2> /dev/null || \
    $PKG_MGR install -y -q curl wget gnupg ca-certificates tar gzip git unzip \
        gcc gcc-c++ make rsync vim-common
    # xxd 在某些版本中属于 vim-common
    if ! command -v xxd &> /dev/null; then
        $PKG_MGR install -y -q vim-common 2> /dev/null || true
    fi
}

install_node_debian() {
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash - > /dev/null 2>&1
    apt-get install -y -qq nodejs > /dev/null
}

install_node_rhel() {
    # 优先使用系统自带的 Node.js（CentOS 10/RHEL 10 AppStream 自带 v22.x）
    if command -v node &> /dev/null; then
        local sys_ver
        sys_ver=$(node -v 2>/dev/null | sed 's/v//' | cut -d. -f1)
        if [[ "$sys_ver" =~ ^[0-9]+$ ]] && [[ "$sys_ver" -ge 20 ]]; then
            info "使用系统自带 Node.js: $(node -v)"
            return 0
        fi
    fi

    # 系统无 Node.js 或版本 < 20，走 NodeSource 安装 v20
    # 先移除可能冲突的旧包（如 nodejs-full-i18n 依赖系统 nodejs）
    $PKG_MGR remove -y nodejs nodejs-full-i18n 2>/dev/null || true

    curl -fsSL https://rpm.nodesource.com/setup_20.x | bash - > /dev/null 2>&1
    # 使用 --allowerasing 允许替换冲突的旧版 nodejs
    $PKG_MGR install -y -q --allowerasing nodejs > /dev/null 2>&1 || \
        $PKG_MGR install -y -q nodejs > /dev/null
}

install_docker_debian() {
    apt-get install -y -qq ca-certificates curl gnupg > /dev/null
    install -m 0755 -d /etc/apt/keyrings
    curl -fsSL https://mirrors.aliyun.com/docker-ce/linux/ubuntu/gpg | \
        gpg --dearmor -o /etc/apt/keyrings/docker.gpg 2> /dev/null
    chmod a+r /etc/apt/keyrings/docker.gpg
    echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] \
        https://mirrors.aliyun.com/docker-ce/linux/ubuntu \
        $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
        tee /etc/apt/sources.list.d/docker.list > /dev/null
    apt-get update -qq
    apt-get install -y -qq docker-ce docker-ce-cli containerd.io \
        docker-buildx-plugin docker-compose-plugin > /dev/null
}

install_docker_rhel() {
    # 清理旧版本（如果有 docker-ce 旧版本）
    $PKG_MGR remove -y docker docker-client docker-client-latest docker-common \
        docker-latest docker-latest-logrotate docker-logrotate docker-engine 2> /dev/null || true

    # 安装必要依赖
    $PKG_MGR install -y -q yum-utils device-mapper-persistent-data lvm2 > /dev/null

    # 添加 Docker CE 仓库（阿里云镜像）
    $PKG_MGR config-manager --add-repo https://mirrors.aliyun.com/docker-ce/linux/centos/docker-ce.repo > /dev/null 2>&1
    # 由于阿里云镜像路径，需要将 $releasever 替换为实际版本号（CentOS 8 已 EOL，可用 8）
    if [[ "$OS_ID" == "rocky" || "$OS_ID" == "almalinux" || "$OS_ID" == "centos" ]]; then
        sed -i 's/\$releasever/8/g' /etc/yum.repos.d/docker-ce.repo 2> /dev/null || true
    fi

    $PKG_MGR install -y -q docker-ce docker-ce-cli containerd.io \
        docker-buildx-plugin docker-compose-plugin > /dev/null
}

install_mysql_debian() {
    apt-get install -y -qq mysql-server mysql-client > /dev/null
    systemctl start mysql 2> /dev/null || systemctl start mysqld
    systemctl enable mysql 2> /dev/null || systemctl enable mysqld
}

install_mysql_rhel() {
    # CentOS/RHEL 默认仓库没有 mysql-server，需要 MySQL 官方仓库
    $PKG_MGR install -y -q https://dev.mysql.com/get/mysql80-community-release-el8-1.noarch.rpm 2>/dev/null || \
    $PKG_MGR install -y -q https://repo.mysql.com/mysql-community-release-el7-5.noarch.rpm 2>/dev/null || true

    # RHEL 8+ 默认 AppStream 中的 mysql 模块冲突，需要禁用
    $PKG_MGR module disable mysql 2>/dev/null || true

    $PKG_MGR install -y -q mysql-community-server mysql-community-client > /dev/null
    systemctl start mysqld
    systemctl enable mysqld
}

# 获取 MySQL root 初始密码（CentOS/RHEL MySQL 8.0 安装时会生成随机密码）
get_mysql_initial_password_rhel() {
    local log_file="/var/log/mysqld.log"
    if [[ -f "$log_file" ]]; then
        grep "A temporary password is generated for root@localhost" "$log_file" | \
            awk '{print $NF}' | tail -1
    fi
}

# ============================================================
# 主流程
# ============================================================

# 检查 .env 文件，不存在则自动生成（含随机 DB 密码 + JWT secret）
if [[ ! -f "$ENV_FILE_PATH" ]]; then
    log "未找到 .env，自动生成随机凭证..."
    AUTO_DB_PASS=$(head -c 32 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24)
    AUTO_JWT_SECRET=$(head -c 32 /dev/urandom | xxd -p | tr -d '\n' | head -c 64)
    cat > "$ENV_FILE_PATH" <<EOF
# ===== MySQL Database Config =====
DB_HOST=localhost
DB_PORT=3306
DB_USER=oj
DB_PASSWORD="${AUTO_DB_PASS}"
DB_NAME=codearena

# ===== JWT Config =====
JWT_SECRET=${AUTO_JWT_SECRET}
JWT_EXPIRES_IN=7d

# ===== Server Port =====
PORT=4000
CLIENT_ORIGIN=http://localhost:5173
EOF
    chmod 600 "$ENV_FILE_PATH"
    log "已自动生成 $ENV_FILE_PATH（DB 密码 24 字符 / JWT secret 64 字符）"
    warn "请妥善保存此文件，丢失后无法登录数据库"
fi

# 解析 .env 文件（支持引号）
declare -A ENV_VARS
while IFS= read -r line || [[ -n "$line" ]]; do
    [[ "$line" =~ ^[[:space:]]*# ]] && continue
    [[ -z "${line// }" ]] && continue
    key=$(echo "$line" | cut -d'=' -f1 | xargs)
    value=$(echo "$line" | cut -d'=' -f2-)
    value="${value%\"}"; value="${value#\"}"
    value="${value%\'}"; value="${value#\'}"
    ENV_VARS[$key]="$value"
    export "$key=$value"
done < "$ENV_FILE_PATH"

# 验证必要变量
[[ -z "${ENV_VARS[DB_PASSWORD]}" ]] && err "DB_PASSWORD 未在 .env 中设置"
[[ -z "${ENV_VARS[JWT_SECRET]}" ]] && err "JWT_SECRET 未在 .env 中设置"
if [[ -z "${ENV_VARS[DB_USER]}" ]]; then
    warn "DB_USER 未设置，使用默认值 oj"
    ENV_VARS[DB_USER]=oj
    export DB_USER=oj
fi
if [[ -z "${ENV_VARS[DB_NAME]}" ]]; then
    warn "DB_NAME 未设置，使用默认值 codearena"
    ENV_VARS[DB_NAME]=codearena
    export DB_NAME=codearena
fi

log "配置验证通过"

# 备份旧安装（如果存在）
if [[ -d "$INSTALL_DIR" ]]; then
    BACKUP_DIR="${INSTALL_DIR}.backup.$(date +%s)"
    warn "检测到已存在的安装目录: $INSTALL_DIR"
    warn "备份到: $BACKUP_DIR"
    mv "$INSTALL_DIR" "$BACKUP_DIR"
fi

# ===== Step 1: 更新系统 & 安装基础工具 =====
log "Step 1/12: 更新系统 & 安装基础工具..."
if [[ "$OS_FAMILY" == "debian" ]]; then
    install_base_tools_debian
elif [[ "$OS_FAMILY" == "rhel" ]]; then
    install_base_tools_rhel
fi
log "基础工具安装完成"

# ===== Step 2: 安装 Node.js 20 LTS =====
log "Step 2/12: 安装 Node.js 20 LTS..."
# 接受 v20 及以上版本（CentOS 10 AppStream 自带 v22.x 也可直接使用）
if command -v node &> /dev/null; then
    NODE_MAJOR_VER=$(node -v 2>/dev/null | sed 's/v//' | cut -d. -f1)
    if [[ "$NODE_MAJOR_VER" =~ ^[0-9]+$ ]] && [[ "$NODE_MAJOR_VER" -ge 20 ]]; then
        info "Node.js 已安装: $(node -v)（满足 >=20 要求）"
    else
        info "Node.js 版本过低 ($(node -v))，升级到 v20..."
        if [[ "$OS_FAMILY" == "debian" ]]; then
            install_node_debian
        elif [[ "$OS_FAMILY" == "rhel" ]]; then
            install_node_rhel
        fi
    fi
else
    if [[ "$OS_FAMILY" == "debian" ]]; then
        install_node_debian
    elif [[ "$OS_FAMILY" == "rhel" ]]; then
        install_node_rhel
    fi
    # 配置 npm 国内镜像
    npm config set registry https://registry.npmmirror.com
    log "Node.js 安装完成: $(node -v), npm $(npm -v)"
fi
# 确保 npm 国内镜像配置（无论 Node.js 是否新装）
command -v npm &> /dev/null && npm config set registry https://registry.npmmirror.com 2>/dev/null || true

# ===== Step 3: 安装 Docker Engine =====
log "Step 3/12: 安装 Docker Engine..."
if command -v docker &> /dev/null; then
    info "Docker 已安装: $(docker --version)"
else
    if [[ "$OS_FAMILY" == "debian" ]]; then
        install_docker_debian
    elif [[ "$OS_FAMILY" == "rhel" ]]; then
        install_docker_rhel
    fi

    # 配置国内镜像加速器 + data-root 指向 /home/Arena/docker-data
    mkdir -p /etc/docker "$DOCKER_DATA_ROOT"
    cat > /etc/docker/daemon.json <<EOF
{
    "registry-mirrors": [
        "${DOCKER_REGISTRY_MIRRORS[0]}",
        "${DOCKER_REGISTRY_MIRRORS[1]}",
        "${DOCKER_REGISTRY_MIRRORS[2]}"
    ],
    "data-root": "$DOCKER_DATA_ROOT",
    "log-driver": "json-file",
    "log-opts": {
        "max-size": "10m",
        "max-file": "3"
    }
}
EOF
    systemctl daemon-reload
    systemctl restart docker
    systemctl enable docker > /dev/null 2>&1

    log "Docker 安装完成: $(docker --version)"
    log "Docker data-root: $DOCKER_DATA_ROOT"
fi

# 如果是已有 Docker 但 data-root 还是默认位置，迁移到 /home/Arena/docker-data
CURRENT_DOCKER_ROOT=$(docker info 2>/dev/null | grep -E "^Docker Root Dir" | awk '{print $NF}')
if [[ -n "$CURRENT_DOCKER_ROOT" && "$CURRENT_DOCKER_ROOT" != "$DOCKER_DATA_ROOT" ]]; then
    warn "检测到 Docker data-root 在 $CURRENT_DOCKER_ROOT，将迁移到 $DOCKER_DATA_ROOT"
    mkdir -p "$DOCKER_DATA_ROOT"

    log "停止所有运行中的容器..."
    docker ps -q | xargs -r docker stop > /dev/null 2>&1 || true
    docker container prune -f > /dev/null 2>&1 || true

    mkdir -p /etc/docker
    cat > /etc/docker/daemon.json <<EOF
{
    "registry-mirrors": [
        "${DOCKER_REGISTRY_MIRRORS[0]}",
        "${DOCKER_REGISTRY_MIRRORS[1]}",
        "${DOCKER_REGISTRY_MIRRORS[2]}"
    ],
    "data-root": "$DOCKER_DATA_ROOT",
    "log-driver": "json-file",
    "log-opts": {
        "max-size": "10m",
        "max-file": "3"
    }
}
EOF

    systemctl stop docker docker.socket 2> /dev/null || systemctl stop docker
    if command -v rsync &> /dev/null; then
        rsync -aHX --info=progress2 "$CURRENT_DOCKER_ROOT/" "$DOCKER_DATA_ROOT/"
    else
        cp -ax "$CURRENT_DOCKER_ROOT/." "$DOCKER_DATA_ROOT/"
    fi
    mv "$CURRENT_DOCKER_ROOT" "${CURRENT_DOCKER_ROOT}.backup.$(date +%s)" 2>/dev/null || true

    systemctl start docker
    sleep 3
    log "Docker data-root 迁移完成: $DOCKER_DATA_ROOT"
    docker info 2>/dev/null | grep -E "(Docker Root Dir|Containers|Images)" | head -5
fi

# ===== Step 4: 安装 MySQL 8.0 =====
log "Step 4/12: 安装 MySQL 8.0..."
if command -v mysql &> /dev/null; then
    info "MySQL 已安装: $(mysql --version)"
else
    if [[ "$OS_FAMILY" == "debian" ]]; then
        install_mysql_debian
    elif [[ "$OS_FAMILY" == "rhel" ]]; then
        install_mysql_rhel
    fi
    log "MySQL 安装完成: $(mysql --version)"
fi

# 创建数据库和用户
log "创建数据库 ${ENV_VARS[DB_NAME]} 和用户 ${ENV_VARS[DB_USER]}..."
DB_PASS="${ENV_VARS[DB_PASSWORD]}"
DB_USER="${ENV_VARS[DB_USER]:-oj}"
DB_NAME="${ENV_VARS[DB_NAME]:-codearena}"

# MySQL 8.4+ 默认禁用 mysql_native_password 插件，需要在创建用户前启用
ensure_mysql_native_password() {
    local ver
    ver=$(mysql --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -1)
    [[ -z "$ver" ]] && return 0
    local major minor
    major=$(echo "$ver" | cut -d. -f1)
    minor=$(echo "$ver" | cut -d. -f2)
    # 8.4+ 或 9.x 需要显式启用
    if { [[ "$major" -eq 8 && "$minor" -ge 4 ]]; } || [[ "$major" -gt 8 ]]; then
        log "MySQL $ver 检测到 mysql_native_password 默认禁用，启用中..."
        # 选择配置文件路径（RHEL/Debian 不同）
        local cnf_file=""
        for f in /etc/my.cnf.d/codearena-native-pw.cnf \
                 /etc/mysql/conf.d/codearena-native-pw.cnf \
                 /etc/mysql/mysql.conf.d/codearena-native-pw.cnf; do
            mkdir -p "$(dirname "$f")" 2>/dev/null
            cnf_file="$f"
            break
        done
        cat > "$cnf_file" <<'EOF'
[mysqld]
mysql_native_password=ON
EOF
        log "已写入 $cnf_file"
        systemctl restart mysqld 2>/dev/null || systemctl restart mysql
        sleep 3
        # 验证插件已加载
        if mysql -u root -e "SHOW PLUGINS" 2>/dev/null | grep -q mysql_native_password; then
            log "mysql_native_password 插件已启用"
        else
            warn "mysql_native_password 插件可能未加载，将尝试创建用户（可能失败）"
        fi
    fi
}
ensure_mysql_native_password

# 获取 MySQL root 访问方式
MYSQL_ROOT_CMD=""
if [[ "$OS_FAMILY" == "rhel" ]]; then
    # RHEL/CentOS MySQL 8.0 安装时生成随机 root 密码
    INIT_PASS=$(get_mysql_initial_password_rhel)
    if [[ -n "$INIT_PASS" ]]; then
        warn "MySQL 初始随机密码: $INIT_PASS"
        # 修改 root 密码为已知的简单密码（仅本地，便于后续操作）
        mysql -u root -p"$INIT_PASS" --connect-expired-password -e \
            "ALTER USER 'root'@'localhost' IDENTIFIED BY '$DB_PASS';" 2>/dev/null
        MYSQL_ROOT_CMD="mysql -u root -p$DB_PASS"
    fi
fi

# 测试 root 是否能直接登录（Ubuntu/Debian 默认 socket 免密）
if [[ -z "$MYSQL_ROOT_CMD" ]]; then
    if mysql -u root -e "SELECT 1" &> /dev/null; then
        MYSQL_ROOT_CMD="mysql -u root"
    else
        warn "MySQL root 需要密码，请输入 root 密码（输入时不显示）:"
        read -s MYSQL_ROOT_PASSWORD
        MYSQL_ROOT_CMD="mysql -u root -p${MYSQL_ROOT_PASSWORD}"
        $MYSQL_ROOT_CMD -e "SELECT 1" &> /dev/null || err "MySQL root 密码错误"
    fi
fi

# 创建业务用户和数据库（使用 mysql_native_password 避免 Node.js mysql2 兼容问题）
$MYSQL_ROOT_CMD <<EOF
CREATE DATABASE IF NOT EXISTS \`$DB_NAME\` DEFAULT CHARACTER SET utf8mb4 DEFAULT COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '$DB_USER'@'localhost' IDENTIFIED WITH mysql_native_password BY '$DB_PASS';
CREATE USER IF NOT EXISTS '$DB_USER'@'127.0.0.1' IDENTIFIED WITH mysql_native_password BY '$DB_PASS';
CREATE USER IF NOT EXISTS '$DB_USER'@'%' IDENTIFIED WITH mysql_native_password BY '$DB_PASS';
GRANT ALL PRIVILEGES ON \`$DB_NAME\`.* TO '$DB_USER'@'localhost';
GRANT ALL PRIVILEGES ON \`$DB_NAME\`.* TO '$DB_USER'@'127.0.0.1';
GRANT ALL PRIVILEGES ON \`$DB_NAME\`.* TO '$DB_USER'@'%';
FLUSH PRIVILEGES;
EOF
log "数据库 $DB_NAME 和用户 $DB_USER 配置完成"

# ===== Step 5: 验证 systemd =====
# （PM2 已被原生 systemd 替代，无需额外安装进程管理器）
log "Step 5/12: 验证 systemd..."
if ! command -v systemctl &> /dev/null; then
    err "systemctl 不可用，此脚本仅支持 systemd 系统"
fi
# 兼容性检查：确保 systemmd 是 init (PID 1)
if [[ "$(ps -p 1 -o comm= 2>/dev/null | xargs)" != "systemd" ]]; then
    warn "未检测到 systemd 作为 PID 1，开机自启可能失败"
fi
log "systemd 已就绪: $(systemctl --version | head -1)"

# ===== Step 6: 下载项目代码 =====
log "Step 6/12: 下载项目代码..."
mkdir -p "$(dirname $INSTALL_DIR)"
cd "$(dirname $INSTALL_DIR)"

DOWNLOAD_OK=false
for url in "${TARBALL_FALLBACKS[@]}"; do
    info "尝试下载: $url"
    # 注意: 不能用管道 (curl ... | tail)，否则 if 检查的是 tail 的退出码而非 curl
    if curl -fSL --connect-timeout 10 -o /tmp/oj-deploy.tar.gz "$url"; then
        DOWNLOAD_OK=true
        log "下载成功 ($(du -h /tmp/oj-deploy.tar.gz | cut -f1))"
        break
    fi
    warn "下载失败 (HTTP $?)，尝试下一个镜像"
    rm -f /tmp/oj-deploy.tar.gz
done

if [[ "$DOWNLOAD_OK" != "true" ]]; then
    err "所有下载源都失败，请检查网络或手动下载 tar.gz 到 /tmp/oj-deploy.tar.gz 后重新运行"
fi

# 验证下载的文件确实是 tar.gz 格式（而非 HTML 错误页）
if ! tar -tzf /tmp/oj-deploy.tar.gz >/dev/null 2>&1; then
    err "下载的文件不是有效的 tar.gz（可能是 HTML 错误页），请检查 URL: $TARBALL_URL"
fi

log "解压到 $INSTALL_DIR..."
mkdir -p "$INSTALL_DIR"
tar -xzf /tmp/oj-deploy.tar.gz -C "$INSTALL_DIR" --strip-components=1
rm -f /tmp/oj-deploy.tar.gz

# ===== Step 7: 配置 .env =====
log "Step 7/12: 配置 .env..."
cp "$ENV_FILE_PATH" "$INSTALL_DIR/api/.env"
chmod 600 "$INSTALL_DIR/api/.env"
log ".env 已写入 $INSTALL_DIR/api/.env（权限 600）"

# ===== Step 8: 安装项目依赖 =====
log "Step 8/12: 安装项目依赖..."
cd "$INSTALL_DIR"
log "安装前端依赖..."
npm install --no-audit --no-fund > /dev/null 2>&1
log "安装后端依赖..."
npm --prefix api install --no-audit --no-fund > /dev/null 2>&1
log "依赖安装完成"

# ===== Step 9: 构建前后端 =====
log "Step 9/12: 构建前后端..."
log "构建前端..."
if ! npm run build > /tmp/frontend-build.log 2>&1; then
    err "前端构建失败，日志：\n$(tail -30 /tmp/frontend-build.log)"
fi
tail -3 /tmp/frontend-build.log
log "构建后端..."
# 必须用 cd 进入 api 目录后执行 tsc，否则 npm --prefix 会让 tsc 把 outDir 解释为外部路径，
# 在某些 Linux 环境下生成嵌套目录 api/dist/api/src/server.js 而非 api/dist/server.js
if ! (cd api && npm run build) > /tmp/api-build.log 2>&1; then
    err "后端构建失败，日志：\n$(tail -30 /tmp/api-build.log)"
fi
tail -3 /tmp/api-build.log

# 修复嵌套产物：tsc 在某些环境下会把 rootDir 自动推断为项目根目录（/home/Arena/oj），
# 导致产物路径变成 api/dist/api/src/server.js。
# 这里检测并展平：如果 api/dist/api/src/ 存在，把里面的内容移到 api/dist/ 顶层。
if [[ -d "$INSTALL_DIR/api/dist/api/src" && ! -f "$INSTALL_DIR/api/dist/server.js" ]]; then
    log "检测到嵌套产物目录 api/dist/api/src/，正在展平..."
    # 先备份原 dist
    mv "$INSTALL_DIR/api/dist" "$INSTALL_DIR/api/dist_nested"
    mkdir -p "$INSTALL_DIR/api/dist"
    # 把 api/dist/api/src/* 移到 api/dist/
    cp -r "$INSTALL_DIR/api/dist_nested/api/src/"* "$INSTALL_DIR/api/dist/" 2>/dev/null
    # 如果还有 api/dist/api/ 下其他子目录也拷过去
    for sub in "$INSTALL_DIR/api/dist_nested/api/"*/; do
        sub_name=$(basename "$sub")
        if [[ "$sub_name" != "src" ]]; then
            cp -r "$sub" "$INSTALL_DIR/api/dist/"
        fi
    done
    # 拷贝 src 下的子目录（lib/middleware/routes/services/worker）
    rm -rf "$INSTALL_DIR/api/dist_nested"
    log "展平完成"
fi

# 关键校验：确保 server.js 和 worker/judge-worker.js 都已生成
if [[ ! -f "$INSTALL_DIR/api/dist/server.js" ]]; then
    err "构建异常：api/dist/server.js 未生成。后端构建日志：\n$(tail -30 /tmp/api-build.log)\n实际产物结构：\n$(find $INSTALL_DIR/api/dist -maxdepth 4 -type f 2>/dev/null | head -20)"
fi
if [[ ! -f "$INSTALL_DIR/api/dist/worker/judge-worker.js" ]]; then
    err "构建异常：api/dist/worker/judge-worker.js 未生成。后端构建日志：\n$(tail -30 /tmp/api-build.log)"
fi
log "构建完成"

# ===== Step 10: 应用数据库迁移 =====
log "Step 10/12: 应用数据库迁移..."
cd "$INSTALL_DIR"
for sql_file in migrations/*.sql; do
    if [[ -f "$sql_file" ]]; then
        log "应用 $sql_file ..."
        if ! mysql -u "$DB_USER" -p"$DB_PASS" "$DB_NAME" < "$sql_file" 2>/dev/null; then
            warn "$sql_file 应用失败（可能已应用过，忽略）"
        fi
    fi
done
log "数据库迁移完成"

# ===== Step 11: 加载 Docker 镜像 =====
log "Step 11/12: 加载判题所需的 Docker 镜像..."

# 优先从生产服务器下载预打包的镜像 tarball（含 gcc/python/openjdk/node，避免逐个 pull）
JUDGE_IMAGES_TARBALL_URL="${DEPLOY_SERVER}/releases/judge-images-latest.tar.gz"
ALL_IMAGES_OK=true
for image in "${JUDGE_IMAGES[@]}"; do
    if ! docker image inspect "$image" &> /dev/null; then
        ALL_IMAGES_OK=false
        break
    fi
done

if [[ "$ALL_IMAGES_OK" == "true" ]]; then
    log "所有判题镜像已存在，跳过下载"
else
    # 尝试从生产服务器下载预打包镜像
    IMAGES_DOWNLOADED=false
    for attempt in 1 2 3; do
        log "尝试下载预打包镜像 (尝试 $attempt/3): $JUDGE_IMAGES_TARBALL_URL"
        if curl -fSL --connect-timeout 30 --max-time 1800 -o /tmp/judge-images.tar.gz "$JUDGE_IMAGES_TARBALL_URL"; then
            IMAGES_DOWNLOADED=true
            break
        fi
        warn "下载失败 (尝试 $attempt/3)，5 秒后重试..."
        sleep 5
    done

    if [[ "$IMAGES_DOWNLOADED" == "true" ]]; then
        log "下载完成 ($(du -h /tmp/judge-images.tar.gz | cut -f1))，开始导入..."
        if docker load -i /tmp/judge-images.tar.gz 2>&1 | tail -10; then
            log "镜像导入完成"
            # 将 eclipse-temurin:21-jdk 也 tag 为 openjdk:21-slim（保持兼容）
            if docker image inspect eclipse-temurin:21-jdk &> /dev/null && ! docker image inspect openjdk:21-slim &> /dev/null; then
                docker tag eclipse-temurin:21-jdk openjdk:21-slim 2>/dev/null
                log "已将 eclipse-temurin:21-jdk 标记为 openjdk:21-slim"
            fi
        else
            warn "镜像导入失败，将回退到逐个 docker pull"
            rm -f /tmp/judge-images.tar.gz
        fi
        rm -f /tmp/judge-images.tar.gz
    fi
fi

# 兜底：对于仍缺失的镜像，逐个 docker pull（带 3 次重试 + 回退镜像）
declare -A IMAGE_FALLBACKS=(
    ["openjdk:21-slim"]="eclipse-temurin:21-jdk amazoncorretto:21-alpine"
)
for image in "${JUDGE_IMAGES[@]}"; do
    if docker image inspect "$image" &> /dev/null; then
        info "$image 已存在"
        continue
    fi

    log "$image 仍缺失，尝试 docker pull..."
    pull_ok=false
    for attempt in 1 2 3; do
        log "拉取 $image (尝试 $attempt/3) ..."
        docker pull "$image" > /tmp/docker-pull.log 2>&1
        PULL_EXIT=$?
        tail -3 /tmp/docker-pull.log
        if [[ $PULL_EXIT -eq 0 ]] && docker image inspect "$image" &> /dev/null; then
            pull_ok=true
            break
        fi
        warn "$image 拉取失败 (尝试 $attempt/3)，5 秒后重试..."
        sleep 5
    done

    # 主镜像失败，尝试回退镜像
    if [[ "$pull_ok" != "true" ]]; then
        for alt in ${IMAGE_FALLBACKS[$image]:-}; do
            log "尝试回退镜像: $alt ..."
            docker pull "$alt" > /tmp/docker-pull.log 2>&1
            PULL_EXIT=$?
            tail -3 /tmp/docker-pull.log
            if [[ $PULL_EXIT -eq 0 ]] && docker image inspect "$alt" &> /dev/null; then
                docker tag "$alt" "$image" 2>/dev/null
                pull_ok=true
                log "已将 $alt 标记为 $image"
                break
            fi
        done
    fi

    if [[ "$pull_ok" != "true" ]]; then
        warn "$image 拉取失败，请稍后手动执行: docker pull $image"
    fi
done

# ===== Step 12: 创建 tmpfs 工作目录 + systemd 启动 =====
log "Step 12/12: 创建 tmpfs 工作目录 & 配置 systemd..."

# /dev/shm/codearena-judge 目录（内存级 IO，判题工作目录）
mkdir -p /dev/shm/codearena-judge
chmod 1777 /dev/shm/codearena-judge

# 开机自动创建 tmpfs 目录（重启后 /dev/shm 会清空）
cat > /etc/systemd/system/codearena-shm.service <<EOF
[Unit]
Description=Create /dev/shm/codearena-judge directory
After=local-fs.target

[Service]
Type=oneshot
ExecStart=/bin/bash -c 'mkdir -p /dev/shm/codearena-judge && chmod 1777 /dev/shm/codearena-judge'
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
EOF

# Node.js 二进制路径（用于 systemd ExecStart）
NODE_BIN=$(command -v node)

# 主 API 服务（替代 PM2 的 oj-api）
cat > /etc/systemd/system/codearena-api.service <<EOF
[Unit]
Description=CodeArena OJ API Server
After=network.target mysqld.service docker.service
Wants=mysqld.service docker.service

[Service]
Type=simple
User=root
WorkingDirectory=$INSTALL_DIR/api
ExecStart=$NODE_BIN dist/server.js
Restart=on-failure
RestartSec=3
# 内存超出 500M 时由 systemd 重启（等价 PM2 max_memory_restart）
MemoryMax=500M
Environment=NODE_ENV=production
# 日志重定向（替代 pm2 logs）
StandardOutput=journal
StandardError=journal
SyslogIdentifier=oj-api

[Install]
WantedBy=multi-user.target
EOF

# 判题 Worker 服务（替代 PM2 的 oj-judge-worker）
cat > /etc/systemd/system/codearena-judge-worker.service <<EOF
[Unit]
Description=CodeArena OJ Judge Worker
After=network.target mysqld.service docker.service codearena-api.service
Wants=mysqld.service docker.service

[Service]
Type=simple
User=root
WorkingDirectory=$INSTALL_DIR/api
ExecStart=$NODE_BIN dist/worker/judge-worker.js
Restart=on-failure
RestartSec=3
MemoryMax=500M
Environment=NODE_ENV=production
StandardOutput=journal
StandardError=journal
SyslogIdentifier=oj-judge-worker

[Install]
WantedBy=multi-user.target
EOF

# 重载 systemd 配置 + 启用开机自启
systemctl daemon-reload
systemctl enable codearena-shm > /dev/null 2>&1
systemctl enable codearena-api > /dev/null 2>&1
systemctl enable codearena-judge-worker > /dev/null 2>&1

# 如有旧的 PM2 服务，先停掉（避免端口冲突）
if command -v pm2 &> /dev/null; then
    pm2 delete oj-api oj-judge-worker 2>/dev/null || true
    systemctl stop pm2-root 2>/dev/null || true
    systemctl disable pm2-root 2>/dev/null || true
fi

# 启动服务（先停旧的，再起新的）
systemctl restart codearena-shm
systemctl restart codearena-api
# Worker 在 API 后启动（避免 judge-worker 在 API 启动前抢资源）
sleep 2
systemctl restart codearena-judge-worker

log "等待 10 秒让 warm pool 初始化..."
sleep 10

# ===== 验证 =====
log "验证部署..."
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:4000/api/health || echo "000")
if [[ "$HTTP_CODE" == "200" ]]; then
    log "✅ API 健康检查通过 (HTTP 200)"
else
    warn "❌ API 健康检查失败 (HTTP $HTTP_CODE)"
    warn "请检查日志: journalctl -u codearena-api -n 50"
fi

WARM_COUNT=$(docker ps --format "{{.Names}}" | grep -c "warm" || echo "0")
if [[ "$WARM_COUNT" -gt 0 ]]; then
    log "✅ Docker 预热容器: $WARM_COUNT 个运行中"
else
    warn "⚠️  未检测到 warm 容器，请检查 codearena-api 日志"
fi

# ===== 完成 =====
SERVER_IP=$(curl -s ifconfig.me 2>/dev/null || hostname -I 2>/dev/null | awk '{print $1}')
echo ""
echo -e "${GREEN}============================================${NC}"
echo -e "${GREEN}  CodeArena OJ 安装完成！${NC}"
echo -e "${GREEN}============================================${NC}"
echo ""
echo "系统: $OS_ID $OS_VERSION (family=$OS_FAMILY)"
echo "安装位置: $INSTALL_DIR"
echo "Docker data-root: $DOCKER_DATA_ROOT"
echo "MySQL 用户: $DB_USER (auth: mysql_native_password)"
echo ""
echo "访问地址:"
echo "  本地: http://localhost:4000"
echo "  公网: http://$SERVER_IP"
echo ""
echo "systemd 服务状态:"
systemctl --no-pager --lines=0 status codearena-api codearena-judge-worker 2>/dev/null | head -10
echo ""
echo "常用命令:"
echo "  systemctl status codearena-api            # 查看 API 状态"
echo "  systemctl status codearena-judge-worker   # 查看 Worker 状态"
echo "  journalctl -u codearena-api -f            # 实时查看 API 日志"
echo "  journalctl -u codearena-judge-worker -f    # 实时查看 Worker 日志"
echo "  systemctl restart codearena-api codearena-judge-worker  # 重启所有服务"
echo "  docker ps                                  # 查看 Docker 容器"
echo ""
echo "Docker 镜像状态:"
for img in "${JUDGE_IMAGES[@]}"; do
    if docker image inspect "$img" &> /dev/null; then
        echo "  ✅ $img"
    else
        echo "  ❌ $img (请手动执行: docker pull $img)"
    fi
done
echo ""
echo -e "${YELLOW}下一步建议:${NC}"
echo "  1. 配置 Nginx 反向代理到 4000 端口"
echo "  2. 申请 SSL 证书（Let's Encrypt）"
echo "  3. 修改默认管理员密码（Archer/admin123）"
echo "  4. 定期备份: mysqldump -u $DB_USER -p $DB_NAME > backup.sql"
echo ""
