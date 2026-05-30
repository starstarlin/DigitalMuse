const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const { authMiddleware } = require('./auth');

const router = express.Router();
router.use(authMiddleware);

const uploadDir = process.env.UPLOAD_DIR || './uploads';
['images', 'audio', 'video'].forEach(dir => {
    const fullPath = path.join(uploadDir, dir);
    if (!fs.existsSync(fullPath)) {
        fs.mkdirSync(fullPath, { recursive: true });
    }
});

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        let subDir = 'images';
        if (file.mimetype.startsWith('audio/')) subDir = 'audio';
        else if (file.mimetype.startsWith('video/')) subDir = 'video';
        else if (file.mimetype.startsWith('image/')) subDir = 'images';

        const userDir = path.join(uploadDir, subDir, req.user.id.toString());
        if (!fs.existsSync(userDir)) {
            fs.mkdirSync(userDir, { recursive: true });
        }
        cb(null, userDir);
    },
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname);
        const filename = `${uuidv4()}${ext}`;
        cb(null, filename);
    }
});

const fileFilter = (req, file, cb) => {
    const allowedImageTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    const allowedAudioTypes = ['audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/mp4'];
    const allowedVideoTypes = ['video/mp4', 'video/webm', 'video/quicktime'];

    if (allowedImageTypes.includes(file.mimetype) ||
        allowedAudioTypes.includes(file.mimetype) ||
        allowedVideoTypes.includes(file.mimetype)) {
        cb(null, true);
    } else {
        cb(new Error('不支持的文件类型'), false);
    }
};

const upload = multer({
    storage,
    fileFilter,
    limits: {
        fileSize: parseInt(process.env.MAX_FILE_SIZE) || 10 * 1024 * 1024
    }
});

router.post('/image', upload.single('image'), async (req, res, next) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: '请上传图片文件' });
        }

        const imageUrl = `/uploads/images/${req.user.id}/${req.file.filename}`;

        res.json({
            success: true,
            data: {
                url: imageUrl,
                filename: req.file.filename,
                size: req.file.size,
                mimetype: req.file.mimetype
            }
        });
    } catch (error) {
        next(error);
    }
});

router.post('/audio', upload.single('audio'), async (req, res, next) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: '请上传音频文件' });
        }

        const audioUrl = `/uploads/audio/${req.user.id}/${req.file.filename}`;

        res.json({
            success: true,
            data: {
                url: audioUrl,
                filename: req.file.filename,
                size: req.file.size,
                mimetype: req.file.mimetype
            }
        });
    } catch (error) {
        next(error);
    }
});

router.post('/video', upload.single('video'), async (req, res, next) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: '请上传视频文件' });
        }

        const videoUrl = `/uploads/video/${req.user.id}/${req.file.filename}`;

        res.json({
            success: true,
            data: {
                url: videoUrl,
                filename: req.file.filename,
                size: req.file.size,
                mimetype: req.file.mimetype
            }
        });
    } catch (error) {
        next(error);
    }
});

router.delete('/:filename', async (req, res, next) => {
    try {
        const { filename } = req.params;
        const { type = 'images' } = req.query;

        const userDir = path.join(uploadDir, type, req.user.id.toString());
        const filePath = path.join(userDir, filename);

        if (!filePath.startsWith(userDir)) {
            return res.status(400).json({ success: false, message: '无效的文件路径' });
        }

        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
            res.json({ success: true, message: '删除成功' });
        } else {
            res.status(404).json({ success: false, message: '文件不存在' });
        }
    } catch (error) {
        next(error);
    }
});

router.use((err, req, res, next) => {
    if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({ success: false, message: '文件大小超出限制' });
        }
        return res.status(400).json({ success: false, message: err.message });
    }
    if (err.message === '不支持的文件类型') {
        return res.status(400).json({ success: false, message: err.message });
    }
    next(err);
});

module.exports = router;
