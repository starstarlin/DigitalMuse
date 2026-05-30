# DigitalMuse 项目结构

## 目录结构

```
DigitalMuse/
├── backend/                 # 后端服务代码
│   ├── mock-server.js       # 模拟API服务器（用于开发测试）
│   ├── simple-server.js     # 简单HTTP服务器
│   ├── test-server.js       # 测试服务器
│   ├── server/              # 完整后端服务
│   │   ├── src/
│   │   ├── package.json
│   │   └── ...
│   ├── package.json         # 依赖配置
│   └── package-lock.json
├── frontend/                # 前端代码
│   ├── index.html           # 主页面
│   ├── index-old.html       # 备份页面
│   ├── index.html.backup    # 备份页面
│   └── index.html.bak       # 备份页面
├── tools/                   # 开发和调试工具
│   ├── check-syntax.py      # 语法检查脚本
│   ├── check-brackets.js    # 括号检查脚本
│   ├── fix-syntax.js        # 语法修复脚本
│   ├── rebuild-js.js        # JavaScript重建脚本
│   ├── essential-fix.js     # 关键修复脚本
│   ├── check-syntax.js      # 语法检查脚本
│   ├── temp_js_check.js     # 临时JS检查脚本
│   └── test_syntax.js       # 语法测试脚本
├── config/                  # 配置文件
│   ├── .env                 # 环境变量配置
│   ├── .env.example         # 环境变量示例
│   ├── docker-compose.yml   # Docker配置
│   ├── Qwen3+TTS++InfiniTetalk数字人.json  # ComfyUI工作流配置
│   └── ...
├── scripts/                 # 脚本和自动化
│   └── deploy.sh            # 部署脚本
├── docs/                    # 文档
│   ├── PRD_数字人制作平台.md # 产品需求文档
│   └── REAL_DEPLOYMENT_PLAN.md # 部署计划文档
└── ...
```

## 启动指南

### 方案1：快速启动（仅前端界面）
```bash
cd frontend/
python -m http.server 8000  # 或使用其他HTTP服务器
```

### 方案2：完整启动（前后端分离开发）
1. 启动后端API服务器：
```bash
cd backend/
node mock-server.js
```

2. 启动前端服务器：
```bash
cd backend/
node test-server.js
```

访问 `http://localhost:8080` 使用前端界面，API请求将发送到 `http://localhost:3001`

## 文件说明

- **frontend/index.html**: 主应用程序入口
- **backend/mock-server.js**: 模拟API服务，提供登录、配置保存等功能
- **backend/server/**: 完整的生产后端服务器实现
- **tools/**: 包含各种调试和修复脚本，帮助解决JavaScript语法问题

## 注意事项

- API调用需要后端服务器运行
- 登录、保存配置等功能需要mock-server.js或完整服务器运行
- 修改前端代码后记得调整API_BASE以匹配后端服务端口