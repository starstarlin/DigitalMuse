const express = require('express');
const { query } = require('../db');
const { authMiddleware } = require('./auth');
const axios = require('axios');
const { generateImage, parseAkSk } = require('../services/jimengVisual');
const { signVolcRequest } = require('../utils/volcSignature');

const router = express.Router();
router.use(authMiddleware);

/**
 * 判断一个字符串“看起来像不像”base64。
 * 给小白的解释：有些人会把 key 用 base64 复制粘贴进来，这不是加密，只是编码；
 * 如果我们识别出来，就可以先解码再用。
 */
function looksLikeBase64(str) {
    if (!str || typeof str !== 'string') return false;
    const s = str.trim();
    if (s.length < 16) return false;
    return /^[A-Za-z0-9+/]+={0,2}$/.test(s);
}

function decodeBase64Layer(value) {
    const raw = String(value || '').trim();
    if (!looksLikeBase64(raw)) return raw;

    try {
        const padded = raw.padEnd(Math.ceil(raw.length / 4) * 4, '=');
        const decoded = Buffer.from(padded, 'base64').toString('utf8').trim();
        const printableRatio = decoded.length
            ? decoded.replace(/[^\x20-\x7E]/g, '').length / decoded.length
            : 0;

        return decoded.length >= 8 && printableRatio > 0.9 ? decoded : raw;
    } catch (e) {
        return raw;
    }
}

/**
 * 规范化 API Key（兼容明文/ base64 两种输入）。
 * 给小白的解释：你输入什么我们都接收，但会尽量把它变成第三方真正能用的 key。
 */
function normalizeApiKey(apiKey) {
    if (!apiKey || typeof apiKey !== 'string') return '';
    const raw = apiKey.trim();
    if (!raw.includes(':')) return decodeBase64Layer(raw);
    const [ak, ...rest] = raw.split(':');
    return `${ak.trim()}:${rest.join(':').trim()}`;
}

/**
 * 把 URL 的末尾斜杠去掉，避免拼接路径变成 //。
 */
function trimTrailingSlash(url) {
    return String(url || '').trim().replace(/\/+$/, '');
}

async function testIamSignature(apiKey) {
    const creds = parseAkSk(apiKey);
    if (!creds) return { ok: false, reason: 'missing_aksk' };

    const host = 'iam.volcengineapi.com';
    const queryParams = { Action: 'ListUsers', Version: '2018-01-01', Limit: 1, Offset: 0 };
    const headers = signVolcRequest({
        method: 'GET',
        host,
        path: '/',
        query: queryParams,
        headers: {},
        body: '',
        service: 'iam',
        region: 'cn-beijing',
        accessKeyId: creds.accessKeyId,
        secretAccessKey: creds.secretAccessKey,
        contentType: 'application/x-www-form-urlencoded'
    });

    await axios.get(`https://${host}/`, {
        params: queryParams,
        headers,
        timeout: 15000
    });

    return { ok: true };
}

function buildModelListUrls(apiUrl) {
    try {
        const u = new URL(apiUrl);
        const origin = u.origin;
        const candidates = new Set();

        candidates.add(`${origin}/api/v3/models`);
        candidates.add(`${origin}/api/v1/models`);

        const parts = u.pathname.split('/').filter(Boolean);
        const apiIndex = parts.findIndex(p => p === 'api');
        if (apiIndex >= 0 && parts.length >= apiIndex + 2) {
            const prefix = `/${parts.slice(0, apiIndex + 2).join('/')}`;
            candidates.add(`${origin}${prefix}/models`);
        }

        return Array.from(candidates);
    } catch (e) {
        return [];
    }
}

function extractModelIds(payload, limit = 8) {
    const data = payload?.data;
    if (Array.isArray(data)) {
        const ids = data
            .map(item => item?.id || item?.model || item?.name)
            .filter(Boolean)
            .slice(0, limit);
        return ids;
    }
    if (Array.isArray(payload?.models)) {
        const ids = payload.models
            .map(item => item?.id || item?.model || item?.name)
            .filter(Boolean)
            .slice(0, limit);
        return ids;
    }
    return [];
}

/**
 * 把上游返回的错误信息“尽量变成可读文本”。
 * 给小白的解释：有些接口会返回一个 JSON 对象当错误，我们要把它转成字符串，不然会看到 [object Object]。
 */
function toReadableErrorMessage(value) {
    if (!value) return '';
    if (typeof value === 'string') return value;
    try {
        return JSON.stringify(value);
    } catch (e) {
        return String(value);
    }
}

function maskSecret(value, { showStart = 4, showEnd = 2 } = {}) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    if (raw.length <= showStart + showEnd) return '*'.repeat(Math.max(raw.length, 4));
    return `${raw.slice(0, showStart)}${'*'.repeat(Math.max(4, raw.length - showStart - showEnd))}${raw.slice(-showEnd)}`;
}

function maskApiKeyForDisplay(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    if (raw.includes(':')) {
        const [accessKeyId, ...rest] = raw.split(':');
        return `${maskSecret(accessKeyId, { showStart: 4, showEnd: 2 })}:${maskSecret(rest.join(':'), { showStart: 0, showEnd: 2 })}`;
    }
    return maskSecret(raw, { showStart: 4, showEnd: 4 });
}

function serializeConfig(config) {
    const rawKey = String(config?.api_key_encrypted || '').trim();
    return {
        ...config,
        api_key_encrypted: '',
        has_api_key: !!rawKey,
        api_key_mode: rawKey.includes(':') ? 'aksk' : (rawKey ? 'token' : 'none'),
        api_key_masked: maskApiKeyForDisplay(rawKey)
    };
}

async function getLatestConfigByType(configType) {
    if (!configType) return null;
    const result = await query(
        `SELECT * FROM api_configs
         WHERE config_type = $1
         ORDER BY is_active DESC, created_at DESC
         LIMIT 1`,
        [configType]
    );
    return result.rows[0] || null;
}

function mergeConfigPayload(savedConfig, payload = {}) {
    const saved = savedConfig && typeof savedConfig === 'object' ? savedConfig : {};
    const rawApiKey = typeof payload.api_key === 'string' ? payload.api_key.trim() : payload.api_key;
    const rawWorkflowId = typeof payload.workflow_id === 'string' ? payload.workflow_id.trim() : payload.workflow_id;

    return {
        config_type: payload.config_type || saved.config_type || '',
        provider: payload.provider || saved.provider || '',
        api_url: payload.api_url || saved.api_url || '',
        api_key: rawApiKey ? rawApiKey : String(saved.api_key_encrypted || '').trim(),
        workflow_id: rawWorkflowId ? rawWorkflowId : String(saved.workflow_id || '').trim(),
        params: {
            ...(saved.params || {}),
            ...(payload.params || {})
        }
    };
}

router.use((req, res, next) => {
    if (!['admin', 'superuser'].includes(req.user.role)) {
        return res.status(403).json({ success: false, message: '需要管理员权限' });
    }
    next();
});

router.get('/users', async (req, res, next) => {
    try {
        const { page = 1, limit = 20, status, role } = req.query;
        const offset = (page - 1) * limit;

        let whereClause = 'WHERE 1=1';
        const values = [];
        let paramCount = 1;

        if (status) {
            whereClause += ` AND status = $${paramCount++}`;
            values.push(status);
        }
        if (role) {
            whereClause += ` AND role = $${paramCount++}`;
            values.push(role);
        }

        values.push(limit, offset);
        const result = await query(
            `SELECT id, email, nickname, phone, role, status, created_at, updated_at
             FROM users ${whereClause}
             ORDER BY created_at DESC
             LIMIT $${paramCount++} OFFSET $${paramCount}`,
            values
        );

        const countResult = await query(
            `SELECT COUNT(*) as total FROM users ${whereClause}`,
            values.slice(0, -2)
        );

        res.json({
            success: true,
            data: {
                users: result.rows,
                pagination: {
                    page: parseInt(page),
                    limit: parseInt(limit),
                    total: parseInt(countResult.rows[0].total)
                }
            }
        });
    } catch (error) {
        next(error);
    }
});

router.put('/users/:id', async (req, res, next) => {
    try {
        const { id } = req.params;
        const { role, status } = req.body;

        const updates = [];
        const values = [];
        let paramCount = 1;

        if (role) { updates.push(`role = $${paramCount++}`); values.push(role); }
        if (status) { updates.push(`status = $${paramCount++}`); values.push(status); }

        if (updates.length === 0) {
            return res.status(400).json({ success: false, message: '没有需要更新的字段' });
        }

        values.push(id);
        const result = await query(
            `UPDATE users SET ${updates.join(', ')} WHERE id = $${paramCount} RETURNING id, email, nickname, role, status`,
            values
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: '用户不存在' });
        }

        res.json({ success: true, data: result.rows[0] });
    } catch (error) {
        next(error);
    }
});

router.get('/configs', async (req, res, next) => {
    try {
        const { type } = req.query;

        let whereClause = '';
        const values = [];

        if (type) {
            whereClause = 'WHERE config_type = $1';
            values.push(type);
        }

        const result = await query(
            `SELECT * FROM api_configs ${whereClause} ORDER BY config_type, is_active, created_at`,
            values
        );

        res.json({ success: true, data: result.rows.map(serializeConfig) });
    } catch (error) {
        next(error);
    }
});

router.post('/configs', async (req, res, next) => {
    try {
        const { config_type, provider, api_url, api_key, workflow_id, params, is_active } = req.body;

        if (!config_type || !provider) {
            return res.status(400).json({ success: false, message: '配置类型和提供商为必填项' });
        }

        const normalizedApiKey = typeof api_key === 'string' ? api_key.trim() : api_key;
        const normalizedWorkflowId = typeof workflow_id === 'string' ? workflow_id.trim() : workflow_id;

        const result = await query(
            `INSERT INTO api_configs (config_type, provider, api_url, api_key_encrypted, workflow_id, params, is_active)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             RETURNING *`,
            [config_type, provider, api_url, normalizedApiKey || null, normalizedWorkflowId || null, params || {}, is_active !== false]
        );

        res.status(201).json({ success: true, data: serializeConfig(result.rows[0]) });
    } catch (error) {
        next(error);
    }
});

router.put('/configs/:id', async (req, res, next) => {
    try {
        const { id } = req.params;
        const { provider, api_url, api_key, workflow_id, params, is_active } = req.body;
        const rawApiKey = typeof api_key === 'string' ? api_key.trim() : api_key;
        const rawWorkflowId = typeof workflow_id === 'string' ? workflow_id.trim() : workflow_id;

        const updates = [];
        const values = [];
        let paramCount = 1;

        if (provider) { updates.push(`provider = $${paramCount++}`); values.push(provider); }
        if (api_url !== undefined) { updates.push(`api_url = $${paramCount++}`); values.push(api_url); }
        if (api_key !== undefined && rawApiKey) {
            updates.push(`api_key_encrypted = $${paramCount++}`);
            values.push(rawApiKey);
        }
        if (workflow_id !== undefined && rawWorkflowId) {
            updates.push(`workflow_id = $${paramCount++}`);
            values.push(rawWorkflowId);
        }
        if (params !== undefined) { updates.push(`params = $${paramCount++}`); values.push(params); }
        if (is_active !== undefined) { updates.push(`is_active = $${paramCount++}`); values.push(is_active); }

        if (updates.length === 0) {
            return res.status(400).json({ success: false, message: '没有需要更新的字段' });
        }

        values.push(id);
        const result = await query(
            `UPDATE api_configs SET ${updates.join(', ')} WHERE id = $${paramCount} RETURNING *`,
            values
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: '配置不存在' });
        }

        res.json({ success: true, data: serializeConfig(result.rows[0]) });
    } catch (error) {
        next(error);
    }
});

/**
 * 测试 API 配置是否可用。
 * 给小白的解释：
 * - 你点“测试API”时，前端会请求这个接口
 * - 后端会用你当前填写的 url/key/model 进行一次“最小请求”，看看能不能通
 * - 如果通了就返回 success:true，否则返回 success:false + 具体原因
 */
router.post('/test-api', async (req, res) => {
    const { config_type } = req.body || {};

    if (!config_type) {
        return res.status(400).json({ success: false, message: 'config_type 为必填项' });
    }

    try {
        const savedConfig = await getLatestConfigByType(config_type);
        const { provider, api_url, api_key, params, workflow_id } = mergeConfigPayload(savedConfig, req.body || {});

        if (config_type === 'image') {
            if (!api_url || !api_key) {
                return res.status(400).json({ success: false, message: '图像API需要 api_url 与 api_key' });
            }

            const url = trimTrailingSlash(api_url);
            const key = normalizeApiKey(api_key);
            let model = params?.req_key || params?.model || params?.jinengai_model || 'jimeng_t2i_v40';
            if (String(provider || '').includes('4.6') && model === 'jimeng_t2i_v40') {
                model = 'jimeng_seedream46_cvtob';
            }

            const visualHint =
                url.toLowerCase().includes('visual.volcengineapi.com') ||
                model.toLowerCase().includes('jimeng') ||
                !!parseAkSk(api_key);

            if (visualHint) {
                try {
                    await generateImage({
                        imageUrls: [],
                        prompt: 'test',
                        reqKey: model,
                        apiKey: api_key,
                        region: process.env.VOLC_REGION || 'cn-north-1',
                        maxRetries: 8,
                        intervalMs: 2500
                    });
                    return res.json({ success: true, message: `${provider || '图像'} API 连接测试成功` });
                } catch (e) {
                    const msg = e?.message || '连接测试失败';
                    if (/上游HTTP\s+401/.test(msg) && /Access Denied/i.test(msg) && parseAkSk(api_key)) {
                        try {
                            await testIamSignature(api_key);
                            return res.status(200).json({
                                success: false,
                                message: `${msg}（AK/SK 签名校验通过，但当前账号/子账号可能未开通或无权限调用视觉服务 cv。请在 IAM 给该用户添加视觉/即梦相关策略，或使用主账号密钥重试。）`
                            });
                        } catch (iamErr) {
                            const iamMsg = iamErr?.response?.data?.Message || iamErr?.response?.data?.message || iamErr?.message || '未知错误';
                            return res.status(200).json({
                                success: false,
                                message: `${msg}（同时 IAM 签名调用失败：${iamMsg}。更像是 AK/SK 错误或签名不匹配。）`
                            });
                        }
                    }

                    return res.status(200).json({ success: false, message: msg });
                }
            }

            const requestBody = {
                model,
                prompt: 'test',
                n: 1,
                size: '1024x1024',
                response_format: 'url'
            };

            let response;
            try {
                response = await axios.post(url, requestBody, {
                    headers: {
                        Authorization: `Bearer ${key}`,
                        'Content-Type': 'application/json'
                    },
                    timeout: 20000
                });
            } catch (err) {
                const upstreamStatus = err.response?.status;
                const upstreamBody = err.response?.data;
                const upstreamCode = upstreamBody?.code;

                if (upstreamStatus === 404 && upstreamCode && String(upstreamCode).includes('InvalidEndpointOrModel.NotFound')) {
                    const fallbackModels = ['nova-ptc-2024-07-01'];
                    for (const fallbackModel of fallbackModels) {
                        try {
                            const r = await axios.post(
                                url,
                                { ...requestBody, model: fallbackModel },
                                {
                                    headers: {
                                        Authorization: `Bearer ${key}`,
                                        'Content-Type': 'application/json'
                                    },
                                    timeout: 20000
                                }
                            );

                            const fallbackImageUrl = r.data?.data?.[0]?.url || r.data?.data?.[0]?.b64_json;
                            if (fallbackImageUrl) {
                                return res.json({
                                    success: true,
                                    message: `测试通过，但模型ID ${model} 不可用；已用可用模型 ${fallbackModel} 测试成功，请把模型ID改为 ${fallbackModel}`
                                });
                            }
                        } catch (e) {
                            // ignore
                        }
                    }

                    const listUrls = buildModelListUrls(url);
                    for (const listUrl of listUrls) {
                        try {
                            const listResp = await axios.get(listUrl, {
                                headers: {
                                    Authorization: `Bearer ${key}`
                                },
                                timeout: 15000
                            });
                            const ids = extractModelIds(listResp.data);
                            if (ids.length) {
                                return res.status(200).json({
                                    success: false,
                                    message: `模型ID ${model} 不存在或无权限。你的账号可用模型ID示例：${ids.join(', ')}（请在方舟控制台里找到即梦模型对应的 Model ID 再填写）`
                                });
                            }
                        } catch (e) {
                            // ignore
                        }
                    }
                }

                throw err;
            }

            const imageUrl = response.data?.data?.[0]?.url || response.data?.data?.[0]?.b64_json;
            if (!imageUrl) {
                return res.status(200).json({ success: false, message: '图像接口返回成功，但没有拿到图片URL（data[0].url）' });
            }

            return res.json({ success: true, message: `${provider || '图像'} API 连接测试成功` });
        }

        if (config_type === 'text') {
            if (!api_url || !api_key) {
                return res.status(400).json({ success: false, message: '文本API需要 api_url 与 api_key' });
            }

            const base = trimTrailingSlash(api_url);
            const url = `${base}/chat/completions`;
            const key = normalizeApiKey(api_key);
            const model = params?.model || 'qwen-plus';

            const response = await axios.post(
                url,
                {
                    model,
                    messages: [{ role: 'user', content: 'test' }],
                    max_tokens: 16,
                    temperature: 0
                },
                {
                    headers: {
                        Authorization: `Bearer ${key}`,
                        'Content-Type': 'application/json'
                    },
                    timeout: 20000
                }
            );

            const text = response.data?.choices?.[0]?.message?.content;
            if (!text) {
                return res.status(200).json({ success: false, message: '文本接口返回成功，但没有拿到 choices[0].message.content' });
            }

            return res.json({ success: true, message: `${provider || '文本'} API 连接测试成功` });
        }

        if (config_type === 'digital_human') {
            if (!api_key || !workflow_id) {
                return res.status(400).json({ success: false, message: '数字人API需要 api_key 与 workflow_id' });
            }

            return res.json({ success: true, message: 'RunningHub 配置字段校验通过（未实际发起任务）' });
        }

        return res.status(400).json({ success: false, message: `不支持的 config_type: ${config_type}` });
    } catch (error) {
        const upstreamStatus = error.response?.status;
        const upstreamBody = error.response?.data;
        const msg = toReadableErrorMessage(upstreamBody?.message || upstreamBody?.error || upstreamBody || error.message);

        return res.status(200).json({
            success: false,
            message: `连接测试失败${upstreamStatus ? `（上游HTTP ${upstreamStatus}）` : ''}: ${msg}`
        });
    }
});

router.get('/stats', async (req, res, next) => {
    try {
        const userCount = await query('SELECT COUNT(*) as count FROM users');
        const projectCount = await query('SELECT COUNT(*) as count FROM projects');
        const segmentCount = await query('SELECT COUNT(*) as count FROM segments');
        const runningTasks = await query("SELECT COUNT(*) as count FROM task_queue WHERE status = 'running'");

        res.json({
            success: true,
            data: {
                users: parseInt(userCount.rows[0].count),
                projects: parseInt(projectCount.rows[0].count),
                segments: parseInt(segmentCount.rows[0].count),
                runningTasks: parseInt(runningTasks.rows[0].count)
            }
        });
    } catch (error) {
        next(error);
    }
});

module.exports = router;
