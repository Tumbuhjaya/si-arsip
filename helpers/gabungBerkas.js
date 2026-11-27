// Gabungkan beberapa berkas personil menjadi satu berkas PDF.
// Hasil: hanya halaman dokumen-dokumennya, sesuai urutan yang diberikan
// (tanpa halaman sampul/daftar isi).
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MARGIN = 50;
const WARNA_TEKS = rgb(0.15, 0.15, 0.15);
const WARNA_SUB = rgb(0.35, 0.35, 0.35);

// Hilangkan karakter yang tidak bisa ditulis font WinAnsi (dipakai pdf-lib).
function bersihkanTeks(value) {
    if (value === null || value === undefined) return '';
    const teks = String(value).replace(/[\r\n\t]+/g, ' ').trim();
    return Array.from(teks).map(ch => {
        const code = ch.codePointAt(0);
        if (code < 32) return ' ';
        if (code > 255) return '?';
        return ch;
    }).join('');
}

// Bagi teks menjadi beberapa baris yang muat dalam lebar tertentu.
function potongBaris(teks, font, ukuran, lebarMaks) {
    const hasil = [];
    let baris = '';
    for (const kata of bersihkanTeks(teks).split(' ')) {
        if (!kata) continue;
        const calon = baris ? baris + ' ' + kata : kata;
        if (font.widthOfTextAtSize(calon, ukuran) <= lebarMaks) {
            baris = calon;
            continue;
        }
        if (baris) {
            hasil.push(baris);
            baris = '';
        }
        if (font.widthOfTextAtSize(kata, ukuran) <= lebarMaks) {
            baris = kata;
            continue;
        }
        // Kata tunggal lebih lebar dari kolom: potong per karakter.
        let potongan = '';
        for (const ch of kata) {
            if (font.widthOfTextAtSize(potongan + ch, ukuran) <= lebarMaks) {
                potongan += ch;
            } else {
                hasil.push(potongan);
                potongan = ch;
            }
        }
        baris = potongan;
    }
    if (baris) hasil.push(baris);
    return hasil;
}

// Sisipkan gambar ke halaman A4 dengan ukuran proporsional.
function tambahHalamanGambar(doc, gambar) {
    const maksW = A4_WIDTH - 2 * MARGIN;
    const maksH = A4_HEIGHT - 2 * MARGIN;
    const skala = Math.min(maksW / gambar.width, maksH / gambar.height, 1);
    const lebar = gambar.width * skala;
    const tinggi = gambar.height * skala;
    const page = doc.addPage([A4_WIDTH, A4_HEIGHT]);
    page.drawImage(gambar, {
        x: (A4_WIDTH - lebar) / 2,
        y: (A4_HEIGHT - tinggi) / 2,
        width: lebar,
        height: tinggi
    });
}

// Halaman keterangan untuk berkas yang tidak bisa digabungkan (mis. .doc/.docx)
// atau berkas yang gagal dibaca.
function tambahHalamanKeterangan(doc, font, fontBold, item, catatan) {
    const page = doc.addPage([A4_WIDTH, A4_HEIGHT]);
    let y = A4_HEIGHT - MARGIN - 20;
    page.drawText('BERKAS TIDAK DAPAT DIGABUNGKAN', { x: MARGIN, y, size: 14, font: fontBold, color: WARNA_TEKS });
    y -= 26;
    const baris = [
        ['Kategori', item.kategori],
        ['Judul', item.judul],
        ['Nama berkas', item.namaBerkas],
        ['Keterangan', catatan]
    ];
    for (const [label, value] of baris) {
        page.drawText(label + ':', { x: MARGIN, y, size: 10, font: fontBold, color: WARNA_SUB });
        y -= 14;
        for (const bagian of potongBaris(value, font, 10, A4_WIDTH - 2 * MARGIN)) {
            page.drawText(bagian, { x: MARGIN, y, size: 10, font, color: WARNA_TEKS });
            y -= 13;
        }
        y -= 6;
    }
}

// Susun PDF gabungan.
// daftar: [{ kategori, judul, namaBerkas, path }]
async function gabungBerkasPdf({ daftar }) {
    const items = Array.isArray(daftar) ? daftar : [];
    const body = await PDFDocument.create();
    const font = await body.embedFont(StandardFonts.Helvetica);
    const fontBold = await body.embedFont(StandardFonts.HelveticaBold);
    const entries = [];

    // Pre-check files existence asynchronously
    const checks = await Promise.all(items.map(async (item) => {
        const filePath = item.path;
        if (!filePath) return { exists: false };
        try {
            await fsp.access(filePath);
            return { exists: true };
        } catch {
            return { exists: false };
        }
    }));

    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const kategori = bersihkanTeks(item.kategori || '-');
        const judul = bersihkanTeks(item.judul || '-');
        const namaBerkas = bersihkanTeks(item.namaBerkas || '-');
        const filePath = item.path;
        const ekst = path.extname(filePath || '').toLowerCase();
        let status = 'ok';
        let catatan = '';

        if (!filePath || !checks[i].exists) {
            status = 'hilang';
            catatan = 'Berkas tidak ditemukan di server';
        } else {
            try {
                if (ekst === '.pdf') {
                    const buf = await fsp.readFile(filePath);
                    const sumber = await PDFDocument.load(buf, { ignoreEncryption: true });
                    const halaman = await body.copyPages(sumber, sumber.getPageIndices());
                    halaman.forEach(h => body.addPage(h));
                } else if (ekst === '.jpg' || ekst === '.jpeg') {
                    const buf = await fsp.readFile(filePath);
                    const gambar = await body.embedJpg(buf);
                    tambahHalamanGambar(body, gambar);
                } else if (ekst === '.png') {
                    const buf = await fsp.readFile(filePath);
                    const gambar = await body.embedPng(buf);
                    tambahHalamanGambar(body, gambar);
                } else {
                    status = 'tidak-bisa';
                    catatan = 'Format ' + (ekst || 'tidak dikenal').toUpperCase() +
                        ' tidak dapat digabungkan ke PDF. Buka berkas asli untuk melihat isinya.';
                    tambahHalamanKeterangan(body, font, fontBold, { kategori, judul, namaBerkas }, catatan);
                }
            } catch (err) {
                status = 'gagal';
                catatan = 'Berkas gagal dibaca: ' + err.message;
                tambahHalamanKeterangan(body, font, fontBold, { kategori, judul, namaBerkas }, catatan);
            }
        }

        entries.push({
            kategori,
            judul,
            namaBerkas,
            status,
            catatan
        });
        if (status !== 'ok') {
            console.warn('Gabung berkas: ' + kategori + ' - ' + namaBerkas + ' (' + status + ') ' + catatan);
        }
    }

    // Tanpa halaman sampul: PDF hanya berisi halaman dokumennya.
    if (entries.length === 0) {
        const kosong = await PDFDocument.create();
        const fontKosong = await kosong.embedFont(StandardFonts.Helvetica);
        const pageKosong = kosong.addPage([A4_WIDTH, A4_HEIGHT]);
        pageKosong.drawText('Tidak ada berkas yang dapat digabungkan.', {
            x: MARGIN,
            y: A4_HEIGHT / 2,
            size: 12,
            font: fontKosong,
            color: WARNA_SUB
        });
        return kosong.save();
    }

    return body.save();
}

module.exports = { gabungBerkasPdf };
