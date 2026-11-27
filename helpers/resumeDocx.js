const {
    Document, Packer, Paragraph, TextRun,
    AlignmentType, Table, TableRow, TableCell,
    WidthType, ShadingType, BorderStyle
} = require('docx');

// Margin & border bantuan agar tampilan dokumen rapi
const CELL_BORDER = {
    top: { style: BorderStyle.SINGLE, size: 1, color: '999999' },
    bottom: { style: BorderStyle.SINGLE, size: 1, color: '999999' },
    left: { style: BorderStyle.SINGLE, size: 1, color: '999999' },
    right: { style: BorderStyle.SINGLE, size: 1, color: '999999' }
};

const TABLE_WIDTH = { size: 100, type: WidthType.PERCENTAGE };

function headerCell(text, widthPct, headerFill) {
    return new TableCell({
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: headerFill },
        borders: CELL_BORDER,
        width: widthPct ? { size: widthPct, type: WidthType.PERCENTAGE } : undefined,
        children: [new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ text: text, bold: true })]
        })]
    });
}

function bodyCell(text, opts) {
    opts = opts || {};
    return new TableCell({
        borders: CELL_BORDER,
        width: opts.widthPct ? { size: opts.widthPct, type: WidthType.PERCENTAGE } : undefined,
        children: [new Paragraph({
            alignment: opts.align || AlignmentType.LEFT,
            children: [new TextRun({ text: text == null ? '' : String(text), bold: false })]
        })]
    });
}

function infoRow(label, value, headerFill) {
    return new TableRow({
        children: [
            new TableCell({
                borders: CELL_BORDER,
                shading: { type: ShadingType.CLEAR, color: 'auto', fill: headerFill },
                width: { size: 35, type: WidthType.PERCENTAGE },
                children: [new Paragraph({ children: [new TextRun({ text: label, bold: true })] })]
            }),
            new TableCell({
                borders: CELL_BORDER,
                width: { size: 65, type: WidthType.PERCENTAGE },
                children: [new Paragraph({ children: [new TextRun({ text: value || '-' })] })]
            })
        ]
    });
}

/**
 * Buat dokumen .docx berisi resume personil.
 * @param {object} data
 *   namaPersonil, namaPekerjaan, namaPerusahaan, namaDinas, posisi,
 *   items: [{ no, nama, dinas, posisi, periode, keterangan }],
 *   totalLamaKerja (string, mis. "2 Tahun 3 Bulan 5 Hari")
 * @param {string} templateName - one of: corporate, creative, technology, academic, minimalis
 * @returns {Promise<Buffer>}
 */
async function buildResumeDocx(data, templateName = 'corporate') {
    // Define styles for each template
    const templateStyles = {
        corporate: { headerFill: 'DCE6F1', titleFont: 'Times New Roman', nameFont: 'Times New Roman' },
        creative: { headerFill: 'E2F0D9', titleFont: 'Calibri', nameFont: 'Calibri' },
        technology: { headerFill: 'D9E2F3', titleFont: 'Consolas', nameFont: 'Consolas' },
        academic: { headerFill: 'F9D9E2', titleFont: 'Georgia', nameFont: 'Georgia' },
        minimalis: { headerFill: 'E2E2E2', titleFont: 'Arial', nameFont: 'Arial' }
    };
    const style = templateStyles[templateName] || templateStyles.corporate;

    const children = [];

    // Judul
    children.push(new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 120 },
        children: [new TextRun({ text: 'DAFTAR RIWAYAT HIDUP', bold: true, size: 34, font: style.titleFont })]
    }));
    children.push(new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 300 },
        children: [new TextRun({ text: data.namaPersonil || '', bold: true, size: 28, font: style.nameFont })]
    }));

    // Informasi CV
    children.push(new Paragraph({
        spacing: { before: 120, after: 120 },
        children: [new TextRun({ text: 'INFORMASI CV', bold: true, size: 24, font: style.titleFont })]
    }));
    children.push(new Table({
        width: TABLE_WIDTH,
        rows: [
            infoRow('Nama Pekerjaan', data.namaPekerjaan, style.headerFill),
            infoRow('Perusahaan', data.namaPerusahaan, style.headerFill),
            infoRow('Dinas', data.namaDinas, style.headerFill),
            infoRow('Posisi Personil', data.posisi, style.headerFill),
            infoRow('Tempat/Tanggal Lahir', data.tempatTanggalLahir, style.headerFill),
            infoRow('Pendidikan', data.pendidikan, style.headerFill),
            infoRow('Pendidikan Nonformal', data.pendidikanNonformal, style.headerFill)
        ]
    }));

    // Resume pekerjaan
    children.push(new Paragraph({
        spacing: { before: 240, after: 120 },
        children: [new TextRun({ text: 'RESUME PEKERJAAN', bold: true, size: 24, font: style.titleFont })]
    }));

    if (data.items && data.items.length > 0) {
        const headerRow = new TableRow({
            tableHeader: true,
            children: [
                headerCell('No', 6, style.headerFill),
                headerCell('Nama Pekerjaan', 30, style.headerFill),
                headerCell('Dinas', 20, style.headerFill),
                headerCell('Posisi', 16, style.headerFill),
                headerCell('Periode', 20, style.headerFill),
                headerCell('Ket.', 8, style.headerFill)
            ]
        });
        const bodyRows = data.items.map(item =>
            new TableRow({
                children: [
                    bodyCell(item.no, { align: AlignmentType.CENTER, widthPct: 6 }),
                    bodyCell(item.nama, { widthPct: 30 }),
                    bodyCell(item.dinas, { widthPct: 20 }),
                    bodyCell(item.posisi, { widthPct: 16 }),
                    bodyCell(item.periode, { widthPct: 20 }),
                    bodyCell(item.keterangan, { align: AlignmentType.CENTER, widthPct: 8 })
                ]
            })
        );
        children.push(new Table({ width: TABLE_WIDTH, rows: [headerRow, ...bodyRows] }));
    } else {
        children.push(new Paragraph({
            children: [new TextRun({ text: 'Belum ada pekerjaan yang dipilih pada resume.', italics: true })]
        }));
    }

    // Total lama kerja
    if (data.totalLamaKerja) {
        children.push(new Paragraph({
            spacing: { before: 240 },
            children: [new TextRun({ text: 'TOTAL LAMA KERJA: ', bold: true, size: 24, font: style.titleFont }),
                       new TextRun({ text: data.totalLamaKerja, size: 24, font: style.nameFont })]
        }));
    }

    const doc = new Document({
        creator: 'SI Arsip',
        title: 'Resume - ' + (data.namaPersonil || ''),
        sections: [{ children: children }]
    });

    return Packer.toBuffer(doc);
}

module.exports = { buildResumeDocx };