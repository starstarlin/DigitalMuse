const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const path = require('path');
const fs = require('fs');
const childProcess = require('child_process');
const multer = require('./server/node_modules/multer');
const axios = require('./server/node_modules/axios');
const { generateImage, generateImages, parseAkSk } = require('./server/src/services/jimengVisual');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3001; // 改为3001避免冲突
const JWT_SECRET = process.env.JWT_SECRET || 'your-super-secret-jwt-key-change-in-production';
const DEFAULT_TEXT_SYSTEM_PROMPT = '你是专业中文文案编辑和数字人口播分段助手。你必须只返回可解析的 JSON 对象，格式为 {"segments":[...]}。';
const DEFAULT_TEXT_USER_PROMPT_TEMPLATE = `请校验并分段下面的中文口播文案。

要求：
1. 修正错别字、标点和明显语病，保持原意。
2. 按自然语义分段，每段适合数字人口播。
3. 每段预计时长不超过 {{maxDuration}} 秒；每段尽量不少于 {{minChars}} 字，但不要硬拆句子。
4. 只返回 JSON，不要 Markdown，不要解释。

返回格式：
{"segments":[{"original_text":"原始段落","revised_text":"修订后段落","duration":12}]}

人物动作描述（可参考，不要强行写入文案）：{{actionText}}

口播文案：
{{scriptText}}`;
const DEFAULT_RUNNINGHUB_PARAMS = {
  api_base_url: 'https://www.runninghub.cn',
  run_mode: 'webapp',
  concurrency: 1,
  access_password: '',
  retain_seconds: 60,
  instance_type: '',
  use_personal_queue: false,
  workflow_file: 'config/Qwen3+TTS++InfiniTetalk数字人0528.json',
  text_node_id: '208',
  text_field_name: '编辑文本',
  image_node_id: '203',
  image_field_name: 'image',
  reference_audio_node_id: '207',
  reference_audio_field_name: 'audio',
  positive_prompt_node_id: '135',
  positive_prompt_field_name: 'positive_prompt',
  positive_prompt_template: '{{actionText}}',
  video_output_node_id: '131',
  audio_output_node_id: '210',
  filename_prefix: 'DigitalMuse',
  frame_calc_fps: 25,
  frame_buffer_frames: 50,
  frame_buffer_seconds: 0,
  default_audio_options: []
};
const DEFAULT_POINTS_CONFIG = {
  image_generation_cost: 10,
  text_analysis_cost: 10,
  video_generation_unit_chars: 8,
  video_generation_unit_cost: 10,
  discount_enabled: false,
  discount_rate: 1
};

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
const MERGED_UPLOADS_DIR = path.join(UPLOADS_DIR, 'merged');
const AUDIO_LIBRARY_FILE_PATH = path.join(__dirname, '../config/audio-library.json');
const USERS_FILE_PATH = path.join(__dirname, '../config/users.json');
const POINTS_CONFIG_FILE_PATH = path.join(__dirname, '../config/points-config.json');
const POINTS_LEDGER_FILE_PATH = path.join(__dirname, '../config/points-ledger.json');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(MERGED_UPLOADS_DIR, { recursive: true });
app.use('/uploads', express.static(UPLOADS_DIR));

const audioUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOADS_DIR),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase() || '.mp3';
      cb(null, `audio-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
    }
  }),
  limits: { fileSize: 50 * 1024 * 1024 }
});

const imageUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOADS_DIR),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase() || '.png';
      cb(null, `image-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
    }
  }),
  limits: { fileSize: 20 * 1024 * 1024 }
});

const mergedVideoUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, MERGED_UPLOADS_DIR),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase() || '.webm';
      cb(null, `merged-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
    }
  }),
  limits: { fileSize: 1024 * 1024 * 1024 }
});

function sendMockImage(res, title = 'Mock image') {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="768" viewBox="0 0 1024 768">
  <defs>
    <linearGradient id="bg" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0" stop-color="#0ea5e9"/>
      <stop offset="0.55" stop-color="#6366f1"/>
      <stop offset="1" stop-color="#111827"/>
    </linearGradient>
  </defs>
  <rect width="1024" height="768" fill="url(#bg)"/>
  <circle cx="776" cy="196" r="118" fill="rgba(255,255,255,0.16)"/>
  <rect x="210" y="172" width="604" height="424" rx="36" fill="rgba(255,255,255,0.16)" stroke="rgba(255,255,255,0.4)" stroke-width="2"/>
  <text x="512" y="360" text-anchor="middle" font-size="48" font-family="Arial, sans-serif" fill="#fff" font-weight="700">${title}</text>
  <text x="512" y="424" text-anchor="middle" font-size="26" font-family="Arial, sans-serif" fill="rgba(255,255,255,0.82)">Mock server preview</text>
</svg>`;
  res.set('Content-Type', 'image/svg+xml; charset=utf-8');
  res.set('Cache-Control', 'no-store');
  res.send(svg);
}

app.get('/uploads/mock-image.jpg', (req, res) => {
  sendMockImage(res, 'Uploaded image');
});

app.get('/uploads/processed-*', (req, res) => {
  sendMockImage(res, 'Generated image');
});

// Initialize API configs from file
const CONFIG_FILE_PATH = path.join(__dirname, '../config/api-configs.json');
const PROJECTS_FILE_PATH = path.join(__dirname, '../config/projects.json');

function readConfigsFromFile() {
  try {
    if (fs.existsSync(CONFIG_FILE_PATH)) {
      const data = fs.readFileSync(CONFIG_FILE_PATH, 'utf8');
      const parsed = JSON.parse(data);
      return parsed.configs || [];
    } else {
      // If file doesn't exist, create it with default configs
      const defaultConfigs = [
        {
          id: 1,
          config_type: 'image',
          provider: '即梦AI',
          api_url: 'https://ark.cn-beijing.volces.com/api/v3/images/generations',
          api_key_encrypted: 'your-jimeng-api-key',
          params: { model: 'jimeng-v4.6', width: 1024, height: 1024 }
        },
        {
          id: 2,
          config_type: 'text',
          provider: 'DeepSeek',
          api_url: 'https://api.deepseek.com/chat/completions',
          api_key_encrypted: '',
          params: {
            model: 'deepseek-v4-flash',
            max_tokens: 8192,
            max_duration: 30,
            min_chars: 50,
            system_prompt: DEFAULT_TEXT_SYSTEM_PROMPT,
            user_prompt_template: DEFAULT_TEXT_USER_PROMPT_TEMPLATE
          }
        },
        {
          id: 3,
          config_type: 'digital_human',
          provider: 'RunningHub',
          api_key_encrypted: 'RH-xxxxxxxxxxxx',
          workflow_id: '2059901507956465665',
          params: DEFAULT_RUNNINGHUB_PARAMS
        }
      ];

      saveConfigsToFile(defaultConfigs);
      return defaultConfigs;
    }
  } catch (error) {
    console.error('Error reading config file:', error);
    return [];
  }
}

function saveConfigsToFile(configs) {
  try {
    const dataToSave = { configs: configs };
    fs.writeFileSync(CONFIG_FILE_PATH, JSON.stringify(dataToSave, null, 2), 'utf8');
  } catch (error) {
    console.error('Error writing config file:', error);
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

function buildConfigPublicView(config) {
  const rawKey = String(config?.api_key_encrypted || '').trim();
  return {
    ...config,
    api_key_encrypted: '',
    has_api_key: !!rawKey,
    api_key_mode: rawKey.includes(':') ? 'aksk' : (rawKey ? 'token' : 'none'),
    api_key_masked: maskApiKeyForDisplay(rawKey)
  };
}

function getConfigByType(configType) {
  return mockApiConfigs.find(config => config.config_type === configType) || {};
}

function resolveAdminConfigInput(configType, payload = {}) {
  const saved = getConfigByType(configType);
  const rawApiKey = typeof payload.api_key === 'string' ? payload.api_key.trim() : payload.api_key;
  const rawWorkflowId = typeof payload.workflow_id === 'string' ? payload.workflow_id.trim() : payload.workflow_id;

  return {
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

function readProjectsFromFile() {
  try {
    if (!fs.existsSync(PROJECTS_FILE_PATH)) return [];
    const parsed = JSON.parse(fs.readFileSync(PROJECTS_FILE_PATH, 'utf8'));
    return Array.isArray(parsed.projects) ? parsed.projects : [];
  } catch (error) {
    console.error('Error reading projects file:', error);
    return [];
  }
}

function saveProjectsToFile(projects) {
  try {
    fs.writeFileSync(PROJECTS_FILE_PATH, JSON.stringify({ projects }, null, 2), 'utf8');
  } catch (error) {
    console.error('Error writing projects file:', error);
  }
}

function readAudioLibraryFromFile() {
  try {
    if (!fs.existsSync(AUDIO_LIBRARY_FILE_PATH)) return [];
    const parsed = JSON.parse(fs.readFileSync(AUDIO_LIBRARY_FILE_PATH, 'utf8'));
    return Array.isArray(parsed.audios) ? parsed.audios : [];
  } catch (error) {
    console.error('Error reading audio library file:', error);
    return [];
  }
}

function saveAudioLibraryToFile(audios) {
  try {
    fs.writeFileSync(AUDIO_LIBRARY_FILE_PATH, JSON.stringify({ audios }, null, 2), 'utf8');
  } catch (error) {
    console.error('Error writing audio library file:', error);
  }
}

function getDefaultUsers() {
  return [
    {
      id: 1,
      email: 'test@example.com',
      password: 'test123456',
      nickname: '测试用户',
      role: 'user',
      status: 'active',
      points: 1000,
      created_at: new Date('2026-04-10T00:00:00Z').toISOString(),
      updated_at: new Date().toISOString()
    },
    {
      id: 2,
      email: 'admin@example.com',
      password: 'admin123456',
      nickname: '管理员',
      role: 'admin',
      status: 'active',
      points: 1000,
      created_at: new Date('2026-04-01T00:00:00Z').toISOString(),
      updated_at: new Date().toISOString()
    },
    {
      id: 3,
      email: 'superuser@example.com',
      password: 'super123456',
      nickname: '超级用户',
      role: 'superuser',
      status: 'active',
      points: 100000,
      created_at: new Date('2026-04-01T00:00:00Z').toISOString(),
      updated_at: new Date().toISOString()
    }
  ];
}

function readUsersFromFile() {
  try {
    if (!fs.existsSync(USERS_FILE_PATH)) {
      const defaults = getDefaultUsers();
      saveUsersToFile(defaults);
      return defaults;
    }
    const parsed = JSON.parse(fs.readFileSync(USERS_FILE_PATH, 'utf8'));
    const users = Array.isArray(parsed.users) ? parsed.users : [];
    if (!users.length) {
      const defaults = getDefaultUsers();
      saveUsersToFile(defaults);
      return defaults;
    }
    return users.map(user => ({
      points: 0,
      created_at: user.created_at || new Date().toISOString(),
      updated_at: user.updated_at || new Date().toISOString(),
      ...user
    }));
  } catch (error) {
    console.error('Error reading users file:', error);
    return getDefaultUsers();
  }
}

function saveUsersToFile(users) {
  try {
    fs.writeFileSync(USERS_FILE_PATH, JSON.stringify({ users }, null, 2), 'utf8');
  } catch (error) {
    console.error('Error writing users file:', error);
  }
}

function readPointsConfigFromFile() {
  try {
    if (!fs.existsSync(POINTS_CONFIG_FILE_PATH)) {
      savePointsConfigToFile(DEFAULT_POINTS_CONFIG);
      return { ...DEFAULT_POINTS_CONFIG };
    }
    const parsed = JSON.parse(fs.readFileSync(POINTS_CONFIG_FILE_PATH, 'utf8'));
    return {
      ...DEFAULT_POINTS_CONFIG,
      ...(parsed || {})
    };
  } catch (error) {
    console.error('Error reading points config file:', error);
    return { ...DEFAULT_POINTS_CONFIG };
  }
}

function savePointsConfigToFile(config) {
  try {
    fs.writeFileSync(POINTS_CONFIG_FILE_PATH, JSON.stringify(config, null, 2), 'utf8');
  } catch (error) {
    console.error('Error writing points config file:', error);
  }
}

function readPointsLedgerFromFile() {
  try {
    if (!fs.existsSync(POINTS_LEDGER_FILE_PATH)) {
      savePointsLedgerToFile([]);
      return [];
    }
    const parsed = JSON.parse(fs.readFileSync(POINTS_LEDGER_FILE_PATH, 'utf8'));
    return Array.isArray(parsed.records) ? parsed.records : [];
  } catch (error) {
    console.error('Error reading points ledger file:', error);
    return [];
  }
}

function savePointsLedgerToFile(records) {
  try {
    fs.writeFileSync(POINTS_LEDGER_FILE_PATH, JSON.stringify({ records }, null, 2), 'utf8');
  } catch (error) {
    console.error('Error writing points ledger file:', error);
  }
}

function normalizeDiscountRate(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.min(1, Math.max(0.01, n));
}

function getPointsConfig() {
  return {
    ...DEFAULT_POINTS_CONFIG,
    ...mockPointsConfig,
    discount_rate: normalizeDiscountRate(mockPointsConfig?.discount_rate ?? 1)
  };
}

function isDiscountActive(config = getPointsConfig()) {
  return !!config.discount_enabled && normalizeDiscountRate(config.discount_rate) < 1;
}

function getDiscountedCost(baseCost, config = getPointsConfig()) {
  const normalizedBase = Math.max(0, Math.ceil(Number(baseCost || 0)));
  if (!isDiscountActive(config)) return normalizedBase;
  return Math.max(1, Math.round(normalizedBase * normalizeDiscountRate(config.discount_rate)));
}

function computeVideoGenerationCostByChars(charCount, config = getPointsConfig()) {
  const chars = Math.max(0, Math.ceil(Number(charCount || 0)));
  const unitChars = Math.max(1, Math.ceil(Number(config.video_generation_unit_chars || DEFAULT_POINTS_CONFIG.video_generation_unit_chars)));
  const units = Math.max(1, Math.ceil(chars / unitChars));
  const baseCost = units * Math.max(1, Math.ceil(Number(config.video_generation_unit_cost || DEFAULT_POINTS_CONFIG.video_generation_unit_cost)));
  return {
    chars,
    units,
    baseCost,
    finalCost: getDiscountedCost(baseCost, config)
  };
}

function buildPointsPricingSummary(config = getPointsConfig()) {
  const imageBase = Math.max(0, Math.ceil(Number(config.image_generation_cost || DEFAULT_POINTS_CONFIG.image_generation_cost)));
  const textBase = Math.max(0, Math.ceil(Number(config.text_analysis_cost || DEFAULT_POINTS_CONFIG.text_analysis_cost)));
  const videoUnitBase = Math.max(0, Math.ceil(Number(config.video_generation_unit_cost || DEFAULT_POINTS_CONFIG.video_generation_unit_cost)));
  return {
    image_generation_cost: {
      base: imageBase,
      final: getDiscountedCost(imageBase, config)
    },
    text_analysis_cost: {
      base: textBase,
      final: getDiscountedCost(textBase, config)
    },
    video_generation: {
      unit_chars: Math.max(1, Math.ceil(Number(config.video_generation_unit_chars || DEFAULT_POINTS_CONFIG.video_generation_unit_chars))),
      unit_cost_base: videoUnitBase,
      unit_cost_final: getDiscountedCost(videoUnitBase, config)
    },
    discount_enabled: !!config.discount_enabled,
    discount_rate: normalizeDiscountRate(config.discount_rate)
  };
}

function countChargeableChars(text) {
  return String(text || '').replace(/\s+/g, '').length;
}

function requireRole(roles) {
  const allow = Array.isArray(roles) ? roles : [roles];
  return (req, res, next) => {
    if (!req.user || !allow.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: '无权限访问该功能' });
    }
    next();
  };
}

function getUserById(userId) {
  return mockUsers.find(user => Number(user.id) === Number(userId)) || null;
}

function updateUserPoints(userId, delta) {
  const user = getUserById(userId);
  if (!user) return null;
  user.points = Math.max(0, Number(user.points || 0) + Number(delta || 0));
  user.updated_at = new Date().toISOString();
  saveUsersToFile(mockUsers);
  return user;
}

function addPointsLedgerEntry({
  userId,
  amount,
  balanceAfter,
  type,
  action,
  title,
  description,
  projectId,
  taskId,
  operatorId,
  metadata
}) {
  const normalizedAmount = Math.round(Number(amount || 0));
  const record = {
    id: `points-${Date.now()}-${Math.round(Math.random() * 1e9)}`,
    user_id: Number(userId),
    amount: normalizedAmount,
    balance_after: Number(balanceAfter || 0),
    type: type || (normalizedAmount >= 0 ? 'credit' : 'debit'),
    action: action || 'points_change',
    title: title || (normalizedAmount >= 0 ? '积分增加' : '积分消耗'),
    description: description || '',
    project_id: projectId || null,
    task_id: taskId || null,
    operator_id: operatorId || null,
    metadata: metadata || {},
    created_at: new Date().toISOString()
  };
  mockPointsLedger.unshift(record);
  mockPointsLedger = mockPointsLedger.slice(0, 1000);
  savePointsLedgerToFile(mockPointsLedger);
  return record;
}

function deductUserPoints(userId, points, ledgerInfo = {}) {
  const amount = -Math.max(0, Math.ceil(Number(points || 0)));
  const updatedUser = updateUserPoints(userId, amount);
  if (updatedUser && amount !== 0) {
    addPointsLedgerEntry({
      userId,
      amount,
      balanceAfter: Number(updatedUser.points || 0),
      type: 'debit',
      ...ledgerInfo
    });
  }
  return updatedUser;
}

function ensureEnoughPoints(userId, requiredPoints) {
  const user = getUserById(userId);
  if (!user) {
    return { ok: false, message: '用户不存在' };
  }
  const needed = Math.max(0, Math.ceil(Number(requiredPoints || 0)));
  if (Number(user.points || 0) < needed) {
    return {
      ok: false,
      message: `积分不足，当前剩余 ${Number(user.points || 0)} 积分，需要 ${needed} 积分`
    };
  }
  return { ok: true, user, needed };
}

function getProjectMergedVideos(project) {
  return Array.isArray(project?.merged_videos) ? project.merged_videos : [];
}

function parseSourceTaskIds(value) {
  if (Array.isArray(value)) return value.map(item => String(item)).filter(Boolean);
  return String(value || '')
    .split(',')
    .map(item => item.trim())
    .filter(Boolean);
}

async function downloadFileToUploads(fileUrl, prefix = 'saved-audio') {
  const response = await axios.get(fileUrl, {
    responseType: 'arraybuffer',
    timeout: 120000
  });
  const urlPath = new URL(fileUrl).pathname;
  const sourceName = path.basename(urlPath);
  const ext = path.extname(sourceName) || '.mp3';
  const filename = `${prefix}-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
  const localPath = path.join(UPLOADS_DIR, filename);
  fs.writeFileSync(localPath, Buffer.from(response.data));
  return `/uploads/${filename}`;
}

async function persistRemoteMediaList(urls, prefix = 'generated-image') {
  const saved = [];
  for (const url of Array.isArray(urls) ? urls : []) {
    const value = String(url || '').trim();
    if (!value) continue;
    if (/^https?:\/\//i.test(value)) {
      try {
        saved.push(await downloadFileToUploads(value, prefix));
      } catch (error) {
        console.error(`Failed to persist remote media (${prefix}):`, value, error.message);
      }
    } else {
      saved.push(value);
    }
  }
  return saved.filter(Boolean);
}

async function ensureLocalUploadUrl(sourceUrl, prefix = 'generated-image') {
  const value = String(sourceUrl || '').trim();
  if (!value) return '';
  if (value.startsWith('/uploads/')) return value;
  if (!/^https?:\/\//i.test(value)) return value;
  try {
    return await downloadFileToUploads(value, prefix);
  } catch (error) {
    const wrapped = new Error('当前草稿使用的是临时场景图链接，但这个链接已经失效或无法访问。请回到【场景选择】重新生成一次场景图后，再开始制作。');
    wrapped.code = 'SOURCE_IMAGE_UNAVAILABLE';
    wrapped.upstreamStatus = error.response?.status || 0;
    wrapped.upstreamBody = stringifyUpstreamData(error.response?.data);
    throw wrapped;
  }
}

function getWorkflowDefaultAudioOptions(workflowFile = DEFAULT_RUNNINGHUB_PARAMS.workflow_file) {
  const normalized = String(workflowFile || DEFAULT_RUNNINGHUB_PARAMS.workflow_file).trim();
  const workflowPath = path.isAbsolute(normalized)
    ? normalized
    : path.join(__dirname, '..', normalized);

  try {
    if (!fs.existsSync(workflowPath)) return [];
    const workflow = JSON.parse(fs.readFileSync(workflowPath, 'utf8'));
    const seen = new Set();
    const options = [];

    (workflow.nodes || []).forEach(node => {
      if (node?.type !== 'LoadAudio' || Number(node.mode || 0) !== 0) return;
      const fileName = Array.isArray(node.widgets_values)
        ? String(node.widgets_values[0] || '').trim()
        : '';
      if (!fileName || seen.has(fileName)) return;
      seen.add(fileName);
      options.push({
        id: `workflow_audio_${node.id}_${options.length + 1}`,
        node_id: String(node.id),
        label: `内置参考音频 ${options.length + 1}`,
        file_name: fileName
      });
    });

    return options;
  } catch (error) {
    console.error('Error reading workflow default audio options:', error);
    return [];
  }
}

function applyProjectFields(project, body = {}) {
  const allowed = [
    'name',
    'status',
    'current_step',
    'original_image_url',
    'original_image_data',
    'uploaded_image_name',
    'scene_type',
    'scene_description',
    'processed_image_url',
    'processed_image_urls',
    'selected_processed_image_index',
    'script_text',
    'action_text',
    'segments',
    'tasks',
    'merged_videos',
    'selected_voice',
    'uploaded_audio_url',
    'uploaded_audio_name'
  ];

  allowed.forEach(key => {
    if (body[key] !== undefined) project[key] = body[key];
  });

  project.segments_count = Array.isArray(project.segments) ? project.segments.length : Number(project.segments_count || 0);
  project.updated_at = new Date().toISOString();
  return project;
}

function looksLikeBase64(str) {
  if (!str || typeof str !== 'string') return false;
  const s = str.trim();
  if (s.length < 12) return false;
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
  } catch (error) {
    return raw;
  }
}

function normalizeApiKey(rawKey) {
  const raw = String(rawKey || '').trim();
  if (!raw) return '';
  if (!raw.includes(':')) return decodeBase64Layer(raw);
  const [ak, ...rest] = raw.split(':');
  return `${ak.trim()}:${rest.join(':').trim()}`;
}

function buildImageConfig(apiConfig) {
  const saved = mockApiConfigs.find(config => config.config_type === 'image') || {};
  const requestConfig = apiConfig && typeof apiConfig === 'object'
    ? {
        provider: apiConfig.provider || apiConfig.type,
        api_url: apiConfig.api_url || apiConfig.url,
        api_key_encrypted: apiConfig.api_key_encrypted || apiConfig.key,
        params: apiConfig.model ? { model: apiConfig.model } : {}
      }
    : {};

  return {
    ...requestConfig,
    ...saved,
    params: {
      ...(requestConfig.params || {}),
      ...(saved.params || {})
    }
  };
}

function generateScenePrompt(sceneType, customDescription, scenePromptsConfig) {
  const defaults = {
    studio: '保留人物主体与面部不变，仅替换背景为：专业直播间，柔和灯光，现代简约风格。背景干净，无文字，无logo，无水印，高清摄影',
    office: '保留人物主体与面部不变，仅替换背景为：现代简约办公室，专业商务氛围，自然柔光。背景干净，无文字，无logo，无水印，高清摄影',
    classroom: '保留人物主体与面部不变，仅替换背景为：明亮教室，干净整洁，浅景深。背景干净，无文字，无logo，无水印，高清摄影',
    mall: '保留人物主体与面部不变，仅替换背景为：现代商场，柔和灯光，背景虚化。背景干净，无文字，无logo，无水印，高清摄影',
    custom: customDescription ? `保留人物主体与面部不变，仅替换背景为：${customDescription}。背景干净，无文字，无logo，无水印，高清摄影` : '保留人物主体与面部不变，仅替换背景为：自定义场景。背景干净，无文字，无logo，无水印，高清摄影'
  };

  const config = scenePromptsConfig && typeof scenePromptsConfig === 'object' ? scenePromptsConfig : {};
  let prompt = String(config[sceneType] || defaults[sceneType] || defaults.studio);
  if (sceneType === 'custom') {
    const custom = String(customDescription || '').trim();
    prompt = prompt.replace(/\{\{\s*custom\s*\}\}/g, custom || '自定义场景');
  }
  return prompt;
}

function normalizeReqKey(provider, model) {
  const providerText = String(provider || '');
  const rawModel = String(model || '').trim();
  if (providerText.includes('4.6') || rawModel === 'jimeng-v4.6') {
    return 'jimeng_seedream46_cvtob';
  }
  return rawModel || 'jimeng_t2i_v40';
}

function isLocalUrl(url) {
  return /^(https?:\/\/)?(localhost|127\.0\.0\.1|\[::1\])/i.test(String(url || ''));
}

function isPathInside(baseDir, targetPath) {
  const relative = path.relative(baseDir, targetPath);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function toRawBase64Image(dataUrl) {
  const raw = String(dataUrl || '').trim();
  if (!raw) return '';
  const match = raw.match(/^data:image\/[a-z0-9.+-]+;base64,(.+)$/i);
  return match ? match[1] : raw;
}

function getLocalUploadPath(uploadUrl) {
  const raw = String(uploadUrl || '').trim();
  if (!raw.startsWith('/uploads/')) return null;
  const localPath = path.join(UPLOADS_DIR, raw.replace(/^\/uploads\/?/, ''));
  if (!isPathInside(UPLOADS_DIR, localPath) || !fs.existsSync(localPath)) return null;
  return localPath;
}

function readImageDimensionsBySips(localPath) {
  try {
    const output = childProcess.execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', localPath], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    });
    const width = Number(output.match(/pixelWidth:\s*(\d+)/)?.[1] || 0);
    const height = Number(output.match(/pixelHeight:\s*(\d+)/)?.[1] || 0);
    return { width, height };
  } catch (error) {
    return { width: 0, height: 0 };
  }
}

function optimizeLocalImageForVisual(localPath) {
  const maxDimension = Math.max(512, Number(process.env.VISUAL_MAX_INPUT_DIMENSION || 1536));
  const maxBytes = Math.max(512 * 1024, Number(process.env.VISUAL_MAX_INPUT_BYTES || 3 * 1024 * 1024));
  const stat = fs.statSync(localPath);
  const dimensions = readImageDimensionsBySips(localPath);
  const ext = path.extname(localPath).toLowerCase();
  const shouldOptimize =
    stat.size > maxBytes ||
    dimensions.width > maxDimension ||
    dimensions.height > maxDimension ||
    (ext === '.png' && stat.size > 1024 * 1024);

  if (!shouldOptimize) return localPath;

  const outputPath = path.join(
    UPLOADS_DIR,
    `visual-input-${Date.now()}-${Math.round(Math.random() * 1e9)}.jpg`
  );

  try {
    childProcess.execFileSync(
      'sips',
      ['-s', 'format', 'jpeg', '-s', 'formatOptions', '88', '-Z', String(maxDimension), localPath, '--out', outputPath],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );

    if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 0) {
      console.log('Optimized Visual input image:', {
        original_file: path.basename(localPath),
        original_bytes: stat.size,
        original_dimensions: dimensions,
        optimized_file: path.basename(outputPath),
        optimized_bytes: fs.statSync(outputPath).size,
        max_dimension: maxDimension
      });
      return outputPath;
    }
  } catch (error) {
    console.warn('Visual input image optimization failed, using original image:', error.message);
  }

  return localPath;
}

function readLocalUploadAsBase64(uploadUrl) {
  const localPath = getLocalUploadPath(uploadUrl);
  if (!localPath) return '';
  const visualInputPath = optimizeLocalImageForVisual(localPath);
  return fs.readFileSync(visualInputPath).toString('base64');
}

function readDataImageAsVisualBase64(dataUrl) {
  const raw = String(dataUrl || '').trim();
  if (!raw) return '';

  const mimeMatch = raw.match(/^data:(image\/[a-z0-9.+-]+);base64,/i);
  const base64 = toRawBase64Image(raw);
  if (!mimeMatch || !base64) return base64;

  let sourcePath = '';
  try {
    const ext = extensionFromMime(mimeMatch[1], 'png');
    sourcePath = path.join(
      UPLOADS_DIR,
      `visual-source-${Date.now()}-${Math.round(Math.random() * 1e9)}.${ext}`
    );
    fs.writeFileSync(sourcePath, Buffer.from(base64, 'base64'));
    const visualInputPath = optimizeLocalImageForVisual(sourcePath);
    return fs.readFileSync(visualInputPath).toString('base64');
  } catch (error) {
    console.warn('Visual data image optimization failed, using raw data image:', error.message);
    return base64;
  } finally {
    if (sourcePath && fs.existsSync(sourcePath)) {
      try {
        fs.unlinkSync(sourcePath);
      } catch (error) {
        // ignore cleanup failure
      }
    }
  }
}

function makeAbsoluteImageUrl(req, imageUrl) {
  const raw = String(imageUrl || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (!raw.startsWith('/uploads/')) return raw;

  const publicBase = String(process.env.PUBLIC_IMAGE_BASE_URL || '').replace(/\/+$/, '');
  if (publicBase) return `${publicBase}${raw}`;
  return `${req.protocol}://${req.get('host')}${raw}`;
}

function extractArkImageUrl(payload) {
  const item = payload?.data?.[0];
  if (!item) return '';
  if (item.url) return item.url;
  if (item.b64_json) return `data:image/png;base64,${item.b64_json}`;
  return '';
}

function extractArkImageUrls(payload) {
  const items = Array.isArray(payload?.data) ? payload.data : [];
  return items
    .map(item => {
      if (item?.url) return item.url;
      if (item?.b64_json) return `data:image/png;base64,${item.b64_json}`;
      return '';
    })
    .filter(Boolean);
}

async function callArkImageGeneration({ apiUrl, apiKey, model, prompt, originalImageData, originalImageUrl }) {
  if (apiKey.includes(':')) {
    throw new Error('当前 API 地址是方舟 /api/v3/images/generations，需要填写单个 ARK API Key；你现在填写的是 AK/SK。若要使用 AK/SK，请把 API 地址改为 https://visual.volcengineapi.com/ 并使用 req_key。');
  }

  const imageInput = originalImageData || originalImageUrl;
  if (!imageInput) {
    throw new Error('缺少原图数据，无法进行图生图');
  }

  const payload = {
    model: model || 'doubao-seedream-4-0-250828',
    prompt,
    image: Array.isArray(imageInput) ? imageInput : [imageInput],
    response_format: 'b64_json',
    size: 'adaptive',
    watermark: false
  };

  const response = await axios.post(apiUrl, payload, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    timeout: 120000
  });

  const imageUrls = extractArkImageUrls(response.data);
  if (!imageUrls.length) {
    throw new Error(response.data?.message || '即梦接口未返回图片数据');
  }
  return imageUrls;
}

async function callVisualImageGeneration({ req, imageConfig, apiKey, prompt, originalImageUrl, originalImageData }) {
  const reqKey = normalizeReqKey(imageConfig.provider, imageConfig.params?.req_key || imageConfig.params?.model || imageConfig.params?.jinengai_model);
  const publicImageUrl = makeAbsoluteImageUrl(req, originalImageUrl);
  const rawBase64Image = readLocalUploadAsBase64(originalImageUrl) || readDataImageAsVisualBase64(originalImageData);

  if (!rawBase64Image && (!publicImageUrl || isLocalUrl(publicImageUrl))) {
    throw new Error('真实即梦 AK/SK 图生图需要公网可访问的原图 URL。当前图片地址仍是本机 localhost。请配置 PUBLIC_IMAGE_BASE_URL（例如对象存储或内网穿透 HTTPS 地址）后重试。');
  }

  return generateImages({
    imageUrls: rawBase64Image ? [] : [publicImageUrl],
    binaryDataBase64: rawBase64Image ? [rawBase64Image] : [],
    prompt,
    reqKey,
    apiKey,
    region: process.env.VOLC_REGION || 'cn-north-1'
  });
}

function getTextConfig() {
  return mockApiConfigs.find(config => config.config_type === 'text') || {};
}

function getDigitalHumanConfig() {
  const saved = mockApiConfigs.find(config => config.config_type === 'digital_human') || {};
  const params = {
    ...DEFAULT_RUNNINGHUB_PARAMS,
    ...(saved.params || {})
  };
  params.default_audio_options = Array.isArray(params.default_audio_options) && params.default_audio_options.length
    ? params.default_audio_options
    : getWorkflowDefaultAudioOptions(params.workflow_file);

  return {
    ...saved,
    params
  };
}

function normalizeRunningHubBaseUrl(apiUrl) {
  const raw = String(apiUrl || DEFAULT_RUNNINGHUB_PARAMS.api_base_url).trim() || DEFAULT_RUNNINGHUB_PARAMS.api_base_url;
  return raw.replace(/\/+$/, '').replace(/\/task\/openapi(?:\/.*)?$/i, '');
}

function renderRunningHubTemplate(template, vars) {
  return String(template || '')
    .replace(/\{\{\s*(scriptText|actionText|segmentId|projectId)\s*\}\}/g, (match, key) => String(vars[key] ?? ''))
    .trim();
}

function isPlaceholderKey(key) {
  const raw = String(key || '').trim();
  return !raw || /^(RH-?x+|your-|请输入|xxx+)/i.test(raw);
}

function getMimeType(filename, fallback = 'application/octet-stream') {
  const lower = String(filename || '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.m4a')) return 'audio/mp4';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  return fallback;
}

function extensionFromMime(mimeType, fallback = 'bin') {
  if (/png/i.test(mimeType)) return 'png';
  if (/jpe?g/i.test(mimeType)) return 'jpg';
  if (/webp/i.test(mimeType)) return 'webp';
  if (/mpeg|mp3/i.test(mimeType)) return 'mp3';
  if (/wav/i.test(mimeType)) return 'wav';
  if (/mp4/i.test(mimeType)) return 'mp4';
  return fallback;
}

function sanitizeDownloadFilename(filename, fallback = 'digitalmuse-video.mp4') {
  const cleaned = String(filename || '')
    .replace(/[\\/:*?"<>|#%&{}$!`'@+=]/g, '')
    .replace(/\s+/g, '')
    .trim();
  const value = cleaned || fallback;
  return value.toLowerCase().endsWith('.mp4') ? value : `${value}.mp4`;
}

function stringifyUpstreamData(data) {
  if (!data) return '';
  if (Buffer.isBuffer(data)) return data.toString('utf8').replace(/\s+/g, ' ').slice(0, 360);
  if (data?.type === 'Buffer' && Array.isArray(data.data)) {
    return Buffer.from(data.data).toString('utf8').replace(/\s+/g, ' ').slice(0, 360);
  }
  if (typeof data === 'string') return data.replace(/\s+/g, ' ').slice(0, 360);
  try {
    return JSON.stringify(data).slice(0, 360);
  } catch (error) {
    return '';
  }
}

async function mediaSourceToBlob(source, defaultType) {
  const raw = String(source || '').trim();
  if (!raw) return null;

  const dataMatch = raw.match(/^data:([^;]+);base64,(.+)$/i);
  if (dataMatch) {
    const mimeType = dataMatch[1] || getMimeType('', defaultType);
    return {
      buffer: Buffer.from(dataMatch[2], 'base64'),
      mimeType,
      filename: `digitalmuse-${Date.now()}.${extensionFromMime(mimeType, defaultType === 'audio' ? 'mp3' : 'png')}`
    };
  }

  if (/^api\//i.test(raw)) {
    return { runningHubFileName: raw };
  }

  if (/^https?:\/\//i.test(raw)) {
    const response = await axios.get(raw, {
      responseType: 'arraybuffer',
      timeout: 60000
    });
    const urlPath = new URL(raw).pathname;
    const filename = path.basename(urlPath) || `digitalmuse-${Date.now()}`;
    return {
      buffer: Buffer.from(response.data),
      mimeType: response.headers['content-type'] || getMimeType(filename),
      filename
    };
  }

  if (raw.startsWith('/uploads/')) {
    const localPath = path.join(UPLOADS_DIR, raw.replace(/^\/uploads\/?/, ''));
    if (fs.existsSync(localPath)) {
      const filename = path.basename(localPath);
      return {
        buffer: fs.readFileSync(localPath),
        mimeType: getMimeType(filename),
        filename
      };
    }
  }

  return null;
}

async function uploadRunningHubMedia({ apiBaseUrl, apiKey, source, fileType }) {
  const prepared = await mediaSourceToBlob(source, fileType);
  if (!prepared) return '';
  if (prepared.runningHubFileName) return prepared.runningHubFileName;

  const formData = new FormData();
  formData.append(
    'file',
    new Blob([prepared.buffer], { type: prepared.mimeType || getMimeType(prepared.filename) }),
    prepared.filename || `digitalmuse-${Date.now()}`
  );

  const response = await axios.post(`${apiBaseUrl}/openapi/v2/media/upload/binary`, formData, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Host: new URL(apiBaseUrl).host
    },
    timeout: 120000
  });

  if (![0, 200].includes(Number(response.data?.code))) {
    throw new Error(`RunningHub 上传${fileType === 'audio' ? '音频' : '图片'}失败: ${response.data?.msg || response.data?.message || stringifyUpstreamData(response.data) || '未知错误'}`);
  }

  return response.data?.data?.fileName || response.data?.data?.filename || '';
}

function buildRunningHubNodeInfo({ params, projectId, segment, imageFileName, audioFileName, actionText }) {
  const vars = {
    scriptText: segment.revised_text || segment.revised || segment.text || '',
    actionText: actionText || '',
    segmentId: segment.id || '',
    projectId,
    segmentDuration: Number(segment.duration || segment.segment_duration || 0) || 0,
    frameCalcFps: Number(params.frame_calc_fps || 25) || 25,
    frameBufferFrames: Number(params.frame_buffer_frames || 0) || 0,
    frameBufferSeconds: Number(params.frame_buffer_seconds || 0) || 0
  };
  const computedFrameCount = vars.segmentDuration > 0
    ? Math.max(1, Math.ceil((vars.segmentDuration + vars.frameBufferSeconds) * vars.frameCalcFps) + vars.frameBufferFrames)
    : 0;
  const list = [];

  const add = (nodeId, fieldName, fieldValue) => {
    const id = String(nodeId || '').trim();
    const field = String(fieldName || '').trim();
    if (!id || !field || fieldValue === undefined || fieldValue === null || fieldValue === '') return;
    list.push({ nodeId: id, fieldName: field, fieldValue });
  };

  add(params.text_node_id, params.text_field_name, vars.scriptText);
  add(params.image_node_id, params.image_field_name, imageFileName);
  add(params.reference_audio_node_id, params.reference_audio_field_name, audioFileName);
  add(params.video_num_frames_node_id, params.video_num_frames_field_name, computedFrameCount || '');
  add(
    params.positive_prompt_node_id,
    params.positive_prompt_field_name,
    renderRunningHubTemplate(params.positive_prompt_template || '{{actionText}}', vars) || '一个人在自然地说话'
  );
  add(params.video_output_node_id, 'filename_prefix', `${params.filename_prefix || 'DigitalMuse'}_${projectId}_${segment.id || Date.now()}`);

  return list;
}

function resolveWorkflowAudioFileName(params, voiceType) {
  const raw = String(voiceType || '').trim();
  if (!raw || raw === 'workflow_default' || raw === 'upload') return '';
  const options = Array.isArray(params.default_audio_options) && params.default_audio_options.length
    ? params.default_audio_options
    : getWorkflowDefaultAudioOptions(params.workflow_file);
  const match = options.find(option => option.id === raw || option.file_name === raw);
  return match?.file_name || '';
}

async function createRunningHubTask({ config, projectId, segment, imageFileName, audioFileName, actionText }) {
  const params = config.params || DEFAULT_RUNNINGHUB_PARAMS;
  const apiBaseUrl = normalizeRunningHubBaseUrl(params.api_base_url || config.api_url);
  const apiKey = String(config.api_key_encrypted || '').trim();
  const nodeInfoList = buildRunningHubNodeInfo({ params, projectId, segment, imageFileName, audioFileName, actionText });
  const runMode = String(params.run_mode || 'webapp');
  const appOrWorkflowId = String(config.workflow_id || '').trim();
  const body = runMode === 'workflow'
    ? {
        apiKey,
        workflowId: appOrWorkflowId,
        nodeInfoList,
        addMetadata: true
      }
    : {
        apiKey,
        webappId: appOrWorkflowId,
        nodeInfoList
      };

  if (runMode === 'workflow') {
    if (params.access_password) body.accessPassword = params.access_password;
    if (params.webhook_url) body.webhookUrl = params.webhook_url;
    if (params.instance_type) body.instanceType = params.instance_type;
    if (params.use_personal_queue) body.usePersonalQueue = true;
    if (params.retain_seconds) body.retainSeconds = Number(params.retain_seconds);
  }

  const createPath = runMode === 'workflow' ? '/task/openapi/create' : '/task/openapi/ai-app/run';
  const response = await axios.post(`${apiBaseUrl}${createPath}`, body, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Host: new URL(apiBaseUrl).host
    },
    timeout: 60000
  });

  if (![0, 200].includes(Number(response.data?.code))) {
    const runningHubError = new Error(`RunningHub 创建任务失败: ${response.data?.msg || response.data?.message || response.data?.code || '未知错误'}`);
    runningHubError.runningHubCode = response.data?.code || response.data?.Code || response.data?.errorCode || '';
    runningHubError.runningHubMessage = response.data?.msg || response.data?.message || '';
    throw runningHubError;
  }

  return response.data?.data || {};
}

function getRunningHubConcurrency(params = {}) {
  const parsed = Number(params.concurrency || 1);
  return Math.max(1, Math.min(5, Number.isFinite(parsed) ? Math.floor(parsed) : 1));
}

function createQueuedDigitalHumanTask({ projectId, segment, index, actionText, imageFileName, audioFileName }) {
  return {
    id: `${projectId}-${Date.now()}-${index + 1}`,
    project_id: String(projectId),
    status: 'queued',
    progress: 0,
    progress_text: `第 ${index + 1} 段等待制作`,
    revised_text: segment.revised_text || segment.revised || segment.text || '',
    action_text: actionText || '',
    segment_duration: segment.duration || segment.segment_duration || 0,
    segment_index: index,
    result_url: '',
    error_message: '',
    _segment: segment,
    _image_file_name: imageFileName,
    _audio_file_name: audioFileName
  };
}

function publicDigitalHumanTask(task) {
  const {
    _segment,
    _image_file_name,
    _audio_file_name,
    ...publicTask
  } = task;
  return publicTask;
}

async function submitDigitalHumanTask(config, task) {
  const taskResult = await createRunningHubTask({
    config,
    projectId: task.project_id,
    segment: task._segment,
    imageFileName: task._image_file_name,
    audioFileName: task._audio_file_name,
    actionText: task.action_text || ''
  });
  const rhTaskId = taskResult.taskId || taskResult.task_id || taskResult.id;
  if (!rhTaskId) {
    throw new Error('RunningHub 创建成功但未返回 taskId');
  }

  task.rh_task_id = rhTaskId;
  task.status = 'running';
  task.progress = 10;
  task.progress_text = `第 ${Number(task.segment_index || 0) + 1} 段已提交 RunningHub`;
  task.error_message = '';
  return task;
}

async function startQueuedDigitalHumanTasks(config, tasks) {
  const params = config.params || DEFAULT_RUNNINGHUB_PARAMS;
  const concurrency = getRunningHubConcurrency(params);
  let activeCount = tasks.filter(task => task.status === 'running' && task.rh_task_id).length;
  let startedCount = 0;

  for (const task of tasks) {
    if (activeCount >= concurrency) break;
    if (task.status !== 'queued') continue;

    try {
      await submitDigitalHumanTask(config, task);
      activeCount += 1;
      startedCount += 1;
    } catch (error) {
      error.runningHubStage = `提交第 ${Number(task.segment_index || 0) + 1} 段`;
      task.status = 'failed';
      task.progress = 100;
      task.error_message = formatRunningHubCreateError('RunningHub 任务创建失败', error);
      task.progress_text = task.error_message;
      throw error;
    }
  }

  return startedCount;
}

async function cancelRunningHubTask(config, rhTaskId) {
  const params = config.params || DEFAULT_RUNNINGHUB_PARAMS;
  const apiBaseUrl = normalizeRunningHubBaseUrl(params.api_base_url || config.api_url);
  const apiKey = String(config.api_key_encrypted || '').trim();
  const response = await axios.post(`${apiBaseUrl}/task/openapi/cancel`, {
    apiKey,
    taskId: rhTaskId
  }, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Host: new URL(apiBaseUrl).host
    },
    timeout: 30000
  });

  if (![0, 200].includes(Number(response.data?.code))) {
    throw new Error(`RunningHub 停止任务失败: ${response.data?.msg || response.data?.message || '未知错误'}`);
  }

  return response.data?.data || null;
}

function resetDigitalHumanTaskForQueue(task) {
  task.status = 'queued';
  task.progress = 0;
  task.progress_text = `第 ${Number(task.segment_index || 0) + 1} 段等待制作`;
  task.error_message = '';
  task.result_url = '';
  delete task.rh_task_id;
}

function markDigitalHumanTaskRemoved(task) {
  task.status = 'removed';
  task.progress = 0;
  task.progress_text = `第 ${Number(task.segment_index || 0) + 1} 段已移出队列`;
  task.error_message = '';
  task.result_url = '';
  delete task.rh_task_id;
}

function markDigitalHumanTaskStopped(task) {
  task.status = 'stopped';
  task.progress = 100;
  task.progress_text = `第 ${Number(task.segment_index || 0) + 1} 段已停止`;
  task.result_url = '';
  delete task.rh_task_id;
}

function computeDigitalHumanProjectStatus(tasks) {
  const hasActive = tasks.some(task => ['queued', 'running'].includes(task.status));
  const hasCompleted = tasks.some(task => task.status === 'completed');
  const hasFailedLike = tasks.some(task => ['failed', 'stopped'].includes(task.status));
  const hasRemovedOnly = tasks.length > 0 && tasks.every(task => task.status === 'removed');

  if (hasActive) return 'processing';
  if (hasRemovedOnly) return 'draft';
  if (hasFailedLike) return hasCompleted ? 'failed' : 'failed';
  if (hasCompleted) return 'completed';
  return 'draft';
}

function persistDigitalHumanProjectState(projectId, userId, tasks, extraFields = {}) {
  runningHubTasksByProject.set(String(projectId), tasks);
  const projectIndex = mockProjects.findIndex(project => String(project.id) === String(projectId) && Number(project.user_id) === Number(userId));
  const projectStatus = computeDigitalHumanProjectStatus(tasks);
  if (projectIndex >= 0) {
    const persistedTasks = tasks.map(task => ({ ...task }));
    applyProjectFields(mockProjects[projectIndex], {
      status: projectStatus,
      current_step: 4,
      tasks: persistedTasks,
      ...extraFields
    });
    saveProjectsToFile(mockProjects);
  }
  return projectStatus;
}

function getOwnedProjectTasks(projectId, userId) {
  const normalizedProjectId = String(projectId);
  const project = mockProjects.find(item => String(item.id) === normalizedProjectId && Number(item.user_id) === Number(userId));
  if (!project) return { error: '项目不存在或无权访问' };
  let tasks = runningHubTasksByProject.get(normalizedProjectId);
  if (!tasks || !tasks.length) {
    tasks = Array.isArray(project.tasks) ? project.tasks.map(task => ({
      ...task,
      _segment: task._segment || {
        id: task.segment_index + 1,
        revised_text: task.revised_text || '',
        duration: task.segment_duration || 0
      },
      _image_file_name: task._image_file_name || '',
      _audio_file_name: task._audio_file_name || ''
    })) : [];
    if (!tasks.length && Number(project.current_step || 0) === 4 && Array.isArray(project.segments) && project.segments.length) {
      tasks = project.segments.map((segment, index) => ({
        id: `${normalizedProjectId}-restored-${index + 1}`,
        project_id: normalizedProjectId,
        status: 'queued',
        progress: 0,
        progress_text: `第 ${index + 1} 段等待恢复`,
        revised_text: segment.revised_text || '',
        action_text: project.action_text || '',
        segment_duration: segment.duration || 0,
        segment_index: index,
        result_url: '',
        error_message: '',
        _segment: segment,
        _image_file_name: '',
        _audio_file_name: ''
      }));
    }
    if (tasks.length) {
      runningHubTasksByProject.set(normalizedProjectId, tasks);
    }
  }
  return { project, tasks };
}

function getOwnedProjectTask(projectId, userId, taskId) {
  const payload = getOwnedProjectTasks(projectId, userId);
  if (payload.error) return payload;
  const taskIndex = payload.tasks.findIndex(task => String(task.id) === String(taskId));
  if (taskIndex === -1) return { error: '任务不存在或已被移除' };
  return {
    ...payload,
    taskIndex,
    task: payload.tasks[taskIndex]
  };
}

function formatRunningHubCreateError(prefix, error) {
  const upstreamStatus = error.response?.status;
  const upstreamData = error.response?.data || {};
  const rawCode = String(error.runningHubCode || upstreamData.code || upstreamData.Code || upstreamData.errorCode || '').trim();
  const upstreamText = stringifyUpstreamData(upstreamData);
  const rawMessage = String(error.runningHubMessage || upstreamData.msg || upstreamData.message || upstreamText || error.message || '').trim();
  const combined = `${rawCode} ${rawMessage}`;
  const stage = error.runningHubStage ? `（${error.runningHubStage}）` : '';

  if (/WORKFLOW_NOT_SAVED_OR_NOT_RUNNING/i.test(combined)) {
    return `${prefix}${stage}: RunningHub 返回 WORKFLOW_NOT_SAVED_OR_NOT_RUNNING。请在 RunningHub 打开这个工作流，先点击保存，并在网页里手动运行成功一次，再回到平台生成；如果你使用的是 WebApp ID，请在后台把运行模式切到 WebApp。`;
  }

  if (/TASK_CREATE_FAILED_BY_NOT_ENOUGH_POWER/i.test(combined)) {
    return `${prefix}${stage}: RunningHub 账号当前可用算力/额度不足，暂时无法提交这一段任务。请先检查 RH 币或算力值是否足够；如果工作流里包含模型 API 节点，再一并检查钱包余额。补足后重新点击【开始制作】即可继续从第 1 段排队。`;
  }

  if (Number(upstreamStatus) === 403) {
    return `${prefix}${stage}（上游HTTP 403）: RunningHub 拒绝访问。请确认这个 API Key 属于该工作流所在账号，且当前会员/钱包/API 权限允许调用 ComfyUI 工作流 API。上游信息：${rawMessage || '无详细信息'}`;
  }

  return `${prefix}${stage}${upstreamStatus ? `（上游HTTP ${upstreamStatus}）` : ''}: ${rawMessage || '未知错误'}`;
}

function normalizeRunningHubTaskStatus(rawStatus) {
  const status = String(rawStatus || '').toUpperCase();
  if (['SUCCESS', 'SUCCEED', 'COMPLETED', 'FINISHED'].includes(status)) return 'completed';
  if (['FAILED', 'FAILURE', 'ERROR'].includes(status)) return 'failed';
  if (['QUEUED', 'PENDING', 'WAITING'].includes(status)) return 'queued';
  return 'running';
}

function findRunningHubOutput(outputs, params) {
  const flattenOutputs = input => {
    if (Array.isArray(input)) {
      return input.flatMap(flattenOutputs);
    }
    if (input && typeof input === 'object') {
      const nested = [];
      if (Array.isArray(input.outputs)) nested.push(...flattenOutputs(input.outputs));
      if (Array.isArray(input.data)) nested.push(...flattenOutputs(input.data));
      if (input.params && typeof input.params === 'object') nested.push(input.params);
      return [input, ...nested];
    }
    return [];
  };
  const items = flattenOutputs(outputs);
  const videoNodeId = String(params.video_output_node_id || '').trim();
  const getOutputUrl = item => item?.fileUrl || item?.cosUrl || item?.cos_url || item?.url || item?.mediaUrl || '';
  return items.find(item => String(item.nodeId || '') === videoNodeId && /mp4|video/i.test(String(item.fileType || getOutputUrl(item) || '')))
    || items.find(item => /mp4|video/i.test(String(item.fileType || getOutputUrl(item) || '')))
    || items.find(item => getOutputUrl(item))
    || null;
}

async function queryRunningHubTask(config, rhTaskId) {
  const params = config.params || DEFAULT_RUNNINGHUB_PARAMS;
  const apiBaseUrl = normalizeRunningHubBaseUrl(params.api_base_url || config.api_url);
  const apiKey = String(config.api_key_encrypted || '').trim();
  const headers = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    Host: new URL(apiBaseUrl).host
  };

  const outputResponse = await axios.post(`${apiBaseUrl}/task/openapi/outputs`, {
    apiKey,
    taskId: rhTaskId
  }, { headers, timeout: 30000 });

  if ([0, 200].includes(Number(outputResponse.data?.code))) {
    const output = findRunningHubOutput(outputResponse.data?.data, params);
    const outputUrl = output?.fileUrl || output?.cosUrl || output?.cos_url || output?.url || output?.mediaUrl || '';
    if (outputUrl) {
      return { status: 'completed', rawStatus: 'SUCCESS', resultUrl: outputUrl, response: outputResponse.data };
    }

    const rawOutputStatus = outputResponse.data?.data?.taskStatus || outputResponse.data?.data?.status || outputResponse.data?.data || outputResponse.data?.msg;
    const outputStatus = normalizeRunningHubTaskStatus(rawOutputStatus);
    if (rawOutputStatus && outputStatus !== 'completed') {
      return { status: outputStatus, rawStatus: rawOutputStatus, resultUrl: '', response: outputResponse.data };
    }
  }

  const statusResponse = await axios.post(`${apiBaseUrl}/task/openapi/status`, {
    apiKey,
    taskId: rhTaskId
  }, { headers, timeout: 30000 });

  if (![0, 200].includes(Number(statusResponse.data?.code))) {
    throw new Error(`RunningHub 状态查询失败: ${statusResponse.data?.msg || statusResponse.data?.message || '未知错误'}`);
  }

  const rawStatus = statusResponse.data?.data?.taskStatus || statusResponse.data?.data?.status || statusResponse.data?.data || statusResponse.data?.taskStatus;
  const status = normalizeRunningHubTaskStatus(rawStatus);
  return { status, rawStatus, resultUrl: '', response: statusResponse.data };
}

function isDeepSeekConfig(provider, apiUrl) {
  return String(provider || '').toLowerCase().includes('deepseek')
    || String(apiUrl || '').toLowerCase().includes('deepseek.com');
}

function applyDeepSeekChatOptions(requestBody, provider, apiUrl) {
  if (!isDeepSeekConfig(provider, apiUrl)) return requestBody;

  return {
    ...requestBody,
    // DeepSeek V4 models enable thinking by default. For JSON-only editing tasks,
    // disabling thinking prevents reasoning tokens from exhausting max_tokens
    // before the actual JSON content is emitted.
    thinking: { type: 'disabled' }
  };
}

function renderTextPromptTemplate(template, vars) {
  const source = String(template || DEFAULT_TEXT_USER_PROMPT_TEMPLATE).trim() || DEFAULT_TEXT_USER_PROMPT_TEMPLATE;
  let rendered = source.replace(/\{\{\s*(scriptText|actionText|maxDuration|minChars)\s*\}\}/g, (match, key) => {
    return String(vars[key] ?? '');
  });

  if (!/\{\{\s*scriptText\s*\}\}/.test(source)) {
    rendered += `\n\n口播文案：\n${vars.scriptText}`;
  }

  return rendered;
}

function stripJsonFences(content) {
  return String(content || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

function parseTextSegments(content) {
  const cleaned = stripJsonFences(content);
  try {
    const parsed = JSON.parse(cleaned);
    const segments = Array.isArray(parsed?.segments) ? parsed.segments : [];
    return segments
      .map((seg, index) => ({
        id: index + 1,
        original_text: String(seg.original_text || seg.original || '').trim(),
        revised_text: String(seg.revised_text || seg.revised || seg.original_text || '').trim(),
        duration: Math.max(1, Math.round(Number(seg.duration || seg.duration_estimate || 0)))
      }))
      .filter(seg => seg.revised_text);
  } catch (error) {
    throw new Error(`DeepSeek 返回内容不是合法 JSON: ${cleaned.slice(0, 180)}`);
  }
}

function extractChatContent(responseData) {
  const choice = Array.isArray(responseData?.choices) ? responseData.choices[0] : null;
  const content = choice?.message?.content ?? choice?.text ?? responseData?.output_text ?? responseData?.content;

  if (Array.isArray(content)) {
    return content
      .map(item => typeof item === 'string' ? item : (item?.text || item?.content || ''))
      .join('')
      .trim();
  }

  return String(content || '').trim();
}

async function callConfiguredTextApiForSegments(scriptText, actionText = '') {
  const textConfig = getTextConfig();
  const apiUrl = textConfig.api_url || 'https://api.deepseek.com/chat/completions';
  const apiKey = String(textConfig.api_key_encrypted || '').trim();
  const provider = textConfig.provider || 'DeepSeek';
  const model = textConfig.params?.model || 'deepseek-v4-flash';
  const maxTokens = Math.max(Number(textConfig.params?.max_tokens || 0), 8192);
  const maxDuration = Number(textConfig.params?.max_duration || 30);
  const minChars = Number(textConfig.params?.min_chars || 50);
  const systemPrompt = String(textConfig.params?.system_prompt || DEFAULT_TEXT_SYSTEM_PROMPT).trim() || DEFAULT_TEXT_SYSTEM_PROMPT;
  const userPromptTemplate = textConfig.params?.user_prompt_template || DEFAULT_TEXT_USER_PROMPT_TEMPLATE;

  if (!apiKey) {
    throw new Error('文本校验 API Key 未配置');
  }

  const prompt = renderTextPromptTemplate(userPromptTemplate, {
    scriptText,
    actionText: actionText || '无',
    maxDuration,
    minChars
  });

  const requestBody = applyDeepSeekChatOptions({
    model,
    messages: [
      {
        role: 'system',
        content: systemPrompt
      },
      { role: 'user', content: prompt }
    ],
    response_format: { type: 'json_object' },
    temperature: 0,
    max_tokens: maxTokens,
    stream: false
  }, provider, apiUrl);

  let response;
  let content = '';
  let lastFinishReason = '';
  let lastParseError = null;

  for (let attempt = 0; attempt < 3; attempt++) {
    response = await axios.post(
      apiUrl,
      requestBody,
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        timeout: 60000
      }
    );

    content = extractChatContent(response.data);
    lastFinishReason = response.data?.choices?.[0]?.finish_reason || '';
    if (content) {
      try {
        const segments = parseTextSegments(content);
        if (segments.length) return segments;
        lastParseError = new Error('DeepSeek 未返回有效分段');
      } catch (error) {
        lastParseError = error;
      }
    }

    if (lastFinishReason === 'length') {
      requestBody.max_tokens = Math.max(requestBody.max_tokens * 2, 16384);
    }
    requestBody.messages[1].content = `${prompt}\n\n再次强调：必须输出非空 JSON，且只能输出 {"segments":[...]}；不要输出思考过程。`;
  }

  if (!content) {
    const keys = Object.keys(response?.data || {}).join(',') || 'none';
    throw new Error(`DeepSeek 返回空内容（finish_reason=${lastFinishReason || 'unknown'}, response_keys=${keys}）。已关闭思考模式并重试，仍未获得正文。`);
  }

  throw lastParseError || new Error('DeepSeek 未返回有效分段');
}

// Load initial configs from file
let mockUsers = readUsersFromFile();
let mockApiConfigs = readConfigsFromFile();
let mockProjects = readProjectsFromFile();
let mockAudioLibrary = readAudioLibraryFromFile();
let mockPointsConfig = readPointsConfigFromFile();
let mockPointsLedger = readPointsLedgerFromFile();
const runningHubTasksByProject = new Map();

// Authentication endpoints
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;

  // Find user in mock database
  const user = mockUsers.find(u => u.email === email && u.password === password);

  if (user) {
    // Generate JWT token
    const token = jwt.sign(
      {
        id: user.id,
        email: user.email,
        role: user.role
      },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    return res.json({
      success: true,
      data: {
        token: token,
        user: {
          id: user.id,
          email: user.email,
          nickname: user.nickname,
          role: user.role,
          status: user.status,
          points: Number(user.points || 0)
        }
      },
      message: '登录成功'
    });
  } else {
    return res.status(401).json({
      success: false,
      message: '邮箱或密码错误'
    });
  }
});

app.post('/api/auth/register', (req, res) => {
  const { email, password, nickname } = req.body;

  // Check if user already exists
  const existingUser = mockUsers.find(u => u.email === email);
  if (existingUser) {
    return res.status(400).json({
      success: false,
      message: '用户已存在'
    });
  }

  // Create new user
  const newUser = {
    id: mockUsers.length + 1,
    email,
    password, // In a real app, this would be hashed
    nickname,
    role: 'user',
    status: 'active',
    points: 1000,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  mockUsers.push(newUser);
  saveUsersToFile(mockUsers);
  if (Number(newUser.points || 0) > 0) {
    addPointsLedgerEntry({
      userId: newUser.id,
      amount: Number(newUser.points || 0),
      balanceAfter: Number(newUser.points || 0),
      type: 'credit',
      action: 'register_initial_points',
      title: '注册送积分',
      description: '账号注册后获得初始积分'
    });
  }

  // Generate JWT token
  const token = jwt.sign(
    {
      id: newUser.id,
      email: newUser.email,
      role: newUser.role
    },
    JWT_SECRET,
    { expiresIn: '24h' }
  );

  return res.status(201).json({
    success: true,
    data: {
      token: token,
      user: {
        id: newUser.id,
        email: newUser.email,
        nickname: newUser.nickname,
        role: newUser.role,
        status: newUser.status,
        points: Number(newUser.points || 0)
      }
    },
    message: '注册成功'
  });
});

app.get('/api/account/summary', authenticateToken, (req, res) => {
  const user = getUserById(req.user.id);
  if (!user) {
    return res.status(404).json({ success: false, message: '用户不存在' });
  }
  res.json({
    success: true,
    data: {
      user: {
        id: user.id,
        email: user.email,
        nickname: user.nickname,
        role: user.role,
        status: user.status,
        points: Number(user.points || 0)
      },
      pricing: buildPointsPricingSummary()
    }
  });
});

app.get('/api/account/points-ledger', authenticateToken, (req, res) => {
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 50)));
  const records = mockPointsLedger
    .filter(item => Number(item.user_id) === Number(req.user.id))
    .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
    .slice(0, limit);

  res.json({
    success: true,
    data: {
      records,
      total: mockPointsLedger.filter(item => Number(item.user_id) === Number(req.user.id)).length
    }
  });
});

app.get('/api/admin/users', authenticateToken, requireRole(['admin', 'superuser']), (req, res) => {
  const users = mockUsers
    .map(user => ({
      id: user.id,
      email: user.email,
      nickname: user.nickname,
      role: user.role,
      status: user.status,
      points: Number(user.points || 0),
      created_at: user.created_at || '',
      projects: mockProjects.filter(project => Number(project.user_id) === Number(user.id)).length,
      tasks: mockProjects
        .filter(project => Number(project.user_id) === Number(user.id))
        .reduce((sum, project) => sum + (Array.isArray(project.tasks) ? project.tasks.length : 0), 0)
    }))
    .sort((a, b) => Number(a.id) - Number(b.id));

  res.json({ success: true, data: users });
});

app.post('/api/admin/users', authenticateToken, requireRole('superuser'), (req, res) => {
  const { email, password, nickname, role, points } = req.body || {};
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail || !password || !nickname) {
    return res.status(400).json({ success: false, message: '请填写完整的账号信息' });
  }
  if (!['admin', 'user'].includes(String(role || 'user'))) {
    return res.status(400).json({ success: false, message: '角色只能是管理员或普通会员' });
  }
  if (mockUsers.some(user => user.email === normalizedEmail)) {
    return res.status(400).json({ success: false, message: '该邮箱已存在' });
  }

  const newUser = {
    id: Math.max(0, ...mockUsers.map(user => Number(user.id) || 0)) + 1,
    email: normalizedEmail,
    password: String(password),
    nickname: String(nickname),
    role: String(role || 'user'),
    status: 'active',
    points: Math.max(0, Math.round(Number(points || 0))),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
  mockUsers.push(newUser);
  saveUsersToFile(mockUsers);
  if (Number(newUser.points || 0) > 0) {
    addPointsLedgerEntry({
      userId: newUser.id,
      amount: Number(newUser.points || 0),
      balanceAfter: Number(newUser.points || 0),
      type: 'credit',
      action: 'admin_create_user_points',
      title: '后台分配积分',
      description: '创建账号时由超级用户分配',
      operatorId: req.user.id
    });
  }

  res.status(201).json({
    success: true,
    data: {
      id: newUser.id,
      email: newUser.email,
      nickname: newUser.nickname,
      role: newUser.role,
      status: newUser.status,
      points: Number(newUser.points || 0),
      created_at: newUser.created_at,
      projects: 0,
      tasks: 0
    },
    message: '账号创建成功'
  });
});

app.put('/api/admin/users/:id', authenticateToken, requireRole('superuser'), (req, res) => {
  const targetId = Number(req.params.id);
  const user = getUserById(targetId);
  if (!user) {
    return res.status(404).json({ success: false, message: '用户不存在' });
  }
  const { nickname, role, status, points } = req.body || {};
  if (role !== undefined && !['user', 'admin', 'superuser'].includes(String(role))) {
    return res.status(400).json({ success: false, message: '无效的角色类型' });
  }
  if (status !== undefined && !['active', 'disabled'].includes(String(status))) {
    return res.status(400).json({ success: false, message: '无效的账号状态' });
  }
  if (nickname !== undefined) user.nickname = String(nickname).trim() || user.nickname;
  if (role !== undefined) user.role = String(role);
  if (status !== undefined) user.status = String(status);
  if (points !== undefined) {
    const beforePoints = Number(user.points || 0);
    const nextPoints = Math.max(0, Math.round(Number(points || 0)));
    user.points = nextPoints;
    const diff = nextPoints - beforePoints;
    if (diff !== 0) {
      addPointsLedgerEntry({
        userId: user.id,
        amount: diff,
        balanceAfter: nextPoints,
        type: diff > 0 ? 'credit' : 'debit',
        action: 'admin_adjust_points',
        title: diff > 0 ? '后台增加积分' : '后台扣减积分',
        description: '超级用户在后台调整账号积分',
        operatorId: req.user.id
      });
    }
  }
  user.updated_at = new Date().toISOString();
  saveUsersToFile(mockUsers);

  res.json({
    success: true,
    data: {
      id: user.id,
      email: user.email,
      nickname: user.nickname,
      role: user.role,
      status: user.status,
      points: Number(user.points || 0),
      created_at: user.created_at,
      projects: mockProjects.filter(project => Number(project.user_id) === Number(user.id)).length,
      tasks: mockProjects
        .filter(project => Number(project.user_id) === Number(user.id))
        .reduce((sum, project) => sum + (Array.isArray(project.tasks) ? project.tasks.length : 0), 0)
    },
    message: '用户信息已更新'
  });
});

app.get('/api/admin/points-config', authenticateToken, requireRole(['admin', 'superuser']), (req, res) => {
  const config = getPointsConfig();
  res.json({
    success: true,
    data: {
      config,
      pricing: buildPointsPricingSummary(config)
    }
  });
});

app.put('/api/admin/points-config', authenticateToken, requireRole('superuser'), (req, res) => {
  const body = req.body || {};
  mockPointsConfig = {
    ...getPointsConfig(),
    image_generation_cost: Math.max(0, Math.round(Number(body.image_generation_cost ?? DEFAULT_POINTS_CONFIG.image_generation_cost))),
    text_analysis_cost: Math.max(0, Math.round(Number(body.text_analysis_cost ?? DEFAULT_POINTS_CONFIG.text_analysis_cost))),
    video_generation_unit_chars: Math.max(1, Math.round(Number(body.video_generation_unit_chars ?? DEFAULT_POINTS_CONFIG.video_generation_unit_chars))),
    video_generation_unit_cost: Math.max(0, Math.round(Number(body.video_generation_unit_cost ?? DEFAULT_POINTS_CONFIG.video_generation_unit_cost))),
    discount_enabled: !!body.discount_enabled,
    discount_rate: normalizeDiscountRate(body.discount_rate ?? 1)
  };
  savePointsConfigToFile(mockPointsConfig);
  res.json({
    success: true,
    data: {
      config: getPointsConfig(),
      pricing: buildPointsPricingSummary(getPointsConfig())
    },
    message: '积分配置更新成功'
  });
});

// Projects endpoints
app.get('/api/projects', authenticateToken, (req, res) => {
  const userProjects = mockProjects
    .filter(project => Number(project.user_id) === Number(req.user.id))
    .sort((a, b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at));

  res.json({
    success: true,
    data: userProjects
  });
});

app.post('/api/projects', authenticateToken, (req, res) => {
  const { name } = req.body || {};
  const newProject = {
    id: Date.now(), // Use timestamp as ID for mock
    user_id: req.user.id,
    name: name || `新项目_${Date.now()}`,
    thumbnail_url: null,
    status: req.body?.status || 'draft',
    current_step: req.body?.current_step || 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    segments_count: 0
  };
  applyProjectFields(newProject, req.body || {});
  mockProjects.push(newProject);
  saveProjectsToFile(mockProjects);

  res.status(201).json({
    success: true,
    data: newProject
  });
});

app.get('/api/projects/:id', authenticateToken, (req, res) => {
  const id = String(req.params.id);
  const project = mockProjects.find(item => String(item.id) === id && Number(item.user_id) === Number(req.user.id));

  if (!project) {
    return res.status(404).json({
      success: false,
      message: '项目不存在或已删除'
    });
  }

  res.json({
    success: true,
    data: project
  });
});

app.post('/api/projects/:id/merged-videos', authenticateToken, mergedVideoUpload.single('video'), (req, res) => {
  const id = String(req.params.id);
  const projectIndex = mockProjects.findIndex(item => String(item.id) === id && Number(item.user_id) === Number(req.user.id));

  if (projectIndex === -1) {
    return res.status(404).json({
      success: false,
      message: '项目不存在或已删除'
    });
  }

  if (!req.file) {
    return res.status(400).json({
      success: false,
      message: '缺少合并后的视频文件'
    });
  }

  const mergedVideos = getProjectMergedVideos(mockProjects[projectIndex]);
  const fileUrl = `/uploads/merged/${req.file.filename}`;
  const mergedItem = {
    id: `merged-${Date.now()}-${Math.round(Math.random() * 1e6)}`,
    url: fileUrl,
    file_name: req.file.originalname || req.file.filename,
    stored_name: req.file.filename,
    mime_type: req.file.mimetype || 'video/webm',
    size: Number(req.file.size || 0),
    created_at: new Date().toISOString(),
    segments_count: Number(req.body.segments_count || 0),
    duration_seconds: Number(req.body.duration_seconds || 0),
    source_task_ids: parseSourceTaskIds(req.body.source_task_ids)
  };

  mergedVideos.unshift(mergedItem);
  mockProjects[projectIndex].merged_videos = mergedVideos;
  mockProjects[projectIndex].updated_at = new Date().toISOString();
  saveProjectsToFile(mockProjects);

  res.status(201).json({
    success: true,
    data: {
      item: mergedItem,
      merged_videos: mergedVideos
    },
    message: '合并视频已保存'
  });
});

app.get('/api/projects/:id/merged-videos/:mergeId/video', authenticateToken, (req, res) => {
  const id = String(req.params.id);
  const mergeId = String(req.params.mergeId);
  const project = mockProjects.find(item => String(item.id) === id && Number(item.user_id) === Number(req.user.id));

  if (!project) {
    return res.status(404).json({
      success: false,
      message: '项目不存在或已删除'
    });
  }

  const mergedItem = getProjectMergedVideos(project).find(item => String(item.id) === mergeId);
  if (!mergedItem) {
    return res.status(404).json({
      success: false,
      message: '合并视频不存在'
    });
  }

  const relativeUrl = String(mergedItem.url || '').trim();
  if (!relativeUrl.startsWith('/uploads/')) {
    return res.status(400).json({
      success: false,
      message: '合并视频地址无效'
    });
  }

  const localPath = path.join(UPLOADS_DIR, relativeUrl.replace(/^\/uploads\/?/, ''));
  if (!localPath.startsWith(UPLOADS_DIR) || !fs.existsSync(localPath)) {
    return res.status(404).json({
      success: false,
      message: '合并视频文件不存在'
    });
  }

  res.setHeader('Content-Type', mergedItem.mime_type || 'video/webm');
  const fileName = String(mergedItem.file_name || path.basename(localPath)).replace(/"/g, '');
  if (req.query.download === '1') {
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  } else {
    res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
  }
  res.sendFile(localPath);
});

app.put('/api/projects/:id', authenticateToken, (req, res) => {
  const id = String(req.params.id);
  const index = mockProjects.findIndex(item => String(item.id) === id && Number(item.user_id) === Number(req.user.id));

  if (index === -1) {
    return res.status(404).json({
      success: false,
      message: '项目不存在或已删除'
    });
  }

  mockProjects[index] = applyProjectFields(mockProjects[index], req.body || {});
  saveProjectsToFile(mockProjects);

  res.json({
    success: true,
    data: mockProjects[index],
    message: '项目已保存'
  });
});

app.delete('/api/projects/:id', authenticateToken, (req, res) => {
  const id = String(req.params.id);
  const before = mockProjects.length;
  mockProjects = mockProjects.filter(item => !(String(item.id) === id && Number(item.user_id) === Number(req.user.id)));

  if (mockProjects.length === before) {
    return res.json({
      success: true,
      message: '项目已删除'
    });
  }

  runningHubTasksByProject.delete(id);
  saveProjectsToFile(mockProjects);

  res.json({
    success: true,
    message: '项目已删除'
  });
});

// Upload endpoints
app.post('/api/upload/image', authenticateToken, imageUpload.single('image'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: '请选择图片文件' });
  }

  res.json({
    success: true,
    data: {
      url: `/uploads/${req.file.filename}`,
      filename: req.file.originalname || req.file.filename,
      stored_filename: req.file.filename,
      size: req.file.size
    }
  });
});

app.post('/api/upload/audio', authenticateToken, audioUpload.single('audio'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: '请选择音频文件' });
  }

  res.json({
    success: true,
    data: {
      url: `/uploads/${req.file.filename}`,
      filename: req.file.originalname || req.file.filename,
      stored_filename: req.file.filename,
      size: req.file.size
    }
  });
});

app.get('/api/audio-library', authenticateToken, (req, res) => {
  res.json({
    success: true,
    data: mockAudioLibrary.filter(item => Number(item.user_id) === Number(req.user.id))
  });
});

app.post('/api/audio-library', authenticateToken, async (req, res) => {
  const { name, url } = req.body || {};
  const sourceUrl = String(url || '').trim();
  if (!sourceUrl) {
    return res.status(400).json({ success: false, message: '缺少音频地址' });
  }

  try {
    const savedUrl = /^https?:\/\//i.test(sourceUrl)
      ? await downloadFileToUploads(sourceUrl, 'reference-audio')
      : sourceUrl;

    const item = {
      id: `audio-${Date.now()}`,
      user_id: req.user.id,
      name: String(name || '').trim() || `参考音频_${new Date().toISOString().slice(0, 10)}`,
      url: savedUrl,
      source_url: sourceUrl,
      created_at: new Date().toISOString()
    };

    mockAudioLibrary.push(item);
    saveAudioLibraryToFile(mockAudioLibrary);

    res.status(201).json({ success: true, data: item, message: '音频已保存' });
  } catch (error) {
    res.status(502).json({ success: false, message: `保存音频失败: ${error.message}` });
  }
});

// Segments endpoints
app.post('/api/segments/:projectId/segments', authenticateToken, async (req, res) => {
  const { script_text, action_text } = req.body;

  if (!script_text || !String(script_text).trim()) {
    return res.status(400).json({
      success: false,
      message: '请先输入口播文案'
    });
  }

  try {
    const pointsConfig = getPointsConfig();
    const textCost = getDiscountedCost(pointsConfig.text_analysis_cost, pointsConfig);
    const pointsCheck = ensureEnoughPoints(req.user.id, textCost);
    if (!pointsCheck.ok) {
      return res.status(400).json({ success: false, message: pointsCheck.message, code: 'INSUFFICIENT_POINTS' });
    }
    const segments = await callConfiguredTextApiForSegments(String(script_text).trim(), action_text || '');
    const updatedUser = deductUserPoints(req.user.id, textCost, {
      action: 'text_analysis',
      title: 'AI校验并分段',
      description: `文本分析消耗 ${textCost} 积分`,
      projectId: req.params.projectId,
      metadata: {
        script_chars: countChargeableChars(script_text)
      }
    });
    const projectIndex = mockProjects.findIndex(project => String(project.id) === String(req.params.projectId) && Number(project.user_id) === Number(req.user.id));
    if (projectIndex >= 0) {
      applyProjectFields(mockProjects[projectIndex], {
        script_text: String(script_text).trim(),
        action_text: action_text || '',
        segments,
        current_step: 3,
        status: 'draft'
      });
      saveProjectsToFile(mockProjects);
    }

    res.status(201).json({
      success: true,
      data: segments,
      message: 'DeepSeek 文本校验分段完成',
      points: {
        deducted: textCost,
        remaining: Number(updatedUser?.points || 0)
      }
    });
  } catch (error) {
    const upstreamStatus = error.response?.status;
    const upstreamMessage = error.response?.data?.error?.message || error.response?.data?.message || error.message;
    console.error('DeepSeek 文本校验失败:', upstreamMessage);

    res.status(502).json({
      success: false,
      message: `DeepSeek 文本校验失败${upstreamStatus ? `（上游HTTP ${upstreamStatus}）` : ''}: ${upstreamMessage}`
    });
  }
});

// Scenes endpoints
app.post('/api/scenes/:projectId/scene', authenticateToken, async (req, res) => {
  const { scene_type, scene_description, original_image_url, original_image_data, api_config } = req.body;

  console.log('Scene generation request:', {
    scene_type,
    scene_description,
    has_original_image_url: !!original_image_url,
    has_original_image_data: !!original_image_data,
    has_api_config: !!api_config,
    api_config_provider: api_config?.provider,
    api_config_type: api_config?.type
  });

  if (scene_type === 'skip') {
    return res.json({
      success: true,
      data: {
        scene_type,
        scene_description,
        original_image_url,
        processed_image_url: original_image_url
      },
      message: '已跳过场景生成'
    });
  }

  if (!scene_type || (!original_image_url && !original_image_data)) {
    return res.status(400).json({
      success: false,
      message: '请选择场景并上传原图'
    });
  }

  if (String(original_image_url || '').trim() === '/uploads/mock-image.jpg' && !String(original_image_data || '').trim()) {
    return res.status(400).json({
      success: false,
      message: '这个草稿里的原图仍是旧版占位图片，已经不能用于真实场景生成。请重新上传原图后再试。'
    });
  }

  try {
    const pointsConfig = getPointsConfig();
    const imageCost = getDiscountedCost(pointsConfig.image_generation_cost, pointsConfig);
    const pointsCheck = ensureEnoughPoints(req.user.id, imageCost);
    if (!pointsCheck.ok) {
      return res.status(400).json({ success: false, message: pointsCheck.message, code: 'INSUFFICIENT_POINTS' });
    }

    const imageConfig = buildImageConfig(api_config);
    const apiKey = normalizeApiKey(imageConfig.api_key_encrypted || '');
    const apiUrl = imageConfig.api_url || 'https://ark.cn-beijing.volces.com/api/v3/images/generations';
    const provider = imageConfig.provider || api_config?.provider || api_config?.type || '即梦AI';
    const model = imageConfig.params?.model || imageConfig.params?.req_key || api_config?.model || 'doubao-seedream-4-0-250828';
    const scenePrompts = imageConfig.params?.scene_prompts || imageConfig.params?.scenePrompts || {};
    const prompt = generateScenePrompt(scene_type, scene_description, scenePrompts);
    const isArkEndpoint = /\/api\/v\d+\/images\/generations/i.test(apiUrl) || /ark\.cn-.+\.volces\.com/i.test(apiUrl);

    if (!apiKey) {
      throw new Error('未读取到图像生成 API Key，请先在后台保存即梦配置');
    }

    console.log('Calling real image generation API:', {
      provider,
      apiUrl,
      model,
      endpoint: isArkEndpoint ? 'ark_images_generations' : 'volc_visual',
      prompt_preview: prompt.slice(0, 80)
    });

    const processedImageUrls = isArkEndpoint
      ? await callArkImageGeneration({
          apiUrl,
          apiKey,
          model,
          prompt,
          originalImageData: original_image_data,
          originalImageUrl: makeAbsoluteImageUrl(req, original_image_url)
        })
      : await callVisualImageGeneration({
          req,
          imageConfig: { ...imageConfig, provider },
          apiKey,
          prompt,
          originalImageUrl: original_image_url,
          originalImageData: original_image_data
        });
    const remoteProcessedImageUrlList = Array.isArray(processedImageUrls) ? processedImageUrls.filter(Boolean) : [processedImageUrls].filter(Boolean);
    const processedImageUrlList = await persistRemoteMediaList(remoteProcessedImageUrlList, 'generated-image');
    const processedImageUrl = processedImageUrlList[0] || remoteProcessedImageUrlList[0] || '';
    const projectIndex = mockProjects.findIndex(project => String(project.id) === String(req.params.projectId) && Number(project.user_id) === Number(req.user.id));
    if (projectIndex >= 0) {
      applyProjectFields(mockProjects[projectIndex], {
        original_image_url,
        scene_type,
        scene_description,
        processed_image_url: processedImageUrl,
        processed_image_urls: processedImageUrlList,
        selected_processed_image_index: 0,
        current_step: 2,
        status: 'draft'
      });
      saveProjectsToFile(mockProjects);
    }

    const updatedUser = deductUserPoints(req.user.id, imageCost, {
      action: 'image_generation',
      title: '图片生成',
      description: `生成场景消耗 ${imageCost} 积分`,
      projectId: req.params.projectId,
      metadata: {
        scene_type,
        scene_description: scene_description || ''
      }
    });

    return res.json({
      success: true,
      data: {
        scene_type,
        scene_description,
        original_image_url,
        processed_image_url: processedImageUrl,
        processed_image_urls: processedImageUrlList,
        degraded: false,
        mock: false,
        points: {
          deducted: imageCost,
          remaining: Number(updatedUser?.points || 0)
        }
      },
      message: '场景真实生成完成'
    });
  } catch (error) {
    const upstreamStatus = error.response?.status;
    const upstreamMessage = error.response?.data?.message || error.response?.data?.error || error.message;
    const friendlyMessage = /width or height too small|image decode error|image format unsupported/i.test(String(upstreamMessage || ''))
      ? '原图不符合即梦图生图要求：图片尺寸过小、格式异常，或图片内容无法被上游正常解码。请上传至少 512x512 的清晰 JPG/PNG 人物照片后重试。'
      : /Error when parsing request/i.test(String(upstreamMessage || ''))
        ? '即梦上游无法解析本次请求。常见原因是原图过大、图片编码异常或上游暂时不接受当前格式；系统会自动压缩本地大图后重试，请刷新后重新生成。'
        : upstreamMessage;
    console.error('真实场景生成失败:', upstreamMessage);

    return res.status(502).json({
      success: false,
      message: `真实场景生成失败${upstreamStatus ? `（上游HTTP ${upstreamStatus}）` : ''}: ${friendlyMessage}`
    });
  }
});

// Tasks endpoints
app.post('/api/tasks/:projectId/tasks', authenticateToken, async (req, res) => {
  const projectId = req.params.projectId;
  const { segments, action_text, source_image, reference_audio, voice_type } = req.body || {};

  if (!Array.isArray(segments) || !segments.length) {
    return res.status(400).json({ success: false, message: '请先完成文本分段' });
  }

  const digitalHumanConfig = getDigitalHumanConfig();
  const apiKey = String(digitalHumanConfig.api_key_encrypted || '').trim();
  const workflowId = String(digitalHumanConfig.workflow_id || '').trim();
  const params = digitalHumanConfig.params || DEFAULT_RUNNINGHUB_PARAMS;
  const apiBaseUrl = normalizeRunningHubBaseUrl(params.api_base_url || digitalHumanConfig.api_url);

  if (isPlaceholderKey(apiKey)) {
    return res.status(400).json({ success: false, message: '请先在后台配置真实的 RunningHub API Key' });
  }

  if (!workflowId) {
    return res.status(400).json({ success: false, message: '请先在后台配置 RunningHub WebApp ID / Workflow ID' });
  }

  if (!source_image) {
    return res.status(400).json({ success: false, message: '缺少数字人头像图片，请先上传照片并完成场景图选择' });
  }

  const workflowAudioFileName = resolveWorkflowAudioFileName(params, voice_type);

  if (voice_type && !['workflow_default', 'upload'].includes(voice_type) && !workflowAudioFileName) {
    return res.status(400).json({ success: false, message: '请选择有效的内置参考音频或上传参考音频' });
  }

  if (voice_type === 'upload' && !reference_audio) {
    return res.status(400).json({ success: false, message: '缺少参考音频，请先上传音频文件' });
  }

  const totalChars = segments.reduce((sum, segment) => sum + countChargeableChars(segment.revised_text || segment.text || ''), 0);
  const pointsConfig = getPointsConfig();
  const videoCost = computeVideoGenerationCostByChars(totalChars, pointsConfig);
  const pointsCheck = ensureEnoughPoints(req.user.id, videoCost.finalCost);
  if (!pointsCheck.ok) {
    return res.status(400).json({ success: false, message: pointsCheck.message, code: 'INSUFFICIENT_POINTS' });
  }

  try {
    const finalSourceImage = await ensureLocalUploadUrl(source_image, 'selected-image');
    if (!finalSourceImage) {
      throw new Error('最终确认图片不可用，请重新生成场景图后再试');
    }

    const existingProjectIndex = mockProjects.findIndex(project => String(project.id) === String(projectId) && Number(project.user_id) === Number(req.user.id));
    if (existingProjectIndex >= 0 && finalSourceImage !== source_image) {
      const existingList = Array.isArray(mockProjects[existingProjectIndex].processed_image_urls)
        ? mockProjects[existingProjectIndex].processed_image_urls
        : [];
      const selectedIndex = Number(mockProjects[existingProjectIndex].selected_processed_image_index || 0);
      const nextList = existingList.length ? [...existingList] : [String(mockProjects[existingProjectIndex].processed_image_url || source_image || '').trim()].filter(Boolean);
      if (selectedIndex >= 0 && selectedIndex < nextList.length) {
        nextList[selectedIndex] = finalSourceImage;
      }
      applyProjectFields(mockProjects[existingProjectIndex], {
        processed_image_url: finalSourceImage,
        processed_image_urls: nextList
      });
      saveProjectsToFile(mockProjects);
    }

    let imageFileName = '';
    let audioFileName = '';
    try {
      imageFileName = await uploadRunningHubMedia({
        apiBaseUrl,
        apiKey,
        source: finalSourceImage,
        fileType: 'image'
      });
    } catch (error) {
      error.runningHubStage = '上传最终确认图片';
      throw error;
    }

    if (reference_audio) {
      try {
        audioFileName = await uploadRunningHubMedia({
          apiBaseUrl,
          apiKey,
          source: reference_audio,
          fileType: 'audio'
        });
      } catch (error) {
        error.runningHubStage = '上传参考音频';
        throw error;
      }
    } else {
      audioFileName = workflowAudioFileName;
    }

    if (!imageFileName) {
      throw new Error('图片未能上传到 RunningHub，请确认图片来源可访问');
    }
    if (reference_audio && !audioFileName) {
      throw new Error('音频未能上传到 RunningHub，请确认音频文件可访问');
    }

    const createdTasks = segments.map((segment, index) => createQueuedDigitalHumanTask({
      projectId,
      segment,
      index,
      actionText: action_text || '',
      imageFileName,
      audioFileName
    }));
    const startedCount = await startQueuedDigitalHumanTasks(digitalHumanConfig, createdTasks);

    persistDigitalHumanProjectState(projectId, req.user.id, createdTasks, {
      segments,
      action_text: action_text || ''
    });
    const updatedUser = deductUserPoints(req.user.id, videoCost.finalCost, {
      action: 'video_generation',
      title: '视频生成',
      description: `按 ${videoCost.chars} 字计费，消耗 ${videoCost.finalCost} 积分`,
      projectId,
      metadata: {
        chars: videoCost.chars,
        units: videoCost.units,
        segment_count: segments.length
      }
    });

    res.status(201).json({
      success: true,
      data: {
        tasks: createdTasks.map(publicDigitalHumanTask),
        points: {
          deducted: videoCost.finalCost,
          remaining: Number(updatedUser?.points || 0),
          chars: videoCost.chars,
          units: videoCost.units
        }
      },
      message: `已提交第 ${startedCount || 1} 段，剩余 ${Math.max(0, createdTasks.length - startedCount)} 段已进入队列`
    });
  } catch (error) {
    if (error.code === 'SOURCE_IMAGE_UNAVAILABLE') {
      return res.status(400).json({
        success: false,
        message: `${error.message}${error.upstreamStatus ? `（上游HTTP ${error.upstreamStatus}）` : ''}`
      });
    }

    console.error('RunningHub 任务创建失败:', error.runningHubStage || '', error.response?.data?.msg || error.response?.data?.message || error.message);

    res.status(502).json({
      success: false,
      message: formatRunningHubCreateError('RunningHub 任务创建失败', error)
    });
  }
});

app.post('/api/tasks/:projectId/tasks/preview', authenticateToken, (req, res) => {
  const projectId = req.params.projectId;
  const { segments, action_text, source_image, reference_audio, voice_type } = req.body || {};
  const digitalHumanConfig = getDigitalHumanConfig();
  const params = digitalHumanConfig.params || DEFAULT_RUNNINGHUB_PARAMS;

  if (!Array.isArray(segments) || !segments.length) {
    return res.status(400).json({ success: false, message: '请先完成文本分段' });
  }

  const firstSegment = segments[0] || {};
  const workflowAudioFileName = resolveWorkflowAudioFileName(params, voice_type);
  const nodeInfoList = buildRunningHubNodeInfo({
    params,
    projectId,
    segment: firstSegment,
    imageFileName: source_image ? 'preview-uploaded-image.png' : '',
    audioFileName: reference_audio ? 'preview-uploaded-audio.mp3' : workflowAudioFileName,
    actionText: action_text || ''
  });

  res.json({
    success: true,
    data: {
      run_mode: params.run_mode || 'webapp',
      workflow_id: digitalHumanConfig.workflow_id || '',
      has_source_image: !!source_image,
      has_reference_audio: !!reference_audio,
      workflow_audio_file_name: workflowAudioFileName,
      nodeInfoList
    }
  });
});

app.get('/api/tasks/:projectId/tasks', authenticateToken, (req, res) => {
  const payload = getOwnedProjectTasks(req.params.projectId, req.user.id);
  if (payload.error) {
    return res.status(404).json({ success: false, message: payload.error });
  }
  const { tasks } = payload;
  res.json({
    success: true,
    data: tasks.map(publicDigitalHumanTask)
  });
});

app.get('/api/tasks/:projectId/tasks/:taskId/video', authenticateToken, async (req, res) => {
  const { projectId, taskId } = req.params;
  const payload = getOwnedProjectTask(projectId, req.user.id, taskId);
  if (payload.error) {
    return res.status(404).json({ success: false, message: payload.error });
  }
  const { task } = payload;
  const sourceUrl = String(task.result_url || '').trim();
  if (!sourceUrl) {
    return res.status(404).json({ success: false, message: '当前任务还没有可用的视频文件' });
  }

  try {
    const upstream = await axios.get(sourceUrl, {
      responseType: 'arraybuffer',
      timeout: 120000,
      maxRedirects: 5,
      headers: {
        'User-Agent': 'Mozilla/5.0'
      }
    });
    const requestedFileName = sanitizeDownloadFilename(req.query.filename || '');
    const upstreamFileName = path.basename(new URL(sourceUrl).pathname) || `digitalmuse-task-${(Number(task.segment_index || 0) + 1)}.mp4`;
    const fileName = req.query.filename ? requestedFileName : upstreamFileName;
    const contentType = upstream.headers['content-type'] || 'video/mp4';
    res.setHeader('Content-Type', contentType);
    if (req.query.download === '1') {
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`);
    } else {
      res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(fileName)}`);
    }
    res.send(Buffer.from(upstream.data));
  } catch (error) {
    const upstreamStatus = error.response?.status;
    const upstreamMessage = stringifyUpstreamData(error.response?.data) || error.message || '未知错误';
    res.status(502).json({
      success: false,
      message: `视频文件获取失败${upstreamStatus ? `（上游HTTP ${upstreamStatus}）` : ''}: ${upstreamMessage}`
    });
  }
});

app.post('/api/tasks/:projectId/tasks/:taskId/remove', authenticateToken, (req, res) => {
  const { projectId, taskId } = req.params;
  const payload = getOwnedProjectTask(projectId, req.user.id, taskId);
  if (payload.error) {
    return res.status(404).json({ success: false, message: payload.error });
  }
  const { tasks, task } = payload;

  if (task.status !== 'queued') {
    return res.status(400).json({ success: false, message: '只有排队中的任务可以移出队列' });
  }

  markDigitalHumanTaskRemoved(task);
  const projectStatus = persistDigitalHumanProjectState(projectId, req.user.id, tasks);

  res.json({
    success: true,
    data: {
      task: publicDigitalHumanTask(task),
      projectStatus
    },
    message: '任务已移出队列'
  });
});

app.post('/api/tasks/:projectId/tasks/:taskId/restore', authenticateToken, async (req, res) => {
  const { projectId, taskId } = req.params;
  const payload = getOwnedProjectTask(projectId, req.user.id, taskId);
  if (payload.error) {
    return res.status(404).json({ success: false, message: payload.error });
  }
  const { tasks, task } = payload;

  if (task.status !== 'removed') {
    return res.status(400).json({ success: false, message: '只有已移出的任务才能恢复排队' });
  }

  resetDigitalHumanTaskForQueue(task);
  const digitalHumanConfig = getDigitalHumanConfig();
  await startQueuedDigitalHumanTasks(digitalHumanConfig, tasks);
  const projectStatus = persistDigitalHumanProjectState(projectId, req.user.id, tasks);

  res.json({
    success: true,
    data: {
      task: publicDigitalHumanTask(task),
      tasks: tasks.map(publicDigitalHumanTask),
      projectStatus
    },
    message: '任务已恢复到队列'
  });
});

app.post('/api/tasks/:projectId/tasks/:taskId/restart', authenticateToken, async (req, res) => {
  const { projectId, taskId } = req.params;
  const payload = getOwnedProjectTask(projectId, req.user.id, taskId);
  if (payload.error) {
    return res.status(404).json({ success: false, message: payload.error });
  }
  const { tasks, task } = payload;

  if (!['removed', 'stopped', 'failed'].includes(task.status)) {
    return res.status(400).json({ success: false, message: '当前任务状态不支持重新开始制作' });
  }

  const pointsConfig = getPointsConfig();
  const restartCost = computeVideoGenerationCostByChars(countChargeableChars(task.revised_text || ''), pointsConfig);
  const pointsCheck = ensureEnoughPoints(req.user.id, restartCost.finalCost);
  if (!pointsCheck.ok) {
    return res.status(400).json({ success: false, message: pointsCheck.message, code: 'INSUFFICIENT_POINTS' });
  }

  resetDigitalHumanTaskForQueue(task);
  const digitalHumanConfig = getDigitalHumanConfig();
  await startQueuedDigitalHumanTasks(digitalHumanConfig, tasks);
  const projectStatus = persistDigitalHumanProjectState(projectId, req.user.id, tasks);
  const updatedUser = deductUserPoints(req.user.id, restartCost.finalCost, {
    action: 'video_restart',
    title: '重新制作视频',
    description: `重新制作片段消耗 ${restartCost.finalCost} 积分`,
    projectId,
    taskId: task.id,
    metadata: {
      chars: restartCost.chars,
      units: restartCost.units
    }
  });

  res.json({
    success: true,
    data: {
      task: publicDigitalHumanTask(task),
      tasks: tasks.map(publicDigitalHumanTask),
      projectStatus,
      points: {
        deducted: restartCost.finalCost,
        remaining: Number(updatedUser?.points || 0),
        chars: restartCost.chars,
        units: restartCost.units
      }
    },
    message: '任务已重新加入制作队列'
  });
});

app.post('/api/tasks/:projectId/tasks/:taskId/stop', authenticateToken, async (req, res) => {
  const { projectId, taskId } = req.params;
  const payload = getOwnedProjectTask(projectId, req.user.id, taskId);
  if (payload.error) {
    return res.status(404).json({ success: false, message: payload.error });
  }
  const { tasks, task } = payload;

  if (!['queued', 'running'].includes(task.status)) {
    return res.status(400).json({ success: false, message: '当前任务状态不支持停止' });
  }

  if (task.status === 'running' && task.rh_task_id) {
    try {
      await cancelRunningHubTask(getDigitalHumanConfig(), task.rh_task_id);
    } catch (error) {
      return res.status(502).json({
        success: false,
        message: `停止任务失败: ${error.message}`
      });
    }
  }

  markDigitalHumanTaskStopped(task);
  const digitalHumanConfig = getDigitalHumanConfig();
  await startQueuedDigitalHumanTasks(digitalHumanConfig, tasks);
  const projectStatus = persistDigitalHumanProjectState(projectId, req.user.id, tasks);

  res.json({
    success: true,
    data: {
      task: publicDigitalHumanTask(task),
      tasks: tasks.map(publicDigitalHumanTask),
      projectStatus
    },
    message: '任务已停止'
  });
});

app.get('/api/tasks/:projectId/tasks/sync', authenticateToken, async (req, res) => {
  const projectId = String(req.params.projectId);
  const payload = getOwnedProjectTasks(projectId, req.user.id);
  if (payload.error) {
    return res.status(404).json({ success: false, message: payload.error });
  }
  const { tasks } = payload;
  const digitalHumanConfig = getDigitalHumanConfig();
  let updatedCount = 0;

  for (const task of tasks) {
    if (!task.rh_task_id || ['completed', 'failed', 'stopped'].includes(task.status)) continue;

    try {
      const statusResult = await queryRunningHubTask(digitalHumanConfig, task.rh_task_id);
      const previousStatus = task.status;
      task.status = statusResult.status;
      task.progress = statusResult.status === 'completed' ? 100 : statusResult.status === 'queued' ? 20 : 65;
      task.progress_text = statusResult.status === 'completed'
        ? '已完成'
        : statusResult.status === 'failed'
          ? '生成失败'
          : 'RunningHub 生成中...';
      if (statusResult.resultUrl) task.result_url = statusResult.resultUrl;
      if (previousStatus !== task.status || statusResult.resultUrl) updatedCount++;
    } catch (error) {
      task.error_message = error.response?.data?.msg || error.response?.data?.message || error.message;
      task.progress_text = '状态同步失败，稍后重试';
    }
  }

  try {
    updatedCount += await startQueuedDigitalHumanTasks(digitalHumanConfig, tasks);
  } catch (error) {
    updatedCount += 1;
  }

  const projectStatus = persistDigitalHumanProjectState(projectId, req.user.id, tasks);

	  res.json({
	    success: true,
	    data: {
	      tasks: tasks.map(publicDigitalHumanTask),
	      projectStatus,
	      updatedCount
    }
  });
});

// API测试端点
app.post('/api/admin/test-api', authenticateToken, requireRole(['admin', 'superuser']), async (req, res) => {
  const { config_type } = req.body || {};
  const effectiveConfig = resolveAdminConfigInput(config_type, req.body || {});
  const { provider, api_url, api_key, workflow_id, params } = effectiveConfig;

  try {
    if (!config_type) {
      return res.status(400).json({
        success: false,
        message: 'config_type 为必填项'
      });
    }

    // 根据配置类型模拟不同的API测试
    if (config_type === 'image') {
      // 对于图像API，我们模拟一个简单的健康检查
      // 在真实的实现中，这里会向实际API发送测试请求

      // 简单验证API密钥格式
      if (!api_key || api_key.trim() === '') {
        return res.json({
          success: false,
          message: 'API密钥不能为空'
        });
      }

      // 简单验证URL格式
      if (!api_url || !api_url.startsWith('http')) {
        return res.json({
          success: false,
          message: 'API URL格式不正确'
        });
      }

      // 模拟API测试成功
      setTimeout(() => {
        res.json({
          success: true,
          message: `${provider} API 连接测试成功`,
          data: {
            connected: true,
            response_time: `${Math.floor(Math.random() * 200) + 50}ms`,
            provider: provider,
            api_url: api_url
          }
        });
      }, 500); // 模拟网络延迟

    } else if (config_type === 'text') {
      // 文本API测试逻辑
      if (!api_key || api_key.trim() === '') {
        return res.json({
          success: false,
          message: 'API密钥不能为空'
        });
      }

      if (!api_url || !api_url.startsWith('http')) {
        return res.json({
          success: false,
          message: 'API URL格式不正确'
        });
      }

      const start = Date.now();
      const model = params?.model || (provider === 'DeepSeek' ? 'deepseek-v4-flash' : provider);
      const response = await axios.post(
        api_url,
        applyDeepSeekChatOptions({
          model,
          messages: [
            { role: 'system', content: '你只回复 OK。' },
            { role: 'user', content: 'ping' }
          ],
          max_tokens: 8,
          temperature: 0
        }, provider, api_url),
        {
          headers: {
            Authorization: `Bearer ${api_key}`,
            'Content-Type': 'application/json'
          },
          timeout: 30000
        }
      );

      const text = response.data?.choices?.[0]?.message?.content;
      res.json({
        success: true,
        message: `${provider} API 连接测试成功`,
        data: {
          connected: true,
          response_time: `${Date.now() - start}ms`,
          provider: provider,
          model,
          response_preview: String(text || '').slice(0, 20)
        }
      });

    } else if (config_type === 'digital_human') {
      if (isPlaceholderKey(api_key)) {
        return res.json({
          success: false,
          message: '请输入真实的 RunningHub API Key'
        });
      }

      if (!workflow_id || !String(workflow_id).trim()) {
        return res.json({
          success: false,
          message: '请填写 RunningHub WebApp ID / Workflow ID'
        });
      }

      const requiredMappings = [
        ['text_node_id', '文案节点 ID'],
        ['text_field_name', '文案字段名'],
        ['image_node_id', '人物图片节点 ID'],
        ['image_field_name', '人物图片字段名'],
        ['video_num_frames_node_id', '视频帧数节点 ID'],
        ['video_num_frames_field_name', '视频帧数字段名'],
        ['video_output_node_id', '视频输出节点 ID']
      ];
      const missing = requiredMappings
        .filter(([key]) => !String(params?.[key] || '').trim())
        .map(([, label]) => label);

      if (missing.length) {
        return res.json({
          success: false,
          message: `节点映射缺失：${missing.join('、')}`
        });
      }

      res.json({
        success: true,
        message: `${provider} 配置字段校验通过。正式生成时会调用 RunningHub，不会在测试按钮里消耗任务额度。`,
        data: {
          provider,
          workflow_id,
          api_base_url: params?.api_base_url || api_url || DEFAULT_RUNNINGHUB_PARAMS.api_base_url,
          run_mode: params?.run_mode || DEFAULT_RUNNINGHUB_PARAMS.run_mode,
          default_audio_options: getWorkflowDefaultAudioOptions(params?.workflow_file),
          nodeInfoListPreview: buildRunningHubNodeInfo({
            params: { ...DEFAULT_RUNNINGHUB_PARAMS, ...(params || {}) },
            projectId: 'preview',
            segment: { id: 1, revised_text: '示例口播文案' },
            imageFileName: 'api/example-image.png',
            audioFileName: '',
            actionText: '自然微笑讲解'
          })
        }
      });
    }
  } catch (error) {
    res.json({
      success: false,
      message: `API测试失败: ${error.message}`
    });
  }
});

// API Config endpoints
app.get('/api/admin/configs', authenticateToken, requireRole(['admin', 'superuser']), (req, res) => {
  // Filter configs based on type if provided
  const type = req.query.type;
  let filteredConfigs = [...mockApiConfigs];

  if (type) {
    filteredConfigs = filteredConfigs.filter(config => config.config_type === type);
  }

  res.json({
    success: true,
    data: filteredConfigs.map(buildConfigPublicView)
  });
});

app.get('/api/admin/configs/:id', authenticateToken, requireRole(['admin', 'superuser']), (req, res) => {
  const id = parseInt(req.params.id);
  const config = mockApiConfigs.find(c => c.id === id);

  if (!config) {
    return res.status(404).json({
      success: false,
      message: '配置未找到'
    });
  }

  res.json({
    success: true,
    data: buildConfigPublicView(config)
  });
});

app.put('/api/admin/configs/:id', authenticateToken, requireRole(['admin', 'superuser']), (req, res) => {
  const id = parseInt(req.params.id);
  const configIndex = mockApiConfigs.findIndex(c => c.id === id);

  if (configIndex === -1) {
    return res.status(404).json({
      success: false,
      message: '配置未找到'
    });
  }

  const { config_type, provider, api_url, api_key, workflow_id, params } = req.body || {};
  const incomingApiKey = typeof api_key === 'string' ? api_key.trim() : api_key;
  const incomingWorkflowId = typeof workflow_id === 'string' ? workflow_id.trim() : workflow_id;

  // Update the config
  mockApiConfigs[configIndex] = {
    ...mockApiConfigs[configIndex],
    config_type: config_type || mockApiConfigs[configIndex].config_type,
    provider: provider || mockApiConfigs[configIndex].provider,
    api_url: api_url || mockApiConfigs[configIndex].api_url,
    api_key_encrypted: incomingApiKey ? incomingApiKey : mockApiConfigs[configIndex].api_key_encrypted,
    workflow_id: incomingWorkflowId ? incomingWorkflowId : mockApiConfigs[configIndex].workflow_id,
    params: params || mockApiConfigs[configIndex].params,
    updated_at: new Date().toISOString()
  };

  // Save configs to file
  saveConfigsToFile(mockApiConfigs);

  res.json({
    success: true,
    data: buildConfigPublicView(mockApiConfigs[configIndex]),
    message: '配置更新成功'
  });
});

app.post('/api/admin/configs', authenticateToken, requireRole(['admin', 'superuser']), (req, res) => {
  const { config_type, provider, api_url, api_key, workflow_id, params } = req.body;

  // Create new config
  const newConfig = {
    id: Math.max(...mockApiConfigs.map(c => c.id), 0) + 1, // Generate next ID
    config_type,
    provider,
    api_url,
    api_key_encrypted: api_key, // In a real app, this would be encrypted
    workflow_id,
    params: params || {},
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  mockApiConfigs.push(newConfig);

  // Save configs to file
  saveConfigsToFile(mockApiConfigs);

  res.status(201).json({
    success: true,
    data: buildConfigPublicView(newConfig),
    message: '配置创建成功'
  });
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'mock-api-server',
    message: 'Mock API server running successfully'
  });
});

// Middleware to authenticate JWT token
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const queryToken = String(req.query.access_token || req.query.token || '').trim();
  const token = (authHeader && authHeader.split(' ')[1]) || queryToken; // Bearer TOKEN or query token for direct file open/download

  if (!token) {
    return res.status(401).json({ success: false, message: '访问令牌缺失' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ success: false, message: '令牌无效' });
    }
    req.user = user;
    next();
  });
}

// Start server
app.listen(PORT, () => {
  console.log('\n🚀 DigitalMuse Mock API Server 运行中');
  console.log(`📡 地址: http://localhost:${PORT}`);
  console.log(`📚 健康检查: http://localhost:${PORT}/api/health`);
  console.log(`🔐 支持测试账户:`);
  console.log(`   - 用户: test@example.com / test123456`);
  console.log(`   - 管理员: admin@example.com / admin123456`);
  console.log(`   - 超级用户: superuser@example.com / super123456`);
  console.log('');
});

module.exports = app;
