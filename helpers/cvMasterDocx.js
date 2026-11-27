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
    HeadingLevel
} = require('docx');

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

const DESIGNS = { uniform: DEFAULT_DESIGN };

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
    const logos = STATIC_LOGOS[normalizeName(companyName)] || [];
    return Object.assign({}, DEFAULT_DESIGN, { label: companyName || '', logos: logos });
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
            const bullet = isObj && item.bullet ? { level: Math.max(0, Math.min(8, item.level || 0)) } : undefined;
            return new Paragraph({
                alignment: opts.align,
                spacing: opts.spacing,
                bullet: bullet,
                heading: opts.heading,
                children: [new TextRun({ text: text, font, size: S, bold: !!opts.bold })]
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
            children: [new TextRun({ text: line, font, size: S, bold: !!opts.bold })]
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
    const children = [];

    // Judul
    children.push(new Paragraph({
        alignment: design.title.align,
        spacing: { after: 120 },
        children: [new TextRun({ text: 'DAFTAR RIWAYAT HIDUP', font: F, size: design.title.size, bold: design.title.bold })]
    }));

    // ---- Tabel identitas (1..8) ----
    const idRows = [];
    const idRow = (num, label, value) => new TableRow({
        children: [
            cell(num, COL_ID[0], F),
            cell(label, COL_ID[1], F),
            cell(':', COL_ID[2], F),
            cell(value, COL_ID[3], F)
        ]
    });

    idRows.push(idRow('1.', 'Posisi Yang Diusulkan', data.posisi));
    idRows.push(idRow('2.', 'Nama Perusahaan', data.namaPerusahaan));
    idRows.push(idRow('3.', 'Nama Personil', data.namaPersonil));
    idRows.push(idRow('4.', 'Tempat / Tanggal Lahir', data.tempatTanggalLahir));
    idRows.push(idRow('5.', 'Pendidikan', data.pendidikan));
    idRows.push(idRow('6.', 'Pendidikan Non Formal', data.pendidikanNonformal));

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

        children.push(new Paragraph({ spacing: { before: 0, after: 0 }, children: [] }));
        children.push(new Paragraph({
            heading: HeadingLevel.HEADING_1,
            alignment: design.tahun.align,
            spacing: { before: 0, after: 0 },
            children: [new TextRun({ text: 'TAHUN ' + tahun, font: F, size: BODY, bold: design.tahun.bold })]
        }));
        children.push(new Paragraph({ spacing: { before: 0, after: 0 }, children: [] }));

        const rows = [];
        group.forEach((it, gi) => {
            const vals = fieldValues(it);
            // Nomor urut proyek (8.1, 8.2, 8.3, ...) berlanjut lintas tahun, tidak reset dari 1
            const projectNum = ++globalProjectIndex;
            LETTERS.forEach((letter, li) => {
                // Hanya baris pertama (li === 0) yang memuat nomor proyek di kolom 1,
                // dan sel nomor di-merge vertikal ke seluruh baris a..i proyek ini.
                const firstColValue = li === 0 ? '8.' + projectNum : '';
                rows.push(new TableRow({
                    children: [
                        cell(firstColValue, COL_PRJ[0], F, {
                            empty: '',
                            verticalMerge: li === 0 ? VerticalMergeType.RESTART : VerticalMergeType.CONTINUE
                        }),
                        cell(letter, COL_PRJ[1], F),
                        cell(FIELD_LABELS[li], COL_PRJ[2], F),
                        cell(':', COL_PRJ[3], F),
                        cell(vals[li], COL_PRJ[4], F, FIELD_LABELS[li] === 'Uraian Tugas' ? { heading: HeadingLevel.HEADING_3 } : undefined)
                    ]
                }));
            });
            // Baris kosong pemisah antar proyek dalam satu tahun
            if (gi < group.length - 1) {
                rows.push(new TableRow({
                    children: [
                        cell('', COL_PRJ[0], F, { empty: '' }),
                        cell('', COL_PRJ[1], F, { empty: '' }),
                        cell('', COL_PRJ[2], F, { empty: '' }),
                        cell('', COL_PRJ[3], F, { empty: '' }),
                        cell('', COL_PRJ[4], F, { empty: '' })
                    ]
                }));
            }
        });

        children.push(new Table({
            width: { size: TBL_PRJ_W, type: WidthType.DXA },
            columnWidths: COL_PRJ,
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
    const closingText = (design.closing.numbered ? '9. ' : '') +
        design.closing.prefix + ' : ' + (data.statusKepegawaian || '-');
    children.push(new Paragraph({
        alignment: AlignmentType.BOTH,
        spacing: { before: 160 },
        children: [new TextRun({ text: closingText, font: F, size: BODY })]
    }));

    // Pernyataan (khusus sebagian template)
    if (design.statement) {
        children.push(new Paragraph({
            alignment: AlignmentType.BOTH,
            spacing: { before: 80 },
            children: [new TextRun({ text: design.statement, font: F, size: BODY })]
        }));
    }

    // ---- Blok tanda tangan ----
    const sigLeft = [design.signature.leftHeader, data.namaPerusahaan || '', '', design.signature.leftRole];
    const sigRight = [design.signature.rightHeader, data.namaPersonil || '', data.posisi || ''];

    const sigLeftCell = new TableCell({
        borders: NO_BORDERS,
        width: { size: COL_SIG[0], type: WidthType.DXA },
        children: sigLeft.map((ln, idx) => new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: idx === sigLeft.length - 1 ? 0 : 60 },
            children: [new TextRun({ text: ln, font: F, size: BODY })]
        }))
    });

    // Kolom kanan: header, gambar TTD personil (bila ada), lalu nama & posisi.
    const sigRightChildren = [];
    sigRightChildren.push(new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 60 },
        children: [new TextRun({ text: sigRight[0], font: F, size: BODY })]
    }));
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
    }
    sigRightChildren.push(new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 60 },
        children: [new TextRun({ text: sigRight[1], font: F, size: BODY })]
    }));
    sigRightChildren.push(new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 0 },
        children: [new TextRun({ text: sigRight[2], font: F, size: BODY })]
    }));

    const sigRightCell = new TableCell({
        borders: NO_BORDERS,
        width: { size: COL_SIG[1], type: WidthType.DXA },
        children: sigRightChildren
    });

    children.push(new Paragraph({ spacing: { before: 240 }, children: [] }));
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

    const footerRuns = [];
    if (design.footer && design.footer.text) {
        footerRuns.push(new TextRun({ text: design.footer.text + '\t', font: F, size: 18 }));
    }
    footerRuns.push(new TextRun({ text: 'Halaman ', font: F, size: 18 }));
    footerRuns.push(new TextRun({ children: [PageNumber.CURRENT], font: F, size: 18 }));
    const footer = new Footer({
        children: [new Paragraph({ alignment: design.footer.align, children: footerRuns })]
    });

    const section = {
        properties: {
            page: PAGE,
            titlePage: logoBufs.length > 0
        },
        headers: firstHeader ? { first: firstHeader } : {},
        footers: { default: footer, first: footer },
        children
    };

    const doc = new Document({
        creator: 'SI Arsip',
        title: 'Daftar Riwayat Hidup - ' + (data.namaPersonil || ''),
        sections: [section]
    });

    return Packer.toBuffer(doc);
}

module.exports = { buildMasterCvDocx, resolveDesign, DESIGNS, DEFAULT_DESIGN, loadTandaTanganImage };
