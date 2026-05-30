// Extracted JavaScript from index.html for syntax validation
// This is just for syntax checking - we'll only validate syntax here

async function saveAPIConfig(type) {
  let configData = {};
  let configId = null; // 如果已存在的配置项有ID，可以从之前获取的数据中获得

  if (type === 'image') {
    const t = document.getElementById('imgType');
    const u = document.getElementById('imgUrl');
    const k = document.getElementById('imgKey');
    const m = document.getElementById('imgModel');
    if (t && u && k) {
      State.apiConfigs.image = {type:t.value,url:u.value,key:k.value,model:m?.value||'default-model'};

      // 准备发送到后端的数据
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

      // 准备发送到后端的数据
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

      // 准备发送到后端的数据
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