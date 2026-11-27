/**
 * helpers/cvDocxTemplate.js
 *
 * Render template Word (.docx) memakai docxtemplater.
 * Dipakai sebagai jalur alternatif bila perusahaan mengunggah template
 * docxtemplater sendiri (berisi tag {namaPersonil}, loop {#items}...{/items}, dll).
 * Bila tidak ada template, generator lama (cvMasterDocx) tetap dipakai.
 */

const fs = require('fs');
const PizZip = require('pizzip');
const Docxtemplater = require('docxtemplater');

/**
 * Susun data yang disuntik ke template.
 * - Tag datar : {namaPersonil}, {posisi}, {namaPerusahaan}, {tempatTanggalLahir},
 *                {pendidikan}, {pendidikanNonformal}, {statusKepegawaian}
 * - Loop      : {#items} ... {/items} berisi
 *                {tahun}, {namaProyek}, {lokasiProyek}, {penggunaJasa},
 *                {namaPerusahaanProyek}, {uraianTugas}, {waktuPelaksanaan},
 *                {posisiPenugasan}, {statusKepegawaianProyek}, {suratReferensi}
 *              di dalam loop juga tersedia {#uraianLines}...{/uraianLines}
 *                berisi {text} (untuk bullet/numbering manual via template)
 */
function buildTemplateData({ data, identity, companyName }) {
    const items = (data.items || []).map((it, idx) => {
        const lines = Array.isArray(it.uraianTugas)
            ? it.uraianTugas
            : String(it.uraianTugas || '').split(/\r?\n/);
        const uraianLines = lines
            .map(l => (typeof l === 'object' && l !== null ? String(l.text || '') : String(l)))
            .filter(t => t !== '')
            .map(t => ({ text: t }));
        return {
            nomor: (idx + 1),
            tahun: it.tahun || '',
            namaProyek: it.namaProyek || '',
            lokasiProyek: it.lokasiProyek || '',
            penggunaJasa: it.penggunaJasa || '',
            namaPerusahaanProyek: it.namaPerusahaan || '',
            uraianTugas: uraianLines.map(l => l.text).join('\n'),
            waktuPelaksanaan: it.waktuPelaksanaan || '',
            posisiPenugasan: it.posisiPenugasan || '',
            statusKepegawaianProyek: it.statusKepegawaian || '',
            suratReferensi: it.suratReferensi || '',
            uraianLines: uraianLines
        };
    });

    return {
        namaPersonil: data.namaPersonil || '',
        posisi: data.posisi || '',
        namaPerusahaan: companyName || '',
        tempatTanggalLahir: identity.tempatTanggalLahir || '',
        pendidikan: identity.pendidikan || '',
        pendidikanNonformal: identity.pendidikanNonformal || '',
        statusKepegawaian: data.statusKepegawaian || '',
        items: items
    };
}

/**
 * Render file template .docx dengan data → Buffer dokumen hasil.
 * @param {string} templatePath path absolut file template
 * @param {object} tplData hasil buildTemplateData
 * @returns {Buffer}
 */
function renderDocxTemplate(templatePath, tplData) {
    const content = fs.readFileSync(templatePath, 'binary');
    const zip = new PizZip(content);
    const doc = new Docxtemplater(zip, {
        paragraphLoop: true,
        linebreaks: true,
        delimiters: { start: '{', end: '}' },
        // Tag yang tidak dikenal / kosong dirender sebagai string kosong,
        // bukan "undefined", supaya template tetap rapi.
        nullGetter: () => ''
    });
    doc.render(tplData);
    return doc.getZip().generate({ type: 'nodebuffer' });
}

module.exports = { buildTemplateData, renderDocxTemplate };
