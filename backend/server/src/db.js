const { Pool } = require('pg');

const pool = new Pool({
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 5432,
    database: process.env.DB_NAME || 'digital_muse',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD,
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
    console.error('数据库连接池错误:', err.message);
});

async function query(text, params) {
    const start = Date.now();
    try {
        const result = await pool.query(text, params);
        const duration = Date.now() - start;
        if (process.env.NODE_ENV === 'development') {
            console.log('SQL执行:', { text: text.substring(0, 100), duration: `${duration}ms`, rows: result.rowCount });
        }
        return result;
    } catch (error) {
        console.error('SQL错误:', error.message);
        throw error;
    }
}

async function initDatabase() {
    try {
        await query('SELECT NOW()');
        console.log('✓ 数据库连接成功');
    } catch (error) {
        if (error.code === 'ECONNREFUSED') {
            throw new Error('无法连接到数据库，请确保PostgreSQL已启动');
        }
        if (error.code === '3D000') {
            throw new Error('数据库不存在，请先创建数据库');
        }
        throw error;
    }
}

async function getClient() {
    const client = await pool.connect();
    const originalQuery = client.query.bind(client);
    const originalRelease = client.release.bind(client);

    client.query = (...args) => {
        return originalQuery(...args);
    };

    client.release = () => {
        client.query = originalQuery;
        client.release = originalRelease;
        return originalRelease();
    };

    return client;
}

module.exports = {
    query,
    getClient,
    initDatabase,
    pool
};
