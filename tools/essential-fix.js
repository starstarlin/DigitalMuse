// 简化修复版本 - 只包含必需的功能

// 首先检查现有saveAPIConfig函数并添加即梦AI支持
async function saveAPIConfig(type) {
  let configData = {};

  if (type === 'image') {
    const t = document.getElementById('imgType');
    const u = document.getElementById('imgUrl');
    const k = document.getElementById('imgKey');
    const m = document.getElementById('imgModel');
    if (t && u && k) {
      State.apiConfigs.image = {type:t.value,url:u.value,key:k.value,model:m?.value||'default-model'};

      // 为mock服务器设置环境变量（仅在前端标记，实际后端在mock-server.js中）
      // 设置环境变量标志
      if (t.value.includes('即梦AI')) {
        // 在实际环境中，这将保存到数据库或配置文件
        localStorage.setItem('imageServiceType', 'jinengai');
      } else {
        localStorage.setItem('imageServiceType', 'generic');
      }

      // 保存到后端API
      configData = {
        config_type: 'image',
        provider: t.value,
        api_url: u.value,
        api_key: k.value,
        params: { model: m?.value || 'default-model' }
      };
    }
  } else if (type === 'text') {
    const t = document.getElementById('textType');
    const u = document.getElementById('textUrl');
    const k = document.getElementById('textKey');
    const d = document.getElementById('textMaxDur');
    const c = document.getElementById('textMinChars');
    if (t && u && k) {
      State.apiConfigs.text = {type:t.value,url:u.value,key:k.value,maxDuration:parseInt(d?.value||30),minChars:parseInt(c?.value||50)};

      configData = {
        config_type: 'text',
        provider: t.value,
        api_url: u.value,
        api_key: k.value,
        params: {
          model: t.value,
          max_tokens: 2000,
          max_duration: parseInt(d?.value||30),
          min_chars: parseInt(c?.value||50)
        }
      };
    }
  } else if (type === 'digitalHuman') {
    const k = document.getElementById('rhKey');
    const w = document.getElementById('rhWorkflow');
    const c = document.getElementById('rhConcurrency');
    if (k && w) {
      State.apiConfigs.digitalHuman = {key:k.value,workflowId:w.value,concurrency:parseInt(c?.value||5)};

      configData = {
        config_type: 'digital_human',
        provider: 'RunningHub',
        api_key: k.value,
        workflow_id: w.value,
        params: { concurrency: parseInt(c?.value||5) }
      };
    }
  }

  // 发送配置到后端API
  if (Object.keys(configData).length > 0) {
    try {
      let result;
      try {
        // 尝试更新现有配置
        result = await apiRequest(`/admin/configs/1`, {
          method: 'PUT',
          body: JSON.stringify(configData)
        });
      } catch (updateError) {
        // 如果更新失败，则创建新配置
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

// 简化版加载配置函数（容错处理）
async function loadAPIConfigs() {
  try {
    const result = await apiRequest('/admin/configs?type=image', { method: 'GET' });
    if (result.success && result.data && result.data.length > 0) {
      const config = result.data[0]; // 取第一个图像配置
      State.apiConfigs.image = {
        type: config.provider || 'generic',
        url: config.api_url || '',
        key: config.api_key_encrypted || '',
        model: (config.params && config.params.model) ? config.params.model : 'default-model'
      };
    }
  } catch (error) {
    console.log('加载图像API配置失败，使用默认值:', error.message);
    // 不抛出错误，而是静默失败，使用默认配置
  }
}