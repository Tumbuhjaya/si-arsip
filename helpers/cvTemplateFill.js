/**
 * helpers/cvTemplateFill.js
 *
 * Mengisi data personil ke dalam template Word (.docx) yang diunggah di Master CV.
 * Berbeda dengan docxtemplater (yang butuh tag {..}), helper ini MEMPERTAHANKAN
 * layout asli template (tabel identitas, blok per-TAHUN, tabel per-proyek, tanda tangan)
 * lalu mengganti nilai-nilainya berdasarkan LABEL yang sudah ada di template:
 *
 *   - "Posisi Yang Diusulkan", "Nama Perusahaan", "Nama Personil",
 *     "Tempat / Tanggal Lahir", "Pendidikan", "Pendidikan Non Formal"
 *   - per proyek: "Nama Proyek", "Lokasi Proyek", "Pengguna Jasa", "Nama Perusahaan",
 *     "Uraian Tugas", "Waktu Pelaksanaan", "Posisi Penugasan",
 *     "Status Kepegawaian pada Perusahaan", "Surat Referensi dari Pengguna Jasa"
 *   - baris penutup "Status kepegawaian pada perusahaan ini : ..."
 *   - blok tanda tangan (nama perusahaan & nama personil)
 *
 * Tabel proyek dikloning sesuai jumlah proyek personil, dan heading "TAHUN ..."
 * dibuat ulang per tahun, sehingga jumlah proyek tidak terbatas pada contoh template.
 */

const fs = require('fs');
const PizZip = require('pizzip');

// ---- util XML ----
function esc(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function stripText(frag) {
    return (frag.match(/<w:t[^>]*>([^<]*)<\/w:t>/g) || [])
        .map(s => s.replace(/<[^>]+>/g, ''))
        .join('');
}

function tokenize(body) {
    const re = /<w:tbl>[\s\S]*?<\/w:tbl>|<w:p\b[^>]*\/>|<w:p\b[^>]*>[\s\S]*?<\/w:p>|<w:sectPr\b[^>]*\/>|<w:sectPr\b[^>]*>[\s\S]*?<\/w:sectPr>/g;
    const out = [];
    let m;
    while ((m = re.exec(body)) !== null) out.push(m[0]);
    return out;
}

function splitRows(tbl) {
    return tbl.match(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g) || [];
}

function splitCells(tr) {
    return tr.match(/<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/g) || [];
}

function normLabel(s) {
    return stripText(s).replace(/\s+/g, ' ').trim().toLowerCase();
}

function toLines(value) {
    if (Array.isArray(value)) {
        return value.map(v => (v && typeof v === 'object' ? String(v.text || '') : String(v == null ? '' : v)));
    }
    return String(value == null ? '' : value).split(/\r?\n/);
}

/** Ganti seluruh isi sel, mempertahankan properti sel/run/paragraf. */
function setCellLines(tc, lines) {
    const open = (tc.match(/<w:tc\b[^>]*>/) || ['<w:tc>'])[0];
    const tcPr = (tc.match(/<w:tcPr>[\s\S]*?<\/w:tcPr>/) || [''])[0];
    const rPr = (tc.match(/<w:rPr>[\s\S]*?<\/w:rPr>/) || [''])[0];
    const pPr = (tc.match(/<w:pPr>[\s\S]*?<\/w:pPr>/) || [''])[0];
    const arr = (Array.isArray(lines) ? lines : [lines]).map(l => String(l == null ? '' : l));
    if (arr.length === 0) arr.push('');
    const paras = arr.map(line =>
        `<w:p>${pPr}<w:r>${rPr}<w:t xml:space="preserve">${esc(line)}</w:t></w:r></w:p>`
    ).join('');
    return `${open}${tcPr}${paras}</w:tc>`;
}

/** Ganti teks sebuah paragraf (pertahankan gaya paragraf & run). */
function setParaText(pXml, text) {
    const open = (pXml.match(/<w:p\b[^>]*>/) || ['<w:p>'])[0];
    const pPr = (pXml.match(/<w:pPr>[\s\S]*?<\/w:pPr>/) || [''])[0];
    const rPr = (pXml.match(/<w:rPr>[\s\S]*?<\/w:rPr>/) || [''])[0];
    return `${open}${pPr}<w:r>${rPr}<w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`;
}

/**
 * Terapkan vertical merge pada sel (kolom nomor proyek 8.x).
 * mode: 'restart' (baris pertama) | 'continue' (baris berikutnya).
 * vMerge disisipkan sesuai urutan skema OOXML (setelah tcW/gridSpan/hMerge).
 */
function withVMerge(tc, mode) {
    const mergeTag = mode === 'restart' ? '<w:vMerge w:val="restart"/>' : '<w:vMerge/>';
    const open = (tc.match(/<w:tc\b[^>]*>/) || ['<w:tc>'])[0];
    const tcPr = (tc.match(/<w:tcPr>[\s\S]*?<\/w:tcPr>/) || [''])[0];
    const stripped = tcPr.replace(/<w:vMerge\b[^>]*\/>/g, '');
    if (!stripped) {
        return tc.replace(open, open + `<w:tcPr>${mergeTag}</w:tcPr>`);
    }
    let pos = -1;
    ['tcW', 'gridSpan', 'hMerge'].forEach(tag => {
        const re = new RegExp('<w:' + tag + '\\b[^>]*/>', 'g');
        let m;
        while ((m = re.exec(stripped)) !== null) pos = Math.max(pos, m.index + m[0].length);
    });
    const at = pos >= 0 ? pos : stripped.indexOf('>') + 1;
    const newTcPr = stripped.slice(0, at) + mergeTag + stripped.slice(at);
    return tc.replace(tcPr, newTcPr);
}

// ---- peta label -> field ----
const IDENT_LABELS = {
    'posisi yang diusulkan': 'posisi',
    'nama perusahaan': 'namaPerusahaan',
    'nama personil': 'namaPersonil',
    'tempat / tanggal lahir': 'tempatTanggalLahir',
    'tempat/tanggal lahir': 'tempatTanggalLahir',
    'tempat tanggal lahir': 'tempatTanggalLahir',
    'pendidikan': 'pendidikan',
    'pendidikan non formal': 'pendidikanNonformal'
};

const PRJ_LABELS = {
    'nama proyek': 'namaProyek',
    'lokasi proyek': 'lokasiProyek',
    'pengguna jasa': 'penggunaJasa',
    'nama perusahaan': 'namaPerusahaan',
    'uraian tugas': 'uraianTugas',
    'waktu pelaksanaan': 'waktuPelaksanaan',
    'posisi penugasan': 'posisiPenugasan',
    'status kepegawaian pada perusahaan': 'statusKepegawaian',
    'surat referensi dari pengguna jasa': 'suratReferensi'
};

/** Isi tabel identitas (baris [nomor, label, ':', nilai]). */
function fillIdentityTable(tbl, vals) {
    let out = tbl;
    splitRows(tbl).forEach(row => {
        const cells = splitCells(row);
        if (cells.length < 3) return;
        const key = IDENT_LABELS[normLabel(cells[1])];
        if (!key || vals[key] === undefined || vals[key] === null) return;
        const vIdx = cells.length - 1;
        const newCell = setCellLines(cells[vIdx], toLines(vals[key]));
        out = out.replace(row, row.replace(cells[vIdx], newCell));
    });
    return out;
}

/** Isi tabel proyek (baris [nomor, huruf, label, ':', nilai]). */
function fillProjectTable(tbl, item, projectNumber) {
    const rows = splitRows(tbl);
    let out = tbl;
    rows.forEach((row, ri) => {
        let newRow = row;
        const cells = splitCells(row);
        if (cells.length < 3) return;

        // Isi nilai berdasarkan label
        let labelIdx = -1;
        for (let i = 0; i < cells.length; i++) {
            if (PRJ_LABELS[normLabel(cells[i])]) { labelIdx = i; break; }
        }
        if (labelIdx >= 0) {
            const key = PRJ_LABELS[normLabel(cells[labelIdx])];
            let vIdx = labelIdx + 1;
            if (vIdx < cells.length && stripText(cells[vIdx]).trim() === ':') vIdx = labelIdx + 2;
            if (vIdx >= cells.length) vIdx = cells.length - 1;
            newRow = newRow.replace(cells[vIdx], setCellLines(cells[vIdx], toLines(item[key])));
        }

        // Nomor proyek (8.1, 8.2, ...) di kolom pertama, di-merge vertikal seluruh baris.
        // Hanya bila template memang punya kolom nomor (yakni kolom huruf a..i bukan kolom 0).
        const letterIdx = cells.findIndex(c => /^[a-z]\.$/i.test(stripText(c).trim()));
        if (letterIdx > 0) {
            const first = cells[0];
            const merged = (ri === 0)
                ? withVMerge(setCellLines(first, [projectNumber ? String(projectNumber) : '']), 'restart')
                : withVMerge(setCellLines(first, ['']), 'continue');
            newRow = newRow.replace(first, merged);
        }

        out = out.replace(row, newRow);
    });
    return out;
}

/** Isi blok tanda tangan (nama perusahaan + nama personil). */
function fillSignature(tbl, data) {
    const rows = splitRows(tbl);
    if (rows.length === 0) return tbl;
    const row = rows[0];
    const cells = splitCells(row);
    let newRow = row;
    cells.forEach((c, ci) => {
        const paras = c.match(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g) || [];
        const nonEmpty = paras.map((p, i) => ({ i, t: stripText(p).trim() })).filter(x => x.t !== '');
        let newCell = c;
        if (ci === 0) {
            // urutan baris: [ "Mengetahui,", <perusahaan>, <personil>, <jabatan> ]
            if (nonEmpty.length >= 4) {
                newCell = newCell.replace(paras[nonEmpty[1].i], setParaText(paras[nonEmpty[1].i], data.namaPerusahaan || ''));
                const idxPersonil = nonEmpty[nonEmpty.length - 2].i;
                newCell = newCell.replace(paras[idxPersonil], setParaText(paras[idxPersonil], data.namaPersonil || ''));
            } else if (nonEmpty.length === 3) {
                newCell = newCell.replace(paras[nonEmpty[1].i], setParaText(paras[nonEmpty[1].i], data.namaPersonil || ''));
            }
        } else {
            // [ "Yang Membuat Pernyataan", <personil> ]
            if (nonEmpty.length >= 2) {
                const idxPersonil = nonEmpty[nonEmpty.length - 1].i;
                newCell = newCell.replace(paras[idxPersonil], setParaText(paras[idxPersonil], data.namaPersonil || ''));
            }
        }
        if (newCell !== c) newRow = newRow.replace(c, newCell);
    });
    return tbl.replace(row, newRow);
}

/**
 * Isi template .docx dengan data personil.
 * @param {string} templatePath path absolut file template
 * @param {object} data { namaPerusahaan, posisi, namaPersonil, tempatTanggalLahir,
 *                        pendidikan, pendidikanNonformal, statusKepegawaian, items: [...] }
 * @returns {Buffer}
 */
function fillTemplateDocx(templatePath, data) {
    const zip = new PizZip(fs.readFileSync(templatePath));
    const xml = zip.file('word/document.xml').asText();
    const bodyStart = xml.indexOf('<w:body>') + '<w:body>'.length;
    const bodyEnd = xml.lastIndexOf('</w:body>');
    if (bodyStart < 0 || bodyEnd < 0) throw new Error('Struktur document.xml tidak dikenali');
    const pre = xml.slice(0, bodyStart);
    const body = xml.slice(bodyStart, bodyEnd);
    const post = xml.slice(bodyEnd);
    const blocks = tokenize(body);

    // Kelompokkan item per tahun (berurutan)
    const items = Array.isArray(data.items) ? data.items.filter(Boolean) : [];
    const groups = [];
    items.forEach(it => {
        const th = it.tahun || '-';
        const last = groups[groups.length - 1];
        if (last && last.tahun === th) last.items.push(it);
        else groups.push({ tahun: th, items: [it] });
    });

    // Identifikasi blok penting
    let idIdx = -1, firstYear = -1, prjIdx = -1, sigIdx = -1, closeIdx = -1;
    blocks.forEach((b, i) => {
        if (b.startsWith('<w:tbl')) {
            const rows = splitRows(b);
            const hasIdent = rows.some(r => {
                const c = splitCells(r);
                return c.length >= 2 && IDENT_LABELS[normLabel(c[1])];
            });
            const hasPrj = rows.some(r => {
                const c = splitCells(r);
                return c.length >= 3 && PRJ_LABELS[normLabel(c[2])];
            });
            if (hasIdent && idIdx < 0) idIdx = i;
            else if (hasPrj && prjIdx < 0) prjIdx = i;
            if (b.indexOf('Yang Membuat Pernyataan') >= 0 && sigIdx < 0) sigIdx = i;
        } else if (b.startsWith('<w:p')) {
            const t = stripText(b).trim();
            if (/^TAHUN\b/i.test(t) && firstYear < 0) firstYear = i;
            if (/status kepegawaian pada perusahaan ini/i.test(t) && closeIdx < 0) closeIdx = i;
        }
    });

    if (idIdx < 0 || firstYear < 0 || prjIdx < 0) {
        throw new Error('Template tidak memiliki struktur Daftar Riwayat Hidup yang dikenali');
    }

    const yearProto = blocks[firstYear];
    const gapP = (blocks[firstYear + 1] && blocks[firstYear + 1].startsWith('<w:p')) ? blocks[firstYear + 1] : '';
    const prjProto = blocks[prjIdx];
    const prjGapP = (blocks[prjIdx + 1] && blocks[prjIdx + 1].startsWith('<w:p')) ? blocks[prjIdx + 1] : '';

    const out = [];

    // Bagian kepala (judul + tabel identitas)
    blocks.slice(0, firstYear).forEach((b, i) => {
        if (i === idIdx) {
            out.push(fillIdentityTable(b, {
                posisi: data.posisi,
                namaPerusahaan: data.namaPerusahaan,
                namaPersonil: data.namaPersonil,
                tempatTanggalLahir: data.tempatTanggalLahir,
                pendidikan: data.pendidikan,
                pendidikanNonformal: data.pendidikanNonformal
            }));
        } else {
            out.push(b);
        }
    });

    // Bagian pengalaman kerja (kloning tabel proyek per item)
    let projectNo = 0;
    groups.forEach(g => {
        out.push(setParaText(yearProto, 'TAHUN ' + g.tahun));
        if (gapP) out.push(gapP);
        g.items.forEach(it => {
            projectNo += 1;
            out.push(fillProjectTable(prjProto, it, '8.' + projectNo));
            if (prjGapP) out.push(prjGapP);
        });
    });

    // Bagian penutup: status kepegawaian + pernyataan + tanda tangan
    const tail = closeIdx >= 0 ? closeIdx : (sigIdx >= 0 ? sigIdx : blocks.length);
    blocks.slice(tail).forEach((b, i) => {
        const absIdx = tail + i;
        if (absIdx === closeIdx) {
            const orig = stripText(b).trim();
            const prefix = orig.includes(':') ? orig.slice(0, orig.lastIndexOf(':')).trim() : orig;
            out.push(setParaText(b, prefix + ' : ' + (data.statusKepegawaian || '-')));
        } else if (absIdx === sigIdx) {
            out.push(fillSignature(b, data));
        } else {
            out.push(b);
        }
    });

    zip.file('word/document.xml', pre + out.join('') + post);
    return zip.generate({ type: 'nodebuffer' });
}

module.exports = { fillTemplateDocx };
