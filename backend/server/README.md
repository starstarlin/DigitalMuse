# DigitalMuse 数字人制作平台

基于 Qwen3+TTS++InfiniTetalk 的一站式数字人视频生成解决方案

## 快速开始

### 1. 环境要求
- Node.js >= 18.0.0
- PostgreSQL >= 14.0
- Docker & Docker Compose (推荐，用于简化部署)

如果您的系统尚未安装PostgreSQL，您可以选择以下任一方式设置数据库：

#### 方式一：使用Docker（推荐）
如果您已安装Docker和Docker Compose，可以直接使用项目根目录的`docker-compose.yml`文件：

```bash
# 启动完整的应用栈
docker-compose up -d

# 或者只启动数据库
docker-compose up -d postgres
```

#### 方式二：本地安装PostgreSQL
1. 下载并安装PostgreSQL (https://www.postgresql.org/download/)
2. 启动PostgreSQL服务
3. 使用pgAdmin或其他工具创建数据库和用户

#### 方式三：使用外部数据库
如果已有PostgreSQL实例，可以在`.env`文件中配置相应的连接信息。

### 2. 数据库设置（Docker方式）

```bash
# 拉取PostgreSQL镜像
docker pull postgres:14

# 创建数据卷
docker volume create digital_muse_data

# 启动数据库容器
docker run -d \
  --name digital_muse_db \
  -e POSTGRES_DB=digital_muse \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=your_password \
  -v digital_muse_data:/var/lib/postgresql/data \
  -p 5432:5432 \
  postgres:14
```

### 3. 安装依赖

```bash
cd server
npm install
```

### 4. 配置环境变量

```bash
cp .env.example .env
# 编辑.env文件，填入你的配置信息
```

### 5. 初始化数据库

```bash
npm run db:init
```

### 6. 启动服务

```bash
# 开发模式
npm run dev

# 生产模式
npm start
```

## 系统架构

```
┌─────────────────────────────────────────────────────────────┐
│                        前端应用层                            │
│  React/Vue + Ant Design / Element UI                        │
└──────────────────────┬──────────────────────────────────────┘
                       │
┌──────────────────────▼──────────────────────────────────────┐
│                        后端服务层                            │
│  Node.js / Express + PostgreSQL + Redis                     │
│  - 用户管理模块    - 任务队列管理    - API配置管理          │
└──────────────────────┬──────────────────────────────────────┘
                       │
┌──────────────────────▼──────────────────────────────────────┐
│                        AI服务层                              │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────┐  │
│  │ 图像生成API   │  │ 文本校验API   │  │ 数字人生成API     │  │
│  │ (SD/MJ/DALL-E)│  │ (Qwen3)     │  │ (RunningHub)      │  │
│  └──────────────┘  └──────────────┘  └──────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

## AI服务集成

### 环境变量配置

必需的环境变量：
```
# 数据库配置
DB_HOST=localhost
DB_PORT=5432
DB_NAME=digital_muse
DB_USER=postgres
DB_PASSWORD=postgres123

# JWT密钥
JWT_SECRET=your-super-secret-jwt-key-change-in-production

# DashScope API (用于Qwen3和TTS)
DASHSCOPE_API_KEY=your_dashscope_api_key_here
DASHSCOPE_API_URL=https://dashscope.aliyuncs.com/compatible-mode/v1

# RunningHub API (用于数字人视频生成)
RUNNINGHUB_API_KEY=your_runninghub_api_key_here
RUNNINGHUB_API_URL=https://www.runninghub.cn/api

# 服务配置
HOST_URL=http://localhost:3000
UPLOAD_DIR=./uploads
WORKFLOW_ID=2044707038609018882
```

### AI服务功能

1. **Qwen3集成** - 文本校验与智能分段
   - 错别字识别与修正
   - 语句优化与通顺性检查
   - 智能文本分段（每段30秒左右）

2. **TTS语音合成** - 支持多种声音类型
   - 甜美女声
   - 成熟男声
   - 情感语音

3. **InfiniTetalk数字人** - 高质量视频生成
   - 嘴型同步
   - 自然面部动作
   - 高清视频输出

## API接口

### 认证接口
- POST `/api/auth/register` - 用户注册
- POST `/api/auth/login` - 用户登录
- GET `/api/auth/profile` - 获取用户信息

### 项目接口
- GET `/api/projects` - 获取项目列表
- POST `/api/projects` - 创建项目
- GET `/api/projects/:id` - 获取项目详情
- PUT `/api/projects/:id` - 更新项目
- DELETE `/api/projects/:id` - 删除项目

### 段落接口
- POST `/api/projects/:projectId/segments` - AI分段
- GET `/api/projects/:projectId/segments` - 获取段落列表
- PUT `/api/segments/:segmentId` - 更新段落

### 文件上传
- POST `/api/upload/image` - 上传图片
- POST `/api/upload/audio` - 上传音频
- POST `/api/upload/video` - 上传视频

### 数字人生成接口
- POST `/api/tasks/:projectId/tasks` - 创建数字人视频生成任务
- GET `/api/tasks/:projectId/tasks` - 获取任务列表
- GET `/api/tasks/:projectId/tasks/sync` - 同步任务状态
- PATCH `/api/tasks/:taskId` - 更新任务状态
- GET `/api/tasks/:taskId/download` - 下载任务结果

### 项目管理扩展
- POST `/api/projects/:id/tasks/regenerate` - 重新生成失败任务
- POST `/api/projects/:id/merge` - 合并视频片段

## 核心功能

### 1. 用户系统
- 支持邮箱注册/登录
- 密码加密存储
- JWT身份验证
- 用户权限管理

### 2. 数字人制作流程
- 图片上传与预处理
- 场景更换（可选）
- AI文本校验与智能分段
- 语音合成（多种声音选择）
- 数字人视频生成
- 任务队列管理

### 3. 任务管理
- 并发任务控制
- 进度实时监控
- 失败任务重试
- 视频片段合并

## 技术栈

- **前端**: HTML5, CSS3, JavaScript (ES6+), Canvas API
- **后端**: Node.js, Express.js
- **数据库**: PostgreSQL
- **AI服务**: Qwen3, CosyVoice TTS, RunningHub
- **容器化**: Docker, Docker Compose

## 部署说明

### 服务器要求
- Node.js >= 18.0.0
- PostgreSQL >= 12
- 内存 >= 4GB（推荐8GB）

### 生产环境配置
1. 设置正确的环境变量
2. 配置反向代理（如Nginx）
3. 启用SSL证书
4. 配置防火墙规则
5. 设置备份策略

### Docker部署
使用提供的 `../docker-compose.yml` 文件可以快速部署完整的应用栈：
- PostgreSQL 数据库
- 应用服务
- 依赖项管理

## 开发规范

- 使用 ESLint 进行代码质量检查
- 遵循 AirBNB JavaScript 代码规范
- 使用 JSDoc 进行函数注释
- 单元测试覆盖关键功能

## 常见问题

### 1. 数据库连接问题
如果遇到数据库连接错误，请检查：
- PostgreSQL服务是否已启动
- `.env`文件中的数据库配置是否正确
- 数据库用户和密码是否正确
- 数据库是否已初始化（运行`npm run db:init`）

### 2. 登录失败
- 检查后端服务是否正常运行
- 确认默认测试账户是否存在：`test@example.com` / `test123456`
- 确认数据库已正确初始化并包含默认用户数据
- 检查API响应以确定具体的错误原因

### 3. API密钥配置
- Qwen3和TTS服务需要DashScope API密钥
- 数字人视频生成需要RunningHub API密钥
- 未配置API密钥时，相关功能将不可用

## 维护和支持

- 定期更新依赖包
- 监控系统性能
- 备份重要数据
- 响应及时反馈
