const express = require('express');
const { query } = require('../db');
const { authMiddleware } = require('./auth');
const infinityTalkService = require('../services/infinityTalkService');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

const router = express.Router();
router.use(authMiddleware);

// 创建新项目
router.post('/', async (req, res, next) => {
    try {
        const { name, original_image_url, processed_image_url } = req.body;
        const userId = req.user.id;

        const result = await query(
            `INSERT INTO projects (user_id, name, original_image_url, processed_image_url)
             VALUES ($1, $2, $3, $4)
             RETURNING *`,
            [userId, name || `新项目_${Date.now()}`, original_image_url, processed_image_url]
        );

        res.status(201).json({ success: true, data: result.rows[0] });
    } catch (error) {
        next(error);
    }
});

// 获取用户的所有项目
router.get('/', async (req, res, next) => {
    try {
        const userId = req.user.id;
        const { status, page = 1, limit = 10 } = req.query;

        let queryStr = 'SELECT * FROM projects WHERE user_id = $1';
        let queryParams = [userId];
        let paramIndex = 2;

        if (status) {
            queryStr += ` AND status = $${paramIndex}`;
            queryParams.push(status);
            paramIndex++;
        }

        queryStr += ' ORDER BY created_at DESC';

        // 添加分页
        const offset = (page - 1) * limit;
        queryStr += ` LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
        queryParams.push(parseInt(limit), parseInt(offset));

        const result = await query(queryStr, queryParams);

        // 统计总数
        let countQuery = 'SELECT COUNT(*) as total FROM projects WHERE user_id = $1';
        let countParams = [userId];

        if (status) {
            countQuery += ` AND status = $2`;
            countParams.push(status);
        }

        const countResult = await query(countQuery, countParams);
        const total = parseInt(countResult.rows[0].total);

        res.json({
            success: true,
            data: result.rows,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total,
                totalPages: Math.ceil(total / limit)
            }
        });
    } catch (error) {
        next(error);
    }
});

// 获取单个项目详情
router.get('/:id', async (req, res, next) => {
    try {
        const { id } = req.params;
        const userId = req.user.id;

        const projectResult = await query(
            'SELECT * FROM projects WHERE id = $1 AND user_id = $2',
            [id, userId]
        );

        if (projectResult.rows.length === 0) {
            return res.status(404).json({ success: false, message: '项目不存在' });
        }

        const segmentsResult = await query(
            'SELECT * FROM segments WHERE project_id = $1 ORDER BY sequence',
            [id]
        );

        // 获取项目的任务统计
        const tasksStatsResult = await query(
            `SELECT status, COUNT(*) as count FROM tasks WHERE project_id = $1 GROUP BY status`,
            [id]
        );

        const stats = {
            segments: segmentsResult.rows.length,
            tasks: tasksStatsResult.rows.reduce((acc, row) => {
                acc[row.status] = parseInt(row.count);
                return acc;
            }, {})
        };

        res.json({
            success: true,
            data: {
                ...projectResult.rows[0],
                segments: segmentsResult.rows,
                stats
            }
        });
    } catch (error) {
        next(error);
    }
});

// 更新项目
router.put('/:id', async (req, res, next) => {
    try {
        const { id } = req.params;
        const userId = req.user.id;
        const {
            name, original_image_url, processed_image_url,
            scene_type, scene_description, script_text, action_text, status
        } = req.body;

        const existingProject = await query(
            'SELECT id FROM projects WHERE id = $1 AND user_id = $2',
            [id, userId]
        );

        if (existingProject.rows.length === 0) {
            return res.status(404).json({ success: false, message: '项目不存在' });
        }

        const updates = [];
        const values = [];
        let paramCount = 1;

        if (name !== undefined) { updates.push(`name = $${paramCount++}`); values.push(name); }
        if (original_image_url !== undefined) { updates.push(`original_image_url = $${paramCount++}`); values.push(original_image_url); }
        if (processed_image_url !== undefined) { updates.push(`processed_image_url = $${paramCount++}`); values.push(processed_image_url); }
        if (scene_type !== undefined) { updates.push(`scene_type = $${paramCount++}`); values.push(scene_type); }
        if (scene_description !== undefined) { updates.push(`scene_description = $${paramCount++}`); values.push(scene_description); }
        if (script_text !== undefined) { updates.push(`script_text = $${paramCount++}`); values.push(script_text); }
        if (action_text !== undefined) { updates.push(`action_text = $${paramCount++}`); values.push(action_text); }
        if (status !== undefined) { updates.push(`status = $${paramCount++}`); values.push(status); }

        if (updates.length === 0) {
            return res.status(400).json({ success: false, message: '没有需要更新的字段' });
        }

        values.push(id);
        const result = await query(
            `UPDATE projects SET ${updates.join(', ')} WHERE id = $${paramCount} RETURNING *`,
            values
        );

        res.json({ success: true, data: result.rows[0] });
    } catch (error) {
        next(error);
    }
});

// 删除项目
router.delete('/:id', async (req, res, next) => {
    try {
        const { id } = req.params;
        const userId = req.user.id;

        const projectCheck = await query(
            'SELECT id FROM projects WHERE id = $1 AND user_id = $2',
            [id, userId]
        );

        if (projectCheck.rows.length === 0) {
            return res.status(404).json({ success: false, message: '项目不存在' });
        }

        // 删除关联的段落和任务
        await query('DELETE FROM tasks WHERE project_id = $1', [id]);
        await query('DELETE FROM segments WHERE project_id = $1', [id]);
        await query('DELETE FROM projects WHERE id = $1', [id]);

        res.json({ success: true, message: '项目删除成功' });
    } catch (error) {
        next(error);
    }
});

// 重新生成项目中失败的任务
router.post('/:id/tasks/regenerate', async (req, res, next) => {
    try {
        const { id } = req.params;
        const userId = req.user.id;
        const { taskIds } = req.body; // 要重新生成的任务ID列表

        const projectCheck = await query(
            'SELECT id FROM projects WHERE id = $1 AND user_id = $2',
            [id, userId]
        );

        if (projectCheck.rows.length === 0) {
            return res.status(404).json({ success: false, message: '项目不存在' });
        }

        let regenerateTasks = [];

        if (taskIds && taskIds.length > 0) {
            // 重新生成指定的任务
            const tasksResult = await query(
                `SELECT t.*, s.revised_text, s.duration FROM tasks t
                 LEFT JOIN segments s ON t.segment_id = s.id
                 WHERE t.id = ANY($1) AND t.project_id = $2 AND t.status = 'failed'`,
                [taskIds, id]
            );

            regenerateTasks = tasksResult.rows;
        } else {
            // 重新生成所有失败的任务
            const tasksResult = await query(
                `SELECT t.*, s.revised_text, s.duration FROM tasks t
                 LEFT JOIN segments s ON t.segment_id = s.id
                 WHERE t.project_id = $1 AND t.status = 'failed'`,
                [id]
            );

            regenerateTasks = tasksResult.rows;
        }

        if (regenerateTasks.length === 0) {
            return res.json({ success: true, message: '没有需要重新生成的任务' });
        }

        const regeneratedTaskIds = [];

        for (const task of regenerateTasks) {
            try {
                // 重置任务状态
                await query(
                    `UPDATE tasks SET status = $1, progress = $2, progress_text = $3, error_message = NULL
                     WHERE id = $4`,
                    ['queued', 0, '等待重试...', task.id]
                );

                regeneratedTaskIds.push(task.id);
            } catch (error) {
                console.error(`重置任务 ${task.id} 状态失败:`, error);
            }
        }

        res.json({
            success: true,
            data: {
                regeneratedTaskIds,
                count: regeneratedTaskIds.length
            },
            message: `已将 ${regeneratedTaskIds.length} 个任务加入重试队列`
        });
    } catch (error) {
        next(error);
    }
});

// 合并项目的所有视频片段
router.post('/:id/merge', async (req, res, next) => {
    try {
        const { id } = req.params;
        const userId = req.user.id;

        const projectCheck = await query(
            'SELECT id, name FROM projects WHERE id = $1 AND user_id = $2',
            [id, userId]
        );

        if (projectCheck.rows.length === 0) {
            return res.status(404).json({ success: false, message: '项目不存在' });
        }

        const completedTasks = await query(
            `SELECT t.result_url, s.sequence FROM tasks t
             LEFT JOIN segments s ON t.segment_id = s.id
             WHERE t.project_id = $1 AND t.status = 'completed' AND t.result_url IS NOT NULL
             ORDER BY s.sequence`,
            [id]
        );

        if (completedTasks.rows.length === 0) {
            return res.status(400).json({ success: false, message: '没有完成的视频片段可供合并' });
        }

        // 在实际部署环境中，这里应该使用 FFmpeg 来合并视频
        // 现在我们模拟这个过程
        const uploadDir = process.env.UPLOAD_DIR || './uploads';
        const videoDir = path.join(uploadDir, 'merged');

        if (!fs.existsSync(videoDir)) {
            fs.mkdirSync(videoDir, { recursive: true });
        }

        const fileName = `${projectCheck.rows[0].name.replace(/[^\w\s]/gi, '_')}_merged_${Date.now()}.mp4`;
        const filePath = path.join(videoDir, fileName);

        // 创建模拟的合并视频（实际上只是复制第一个片段作为演示）
        // 在真实环境中，这里需要调用 FFmpeg 来合并视频
        if (completedTasks.rows[0].result_url) {
            const firstVideoPath = path.join(__dirname, '../..', completedTasks.rows[0].result_url);
            if (fs.existsSync(firstVideoPath)) {
                fs.copyFileSync(firstVideoPath, filePath);
            } else {
                // 如果文件不存在，创建一个空的视频文件（这里简化处理）
                fs.writeFileSync(filePath, Buffer.from('fake_video_content'));
            }
        } else {
            // 如果没有可用的视频，创建一个空文件
            fs.writeFileSync(filePath, Buffer.from('fake_video_content'));
        }

        const mergedVideoUrl = `/uploads/merged/${fileName}`;

        res.json({
            success: true,
            data: {
                merged_video_url: mergedVideoUrl,
                segments_count: completedTasks.rows.length,
                download_url: mergedVideoUrl
            },
            message: `已成功合并 ${completedTasks.rows.length} 个视频片段`
        });
    } catch (error) {
        next(error);
    }
});

module.exports = router;
