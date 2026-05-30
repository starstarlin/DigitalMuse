# DigitalMuse 测试报告（基于 PRD V1.0）

项目：DigitalMuse - AI 数字人视频制作平台  
需求来源：[PRD_数字人制作平台.md](file:///Users/linxinyu/林星星/claude/DigitalMuse/docs/PRD_数字人制作平台.md)  
测试日期：2026-04-29  
测试人员：自动化辅助测试（本地执行）

## 1. 测试结论

- 本次可运行的核心链路（Mock API + 静态前端）验证通过：登录/注册、项目列表、AI 分段、场景处理、任务队列接口、管理员 API 配置读取、前端静态资源访问。
- 发现 2 个高风险问题：
  - Mock API 后台接口缺少“管理员权限校验”，普通用户可直接访问 `/api/admin/*`。
  - 项目仓库中存在疑似真实 API Key/密钥内容（或可解码内容），有泄露风险。
- 真实后端（backend/server）依赖 PostgreSQL，当前环境未启动数据库，故未进行端到端接口联调；仅做了静态代码审阅级别的差异与风险识别。

## 2. 测试范围

### 2.1 已测试（可执行）

- Mock 后端（Node/Express）：[mock-server.js](file:///Users/linxinyu/林星星/claude/DigitalMuse/backend/mock-server.js)
  - 健康检查、注册/登录、项目、上传（mock）、分段、场景处理、任务队列、后台 API 配置读取与 API 连通性测试接口
- 前端静态服务（Node/Express）：[test-server.js](file:///Users/linxinyu/林星星/claude/DigitalMuse/backend/test-server.js)
  - `GET /`、`GET /index.html`、`GET /uploads/processed-*`（占位图片返回）

### 2.2 未测试/受阻（需补齐环境）

- 真实后端（backend/server）：需要 PostgreSQL、`.env` 完整配置、初始化数据库后才能做端到端测试
  - 参考：[backend/server/README.md](file:///Users/linxinyu/林星星/claude/DigitalMuse/backend/server/README.md)
- 前端页面的真实交互测试（UI 层）：本次仅验证静态资源可访问，未进行浏览器层面的点击流程回归（需要人工/自动化 UI 工具，如 Playwright）

## 3. 测试环境

- 操作系统：macOS
- Node.js：v22.19.0
- npm：10.9.3
- 服务端口：
  - Mock API：`http://localhost:3001`
  - 前端静态服务：`http://localhost:8080`

## 4. 执行方式（给小白的复现步骤）

### 4.1 启动 Mock API

```bash
cd backend
node mock-server.js
```

### 4.2 启动前端静态服务

```bash
cd backend
node test-server.js
```

### 4.3 用 curl 验证接口（示例）

```bash
# 健康检查
curl http://localhost:3001/api/health

# 登录获取 token
curl -X POST http://localhost:3001/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"test@example.com","password":"test123456"}'
```

## 5. 用例与结果

说明：结果以“HTTP 状态码 + 返回 JSON success 字段”为准。

| 编号 | 模块 | 用例 | 期望 | 实际 | 结果 |
|---|---|---|---|---|---|
| API-001 | 健康检查 | GET `/api/health` | 200 + status=ok | 200 | 通过 |
| API-002 | 登录 | 正确账号密码登录 | 200 + token | 200 + token_len=192 | 通过 |
| API-003 | 登录 | 错误密码登录 | 401 | 401 | 通过 |
| API-004 | 鉴权 | 无 token 访问 `/api/projects` | 401 | 401 | 通过 |
| API-005 | 项目 | 有 token 获取项目列表 | 200 + 数组 | 200 + 2 条 mock 数据 | 通过 |
| API-006 | 注册 | 新邮箱注册 | 201 | 201 | 通过 |
| API-007 | 注册 | 重复邮箱注册 | 400 | 400 | 通过 |
| API-008 | 分段 | POST `/api/segments/:projectId/segments` | 201 + segments 数组 | 201 + 3 段 mock | 通过 |
| API-009 | 场景 | scene_type=skip 时不更换背景 | processed_image_url=original | 满足 | 通过 |
| API-010 | 场景 | scene_type=office 时返回 processed-* | processed_image_url 为 processed-* | 满足 | 通过 |
| API-011 | 任务 | 创建任务 `/api/tasks/:projectId/tasks` | 201 + tasks 数组 | 201 + 3 任务 | 通过 |
| API-012 | 任务 | 获取任务列表 `/api/tasks/:projectId/tasks` | 200 + tasks | 200 | 通过 |
| API-013 | 任务 | 同步任务 `/api/tasks/:projectId/tasks/sync` | 200 + tasks + projectStatus | 200 | 通过 |
| ADM-001 | 后台配置 | 管理员 token 访问 `/api/admin/configs` | 200 | 200 | 通过 |
| ADM-002 | 权限控制 | 普通用户访问 `/api/admin/configs` | 403（理想） | 200（实际） | 失败 |
| ADM-003 | 后台测试API | `api_key` 为空 | success=false | success=false | 通过 |
| ADM-004 | 后台测试API | `api_url` 非 http/https | success=false | success=false | 通过 |
| FE-001 | 静态前端 | GET `/` | 200 + HTML | 200 | 通过 |
| FE-002 | 静态前端 | GET `/index.html` | 200 + HTML | 200 | 通过 |
| FE-003 | 占位资源 | GET `/uploads/processed-*` | 200 + image/gif | 200 + 42 bytes | 通过 |

## 6. 缺陷与风险清单

### 6.1 高优先级（建议优先修）

1) Mock 后台接口缺少管理员权限校验  
- 现象：普通用户 token 访问 `/api/admin/configs` 返回 200  
- 影响：任何登录用户都能读取/修改后台配置（包含 API Key 等敏感信息），属于越权  
- 位置：[mock-server.js](file:///Users/linxinyu/林星星/claude/DigitalMuse/backend/mock-server.js)（`/api/admin/*` 路由均只做了 token 校验，没有 role 校验）

2) 仓库存在敏感信息泄露风险  
- 现象：Mock 默认配置中出现疑似可用的 key 内容；同时真实后端与 Mock 后端均存在“默认 JWT secret”的写法  
- 影响：密钥泄露/被滥用、伪造 token、接口被攻击  
- 位置：
  - [mock-server.js](file:///Users/linxinyu/林星星/claude/DigitalMuse/backend/mock-server.js)（默认配置写入 `config/api-configs.json`）
  - [auth.js](file:///Users/linxinyu/林星星/claude/DigitalMuse/backend/server/src/routes/auth.js#L7)（`JWT_SECRET` fallback 为 `default_secret_key`）

### 6.2 中优先级（影响需求一致性/可用性）

- PRD 中列出的接口与 Mock API 不完全一致（例如：`/api/auth/profile`、`/api/auth/reset-password` 在 Mock 中缺失），会导致“按 PRD 对照验收”时产生断档。
- PRD 的安全要求（上传文件类型校验、API Key 加密存储、接口防刷 Rate Limiting、HTTPS 等）在 Mock 方案中均未体现；真实后端也需要进一步确认实现情况。

## 7. 与 PRD 的差异点（摘要）

- PRD：管理员与普通用户权限隔离；现状：Mock 管理接口未做 role 检查（与 PRD 不符）。
- PRD：API Key 加密存储；现状：真实后端字段名为 `api_key_encrypted`，但写入时为明文（需补齐真正的加密/密钥管理方案）。
- PRD：用户注册邮箱验证、找回密码、接口防刷等；现状：当前代码仓库可运行部分未看到对应功能的可执行闭环（需后续补齐与验收）。

## 8. 建议的下一步（可执行）

- 补齐 Mock 端 `/api/admin/*` 的 role 校验，与真实后端保持一致（真实后端已在 [admin.js](file:///Users/linxinyu/林星星/claude/DigitalMuse/backend/server/src/routes/admin.js#L8-L13) 做了管理员拦截）。
- 清理仓库里的敏感信息：将所有 key 移到 `.env`，并在文档中给出示例；历史提交中如存在真实 key 需立即作废重置。
- 为真实后端补充最小可跑的测试（建议从 API 冒烟测试开始）：启动 PostgreSQL → `npm run db:init` → 启动 `npm run dev` → 用 Postman/curl 跑一遍 PRD 的 P0 接口清单。

