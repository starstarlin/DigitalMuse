# 数字人制作平台 - 产品需求文档 (PRD)

> 文档版本：V1.0  
> 创建日期：2026-04-27  
> 文档状态：初稿  

---

## 一、项目概述

### 1.1 产品背景
随着AI技术的快速发展，数字人视频生成技术已日趋成熟。本平台旨在提供一个一站式的数字人制作解决方案，让用户只需上传一张人物照片，即可快速生成高质量的口播视频，大幅降低视频内容创作门槛。

### 1.2 产品目标
- **核心目标**：打造易用、高效的数字人视频生成平台
- **用户群体**：内容创作者、营销人员、教育工作者、企业培训师
- **价值主张**："一张照片，一段文案，即刻生成专业口播视频"

### 1.3 技术架构概览
```
┌─────────────────────────────────────────────────────────────┐
│                        前端应用层                            │
│  React/Vue + Ant Design / Element UI                        │
└──────────────────────┬──────────────────────────────────────┘
                       │
┌──────────────────────▼──────────────────────────────────────┐
│                        后端服务层                            │
│  Node.js / Python FastAPI + PostgreSQL + Redis              │
│  - 用户管理模块    - 任务队列管理    - API配置管理          │
└──────────────────────┬──────────────────────────────────────┘
                       │
┌──────────────────────▼──────────────────────────────────────┐
│                        AI服务层                              │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────┐  │
│  │ 图像生成API   │  │ 文本校验API   │  │ 数字人生成API     │  │
│  │ (SD/MJ/DALL-E)│  │ (GPT/Claude)  │  │ (RunningHub)      │  │
│  └──────────────┘  └──────────────┘  └──────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

---

## 二、功能需求

### 2.1 用户系统

#### 2.1.1 用户注册与登录
| 功能项 | 描述 | 优先级 |
|--------|------|--------|
| 邮箱注册 | 支持邮箱+密码注册，发送验证邮件 | P0 |
| 手机注册 | 支持手机号+验证码注册 | P1 |
| 密码登录 | 邮箱/手机号+密码登录 | P0 |
| 密码找回 | 通过邮箱/手机重置密码 | P1 |
| 用户信息管理 | 头像、昵称、密码修改 | P1 |

#### 2.1.2 用户权限
- **普通用户**：可使用所有数字人制作功能
- **管理员**：可访问后台管理系统，配置API参数

---

### 2.2 核心制作流程

#### 步骤1：上传人物照片
**功能描述**：
- 支持点击上传或拖拽上传
- 支持格式：JPG、PNG
- 建议尺寸：≥512×512像素
- 照片要求：正面、清晰、无遮挡、光照均匀

**前端交互**：
- 上传区域显示虚线框，提示"点击或拖拽上传"
- 上传后显示图片预览
- 图片过大时自动压缩提示

#### 步骤2：场景更换（可选）
**功能描述**：
- 保持人物主体不变，更换背景场景
- 提供预设场景选项：
  - 🏢 办公室场景
  - 🏫 教室场景
  - 🏬 商场场景
  - ✏️ 其他（支持自定义文字描述）
  - ⏭️ 跳过（保持原图）

**技术实现**：
- 调用AI图像生成API（如Stable Diffusion、DALL-E等）
- 使用Inpainting技术保留人物，生成新背景
- 提示词模板：`"保持人物不变，将背景更换为[场景描述]，高清，自然光照"`

**确认机制**：
- 生成后展示对比图（原图 vs 新图）
- 提供两个按钮：
  - **下一步**：确认使用该图片
  - **重新生成**：重新选择场景或调整描述

#### 步骤3：数字人核心制作界面

**3.1 界面布局**
```
┌────────────────────────────────────────────────────────────┐
│  左侧：数字人预览区          │  右侧：文本输入区            │
│  ┌──────────────────────┐   │  口播文案（必填）            │
│  │                      │   │  ┌──────────────────────┐   │
│  │   [已确认的人物照片]  │   │  │ 请输入口播文案...     │   │
│  │                      │   │  │                      │   │
│  │                      │   │  └──────────────────────┘   │
│  │                      │   │  人物动作描述（选填）        │
│  │                      │   │  ┌──────────────────────┐   │
│  └──────────────────────┘   │  │ 描述人物动作...       │   │
│  [修改图片]                 │  └──────────────────────┘   │
│                             │  [AI校验并分段]              │
└─────────────────────────────┴──────────────────────────────┘
│  中间区域：AI分段结果卡片（可编辑）                          │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐       │
│  │ ① 第一段     │ │ ② 第二段     │ │ ③ 第三段     │       │
│  │ 原文：xxx    │ │ 原文：xxx    │ │ 原文：xxx    │       │
│  │ 修订：xxx    │ │ 修订：xxx    │ │ 修订：xxx    │       │
│  │ [编辑]       │ │ [编辑]       │ │ [编辑]       │       │
│  └──────────────┘ └──────────────┘ └──────────────┘       │
└────────────────────────────────────────────────────────────┘
│  底部：声音选择区域（必选）                                  │
│  [上传自定义音频] [默认女声] [默认男声] [情感语音]          │
└────────────────────────────────────────────────────────────┘
│  [← 上一步]                                    [开始制作]  │
└────────────────────────────────────────────────────────────┘
```

**3.2 口播文案输入**
- **文本框1 - 口播文案（必填）**：
  - 多行文本输入框
  - 支持粘贴长文本
  - 字数统计显示
  - 最大支持5000字

- **文本框2 - 人物动作描述（选填）**：
  - 单行输入框
  - 提示："描述人物动作，如：微笑、手势、点头等"
  - 用于指导数字人表情和动作

**3.3 AI文本校验与分段**

**触发条件**：用户点击"AI校验并分段"按钮

**处理流程**：
1. **文本校验**：
   - 错别字识别与修正
   - 语句不通顺检测与优化
   - 标点符号规范化
   - 敏感词过滤

2. **智能分段**：
   - 按照语义完整性进行分段
   - 每段时长控制在30秒以内
   - 计算方式：中文字符 ≈ 2.5字/秒，英文 ≈ 4字符/秒
   - 优先在句号、问号、感叹号处断开
   - 避免在关键词中间断开

3. **结果展示**：
   - 以卡片形式展示分段结果
   - 每张卡片包含：
     - 序号标识（①、②、③...）
     - 预计时长
     - **原文**（如有修改，以删除线或灰色显示）
     - **修订后文本**（高亮显示修改部分）
     - 编辑按钮（点击可修改该段文字）

**3.4 分段卡片编辑功能**
- 点击"编辑"弹出编辑弹窗
- 弹窗内容：
  - 可编辑文本框（预填充当前段落文字）
  - 可更换该段落对应的数字人图片
  - "提交"按钮：保存修改并更新队列
  - "取消"按钮：放弃修改

**3.5 声音选择（必选）**
- **选项1 - 上传自定义音频**：
  - 支持上传MP3、WAV格式
  - 文件大小限制：≤50MB
  - 采样率建议：≥16kHz
  - 上传后显示音频波形预览

- **选项2 - 默认女声**：
  - 系统预设标准女声
  - 适用于一般讲解场景

- **选项3 - 默认男声**：
  - 系统预设标准男声
  - 适用于正式播报场景

- **选项4 - 情感语音**：
  - 支持多种情感风格（亲切、专业、活泼等）
  - 适用于营销、教育等场景

**音频处理流程**：
```
用户选择/上传音频 → 格式校验 → 时长检测 → 与文案分段匹配 → 生成音频片段
```

#### 步骤4：任务队列与生成

**4.1 点击"开始制作"后的流程**
1. 系统为每个段落创建独立任务
2. 任务进入队列管理系统
3. 并发控制：一次最多运行5条任务
4. 其余任务进入排队状态

**4.2 任务状态管理**

| 状态 | 说明 | 用户操作 |
|------|------|----------|
| 排队中 | 等待执行 | 可编辑修改 |
| 运行中 | 正在生成视频 | 可查看进度 |
| 已完成 | 生成成功 | 可下载预览 |
| 失败 | 生成失败 | 可重新生成 |

**4.3 排队中任务编辑**
- 排队中的卡片显示"编辑"按钮
- 点击后弹出编辑弹窗：
  - 修改该段落的文案
  - 更换该段落的人物图片
  - 修改后点击"提交"，任务重新进入队列

**4.4 生成进度展示**
- 运行中任务显示进度条
- 显示当前步骤："音频合成中..." / "视频生成中..." / "后期处理中..."
- 预计剩余时间

**4.5 结果处理**
- 每个段落生成独立的MP4视频文件
- 提供单个下载和批量下载
- 提供"合并所有片段"功能（使用FFmpeg拼接）
- 显示每个视频的时长、分辨率、生成时间

---

### 2.3 后台管理系统

#### 2.3.1 用户账号管理
| 功能 | 描述 |
|------|------|
| 用户列表 | 查看所有注册用户，支持搜索、筛选 |
| 用户详情 | 查看用户基本信息、使用记录、任务统计 |
| 账号状态 | 启用/禁用账号 |
| 权限管理 | 设置普通用户/管理员角色 |

#### 2.3.2 AI API配置页面

**配置项1：图像生成API**
| 配置项 | 说明 | 示例 |
|--------|------|------|
| API类型 | 选择图像生成服务 | Stable Diffusion / DALL-E / Midjourney |
| API地址 | 服务端点URL | https://api.stability.ai/v1/generation |
| API Key | 认证密钥 | sk-xxxxxxxxxxxxxxxx |
| 模型名称 | 指定模型 | stable-diffusion-xl-1024-v1-0 |

**配置项2：文本校验与分段API**
| 配置项 | 说明 | 示例 |
|--------|------|------|
| 大模型API | 选择文本处理模型 | GPT-4 / Claude-3 / 文心一言 |
| API地址 | 服务端点URL | https://api.openai.com/v1/chat/completions |
| API Key | 认证密钥 | sk-xxxxxxxxxxxxxxxx |
| 单段最大时长 | 控制每段时长 | 30秒 |
| 最小分段字数 | 避免过短段落 | 50字 |

**配置项3：数字人生成API（RunningHub）**
| 配置项 | 说明 | 示例 |
|--------|------|------|
| API Key | RunningHub认证密钥 | RH-xxxxxxxxxxxxxxxx |
| Workflow ID | 工作流ID | 2044707038609018882 |
| 并发数 | 同时执行任务数 | 5 |

**RunningHub API调用说明**：
根据RunningHub官方文档[^1^]，调用流程如下：
1. 获取Workflow ID（从工作流页面URL中提取）
2. 获取API Key（从控制台获取32位密钥）
3. 调用创建任务接口，传入workflow_id和node_info_list
4. 通过任务ID查询执行状态
5. 获取生成结果（视频文件URL）

**ComfyUI工作流参数配置**（基于Sonic数字人模型[^2^][^3^]）：
| 参数 | 说明 | 推荐值 |
|------|------|--------|
| duration | 视频时长（秒） | 与音频时长严格一致 |
| min_resolution | 输出分辨率 | 768/896/1024 |
| expand_ratio | 人脸扩展比例 | 0.15-0.2 |
| inference_steps | 去噪步数 | 20-30 |
| dynamic_scale | 嘴部动作强度 | 1.0-1.2 |
| motion_scale | 整体动作幅度 | 1.0-1.1 |
| lip_sync_align | 嘴形对齐校准 | 开启 |
| motion_smooth | 动作平滑 | 开启 |

---

## 三、非功能需求

### 3.1 性能需求
| 指标 | 要求 |
|------|------|
| 页面加载时间 | ≤3秒 |
| 图片上传速度 | ≤10秒（5MB图片） |
| AI场景生成 | ≤30秒 |
| 文本校验分段 | ≤5秒 |
| 单段视频生成 | 音频时长的1-2倍 |
| 并发任务数 | 最多5条并行 |

### 3.2 兼容性需求
- 支持Chrome、Firefox、Safari、Edge最新两个版本
- 支持响应式布局（PC端优先，适配平板）
- 移动端可查看任务状态，不建议制作

### 3.3 安全需求
- 用户密码加密存储（bcrypt）
- API Key加密存储，前端不暴露
- 上传文件类型校验，防止恶意文件
- HTTPS全站加密
- 接口防刷限制（Rate Limiting）

### 3.4 可用性需求
- 系统可用性 ≥ 99.5%
- 数据定期备份
- 任务失败自动重试（最多3次）
- 生成中间状态可恢复

---

## 四、数据库设计

### 4.1 用户表 (users)
```sql
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) UNIQUE,
    phone VARCHAR(20) UNIQUE,
    password_hash VARCHAR(255),
    nickname VARCHAR(100),
    avatar_url TEXT,
    role ENUM('user', 'admin') DEFAULT 'user',
    status ENUM('active', 'disabled') DEFAULT 'active',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### 4.2 项目表 (projects)
```sql
CREATE TABLE projects (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id),
    name VARCHAR(255),
    original_image_url TEXT,
    processed_image_url TEXT,
    scene_type VARCHAR(50),
    scene_description TEXT,
    status ENUM('draft', 'processing', 'completed', 'failed'),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### 4.3 段落表 (segments)
```sql
CREATE TABLE segments (
    id SERIAL PRIMARY KEY,
    project_id INTEGER REFERENCES projects(id),
    sequence INTEGER,
    original_text TEXT,
    revised_text TEXT,
    duration INTEGER,
    audio_url TEXT,
    video_url TEXT,
    status ENUM('pending', 'queued', 'running', 'completed', 'failed'),
    progress INTEGER DEFAULT 0,
    error_message TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### 4.4 API配置表 (api_configs)
```sql
CREATE TABLE api_configs (
    id SERIAL PRIMARY KEY,
    config_type ENUM('image', 'text', 'digital_human'),
    provider VARCHAR(100),
    api_url TEXT,
    api_key_encrypted TEXT,
    workflow_id VARCHAR(100),
    params JSON,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

---

## 五、API接口设计

### 5.1 用户相关
```
POST   /api/auth/register        # 注册
POST   /api/auth/login           # 登录
POST   /api/auth/reset-password  # 重置密码
GET    /api/user/profile         # 获取用户信息
PUT    /api/user/profile         # 更新用户信息
```

### 5.2 项目相关
```
POST   /api/projects             # 创建项目
GET    /api/projects             # 获取项目列表
GET    /api/projects/:id         # 获取项目详情
PUT    /api/projects/:id         # 更新项目
DELETE /api/projects/:id         # 删除项目
POST   /api/projects/:id/upload  # 上传图片
POST   /api/projects/:id/scene   # 生成场景
```

### 5.3 段落相关
```
POST   /api/projects/:id/segments        # 创建段落（AI分段）
GET    /api/projects/:id/segments        # 获取段落列表
PUT    /api/segments/:id                 # 更新段落内容
POST   /api/segments/:id/generate        # 生成视频
GET    /api/segments/:id/status          # 查询生成状态
POST   /api/segments/:id/regenerate      # 重新生成
```

### 5.4 任务队列相关
```
GET    /api/queue/status           # 获取队列状态
POST   /api/queue/:id/priority     # 调整优先级
POST   /api/queue/:id/cancel       # 取消任务
```

### 5.5 后台管理
```
GET    /api/admin/users            # 用户列表
PUT    /api/admin/users/:id        # 更新用户状态
GET    /api/admin/configs          # API配置列表
PUT    /api/admin/configs/:id      # 更新API配置
POST   /api/admin/configs/test     # 测试API连接
```

---

## 六、RunningHub API集成详解

### 6.1 调用流程
```
1. 准备参数
   - workflow_id: 从RunningHub工作流页面获取
   - api_key: 从RunningHub控制台获取
   - node_info_list: 需要修改的节点参数

2. 创建任务
   POST https://www.runninghub.cn/api/task/create
   Headers: { "RH-API-KEY": "your_api_key" }
   Body: {
     "workflow_id": "2044707038609018882",
     "node_info_list": [
       {
         "node_id": "load_image_node",
         "field_name": "image",
         "value": "base64_encoded_image_or_url"
       },
       {
         "node_id": "load_audio_node", 
         "field_name": "audio",
         "value": "base64_encoded_audio_or_url"
       },
       {
         "node_id": "sonic_pre_data",
         "field_name": "duration",
         "value": 25.0
       }
     ]
   }

3. 查询任务状态
   GET https://www.runninghub.cn/api/task/status/{task_id}

4. 获取结果
   GET https://www.runninghub.cn/api/task/result/{task_id}
   Response: { "video_url": "https://.../output.mp4" }
```

### 6.2 关键节点参数映射
根据ComfyUI Sonic工作流[^2^][^3^]，关键参数节点：

| 节点名称 | 节点ID示例 | 可配置参数 |
|----------|-----------|-----------|
| Load Image | 15 | image (图片文件) |
| Load Audio | 25 | audio (音频文件) |
| SONIC_PreData | 35 | duration, min_resolution, expand_ratio, inference_steps, dynamic_scale, motion_scale |
| Sonic Inference | 45 | 自动连接，无需配置 |
| Video Combine | 55 | 输出MP4格式 |

### 6.3 错误处理
| 错误码 | 说明 | 处理方案 |
|--------|------|----------|
| 401 | API Key无效 | 检查配置，提示管理员 |
| 404 | Workflow ID不存在 | 确认工作流已发布 |
| 429 | 并发超限 | 加入队列等待 |
| 500 | 生成失败 | 自动重试，3次后标记失败 |

---

## 七、原型图说明

### 7.1 页面清单
| 页面 | 文件名 | 说明 |
|------|--------|------|
| 登录/注册页 | prototype_login.png | 用户登录入口 |
| 场景选择页 | prototype_scene.png | 上传照片并选择场景 |
| 核心制作页 | prototype_core.png | 输入文案、AI分段、声音选择 |
| 任务队列页 | prototype_queue.png | 查看生成进度和结果 |
| API配置页 | prototype_admin.png | 后台API参数配置 |
| 主流程图 | flowchart_main.png | 核心业务逻辑流程 |

### 7.2 交互说明
- **步骤导航**：顶部显示当前步骤（步骤 1/4 → 步骤 4/4）
- **表单验证**：必填项未填写时，按钮置灰并提示
- **加载状态**：AI处理时显示Loading动画
- **错误提示**：操作失败时顶部弹出错误消息
- **成功提示**：操作成功时顶部弹出成功消息

---

## 八、项目排期

### 8.1 开发阶段
| 阶段 | 周期 | 内容 |
|------|------|------|
| 第一阶段 | 2周 | 用户系统 + 基础框架搭建 |
| 第二阶段 | 3周 | 照片上传 + 场景更换功能 |
| 第三阶段 | 3周 | 核心制作界面 + AI分段功能 |
| 第四阶段 | 2周 | 任务队列 + RunningHub集成 |
| 第五阶段 | 2周 | 后台管理 + API配置 |
| 第六阶段 | 2周 | 测试优化 + 上线部署 |

### 8.2 里程碑
- **M1（第2周末）**：可登录、上传图片
- **M2（第5周末）**：可生成场景更换图片
- **M3（第8周末）**：可完成全流程制作
- **M4（第10周末）**：后台管理可用
- **M5（第14周末）**：正式上线

---

## 九、风险与应对

| 风险 | 影响 | 应对方案 |
|------|------|----------|
| AI生成效果不稳定 | 高 | 提供多次生成机会，增加人工审核环节 |
| RunningHub服务不稳定 | 高 | 配置备用工作流，实现服务降级 |
| 并发任务过多 | 中 | 限制并发数，优化队列调度算法 |
| 用户上传违规图片 | 中 | 接入内容审核API，人工复审机制 |
| 成本超支 | 中 | 设置用户每日生成限额，监控API调用量 |

---

## 十、附录

### 10.1 术语表
| 术语 | 说明 |
|------|------|
| 数字人 | 基于AI生成的虚拟人物形象，可进行口播 |
| ComfyUI | 基于节点的Stable Diffusion图形化界面 |
| Sonic | 腾讯AI Lab开源的轻量级数字人视频生成模型 |
| RunningHub | 云端ComfyUI工作流执行平台 |
| Inpainting | 图像修复技术，用于更换背景 |
| 口播 | 人物开口说话的视频形式 |

### 10.2 参考文档
- [^1^] RunningHub API文档: https://www.runninghub.cn/runninghub-api-doc-cn/
- [^2^] Sonic数字人ComfyUI配置指南 (CSDN, 2026)
- [^3^] ComfyUI数字人视频生成工作流详解 (CSDN, 2026)
- [^4^] 阿里云ComfyUI部署文档 (2026)

---

> 本文档由产品团队维护，如有变更请及时更新版本号并记录变更日志。
