const mysql = require('mysql2');
require('dotenv').config();

const pool = mysql.createPool({
    host: process.env.DB_HOST || '147.139.167.33',
    user: process.env.DB_USER || 'root',
    port: process.env.DB_PORT || '33061',
    password: process.env.DB_PASSWORD || 'grafika9',
    database: process.env.DB_NAME || 'siarsip_tjd_hrv',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

module.exports = pool.promise();
