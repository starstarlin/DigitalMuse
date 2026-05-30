// 修复脚本：重构index.html中的JavaScript代码部分

const fs = require('fs');

// 读取原文件
const content = fs.readFileSync('index.html', 'utf8');

// 定义正确的loadAPIConfigs函数
const correctLoadAPIConfigs = `// 加载API配置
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
            url: config.api_url || '',
            key: config.api_key_encrypted || '',
            model: (config.params && config.params.model) ? config.params.model : 'default-model'
          };
        } else if (config.config_type === 'text') {
          State.apiConfigs.text = {
            type: config.provider,
            url: config.api_url || '',
            key: config.api_key_encrypted || '',
            maxDuration: (config.params && config.params.max_duration) ? config.params.max_duration : 30,
            minChars: (config.params && config.params.min_chars) ? config.params.min_chars : 50
          };
        } else if (config.config_type === 'digital_human') {
          State.apiConfigs.digitalHuman = {
            key: config.api_key_encrypted || '',
            workflowId: config.workflow_id || '',
            concurrency: (config.params && config.params.concurrency) ? config.params.concurrency : 5
          };
        }
      });

      console.log('API配置加载成功:', State.apiConfigs);
    }
  } catch (error) {
    console.error('加载API配置失败:', error);
    // 失败时保持现有配置不变
  }
}`;

// 分离HTML和JavaScript部分
const htmlStart = content.substring(0, content.indexOf('<script>'));
const scriptStart = content.indexOf('<script>');
const scriptEnd = content.indexOf('</script>', scriptStart);
const htmlEnd = content.substring(scriptEnd + '</script>'.length);

// 提取原JavaScript部分
const originalJs = content.substring(scriptStart + '<script>'.length, scriptEnd);

// 找到应该插入loadAPIConfigs函数的位置（在apiRequest函数之后，apiUpload函数之前）
const apiRequestEnd = originalJs.lastIndexOf('throw error;\n  }\n}');
const beforeApiUpload = originalJs.indexOf('async function apiUpload', apiRequestEnd);

if (apiRequestEnd !== -1 && beforeApiUpload !== -1) {
  // 重构JavaScript部分
  const newJs =
    originalJs.substring(0, apiRequestEnd + 'throw error;\n  }\n}'.length) +
    '\n\n' + correctLoadAPIConfigs + '\n\n' +
    originalJs.substring(beforeApiUpload);

  // 重新组装文件
  const fixedContent = htmlStart + '<script>' + newJs + '</script>' + htmlEnd;

  fs.writeFileSync('index.html', fixedContent);
  console.log('✅ index.html 已修复！');
  console.log('✅ loadAPIConfigs 函数已正确重建');
} else {
  console.log('❌ 未能找到正确的位置来插入函数');
}