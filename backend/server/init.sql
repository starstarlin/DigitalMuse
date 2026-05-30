-- ============================================
-- DigitalMuse 数字人制作平台 - 数据库初始化脚本
-- ============================================

-- 创建数据库（需要超级用户权限）
-- CREATE DATABASE digital_muse;

-- 连接到 digital_muse 数据库后执行以下脚本

-- ============================================
-- 1. 用户表 (users)
-- ============================================
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    phone VARCHAR(20) UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    nickname VARCHAR(100) NOT NULL,
    avatar_url TEXT,
    role VARCHAR(20) DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- 2. 项目表 (projects)
-- ============================================
CREATE TABLE IF NOT EXISTS projects (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    original_image_url TEXT,
    processed_image_url TEXT,
    scene_type VARCHAR(50),
    scene_description TEXT,
    script_text TEXT,
    action_text TEXT,
    status VARCHAR(20) DEFAULT 'draft' CHECK (status IN ('draft', 'processing', 'completed', 'failed')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- 3. 段落表 (segments)
-- ============================================
CREATE TABLE IF NOT EXISTS segments (
    id SERIAL PRIMARY KEY,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    sequence INTEGER NOT NULL,
    original_text TEXT NOT NULL,
    revised_text TEXT NOT NULL,
    duration INTEGER DEFAULT 0,
    audio_url TEXT,
    video_url TEXT,
    voice_type VARCHAR(20) DEFAULT 'female',
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'queued', 'running', 'completed', 'failed')),
    progress INTEGER DEFAULT 0,
    error_message TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- 4. API配置表 (api_configs)
-- ============================================
CREATE TABLE IF NOT EXISTS api_configs (
    id SERIAL PRIMARY KEY,
    config_type VARCHAR(50) NOT NULL CHECK (config_type IN ('image', 'text', 'digital_human')),
    provider VARCHAR(100),
    api_url TEXT,
    api_key_encrypted TEXT,
    workflow_id VARCHAR(100),
    params JSONB,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- 5. 任务队列表 (task_queue)
-- ============================================
CREATE TABLE IF NOT EXISTS task_queue (
    id SERIAL PRIMARY KEY,
    segment_id INTEGER NOT NULL REFERENCES segments(id) ON DELETE CASCADE,
    external_task_id VARCHAR(100),
    priority INTEGER DEFAULT 0,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed', 'cancelled')),
    result_data JSONB,
    retry_count INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- 6. 任务表 (tasks) - 新增
-- ============================================
CREATE TABLE IF NOT EXISTS tasks (
    id SERIAL PRIMARY KEY,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    segment_id INTEGER REFERENCES segments(id) ON DELETE SET NULL,
    rh_task_id VARCHAR(100),
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'queued', 'running', 'completed', 'failed', 'stopped')),
    progress INTEGER DEFAULT 0,
    progress_text VARCHAR(100),
    action_text TEXT,
    voice_type VARCHAR(20) DEFAULT 'female',
    result_url TEXT,
    error_message TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- 索引创建
-- ============================================
CREATE INDEX IF NOT EXISTS idx_projects_user_id ON projects(user_id);
CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);
CREATE INDEX IF NOT EXISTS idx_segments_project_id ON segments(project_id);
CREATE INDEX IF NOT EXISTS idx_segments_status ON segments(status);
CREATE INDEX IF NOT EXISTS idx_task_queue_status ON task_queue(status);
CREATE INDEX IF NOT EXISTS idx_task_queue_segment_id ON task_queue(segment_id);
CREATE INDEX IF NOT EXISTS idx_tasks_project_id ON tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_rh_task_id ON tasks(rh_task_id);

-- ============================================
-- 插入默认管理员账号
-- 密码: admin123456
-- ============================================
INSERT INTO users (email, password_hash, nickname, role)
VALUES ('admin@example.com', '$2a$10$XQxBtXKAQqZB5pN8p3wJ/.rQZ5vYFzYNj3R9J3cDZFdxpLPLqLqLi', '管理员', 'admin')
ON CONFLICT (email) DO NOTHING;

-- ============================================
-- 插入默认API配置示例
-- ============================================
INSERT INTO api_configs (config_type, provider, api_url, params, is_active)
VALUES
    ('text', 'DashScope-Qwen', 'https://dashscope.aliyuncs.com/compatible-mode/v1', '{"model": "qwen-max", "max_tokens": 2000}', true),
    ('digital_human', 'RunningHub', 'https://www.runninghub.cn/api', '{"workflow_id": "2044707038609018882", "concurrency": 5}', true),
    ('image', '即梦AI-图片生成4.6', 'https://ark.cn-beijing.volces.com/api/v3/images/generations', '{"model": "nova-ptc-2024-07-01", "jinengai_api_url": "https://ark.cn-beijing.volces.com/api/v3/images/generations", "jinengai_model": "nova-ptc-2024-07-01"}', true)
ON CONFLICT DO NOTHING;

-- ============================================
-- 更新updated_at的触发器函数
-- ============================================
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

-- 为相关表创建更新触发器
DROP TRIGGER IF EXISTS update_users_updated_at ON users;
CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_projects_updated_at ON projects;
CREATE TRIGGER update_projects_updated_at BEFORE UPDATE ON projects
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_segments_updated_at ON segments;
CREATE TRIGGER update_segments_updated_at BEFORE UPDATE ON segments
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_task_queue_updated_at ON task_queue;
CREATE TRIGGER update_task_queue_updated_at BEFORE UPDATE ON task_queue
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_tasks_updated_at ON tasks;
CREATE TRIGGER update_tasks_updated_at BEFORE UPDATE ON tasks
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
