const axios = require('axios');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

/**
 * InfinityTalk Service - 处理Qwen3+TTS++InfiniTetalk工作流
 * 集成文本处理、语音合成和数字人视频生成
 */
class InfinityTalkService {
  constructor() {
    this.dashscopeApiKey = process.env.DASHSCOPE_API_KEY;
    this.dashscopeApiUrl = process.env.DASHSCOPE_API_URL || 'https://dashscope.aliyuncs.com/compatible-mode/v1';
    this.runningHubApiKey = process.env.RUNNINGHUB_API_KEY;
    this.runningHubApiUrl = process.env.RUNNINGHUB_API_URL || 'https://www.runninghub.cn/api';
    this.workflowId = process.env.WORKFLOW_ID || '2044707038609018882';
    this.defaultParams = {
      duration: 25,
      min_resolution: 768,
      expand_ratio: 0.18,
      inference_steps: 25,
      dynamic_scale: 1.1,
      motion_scale: 1.0,
      lip_sync_align: true,
      motion_smooth: true
    };

    // 重试配置
    this.retryConfig = {
      maxRetries: 3,
      retryDelay: 2000, // 2秒延迟
      exponentialBackoff: true
    };
  }

  /**
   * 带重试机制的请求包装器
   */
  async retryRequest(fn, maxRetries = this.retryConfig.maxRetries) {
    let lastError;

    for (let i = 0; i <= maxRetries; i++) {
      try {
        return await fn(i);
      } catch (error) {
        lastError = error;

        if (i === maxRetries) {
          console.error(`重试${maxRetries}次后仍然失败:`, error.message);
          break;
        }

        const delay = this.retryConfig.exponentialBackoff
          ? this.retryConfig.retryDelay * Math.pow(2, i)
          : this.retryConfig.retryDelay;

        console.log(`第${i+1}次尝试失败，${delay}ms后重试...`);
        await this.sleep(delay);
      }
    }

    throw lastError;
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * 完整的数字人生成流程
   * 1. 使用Qwen3进行文本处理和校验
   * 2. 使用TTS生成语音
   * 3. 使用InfiniTetalk生成数字人视频
   */
  async generateDigitalHumanVideo(projectId, segment, imageUrl, actionText = '') {
    return this.retryRequest(async (attempt) => {
      try {
        console.log(`[${projectId}] 开始数字人生成流程 (第${attempt + 1}次尝试)`);

        // 步骤1: 文本处理和校验（使用Qwen3）
        console.log(`[${projectId}] 开始文本处理...`);
        const processedText = await this.processTextWithQwen3(segment.revised_text);

        // 步骤2: 语音合成（使用TTS）
        console.log(`[${projectId}] 开始语音合成...`);
        const audioBuffer = await this.synthesizeSpeech(processedText.content, segment.voice_type || 'female');
        const audioUrl = await this.uploadAudio(audioBuffer, projectId, segment.id);

        // 步骤3: 生成数字人视频（使用InfiniTetalk）
        console.log(`[${projectId}] 开始数字人视频生成...`);
        const videoTaskId = await this.createVideoTask(imageUrl, audioUrl, actionText, segment.duration);

        return {
          textProcessed: processedText,
          audioGenerated: audioUrl,
          videoTaskId: videoTaskId,
          status: 'video_generation_started',
          progress: 33,
          attempt: attempt + 1
        };
      } catch (error) {
        console.error(`数字人生成失败 (第${attempt + 1}次尝试):`, error.message);
        throw error;
      }
    });
  }

  /**
   * 使用Qwen3进行文本处理和校验
   */
  async processTextWithQwen3(text) {
    return this.retryRequest(async (attempt) => {
      if (!this.dashscopeApiKey) {
        throw new Error('DashScope API Key未配置');
      }

      const prompt = `
你是一个专业的文案编辑助手，擅长校验文本错误和优化表达。
请对以下文本进行校验和优化：
"${text}"

请按以下JSON格式返回结果：
{
  "original": "原始文本",
  "processed": "处理后文本",
  "corrections": ["修改点1", "修改点2"],
  "suggestions": ["建议1", "建议2"]
}
`;

      try {
        const response = await axios.post(
          `${this.dashscopeApiUrl}/chat/completions`,
          {
            model: 'qwen-max',
            messages: [
              {
                role: 'system',
                content: '你是一个专业的文案编辑助手，擅长校验文本错误和智能分段。请只返回JSON格式的结果，不要有其他解释文字。'
              },
              {
                role: 'user',
                content: prompt
              }
            ],
            temperature: 0.3,
            max_tokens: 2000
          },
          {
            headers: {
              'Authorization': `Bearer ${this.dashscopeApiKey}`,
              'Content-Type': 'application/json'
            },
            timeout: 60000
          }
        );

        const content = response.data.choices[0].message.content;
        // 解析返回的JSON
        let result;
        try {
          result = JSON.parse(content);
        } catch (parseError) {
          // 如果解析失败，尝试从内容中提取JSON部分
          const jsonMatch = content.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            result = JSON.parse(jsonMatch[0]);
          } else {
            throw new Error('无法解析AI返回结果');
          }
        }

        return {
          original: result.original || text,
          content: result.processed || text,
          corrections: result.corrections || [],
          suggestions: result.suggestions || []
        };
      } catch (error) {
        console.error(`Qwen3文本处理失败 (第${attempt + 1}次尝试):`, error);
        throw new Error(`Qwen3文本处理失败: ${error.message}`);
      }
    });
  }

  /**
   * 使用TTS生成语音
   */
  async synthesizeSpeech(text, voiceType = 'female') {
    return this.retryRequest(async (attempt) => {
      if (!this.dashscopeApiKey) {
        throw new Error('DashScope API Key未配置');
      }

      const voiceMap = {
        female: 'emily',  // 甜美女声
        male: 'eric',     // 成熟男声
        emotion: 'jessie' // 情感语音
      };

      try {
        const response = await axios.post(
          `${this.dashscopeApiUrl}/audio/speech`,
          {
            model: 'cosyvoice-v1', // DashScope TTS模型
            input: text,
            voice: voiceMap[voiceType] || 'emily',
            parameters: {
              speed: 1.0,
              volume: 1.0,
              pitch: 1.0
            }
          },
          {
            headers: {
              'Authorization': `Bearer ${this.dashscopeApiKey}`,
              'Content-Type': 'application/json'
            },
            responseType: 'arraybuffer',
            timeout: 30000
          }
        );

        return Buffer.from(response.data);
      } catch (error) {
        console.error(`TTS语音合成失败 (第${attempt + 1}次尝试):`, error);
        throw new Error(`TTS语音合成失败: ${error.message}`);
      }
    });
  }

  /**
   * 上传音频文件
   */
  async uploadAudio(audioBuffer, projectId, segmentId) {
    const uploadDir = process.env.UPLOAD_DIR || './uploads';
    const audioDir = path.join(uploadDir, 'audio', projectId.toString());

    if (!fs.existsSync(audioDir)) {
      fs.mkdirSync(audioDir, { recursive: true });
    }

    const fileName = `segment_${segmentId}_${Date.now()}.mp3`;
    const filePath = path.join(audioDir, fileName);

    fs.writeFileSync(filePath, audioBuffer);

    return `/uploads/audio/${projectId}/${fileName}`;
  }

  /**
   * 创建视频生成任务（通过RunningHub调用InfiniTetalk）
   */
  async createVideoTask(imageUrl, audioUrl, actionText, duration) {
    return this.retryRequest(async (attempt) => {
      if (!this.runningHubApiKey) {
        throw new Error('RunningHub API Key未配置');
      }

      // 构建工作流节点参数
      const nodeInfoList = [
        {
          node_id: "load_image_node", // 加载图片节点
          field_name: "image",
          value: imageUrl.startsWith('http') ? imageUrl : `${process.env.HOST_URL || 'http://localhost:3000'}${imageUrl}`
        },
        {
          node_id: "load_audio_node", // 加载音频节点
          field_name: "audio",
          value: audioUrl.startsWith('http') ? audioUrl : `${process.env.HOST_URL || 'http://localhost:3000'}${audioUrl}`
        },
        {
          node_id: "sonic_pre_data", // Sonic预处理数据节点
          field_name: "duration",
          value: duration || this.defaultParams.duration
        },
        {
          node_id: "sonic_pre_data",
          field_name: "min_resolution",
          value: this.defaultParams.min_resolution
        },
        {
          node_id: "sonic_pre_data",
          field_name: "expand_ratio",
          value: this.defaultParams.expand_ratio
        },
        {
          node_id: "sonic_pre_data",
          field_name: "inference_steps",
          value: this.defaultParams.inference_steps
        },
        {
          node_id: "sonic_pre_data",
          field_name: "dynamic_scale",
          value: this.defaultParams.dynamic_scale
        },
        {
          node_id: "sonic_pre_data",
          field_name: "motion_scale",
          value: this.defaultParams.motion_scale
        },
        {
          node_id: "sonic_pre_data",
          field_name: "lip_sync_align",
          value: this.defaultParams.lip_sync_align
        },
        {
          node_id: "sonic_pre_data",
          field_name: "motion_smooth",
          value: this.defaultParams.motion_smooth
        }
      ];

      try {
        const response = await axios.post(
          `${this.runningHubApiUrl}/task/create`,
          {
            workflow_id: this.workflowId,
            node_info_list: nodeInfoList
          },
          {
            headers: {
              'RH-API-KEY': this.runningHubApiKey,
              'Content-Type': 'application/json'
            },
            timeout: 30000
          }
        );

        if (response.data && response.data.code === 200) {
          return response.data.data.task_id;
        } else {
          throw new Error(`视频任务创建失败: ${response.data.message || '未知错误'}`);
        }
      } catch (error) {
        console.error(`视频任务创建失败 (第${attempt + 1}次尝试):`, error);
        throw new Error(`视频任务创建失败: ${error.message}`);
      }
    });
  }

  /**
   * 获取任务状态
   */
  async getTaskStatus(taskId) {
    return this.retryRequest(async (attempt) => {
      if (!this.runningHubApiKey) {
        throw new Error('RunningHub API Key未配置');
      }

      try {
        const response = await axios.get(
          `${this.runningHubApiUrl}/task/status/${taskId}`,
          {
            headers: {
              'RH-API-KEY': this.runningHubApiKey
            },
            timeout: 10000
          }
        );

        return response.data;
      } catch (error) {
        console.error(`获取任务状态失败 (第${attempt + 1}次尝试):`, error);
        throw new Error(`获取任务状态失败: ${error.message}`);
      }
    });
  }

  /**
   * 获取任务结果
   */
  async getTaskResult(taskId) {
    return this.retryRequest(async (attempt) => {
      if (!this.runningHubApiKey) {
        throw new Error('RunningHub API Key未配置');
      }

      try {
        const response = await axios.get(
          `${this.runningHubApiUrl}/task/result/${taskId}`,
          {
            headers: {
              'RH-API-KEY': this.runningHubApiKey
            },
            timeout: 10000
          }
        );

        return response.data;
      } catch (error) {
        console.error(`获取任务结果失败 (第${attempt + 1}次尝试):`, error);
        throw new Error(`获取任务结果失败: ${error.message}`);
      }
    });
  }

  /**
   * 处理分段文本（AI校验和分段）
   */
  async processSegmentation(scriptText, actionText = '') {
    return this.retryRequest(async (attempt) => {
      if (!this.dashscopeApiKey) {
        throw new Error('DashScope API Key未配置');
      }

      const prompt = `
你是一个专业的文案编辑助手，擅长文本校验和智能分段。
请对以下口播文案进行校验和分段：

原文案：
"${scriptText}"

动作描述：
"${actionText || '无特殊动作要求'}"

请按以下要求处理：
1. 校验错别字、语法错误和标点符号
2. 按语义将文本分段，每段适合30秒左右的视频
3. 每段应具有相对完整的语义
4. 每段不超过100字

请按以下JSON格式返回分段结果：
{
  "segments": [
    {
      "original_text": "原始段落",
      "revised_text": "修订后段落",
      "duration_estimate": 估计时长(秒),
      "sequence": 序号
    }
  ]
}
`;

      try {
        const response = await axios.post(
          `${this.dashscopeApiUrl}/chat/completions`,
          {
            model: 'qwen-max',
            messages: [
              {
                role: 'system',
                content: '你是一个专业的文案编辑助手，擅长校验文本错误和智能分段。请只返回JSON格式的结果，不要有其他解释文字。'
              },
              {
                role: 'user',
                content: prompt
              }
            ],
            temperature: 0.3,
            max_tokens: 4000
          },
          {
            headers: {
              'Authorization': `Bearer ${this.dashscopeApiKey}`,
              'Content-Type': 'application/json'
            },
            timeout: 60000
          }
        );

        const content = response.data.choices[0].message.content;
        let result;
        try {
          result = JSON.parse(content);
        } catch (parseError) {
          // 尝试从内容中提取JSON部分
          const jsonMatch = content.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            result = JSON.parse(jsonMatch[0]);
          } else {
            throw new Error('无法解析AI返回结果');
          }
        }

        return result.segments || [];
      } catch (error) {
        console.error(`文本分段处理失败 (第${attempt + 1}次尝试):`, error);
        throw new Error(`文本分段处理失败: ${error.message}`);
      }
    });
  }

  /**
   * 健康检查 - 测试API连接
   */
  async healthCheck() {
    const checks = {};

    // 检查DashScope连接
    try {
      await axios.get(`${this.dashscopeApiUrl}/models`, {
        headers: {
          'Authorization': `Bearer ${this.dashscopeApiKey}`
        },
        timeout: 5000
      });
      checks.dashscope = { status: 'ok', message: '连接正常' };
    } catch (error) {
      checks.dashscope = { status: 'error', message: error.message };
    }

    // 检查RunningHub连接
    try {
      await axios.get(`${this.runningHubApiUrl}/health`, {
        headers: {
          'RH-API-KEY': this.runningHubApiKey
        },
        timeout: 5000
      });
      checks.runninghub = { status: 'ok', message: '连接正常' };
    } catch (error) {
      checks.runninghub = { status: 'error', message: error.message };
    }

    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      checks
    };
  }
}

module.exports = new InfinityTalkService();
