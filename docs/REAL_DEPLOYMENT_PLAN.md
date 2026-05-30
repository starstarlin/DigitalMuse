# DigitalMuse 真实部署方案

## 问题诊断
当前系统无法正常运行的原因是缺少PostgreSQL数据库。由于Homebrew被锁定，无法直接安装PostgreSQL。

## 解决方案

### 方案一：解除Homebrew锁定并安装PostgreSQL
```bash
# 查找并终止锁定的进程
ps aux | grep brew

# 如果找到锁定进程，终止它
kill -9 [进程PID]

# 然后安装PostgreSQL
brew install postgresql
brew services start postgresql

# 初始化数据库
cd server
npm run db:init
```

### 方案二：使用Docker部署（推荐）
1. 安装Docker Desktop for Mac
2. 运行以下命令启动完整环境：
```bash
docker-compose up -d
```

### 方案三：使用云数据库
如果您有云数据库服务（如AWS RDS、Google Cloud SQL等），可以配置连接信息到`.env`文件中。

## 部署步骤（使用Docker方案）

1. **安装Docker**
   - 下载并安装 Docker Desktop from https://www.docker.com/products/docker-desktop/

2. **配置环境变量**
   ```bash
   cp .env.example .env
   # 编辑 .env 文件，配置数据库和API密钥
   ```

3. **启动服务**
   ```bash
   docker-compose up -d
   ```

4. **验证部署**
   - 前端：http://localhost:3000
   - 后端API：http://localhost:3000/api/health
   - 数据库将在localhost:5432运行

## API密钥配置

需要以下API密钥才能完整体验AI功能：

### DashScope API（用于Qwen3和TTS）
- 申请地址：https://dashscope.console.aliyun.com/
- 配置：DASHSCOPE_API_KEY

### RunningHub API（用于数字人视频生成）
- 申请地址：https://www.runninghub.cn/
- 配置：RUNNINGHUB_API_KEY

## 环境变量参考

```
# 数据库配置
DB_HOST=localhost
DB_PORT=5432
DB_NAME=digital_muse
DB_USER=postgres
DB_PASSWORD=postgres123

# JWT密钥
JWT_SECRET=your-super-secret-jwt-key-change-in-production

# DashScope API
DASHSCOPE_API_KEY=your_dashscope_api_key_here
DASHSCOPE_API_URL=https://dashscope.aliyuncs.com/compatible-mode/v1

# RunningHub API
RUNNINGHUB_API_KEY=your_runninghub_api_key_here
RUNNINGHUB_API_URL=https://www.runninghub.cn/api

# 服务配置
HOST_URL=http://localhost:3000
UPLOAD_DIR=./uploads
WORKFLOW_ID=2044707038609018882
```

## 验证步骤

1. 启动服务后访问 http://localhost:3000
2. 尝试使用测试账户登录：
   - test@example.com / test123456
3. 尝试创建项目和使用功能
4. 检查浏览器控制台和服务器日志确认一切正常

## 故障排除

如果遇到问题：
- 检查数据库连接：`docker-compose logs postgres`
- 检查应用服务：`docker-compose logs app`
- 确认端口占用：`lsof -i :3000` 或 `lsof -i :5432`