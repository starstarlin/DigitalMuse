const axios = require('axios');

const RUNNINGHUB_API_KEY = process.env.RUNNINGHUB_API_KEY;
const RUNNINGHUB_API_URL = process.env.RUNNINGHUB_API_URL || 'https://www.runninghub.cn/api';

async function createDigitalHumanTask(workflowId, nodeInfoList) {
    if (!RUNNINGHUB_API_KEY) {
        throw new Error('RunningHub API Key未配置');
    }

    try {
        const response = await axios.post(
            `${RUNNINGHUB_API_URL}/task/create`,
            {
                workflow_id: workflowId,
                node_info_list: nodeInfoList
            },
            {
                headers: {
                    'RH-API-KEY': RUNNINGHUB_API_KEY,
                    'Content-Type': 'application/json'
                },
                timeout: 30000
            }
        );

        return response.data;
    } catch (error) {
        if (error.response) {
            console.error('RunningHub API错误:', error.response.status, error.response.data);
            throw new Error(`数字人生成服务错误: ${error.response.data?.message || error.response.statusText}`);
        }
        throw error;
    }
}

async function getTaskStatus(taskId) {
    if (!RUNNINGHUB_API_KEY) {
        throw new Error('RunningHub API Key未配置');
    }

    try {
        const response = await axios.get(
            `${RUNNINGHUB_API_URL}/task/status/${taskId}`,
            {
                headers: {
                    'RH-API-KEY': RUNNINGHUB_API_KEY
                },
                timeout: 10000
            }
        );

        return response.data;
    } catch (error) {
        if (error.response) {
            console.error('RunningHub状态查询错误:', error.response.status);
            throw new Error(`任务状态查询错误: ${error.response.statusText}`);
        }
        throw error;
    }
}

async function getTaskResult(taskId) {
    if (!RUNNINGHUB_API_KEY) {
        throw new Error('RunningHub API Key未配置');
    }

    try {
        const response = await axios.get(
            `${RUNNINGHUB_API_URL}/task/result/${taskId}`,
            {
                headers: {
                    'RH-API-KEY': RUNNINGHUB_API_KEY
                },
                timeout: 10000
            }
        );

        return response.data;
    } catch (error) {
        if (error.response) {
            console.error('RunningHub结果获取错误:', error.response.status);
            throw new Error(`结果获取错误: ${error.response.statusText}`);
        }
        throw error;
    }
}

module.exports = {
    createDigitalHumanTask,
    getTaskStatus,
    getTaskResult
};
