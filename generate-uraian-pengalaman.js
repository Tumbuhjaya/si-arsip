const fs = require('fs');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

// ---------- Pengaturan layout ----------
const CM = 72 / 2.54;                 // 1 cm = 28,3465 pt
const MARGIN = 2.5 * CM;              // margin semua sisi
const PAGE = [595.28, 841.89];        // A4 portrait (pt)
const FONT_SIZE = 8;                  // Disesuaikan agar lebih mirip format asli
const LINE_H = FONT_SIZE * 1.25;
const PAD_X = 3;
const PAD_Y = 2.5;
const LINE_W = 0.5;
const MIN_ROW_H = LINE_H + PAD_Y * 2;
// Lebar kolom A..F mengikuti proporsi file Excel (A=25, B=140, C=10, D=340)
const COL_RATIO = [25, 140, 10, 340];

// ---------- Helper ----------
const fmtNum = (n) => (typeof n === 'number' ? n.toFixed(2).replace('.', ',') : String(n));

function wrapText(text, font, size, maxW) {
  const out = [];
  const cleanText = String(text).replace(/[\r\n\t]/g, ' ').replace(/[^\x00-\xFF]/g, '?');
  for (const para of cleanText.split(/\r?\n/)) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(''); continue; }
    let line = '';
    for (let word of words) {
      while (font.widthOfTextAtSize(word, size) > maxW) {
        let i = 1;
        while (i < word.length && font.widthOfTextAtSize(word.slice(0, i + 1), size) <= maxW) i++;
        if (line) { out.push(line); line = ''; }
        out.push(word.slice(0, i));
        word = word.slice(i);
      }
      if (!word) continue;
      const test = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(test, size) <= maxW) line = test;
      else { out.push(line); line = word; }
    }
    out.push(line);
  }
  return out;
}

// Susunan sel (r = baris, c = kolom, 0-based; r2/c2 untuk merge)
function buildCells(p) {
  const cells = [];
  const add = (r1, c1, r2, c2, text, o = {}) =>
    cells.push({ r1, c1, r2, c2, text: String(text), ...o });
  const center = { align: 'center' };
  let r = 0;

  const simple = (no, label, value) => {
    add(r, 0, r, 0, no, center);
    add(r, 1, r, 1, label);
    add(r, 2, r, 2, ':', center);
    add(r, 3, r, 3, value);
    r++;
  };
  simple('1.', 'Pengguna Jasa', p.penggunaJasa);
  simple('2.', 'Lokasi Proyek', p.lokasi);
  simple('3.', 'Nilai Kontrak', p.nilaiKontrak);
  simple('4.', 'No. Kontrak', p.noKontrak);
  simple('5.', 'Periode', p.periode);

  // 6. Perusahaan utama
  add(r, 0, r + 4, 0, 6, center);
  add(r, 1, r, 1, 'Nama Perusahaan Utama'); add(r, 2, r, 2, ':', center); add(r, 3, r, 3, p.perusahaan); r++;
  add(r, 1, r, 1, 'Alamat'); add(r, 2, r, 2, ':', center); add(r, 3, r, 3, p.alamat); r++;
  add(r, 1, r, 1, 'Negara Asal'); add(r, 2, r, 2, ':', center); add(r, 3, r, 3, p.negara); r++;
  add(r, 1, r + 1, 1, 'Jumlah Tenaga Ahli'); add(r, 2, r + 1, 2, ':', center);
  add(r, 3, r, 3, 'Tenaga Ahli Asing - Orang Bulan'); r++;
  add(r, 3, r, 3, 'Tenaga Ahli Indonesia 3,00 Orang Bulan'); r++;

  // 8. Tenaga ahli yang terlibat
  const n = p.tenagaAhli.length;
  add(r, 0, r + n + 1, 0, 8, center);
  add(r, 1, r, 2, 'Tenaga Ahli yang Terlibat');
  add(r, 3, r, 3, ''); r++;
  add(r, 1, r, 1, 'Posisi', center);
  add(r, 2, r, 2, 'Keahlian', center);
  add(r, 3, r, 3, 'Jumlah Orang Bulan', center); r++;
  for (const t of p.tenagaAhli) {
    add(r, 1, r, 1, t.posisi);
    add(r, 2, r, 2, t.keahlian);
    add(r, 3, r, 3, fmtNum(t.om), center);
    r++;
  }

  // 9. Uraian pekerjaan
  add(r, 0, r, 0, 9, center);
  add(r, 1, r, 3, 'Uraian Pekerjaan :\n' + p.uraian.join('\n'), { border: 'LRTB' }); r++;

  return { cells, rows: r };
}

function drawProject(doc, fonts, p) {
  const page = doc.addPage(PAGE);
  const contentW = PAGE[0] - MARGIN * 2;
  const colW = COL_RATIO.map(r => r * (contentW / COL_RATIO.reduce((a, b) => a + b, 0)));
  const colX = colW.reduce((acc, w, i) => (acc.push(i ? acc[i - 1] + colW[i - 1] : MARGIN), acc), []);
  const black = rgb(0, 0, 0);

  let y = PAGE[1] - MARGIN;

  const drawCentered = (text, bold) => {
    const font = bold ? fonts.bold : fonts.regular;
    for (const line of wrapText(text, font, FONT_SIZE + 2, contentW)) {
      const w = font.widthOfTextAtSize(line, FONT_SIZE + 2);
      page.drawText(line, { x: MARGIN + (contentW - w) / 2, y: y - FONT_SIZE, size: FONT_SIZE + 2, font, color: black });
      y -= LINE_H + 2;
    }
  };
  drawCentered('URAIAN PENGALAMAN KERJA SEJENIS', true);
  drawCentered('10 (SEPULUH) TAHUN TERAKHIR', true);
  y -= LINE_H;
  drawCentered(p.judul, true);
  y -= LINE_H;

  const { cells, rows } = buildCells(p);
  const rowH = Array(rows).fill(MIN_ROW_H);
  
  for (const c of cells) {
    const w = colW.slice(c.c1, c.c2 + 1).reduce((a, b) => a + b, 0) - PAD_X * 2;
    c.lines = wrapText(c.text, fonts.regular, FONT_SIZE, w);
    c.need = c.lines.length * (FONT_SIZE * 1.1) + PAD_Y * 2;
  }
  for (const c of cells) if (c.r1 === c.r2) rowH[c.r1] = Math.max(rowH[c.r1], c.need);

  const rowTop = rowH.reduce((acc, h, i) => (acc.push(i ? acc[i - 1] - rowH[i - 1] : y), acc), []);

  for (const c of cells) {
    const x = colX[c.c1];
    const top = rowTop[c.r1];
    const w = colW.slice(c.c1, c.c2 + 1).reduce((a, b) => a + b, 0);
    const h = rowH.slice(c.r1, c.r2 + 1).reduce((a, b) => a + b, 0);
    const bottom = top - h;

    page.drawRectangle({ x, y: bottom, width: w, height: h, borderColor: black, borderWidth: LINE_W });
    c.lines.forEach((t, i) => {
      const ty = top - PAD_Y - FONT_SIZE - i * (FONT_SIZE * 1.1);
      page.drawText(t, { x: x + PAD_X, y: ty, size: FONT_SIZE, font: fonts.regular, color: black });
    });
  }
}

// Data dummy sesuai kebutuhan user
const projects = [{
    judul: 'DED Optimalisasi Sarana Pengolahan Air Limbah UPTD PAL Kota Semarang',
    penggunaJasa: 'Dinas Cipta Karya Kota Semarang',
    lokasi: 'Kota Semarang, Jawa Tengah',
    nilaiKontrak: 'Rp. 100.000.000,00',
    noKontrak: '001/DED/2026',
    periode: '01 Januari 2026 – 31 Maret 2026',
    perusahaan: 'CV. HRV Planner Consultant',
    alamat: 'Jl. Meranti Barat VIII No. 179 Semarang',
    negara: 'Indonesia',
    omAsing: '-',
    mitra: { nama: '-', asing: '-', indonesia: '-' },
    tenagaAhli: [
      { posisi: 'Team Leader', keahlian: 'Ahli Teknik Sipil', om: 3.0 },
    ],
    uraian: ['1. Melakukan evaluasi kondisi', '2. Melakukan review DED'],
}];

(async () => {
  const doc = await PDFDocument.create();
  const fonts = {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
  };
  for (const p of projects) drawProject(doc, fonts, p);
  fs.writeFileSync('Uraian_Pengalaman.pdf', await doc.save());
  console.log('PDF berhasil dibuat: Uraian_Pengalaman.pdf');
})();
