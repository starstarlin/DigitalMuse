const express = require('express');
const { query } = require('../db');
const { authMiddleware } = require('./auth');
const axios = require('axios');
const { generateImage, generateImageDetailed, parseAkSk } = require('../services/jimengVisual');

const router = express.Router();
router.use(authMiddleware);

/**
 * 判断一个字符串“看起来像不像”base64。
 * 给小白的解释：有些配置里把 key 用 base64 “包了一层”（不是加密，只是编码），
 * 我们需要先识别出来再解码，否则第三方接口会认为 key 不对。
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
 * 把 api_key_encrypted 变成真正可用的 key（兼容“直接存明文”和“存 base64 编码”两种情况）。
 * 给小白的解释：无论你后台存的是明文 key，还是 base64 形式，我们都尽量还原成能直接用的 key。
 */
function normalizeApiKey(apiKeyEncrypted) {
    if (!apiKeyEncrypted || typeof apiKeyEncrypted !== 'string') return '';
    const raw = apiKeyEncrypted.trim();
    if (!raw.includes(':')) return decodeBase64Layer(raw);
    const [ak, ...rest] = raw.split(':');
    return `${ak.trim()}:${rest.join(':').trim()}`;
}

/**
 * 把前端传来的 api_config 规范化为后端统一结构。
 * 给小白的解释：前端字段叫 provider/type/url/key/model，但后端数据库字段叫 provider/api_url/api_key_encrypted/params。
 * 这里做一次“翻译”，让后端处理更稳定。
 */
function buildImageConfigFromRequest(apiConfig) {
    if (!apiConfig || typeof apiConfig !== 'object') return null;
    const provider = apiConfig.provider || apiConfig.type;
    const apiUrl = apiConfig.api_url || apiConfig.url;
    const apiKey = apiConfig.api_key_encrypted || apiConfig.key;
    const model = apiConfig.model;

    if (!provider && !apiUrl && !apiKey && !model) return null;

    return {
        provider: provider || '',
        api_url: apiUrl || '',
        api_key_encrypted: apiKey || '',
        params: model ? { model } : {}
    };
}

/**
 * 合并“数据库配置”和“前端临时配置”。
 * 给小白的解释：优先用数据库里你在管理后台保存的配置；如果数据库缺字段，再用前端传来的补齐。
 */
function mergeImageConfigs(dbConfig, requestConfig) {
    const a = dbConfig && typeof dbConfig === 'object' ? dbConfig : {};
    const b = requestConfig && typeof requestConfig === 'object' ? requestConfig : {};
    return {
        ...b,
        ...a,
        params: {
            ...(b.params || {}),
            ...(a.params || {})
        }
    };
}

/**
 * 判断当前配置是否应该走“即梦（火山方舟 images/generations）”的调用方式。
 * 给小白的解释：同一个“图像生成”功能，可能对接不同厂商；这里根据配置内容自动识别。
 */
function shouldUseJimeng(imageConfig) {
    const provider = `${imageConfig?.provider || ''}`.toLowerCase();
    const apiUrl = `${imageConfig?.params?.jinengai_api_url || imageConfig?.api_url || ''}`.toLowerCase();
    const model = `${imageConfig?.params?.model || imageConfig?.params?.jinengai_model || ''}`.toLowerCase();

    return (
        provider.includes('即梦') ||
        provider.includes('jimeng') ||
        provider.includes('jineng') ||
        apiUrl.includes('/images/generations') ||
        model.includes('jimeng')
    );
}

function shouldUseJimengVisual(imageConfig, apiKey) {
    const apiUrl = `${imageConfig?.api_url || imageConfig?.params?.jinengai_api_url || ''}`.toLowerCase();
    const provider = `${imageConfig?.provider || ''}`.toLowerCase();
    const model = `${imageConfig?.params?.req_key || imageConfig?.params?.model || ''}`.toLowerCase();

    if (apiUrl.includes('visual.volcengineapi.com')) return true;
    if (model.includes('jimeng_t2i') || model.includes('jimeng')) return true;

    const creds = parseAkSk(apiKey);
    if (creds && provider.includes('即梦')) return true;

    return false;
}

async function getAPIConfig(configType) {
    try {
        // 首先尝试从数据库获取配置
        const result = await query(
            'SELECT * FROM api_configs WHERE config_type = $1 AND is_active = true ORDER BY created_at DESC LIMIT 1',
            [configType]
        );

        if (result.rows.length > 0) {
            return result.rows[0];
        }
    } catch (error) {
        console.warn(`获取数据库配置失败 (${configType}):`, error.message);
    }

    // 如果数据库中没有配置，则返回基于环境变量的虚拟配置
    if (configType === 'image') {
        const provider = process.env.IMAGE_SERVICE_TYPE || 'generic';
        const providerText = `${provider}`.toLowerCase();
        const isJimengEnv =
            providerText.includes('jineng') ||
            providerText.includes('jimeng') ||
            providerText.includes('即梦');

        const apiKey = isJimengEnv
            ? (process.env.JINENGAIAPI_KEY || process.env.JINENGAI_API_KEY)
            : process.env.IMAGE_API_KEY;

        const apiUrl = isJimengEnv
            ? (process.env.JINENGAIAPI_URL || 'https://visual.volcengineapi.com/')
            : (process.env.IMAGE_SERVICE_URL || 'https://api.example.com/v1/image/edit');

        const model = process.env.JINENGAIAI_MODEL || process.env.JINENGAI_MODEL || process.env.JIMENG_REQ_KEY || 'jimeng_t2i_v40';

        return {
            provider,
            api_url: apiUrl,
            api_key_encrypted: apiKey,
            params: {
                jinengai_api_url: process.env.JINENGAIAPI_URL || 'https://visual.volcengineapi.com/',
                jinengai_model: model,
                model,
                req_key: model
            }
        };
    }

    return null;
}

router.post('/:projectId/scene', async (req, res, next) => {
    try {
        const { projectId } = req.params;
        const { scene_type, scene_description, original_image_url, api_config } = req.body;
        const userId = req.user.id;
        const debugWanted = req.headers['x-debug-trace'] === '1' || req.query.debug === '1';

        const projectCheck = await query(
            'SELECT id FROM projects WHERE id = $1 AND user_id = $2',
            [projectId, userId]
        );

        if (projectCheck.rows.length === 0) {
            return res.status(404).json({ success: false, message: '项目不存在' });
        }

        await query(
            `UPDATE projects SET scene_type = $1, scene_description = $2, updated_at = NOW() WHERE id = $3`,
            [scene_type, scene_description, projectId]
        );

        let processedImageUrl = original_image_url;
        let sceneWarning = null;
        let debugInfo = null;

        if (scene_type && scene_type !== 'skip' && original_image_url) {
            try {
                const dbImageConfig = await getAPIConfig('image');
                const requestImageConfig = buildImageConfigFromRequest(api_config);
                const imageConfig = mergeImageConfigs(dbImageConfig, requestImageConfig);

                const apiKey = normalizeApiKey(imageConfig?.api_key_encrypted);

                if (imageConfig && apiKey) {
                    const scenePromptsConfig = imageConfig?.params?.scene_prompts || imageConfig?.params?.scenePrompts;
                    const hasConfiguredPrompt =
                        !!(
                            scenePromptsConfig &&
                            typeof scenePromptsConfig === 'object' &&
                            Object.prototype.hasOwnProperty.call(scenePromptsConfig, scene_type) &&
                            String(scenePromptsConfig[scene_type] || '').trim()
                        );
                    const scenePrompt = generateScenePrompt(scene_type, scene_description, scenePromptsConfig);

                    if (shouldUseJimeng(imageConfig)) {
                        let imageUrl = original_image_url;
                        if (original_image_url.startsWith('/uploads/')) {
                            const baseUrl = `${req.protocol}://${req.get('host')}`;
                            imageUrl = `${baseUrl}${original_image_url}`;
                        }

                        if (shouldUseJimengVisual(imageConfig, apiKey)) {
                            let reqKey =
                                imageConfig.params?.req_key ||
                                imageConfig.params?.model ||
                                imageConfig.params?.jinengai_model ||
                                process.env.JIMENG_REQ_KEY ||
                                'jimeng_t2i_v40';

                            const providerName = String(imageConfig.provider || '');
                            if (providerName.includes('4.6') && reqKey === 'jimeng_t2i_v40') {
                                reqKey = 'jimeng_seedream46_cvtob';
                            }

                            debugInfo = {
                                scene_type,
                                prompt: String(scenePrompt || ''),
                                prompt_preview: String(scenePrompt || '').slice(0, 120),
                                prompt_from_config: hasConfiguredPrompt,
                                upstream: 'jimeng_visual',
                                req_key: reqKey,
                                request_body: {
                                    scene_type,
                                    scene_description,
                                    original_image_url,
                                    api_config: api_config
                                        ? {
                                            provider: api_config.provider || api_config.type || null,
                                            url: api_config.url || api_config.api_url || null,
                                            model: api_config.model || null,
                                            key_present: !!(api_config.key || api_config.api_key_encrypted || api_config.api_key)
                                        }
                                        : null
                                },
                                effective_config: {
                                    provider: imageConfig.provider || null,
                                    api_url: imageConfig.api_url || null,
                                    model: imageConfig?.params?.model || imageConfig?.params?.req_key || null,
                                    has_scene_prompts: !!scenePromptsConfig
                                }
                            };

                            const doGenerate = async prompt =>
                                debugWanted
                                    ? generateImageDetailed({
                                        imageUrls: imageUrl ? [imageUrl] : [],
                                        prompt,
                                        reqKey,
                                        apiKey,
                                        region: process.env.VOLC_REGION || 'cn-north-1'
                                    })
                                    : generateImage({
                                        imageUrls: imageUrl ? [imageUrl] : [],
                                        prompt,
                                        reqKey,
                                        apiKey,
                                        region: process.env.VOLC_REGION || 'cn-north-1'
                                    });

                            try {
                                if (debugWanted) {
                                    const r = await doGenerate(scenePrompt);
                                    processedImageUrl = r?.imageUrl || null;
                                    if (debugInfo) debugInfo.upstream_trace = r?.trace || null;
                                } else {
                                    processedImageUrl = await doGenerate(scenePrompt);
                                }
                            } catch (e) {
                                const msg = String(e?.message || '');
                                if (msg.includes('"code":50218') || msg.includes('code":50218') || /resource exists risk/i.test(msg)) {
                                    const retryPrompt = `${scenePrompt}，避免与现有素材重复，原创构图`;
                                    if (debugWanted) {
                                        const r = await doGenerate(retryPrompt);
                                        processedImageUrl = r?.imageUrl || null;
                                        if (debugInfo) {
                                            debugInfo.upstream_trace_retry = r?.trace || null;
                                            debugInfo.prompt_retry = retryPrompt;
                                        }
                                    } else {
                                        processedImageUrl = await doGenerate(retryPrompt);
                                    }
                                } else {
                                    throw e;
                                }
                            }
                        } else {
                            const jinengaiApiUrl =
                                imageConfig.params?.jinengai_api_url ||
                                imageConfig.api_url ||
                                process.env.JINENGAIAPI_URL ||
                                'https://ark.cn-beijing.volces.com/api/v3/images/generations';

                            const jinengaiModel =
                                imageConfig.params?.model ||
                                imageConfig.params?.jinengai_model ||
                                process.env.JINENGAIAI_MODEL ||
                                process.env.JINENGAI_MODEL ||
                                'doubao-seedream-5-0-260128';

                            debugInfo = {
                                scene_type,
                                prompt: String(scenePrompt || ''),
                                prompt_preview: String(scenePrompt || '').slice(0, 120),
                                prompt_from_config: hasConfiguredPrompt,
                                upstream: 'ark_images_generations',
                                model: jinengaiModel
                            };

                            const response = await axios.post(
                                jinengaiApiUrl,
                                {
                                    model: jinengaiModel,
                                    prompt: `${scenePrompt}, based on the original image`,
                                    n: 1,
                                    size: "1024x1024",
                                    response_format: "url",
                                    image: imageUrl
                                },
                                {
                                    headers: {
                                        'Authorization': `Bearer ${apiKey}`,
                                        'Content-Type': 'application/json'
                                    },
                                    timeout: 60000
                                }
                            );

                            if (response.data?.data?.[0]?.url) {
                                processedImageUrl = response.data.data[0].url;
                                if (debugWanted && debugInfo) {
                                    debugInfo.upstream_trace = {
                                        url: jinengaiApiUrl,
                                        model: jinengaiModel,
                                        prompt: `${scenePrompt}, based on the original image`,
                                        size: "1024x1024",
                                        response_format: "url",
                                        image: imageUrl ? '[present]' : '[empty]',
                                        response: {
                                            status: response.status,
                                            has_url: true,
                                            first_url: response.data.data[0].url
                                        }
                                    };
                                }
                            } else {
                                const upstreamMessage = response.data?.message || '即梦接口未返回图片URL';
                                throw new Error(upstreamMessage);
                            }
                        }
                    } else {
                        // 通用API调用（原有逻辑）
                        const imageServiceUrl = imageConfig.api_url || process.env.IMAGE_SERVICE_URL || 'https://api.example.com/v1/image/edit';

                        debugInfo = {
                            scene_type,
                            prompt: String(scenePrompt || ''),
                            prompt_preview: String(scenePrompt || '').slice(0, 120),
                            prompt_from_config: hasConfiguredPrompt,
                            upstream: 'generic',
                            url: imageServiceUrl
                        };

                        const response = await axios.post(
                            imageServiceUrl,
                            {
                                image: original_image_url,
                                prompt: scenePrompt,
                                strength: 0.7
                            },
                            {
                                headers: {
                                    'Authorization': `Bearer ${apiKey}`,
                                    'Content-Type': 'application/json'
                                },
                                timeout: 60000
                            }
                        );

                        if (response.data?.result?.image_url) {
                            processedImageUrl = response.data.result.image_url;
                        } else {
                            const upstreamMessage = response.data?.message || '图像接口未返回 image_url';
                            throw new Error(upstreamMessage);
                        }
                    }
                } else {
                    throw new Error('未读取到可用的图像生成API Key，请检查管理后台配置或环境变量');
                }
            } catch (imageError) {
                const upstreamStatus = imageError.response?.status;
                const upstreamMessage = imageError.response?.data?.message || imageError.response?.data?.error || imageError.message;
                let friendlyMessage = upstreamMessage;
                let httpStatus = 502;
                let upstreamPayload = null;
                const raw = String(upstreamMessage || '');
                const jsonStart = raw.indexOf('{');
                if (jsonStart >= 0) {
                    const possibleJson = raw.slice(jsonStart);
                    try {
                        const payload = JSON.parse(possibleJson);
                        upstreamPayload = payload;
                        const code = payload?.code;
                        const msg = payload?.message || '';
                        const requestId = payload?.request_id;
                        if (code === 50218 || /resource exists risk/i.test(msg)) {
                            friendlyMessage = `图片或提示词触发风控（Resource exists risk）。请更换无水印/无遮挡/无敏感内容的照片，或调整提示词后重试。${requestId ? `request_id: ${requestId}` : ''}`.trim();
                            sceneWarning = friendlyMessage;
                            if (debugInfo && typeof debugInfo === 'object') {
                                debugInfo.upstream_error = {
                                    code,
                                    message: msg || 'Resource exists risk',
                                    request_id: requestId || null,
                                    upstream_http_status: upstreamStatus || null
                                };
                            }
                        }
                    } catch (e) {
                    }
                }

                console.error('场景生成服务调用失败:', upstreamMessage);

                if (sceneWarning) {
                    processedImageUrl = original_image_url;
                } else {
                return res.status(httpStatus).json({
                    success: false,
                    message: `场景生成失败${upstreamStatus ? `（上游HTTP ${upstreamStatus}）` : ''}: ${friendlyMessage}`
                });
                }
            }
        }

        if (!processedImageUrl && original_image_url) {
            processedImageUrl = original_image_url;
        }

        await query(
            `UPDATE projects SET processed_image_url = $1, updated_at = NOW() WHERE id = $2`,
            [processedImageUrl, projectId]
        );

        res.json({
            success: true,
            data: {
                scene_type,
                scene_description,
                original_image_url,
                processed_image_url: processedImageUrl,
                degraded: !!sceneWarning,
                warning: sceneWarning,
                debug: debugInfo
            },
            message: sceneWarning ? `场景处理完成（已降级：${sceneWarning}）` : '场景处理完成'
        });
    } catch (error) {
        next(error);
    }
});

router.get('/:projectId/scene', async (req, res, next) => {
    try {
        const { projectId } = req.params;
        const userId = req.user.id;

        const projectCheck = await query(
            'SELECT id FROM projects WHERE id = $1 AND user_id = $2',
            [projectId, userId]
        );

        if (projectCheck.rows.length === 0) {
            return res.status(404).json({ success: false, message: '项目不存在' });
        }

        const result = await query(
            'SELECT scene_type, scene_description, original_image_url, processed_image_url FROM projects WHERE id = $1',
            [projectId]
        );

        res.json({
            success: true,
            data: result.rows[0] || {}
        });
    } catch (error) {
        next(error);
    }
});

function generateScenePrompt(sceneType, customDescription, scenePromptsConfig) {
    const defaults = {
        'studio': '保留人物主体与面部不变，仅替换背景为：专业直播间，柔和灯光，现代简约风格。背景干净，无文字，无logo，无水印，高清摄影',
        'office': '保留人物主体与面部不变，仅替换背景为：现代简约办公室，专业商务氛围，自然柔光。背景干净，无文字，无logo，无水印，高清摄影',
        'outdoor': '户外场景，风景优美，自然环境',
        'abstract': '抽象背景，科幻风格，数字艺术',
        'custom': customDescription ? `保留人物主体与面部不变，仅替换背景为：${customDescription}。背景干净，无文字，无logo，无水印，高清摄影` : '保留人物主体与面部不变，仅替换背景为：自定义场景。背景干净，无文字，无logo，无水印，高清摄影'
    };

    const cfg = scenePromptsConfig && typeof scenePromptsConfig === 'object' ? scenePromptsConfig : null;
    let prompt = (cfg && cfg[sceneType]) ? String(cfg[sceneType]) : (defaults[sceneType] || defaults['studio']);
    if (sceneType === 'custom') {
        const v = String(customDescription || '').trim();
        if (prompt.includes('{{custom}}')) {
            prompt = prompt.replace(/\{\{\s*custom\s*\}\}/g, v || '自定义场景');
        } else if (v && !prompt.includes(v)) {
            prompt = `${prompt} ${v}`;
        }
    }
    return prompt;
}

module.exports = router;
