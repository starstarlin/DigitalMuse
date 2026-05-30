const axios = require('axios');

const DASHSCOPE_API_KEY = process.env.DASHSCOPE_API_KEY;
const DASHSCOPE_API_URL = process.env.DASHSCOPE_API_URL || 'https://dashscope.aliyuncs.com/compatible-mode/v1';

async function callDashScopeForValidation(prompt) {
    if (!DASHSCOPE_API_KEY) {
        throw new Error('DashScope API Key未配置');
    }

    try {
        const response = await axios.post(
            `${DASHSCOPE_API_URL}/chat/completions`,
            {
                model: 'qwen-plus',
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
                    'Authorization': `Bearer ${DASHSCOPE_API_KEY}`,
                    'Content-Type': 'application/json'
                },
                timeout: 60000
            }
        );

        return response.data;
    } catch (error) {
        if (error.response) {
            console.error('DashScope API错误:', error.response.status, error.response.data);
            throw new Error(`AI服务错误: ${error.response.data?.error?.message || error.response.statusText}`);
        }
        throw error;
    }
}

async function callDashScopeForTextToSpeech(text, voice = 'female') {
    if (!DASHSCOPE_API_KEY) {
        throw new Error('DashScope API Key未配置');
    }

    const voiceMap = {
        female: 'emily',
        male: 'alex',
        emotion: 'anna'
    };

    try {
        const response = await axios.post(
            `${DASHSCOPE_API_URL}/audio/speech`,
            {
                model: 'cosyvoice-v1',
                input: text,
                voice: voiceMap[voice] || 'emily'
            },
            {
                headers: {
                    'Authorization': `Bearer ${DASHSCOPE_API_KEY}`,
                    'Content-Type': 'application/json'
                },
                responseType: 'arraybuffer',
                timeout: 30000
            }
        );

        return Buffer.from(response.data);
    } catch (error) {
        if (error.response) {
            console.error('TTS API错误:', error.response.status);
            throw new Error(`语音合成错误: ${error.response.statusText}`);
        }
        throw error;
    }
}

module.exports = {
    callDashScopeForValidation,
    callDashScopeForTextToSpeech
};
