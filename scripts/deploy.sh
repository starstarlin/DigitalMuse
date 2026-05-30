#!/bin/bash

# DigitalMuse 数字人制作平台部署脚本

set -e  # 遇到错误立即退出

echo "==========================================="
echo "DigitalMuse 数字人制作平台 部署脚本"
echo "==========================================="

# 检查是否以root权限运行
if [[ $EUID -eq 0 ]]; then
   echo "警告: 请勿以root用户运行此脚本"
   exit 1
fi

# 检查必要工具
echo "检查必要工具..."

command -v node >/dev/null 2>&1 || { echo "Node.js 未安装"; exit 1; }
command -v npm >/dev/null 2>&1 || { echo "npm 未安装"; exit 1; }
command -v docker >/dev/null 2>&1 || { echo "Docker 未安装"; exit 1; }
command -v docker-compose >/dev/null 2>&1 || { echo "Docker Compose 未安装"; exit 1; }

echo "✓ 所有必要工具已安装"

# 获取当前脚本所在目录
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

echo "项目根目录: $PROJECT_ROOT"

# 检查是否在项目根目录
if [[ ! -f "$PROJECT_ROOT/server/package.json" ]]; then
    echo "错误: 未找到 server/package.json，请确保在正确的项目目录中"
    exit 1
fi

cd "$PROJECT_ROOT/server"

# 安装 Node.js 依赖
echo "安装 Node.js 依赖..."
npm install

# 检查 .env 文件
if [[ ! -f ".env" ]]; then
    echo "警告: 未找到 .env 文件，正在创建示例文件..."
    if [[ -f ".env.example" ]]; then
        cp .env.example .env
        echo "已创建 .env 文件，请手动配置 API 密钥"
    else
        echo "错误: 未找到 .env.example 文件"
        exit 1
    fi
else
    echo "✓ .env 文件已存在"
fi

# 检查 Docker 是否运行
if ! docker info >/dev/null 2>&1; then
    echo "错误: Docker 未运行，请启动 Docker"
    exit 1
fi

echo "✓ Docker 运行正常"

# 启动数据库
echo "启动数据库服务..."
cd "$PROJECT_ROOT"
docker-compose up -d postgres

# 等待数据库启动
echo "等待数据库启动..."
for i in {1..30}; do
    if docker-compose exec postgres pg_isready >/dev/null 2>&1; then
        echo "✓ 数据库已启动"
        break
    fi
    echo -n "."
    sleep 2
done

# 初始化数据库
echo "初始化数据库..."
cd "$PROJECT_ROOT/server"
npm run db:init

# 检查环境变量
MISSING_VARS=()
if [[ -z "$DASHSCOPE_API_KEY" ]]; then
    MISSING_VARS+=("DASHSCOPE_API_KEY (用于Qwen3和TTS)")
fi
if [[ -z "$RUNNINGHUB_API_KEY" ]]; then
    MISSING_VARS+=("RUNNINGHUB_API_KEY (用于数字人视频生成)")
fi

if [[ ${#MISSING_VARS[@]} -gt 0 ]]; then
    echo "警告: 以下环境变量未设置，部分功能可能不可用:"
    for var in "${MISSING_VARS[@]}"; do
        echo "  - $var"
    done
    echo ""
    echo "请编辑 .env 文件并添加相应的 API 密钥"
fi

# 构建应用
echo "构建应用..."
cd "$PROJECT_ROOT"
docker-compose build app

# 启动完整服务
echo "启动数字人制作平台..."
docker-compose up -d app

# 等待应用启动
echo "等待应用启动..."
for i in {1..30}; do
    if curl -f http://localhost:3000/api/health >/dev/null 2>&1; then
        echo "✓ 应用已启动"
        break
    fi
    echo -n "."
    sleep 3
done

echo ""
echo "==========================================="
echo "部署完成!"
echo "==========================================="

echo "前端访问地址: http://localhost:3000"
echo "API 健康检查: http://localhost:3000/api/health"
echo "测试账户: admin@example.com / admin123456"

echo ""
echo "重要文件位置:"
echo "- 日志文件: $PROJECT_ROOT/logs/"
echo "- 上传文件: $PROJECT_ROOT/uploads/"
echo "- 数据库备份: $PROJECT_ROOT/backups/"

echo ""
echo "常用命令:"
echo "- 查看日志: docker-compose logs -f app"
echo "- 停止服务: docker-compose down"
echo "- 重启服务: docker-compose restart app"
echo "- 进入容器: docker-compose exec app bash"

echo ""
echo "首次使用请完成以下步骤:"
echo "1. 访问 http://localhost:3000 注册或登录"
echo "2. 在管理后台配置 API 密钥"
echo "3. 上传人物照片开始制作数字人视频"

echo "==========================================="