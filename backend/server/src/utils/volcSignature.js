const crypto = require('crypto');

const HEADER_KEYS_TO_IGNORE = new Set([
    'authorization',
    'content-type',
    'content-length',
    'user-agent',
    'presigned-expires',
    'expect'
]);

function urlEncode(str) {
    return encodeURIComponent(String(str))
        .replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
        .replace(/%7E/g, '~');
}

function normQuery(params) {
    const keys = Object.keys(params || {}).sort();
    const parts = [];
    for (const key of keys) {
        const value = params[key];
        if (Array.isArray(value)) {
            for (const v of value) parts.push(`${urlEncode(key)}=${urlEncode(v)}`);
        } else {
            parts.push(`${urlEncode(key)}=${urlEncode(value)}`);
        }
    }
    return parts.join('&').replace(/\+/g, '%20');
}

function sha256Hex(content) {
    return crypto.createHash('sha256').update(content).digest('hex');
}

function hmacSha256(key, content, output = 'buffer') {
    const buf = crypto.createHmac('sha256', key).update(content).digest();
    return output === 'hex' ? buf.toString('hex') : buf;
}

function trimHeaderValue(value) {
    return String(value ?? '').trim().replace(/\s+/g, ' ');
}

function formatXDate(date) {
    const d = date ? new Date(date) : new Date();
    const iso = d.toISOString().replace(/[:-]|\.\d{3}/g, '');
    return iso.slice(0, 15) + 'Z';
}

function getSignHeaders(originHeaders) {
    let keys = Object.keys(originHeaders || {});

    keys = keys.filter(k => !HEADER_KEYS_TO_IGNORE.has(k.toLowerCase()));

    const signedHeaders = keys
        .map(k => k.toLowerCase())
        .sort()
        .join(';');

    const canonicalHeaders = keys
        .slice()
        .sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1))
        .map(k => `${k.toLowerCase()}:${trimHeaderValue(originHeaders[k])}`)
        .join('\n');

    return [signedHeaders, canonicalHeaders];
}

function signVolcRequest({
    method,
    host,
    path = '/',
    query = {},
    headers = {},
    body = '',
    service,
    region,
    accessKeyId,
    secretAccessKey,
    contentType
}) {
    const xDate = headers['X-Date'] || headers['x-date'] || formatXDate(new Date());
    const shortXDate = xDate.slice(0, 8);
    const bodyString = body == null ? '' : String(body);
    const bodySha = sha256Hex(bodyString);

    const signHeaders = {
        ...headers,
        Host: host,
        'X-Date': xDate,
        'X-Content-Sha256': bodySha,
        'Content-Type': contentType
    };
    const [signedHeaders, canonicalHeaders] = getSignHeaders(signHeaders);
    const canonicalRequest = [
        String(method || 'GET').toUpperCase(),
        path,
        normQuery(query),
        `${canonicalHeaders}\n`,
        signedHeaders,
        bodySha
    ].join('\n');

    const hashedCanonicalRequest = sha256Hex(canonicalRequest);
    const credentialScope = `${shortXDate}/${region}/${service}/request`;
    const stringToSign = ['HMAC-SHA256', xDate, credentialScope, hashedCanonicalRequest].join('\n');

    const kDate = hmacSha256(secretAccessKey, shortXDate);
    const kRegion = hmacSha256(kDate, region);
    const kService = hmacSha256(kRegion, service);
    const kSigning = hmacSha256(kService, 'request');
    const signature = hmacSha256(kSigning, stringToSign, 'hex');

    return {
        ...signHeaders,
        Host: host,
        Authorization: `HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`
    };
}

module.exports = {
    signVolcRequest
};
