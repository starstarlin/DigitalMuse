const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = 8080;

// 中间件：解析静态文件
app.use(express.static(path.join(__dirname, '..')));

// 特殊处理模拟上传图片的请求
app.get('/uploads/processed-*', (req, res) => {
    // 返回一个1x1像素的透明GIF作为占位符
    const gifBuffer = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
    res.set('Content-Type', 'image/gif');
    res.set('Access-Control-Allow-Origin', '*');
    res.send(gifBuffer);
});

// 主页路由
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'index.html'));
});

// 特定路径返回index.html (用于SPA路由)
app.get('*', (req, res) => {
    if (req.path.endsWith('.html') || req.path === '/') {
        res.sendFile(path.join(__dirname, '..', 'index.html'));
    } else {
        // 对于其他非上传图片的请求，返回错误（因为我们只有mock服务器在另一个端口）
        if (req.path.startsWith('/uploads/')) {
            // 如果是上传图片请求，使用上面的中间件处理
            return; // 请求会被上面的路由处理
        } else {
            res.status(404).json({ error: 'Not found - use mock server at port 3001' });
        }
    }
});

app.listen(PORT, () => {
    console.log('\n🚀 DigitalMuse Frontend Server 运行中');
    console.log(`📡 地址: http://localhost:${PORT}`);
    console.log(`📋 访问: http://localhost:${PORT}/index.html\n`);
});