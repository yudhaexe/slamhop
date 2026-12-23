# v6: daftar permintaan (catatan supaya tidak lupa)

Status: [x] selesai · [~] sebagian · [ ] belum. Diperbarui setiap kali ada perubahan.

## Gameplay
- [x] Naik level / buka chest tidak menghentikan game; kebal 3 dtk, sekali per 12 dtk (`ROLL_PROTECT`, `PROTECT_COOLDOWN`)
- [x] Dodge mengikuti arah tombol W/A/S/D (karakter menghadap arah guling)
- [x] Maks 8 pemain per room
- [x] Boss arena acak sejak boss pertama (tidak pernah sama dua kali berturut-turut); HP dari tier/level, bukan jenis boss (`BOSS_BASE_HP`)
- [~] Pola boss tidak repetitif: boss acak tiap arena + dua variasi (Murka/Kembar/Perisai/Badai) mulai stage 2. Serangan baru per boss belum.
- [x] Air maksimal sedalam betis: tidak berenang, tidak nyangkut (`MAX_WATER_DEPTH`)
- [x] Spitter (musuh penembak):
  - ancang-ancang 0,7 dtk dengan marker merah dan panah di layar ala God of War
  - jarak tembak 13 m (mortir 16 m)
  - maks 2 membidik sekaligus, jeda 0,4 dtk antar tembakan
  - maks 3 + 1/pemain hidup
- [x] Glider: tahan Spasi saat jatuh lebih cepat dari lompatan biasa (jump pad, tebing); bunny hop tidak terganggu (`GLIDE_FALL`)
- [x] Senjata baru: Pisang, bumerang yang meninggalkan kulit licin (musuh melambat + damage); evolusi Tandan Pisang
- [x] Tome baru: Frost (peluang memperlambat), Echo (peluang menembak lagi), Execution (musuh biasa HP rendah langsung mati)
- [~] Alasan menjelajah: Relic cache, yaitu chest gratis di dataran tinggi jauh dari plaza (putih di minimap; `RELIC_CACHES`). Event map lain belum.
- [~] Bikin pemain betah: combo E–SSR, Relic cache, glider, senjata/tome baru. Progres antar-run (unlock) belum.

## Tampilan / UI
- [x] Koin bulat (bukan kotak)
- [x] Pohon tembus pandang saat menghalangi kamera atau terlalu dekat lensa
- [x] Combo memakai rank E–SSR
- [x] Skor dan total kill dipindah ke kanan bawah (bekas tempat combo)
- [x] Emas dibesarkan di samping minimap, pity di bawahnya
- [x] Bug: kursor mouse muncul saat memilih kartu (sekarang tetap terkunci, pilih dengan tombol 1/2/3)
- [x] Preview skill di kiri saat memilih kartu
- [x] Preview senjata di kiri pada menu utama (hover/pilih, termasuk evolusi)
- [x] Menu utama: Play/Create Room/Join/Offline di kanan; tengah hanya nama, senjata, kesulitan, jarak boss
- [x] Versi (v0.6.0) dan patch note di menu utama (kiri bawah)

## Anti-cheat
- [x] Deteksi dimatikan sementara: probe console salah mendeteksi otomasi browser (`anticheat.js` `ENABLED = false`)

## Rilis
- [x] Tes (sim + browser) → commit → push (Cloudflare auto build)

## v0.7.0: map hidup (lihat `DESIGN-v7-map-events.md`)
- [x] Pertanyaan: musuh projektil sniping → sudah dibereskan di v0.6.0 (bidik dulu, jarak 13 m, maks 2 membidik, tidak menembak bareng)
- [x] Map baru: Gurun Pasir, Tundra Salju
- [x] Event acak per map (pertama ~45 dtk, lalu tiap 70–100 dtk, peringatan 3 dtk, durasi 22 dtk, berhenti saat boss siap)
- [x] Hutan: akar penjerat (lingkaran hijau → terikat 1,5 dtk; dodge = lepas)
- [x] Lumpur hisap (rawa, gurun): lambat, lompat pendek, tertarik ke tengah; musuh juga melambat
- [x] Tornado (ngarai, gurun): mengejar pemain, melempar ke atas, menghancurkan musuh
- [x] Badai pasir: kabut pekat + angin; musuh +25%; bertahan = +25 koin
- [x] Badai salju (tundra): tanah licin, musuh melambat
- [x] Hujan emas
- [ ] Belum: efek dorong/ikat pemain dihitung di client (server hanya cek batas posisi), tornado online belum dites multiplayer

## v0.7.1: UI/UX mobile (permintaan setelah v0.7.0)
- [x] Scroll: konten yang meluap tidak bisa di-scroll ke atas lagi → `.screen` pakai `safe center`, panel (kartu, settings, game over) scroll di dalam dirinya
- [x] Mobile: menu HP landscape jadi 2 kolom (setup | play), logo kecil; kartu di kanan atas
- [x] Panel tutorial punya tombol ✕ (sentuh dan mouse)
- [x] Analog kiri saat kartu terbuka: panel pindah ke kanan + hero tidak lagi dibekukan di offline (sisa freeze lama di client)
- [ ] Pop-up pemilihan tome: (pesan terpotong, tanyakan detail)
- [x] Tes di iframe 852×393 (sentuhan sintetis). [ ] Tes di HP Android asli via adb (butuh HP tersambung)

## v0.7.2: balance
- [x] Meteor evolusi terlalu kuat (tinggal berdiri sampai game selesai) → area ×1,8/2,2/2,6 (dulu ×2,5/3,5/5), damage ×3/4/5,5, cooldown ×1,5 (`METEOR_EVO`)
- [x] Timing tembakan senjata dibedakan: cooldown acak ±12% (`FIRE_JITTER`), senjata tidak lagi serentak
- [x] Difficulty: bahaya ×(1 + 0,5 per 10 level rata-rata tim) (`LEVEL_STEP`, `LEVEL_STEP_MULT`)
- [x] Inflasi: harga chest, mesin slot, dan reroll +8% per menit run (`INFLATION_PER_MIN`); reroll pertama per stage tetap gratis
