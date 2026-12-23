# SLAMHOP v5: mouse, anti-cheat "Penjaga Kepiting", bahasa EN/ID

Status: **disetujui**. Keputusan:
- Mouse: kursor terkunci (pointer lock). Dodge mengikuti arah WASD, atau arah kamera jika tidak ada tombol arah.
- DevTools terbuka: peringatan **10 detik** untuk menutupnya (online dan solo). Online: setelah itu cheater keluar dari room dan dihukum di layarnya sendiri; pemain lain lanjut.
- Injeksi script atau edit apa pun pada objek game: langsung dihukum, tanpa peringatan.

## 1. Guard tombol berbahaya (sudah dikerjakan)

Saat run berjalan:
- **Ctrl + huruf**: `preventDefault`, jadi Ctrl+R/S/D/F/H tidak memicu browser.
- **Alt**: `preventDefault` di keydown dan keyup. Di Windows, melepas Alt memindahkan fokus ke menu browser dan input berhenti.
- **Ctrl + scroll**: halaman tidak di-zoom.
- **Klik kanan**: menu konteks browser tidak muncul. Ini juga dibutuhkan untuk dodge.
- **Spasi**: sudah dicegah agar halaman tidak scroll.
- **Layar penuh**: keyboard lock kini juga menahan Ctrl, Alt, T dan N, sehingga Ctrl+W, Ctrl+T dan Ctrl+N tertahan.

Batasan: **di luar layar penuh**, browser tidak mengizinkan halaman memblokir Ctrl+W, Ctrl+T, Ctrl+N dan Alt+Tab. Untuk Ctrl+W hanya ada dialog "yakin keluar?". Ctrl+Spasi (ganti bahasa input) dan Alt+Spasi diproses OS sebelum browser.

## 2. Mouse

- Klik kiri = slide/jongkok, sama seperti C/Ctrl. Ditahan = tetap slide.
- Klik kanan = dodge (lihat pilihan arah di bawah).
- Kamera digerakkan mouse. Sensitivitas dan "balik sumbu Y" ada di pengaturan.
- Keyboard tetap jalan seperti sekarang. Layar sentuh tidak berubah.

## 3. Anti-cheat: Penjaga Kepiting

**Deteksi** (hanya di build produksi; localhost dan `npm run dev` tidak terdeteksi, supaya pengembangan tetap jalan):
- DevTools terbuka: selisih ukuran jendela dan trik getter di console. Ini heuristik, jadi bisa salah, misalnya zoom browser atau DevTools di jendela terpisah.
- Injeksi script: `window.slamhop` dan helper `cheat_*` tidak ada di produksi. Jika ada yang memanggil fungsi game dari luar, atau mengubah objek game, itu dianggap cheat.
- Catatan jujur: semua deteksi di sisi client bisa diakali orang yang niat. Di mode online, server tetap yang menentukan nilai sebenarnya. Fitur ini efek jera yang lucu, bukan keamanan.

**Hukuman** (di client si cheater saja):
1. Semua musuh mati, jam boss berhenti.
2. Kepiting voxel oranye raksasa turun dari langit lalu menghantam tanah: shockwave besar dan kamera berguncang.
3. HP-nya tak terbatas (bar ∞). Ia menyerang dengan skill yang selalu diberi marker merah terang: sapuan capit (lane), hujan gelembung (ring di bawah kaki), dan gelombang lingkaran beruntun.
   - Bisa dihindari, tapi sulit: jeda marker pendek dan pola makin rapat.
   - Setiap kena = mati seketika, tanpa revive.
4. Setelah mati: layar "Don't cheat, please." lalu kembali ke menu. Skor tidak dikirim ke leaderboard.

Model kepiting dibuat **orisinal** (voxel oranye dengan capit besar), bukan salinan logo resmi Claude/Anthropic.

## 4. Bahasa EN/ID

- Default mengikuti bahasa perangkat (`navigator.language`): `id*` → Indonesia, selain itu English.
- Ada pilihan bahasa di pengaturan, disimpan di localStorage.
- Semua teks UI (menu, HUD, kartu, banner, tutorial, pengaturan) pindah ke tabel `i18n.js`.
- Nama senjata dan boss tetap dalam bahasa Inggris.

## 5. Hasil implementasi

- **Guard tombol**: Alt, Ctrl+huruf, Ctrl+scroll dan klik kanan diblokir selama run. Keyboard lock layar penuh juga menahan Ctrl, Alt, T dan N.
- **Esc / keluar**: Esc (atau lepas kursor) membuka pengaturan. Tombol "Keluar ke menu" butuh 2 klik dan disembunyikan saat sedang dihukum.
- **Mouse**: klik layar = kursor terkunci. Mouse memutar kamera (sensitivitas dan balik Y ada di pengaturan), klik kiri ditahan = slide, klik kanan = dodge. Kursor dilepas otomatis saat kartu, peta atau pengaturan terbuka.
- **Marker boss**: semua serangan boss dan mini-boss punya telegraf merah terang (`H_MARK`):
  - Lane seruduk (Warden, Colossus): arah dikunci saat wind-up, jadi marker = jalur seruduk.
  - Fan (Queen, Bone) dan bintang (Crystal): boss berhenti 0,7 detik lalu menembak persis di garis marker.
  - Ring shockwave (Golem, Magma).
  - Mortir, laser dan akar sudah punya penanda sendiri.
- **Kepiting**: model voxel orisinal (kind 18).
  - Boss arena ke-9 dan versi mini di gerombolan SSR. Pola: sapuan capit, hujan gelembung, ombak, semburan.
  - Penjaga (anti-cheat): ukuran ×3, HP ∞, setiap serangan membunuh. Jatuh dari langit 2 detik dengan marker ring lalu shockwave 3 lapis. Jam berhenti, musuh lain hilang, tanpa revive.
- **Anti-cheat** (`anticheat.js`, aktif hanya di build produksi, bukan localhost):
  - DevTools terbuka: probe console dan celah jendela satu sisi (zoom browser tidak memicu). Peringatan 10 detik sebelum hukuman.
  - Tamper, langsung dihukum: method `Game` diganti, `cheat_*` dipanggil, `window.slamhop` muncul, fungsi native (rAF, `performance.now`, `Date.now`, timer, `WebSocket.send`) diganti, atau ada `<script>` disuntik (script ekstensi browser dikecualikan).
  - Online: cheater keluar dari room dan dihukum di run lokal.
- **Kesulitan game −25%**: hp, dmg, spawn, per_min dan floor tiap preset ×0,75. Boss dan mini-boss tetap seperti v4.
- **Kartu upgrade**: pindah ke bawah tengah (di atas HP), lebih ringkas; prompt dan angka kecepatan disembunyikan selama memilih.
- **Bahasa**: `i18n.js`, default mengikuti perangkat (id → Indonesia, lainnya English), pilihan di pengaturan (memuat ulang halaman).
