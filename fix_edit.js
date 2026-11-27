const fs = require('fs');
const path = 'c:\\laragon\\www\\siarsip\\views\\pages\\pekerjaan\\form.ejs';
let content = fs.readFileSync(path, 'utf8');

const oldCode = `if (editingPersonilRow) {
            // MODE EDIT: perbarui baris yang sedang diedit
            var $row = editingPersonilRow;
            var nama = '';
            for (var i = 0; i < PERSONIL_LIST.length; i++) {
                if (String(PERSONIL_LIST[i].id) === String(personilId)) { nama = PERSONIL_LIST[i].nama; break; }
            }
            $row.find('input[name="personil_id[]"]').val(personilId);
            $row.find('input[name="personil_posisi[]"]').val(posisi);
            $row.find('input[name="personil_keterangan[]"]').val(keterangan);
            $row.find('.personil-nama-text').text(nama || '—');
            $row.find('.personil-posisi-text').text(posisi || '-');
            if (hasFile) {
                // File baru: ganti badge keterangan menjadi tombol download (blob) di kolom Keterangan
                var url = URL.createObjectURL(fileInput.files[0]);
                var $cell = $row.find('input[name="personil_keterangan[]"]').closest('td');
                $cell.find('a[href^="/pekerjaan/download-personil"]').remove();
                $cell.find('.custom-file').remove();
                $cell.find('.personil-keterangan-badge').replaceWith(
                    '<a href="' + url + '" download="' + fileName.replace(/"/g, '"') + '" class="btn btn-xs ' + ktBtnCls + ' personil-keterangan-badge" title="Download"><i class="fas fa-download"></i> ' + ktLabel + '</a>'
                );
                $cell.append($ref.hide());
                $row.find('input[name="personil_referensi_marker[]"]').val('1');
            } else {
                // Perbarui label & warna badge keterangan (atau tombol download yang sudah ada)
                var $ktEl = $row.find('.personil-keterangan-badge');
                if ($ktEl.is('a')) {
                    $ktEl.removeClass('btn-info btn-warning btn-secondary').addClass(ktBtnCls).html('<i class="fas fa-download"></i> ' + ktLabel);
                } else {
                    $ktEl.text(ktLabel);
                }
            }
            editingPersonilRow = null;
        } else {`;

const newCode = `if (editingPersonilRow) {
            // MODE EDIT: perbarui baris yang sedang diedit
            var $row = editingPersonilRow;
            var nama = '';
            for (var i = 0; i < PERSONIL_LIST.length; i++) {
                if (String(PERSONIL_LIST[i].id) === String(personilId)) { nama = PERSONIL_LIST[i].nama; break; }
            }
            $row.find('input[name="personil_id[]"]').val(personilId);
            $row.find('input[name="personil_posisi[]"]').val(posisi);
            $row.find('input[name="personil_keterangan[]"]').val(keterangan);
            $row.find('.personil-nama-text').text(nama || '—');
            $row.find('.personil-posisi-text').text(posisi || '-');

            var $cell = $row.find('input[name="personil_keterangan[]"]').closest('td');
            var $existingRef = $row.find('input[name="personil_referensi_existing[]"]');
            var referensiRemove = $('#personilBaruReferensiRemove').val() === '1';

            if (hasFile) {
                // File baru: ganti badge keterangan menjadi tombol download (blob) di kolom Keterangan
                var url = URL.createObjectURL(fileInput.files[0]);
                $cell.find('a[href^="/pekerjaan/download-personil"]').remove();
                $cell.find('.custom-file').remove();
                $cell.find('.personil-keterangan-badge').replaceWith(
                    '<a href="' + url + '" download="' + fileName.replace(/"/g, '"') + '" class="btn btn-xs ' + ktBtnCls + ' personil-keterangan-badge" title="Download"><i class="fas fa-download"></i> ' + ktLabel + '</a>'
                );
                $cell.append($ref.hide());
                $row.find('input[name="personil_referensi_marker[]"]').val('1');
                $existingRef.val(fileName);
            } else if (referensiRemove) {
                // User klik hapus referensi: hapus badge/download dan kosongkan referensi
                $cell.find('a[href^="/pekerjaan/download-personil"]').remove();
                $cell.find('.custom-file').remove();
                $cell.find('.personil-keterangan-badge').replaceWith('<span class="personil-keterangan-badge">' + ktLabel + '</span>');
                $row.find('input[name="personil_referensi_marker[]"]').val('0');
                $existingRef.val('');
            } else {
                // Perbarui label & warna badge keterangan (atau tombol download yang sudah ada)
                var $ktEl = $row.find('.personil-keterangan-badge');
                if ($ktEl.is('a')) {
                    $ktEl.removeClass('btn-info btn-warning btn-secondary').addClass(ktBtnCls).html('<i class="fas fa-download"></i> ' + ktLabel);
                } else {
                    $ktEl.text(ktLabel);
                }
            }
            editingPersonilRow = null;
        } else {`;

if (content.includes(oldCode)) {
    content = content.replace(oldCode, newCode);
    fs.writeFileSync(path, content, 'utf8');
    console.log('Replacement successful!');
} else {
    console.log('Old code not found');
    // Debug: show first 200 chars of the relevant section
    const idx = content.indexOf('if (editingPersonilRow)');
    if (idx !== -1) {
        console.log('Found at index:', idx);
        console.log('Content around:', content.substring(idx, idx + 500));
    }
}