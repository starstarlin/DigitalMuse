const axios = require('axios');
const { signVolcRequest } = require('../utils/volcSignature');

function looksLikeBase64(str) {
    if (!str || typeof str !== 'string') return false;
    const s = str.trim();
    if (s.length < 16) return false;
    if (s.length % 4 !== 0) return false;
    return /^[A-Za-z0-9+/]+={0,2}$/.test(s);
}

function parseAkSk(input) {
    if (!input || typeof input !== 'string') return null;
    const raw = input.trim();

    try {
        const obj = JSON.parse(raw);
        const ak = obj.accessKeyId || obj.access_key_id || obj.ak || obj.AccessKeyId || obj.AccessKeyID;
        const sk = obj.secretAccessKey || obj.secret_access_key || obj.sk || obj.SecretAccessKey || obj.SecretAccessKeyID;
        if (ak && sk) return { accessKeyId: String(ak).trim(), secretAccessKey: String(sk).trim() };
    } catch (e) {
        // ignore
    }

    const parts = raw.split(/[\s,:|]+/).filter(Boolean);
    if (parts.length >= 2) {
        return { accessKeyId: parts[0].trim(), secretAccessKey: parts[1].trim() };
    }
    return null;
}

function pickCredentials({ accessKeyId, secretAccessKey, apiKey }) {
    if (accessKeyId && secretAccessKey) {
        return {
            accessKeyId: String(accessKeyId).trim(),
            secretAccessKey: String(secretAccessKey).trim()
        };
    }

    const fromApiKey = parseAkSk(apiKey);
    if (fromApiKey) return fromApiKey;

    const envAk = process.env.VOLC_ACCESS_KEY_ID || process.env.JIMENG_ACCESS_KEY_ID || process.env.VOLC_AK;
    const envSk = process.env.VOLC_SECRET_ACCESS_KEY || process.env.JIMENG_SECRET_ACCESS_KEY || process.env.VOLC_SK;
    if (envAk && envSk) {
        return { accessKeyId: String(envAk).trim(), secretAccessKey: String(envSk).trim() };
    }

    return null;
}

function buildReqJson({ returnUrl = true } = {}) {
    return JSON.stringify({
        logo_info: {
            add_logo: false,
            position: 0,
            language: 0,
            opacity: 1,
            logo_text_content: ''
        },
        return_url: !!returnUrl
    });
}

function sanitizeVisualResponse(payload) {
    if (!payload || typeof payload !== 'object') return payload;

    const data = payload.data && typeof payload.data === 'object' ? payload.data : null;
    const imageUrls = Array.isArray(data?.image_urls) ? data.image_urls : [];
    const binaries = Array.isArray(data?.binary_data_base64) ? data.binary_data_base64 : [];

    const firstImageUrl = imageUrls[0] ? String(imageUrls[0]).slice(0, 200) : null;
    const firstBinaryLen = typeof binaries[0] === 'string' ? binaries[0].length : 0;

    return {
        code: payload.code ?? null,
        message: payload.message ?? null,
        request_id: payload.request_id ?? null,
        data: data
            ? {
                status: data.status ?? null,
                task_id: data.task_id ?? null,
                image_urls_count: imageUrls.length,
                image_url_preview: firstImageUrl,
                binary_data_base64_count: binaries.length,
                binary_data_base64_first_len: firstBinaryLen
            }
            : null
    };
}

async function callVisualApi({
    action,
    version = '2022-08-31',
    region = 'cn-north-1',
    host = 'visual.volcengineapi.com',
    body,
    credentials,
    timeoutMs = 60000,
    trace
}) {
    const url = `https://${host}/`;
    const query = { Action: action, Version: version };
    const bodyString = body ? JSON.stringify(body) : '';
    const projectId = process.env.VOLC_PROJECT_ID || process.env.VOLC_PROJECT || '';
    const headers = signVolcRequest({
        method: 'POST',
        host,
        path: '/',
        query,
        headers: projectId ? { 'X-Project-Id': projectId } : {},
        body: bodyString,
        service: 'cv',
        region,
        accessKeyId: credentials.accessKeyId,
        secretAccessKey: credentials.secretAccessKey,
        contentType: 'application/json'
    });

    if (Array.isArray(trace)) {
        trace.push({
            action,
            version,
            region,
            host,
            query,
            body: body || null
        });
    }

    try {
        const resp = await axios.post(url, bodyString, {
            params: query,
            headers,
            timeout: timeoutMs
        });
        if (Array.isArray(trace)) {
            const last = trace[trace.length - 1];
            if (last && last.action === action && !last.response) {
                last.response = sanitizeVisualResponse(resp.data || null);
            }
        }
        return resp.data;
    } catch (err) {
        const status = err?.response?.status;
        const data = err?.response?.data;
        if (status) {
            if (Array.isArray(trace)) {
                const last = trace[trace.length - 1];
                if (last && last.action === action && !last.response) {
                    last.error = { http_status: status, data: sanitizeVisualResponse(data || null) };
                }
            }
            const details = data ? (() => { try { return JSON.stringify(data); } catch (e) { return String(data); } })() : '';
            throw new Error(`上游HTTP ${status}${details ? `: ${details}` : ''}`);
        }
        throw err;
    }
}

async function submitTask({
    imageUrls = [],
    binaryDataBase64 = [],
    prompt,
    scale = 50,
    reqKey = 'jimeng_t2i_v40',
    credentials,
    region,
    trace
}) {
    const body = {
        req_key: reqKey,
        prompt: String(prompt || ''),
        scale: Math.max(1, Math.min(100, Number.isFinite(Number(scale)) ? Math.round(Number(scale)) : 50)),
        force_single: true
    };
    if (Array.isArray(imageUrls) && imageUrls.length) body.image_urls = imageUrls;
    if (Array.isArray(binaryDataBase64) && binaryDataBase64.length) body.binary_data_base64 = binaryDataBase64;

    const res = await callVisualApi({
        action: 'CVSync2AsyncSubmitTask',
        region,
        body,
        credentials,
        trace
    });

    if (res?.code === 10000 && res?.message === 'Success' && res?.data?.task_id) {
        return res.data.task_id;
    }

    const msg = res?.message || 'SubmitTask failed';
    const code = res?.code ?? 'unknown';
    throw new Error(`${msg} (code=${code})`);
}

async function getResult({
    taskId,
    reqKey = 'jimeng_t2i_v40',
    credentials,
    region,
    trace
}) {
    const body = {
        req_key: reqKey,
        task_id: taskId,
        req_json: buildReqJson({ returnUrl: true })
    };

    const res = await callVisualApi({
        action: 'CVSync2AsyncGetResult',
        region,
        body,
        credentials,
        timeoutMs: 30000,
        trace
    });

    const data = res?.data;
    const status = data?.status;
    if (status === 'in_queue' || status === 'processing' || status === 'generating') {
        return { status, imageUrl: null, raw: res };
    }

    const imageUrls = Array.isArray(data?.image_urls) ? data.image_urls.filter(Boolean) : [];
    const base64Images = Array.isArray(data?.binary_data_base64)
        ? data.binary_data_base64.filter(Boolean).map(item => `data:image/png;base64,${item}`)
        : [];
    const allImageUrls = [...base64Images, ...imageUrls];
    return { status: status || 'unknown', imageUrl: allImageUrls[0] || null, imageUrls: allImageUrls, raw: res };
}

async function generateImage({
    imageUrls = [],
    binaryDataBase64 = [],
    prompt,
    reqKey = 'jimeng_t2i_v40',
    scale = 50,
    region = 'cn-north-1',
    accessKeyId,
    secretAccessKey,
    apiKey,
    maxRetries = 15,
    intervalMs = 3000
}) {
    const credentials = pickCredentials({ accessKeyId, secretAccessKey, apiKey });
    if (!credentials) throw new Error('Missing AccessKeyId/SecretAccessKey');

    const taskId = await submitTask({ imageUrls, binaryDataBase64, prompt, scale, reqKey, credentials, region });

    for (let i = 0; i < maxRetries; i++) {
        const r = await getResult({ taskId, reqKey, credentials, region });
        if (r.imageUrl) return r.imageUrl;
        if (r.status === 'in_queue' || r.status === 'processing' || r.status === 'generating') {
            await new Promise(resolve => setTimeout(resolve, intervalMs));
            continue;
        }
        const msg = r.raw?.message || 'GetResult failed';
        const code = r.raw?.code ?? 'unknown';
        throw new Error(`${msg} (code=${code})`);
    }

    throw new Error('GetResult timeout');
}

async function generateImages({
    imageUrls = [],
    binaryDataBase64 = [],
    prompt,
    reqKey = 'jimeng_t2i_v40',
    scale = 50,
    region = 'cn-north-1',
    accessKeyId,
    secretAccessKey,
    apiKey,
    maxRetries = 15,
    intervalMs = 3000
}) {
    const credentials = pickCredentials({ accessKeyId, secretAccessKey, apiKey });
    if (!credentials) throw new Error('Missing AccessKeyId/SecretAccessKey');

    const taskId = await submitTask({ imageUrls, binaryDataBase64, prompt, scale, reqKey, credentials, region });

    for (let i = 0; i < maxRetries; i++) {
        const r = await getResult({ taskId, reqKey, credentials, region });
        if (Array.isArray(r.imageUrls) && r.imageUrls.length) return r.imageUrls;
        if (r.imageUrl) return [r.imageUrl];
        if (r.status === 'in_queue' || r.status === 'processing' || r.status === 'generating') {
            await new Promise(resolve => setTimeout(resolve, intervalMs));
            continue;
        }
        const msg = r.raw?.message || 'GetResult failed';
        const code = r.raw?.code ?? 'unknown';
        throw new Error(`${msg} (code=${code})`);
    }

    throw new Error('GetResult timeout');
}

async function generateImageDetailed({
    imageUrls = [],
    binaryDataBase64 = [],
    prompt,
    reqKey = 'jimeng_t2i_v40',
    scale = 50,
    region = 'cn-north-1',
    accessKeyId,
    secretAccessKey,
    apiKey,
    maxRetries = 15,
    intervalMs = 3000
}) {
    const credentials = pickCredentials({ accessKeyId, secretAccessKey, apiKey });
    if (!credentials) throw new Error('Missing AccessKeyId/SecretAccessKey');

    const trace = [];
    const taskId = await submitTask({ imageUrls, binaryDataBase64, prompt, scale, reqKey, credentials, region, trace });

    for (let i = 0; i < maxRetries; i++) {
        const r = await getResult({ taskId, reqKey, credentials, region, trace });
        if (r.imageUrl) return { imageUrl: r.imageUrl, taskId, trace };
        if (r.status === 'in_queue' || r.status === 'processing' || r.status === 'generating') {
            await new Promise(resolve => setTimeout(resolve, intervalMs));
            continue;
        }
        const msg = r.raw?.message || 'GetResult failed';
        const code = r.raw?.code ?? 'unknown';
        throw new Error(`${msg} (code=${code})`);
    }

    throw new Error('GetResult timeout');
}

module.exports = {
    generateImage,
    generateImages,
    generateImageDetailed,
    parseAkSk
};
