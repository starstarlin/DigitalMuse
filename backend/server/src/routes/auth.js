const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { query } = require('../db');

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'default_secret_key';
const JWT_EXPIRES_IN = '7d';

/**
 * 判断是否为开发环境。
 * 给小白的解释：测试入口只应该在本地开发时存在，线上（production）必须禁用，避免安全风险。
 */
function isDevMode() {
    return process.env.NODE_ENV !== 'production';
}

/**
 * 判断请求是否来自本机（localhost）。
 * 给小白的解释：为了安全，测试入口只允许你自己电脑访问，别人机器访问会被拒绝。
 */
function isLocalRequest(req) {
    const ip = req.ip || req.connection?.remoteAddress || '';
    return (
        ip === '127.0.0.1' ||
        ip === '::1' ||
        ip === '::ffff:127.0.0.1' ||
        ip.endsWith('127.0.0.1')
    );
}

/**
 * 生成 JWT Token 并返回统一的登录响应结构。
 * 给小白的解释：无论是正常登录，还是“测试入口登录”，最终都要返回同样结构，让前端通用处理。
 */
function buildLoginResponse(user) {
    const token = jwt.sign(
        { id: user.id, email: user.email, role: user.role },
        JWT_SECRET,
        { expiresIn: JWT_EXPIRES_IN }
    );

    return {
        success: true,
        message: '登录成功',
        data: {
            token,
            user: {
                id: user.id,
                email: user.email,
                nickname: user.nickname,
                role: user.role
            }
        }
    };
}

router.post('/register', async (req, res, next) => {
    try {
        const { email, password, nickname, phone } = req.body;

        if (!email || !password || !nickname) {
            return res.status(400).json({ success: false, message: '邮箱、密码和昵称为必填项' });
        }

        if (password.length < 6) {
            return res.status(400).json({ success: false, message: '密码至少6位' });
        }

        const existingUser = await query('SELECT id FROM users WHERE email = $1', [email]);
        if (existingUser.rows.length > 0) {
            return res.status(400).json({ success: false, message: '该邮箱已注册' });
        }

        const passwordHash = await bcrypt.hash(password, 10);

        const result = await query(
            `INSERT INTO users (email, password_hash, nickname, phone)
             VALUES ($1, $2, $3, $4)
             RETURNING id, email, nickname, role, status, created_at`,
            [email, passwordHash, nickname, phone || null]
        );

        const user = result.rows[0];
        const token = jwt.sign(
            { id: user.id, email: user.email, role: user.role },
            JWT_SECRET,
            { expiresIn: JWT_EXPIRES_IN }
        );

        res.status(201).json({
            success: true,
            message: '注册成功',
            data: {
                token,
                user: {
                    id: user.id,
                    email: user.email,
                    nickname: user.nickname,
                    role: user.role
                }
            }
        });
    } catch (error) {
        next(error);
    }
});

router.post('/login', async (req, res, next) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({ success: false, message: '邮箱和密码为必填项' });
        }

        const result = await query(
            'SELECT id, email, password_hash, nickname, role, status FROM users WHERE email = $1',
            [email]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({ success: false, message: '邮箱或密码错误' });
        }

        const user = result.rows[0];

        if (user.status === 'disabled') {
            return res.status(403).json({ success: false, message: '账号已被禁用' });
        }

        const isValidPassword = await bcrypt.compare(password, user.password_hash);
        if (!isValidPassword) {
            return res.status(401).json({ success: false, message: '邮箱或密码错误' });
        }

        res.json(buildLoginResponse(user));
    } catch (error) {
        next(error);
    }
});

/**
 * 测试入口：一键创建/重置测试账号并直接登录（只在开发环境 & 仅允许本机访问）。
 * 给小白的解释：
 * - 你点击“登录超级用户/管理员/普通用户”时，可能数据库里根本没有这些账号
 * - 这个接口会帮你把账号“准备好”，然后返回 token，让你直接进系统
 */
router.post('/dev/test-login', async (req, res, next) => {
    try {
        if (!isDevMode()) {
            return res.status(404).json({ success: false, message: '接口不存在' });
        }
        if (!isLocalRequest(req)) {
            return res.status(403).json({ success: false, message: '禁止访问' });
        }

        const { email } = req.body;
        const testUsers = {
            'superuser@example.com': { password: 'super123456', nickname: '超级管理员', role: 'admin' },
            'admin@example.com': { password: 'admin123456', nickname: '管理员', role: 'admin' },
            'test@example.com': { password: 'test123456', nickname: '测试用户', role: 'user' }
        };

        const selected = testUsers[email];
        if (!selected) {
            return res.status(400).json({ success: false, message: '不支持的测试账号' });
        }

        const passwordHash = await bcrypt.hash(selected.password, 10);

        const upsertResult = await query(
            `INSERT INTO users (email, password_hash, nickname, role, status)
             VALUES ($1, $2, $3, $4, 'active')
             ON CONFLICT (email) DO UPDATE SET
               password_hash = EXCLUDED.password_hash,
               nickname = EXCLUDED.nickname,
               role = EXCLUDED.role,
               status = 'active'
             RETURNING id, email, nickname, role, status`,
            [email, passwordHash, selected.nickname, selected.role]
        );

        res.json(buildLoginResponse(upsertResult.rows[0]));
    } catch (error) {
        next(error);
    }
});

function authMiddleware(req, res, next) {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ success: false, message: '未提供认证令牌' });
    }

    const token = authHeader.substring(7);

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded;
        next();
    } catch (error) {
        if (error.name === 'TokenExpiredError') {
            return res.status(401).json({ success: false, message: '令牌已过期' });
        }
        return res.status(401).json({ success: false, message: '无效的认证令牌' });
    }
}

router.get('/profile', authMiddleware, async (req, res, next) => {
    try {
        const result = await query(
            'SELECT id, email, nickname, phone, avatar_url, role, status, created_at FROM users WHERE id = $1',
            [req.user.id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: '用户不存在' });
        }

        res.json({ success: true, data: result.rows[0] });
    } catch (error) {
        next(error);
    }
});

router.put('/profile', authMiddleware, async (req, res, next) => {
    try {
        const { nickname, phone, avatar_url, password } = req.body;
        const updates = [];
        const values = [];
        let paramCount = 1;

        if (nickname) {
            updates.push(`nickname = $${paramCount++}`);
            values.push(nickname);
        }
        if (phone !== undefined) {
            updates.push(`phone = $${paramCount++}`);
            values.push(phone || null);
        }
        if (avatar_url !== undefined) {
            updates.push(`avatar_url = $${paramCount++}`);
            values.push(avatar_url || null);
        }
        if (password) {
            const passwordHash = await bcrypt.hash(password, 10);
            updates.push(`password_hash = $${paramCount++}`);
            values.push(passwordHash);
        }

        if (updates.length === 0) {
            return res.status(400).json({ success: false, message: '没有需要更新的字段' });
        }

        values.push(req.user.id);
        const result = await query(
            `UPDATE users SET ${updates.join(', ')} WHERE id = $${paramCount}
             RETURNING id, email, nickname, phone, avatar_url, role, status`,
            values
        );

        res.json({ success: true, message: '更新成功', data: result.rows[0] });
    } catch (error) {
        next(error);
    }
});

module.exports = router;
module.exports.authMiddleware = authMiddleware;
