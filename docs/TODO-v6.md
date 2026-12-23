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
