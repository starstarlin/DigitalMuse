
/* ================================================================
   STATE MANAGEMENT
   ================================================================ */
const State = {
  currentPage: 'login',
  loginTab: 'login',
  user: null,
  isAdmin: false,
  // Project
  projects: [],
  currentProject: null,
  currentStep: 1,
  uploadedImage: null,
  uploadedImageName: '',
  selectedScene: null,
  customScene: '',
  sceneGenerated: false,
  processedImage: null,
  // Core step
  scriptText: '',
  actionText: '',
  segments: [],
  segmentsGenerated: false,
  selectedVoice: null,
  uploadedAudio: null,
  // Queue
  tasks: [],
  // Admin
  adminPage: 'users',
  adminUsers: [
    {id:1,email:'admin@example.com',nickname:'管理员',role:'admin',status:'active',created:'2026-04-01',projects:12,tasks:45},
    {id:2,email:'test@example.com',nickname:'测试用户',role:'user',status:'active',created:'2026-04-10',projects:3,tasks:8},
    {id:3,email:'creator@example.com',nickname:'内容创作者',role:'user',status:'active',created:'2026-04-15',projects:7,tasks:22},
    {id:4,email:'blocked@example.com',nickname:'已禁用户',role:'user',status:'disabled',created:'2026-04-18',projects:0,tasks:0},
  ],
  apiConfigs: {
    image: {type:'即梦AI',url:'https://ark.cn-beijing.volces.com/api/v3/images/generations',key:'your-jimeng-api-key',model:'your-model-id'},
    text: {type:'DashScope/Qwen3',url:'https://coding.dashscope.aliyuncs.com/apps/anthropic',key:'sk-sp-4f040f7d633a45418cef67d3914bd7d3',maxDuration:30,minChars:50}, // 使用您提供的BASE URL
    digitalHuman: {key:'RH-xxxxxxxxxxxx',workflowId:'2044707038609018882',concurrency:5},
  },
  workflowParams: {duration:25,min_resolution:768,expand_ratio:0.18,inference_steps:25,dynamic_scale:1.1,motion_scale:1.0,lip_sync_align:true,motion_smooth:true},
  // UI state
  showUserDropdown: false,
  showModal: null,
  editingSegment: null,
  editingTask: null,
  adminSearchQuery: '',
  adminMobileMenuOpen: false,
  // Register form
  regEmail:'',regPassword:'',regConfirm:'',regNickname:'',
  // Login form
  loginEmail:'',loginPassword:'',
  // Profile
  profileNickname:'',profilePassword:'',
};

// 存储测试面板拖动状态的全局变量
let testPanelDragState = {
  isDragging: false,
  offsetX: 0,
  offsetY: 0
};


const Users = {
  'test@example.com': {email:'test@example.com',password:'test123456',nickname:'测试用户',role:'user'},
  'admin@example.com': {email:'admin@example.com',password:'admin123456',nickname:'管理员',role:'admin'},
  'superuser@example.com': {email:'superuser@example.com',password:'super123456',nickname:'超级用户',role:'admin'}, // 超级用户账户
};

/* ================================================================
   API CONFIG & UTILITIES
   ================================================================ */
const API_BASE = 'http://localhost:3001/api';

// 加载API配置
        }
      });

      console.log('API配置加载成功:', State.apiConfigs);
    }
  } catch (error) {
    console.error('加载API配置失败:', error);
    // 失败时保持现有配置不变
  }
}
    input.type = 'text';
    icon.textContent = '👁️‍🗨️'; // 更改图标为闭眼
  } else {
    input.type = 'password';
    icon.textContent = '👁️'; // 更改图标为睁眼
  }
}

function getToken() {
  return localStorage.getItem('token');
}

function setToken(token) {
  localStorage.setItem('token', token);
}

function clearToken() {
  localStorage.removeItem('token');
}

async function apiRequest(endpoint, options = {}) {
  const url = `${API_BASE}${endpoint}`;
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers
  };
  const token = getToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  
  try {
    const response = await fetch(url, {
      ...options,
      headers
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      if (response.status === 401) {
        clearToken();
        State.currentPage = 'login';
        State.user = null;
        showToast('登录已过期，请重新登录', 'error');
        render();
      }
      throw new Error(data.message || '请求失败');
    }
    
    return data;
  } catch (error) {
    console.error('API Error:', error);
    throw error;
  }
}

// 加载API配置
async function loadAPIConfigs() {
  try {
    const result = await apiRequest('/admin/configs', { method: 'GET' });

    if (result.success && result.data) {
      const configs = result.data;

      // 更新状态中的配置
      configs.forEach(config => {
        if (config.config_type === 'image') {
          State.apiConfigs.image = {
            type: config.provider,
            url: config.api_url,
            key: config.api_key_encrypted || '',
            model: config.params && config.params.model || 'default-model'
          };
        } else if (config.config_type === 'text') {
          State.apiConfigs.text = {
            type: config.provider,
            url: config.api_url,
            key: config.api_key_encrypted || '',
            maxDuration: config.params && config.params.max_duration || 30,
            minChars: config.params && config.params.min_chars || 50
          };
        } else if (config.config_type === 'digital_human') {
          State.apiConfigs.digitalHuman = {
            key: config.api_key_encrypted || '',
            workflowId: config.workflow_id || '',
            concurrency: config.params && config.params.concurrency || 5
          };
        }
      });

      console.log('API配置加载成功:', State.apiConfigs);
    }
  } catch (error) {
    console.error('加载API配置失败:', error);
    // 失败时保持现有配置不变
  }
}

async function apiUpload(endpoint, formData, onProgress) {
  const url = `${API_BASE}${endpoint}`;
  const token = getToken();
  
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    
    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable && onProgress) {
        const percent = Math.round((e.loaded / e.total) * 100);
        onProgress(percent);
      }
    });
    
    xhr.addEventListener('load', () => {
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(data);
        } else {
          reject(new Error(data.message || '上传失败'));
        }
      } catch (e) {
        reject(new Error('响应解析失败'));
      }
    });
    
    xhr.addEventListener('error', () => reject(new Error('网络错误')));
    
    xhr.open('POST', url);
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }
    xhr.send(formData);
  });
}

/* ================================================================
   RENDER ENGINE
   ================================================================ */
function render() {
  const app = document.getElementById('app');
  let html = '';
  if (State.currentPage === 'login') {
    html = renderLogin();
  } else if (State.currentPage.startsWith('admin')) {
    html = `<div class="app-admin">${renderAdmin()}</div>`;
  } else {
    html = `<div class="app-user">${renderNav()}${renderCurrentPage()}</div>`;
  }
  app.innerHTML = html;
  bindEvents();

  // 添加可拖动和折叠的测试账户浮窗
  if (State.currentPage !== 'login') {
    // 检查是否已存在测试面板，如果存在则更新，否则创建
    let testPanel = document.getElementById('test-account-panel');
    if (testPanel) {
      testPanel.remove();
    }

    testPanel = document.createElement('div');
    testPanel.id = 'test-account-panel';
    testPanel.innerHTML = `
      <div id="test-panel-header" style="background: rgba(0,0,0,0.8); border: 1px solid rgba(255,255,255,0.2); border-radius: 8px 8px 0 0; padding: 10px; min-width: 40px; cursor: move; backdrop-filter: blur(10px); display: flex; align-items: center; justify-content: center;">
        <span id="test-panel-toggle" style="font-size: 18px; color: #00d4ff; cursor: pointer;">🔧</span>
      </div>
      <div id="test-panel-content" style="display: none; background: rgba(0,0,0,0.8); border: 1px solid rgba(255,255,255,0.2); border-top: none; border-radius: 0 0 8px 8px; padding: 10px; min-width: 160px; backdrop-filter: blur(10px);">
        <div style="font-size: 12px; color: #8892a4; margin-bottom: 8px; text-align: center;">测试账户</div>
        <div style="display: flex; flex-direction: column; gap: 6px;">
          <button class="btn btn-sm" data-action="loginTestAccount" data-email="superuser@example.com" data-password="super123456" style="font-size: 11px; padding: 5px;">超级用户</button>
          <button class="btn btn-sm" data-action="loginTestAccount" data-email="admin@example.com" data-password="admin123456" style="font-size: 11px; padding: 5px;">管理员</button>
          <button class="btn btn-sm" data-action="loginTestAccount" data-email="test@example.com" data-password="test123456" style="font-size: 11px; padding: 5px;">普通用户</button>
        </div>
      </div>
    `;

    document.body.appendChild(testPanel);

    // 添加拖动功能
    const header = document.getElementById('test-panel-header');
    const panel = document.getElementById('test-account-panel');

    header.addEventListener('mousedown', (e) => {
      testPanelDragState.isDragging = true;
      testPanelDragState.offsetX = e.clientX - panel.getBoundingClientRect().left;
      testPanelDragState.offsetY = e.clientY - panel.getBoundingClientRect().top;
      panel.style.cursor = 'grabbing';
      e.preventDefault();
    });

    document.addEventListener('mousemove', (e) => {
      if (testPanelDragState.isDragging) {
        panel.style.left = (e.clientX - testPanelDragState.offsetX) + 'px';
        panel.style.top = (e.clientY - testPanelDragState.offsetY) + 'px';
      }
    });

    document.addEventListener('mouseup', () => {
      testPanelDragState.isDragging = false;
      panel.style.cursor = 'default';
    });

    // 添加展开收起功能
    const toggleBtn = document.getElementById('test-panel-toggle');
    const content = document.getElementById('test-panel-content');

    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isHidden = content.style.display === 'none';
      content.style.display = isHidden ? 'block' : 'none';
      // 切换图标
      toggleBtn.textContent = isHidden ? '✕' : '🔧';
    });

    // 初始化位置
    panel.style.position = 'fixed';
    panel.style.right = '20px';
    panel.style.top = '20px';
    panel.style.zIndex = '1000';
  } else {
    // 如果在登录页面，移除测试面板
    const existingPanel = document.getElementById('test-account-panel');
    if (existingPanel) {
      existingPanel.remove();
    }
  }
}

/* ================================================================
   TOAST
   ================================================================ */
function showToast(msg, type='success', isAdmin=false) {
  const container = document.getElementById('toasts');
  const toast = document.createElement('div');
  toast.className = `toast ${type} ${isAdmin?'toast-admin':''}`;
  toast.textContent = msg;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

/* ================================================================
   LOGIN / REGISTER
   ================================================================ */
function renderLogin() {
  const isLogin = State.loginTab === 'login';
  return `<div class="app-user"><div class="login-page page">
    <div class="login-card">
      <h1>DigitalMuse</h1>
      <p class="subtitle">AI数字人视频制作平台</p>
      <div class="login-tabs">
        <div class="login-tab ${isLogin?'active':''}" data-action="switchTab" data-tab="login">登录</div>
        <div class="login-tab ${!isLogin?'active':''}" data-action="switchTab" data-tab="register">注册</div>
      </div>
      ${isLogin ? `
        <form onsubmit="return false" autocomplete="on">
        <div class="input-group"><label>邮箱</label><input class="input-dark" type="email" placeholder="请输入邮箱" data-bind="loginEmail" value="${State.loginEmail}" autocomplete="email"></div>
        <div class="input-group"><label>密码</label><input class="input-dark" type="password" placeholder="请输入密码" data-bind="loginPassword" value="${State.loginPassword}" autocomplete="current-password"></div>
        <button class="btn btn-primary" data-action="doLogin" ${(!State.loginEmail||!State.loginPassword)?'disabled':''}>登 录</button>
        </form>
        <p class="login-footer">测试账号: test@example.com / test123456</p>
        <div style="margin-top: 16px; text-align: center;">
          <button class="btn btn-ghost" data-action="loginTestAccount" data-email="superuser@example.com" data-password="super123456" style="margin-bottom: 8px;">登录超级用户</button>
          <button class="btn btn-ghost" data-action="loginTestAccount" data-email="admin@example.com" data-password="admin123456" style="margin-bottom: 8px;">登录管理员</button>
          <button class="btn btn-ghost" data-action="loginTestAccount" data-email="test@example.com" data-password="test123456">登录普通用户</button>
        </div>
      ` : `
        <form onsubmit="return false" autocomplete="on">
        <div class="input-group"><label>昵称</label><input class="input-dark" placeholder="请输入昵称" data-bind="regNickname" value="${State.regNickname}" autocomplete="name"></div>
        <div class="input-group"><label>邮箱</label><input class="input-dark" type="email" placeholder="请输入邮箱" data-bind="regEmail" value="${State.regEmail}" autocomplete="email"></div>
        <div class="input-group"><label>密码</label><input class="input-dark" type="password" placeholder="请输入密码(6位以上)" data-bind="regPassword" value="${State.regPassword}" autocomplete="new-password"></div>
        <div class="input-group"><label>确认密码</label><input class="input-dark" type="password" placeholder="再次输入密码" data-bind="regConfirm" value="${State.regConfirm}" autocomplete="new-password"></div>
        <button class="btn btn-primary" data-action="doRegister" ${(!State.regEmail||!State.regPassword||!State.regConfirm||!State.regNickname)?'disabled':''}>注 册</button>
        </form>
        <p class="login-footer">已有账号？<a data-action="switchTab" data-tab="login">去登录</a></p>
      `}
    </div>
  </div></div>`;
}

/* ================================================================
   NAV HEADER
   ================================================================ */
function renderNav() {
  const initial = State.user ? State.user.nickname.charAt(0) : '?';
  const isAdminUser = State.user && State.user.role === 'admin';
  return `<nav class="nav-header">
    <div class="nav-logo" data-action="goHome">DigitalMuse</div>
    <div class="nav-right">
      ${isAdminUser ? `<div class="nav-admin-btn" data-action="goAdmin">管理后台</div>` : ''}
      <div class="nav-user" data-action="toggleDropdown" style="position:relative">
        <div class="nav-avatar">${initial}</div>
        <span class="nav-name">${State.user?State.user.nickname:''}</span>
        ${State.showUserDropdown ? `<div class="user-dropdown">
          <a data-action="goProfile">个人设置</a>
          <a data-action="doLogout">退出登录</a>
        </div>` : ''}
      </div>
    </div>
  </nav>`;
}

/* ================================================================
   PAGE ROUTER
   ================================================================ */
function renderCurrentPage() {
  switch(State.currentPage) {
    case 'dashboard': return renderDashboard();
    case 'create': return renderCreateFlow();
    case 'profile': return renderProfile();
    default: return renderDashboard();
  }
}

/* ================================================================
   DASHBOARD
   ================================================================ */
function renderDashboard() {
  return `<div class="dashboard page">
    <div class="dash-header">
      <h2>我的项目</h2>
    </div>
    <div class="project-grid">
      <div class="project-card project-new" data-action="newProject">
        <div class="plus">+</div>
        <span style="color:var(--text-muted);font-size:14px">创建新项目</span>
      </div>
      ${State.projects.map((p,i) => `
        <div class="project-card" data-action="openProject" data-idx="${i}">
          <div class="thumb">${p.image ? `<img src="${p.image}" alt="">` : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>'}</div>
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
            <h4>${p.name}</h4>
            <span class="project-status status-${p.status}">${{draft:'草稿',processing:'生成中',completed:'已完成',failed:'失败'}[p.status]}</span>
          </div>
          <div class="meta">
            <span>${p.segments||0} 个片段</span>
            <span>${p.date}</span>
          </div>
        </div>
      `).join('')}
    </div>
  </div>`;
}

/* ================================================================
   STEP NAVIGATION
   ================================================================ */
function renderStepNav() {
  const steps = [{n:1,l:'上传照片'},{n:2,l:'场景选择'},{n:3,l:'文案制作'},{n:4,l:'生成视频'}];
  return `<div class="step-nav">${steps.map((s,i) => {
    const cls = State.currentStep === s.n ? 'active' : (State.currentStep > s.n ? 'done' : '');
    return `<div class="step-item ${cls}">
      <div class="step-dot">${State.currentStep > s.n ? '✓' : s.n}</div>
      <span class="step-label">${s.l}</span>
    </div>${i < steps.length-1 ? '<div class="step-line"></div>' : ''}`;
  }).join('')}</div>`;
}

/* ================================================================
   CREATE FLOW
   ================================================================ */
function renderCreateFlow() {
  return `<div class="page">${renderStepNav()}
    <div class="step-page">
      <div class="step-content">
        ${State.currentStep === 1 ? renderStep1() : ''}
        ${State.currentStep === 2 ? renderStep2() : ''}
        ${State.currentStep === 3 ? renderStep3() : ''}
        ${State.currentStep === 4 ? renderStep4() : ''}
      </div>
    </div>
    ${State.showModal ? renderModal() : ''}
  </div>`;
}

/* ================================================================
   STEP 1: UPLOAD
   ================================================================ */
function renderStep1() {
  return `<h2 style="font-size:20px;font-weight:600;margin-bottom:8px">上传人物照片</h2>
    <p style="color:var(--text-secondary);font-size:14px;margin-bottom:24px">请上传一张正面、清晰、无遮挡的人物照片 (JPG/PNG, ≥512x512)</p>
    ${!State.uploadedImage ? `
    <div class="upload-zone" id="uploadZone" data-action="triggerUpload">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
      <h3>点击或拖拽上传照片</h3>
      <p>支持 JPG、PNG 格式</p>
      <input type="file" id="fileInput" accept=".jpg,.jpeg,.png" style="display:none">
    </div>
    ` : ''}
    ${State.uploadedImage ? `
      <div class="upload-preview" style="position: relative;">
        <img src="${State.uploadedImage}" alt="预览" style="cursor: pointer;" data-action="triggerUpload">
        <div style="position: absolute; top: 8px; right: 8px; background: rgba(0,0,0,0.6); border-radius: 50%; padding: 6px; cursor: pointer;" data-action="triggerUpload" title="编辑图片">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>
        </div>
      </div>
      <p style="text-align:center;margin-top:8px;font-size:13px;color:var(--text-secondary)">${State.uploadedImageName}</p>
    ` : ''}
    <div class="step-actions">
      <button class="btn btn-ghost" data-action="goHome">取消</button>
      <button class="btn btn-primary" data-action="nextStep" ${!State.uploadedImage?'disabled':''}>下一步</button>
    </div>`;
}

/* ================================================================
   STEP 2: SCENE
   ================================================================ */
function renderStep2() {
  const scenes = [
    {id:'skip',icon:'⏭️',label:'跳过(保持原图)'},
    {id:'office',icon:'🏢',label:'办公室场景'},
    {id:'classroom',icon:'🏫',label:'教室场景'},
    {id:'mall',icon:'🏬',label:'商场场景'},
    {id:'custom',icon:'✏️',label:'自定义场景'},
  ];
  return `<h2 style="font-size:20px;font-weight:600;margin-bottom:8px">场景更换</h2>
    <p style="color:var(--text-secondary);font-size:14px;margin-bottom:20px">保持人物主体不变，选择合适的背景场景（可选）</p>

    ${!State.sceneGenerated ? `
    <!-- 居中的图像预览 -->
    <div style="display: flex; justify-content: center; margin-bottom: 24px;">
      <div style="position: relative; display: inline-block;">
        <img src="${State.uploadedImage}" alt="上传的图片" style="max-width: 300px; max-height: 300px; border-radius: var(--radius); border: 1px solid var(--bg-card-border); object-fit: contain; cursor: pointer;" data-action="triggerUpload">
        <div style="position: absolute; top: 8px; right: 8px; background: rgba(0,0,0,0.6); border-radius: 50%; padding: 6px; cursor: pointer; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center;" data-action="triggerUpload" title="编辑图片">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>
        </div>
      </div>
    </div>
    ` : ''}

    <div class="scene-grid">
      ${scenes.map(s => `<div class="scene-option ${State.selectedScene===s.id?'selected':''}" data-action="selectScene" data-scene="${s.id}">
        <div class="icon">${s.icon}</div>
        <div class="label">${s.label}</div>
      </div>`).join('')}
    </div>
    ${State.selectedScene === 'custom' ? `<div class="scene-custom">
      <div class="input-group"><label>自定义场景描述</label>
      <input class="input-dark" placeholder="例如：现代简约直播间，暖色灯光" data-bind="customScene" value="${State.customScene}"></div>
    </div>` : ''}
    ${State.sceneGenerated ? `
      <div class="compare-view">
        <div style="position: relative;">
          <div class="img-box"><img src="${State.uploadedImage}" alt="原图" style="cursor: pointer;" data-action="triggerUpload"></div>
          <div style="position: absolute; top: 8px; right: 8px; background: rgba(0,0,0,0.6); border-radius: 50%; padding: 4px; cursor: pointer; width: 24px; height: 24px; display: flex; align-items: center; justify-content: center;" data-action="triggerUpload" title="编辑原图">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>
          </div>
          <p class="compare-label">原图</p>
        </div>
        <div style="position: relative;">
          <div class="img-box"><img src="${State.processedImage||State.uploadedImage}" alt="新图" style="cursor: pointer;" data-action="triggerUpload"></div>
          <div style="position: absolute; top: 8px; right: 8px; background: rgba(0,0,0,0.6); border-radius: 50%; padding: 4px; cursor: pointer; width: 24px; height: 24px; display: flex; align-items: center; justify-content: center;" data-action="triggerUpload" title="编辑图片">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>
          </div>
          <p class="compare-label">场景更换后</p>
        </div>
      </div>
    ` : ''}
    <div class="step-actions">
      <button class="btn btn-ghost" data-action="prevStep">上一步</button>
      <div style="display:flex;gap:12px">
        ${State.sceneGenerated ? `<button class="btn btn-ghost" data-action="regenerateScene">重新生成</button>` : ''}
        ${!State.sceneGenerated && State.selectedScene && State.selectedScene !== 'skip' ? `<button class="btn btn-primary" data-action="generateScene" ${State.selectedScene==='custom'&&!State.customScene?'disabled':''}>生成场景</button>` : ''}
        ${State.selectedScene === 'skip' || State.sceneGenerated ? `<button class="btn btn-primary" data-action="nextStep">下一步</button>` : ''}
        ${!State.selectedScene ? `<button class="btn btn-primary" disabled>请选择场景</button>` : ''}
      </div>
    </div>`;
}

/* ================================================================
   STEP 3: CORE
   ================================================================ */
function renderStep3() {
  const imgSrc = State.processedImage || State.uploadedImage;
  return `<div class="core-layout">
    <div class="preview-panel">
      <div class="preview-img" style="position: relative;">
        <img src="${imgSrc}" alt="人物" style="cursor: pointer;" data-action="triggerUpload">
        <div style="position: absolute; top: 12px; right: 12px; background: rgba(0,0,0,0.6); border-radius: 50%; padding: 8px; cursor: pointer; width: 32px; height: 32px; display: flex; align-items: center; justify-content: center;" data-action="triggerUpload" title="编辑图片">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>
        </div>
      </div>
      <button class="btn btn-ghost btn-sm" style="margin-top:12px;width:100%" data-action="triggerUpload">替换图片</button>
    </div>
    <div class="text-panel">
      <div class="input-group">
        <label>口播文案（必填）</label>
        <textarea class="input-dark" placeholder="请输入口播文案内容，最多5000字..." data-bind="scriptText" style="min-height:160px">${State.scriptText}</textarea>
        <div class="char-count">${State.scriptText.length} / 5000</div>
      </div>
      <div class="input-group">
        <label>人物动作描述（选填）</label>
        <input class="input-dark" placeholder="描述人物动作，如：微笑、手势、点头等" data-bind="actionText" value="${State.actionText}">
      </div>
      <button class="ai-check-btn" data-action="aiCheck" ${!State.scriptText?'disabled':''}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2a4 4 0 0 1 4 4c0 1.95-1.4 3.58-3.25 3.93L12 22"/><path d="M8 6a4 4 0 0 1 8 0"/><path d="M6 12h12"/></svg>
        AI 校验并分段
      </button>
    </div>
    ${State.segmentsGenerated ? renderSegments() : ''}
    ${State.segmentsGenerated ? renderVoiceArea() : ''}
  </div>
  <div class="step-actions" style="margin-top:32px">
    <button class="btn btn-ghost" data-action="prevStep">上一步</button>
    <button class="btn btn-primary" data-action="nextStep" ${!(State.segmentsGenerated && State.selectedVoice)?'disabled':''}>开始制作</button>
  </div>`;
}

function renderSegments() {
  return `<div class="segments-area">
    <h3><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent-cyan)" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg> AI分段结果</h3>
    <div class="segment-cards">
      ${State.segments.map((seg,i) => `<div class="segment-card">
        <div class="seg-num">${i+1}</div>
        <div class="seg-duration">≈${seg.duration}s</div>
        ${seg.original !== seg.revised ? `<div class="seg-original">${seg.original}</div>` : ''}
        <div class="seg-revised">${seg.revised}</div>
        <span class="seg-edit" data-action="editSegment" data-idx="${i}">✎ 编辑</span>
      </div>`).join('')}
    </div>
  </div>`;
}

function renderVoiceArea() {
  const voices = [
    {id:'upload',icon:'🎙️',name:'上传音频',desc:'MP3/WAV, ≤50MB'},
    {id:'female',icon:'👩',name:'默认女声',desc:'标准女声，自然亲和'},
    {id:'male',icon:'👨',name:'默认男声',desc:'标准男声，沉稳专业'},
    {id:'emotion',icon:'🎭',name:'情感语音',desc:'多种情感风格'},
  ];
  return `<div class="voice-area">
    <h3>选择声音（必选）</h3>
    <div class="voice-options">
      ${voices.map(v => `<div class="voice-opt ${State.selectedVoice===v.id?'selected':''}" data-action="selectVoice" data-voice="${v.id}">
        <div class="v-icon">${v.icon}</div>
        <div class="v-name">${v.name}</div>
        <div class="v-desc">${v.desc}</div>
      </div>`).join('')}
    </div>
    ${State.selectedVoice === 'upload' ? `
      <div style="margin-top:14px">
        <div class="upload-zone" style="padding:24px" data-action="triggerAudioUpload">
          <p style="font-size:13px">${State.uploadedAudio ? '✓ 已上传: '+State.uploadedAudio : '点击上传音频文件 (MP3/WAV)'}</p>
          <input type="file" id="audioInput" accept=".mp3,.wav" style="display:none">
        </div>
      </div>
    ` : ''}
  </div>`;
}

/* ================================================================
   STEP 4: QUEUE
   ================================================================ */
function renderStep4() {
  const completed = State.tasks.filter(t=>t.status==='completed').length;
  const running = State.tasks.filter(t=>t.status==='running').length;
  const queued = State.tasks.filter(t=>t.status==='queued').length;
  const failed = State.tasks.filter(t=>t.status==='failed').length;
  const stopped = State.tasks.filter(t=>t.status==='stopped').length;
  const total = State.tasks.length;
  const doneCount = completed + failed + stopped;
  const pagePercent = total > 0 ? Math.round((State.tasks.reduce((s,t)=> s + (t.status==='completed'?100 : t.status==='failed'||t.status==='stopped'?100 : t.progress), 0)) / total) : 0;
  const allFinished = State.tasks.every(t => t.status==='completed'||t.status==='failed'||t.status==='stopped');
  const allCompleted = completed === total && total > 0;
  const imgSrc = State.processedImage || State.uploadedImage;

  return `<h2 style="font-size:20px;font-weight:600;margin-bottom:4px">生成视频</h2>
    <p style="color:var(--text-secondary);font-size:14px;margin-bottom:20px">共 ${total} 个片段</p>

    <!-- Page-level progress -->
    <div class="queue-page-progress">
      <div class="qp-info">
        <span class="qp-label">${allCompleted?'全部完成':allFinished?'任务结束':'生成进度'} · 已完成 ${completed}/${total}</span>
        <span class="qp-percent">${pagePercent}%</span>
      </div>
      <div class="qp-bar"><div class="qp-fill" style="width:${pagePercent}%"></div></div>
    </div>

    <div class="queue-stats">
      <div class="queue-stat">已完成 <span>${completed}</span></div>
      <div class="queue-stat">运行中 <span>${running}</span></div>
      <div class="queue-stat">排队中 <span>${queued}</span></div>
      ${stopped>0?`<div class="queue-stat">已停止 <span style="color:var(--text-muted)">${stopped}</span></div>`:''}
      ${failed>0?`<div class="queue-stat" style="border-color:rgba(244,63,94,0.2)">失败 <span style="color:var(--accent-rose)">${failed}</span></div>`:''}
    </div>

    <!-- Card grid -->
    <div class="task-grid">
      ${State.tasks.map((t,i) => {
        const statusMap = {queued:'排队中',running:t.progressText||'生成中',completed:'已完成',failed:'失败',stopped:'已停止'};
        const statusCls = 's-'+t.status;
        return `<div class="tcard">
          <div class="tcard-header">
            <span class="tcard-num"><i>${i+1}</i>片段 ${i+1}</span>
            <span class="tcard-status ${statusCls}">${statusMap[t.status]}</span>
          </div>
          <!-- Video preview area -->
          <div class="tcard-video">
            ${imgSrc ? `
            <div style="position: relative; width: 100%; height: 100%;">
              <img class="placeholder-img" src="${imgSrc}" alt="" style="cursor: pointer;" data-action="triggerUpload">
              <div style="position: absolute; top: 8px; right: 8px; background: rgba(0,0,0,0.6); border-radius: 50%; padding: 4px; cursor: pointer; width: 24px; height: 24px; display: flex; align-items: center; justify-content: center;" data-action="triggerUpload" title="编辑图片">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>
              </div>
            </div>
            ` : '<div style="width:100%;height:100%;background:rgba(255,255,255,0.02)"></div>'}
            <div class="video-overlay">
              ${t.status==='completed' ? `
                <div class="completed-badge"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg></div>
                <span style="font-size:12px;color:rgba(255,255,255,0.7);margin-top:4px">${t.duration}s · 已就绪</span>
              ` : ''}
              ${t.status==='running' ? `
                <div class="vid-progress-text">${t.progress}%</div>
                <div class="vid-phase">${t.progressText||'生成中...'}</div>
              ` : ''}
              ${t.status==='queued' ? `
                <div class="stopped-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.5)" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg></div>
                <span style="font-size:12px;color:rgba(255,255,255,0.5)">等待中...</span>
              ` : ''}
              ${t.status==='failed' ? `
                <div class="failed-icon"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#f43f5e" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg></div>
                <span style="font-size:12px;color:rgba(244,63,94,0.8)">生成失败</span>
              ` : ''}
              ${t.status==='stopped' ? `
                <div class="stopped-icon"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.5)" stroke-width="2"><rect x="6" y="6" width="12" height="12" rx="1"/></svg></div>
                <span style="font-size:12px;color:rgba(255,255,255,0.5)">已停止</span>
              ` : ''}
            </div>
            ${(t.status==='running'||t.status==='completed'||t.status==='failed') ? `<div class="vid-bar"><div class="vid-bar-fill ${t.status}" style="width:${t.progress}%"></div></div>` : ''}
          </div>
          <!-- Card body -->
          <div class="tcard-body">
            <div class="tcard-text">${t.text}</div>
            <div class="tcard-meta">
              <span>≈${t.duration}s</span>
              ${t.action ? `<span>动作: ${t.action}</span>` : ''}
              ${t.status==='running' ? `<span style="color:var(--accent-cyan)"><span class="spinner" style="width:10px;height:10px;border-width:1.5px;vertical-align:middle;margin-right:2px"></span> ${t.progress}%</span>` : ''}
            </div>
            <div class="tcard-actions">
              ${t.status==='queued' ? `
                <button class="btn btn-ghost" data-action="editTask" data-idx="${i}">编辑</button>
                <button class="btn btn-danger" data-action="stopTask" data-idx="${i}">停止</button>
              ` : ''}
              ${t.status==='running' ? `
                <button class="btn btn-danger" data-action="stopTask" data-idx="${i}">停止</button>
              ` : ''}
              ${t.status==='completed' ? `
                <button class="btn btn-ghost" data-action="previewTask" data-idx="${i}">预览</button>
                <button class="btn btn-primary" data-action="downloadTask" data-idx="${i}">下载</button>
              ` : ''}
              ${t.status==='failed' ? `
                <button class="btn btn-ghost" data-action="editTask" data-idx="${i}">编辑</button>
                <button class="btn btn-primary" data-action="retryTask" data-idx="${i}">重新生成</button>
              ` : ''}
              ${t.status==='stopped' ? `
                <button class="btn btn-ghost" data-action="editTask" data-idx="${i}">编辑</button>
                <button class="btn btn-primary" data-action="retryTask" data-idx="${i}">重新生成</button>
              ` : ''}
            </div>
          </div>
        </div>`;
      }).join('')}
    </div>

    ${allCompleted ? `<div class="merge-area">
      <p>所有 ${total} 个片段已生成完毕</p>
      <div style="display:flex;gap:12px">
        <button class="btn btn-ghost" data-action="downloadAll">批量下载</button>
        <button class="btn btn-primary" data-action="mergeAll">合并所有片段</button>
      </div>
    </div>` : ''}
    ${allFinished && !allCompleted ? `<div class="merge-area">
      <p>任务已结束，${completed} 个成功 / ${failed+stopped} 个未完成</p>
      <div style="display:flex;gap:12px">
        ${completed>0?`<button class="btn btn-ghost" data-action="downloadAll">下载已完成</button>`:''}
        ${completed>1?`<button class="btn btn-primary" data-action="mergeAll">合并已完成片段</button>`:''}
      </div>
    </div>` : ''}
    <div class="step-actions">
      <button class="btn btn-ghost" data-action="goHome">返回首页</button>
    </div>`;
}

/* ================================================================
   PROFILE PAGE
   ================================================================ */
function renderProfile() {
  const u = State.user;
  return `<div class="dashboard page"><div style="max-width:520px;margin:32px auto">
    <h2 style="font-size:20px;font-weight:600;margin-bottom:24px">个人设置</h2>
    <div class="profile-card">
      <div class="profile-avatar">${u.nickname.charAt(0)}</div>
      <div class="input-group"><label>邮箱</label><input class="input-dark" value="${u.email}" disabled></div>
      <div class="input-group"><label>昵称</label><input class="input-dark" data-bind="profileNickname" value="${State.profileNickname||u.nickname}" placeholder="输入新昵称"></div>
      <div class="input-group"><label>新密码（留空则不修改）</label><input class="input-dark" type="password" data-bind="profilePassword" value="${State.profilePassword||''}" placeholder="输入新密码"></div>
      <div style="display:flex;gap:12px;margin-top:20px">
        <button class="btn btn-ghost" data-action="goHome">返回</button>
        <button class="btn btn-primary" data-action="saveProfile">保存修改</button>
      </div>
    </div>
  </div></div>`;
}

/* ================================================================
   MODAL
   ================================================================ */
function renderModal() {
  if (State.showModal === 'editSegment') {
    const seg = State.segments[State.editingSegment];
    return `<div class="modal-overlay" data-action="closeModal">
      <div class="modal" onclick="event.stopPropagation()">
        <h3>编辑片段 ${State.editingSegment+1}</h3>
        <div class="input-group"><label>文案内容</label>
          <textarea class="input-dark" id="modalText" style="min-height:120px">${seg.revised}</textarea>
        </div>
        <div class="modal-actions">
          <button class="btn btn-ghost" data-action="closeModal">取消</button>
          <button class="btn btn-primary" data-action="saveSegment">保存</button>
        </div>
      </div>
    </div>`;
  }
  if (State.showModal === 'editTask') {
    const task = State.tasks[State.editingTask];
    const isStopped = task.status === 'stopped';
    const isFailed = task.status === 'failed';
    const isQueued = task.status === 'queued';
    return `<div class="modal-overlay" data-action="closeModal">
      <div class="modal" onclick="event.stopPropagation()" style="max-width:560px">
        <h3 style="display:flex;align-items:center;gap:8px">
          编辑片段 ${State.editingTask+1}
          ${isFailed?'<span style="font-size:12px;color:var(--accent-rose);font-weight:500">· 生成失败</span>':''}
          ${isStopped?'<span style="font-size:12px;color:var(--text-muted);font-weight:500">· 已停止</span>':''}
        </h3>
        <div class="input-group" style="margin-bottom:16px">
          <label>口播文案</label>
          <textarea class="input-dark" id="modalText" style="min-height:140px">${task.text}</textarea>
          <div class="char-count" style="margin-top:4px">${task.text.length} 字</div>
        </div>
        <div class="input-group" style="margin-bottom:16px">
          <label>人物动作描述</label>
          <input class="input-dark" id="modalAction" placeholder="描述人物动作，如：微笑、手势、点头等" value="${task.action||State.actionText||''}">
        </div>
        <div class="modal-actions">
          <button class="btn btn-ghost" data-action="closeModal">取消</button>
          ${(isStopped||isFailed) ? `<button class="btn btn-primary" data-action="saveAndRetryTask">保存并重新生成</button>` : ''}
          ${isQueued ? `<button class="btn btn-primary" data-action="saveTask">保存</button>` : ''}
        </div>
      </div>
    </div>`;
  }
  if (State.showModal === 'adminEditUser') {
    const u = State.adminEditingUser;
    return `<div class="modal-overlay" data-action="closeModal">
      <div class="modal modal-admin" onclick="event.stopPropagation()">
        <h3 style="color:var(--admin-text)">编辑用户</h3>
        <div class="input-group" style="margin-bottom:14px"><label style="color:var(--admin-text-secondary)">邮箱</label><input class="input-admin" value="${u.email}" disabled></div>
        <div class="input-group" style="margin-bottom:14px"><label style="color:var(--admin-text-secondary)">昵称</label><input class="input-admin" id="adminEditNickname" value="${u.nickname}"></div>
        <div class="input-group" style="margin-bottom:14px"><label style="color:var(--admin-text-secondary)">角色</label>
          <select class="input-admin" id="adminEditRole"><option value="user" ${u.role==='user'?'selected':''}>普通用户</option><option value="admin" ${u.role==='admin'?'selected':''}>管理员</option></select>
        </div>
        <div class="modal-actions">
          <button class="btn-admin-ghost" data-action="closeModal">取消</button>
          <button class="btn-admin" data-action="saveAdminUser">保存</button>
        </div>
      </div>
    </div>`;
  }
  return '';
}

/* ================================================================
   ADMIN PAGES
   ================================================================ */
function renderAdmin() {
  return `<div class="admin-mobile-nav">
    <div class="admin-mobile-toggle" data-action="toggleAdminMobileMenu">☰ 菜单导航</div>
    <div class="admin-mobile-menu ${State.adminMobileMenuOpen?'':'hidden'}" id="adminMobileMenu">
      <a class="${State.adminPage==='users'?'active':''}" data-action="adminNav" data-page="users">用户管理</a>
      <a class="${State.adminPage==='api'?'active':''}" data-action="adminNav" data-page="api">API 配置</a>
      <a class="${State.adminPage==='workflow'?'active':''}" data-action="adminNav" data-page="workflow">工作流参数</a>
      <a data-action="backToUser">返回用户端</a>
    </div>
  </div>
  <div class="admin-layout">
    <div class="admin-sidebar">
      <div class="logo">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>
        DigitalMuse
      </div>
      <div class="admin-nav">
        <a class="${State.adminPage==='users'?'active':''}" data-action="adminNav" data-page="users">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
          用户管理
        </a>
        <a class="${State.adminPage==='api'?'active':''}" data-action="adminNav" data-page="api">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
          API 配置
        </a>
        <a class="${State.adminPage==='workflow'?'active':''}" data-action="adminNav" data-page="workflow">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
          工作流参数
        </a>
        <a data-action="backToUser" style="margin-top:20px;border-top:1px solid var(--admin-border);padding-top:12px">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5"/><polyline points="12 19 5 12 12 5"/></svg>
          返回用户端
        </a>
      </div>
    </div>
    <div class="admin-main">
      ${State.adminPage === 'users' ? renderAdminUsers() : ''}
      ${State.adminPage === 'api' ? renderAdminAPI() : ''}
      ${State.adminPage === 'workflow' ? renderAdminWorkflow() : ''}
    </div>
  </div>
  ${State.showModal ? renderModal() : ''}`;
}

function renderAdminUsers() {
  const q = State.adminSearchQuery.toLowerCase();
  const filtered = State.adminUsers.filter(u => !q || u.email.toLowerCase().includes(q) || u.nickname.toLowerCase().includes(q));
  return `<div class="admin-header"><h2>用户管理</h2></div>
    <div class="admin-search">
      <input class="input-admin" placeholder="搜索邮箱或昵称..." data-bind="adminSearchQuery" value="${State.adminSearchQuery}">
    </div>
    <div class="admin-card" style="padding:0;overflow:hidden">
      <div class="admin-table-wrap">
      <table class="admin-table">
        <thead><tr><th>用户</th><th>角色</th><th>状态</th><th>项目数</th><th>注册日期</th><th>操作</th></tr></thead>
        <tbody>
          ${filtered.map(u => `<tr>
            <td><div style="font-weight:500">${u.nickname}</div><div style="font-size:12px;color:var(--admin-text-secondary)">${u.email}</div></td>
            <td><span class="admin-badge ${u.role==='admin'?'badge-admin':'badge-user'}">${u.role==='admin'?'管理员':'用户'}</span></td>
            <td><span class="admin-badge ${u.status==='active'?'badge-active':'badge-disabled'}">${u.status==='active'?'正常':'已禁用'}</span></td>
            <td>${u.projects}</td>
            <td>${u.created}</td>
            <td>
              <div style="display:flex;gap:8px;align-items:center">
                <button class="admin-toggle ${u.status==='active'?'on':''}" data-action="toggleUserStatus" data-id="${u.id}"></button>
                <button class="btn-admin-ghost" data-action="editAdminUser" data-id="${u.id}">编辑</button>
              </div>
            </td>
          </tr>`).join('')}
        </tbody>
      </table>
      </div>
    </div>`;
}

function renderAdminAPI() {
  const c = State.apiConfigs;
  return `<div class="admin-header"><h2>API 配置</h2></div>
    <div class="admin-card">
      <h3>图像生成 API</h3>
      <div class="admin-form-grid">
        <div class="input-group"><label style="color:var(--admin-text-secondary)">API 类型</label>
          <select class="input-admin" id="imgType"><option ${c.image.type==='Stable Diffusion'?'selected':''}>Stable Diffusion</option><option ${c.image.type==='MJ'?'selected':''}>Midjourney</option><option ${c.image.type==='即梦AI'?'selected':''}>即梦AI-图片生成4.6</option><option ${c.image.type==='DALL-E'?'selected':''}>DALL-E</option></select></div>
        <div class="input-group"><label style="color:var(--admin-text-secondary)">API 地址</label><input class="input-admin" id="imgUrl" value="${c.image.url}"></div>
        <div class="input-group" style="position: relative;"><label style="color:var(--admin-text-secondary)">API Key</label>
        <input class="input-admin" id="imgKey" type="password" value="${c.image.key}"><span class="toggle-password" style="position: absolute; right: 10px; top: 38px; cursor: pointer; color: #64748b;" onclick="togglePasswordVisibility('imgKey')">👁️</span></div>
        <div class="input-group"><label style="color:var(--admin-text-secondary)">模型ID</label><input class="input-admin" id="imgModel" value="${c.image.model}"></div>
      </div>
      <p style="color:var(--admin-text-secondary);font-size:13px;margin-top:10px;">提示：配置将在后端服务中使用</p>
      <div style="display:flex;gap:12px;margin-top:16px">
        <button class="btn-admin" data-action="saveImageAPI">保存配置</button>
      </div>
    </div>
    <div class="admin-card">
      <h3>文本校验 API</h3>
      <div class="admin-form-grid">
        <div class="input-group"><label style="color:var(--admin-text-secondary)">大模型</label>
          <select class="input-admin" id="textType"><option ${c.text.type==='GPT-4'?'selected':''}>GPT-4</option><option ${c.text.type==='DashScope/Qwen3'?'selected':''}>DashScope/Qwen3</option><option>Claude-3</option><option>文心一言</option></select></div>
        <div class="input-group"><label style="color:var(--admin-text-secondary)">API 地址</label><input class="input-admin" id="textUrl" value="${c.text.url}"></div>
        <div class="input-group" style="position: relative;"><label style="color:var(--admin-text-secondary)">API Key</label>
        <input class="input-admin" id="textKey" type="password" value="${c.text.key}"><span class="toggle-password" style="position: absolute; right: 10px; top: 38px; cursor: pointer; color: #64748b;" onclick="togglePasswordVisibility('textKey')">👁️</span></div>
        <div class="input-group"><label style="color:var(--admin-text-secondary)">单段最大时长(秒)</label><input class="input-admin" id="textMaxDur" type="number" value="${c.text.maxDuration}"></div>
        <div class="input-group"><label style="color:var(--admin-text-secondary)">最小分段字数</label><input class="input-admin" id="textMinChars" type="number" value="${c.text.minChars}"></div>
      </div>
      <p style="color:var(--admin-text-secondary);font-size:13px;margin-top:10px;">提示：配置将在实际生成过程中使用</p>
      <div style="display:flex;gap:12px;margin-top:16px">
        <button class="btn-admin" data-action="saveTextAPI">保存配置</button>
      </div>
    </div>
    <div class="admin-card">
      <h3>数字人生成 API (RunningHub)</h3>
      <div class="admin-form-grid">
        <div class="input-group" style="position: relative;"><label style="color:var(--admin-text-secondary)">API Key</label>
        <input class="input-admin" id="rhKey" type="password" value="${c.digitalHuman.key}"><span class="toggle-password" style="position: absolute; right: 10px; top: 38px; cursor: pointer; color: #64748b;" onclick="togglePasswordVisibility('rhKey')">👁️</span></div>
        <div class="input-group"><label style="color:var(--admin-text-secondary)">Workflow ID</label><input class="input-admin" id="rhWorkflow" value="${c.digitalHuman.workflowId}"></div>
        <div class="input-group"><label style="color:var(--admin-text-secondary)">并发数</label><input class="input-admin" id="rhConcurrency" type="number" value="${c.digitalHuman.concurrency}"></div>
      </div>
      <p style="color:var(--admin-text-secondary);font-size:13px;margin-top:10px;">提示：配置将在实际生成过程中使用</p>
      <div style="display:flex;gap:12px;margin-top:16px">
        <button class="btn-admin" data-action="saveRHAPI">保存配置</button>
      </div>
    </div>`;
}

function renderAdminWorkflow() {
  const w = State.workflowParams;
  return `<div class="admin-header"><h2>工作流参数</h2></div>
    <div class="admin-card">
      <h3>ComfyUI Sonic 数字人模型参数</h3>
      <p style="color:var(--admin-text-secondary);font-size:13px;margin-bottom:20px;margin-top:-8px">基于 Qwen3+TTS+InfiniTetalk 工作流配置</p>
      <div class="admin-form-grid">
        <div class="input-group"><label style="color:var(--admin-text-secondary)">视频时长 (duration)</label><input class="input-admin" id="wfDuration" type="number" value="${w.duration}" step="0.1"></div>
        <div class="input-group"><label style="color:var(--admin-text-secondary)">输出分辨率 (min_resolution)</label>
          <select class="input-admin" id="wfResolution"><option value="768" ${w.min_resolution===768?'selected':''}>768</option><option value="896" ${w.min_resolution===896?'selected':''}>896</option><option value="1024" ${w.min_resolution===1024?'selected':''}>1024</option></select></div>
        <div class="input-group"><label style="color:var(--admin-text-secondary)">人脸扩展比例 (expand_ratio)</label><input class="input-admin" id="wfExpand" type="number" value="${w.expand_ratio}" step="0.01" min="0" max="1"></div>
        <div class="input-group"><label style="color:var(--admin-text-secondary)">去噪步数 (inference_steps)</label><input class="input-admin" id="wfSteps" type="number" value="${w.inference_steps}" min="10" max="50"></div>
        <div class="input-group"><label style="color:var(--admin-text-secondary)">嘴部动作强度 (dynamic_scale)</label><input class="input-admin" id="wfDynamic" type="number" value="${w.dynamic_scale}" step="0.1" min="0" max="3"></div>
        <div class="input-group"><label style="color:var(--admin-text-secondary)">整体动作幅度 (motion_scale)</label><input class="input-admin" id="wfMotion" type="number" value="${w.motion_scale}" step="0.1" min="0" max="3"></div>
        <div class="input-group"><label style="color:var(--admin-text-secondary)">嘴形对齐校准</label>
          <div style="display:flex;align-items:center;gap:8px"><button class="admin-toggle ${w.lip_sync_align?'on':''}" data-action="toggleWF" data-key="lip_sync_align"></button><span style="font-size:13px;color:var(--admin-text-secondary)">${w.lip_sync_align?'已开启':'已关闭'}</span></div></div>
        <div class="input-group"><label style="color:var(--admin-text-secondary)">动作平滑</label>
          <div style="display:flex;align-items:center;gap:8px"><button class="admin-toggle ${w.motion_smooth?'on':''}" data-action="toggleWF" data-key="motion_smooth"></button><span style="font-size:13px;color:var(--admin-text-secondary)">${w.motion_smooth?'已开启':'已关闭'}</span></div></div>
      </div>
      <div style="display:flex;gap:12px;margin-top:20px">
        <button class="btn-admin" data-action="saveWorkflow">保存参数</button>
        <button class="btn-admin-ghost" data-action="resetWorkflow">恢复默认</button>
      </div>
    </div>`;
}

/* ================================================================
   EVENT BINDING
   ================================================================ */
function bindEvents() {
  // Data binding for inputs
  document.querySelectorAll('[data-bind]').forEach(el => {
    const key = el.dataset.bind;
    const evt = el.tagName === 'TEXTAREA' ? 'input' : 'input';

    // 对于登录相关的输入字段，只更新状态而不立即重新渲染
    if (key === 'loginEmail' || key === 'loginPassword' ||
        key === 'regEmail' || key === 'regPassword' ||
        key === 'regConfirm' || key === 'regNickname') {
      el.addEventListener(evt, e => {
        State[key] = e.target.value;
        // 特定情况下只更新按钮状态而不是整个页面
        updateLoginButtonState();
      });
    } else {
      el.addEventListener(evt, e => {
        State[key] = e.target.value;
        // Re-render for dependent UI but debounce
        clearTimeout(el._debounce);
        el._debounce = setTimeout(() => render(), 300);
      });
    }

    // Immediate re-render on change for selects
    if (el.tagName === 'SELECT') {
      el.addEventListener('change', () => { State[key] = el.value; render(); });
    }
  });

  // Action buttons
  document.querySelectorAll('[data-action]').forEach(el => {
    el.addEventListener('click', e => {
      e.stopPropagation();
      handleAction(el.dataset.action, el.dataset);
    });
  });

  // File input
  let fileInput = document.getElementById('fileInput');
  if (!fileInput) {
    // 动态创建fileInput元素（如果在当前步骤中不存在）
    fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.id = 'fileInput';
    fileInput.accept = '.jpg,.jpeg,.png';
    fileInput.style.display = 'none';
    document.body.appendChild(fileInput);
  }
  if (fileInput) {
    // 确保只添加一次事件监听器
    const hasListener = fileInput.hasAttribute('data-has-file-listener');
    if (!hasListener) {
      fileInput.addEventListener('change', handleFileUpload);
      fileInput.setAttribute('data-has-file-listener', 'true');
    }

    const zone = document.getElementById('uploadZone');
    if (zone) {
      // 确保拖放事件只添加一次
      const hasDragListener = zone.hasAttribute('data-has-drag-listeners');
      if (!hasDragListener) {
        zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('dragover'); });
        zone.addEventListener('dragleave', () => zone.classList.remove('dragover'));
        zone.addEventListener('drop', e => { e.preventDefault(); zone.classList.remove('dragover'); handleFileDrop(e); });
        zone.setAttribute('data-has-drag-listeners', 'true');
      }
    }
  }

  const audioInput = document.getElementById('audioInput');
  if (audioInput) {
    audioInput.addEventListener('change', handleAudioUpload);
  }

  // Close dropdown on outside click
  document.addEventListener('click', () => {
    if (State.showUserDropdown) { State.showUserDropdown = false; render(); }
  });
}

// Update login button state based on input values
function updateLoginButtonState() {
  // 更新登录按钮状态
  const loginBtn = document.querySelector('[data-action="doLogin"]');
  if (loginBtn) {
    const isLoginEnabled = State.loginEmail && State.loginPassword;
    loginBtn.disabled = !isLoginEnabled;
  }

  // 更新注册按钮状态
  const registerBtn = document.querySelector('[data-action="doRegister"]');
  if (registerBtn) {
    const isRegEnabled = State.regEmail && State.regPassword && State.regConfirm && State.regNickname;
    registerBtn.disabled = !isRegEnabled;
  }
}

/* ================================================================
   ACTION HANDLER
   ================================================================ */
function handleAction(action, data) {
  switch(action) {
    case 'switchTab':
      State.loginTab = data.tab;
      render();
      // 渲染完成后更新按钮状态
      setTimeout(updateLoginButtonState, 0);
      break;

    case 'doLogin':
      doLogin();
      break;

    case 'doRegister':
      doRegister();
      break;

    case 'doLogout':
      State.user = null;
      State.currentPage = 'login';
      State.showUserDropdown = false;
      State.projects = [];
      render();
      break;

    case 'loginTestAccount':
      // 设置测试账户的凭据
      State.loginEmail = data.email;
      State.loginPassword = data.password;
      // 调用登录函数
      doLogin();
      break;

    case 'toggleDropdown':
      State.showUserDropdown = !State.showUserDropdown;
      render();
      break;

    case 'goHome':
      State.currentPage = 'dashboard';
      State.showUserDropdown = false;
      render();
      break;

    case 'goAdmin':
      State.currentPage = 'admin-dashboard';
      State.showUserDropdown = false;
      render();
      break;

    case 'goProfile':
      State.currentPage = 'profile';
      State.showUserDropdown = false;
      State.profileNickname = State.user.nickname;
      State.profilePassword = '';
      render();
      break;

    case 'saveProfile':
      if (State.profileNickname) {
        State.user.nickname = State.profileNickname;
        if (Users[State.user.email]) Users[State.user.email].nickname = State.profileNickname;
      }
      showToast('个人信息已保存');
      State.currentPage = 'dashboard';
      render();
      break;

    case 'goAdmin':
      State.currentPage = 'admin';
      State.showUserDropdown = false;
      render();
      break;

    case 'backToUser':
      State.currentPage = 'dashboard';
      render();
      break;

    case 'adminNav':
      State.adminPage = data.page;
      // 如果切换到API配置页面，尝试获取最新配置
      if (data.page === 'api') {
        loadAPIConfigs(); // 异步加载，不阻塞UI
      }
      render();
      break;

    case 'newProject':
      startNewProject();
      break;

    case 'openProject':
      openProject(parseInt(data.idx));
      break;

    case 'triggerUpload':
      // 检查是否存在fileInput，否则动态创建一个
      let fileInput = document.getElementById('fileInput');
      if (!fileInput) {
        // 创建一个临时的fileInput元素
        fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.id = 'fileInput';
        fileInput.accept = '.jpg,.jpeg,.png';
        fileInput.style.display = 'none';
        fileInput.addEventListener('change', handleFileUpload);
        document.body.appendChild(fileInput);
      }
      fileInput.click();
      break;

    case 'triggerAudioUpload':
      document.getElementById('audioInput') && click();
      break;

    case 'goToStep1':
      State.currentStep = 1;
      render();
      break;

    case 'nextStep':
      if (State.currentStep === 3) {
        startGeneration();
      } else if (State.currentStep < 4) {
        State.currentStep++;
        render();
      } else {
        // 如果已经在第4步，则转到首页
        State.currentPage = 'dashboard';
        render();
      }
      break;

    case 'prevStep':
      if (State.currentStep > 1) { State.currentStep--; render(); }
      break;

    case 'selectScene':
      State.selectedScene = data.scene;
      // 不清除 sceneGenerated 状态，保持在当前页面
      if (data.scene === 'skip') {
        State.processedImage = State.uploadedImage;
        State.sceneGenerated = true; // 标记为已生成（因为跳过时直接使用原图）
      } else {
        // 选择了非跳过的场景，重置生成状态以便用户点击"生成场景"
        State.sceneGenerated = false;
      }
      render();
      break;

    case 'generateScene':
      generateScene();
      break;

    case 'regenerateScene':
      // 不重置 sceneGenerated 状态，保持在当前页面
      // 只是重新生成场景，页面结构保持不变
      generateScene();
      break;

    case 'aiCheck':
      runAICheck();
      break;

    case 'selectVoice':
      State.selectedVoice = data.voice;
      if (data.voice === 'upload') State.uploadedAudio = null;
      render();
      break;

    case 'editSegment':
      State.editingSegment = parseInt(data.idx);
      State.showModal = 'editSegment';
      render();
      break;

    case 'saveSegment':
      const txt = document.getElementById('modalText').value;
      State.segments[State.editingSegment].revised = txt;
      State.segments[State.editingSegment].duration = Math.ceil(txt.length / 2.5);
      State.showModal = null;
      render();
      showToast('片段已更新');
      break;

    case 'editTask':
      State.editingTask = parseInt(data.idx);
      State.showModal = 'editTask';
      render();
      break;

    case 'saveTask': {
      const taskTxt2 = document.getElementById('modalText').value;
      const taskAct = document.getElementById('modalAction').value;
      State.tasks[State.editingTask].text = taskTxt2;
      State.tasks[State.editingTask].action = taskAct;
      State.tasks[State.editingTask].duration = Math.ceil(taskTxt2.length / 2.5);
      State.showModal = null;
      render();
      showToast('片段已更新');
      break;
    }

    case 'saveAndRetryTask': {
      const srtText = document.getElementById('modalText').value;
      const srtAction = document.getElementById('modalAction').value;
      const srtIdx = State.editingTask;
      State.tasks[srtIdx].text = srtText;
      State.tasks[srtIdx].action = srtAction;
      State.tasks[srtIdx].duration = Math.ceil(srtText.length / 2.5);
      State.tasks[srtIdx].status = 'queued';
      State.tasks[srtIdx].progress = 0;
      State.tasks[srtIdx].progressText = '音频合成中...';
      State.showModal = null;
      render();
      simulateTaskProgress(srtIdx);
      showToast('已保存并重新加入队列');
      break;
    }

    case 'stopTask': {
      const si = parseInt(data.idx);
      if (State.tasks[si]._interval) {
        clearInterval(State.tasks[si]._interval);
      }
      State.tasks[si].status = 'stopped';
      State.tasks[si].progress = State.tasks[si].progress || 0;
      render();
      showToast('已停止片段 ' + (si+1));
      // 移除自动启动下一个任务的逻辑
      break;
    }

    case 'previewTask':
      showToast('正在预览视频片段 ' + (parseInt(data.idx)+1) + '...');
      break;

    case 'retryTask': {
      const ri = parseInt(data.idx);
      State.tasks[ri].status = 'queued';
      State.tasks[ri].progress = 0;
      State.tasks[ri].progressText = '音频合成中...';
      render();
      simulateTaskProgress(ri);
      showToast('已重新加入队列');
      break;
    }

    case 'downloadTask':
      showToast('视频片段下载中...');
      break;

    case 'downloadAll':
      showToast('批量下载已开始...');
      break;

    case 'mergeAll':
      showToast('正在合并所有片段...');
      setTimeout(() => showToast('合并完成，已生成完整视频'), 2000);
      break;

    case 'closeModal':
      State.showModal = null;
      render();
      break;

    // Admin actions
    case 'toggleUserStatus':
      toggleUserStatus(parseInt(data.id));
      break;

    case 'editAdminUser':
      const eu = State.adminUsers.find(u => u.id === parseInt(data.id));
      State.adminEditingUser = {...eu};
      State.showModal = 'adminEditUser';
      render();
      break;

    case 'saveAdminUser':
      const nn = document.getElementById('adminEditNickname').value;
      const nr = document.getElementById('adminEditRole').value;
      const idx = State.adminUsers.findIndex(u => u.id === State.adminEditingUser.id);
      if (idx >= 0) {
        State.adminUsers[idx].nickname = nn;
        State.adminUsers[idx].role = nr;
      }
      State.showModal = null;
      render();
      showToast('用户信息已更新', 'success', true);
      break;

    case 'saveImageAPI':
      saveAPIConfig('image');
      break;
    case 'saveTextAPI':
      saveAPIConfig('text');
      break;
    case 'saveRHAPI':
      saveAPIConfig('digitalHuman');
      break;

    case 'saveWorkflow':
      saveWorkflowParams();
      break;
    case 'resetWorkflow':
      State.workflowParams = {duration:25,min_resolution:768,expand_ratio:0.18,inference_steps:25,dynamic_scale:1.1,motion_scale:1.0,lip_sync_align:true,motion_smooth:true};
      render();
      showToast('已恢复默认参数', 'info', true);
      break;
    case 'toggleWF':
      State.workflowParams[data.key] = !State.workflowParams[data.key];
      render();
      break;
    case 'toggleAdminMobileMenu':
      State.adminMobileMenuOpen = !State.adminMobileMenuOpen;
      render();
      break;
  }
}

/* ================================================================
   AUTH LOGIC
   ================================================================ */
async function doLogin() {
  const email = State.loginEmail;
  const pwd = State.loginPassword;
  
  if (!email || !pwd) {
    showToast('请输入邮箱和密码', 'error');
    return;
  }
  
  const btn = document.querySelector('[data-action="doLogin"]');
  if (btn) { btn.disabled = true; btn.textContent = '登录中...'; }
  
  try {
    const result = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password: pwd })
    });
    
    if (result.success && result.data) {
      setToken(result.data.token);
      State.user = result.data.user;
      State.isAdmin = result.data.user.role === 'admin';
      State.currentPage = 'dashboard';
      State.projects = [];
      
      await loadProjects();
      
      showToast('登录成功');
      render();
    } else {
      showToast(result.message || '登录失败', 'error');
    }
  } catch (error) {
    showToast(error.message || '登录失败', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '登录'; }
  }
}

async function doRegister() {
  if (State.regPassword !== State.regConfirm) {
    showToast('两次密码不一致', 'error');
    return;
  }
  if (State.regPassword.length < 6) {
    showToast('密码至少6位', 'error');
    return;
  }
  if (!State.regEmail || !State.regNickname) {
    showToast('请填写完整信息', 'error');
    return;
  }
  
  const btn = document.querySelector('[data-action="doRegister"]');
  if (btn) { btn.disabled = true; btn.textContent = '注册中...'; }
  
  try {
    const result = await apiRequest('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email: State.regEmail,
        password: State.regPassword,
        nickname: State.regNickname
      })
    });
    
    if (result.success) {
      setToken(result.data.token);
      State.user = result.data.user;
      State.isAdmin = false;
      State.currentPage = 'dashboard';
      State.projects = [];
      
      await loadProjects();
      
      showToast('注册成功');
      render();
    } else {
      showToast(result.message || '注册失败', 'error');
    }
  } catch (error) {
    showToast(error.message || '注册失败', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '注册'; }
  }
}

async function doLogout() {
  clearToken();
  State.user = null;
  State.isAdmin = false;
  State.projects = [];
  State.currentPage = 'login';
  showToast('已退出登录');
  render();
}

/* ================================================================
   PROJECT LOGIC
   ================================================================ */
async function loadProjects() {
  try {
    const result = await apiRequest('/projects');
    if (result.success && result.data) {
      State.projects = result.data.map(p => ({
        id: p.id,
        name: p.name,
        image: p.thumbnail_url || null,
        status: p.status === 'processing' ? 'processing' : (p.status === 'failed' ? 'failed' : (p.segments && length > 0 ? 'completed' : 'draft')),
        segments: p.segments && length || 0,
        date: new Date(p.created_at).toISOString().split('T')[0]
      }));
    }
  } catch (error) {
    console.error('加载项目失败:', error);
    State.projects = [];
  }
}

function startNewProject() {
  State.currentPage = 'create';
  State.currentStep = 1;
  State.uploadedImage = null;
  State.uploadedImageName = '';
  State.selectedScene = null;
  State.customScene = '';
  State.sceneGenerated = false;
  State.processedImage = null;
  State.scriptText = '';
  State.actionText = '';
  State.segments = [];
  State.segmentsGenerated = false;
  State.selectedVoice = null;
  State.uploadedAudio = null;
  State.tasks = [];
  render();
}

function openProject(idx) {
  const p = State.projects[idx];
  if (p.status === 'completed') {
    showToast('正在打开已完成项目...');
  } else if (p.status === 'draft') {
    startNewProject();
  } else {
    showToast('项目正在处理中');
  }
}

/* ================================================================
   FILE HANDLING
   ================================================================ */
function handleFileUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  if (!file.type.match(/image\/(jpeg|png)/)) {
    showToast('仅支持 JPG/PNG 格式', 'error');
    return;
  }
  processImageFile(file);
}

function handleFileDrop(e) {
  const file = e.dataTransfer.files[0];
  if (!file) return;
  if (!file.type.match(/image\/(jpeg|png)/)) {
    showToast('仅支持 JPG/PNG 格式', 'error');
    return;
  }
  processImageFile(file);
}

function processImageFile(file) {
  const reader = new FileReader();
  reader.onload = async (ev) => {
    const base64 = ev.target.result;
    State.uploadedImage = base64;
    State.uploadedImageName = file.name;

    try {
      const formData = new FormData();
      formData.append('image', file);

      const uploadResult = await apiUpload('/upload/image', formData);
      if (uploadResult.success && uploadResult.data) {
        State.uploadedImageUrl = uploadResult.data.url;
        showToast('照片上传成功');
      }
    } catch (error) {
      console.error('图片上传失败:', error);
      showToast('图片上传失败，将使用本地预览', 'warning');
    }

    render();
  };
  reader.readAsDataURL(file);
}

function handleAudioUpload(e) {
  const file = e.target.files[0];
  if (!file) return;

  const formData = new FormData();
  formData.append('audio', file);

  (async () => {
    try {
      const uploadResult = await apiUpload('/upload/audio', formData);
      if (uploadResult.success && uploadResult.data) {
        State.uploadedAudioUrl = uploadResult.data.url;
        State.uploadedAudio = file.name;
        showToast('音频上传成功');
      }
    } catch (error) {
      console.error('音频上传失败:', error);
      State.uploadedAudio = file.name;
      showToast('音频上传失败，将使用本地文件', 'warning');
    }
    render();
  })();
}

/* ================================================================
   SCENE GENERATION (SIMULATED)
   ================================================================ */
function generateScene() {
  const projectId = State.currentProject && id;
  const btn = document.querySelector('[data-action="generateScene"]');
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner" style="width:14px;height:14px;border-width:2px"></span> 生成中...'; }

  (async () => {
    try {
      if (!projectId) {
        const createResult = await apiRequest('/projects', {
          method: 'POST',
          body: JSON.stringify({ name: `数字人项目_${Date.now()}` })
        });
        if (createResult.success && createResult.data) {
          State.currentProject = { id: createResult.data.id };
        } else {
          throw new Error('项目创建失败');
        }
      }

      const sceneDescription = State.selectedScene === 'custom' ? State.customScene : '';
      const result = await apiRequest(`/scenes/${State.currentProject.id}/scene`, {
        method: 'POST',
        body: JSON.stringify({
          scene_type: State.selectedScene || 'studio',
          scene_description: sceneDescription,
          original_image_url: State.uploadedImage
        })
      });

      if (result.success && result.data) {
        State.sceneGenerated = true;
        State.processedImage = result.data.processed_image_url || State.uploadedImage;
        State.sceneType = result.data.scene_type;
        State.sceneDescription = result.data.scene_description;
        showToast('场景生成完成');

        // 保持在当前页面，只更新图像
        render();
      } else {
        throw new Error(result.message || '场景生成失败');
      }
    } catch (error) {
      showToast(error.message || '场景生成失败', 'error');
      console.error('场景生成错误:', error);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '生成场景'; }
      render();
    }
  })();
}

/* ================================================================
   AI CHECK (SIMULATED)
   ================================================================ */
function runAICheck() {
  const text = State.scriptText;
  if (!text) return;

  const btn = document.querySelector('[data-action="aiCheck"]');
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner" style="width:14px;height:14px;border-width:2px"></span> AI 分析中...'; }

  (async () => {
    try {
      let projectId = State.currentProject && id;
      
      if (!projectId) {
        const createResult = await apiRequest('/projects', {
          method: 'POST',
          body: JSON.stringify({ name: `数字人项目_${Date.now()}` })
        });
        if (createResult.success && createResult.data) {
          projectId = createResult.data.id;
          State.currentProject = { id: projectId };
        }
      }
      
      if (!projectId) {
        throw new Error('项目创建失败');
      }
      
      const result = await apiRequest(`/segments/${projectId}/segments`, {
        method: 'POST',
        body: JSON.stringify({
          script_text: text,
          action_text: State.actionText || ''
        })
      });
      
      if (result.success && result.data) {
        State.segments = result.data.map(seg => ({
          id: seg.id,
          original: seg.original_text,
          revised: seg.revised_text,
          duration: seg.duration
        }));
        State.segmentsGenerated = true;
        showToast('AI校验分段完成');

        // 自动进入下一步
        setTimeout(() => {
          State.currentStep = 3;  // 应该是步骤3，即核心制作界面
          render();
        }, 1000); // 稍微延迟以确保用户看到成功提示
      } else {
        throw new Error(result.message || 'AI校验失败');
      }
    } catch (error) {
      showToast(error.message || 'AI校验失败', 'error');
      console.error('AI校验错误:', error);
    } finally {
      if (btn) { 
        btn.disabled = false; 
        btn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2a4 4 0 0 1 4 4c0 1.95-1.4 3.58-3.25 3.93L12 22"/><path d="M8 6a4 4 0 0 1 8 0"/><path d="M6 12h12"/></svg> AI 校验并分段';
      }
      render();
    }
  })();
}

/* ================================================================
   TASK GENERATION (SIMULATED)
   ================================================================ */
function startGeneration() {
  const projectId = State.currentProject && id;
  if (!projectId || !State.segments || State.segments.length === 0) {
    showToast('请先完成AI校验分段', 'error');
    return;
  }

  const btn = document.querySelector('[data-action="startGen"]');
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner" style="width:14px;height:14px;border-width:2px"></span> 生成中...'; }

  (async () => {
    try {
      const result = await apiRequest(`/tasks/${projectId}/tasks`, {
        method: 'POST',
        body: JSON.stringify({
          segments: State.segments.map(seg => ({
            id: seg.id,
            revised_text: seg.revised,
            duration: seg.duration
          })),
          action_text: State.actionText || '',
          voice_type: State.voiceType || 'female',
          workflow_id: State.workflowId || '2044707038609018882',
          concurrency: 5
        })
      });

      if (result.success && result.data) {
        State.tasks = result.data.map((t, i) => ({
          id: t.id,
          text: t.revised_text || State.segments[i] && revised || '',
          action: t.action_text || '',
          status: t.status,
          progress: t.progress,
          duration: t.segment_duration || State.segments[i] && duration || 0,
          progressText: t.progress_text || '等待中...',
          rhTaskId: t.rh_task_id,
          resultUrl: t.result_url
        }));
        State.currentStep = 4;
        showToast(result.message || '任务已创建');
        startTasksSync();
      } else {
        throw new Error(result.message || '任务创建失败');
      }
    } catch (error) {
      showToast(error.message || '任务创建失败', 'error');
      console.error('任务创建错误:', error);
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = '开始生成'; }
      render();
    }
  })();
}

let tasksSyncInterval = null;

function startTasksSync() {
  if (tasksSyncInterval) clearInterval(tasksSyncInterval);
  // 增加同步间隔时间以减少闪烁
  tasksSyncInterval = setInterval(syncTasks, 10000); // 从5秒增加到10秒
  syncTasks();
}

function stopTasksSync() {
  if (tasksSyncInterval) {
    clearInterval(tasksSyncInterval);
    tasksSyncInterval = null;
  }
}

async function syncTasks() {
  const projectId = State.currentProject && id;
  if (!projectId) { stopTasksSync(); return; }

  try {
    const result = await apiRequest(`/tasks/${projectId}/tasks/sync`, { method: 'GET' });
    if (result.success && result.data) {
      const { tasks: updatedTasks, projectStatus } = result.data;
      const newTasks = updatedTasks.map(t => ({
        id: t.id,
        text: t.revised_text || '',
        action: t.action_text || '',
        status: t.status,
        progress: t.progress,
        duration: t.segment_duration || 0,
        progressText: t.progress_text || '',
        rhTaskId: t.rh_task_id,
        resultUrl: t.result_url
      }));

      // 检查任务状态是否真的发生了变化
      const tasksChanged = JSON.stringify(State.tasks) !== JSON.stringify(newTasks);
      const projectStatusChanged = State.projects.length > 0 && State.projects[0].status !== projectStatus;

      State.tasks = newTasks;

      if (State.projects.length > 0) {
        State.projects[0].status = projectStatus;
      }

      const allDone = State.tasks.every(t =>
        t.status === 'completed' || t.status === 'failed' || t.status === 'stopped'
      );
      if (allDone) {
        stopTasksSync();
        showToast(projectStatus === 'completed' ? '全部任务已完成' : '任务执行完成');
      }

      // 只有在状态真正发生变化时才重新渲染，减少页面闪烁
      if (tasksChanged || projectStatusChanged) {
        render();
      }
    }
  } catch (error) {
    console.error('同步任务状态失败:', error);
  }
}

/* ================================================================
   ADMIN FUNCTIONS
   ================================================================ */
function toggleUserStatus(id) {
  const u = State.adminUsers.find(u => u.id === id);
  if (u) {
    u.status = u.status === 'active' ? 'disabled' : 'active';
    render();
    showToast(`用户已${u.status==='active'?'启用':'禁用'}`, 'success', true);
  }
}

async function saveAPIConfig(type) {
  let configData = {};
  let configId = null; // 如果已存在的配置项有ID，可以从之前获取的数据中获得

  if (type === 'image') {
    const t = document.getElementById('imgType');
    const u = document.getElementById('imgUrl');
    const k = document.getElementById('imgKey');
    const m = document.getElementById('imgModel');
    if (t && u && k) {
      State.apiConfigs.image = {type:t.value,url:u.value,key:k.value,model:m && value||'default-model'};

      // 准备发送到后端的数据
      configData = {
        config_type: 'image',
        provider: t.value,
        api_url: u.value,
        api_key: k.value,
        params: { model: m && value || 'default-model' }
      };
    }
  } else if (type === 'text') {
    const t = document.getElementById('textType');
    const u = document.getElementById('textUrl');
    const k = document.getElementById('textKey');
    const d = document.getElementById('textMaxDur');
    const c = document.getElementById('textMinChars');
    if (t && u && k) {
      State.apiConfigs.text = {type:t.value,url:u.value,key:k.value,maxDuration:parseInt(d && value||30),minChars:parseInt(c && value||50)};

      // 准备发送到后端的数据
      configData = {
        config_type: 'text',
        provider: t.value,
        api_url: u.value,
        api_key: k.value,
        params: {
          model: t.value,
          max_tokens: 2000,
          max_duration: parseInt(d && value||30),
          min_chars: parseInt(c && value||50)
        }
      };
    }
  } else if (type === 'digitalHuman') {
    const k = document.getElementById('rhKey');
    const w = document.getElementById('rhWorkflow');
    const c = document.getElementById('rhConcurrency');
    if (k && w) {
      State.apiConfigs.digitalHuman = {key:k.value,workflowId:w.value,concurrency:parseInt(c && value||5)};

      // 准备发送到后端的数据
      configData = {
        config_type: 'digital_human',
        provider: 'RunningHub',
        api_key: k.value,
        workflow_id: w.value,
        params: { concurrency: parseInt(c && value||5) }
      };
    }
  }

  // 发送配置到后端API
  if (Object.keys(configData).length > 0) {
    try {
      // 先尝试更新现有配置（如果有ID的话）
      // 如果更新失败，则尝试创建新配置
      let result;
      try {
        result = await apiRequest(`/admin/configs/${configId || 1}`, { // 注意：实际实现中需要根据具体情况获取配置ID
          method: 'PUT',
          body: JSON.stringify(configData)
        });
      } catch (updateError) {
        // 如果更新失败（可能是因为配置不存在），尝试创建新配置
        result = await apiRequest('/admin/configs', {
          method: 'POST',
          body: JSON.stringify(configData)
        });
      }

      if (result.success) {
        showToast('配置已保存到服务器', 'success', true);
      } else {
        throw new Error(result.message || '保存配置失败');
      }
    } catch (error) {
      console.error('保存API配置到服务器失败:', error);
      showToast(`配置保存失败: ${error.message}`, 'error', true);
    }
  } else {
    showToast('配置已保存', 'success', true);
  }
}

function saveWorkflowParams() {
  const get = (id) => document.getElementById(id);
  const d = get('wfDuration'), r = get('wfResolution'), e = get('wfExpand');
  const s = get('wfSteps'), dy = get('wfDynamic'), mo = get('wfMotion');
  if (d) State.workflowParams.duration = parseFloat(d.value);
  if (r) State.workflowParams.min_resolution = parseInt(r.value);
  if (e) State.workflowParams.expand_ratio = parseFloat(e.value);
  if (s) State.workflowParams.inference_steps = parseInt(s.value);
  if (dy) State.workflowParams.dynamic_scale = parseFloat(dy.value);
  if (mo) State.workflowParams.motion_scale = parseFloat(mo.value);
  showToast('工作流参数已保存', 'success', true);
}

/* ================================================================
   INIT
   ================================================================ */
render();
