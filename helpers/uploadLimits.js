// Batas ukuran upload file per modul (dalam byte).
// Dipakai oleh route (multer limits) sekaligus oleh global error handler
// agar pesan "melebihi batas maksimal X" selalu sesuai batas modul yang bersangkutan.
const MB = 1024 * 1024;

const UPLOAD_LIMITS = {
    personil: 50 * MB,      // 50MB
    cv: 10 * MB,            // 10MB
    master_cv: 5 * MB,      // 5MB
    pekerjaan: 50 * MB,     // 50MB
    pejabat: 5 * MB,        // 5MB
    perusahaan: 5 * MB      // 5MB
};

// Label human-readable, mis. "50MB".
function formatLimitLabel(bytes) {
    if (!bytes) return null;
    const mb = bytes / MB;
    return (Number.isInteger(mb) ? mb : mb.toFixed(1).replace(/\.0$/, '')) + 'MB';
}

// Bungkus handler multer agar error LIMIT_FILE_SIZE membawa nilai limit
// (multer sendiri tidak mengisi err.limit), sehingga global error handler
// dapat menampilkan batas yang benar.
function withLimitTag(handler, limitBytes) {
    return function (req, res, next) {
        handler(req, res, function (err) {
            if (err && err.code === 'LIMIT_FILE_SIZE' && limitBytes) {
                err.limit = limitBytes;
            }
            next(err);
        });
    };
}

module.exports = { UPLOAD_LIMITS, MB, formatLimitLabel, withLimitTag };
