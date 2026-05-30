#!/bin/bash
# DigitalMuse 一键启动脚本

echo "🚀 DigitalMuse 启动脚本"
echo "========================"

# 检查是否安装了node
if ! command -v node &> /dev/null; then
    echo "❌ 错误: 未找到 Node.js，请先安装 Node.js"
    exit 1
fi

# 检查是否有参数
if [ $# -eq 0 ]; then
    echo "用法: $0 {backend|frontend|both|help}"
    echo "  backend  - 启动真实后端API服务器 (运行在端口3000)"
    echo "  mock     - 启动Mock后端API服务器 (运行在端口3001)"
    echo "  frontend - 启动前端服务器 (运行在端口8080)"
    echo "  both     - 同时启动前后端服务器"
    echo "  help     - 显示此帮助信息"
    exit 0
fi

case $1 in
    "backend")
        echo "📦 启动后端API服务器..."
        cd backend/server
        if [ -f "src/index.js" ]; then
            echo "📡 运行真实后端 (API服务器运行在 http://localhost:3000)"
            node src/index.js
        else
            echo "❌ 未找到 backend/server/src/index.js"
        fi
        ;;
    "mock")
        echo "📦 启动Mock后端API服务器..."
        cd backend
        if [ -f "mock-server.js" ]; then
            echo "📡 运行 mock-server.js (API服务器运行在 http://localhost:3001)"
            node mock-server.js
        else
            echo "❌ 未找到 mock-server.js"
        fi
        ;;
    "frontend")
        echo "📱 启动前端服务器..."
        cd backend
        if [ -f "test-server.js" ]; then
            echo "🌐 运行 test-server.js (前端运行在 http://localhost:8080)"
            node test-server.js
        else
            echo "❌ 未找到 test-server.js"
        fi
        ;;
    "both")
        echo "🔄 同时启动前后端服务器..."
        echo ""
        echo "请分别在两个终端窗口中运行以下命令："
        echo ""
        echo "终端1 (后端): cd backend/server && node src/index.js"
        echo "终端2 (前端): cd backend && node test-server.js"
        echo ""
        echo "完成后访问 http://localhost:8080 使用应用"
        echo "API请求将自动发送到 http://localhost:3000"
        ;;
    "help"|"-h"|"--help")
        echo "用法: $0 {backend|frontend|both|help}"
        echo "  backend  - 启动真实后端API服务器 (运行在端口3000)"
        echo "  mock     - 启动Mock后端API服务器 (运行在端口3001)"
        echo "  frontend - 启动前端服务器 (运行在端口8080)"
        echo "  both     - 同时启动前后端服务器"
        echo "  help     - 显示此帮助信息"
        ;;
    *)
        echo "❌ 未知参数: $1"
        echo "使用 $0 help 查看可用选项"
        exit 1
        ;;
esac
