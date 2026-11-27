const express = require('express');
const router = express.Router();
const db = require('../config/database');

function isAuthenticated(req, res, next) {
    if (req.session.user) return next();
    res.redirect('/login');
}

// Helper: log activity
async function logActivity(userId, userName, action, module, description, ipAddress) {
    try {
        await db.query(
            'INSERT INTO app_logs (user_id, user_name, action, module, description, ip_address) VALUES (?, ?, ?, ?, ?, ?)',
            [userId, userName, action, module, description, ipAddress || null]
        );
    } catch (err) {
        console.error('Log error:', err.message);
    }
}

// View logs
router.get('/', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT l.*,
                   DATE_FORMAT(l.created_at, '%d %M %Y %H:%i:%s') AS created_at_fmt
            FROM app_logs l
            ORDER BY l.created_at DESC
            LIMIT 500
        `);
        res.render('pages/logs/index', { title: 'Log Aktivitas', logs: rows });
    } catch (err) {
        res.render('pages/logs/index', { title: 'Log Aktivitas', logs: [], error: err.message });
    }
});

// API for logging (can be called from other routes)
router.post('/log', async (req, res) => {
    const { user_id, user_name, action, module, description } = req.body;
    const ip = req.ip || req.connection.remoteAddress;
    await logActivity(user_id, user_name, action, module, description, ip);
    res.json({ success: true });
});

module.exports = router;
module.exports.logActivity = logActivity;
