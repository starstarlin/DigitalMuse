const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

require('dotenv').config();

const pool = new Pool({
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 5432,
    database: process.env.DB_NAME || 'digital_muse',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD,
});

async function initDb() {
    const client = await pool.connect();

    try {
        console.log('开始初始化数据库...\n');

        const sqlPath = path.join(__dirname, '..', 'init.sql');
        const sql = fs.readFileSync(sqlPath, 'utf8');

        const statements = sql
            .split(/;(?=\s*(?:--|CREATE|INSERT|DROP|TRIGGER|$))/i)
            .map(s => s.trim())
            .filter(s => s.length > 0 && !s.startsWith('--'));

        for (const statement of statements) {
            if (statement.length > 10) {
                try {
                    await client.query(statement);
                    const preview = statement.substring(0, 60).replace(/\s+/g, ' ');
                    console.log(`✓ ${preview}...`);
                } catch (err) {
                    if (!err.message.includes('already exists') && !err.message.includes('duplicate')) {
                        console.error(`✗ 错误: ${err.message.substring(0, 100)}`);
                    }
                }
            }
        }

        console.log('\n数据库初始化完成！');
        console.log('\n默认管理员账号:');
        console.log('  邮箱: admin@example.com');
        console.log('  密码: admin123456');

    } catch (error) {
        console.error('初始化失败:', error.message);
        process.exit(1);
    } finally {
        client.release();
        await pool.end();
    }
}

initDb();
