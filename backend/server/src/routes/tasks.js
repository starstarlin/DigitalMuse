const express = require('express');
const { query } = require('../db');
const { authMiddleware } = require('./auth');
const infinityTalkService = require('../services/infinityTalkService');
const path = require('path');
const fs = require('fs');

const router = express.Router();
router.use(authMiddleware);

// 创建数字人生成任务
router.post('/:projectId/tasks', async (req, res, next) => {
    try {
        const { projectId } = req.params;
        const { segments, action_text, voice_type, workflow_id } = req.body;
        const userId = req.user.id;

        // 验证项目归属
        const projectCheck = await query(
            'SELECT id, original_image_url FROM projects WHERE id = $1 AND user_id = $2',
            [projectId, userId]
        );

        if (projectCheck.rows.length === 0) {
            return res.status(404).json({ success: false, message: '项目不存在' });
        }

        const project = projectCheck.rows[0];
        const imageUrl = project.original_image_url;

        // 清除旧任务
        await query('DELETE FROM tasks WHERE project_id = $1', [projectId]);

        // 更新项目状态
        await query(
            'UPDATE projects SET status = $1, updated_at = NOW() WHERE id = $2',
            ['processing', projectId]
        );

        const concurrency = parseInt(req.body.concurrency) || 5;
        const tasks = [];

        // 创建任务记录
        for (let i = 0; i < segments.length; i++) {
            const segment = segments[i];
            const status = i < concurrency ? 'running' : 'queued';

            const result = await query(
                `INSERT INTO tasks
                 (project_id, segment_id, status, progress, progress_text, action_text, voice_type)
                 VALUES ($1, $2, $3, $4, $5, $6, $7)
                 RETURNING *`,
                [projectId, segment.id, status, 0, '等待中...', action_text, voice_type]
            );

            tasks.push(result.rows[0]);
        }

        // 启动并发任务
        for (let i = 0; i < Math.min(concurrency, tasks.length); i++) {
            const task = tasks[i];
            try {
                // 使用InfinityTalkService生成数字人视频
                const generationResult = await infinityTalkService.generateDigitalHumanVideo(
                    projectId,
                    { ...segments[i], voice_type },
                    imageUrl,
                    action_text
                );

                if (generationResult.videoTaskId) {
                    await query(
                        'UPDATE tasks SET rh_task_id = $1, status = $2, progress = $3, progress_text = $4 WHERE id = $5',
                        [generationResult.videoTaskId, 'running', generationResult.progress, '视频生成中...', task.id]
                    );
                    task.rh_task_id = generationResult.videoTaskId;
                    task.status = 'running';
                    task.progress = generationResult.progress;
                    task.progress_text = '视频生成中...';
                }
            } catch (error) {
                console.error(`启动任务 ${task.id} 失败:`, error.message);
                await query(
                    'UPDATE tasks SET status = $1, progress_text = $2, error_message = $3 WHERE id = $4',
                    ['failed', '启动失败', error.message, task.id]
                );
                task.status = 'failed';
                task.progress_text = '启动失败';
                task.error_message = error.message;
            }
        }

        res.status(201).json({
            success: true,
            data: tasks,
            message: `已创建 ${tasks.length} 个任务`
        });
    } catch (error) {
        next(error);
    }
});

// 获取项目的所有任务
router.get('/:projectId/tasks', async (req, res, next) => {
    try {
        const { projectId } = req.params;
        const userId = req.user.id;

        const projectCheck = await query(
            'SELECT id FROM projects WHERE id = $1 AND user_id = $2',
            [projectId, userId]
        );

        if (projectCheck.rows.length === 0) {
            return res.status(404).json({ success: false, message: '项目不存在' });
        }

        const result = await query(
            `SELECT t.*, s.revised_text, s.duration as segment_duration
             FROM tasks t
             LEFT JOIN segments s ON t.segment_id = s.id
             WHERE t.project_id = $1
             ORDER BY t.created_at ASC`,
            [projectId]
        );

        res.json({ success: true, data: result.rows });
    } catch (error) {
        next(error);
    }
});

// 同步任务状态
router.get('/:projectId/tasks/sync', async (req, res, next) => {
    try {
        const { projectId } = req.params;
        const userId = req.user.id;

        const projectCheck = await query(
            'SELECT id FROM projects WHERE id = $1 AND user_id = $2',
            [projectId, userId]
        );

        if (projectCheck.rows.length === 0) {
            return res.status(404).json({ success: false, message: '项目不存在' });
        }

        // 获取正在运行的任务
        const runningTasks = await query(
            `SELECT t.*, s.revised_text
             FROM tasks t
             LEFT JOIN segments s ON t.segment_id = s.id
             WHERE t.project_id = $1 AND t.status = 'running' AND t.rh_task_id IS NOT NULL
             ORDER BY t.created_at ASC`,
            [projectId]
        );

        const updatedTasks = [];

        for (const task of runningTasks.rows) {
            try {
                // 获取任务状态
                const rhStatus = await infinityTalkService.getTaskStatus(task.rh_task_id);

                let newStatus = task.status;
                let newProgress = task.progress;
                let newProgressText = task.progress_text;
                let resultUrl = task.result_url;

                if (rhStatus.data?.status === 2) { // 任务完成
                    newStatus = 'completed';
                    newProgress = 100;
                    newProgressText = '已完成';

                    // 获取任务结果
                    const taskResult = await infinityTalkService.getTaskResult(task.rh_task_id);
                    if (taskResult.data?.video_url) {
                        resultUrl = taskResult.data.video_url;
                    }
                } else if (rhStatus.data?.status === 3) { // 任务失败
                    newStatus = 'failed';
                    newProgressText = '生成失败';
                } else { // 任务进行中
                    const progress = rhStatus.data?.progress || 0;
                    newProgress = Math.min(progress, 95);
                    if (progress < 30) {
                        newProgressText = '视频生成中...';
                    } else if (progress < 70) {
                        newProgressText = '后期处理中...';
                    } else {
                        newProgressText = '视频合成中...';
                    }
                }

                await query(
                    `UPDATE tasks SET status = $1, progress = $2, progress_text = $3, result_url = COALESCE($4, result_url)
                     WHERE id = $5`,
                    [newStatus, newProgress, newProgressText, resultUrl, task.id]
                );

                updatedTasks.push({
                    ...task,
                    status: newStatus,
                    progress: newProgress,
                    progress_text: newProgressText,
                    result_url: resultUrl
                });
            } catch (error) {
                console.error(`同步任务 ${task.id} 状态失败:`, error.message);
                // 如果状态查询失败，更新错误信息
                await query(
                    `UPDATE tasks SET error_message = $1 WHERE id = $2`,
                    [error.message, task.id]
                );
            }
        }

        // 获取排队中的任务，启动新的任务以维持并发数
        const queuedTasks = await query(
            `SELECT t.* FROM tasks t
             WHERE t.project_id = $1 AND t.status = 'queued'
             ORDER BY t.created_at ASC`,
            [projectId]
        );

        const maxConcurrency = 5;
        const runningCount = runningTasks.rows.filter(t => t.status === 'running' && t.rh_task_id).length;
        const availableSlots = Math.max(0, maxConcurrency - runningCount);

        let startedCount = 0;

        for (const task of queuedTasks.rows) {
            if (startedCount >= availableSlots) break;

            try {
                // 获取项目和段落信息
                const projectInfo = await query(
                    'SELECT original_image_url FROM projects WHERE id = $1',
                    [projectId]
                );

                const segmentInfo = await query(
                    'SELECT * FROM segments WHERE id = $1',
                    [task.segment_id]
                );

                if (projectInfo.rows.length > 0 && segmentInfo.rows.length > 0) {
                    const project = projectInfo.rows[0];
                    const segment = segmentInfo.rows[0];

                    // 启动新的数字人生成任务
                    const generationResult = await infinityTalkService.generateDigitalHumanVideo(
                        projectId,
                        { ...segment, voice_type: task.voice_type },
                        project.original_image_url,
                        task.action_text
                    );

                    if (generationResult.videoTaskId) {
                        await query(
                            'UPDATE tasks SET status = $1, rh_task_id = $2, progress = $3, progress_text = $4 WHERE id = $5',
                            ['running', generationResult.videoTaskId, generationResult.progress, '视频生成中...', task.id]
                        );
                        startedCount++;

                        // 将任务添加到已更新列表
                        updatedTasks.push({
                            ...task,
                            status: 'running',
                            rh_task_id: generationResult.videoTaskId,
                            progress: generationResult.progress,
                            progress_text: '视频生成中...'
                        });
                    }
                }
            } catch (error) {
                console.error(`启动排队任务 ${task.id} 失败:`, error.message);
                await query(
                    'UPDATE tasks SET status = $1, progress_text = $2, error_message = $3 WHERE id = $4',
                    ['failed', '启动失败', error.message, task.id]
                );
            }
        }

        // 获取所有任务的最新状态
        const allTasks = await query(
            `SELECT t.*, s.revised_text, s.duration as segment_duration
             FROM tasks t
             LEFT JOIN segments s ON t.segment_id = s.id
             WHERE t.project_id = $1
             ORDER BY t.created_at ASC`,
            [projectId]
        );

        // 判断项目整体状态
        const completedCount = allTasks.rows.filter(t => t.status === 'completed').length;
        const failedCount = allTasks.rows.filter(t => t.status === 'failed').length;
        const totalCount = allTasks.rows.length;

        let projectStatus = 'processing';
        if (completedCount === totalCount && totalCount > 0) {
            projectStatus = 'completed';
        } else if (failedCount > 0) {
            projectStatus = 'failed';
        } else if (completedCount > 0 && completedCount < totalCount) {
            projectStatus = 'partial_completed';
        }

        // 更新项目状态
        await query(
            'UPDATE projects SET status = $1, updated_at = NOW() WHERE id = $2',
            [projectStatus, projectId]
        );

        res.json({
            success: true,
            data: {
                tasks: allTasks.rows,
                projectStatus,
                updatedCount: updatedTasks.length,
                progressSummary: {
                    total: totalCount,
                    completed: completedCount,
                    running: allTasks.rows.filter(t => t.status === 'running').length,
                    queued: allTasks.rows.filter(t => t.status === 'queued').length,
                    failed: failedCount
                }
            }
        });
    } catch (error) {
        next(error);
    }
});

// 更新任务状态（停止、重试等）
router.patch('/:taskId', async (req, res, next) => {
    try {
        const { taskId } = req.params;
        const { action } = req.body;
        const userId = req.user.id;

        const taskCheck = await query(
            `SELECT t.* FROM tasks t
             JOIN projects p ON t.project_id = p.id
             WHERE t.id = $1 AND p.user_id = $2`,
            [taskId, userId]
        );

        if (taskCheck.rows.length === 0) {
            return res.status(404).json({ success: false, message: '任务不存在' });
        }

        if (action === 'stop') {
            await query(
                'UPDATE tasks SET status = $1, progress_text = $2 WHERE id = $3',
                ['stopped', '已停止', taskId]
            );
            res.json({ success: true, message: '任务已停止' });
        } else if (action === 'retry') {
            await query(
                'UPDATE tasks SET status = $1, progress = $2, progress_text = $3, error_message = NULL WHERE id = $4',
                ['queued', 0, '等待重试...', taskId]
            );
            res.json({ success: true, message: '任务已加入重试队列' });
        } else if (action === 'cancel') {
            await query(
                'UPDATE tasks SET status = $1, progress_text = $2 WHERE id = $3',
                ['failed', '已取消', taskId]
            );
            res.json({ success: true, message: '任务已取消' });
        } else {
            res.status(400).json({ success: false, message: '无效的操作' });
        }
    } catch (error) {
        next(error);
    }
});

// 下载任务结果
router.get('/:taskId/download', async (req, res, next) => {
    try {
        const { taskId } = req.params;
        const userId = req.user.id;

        const taskCheck = await query(
            `SELECT t.*, p.user_id FROM tasks t
             JOIN projects p ON t.project_id = p.id
             WHERE t.id = $1 AND p.user_id = $2`,
            [taskId, userId]
        );

        if (taskCheck.rows.length === 0) {
            return res.status(404).json({ success: false, message: '任务不存在' });
        }

        const task = taskCheck.rows[0];

        if (task.status !== 'completed' || !task.result_url) {
            return res.status(400).json({ success: false, message: '任务未完成或无结果可供下载' });
        }

        // 如果结果是本地文件，则直接提供下载
        if (task.result_url.startsWith('/uploads/')) {
            const filePath = path.join(__dirname, '../..', task.result_url);
            if (fs.existsSync(filePath)) {
                res.download(filePath);
            } else {
                res.status(404).json({ success: false, message: '文件不存在' });
            }
        } else {
            // 如果是远程URL，则重定向
            res.redirect(task.result_url);
        }
    } catch (error) {
        next(error);
    }
});

module.exports = router;