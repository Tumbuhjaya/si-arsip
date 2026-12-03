/**
 * helpers/cvMasterDocx.js
 *
 * Membangun dokumen Word "Daftar Riwayat Hidup" dengan satu format SERAGAM
 * untuk semua perusahaan:
 *   - Judul "DAFTAR RIWAYAT HIDUP"
 *   - Tabel identitas bernomor 1..8 (termasuk "Penguasaan Bahasa Inggris")
 *   - Blok "TAHUN <tahun>" + tabel proyek field a..i dengan nomor proyek
 *     8.1, 8.2, ... (kolom nomor di-merge vertikal)
 *   - Baris penutup status kepegawaian + blok tanda tangan
 *
 * Yang membedakan antar perusahaan hanya: logo (kop), font, ukuran font, dan
 * uraian — semuanya diisi lewat Master CV (lihat routes/cv.js).
 */

const fs = require('fs');
const path = require('path');
const {
    Document, Packer, Paragraph, TextRun, AlignmentType,
    Table, TableRow, TableCell, WidthType, BorderStyle,
    Header, Footer, PageNumber, ImageRun, VerticalMergeType,
    HeadingLevel, LevelFormat, UnderlineType, ShadingType,
    TableAnchorType, OverlapType, HeightRule, TextDirection, VerticalAlign
} = require('docx');

// Referensi numbering untuk bullet kotak (Wingdings) pada format Tumbuh Jaya
const SQUARE_BULLET_REF = 'cv-square-bullet';

const LOGO_DIR = path.join(__dirname, '..', 'templates', 'master-cv');

// Lebar kolom (twips) persis seperti Master CV
const COL_ID = [709, 2976, 255, 4819];            // total 8759 (identitas)
const COL_PRJ = [706, 425, 2551, 283, 4819];      // total 8784 (proyek per tahun)
const COL_SIG = [4059, 4557];                     // total 8616 (tanda tangan)

const TBL_ID_W = 8759;
const TBL_PRJ_W = 8784;
const TBL_SIG_W = 8616;

// Halaman A4 (twips) & margin seperti Master CV
const PAGE = {
    size: { width: 11907, height: 16840 },
    margin: { top: 1531, right: 1418, bottom: 1418, left: 1701, header: 720, footer: 720 }
};

const NO_BORDERS = {
    top: { style: BorderStyle.NONE, size: 0, color: 'auto' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'auto' },
    left: { style: BorderStyle.NONE, size: 0, color: 'auto' },
    right: { style: BorderStyle.NONE, size: 0, color: 'auto' }
};

// Border tabel (level <w:tblBorders>): WAJIB diset juga, karena default docx
// menggambar garis single (termasuk insideH/insideV). Border sel saja tidak
// menghapus garis antar-sel.
const TABLE_NO_BORDERS = {
    top: { style: BorderStyle.NONE, size: 0, color: 'auto' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'auto' },
    left: { style: BorderStyle.NONE, size: 0, color: 'auto' },
    right: { style: BorderStyle.NONE, size: 0, color: 'auto' },
    insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'auto' },
    insideVertical: { style: BorderStyle.NONE, size: 0, color: 'auto' }
};

const BODY_SIZE = 20;   // 10pt (half-points)

// Ukuran body aktif (half-points) yang dipakai helper runs/cell/textCell.
// Di-set ulang di awal buildMasterCvDocx sesuai design.bodySize.
let _activeBodySize = BODY_SIZE;
// Bila diisi, bullet dirender dengan numbering kustom (bullet kotak) alih-alih bullet bawaan.
let _activeBulletRef = null;

/**
 * Format Word CV SERAGAM untuk semua perusahaan.
 * Yang membedakan antar perusahaan hanya: logo, font, ukuran font, dan uraian
 * (semuanya diisi lewat Master CV). Struktur dokumen selalu sama.
 */
const DEFAULT_DESIGN = {
    key: 'uniform',
    font: 'Times New Roman',
    title: { align: AlignmentType.CENTER, size: 40, bold: true },
    identity: {
        numbered: true,
        bahasaLabel: 'Penguasaan Bahasa Inggris',
        bahasaSub: [],
        bahasaValue: ''
    },
    tahun: { align: AlignmentType.LEFT, bold: true },
    closing: { prefix: 'Status kepegawaian pada perusahaan ini', numbered: true },
    statement: null,
    signature: {
        leftHeader: 'Mengetahui,',
        leftRole: 'Direktur',
        rightHeader: 'Yang Membuat Pernyataan'
    },
    footer: { text: '', align: AlignmentType.CENTER },
    logos: []
};

// ---------------------------------------------------------------------------
// Format khusus per perusahaan, meniru file contoh di folder "Contoh CV":
//   - HRV.doc  -> CV. HRV Planner Consultant   (Tahoma 10 pt)
//   - TJD.doc  -> CV./PT. Tumbuh Jaya Desain   (Arial Narrow 12 pt)
// Perusahaan lain tetap memakai DEFAULT_DESIGN. Pada format khusus ini font &
// ukuran dikunci mengikuti contoh (tidak ditimpa Master CV); logo & uraian
// tetap boleh diatur lewat Master CV.
// ---------------------------------------------------------------------------
const HRV_DESIGN = Object.assign({}, DEFAULT_DESIGN, {
    key: 'hrv',
    lockFont: true,
    justify: true,
    font: 'Tahoma',
    bodySize: 20,                                              // 10 pt
    title: { align: AlignmentType.RIGHT, size: 40, bold: true, padAround: true },   // 20 pt, rata kanan
    identity: {
        numbered: true,
        bahasaLabel: 'Penguasaan Bahasa',
        bahasaSub: ['1. Bahasa Indonesia', '2. Bahasa Inggris'],
        bahasaValue: 'Baik',
        list: 'numbered'                                       // pendidikan: 1. 2. 3.
    },
    tahun: { align: AlignmentType.CENTER, bold: true, boxed: true },   // "TAHUN xxxx" tengah, berbingkai
    closing: { prefix: 'Status kepegawaian pada perusahaan ini', numbered: false, value: 'Pegawai Tetap' },
    statement: null,
    signature: {
        leftHeader: 'Mengetahui,',
        leftRole: 'Direktur',
        rightHeader: 'Yang Membuat Pernyataan',
        showDirektur: true,
        positionUnderline: true
    },
    colPrj: [706, 425, 2551, 283, 4819],
    footer: { kind: 'company-right' }                          // "NAMA PERUSAHAAN | halaman", rata kanan
});

const TJD_DESIGN = Object.assign({}, DEFAULT_DESIGN, {
    key: 'tjd',
    lockFont: true,
    justify: true,
    squareBullet: true,
    font: 'Arial Narrow',
    bodySize: 24,                                              // 12 pt
    title: { align: AlignmentType.CENTER, size: 24, bold: true, padAround: true },
    identity: {
        numbered: true,
        bahasaLabel: 'Penguasaan Bahasa Inggris',
        bahasaSub: [],
        bahasaValue: 'Baik',
        list: 'bullet'                                         // pendidikan: bullet kotak
    },
    tahun: { align: AlignmentType.LEFT, bold: true },
    closing: { prefix: 'Status kepegawaian pada perusahaan ini', numbered: true, value: 'Tetap' },
    statement: 'Daftar riwayat hidup ini saya buat dengan sebenar-benarnya dan penuh rasa tanggung jawab. ' +
        'Jika terdapat pengungkapan keterangan yang tidak benar secara sengaja atau sepatutnya diduga maka saya ' +
        'siap untuk digugurkan dari proses seleksi atau dikeluarkan jika sudah dipekerjakan.',
    signature: {
        leftHeader: 'Mengetahui,',
        leftRole: 'Direktur Utama',
        rightHeader: 'Yang Membuat Pernyataan',
        showDirektur: true,
        positionUnderline: false
    },
    colPrj: [709, 425, 2551, 255, 4819],
    footer: { kind: 'tjd' }                                    // hlm 1: nomor tengah; hlm 2+: nomor di header + nama vertikal
});

const DESIGNS = { uniform: DEFAULT_DESIGN, hrv: HRV_DESIGN, tjd: TJD_DESIGN };

// Logo bawaan (kop) untuk perusahaan yang punya file statis di templates/master-cv.
// Logo unggahan Master CV (master_cv.logo) selalu menimpa ini.
const STATIC_LOGOS = {
    cvhrvplannerconsultant: [{ file: 'hrv-logo1.jpeg', width: 184, height: 153 }],
    hrvplannerconsultant: [{ file: 'hrv-logo1.jpeg', width: 184, height: 153 }],
    cvtumbuhjayadesain: [
        { file: 'tumbuh-jaya-logo1.jpeg', width: 280, height: 70 },
        { file: 'tumbuh-jaya-logo2.jpeg', width: 99, height: 70 }
    ],
    pttumbuhjayadesain: [
        { file: 'tumbuh-jaya-logo1.jpeg', width: 280, height: 70 },
        { file: 'tumbuh-jaya-logo2.jpeg', width: 99, height: 70 }
    ],
    tumbuhjayadesain: [
        { file: 'tumbuh-jaya-logo1.jpeg', width: 280, height: 70 },
        { file: 'tumbuh-jaya-logo2.jpeg', width: 99, height: 70 }
    ]
};

function normalizeName(name) {
    return String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Format seragam untuk semua perusahaan. Hanya logo bawaan yang dibedakan
 * (dan tetap dapat ditimpa oleh logo unggahan Master CV).
 */
function resolveDesign(companyName) {
    const norm = normalizeName(companyName);
    const logos = STATIC_LOGOS[norm] || [];
    // Pilih format contoh berdasarkan nama perusahaan (HRV / Tumbuh Jaya); lainnya = format seragam
    let base = DEFAULT_DESIGN;
    if (norm.indexOf('hrv') !== -1) base = HRV_DESIGN;
    else if (norm.indexOf('tumbuhjaya') !== -1) base = TJD_DESIGN;
    return Object.assign({}, base, { label: companyName || '', logos: logos });
}

/**
 * Baca dimensi gambar (piksel) dari header file.
 * Mendukung PNG, JPEG, dan GIF. Mengembalikan null bila tidak dikenali.
 */
function readImageSize(buf) {
    if (!buf || buf.length < 24) return null;
    try {
        // PNG: signature + IHDR (width/height big-endian di offset 16 & 20)
        if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) {
            return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
        }
        // GIF: width/height little-endian di offset 6 & 8
        if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) {
            return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
        }
        // JPEG: cari marker SOF0..SOF15 (kecuali DHT/JPG/DAC)
        if (buf[0] === 0xFF && buf[1] === 0xD8) {
            let i = 2;
            while (i + 9 < buf.length) {
                if (buf[i] !== 0xFF) { i++; continue; }
                const marker = buf[i + 1];
                if (marker === 0xD8 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD9)) {
                    i += 2;
                    continue;
                }
                const len = buf.readUInt16BE(i + 2);
                if (len < 2) break;
                const isSOF = marker >= 0xC0 && marker <= 0xCF &&
                    marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC;
                if (isSOF) {
                    return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
                }
                i += 2 + len;
            }
        }
    } catch (e) {
        return null;
    }
    return null;
}

/**
 * Muat gambar tanda tangan dari disk dan siapkan untuk ImageRun.
 * Ukuran diskalakan agar muat di blok tanda tangan (maks 170x65 px).
 * Word/docx tidak mendukung WEBP, jadi tipe tersebut diabaikan (null).
 */
function loadTandaTanganImage(filePath) {
    if (!filePath || !fs.existsSync(filePath)) return null;
    const ext = path.extname(filePath).toLowerCase().replace('.', '');
    let type = null;
    if (ext === 'png') type = 'png';
    else if (ext === 'jpg' || ext === 'jpeg') type = 'jpg';
    else if (ext === 'gif') type = 'gif';
    if (!type) return null;

    let data;
    try {
        data = fs.readFileSync(filePath);
    } catch (e) {
        return null;
    }

    const size = readImageSize(data) || { width: 340, height: 130 };
    const maxW = 170;
    const maxH = 65;
    const w = Math.max(1, Number(size.width) || maxW);
    const h = Math.max(1, Number(size.height) || maxH);
    const scale = Math.min(maxW / w, maxH / h);
    return {
        data,
        type,
        width: Math.max(1, Math.round(w * scale)),
        height: Math.max(1, Math.round(h * scale))
    };
}

/** Muat buffer logo bila file tersedia. */
function loadLogos(design) {
    return (design.logos || []).map(l => {
        try {
            const p = path.isAbsolute(l.file) ? l.file : path.join(LOGO_DIR, l.file);
            if (!fs.existsSync(p)) return null;
            const ext = path.extname(p).toLowerCase().replace('.', '');
            let type = 'jpg';
            if (ext === 'png') type = 'png';
            else if (ext === 'gif') type = 'gif';
            else if (ext === 'bmp') type = 'bmp';
            else if (ext === 'tiff' || ext === 'tif') type = 'tiff';
            else if (ext === 'svg') type = 'svg';
            return { data: fs.readFileSync(p), width: l.width, height: l.height, type };
        } catch (e) {
            return null;
        }
    }).filter(Boolean);
}

// ---- helper pembuat paragraf/cell ----
// value bisa berupa:
//   - string biasa      -> per baris (pisah \n) jadi paragraf biasa
//   - array baris objek -> { text, bullet?: true, level?: number }.
//     baris bullet di-render sebagai bullet Word sungguhan (numbering),
//     level dipakai untuk indent bullet bersarang.
function runs(value, font, opts) {
    opts = opts || {};
    const S = opts.size || _activeBodySize;

    if (Array.isArray(value)) {
        if (value.length === 0) {
            return [new Paragraph({
                alignment: opts.align,
                spacing: opts.spacing,
                children: [new TextRun({ text: opts.empty !== undefined ? opts.empty : '', font, size: S })]
            })];
        }
        return value.map(item => {
            const isObj = item && typeof item === 'object';
            const text = isObj ? String(item.text || '') : String(item);
            const lvl = Math.max(0, Math.min(8, (isObj && item.level) || 0));
            const isBullet = isObj && item.bullet;
            return new Paragraph({
                alignment: opts.align,
                spacing: opts.spacing,
                bullet: (isBullet && !_activeBulletRef) ? { level: lvl } : undefined,
                numbering: (isBullet && _activeBulletRef) ? { reference: _activeBulletRef, level: lvl } : undefined,
                indent: isObj && item.indent ? item.indent : undefined,
                heading: opts.heading,
                children: [new TextRun({ text: text, font, size: S, bold: !!opts.bold, color: opts.heading ? '000000' : undefined })]
            });
        });
    }

    const isEmpty = (value === null || value === undefined || value === '');
    // Sel kosong dibiarkan kosong (mengikuti Master CV), kecuali opts.empty ditentukan.
    const text = isEmpty ? (opts.empty !== undefined ? opts.empty : '') : String(value);
    return String(text).split(/\r?\n/).map(line =>
        new Paragraph({
            alignment: opts.align,
            spacing: opts.spacing,
            heading: opts.heading,
            children: [new TextRun({ text: line, font, size: S, bold: !!opts.bold, color: opts.heading ? '000000' : undefined })]
        })
    );
}

function cell(value, widthTwips, font, opts) {
    opts = opts || {};
    return new TableCell({
        borders: NO_BORDERS,
        width: { size: widthTwips, type: WidthType.DXA },
        verticalMerge: opts.verticalMerge,
        children: runs(value, font, opts)
    });
}

function textCell(value, widthTwips, font, align, size) {
    return new TableCell({
        borders: NO_BORDERS,
        width: { size: widthTwips, type: WidthType.DXA },
        children: [new Paragraph({
            alignment: align,
            children: [new TextRun({ text: value == null ? '' : String(value), font, size: size || _activeBodySize })]
        })]
    });
}

/**
 * Bangun dokumen .docx mengikuti desain Master CV.
 * @param {object} data
 *   - design (dari resolveDesign)
 *   - namaPersonil, posisi, namaPerusahaan
 *   - tempatTanggalLahir, pendidikan, pendidikanNonformal
 *   - statusKepegawaian (string, untuk baris penutup)
 *   - items: [{ tahun, namaProyek, lokasiProyek, penggunaJasa, namaPerusahaan,
 *               uraianTugas, waktuPelaksanaan, posisiPenugasan,
 *               statusKepegawaian, suratReferensi }]
 * @returns {Promise<Buffer>}
 */
async function buildMasterCvDocx(data) {
    const design = data.design || DEFAULT_DESIGN;
    const F = design.font;
    // Ukuran body: gunakan design.bodySize (half-points) jika ada, selain itu default 20 (=10pt)
    const BODY = design.bodySize || BODY_SIZE;
    _activeBodySize = BODY;
    _activeBulletRef = design.squareBullet ? SQUARE_BULLET_REF : null;
    const children = [];

    // Format khusus (HRV / TJD): teks rata kiri-kanan di sel, lebar kolom proyek mengikuti contoh
    const J = design.justify ? AlignmentType.BOTH : undefined;
    const PRJ = design.colPrj || COL_PRJ;
    const PRJ_W = PRJ.reduce((a, b) => a + b, 0);
    // Paragraf kosong (tinggi baris mengikuti ukuran font dokumen)
    const blank = () => new Paragraph({ spacing: { before: 0, after: 0 }, run: { font: F, size: BODY }, children: [] });

    // Daftar di sel identitas: HRV bernomor "1. 2. 3.", TJD bullet kotak
    const listLines = (value, mode) => {
        const lines = String(value == null ? '' : value).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
        if (!mode || lines.length === 0) return value;
        if (mode === 'bullet') {
            return lines.map(t => ({ text: t.replace(/^(\d+[.)]|[-•▪*])\s*/, ''), bullet: true, level: 0 }));
        }
        return lines.map((t, i) => ({
            text: (i + 1) + '. ' + t.replace(/^\d+[.)]\s*/, ''),
            indent: { left: 284, hanging: 284 }
        }));
    };
    const idList = design.identity.list;

    // Uraian Tugas mengikuti gaya format contoh: TJD = bullet kotak, HRV = nomor "1. 2. 3."
    // (baris yang sudah bernomor / ber-bullet dibiarkan; baris polos disesuaikan)
    const normalizeUraian = (val) => {
        if (!Array.isArray(val) || val.length === 0 || !(design.squareBullet || idList === 'numbered')) return val;
        const isNum = (t) => /^\s*\d+[.)]\s+/.test(String((t && t.text) || ''));
        if (design.squareBullet) {
            return val.map(l => (l && (l.bullet || isNum(l))) ? l : { text: String((l && l.text) || l || ''), bullet: true, level: 0 });
        }
        if (val.some(isNum)) return val;                  // sudah bernomor (mis. Master CV HRV)
        let n = 0;
        return val.map(l => ({ text: (++n) + '. ' + String((l && l.text) || l || ''), indent: { left: 284, hanging: 284 } }));
    };

    // Judul
    if (design.title.padAround) children.push(blank());
    children.push(new Paragraph({
        alignment: design.title.align,
        spacing: { after: design.title.padAround ? 0 : 120 },
        children: [new TextRun({ text: 'DAFTAR RIWAYAT HIDUP', font: F, size: design.title.size, bold: design.title.bold })]
    }));
    if (design.title.padAround) children.push(blank());

    // ---- Tabel identitas (1..8) ----
    const idRows = [];
    const idRow = (num, label, value) => new TableRow({
        children: [
            cell(num, COL_ID[0], F),
            cell(label, COL_ID[1], F),
            cell(':', COL_ID[2], F),
            cell(value, COL_ID[3], F, { align: J })
        ]
    });

    idRows.push(idRow('1.', 'Posisi Yang Diusulkan', data.posisi));
    idRows.push(idRow('2.', 'Nama Perusahaan', data.namaPerusahaan));
    idRows.push(idRow('3.', 'Nama Personil', data.namaPersonil));
    idRows.push(idRow('4.', 'Tempat / Tanggal Lahir', data.tempatTanggalLahir));
    idRows.push(idRow('5.', 'Pendidikan', listLines(data.pendidikan, idList)));
    idRows.push(idRow('6.', 'Pendidikan Non Formal', listLines(data.pendidikanNonformal, idList)));

    // Baris penguasaan bahasa
    if (design.identity.bahasaSub && design.identity.bahasaSub.length > 0) {
        idRows.push(new TableRow({
            children: [
                cell('7.', COL_ID[0], F),
                cell(design.identity.bahasaLabel, COL_ID[1], F),
                cell('', COL_ID[2], F, { empty: '' }),
                cell('', COL_ID[3], F, { empty: '' })
            ]
        }));
        design.identity.bahasaSub.forEach(sub => {
            idRows.push(new TableRow({
                children: [
                    cell('', COL_ID[0], F, { empty: '' }),
                    cell(sub, COL_ID[1], F),
                    cell(':', COL_ID[2], F),
                    cell(design.identity.bahasaValue, COL_ID[3], F)
                ]
            }));
        });
        idRows.push(new TableRow({
            children: [
                cell('8.', COL_ID[0], F),
                cell('Pengalaman Kerja', COL_ID[1], F),
                cell(':', COL_ID[2], F),
                cell('', COL_ID[3], F, { empty: '' })
            ]
        }));
    } else {
        idRows.push(new TableRow({
            children: [
                cell('7.', COL_ID[0], F),
                cell(design.identity.bahasaLabel, COL_ID[1], F),
                cell(':', COL_ID[2], F),
                cell(design.identity.bahasaValue, COL_ID[3], F)
            ]
        }));
        idRows.push(new TableRow({
            children: [
                cell('8.', COL_ID[0], F),
                cell('Pengalaman Kerja', COL_ID[1], F),
                cell(':', COL_ID[2], F),
                cell('', COL_ID[3], F, { empty: '' })
            ]
        }));
    }

    children.push(new Table({
        width: { size: TBL_ID_W, type: WidthType.DXA },
        columnWidths: COL_ID,
        borders: TABLE_NO_BORDERS,
        rows: idRows
    }));

    // ---- Pengalaman Kerja dikelompokkan per TAHUN ----
    const items = Array.isArray(data.items) ? data.items.filter(Boolean) : [];
    const LETTERS = ['a.', 'b.', 'c.', 'd.', 'e.', 'f.', 'g.', 'h.', 'i.'];
    const FIELD_LABELS = [
        'Nama Proyek', 'Lokasi Proyek', 'Pengguna Jasa', 'Nama Perusahaan',
        'Uraian Tugas', 'Waktu Pelaksanaan', 'Posisi Penugasan',
        'Status Kepegawaian pada Perusahaan', 'Surat Referensi dari Pengguna Jasa'
    ];
    const fieldValues = (it) => [
        it.namaProyek, it.lokasiProyek, it.penggunaJasa, it.namaPerusahaan,
        it.uraianTugas, it.waktuPelaksanaan, it.posisiPenugasan,
        it.statusKepegawaian, it.suratReferensi
    ];

    let i = 0;
    let globalProjectIndex = 0; // Continuous counter across semua proyek (lintas tahun)
    while (i < items.length) {
        const tahun = items[i].tahun || '-';
        const group = [];
        while (i < items.length && (items[i].tahun || '-') === tahun) {
            group.push(items[i]);
            i++;
        }

        children.push(blank());
        // Format HRV: judul tahun di tengah dengan bingkai (garis tipis atas/bawah, batang tebal kiri/kanan)
        const tahunBox = design.tahun.boxed ? {
            border: {
                top: { style: BorderStyle.SINGLE, size: 4, space: 1, color: 'auto' },
                bottom: { style: BorderStyle.SINGLE, size: 4, space: 1, color: 'auto' },
                left: { style: BorderStyle.SINGLE, size: 48, space: 4, color: 'auto' },
                right: { style: BorderStyle.SINGLE, size: 48, space: 4, color: 'auto' }
            },
            indent: { left: -84, right: -73 }
        } : {};
        children.push(new Paragraph(Object.assign({
            heading: HeadingLevel.HEADING_1,
            alignment: design.tahun.align,
            spacing: { before: 0, after: 0 },
            children: [new TextRun({ text: 'TAHUN ' + tahun, font: F, size: BODY, bold: design.tahun.bold, color: '000000' })]
        }, tahunBox)));
        children.push(blank());

        const rows = [];
        group.forEach((it, gi) => {
            const vals = fieldValues(it);
            // Nomor urut proyek (8.1, 8.2, 8.3, ...) berlanjut lintas tahun, tidak reset dari 1
            const projectNum = ++globalProjectIndex;
            LETTERS.forEach((letter, li) => {
                // Hanya baris pertama (li === 0) yang memuat nomor proyek di kolom 1;
                // sel kolom 1 TIDAK di-merge (baris lain dibiarkan kosong).
                const firstColValue = li === 0 ? '8.' + projectNum : '';
                rows.push(new TableRow({
                    children: [
                        cell(firstColValue, PRJ[0], F, { empty: '' }),
                        cell(letter, PRJ[1], F),
                        cell(FIELD_LABELS[li], PRJ[2], F),
                        cell(':', PRJ[3], F),
                        cell(FIELD_LABELS[li] === 'Uraian Tugas' ? normalizeUraian(vals[li]) : vals[li], PRJ[4], F, FIELD_LABELS[li] === 'Uraian Tugas' ? { heading: HeadingLevel.HEADING_3, align: J } : { align: J })
                    ]
                }));
            });
            // Baris kosong pemisah antar proyek dalam satu tahun
            if (gi < group.length - 1) {
                rows.push(new TableRow({
                    children: [
                        cell('', PRJ[0], F, { empty: '' }),
                        cell('', PRJ[1], F, { empty: '' }),
                        cell('', PRJ[2], F, { empty: '' }),
                        cell('', PRJ[3], F, { empty: '' }),
                        cell('', PRJ[4], F, { empty: '' })
                    ]
                }));
            }
        });

        children.push(new Table({
            width: { size: PRJ_W, type: WidthType.DXA },
            columnWidths: PRJ,
            borders: TABLE_NO_BORDERS,
            rows
        }));
    }

    if (items.length === 0) {
        children.push(new Paragraph({
            children: [new TextRun({ text: 'Belum ada data pekerjaan.', italics: true, font: F, size: BODY })]
        }));
    }

    // ---- Penutup: status kepegawaian ----
    // Nilai: dari data bila dikirim, selain itu bawaan format (HRV "Pegawai Tetap", TJD "Tetap")
    const statusValue = data.statusKepegawaian || (design.closing && design.closing.value) || '-';
    const closingText = (design.closing.numbered ? '9. ' : '') +
        design.closing.prefix + ' : ' + statusValue;
    if (design.lockFont) children.push(blank());
    children.push(new Paragraph({
        alignment: AlignmentType.BOTH,
        spacing: design.lockFont ? { before: 0, after: 0 } : { before: 160 },
        children: [new TextRun({ text: closingText, font: F, size: BODY })]
    }));

    // Pernyataan (khusus sebagian template)
    if (design.statement) {
        if (design.lockFont) children.push(blank());
        children.push(new Paragraph({
            alignment: AlignmentType.BOTH,
            spacing: design.lockFont ? { before: 0, after: 0 } : { before: 80 },
            children: [new TextRun({ text: design.statement, font: F, size: BODY })]
        }));
    }

    // ---- Blok tanda tangan ----
    const sg = design.signature;
    const sigPara = (text, o) => {
        o = o || {};
        return new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: o.after === undefined ? 60 : o.after },
            children: [new TextRun({
                text: text, font: F, size: BODY,
                bold: !!o.bold,
                underline: o.underline ? { type: UnderlineType.SINGLE } : undefined
            })]
        });
    };
    let sigLeftChildren;
    if (sg.showDirektur) {
        // Format contoh HRV/TJD: Mengetahui, NAMA PERUSAHAAN (tebal), ruang cap/TTD, nama direktur (tebal+garis bawah), jabatan
        sigLeftChildren = [
            sigPara(sg.leftHeader),
            sigPara(String(data.namaPerusahaan || '').toUpperCase(), { bold: true }),
            sigPara(''), sigPara(''), sigPara(''),
            sigPara(String(data.namaDirektur || '').toUpperCase(), { bold: true, underline: true }),
            sigPara(sg.leftRole, { after: 0 })
        ];
    } else {
        const sigLeft = [sg.leftHeader, data.namaPerusahaan || '', '', sg.leftRole];
        sigLeftChildren = sigLeft.map((ln, idx) => sigPara(ln, { after: idx === sigLeft.length - 1 ? 0 : 60 }));
    }
    const sigRight = [sg.rightHeader, data.namaPersonil || '', data.posisi || ''];

    const sigLeftCell = new TableCell({
        borders: NO_BORDERS,
        width: { size: COL_SIG[0], type: WidthType.DXA },
        children: sigLeftChildren
    });

    // Kolom kanan: header, gambar TTD personil (bila ada), lalu nama & posisi.
    const sigRightChildren = [];
    sigRightChildren.push(sigPara(sigRight[0]));
    const ttd = data.tandaTangan;
    if (ttd && ttd.data) {
        sigRightChildren.push(new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 80, after: 80 },
            children: [new ImageRun({
                type: ttd.type || 'png',
                data: ttd.data,
                transformation: { width: ttd.width, height: ttd.height }
            })]
        }));
    } else {
        // Tanpa gambar: beri ruang kosong seperti blok tanda tangan manual
        sigRightChildren.push(new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 80, after: 80 },
            children: [new TextRun({ text: '', font: F, size: BODY })]
        }));
        if (sg.showDirektur) { sigRightChildren.push(sigPara('')); sigRightChildren.push(sigPara('')); sigRightChildren.push(sigPara('')); }
    }
    // Format HRV/TJD: nama personil KAPITAL (gelar depan "Ir." dkk tetap), tebal & bergaris bawah
    const namaTtd = sg.showDirektur
        ? String(sigRight[1] || '').replace(/^((?:Ir|Dr|Drs|Dra|Prof|H|Hj)\.\s*)?(.*)$/i,
            (m, g, rest) => (g || '') + rest.toUpperCase())
        : sigRight[1];
    sigRightChildren.push(sigPara(namaTtd, { bold: !!sg.showDirektur, underline: !!sg.showDirektur }));
    sigRightChildren.push(sigPara(sigRight[2], { after: 0, underline: !!sg.positionUnderline }));

    const sigRightCell = new TableCell({
        borders: NO_BORDERS,
        width: { size: COL_SIG[1], type: WidthType.DXA },
        children: sigRightChildren
    });

    children.push(design.lockFont ? blank() : new Paragraph({ spacing: { before: 240 }, children: [] }));
    children.push(new Table({
        width: { size: TBL_SIG_W, type: WidthType.DXA },
        columnWidths: COL_SIG,
        borders: TABLE_NO_BORDERS,
        rows: [new TableRow({ children: [sigLeftCell, sigRightCell] })]
    }));

    // ---- Header (kop surat) & Footer ----
    const logoBufs = loadLogos(design);
    const headerChildren = [];
    if (logoBufs.length > 0) {
        const pos = (design.logoPosition || 'center').toLowerCase();
        let align = AlignmentType.CENTER;
        let widths = logoBufs.map(lb => lb.width);
        if (pos === 'left') align = AlignmentType.LEFT;
        else if (pos === 'right') align = AlignmentType.RIGHT;
        else if (pos === 'full') {
            // Full width: skala logo ke lebar konten (page width - margins)
            const contentWidth = PAGE.width - PAGE.margin.left - PAGE.margin.right;
            widths = logoBufs.map(lb => Math.round(contentWidth));
        }
        headerChildren.push(new Paragraph({
            alignment: align,
            spacing: { after: 120 },
            children: logoBufs.map((lb, idx) => new ImageRun({
                type: lb.type || 'jpg',
                data: lb.data,
                transformation: { width: widths[idx], height: lb.height }
            }))
        }));
    }
    const firstHeader = headerChildren.length > 0 ? new Header({ children: headerChildren }) : undefined;

    const fkind = design.footer && design.footer.kind;
    let defaultFooter, firstFooter, defaultHeader;
    let needTitlePage = logoBufs.length > 0;
    if (fkind === 'company-right') {
        // HRV: "NAMA PERUSAHAAN | nomor halaman", rata kanan, di semua halaman
        const mk = () => new Footer({
            children: [new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                    new TextRun({ text: String(data.namaPerusahaan || '').toUpperCase(), font: F, size: BODY, bold: true, color: '808080' }),
                    new TextRun({ text: ' | ', font: F, size: BODY }),
                    new TextRun({ children: [PageNumber.CURRENT], font: F, size: BODY })
                ]
            })]
        });
        defaultFooter = mk();
        firstFooter = mk();
    } else if (fkind === 'tjd') {
        // TJD: hlm 1 -> nomor di tengah footer; hlm 2+ -> nomor di kanan header, label "Daftar Riwayat Hidup / posisi"
        // di footer, dan nama personil vertikal di tepi kanan halaman.
        needTitlePage = true;
        firstFooter = new Footer({
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], font: F, size: 22 })] })]
        });
        defaultHeader = new Header({
            children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ children: [PageNumber.CURRENT], font: F, size: 22 })] })]
        });
        const footerKids = [];
        // Nama personil vertikal di tepi kanan halaman (seperti WordArt pada contoh): tabel mengambang
        // satu sel dengan arah teks atas->bawah. Ukuran huruf menyesuaikan panjang nama.
        const namaVertikal = String(data.namaPersonil || '').trim();
        if (namaVertikal) {
            const BOX_H = 3640;                                             // ~182 pt
            const sizePt = Math.max(12, Math.min(28, Math.floor(181 / (0.58 * namaVertikal.length))));
            footerKids.push(new Table({
                width: { size: 670, type: WidthType.DXA },
                columnWidths: [670],
                borders: TABLE_NO_BORDERS,
                float: {
                    horizontalAnchor: TableAnchorType.PAGE,
                    verticalAnchor: TableAnchorType.PAGE,
                    absoluteHorizontalPosition: 11050,
                    absoluteVerticalPosition: 11300,
                    overlap: OverlapType.OVERLAP
                },
                rows: [new TableRow({
                    height: { value: BOX_H, rule: HeightRule.EXACT },
                    children: [new TableCell({
                        borders: NO_BORDERS,
                        width: { size: 670, type: WidthType.DXA },
                        textDirection: TextDirection.TOP_TO_BOTTOM_RIGHT_TO_LEFT,
                        verticalAlign: VerticalAlign.CENTER,
                        children: [new Paragraph({
                            alignment: AlignmentType.CENTER,
                            children: [new TextRun({ text: namaVertikal, font: 'Times New Roman', size: sizePt * 2, bold: true })]
                        })]
                    })]
                })]
            }));
        }
        footerKids.push(new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({
                text: 'Daftar Riwayat Hidup', font: 'Verdana', size: 16, bold: true, color: 'FFFFFF',
                shading: { type: ShadingType.CLEAR, color: 'auto', fill: '595959' }
            })]
        }));
        footerKids.push(new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ text: data.posisi || '', font: 'Verdana', size: 16 })]
        }));
        defaultFooter = new Footer({ children: footerKids });
    } else {
        const footerRuns = [];
        if (design.footer && design.footer.text) {
            footerRuns.push(new TextRun({ text: design.footer.text + '\t', font: F, size: 18 }));
        }
        footerRuns.push(new TextRun({ text: 'Halaman ', font: F, size: 18 }));
        footerRuns.push(new TextRun({ children: [PageNumber.CURRENT], font: F, size: 18 }));
        const f = new Footer({
            children: [new Paragraph({ alignment: design.footer.align, children: footerRuns })]
        });
        defaultFooter = f;
        firstFooter = f;
    }

    const section = {
        properties: {
            page: PAGE,
            titlePage: needTitlePage
        },
        headers: Object.assign({}, firstHeader ? { first: firstHeader } : {}, defaultHeader ? { default: defaultHeader } : {}),
        footers: { default: defaultFooter, first: firstFooter },
        children
    };

    const docOptions = {
        creator: 'SI Arsip',
        title: 'Daftar Riwayat Hidup - ' + (data.namaPersonil || ''),
        sections: [section]
    };
    // Format khusus: font & ukuran dokumen dikunci (paragraf kosong ikut ukuran yang sama)
    if (design.lockFont) {
        docOptions.styles = { default: { document: { run: { font: F, size: BODY } } } };
    }
    // Bullet kotak (Wingdings) untuk format Tumbuh Jaya
    if (design.squareBullet) {
        docOptions.numbering = {
            config: [{
                reference: SQUARE_BULLET_REF,
                levels: [0, 1, 2, 3, 4].map(l => ({
                    level: l,
                    format: LevelFormat.BULLET,
                    text: '',
                    alignment: AlignmentType.LEFT,
                    style: {
                        run: { font: 'Wingdings' },
                        paragraph: { indent: { left: 201 + l * 360, hanging: 207 } }
                    }
                }))
            }]
        };
    }
    const doc = new Document(docOptions);

    const buf = await Packer.toBuffer(doc);
    if (!design.lockFont) return buf;

    // Contoh HRV/TJD: judul memakai efek bayangan (w14:shadow) yang tidak didukung
    // langsung oleh library docx -> disisipkan lewat post-process XML.
    try {
        const JSZip = require('jszip');
        const zip = await JSZip.loadAsync(buf);
        const xml = await zip.file('word/document.xml').async('string');
        const shadow = '<w14:shadow w14:blurRad="50800" w14:dist="38100" w14:dir="2700000" w14:sx="100000" ' +
            'w14:sy="100000" w14:kx="0" w14:ky="0" w14:algn="tl"><w14:srgbClr w14:val="000000">' +
            '<w14:alpha w14:val="60000"/></w14:srgbClr></w14:shadow>';
        const re = /<\/w:rPr>(<w:t[^>]*>DAFTAR RIWAYAT HIDUP<\/w:t>)/;
        if (re.test(xml)) {
            zip.file('word/document.xml', xml.replace(re, shadow + '</w:rPr>$1'));
            return await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
        }
    } catch (e) {
        console.error('Shadow judul CV dilewati:', e.message);
    }
    return buf;
}

module.exports = { buildMasterCvDocx, resolveDesign, DESIGNS, DEFAULT_DESIGN, loadTandaTanganImage };
