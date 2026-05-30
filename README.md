# DigitalMuse - AI数字人视频制作平台

AI数字人视频制作平台，支持照片上传、场景更换、文案制作、数字人视频生成等功能。

## 📁 项目结构

```
DigitalMuse/
├── backend/                 # 后端服务代码
│   ├── mock-server.js       # 模拟API服务器（用于开发测试）
│   ├── simple-server.js     # 简单HTTP服务器
│   ├── test-server.js       # 测试服务器
│   ├── server/              # 完整后端服务
│   ├── package.json         # 依赖配置
│   └── node_modules/        # 依赖模块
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
│   └── ...
├── config/                  # 配置文件
│   ├── .env                 # 环境变量配置
│   ├── .env.example         # 环境变量示例
│   ├── docker-compose.yml   # Docker配置
│   └── Qwen3+TTS++InfiniTetalk数字人.json  # ComfyUI工作流配置
├── scripts/                 # 脚本和自动化
│   └── deploy.sh            # 部署脚本
├── docs/                    # 文档
│   ├── PRD_数字人制作平台.md # 产品需求文档
│   └── REAL_DEPLOYMENT_PLAN.md # 部署计划文档
├── index.html               # 主应用文件（便于访问）
├── PROJECT_STRUCTURE.md      # 项目结构说明
└── start.sh                 # 一键启动脚本
```

## 🚀 快速开始

### 方法1：快速预览（无需启动服务器）
直接双击 `index.html` 文件即可在浏览器中打开，但无法使用API功能（登录、保存配置等）。

### 方法2：完整功能（推荐）
需要启动前后端服务器以使用完整功能。

#### 启动后端API服务器：
```bash
cd backend
node mock-server.js
```
服务器将运行在 `http://localhost:3001`

#### 启动前端服务器：
```bash
cd backend
node test-server.js
```
前端将运行在 `http://localhost:8080`

访问 `http://localhost:8080` 即可使用完整功能。

### 一键启动脚本：
```bash
./start.sh both
```

## 🔐 测试账户

- 普通用户：test@example.com / test123456
- 管理员：admin@example.com / admin123456
- 超级用户：superuser@example.com / super123456

## ⚙️ API配置

在管理后台可以配置：
- 图像生成API（支持即梦AI、Stable Diffusion、Midjourney、DALL-E）
- 文本校验API（支持GPT-4、Qwen3、Claude-3等）
- 数字人生成API（RunningHub）

## 🛠️ 开发工具

- `tools/check-syntax.py` - 检查JavaScript语法错误
- `tools/fix-syntax.js` - 修复JavaScript语法错误
- `tools/rebuild-js.js` - 重建JavaScript代码
- `tools/essential-fix.js` - 关键修复脚本

## 📋 功能特性

- 用户认证系统（登录/注册/注销）
- 项目管理
- 照片上传和场景更换
- 文案制作和AI校验分段
- 数字人视频生成
- 任务管理和进度跟踪
- API配置管理
- 工作流参数配置

## 🐳 Docker部署

项目包含 `docker-compose.yml` 配置文件，支持Docker部署。

## 🤝 贡献

欢迎提交Issue和Pull Request来帮助改进项目。

## 📄 许可证

MIT License