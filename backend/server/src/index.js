require('dotenv').config();
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const path = require('path');
const fs = require('fs');

const { initDatabase } = require('./db');
const authRoutes = require('./routes/auth');
const projectRoutes = require('./routes/projects');
const segmentRoutes = require('./routes/segments');
const taskRoutes = require('./routes/tasks');
const sceneRoutes = require('./routes/scenes');
const adminRoutes = require('./routes/admin');
const uploadRoutes = require('./routes/upload');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(morgan('dev'));

const uploadDir = process.env.UPLOAD_DIR || './uploads';
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}
app.use('/uploads', express.static(path.join(__dirname, '..', uploadDir)));

app.use('/api/auth', authRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/segments', segmentRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/scenes', sceneRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/upload', uploadRoutes);

app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use((err, req, res, next) => {
    console.error('Error:', err.message);
    res.status(err.status || 500).json({
        success: false,
        message: err.message || '服务器内部错误'
    });
});

app.use((req, res) => {
    res.status(404).json({ success: false, message: '接口不存在' });
});

async function startServer() {
    try {
        await initDatabase();
        console.log('✓ 数据库初始化成功');

        app.listen(PORT, () => {
            console.log(`\n🚀 DigitalMuse API Server 运行中`);
            console.log(`📡 地址: http://localhost:${PORT}`);
            console.log(`📚 健康检查: http://localhost:${PORT}/api/health\n`);
        });
    } catch (error) {
        console.error('服务器启动失败:', error.message);
        process.exit(1);
    }
}

startServer();
