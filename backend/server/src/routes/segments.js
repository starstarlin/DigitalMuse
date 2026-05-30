const express = require('express');
const { query } = require('../db');
const { authMiddleware } = require('./auth');
const infinityTalkService = require('../services/infinityTalkService');

const router = express.Router();
router.use(authMiddleware);

// 创建分段（AI校验和分段）
router.post('/:projectId/segments', async (req, res, next) => {
    try {
        const { projectId } = req.params;
        const { script_text, action_text } = req.body;
        const userId = req.user.id;

        const projectCheck = await query(
            'SELECT id FROM projects WHERE id = $1 AND user_id = $2',
            [projectId, userId]
        );

        if (projectCheck.rows.length === 0) {
            return res.status(404).json({ success: false, message: '项目不存在' });
        }

        // 删除旧的段落
        await query('DELETE FROM segments WHERE project_id = $1', [projectId]);

        try {
            // 使用infinityTalkService进行文本处理和分段
            const processedSegments = await infinityTalkService.processSegmentation(script_text, action_text);

            if (!Array.isArray(processedSegments) || processedSegments.length === 0) {
                // 如果AI处理失败，使用后备方案进行简单分段
                const sentences = script_text.split(/(?<=[。！？.!?])/g).filter(s => s.trim());
                let currentSegment = '';
                let currentLength = 0;
                let segments = [];

                for (const sentence of sentences) {
                    const sentenceLength = sentence.trim().length;
                    if (currentLength + sentenceLength > 65) {
                        if (currentSegment) {
                            segments.push({
                                original_text: currentSegment.trim(),
                                revised_text: currentSegment.trim(),
                                duration_estimate: Math.ceil(currentLength / 2.5)
                            });
                        }
                        currentSegment = sentence;
                        currentLength = sentenceLength;
                    } else {
                        currentSegment += sentence;
                        currentLength += sentenceLength;
                    }
                }
                if (currentSegment) {
                    segments.push({
                        original_text: currentSegment.trim(),
                        revised_text: currentSegment.trim(),
                        duration_estimate: Math.ceil(currentLength / 2.5)
                    });
                }

                processedSegments = segments;
            }

            // 插入段落到数据库
            const insertPromises = processedSegments.map((seg, index) =>
                query(
                    `INSERT INTO segments
                     (project_id, sequence, original_text, revised_text, duration, action_text)
                     VALUES ($1, $2, $3, $4, $5, $6)
                     RETURNING *`,
                    [
                        projectId,
                        seg.sequence || index + 1,
                        seg.original_text,
                        seg.revised_text,
                        seg.duration_estimate || Math.ceil(seg.revised_text.length / 2.5),
                        action_text || ''
                    ]
                )
            );

            const insertedSegments = await Promise.all(insertPromises);

            // 更新项目信息
            await query(
                `UPDATE projects SET script_text = $1, action_text = $2 WHERE id = $3`,
                [script_text, action_text || '', projectId]
            );

            res.status(201).json({
                success: true,
                data: insertedSegments.map(r => r.rows[0]),
                message: `已创建 ${insertedSegments.length} 个分段`
            });
        } catch (aiError) {
            console.error('AI文本处理失败，使用后备方案:', aiError.message);

            // 后备方案：简单的按长度分段
            const sentences = script_text.split(/(?<=[。！？.!?])/g).filter(s => s.trim());
            let currentSegment = '';
            let currentLength = 0;
            let segments = [];

            for (const sentence of sentences) {
                const sentenceLength = sentence.trim().length;
                if (currentLength + sentenceLength > 65) {
                    if (currentSegment) {
                        segments.push({
                            original_text: currentSegment.trim(),
                            revised_text: currentSegment.trim(),
                            duration_estimate: Math.ceil(currentLength / 2.5)
                        });
                    }
                    currentSegment = sentence;
                    currentLength = sentenceLength;
                } else {
                    currentSegment += sentence;
                    currentLength += sentenceLength;
                }
            }
            if (currentSegment) {
                segments.push({
                    original_text: currentSegment.trim(),
                    revised_text: currentSegment.trim(),
                    duration_estimate: Math.ceil(currentLength / 2.5)
                });
            }

            const insertPromises = segments.map((seg, index) =>
                query(
                    `INSERT INTO segments
                     (project_id, sequence, original_text, revised_text, duration, action_text)
                     VALUES ($1, $2, $3, $4, $5, $6)
                     RETURNING *`,
                    [
                        projectId,
                        index + 1,
                        seg.original_text,
                        seg.revised_text,
                        seg.duration_estimate,
                        action_text || ''
                    ]
                )
            );

            const insertedSegments = await Promise.all(insertPromises);

            await query(
                `UPDATE projects SET script_text = $1, action_text = $2 WHERE id = $3`,
                [script_text, action_text || '', projectId]
            );

            res.status(201).json({
                success: true,
                data: insertedSegments.map(r => r.rows[0]),
                message: `已创建 ${insertedSegments.length} 个分段（使用后备方案）`
            });
        }
    } catch (error) {
        console.error('创建分段失败:', error);
        next(error);
    }
});

// 获取项目的所有分段
router.get('/:projectId/segments', async (req, res, next) => {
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
            'SELECT * FROM segments WHERE project_id = $1 ORDER BY sequence',
            [projectId]
        );

        res.json({ success: true, data: result.rows });
    } catch (error) {
        next(error);
    }
});

// 更新分段信息
router.put('/:segmentId', async (req, res, next) => {
    try {
        const { segmentId } = req.params;
        const { revised_text, duration, voice_type, action_text } = req.body;
        const userId = req.user.id;

        const segmentCheck = await query(
            `SELECT s.id, s.project_id FROM segments s
             JOIN projects p ON s.project_id = p.id
             WHERE s.id = $1 AND p.user_id = $2`,
            [segmentId, userId]
        );

        if (segmentCheck.rows.length === 0) {
            return res.status(404).json({ success: false, message: '段落不存在' });
        }

        const updates = [];
        const values = [];
        let paramCount = 1;

        if (revised_text !== undefined) {
            updates.push(`revised_text = $${paramCount++}`);
            values.push(revised_text);
        }
        if (duration !== undefined) {
            updates.push(`duration = $${paramCount++}`);
            values.push(duration);
        }
        if (voice_type !== undefined) {
            updates.push(`voice_type = $${paramCount++}`);
            values.push(voice_type);
        }
        if (action_text !== undefined) {
            updates.push(`action_text = $${paramCount++}`);
            values.push(action_text);
        }

        if (updates.length === 0) {
            return res.status(400).json({ success: false, message: '没有需要更新的字段' });
        }

        values.push(segmentId);
        const result = await query(
            `UPDATE segments SET ${updates.join(', ')} WHERE id = $${paramCount} RETURNING *`,
            values
        );

        res.json({ success: true, data: result.rows[0] });
    } catch (error) {
        next(error);
    }
});

// 删除分段
router.delete('/:segmentId', async (req, res, next) => {
    try {
        const { segmentId } = req.params;
        const userId = req.user.id;

        const segmentCheck = await query(
            `SELECT s.id FROM segments s
             JOIN projects p ON s.project_id = p.id
             WHERE s.id = $1 AND p.user_id = $2`,
            [segmentId, userId]
        );

        if (segmentCheck.rows.length === 0) {
            return res.status(404).json({ success: false, message: '段落不存在' });
        }

        await query('DELETE FROM segments WHERE id = $1', [segmentId]);

        res.json({ success: true, message: '段落已删除' });
    } catch (error) {
        next(error);
    }
});

module.exports = router;