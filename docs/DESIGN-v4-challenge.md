# SLAMHOP v4: tantangan, variasi musuh, dan "juice" gacha

Status: **diimplementasi** (A, B, C). Urutan A → B → C; chest terlihat dengan harga beda; Hardcore tanpa revive. Semua angka default ada di `config.rs` / `content.js` supaya bisa disetel tanpa mengubah logika.

## 0. Kenapa sekarang gampang (diagnosis)

- Kekuatan musuh = `(1 + menit_stage × 0,06) × 1,25^stage`, dibatasi cap dari level pemain.
- Masalahnya ada di **menit stage**, yang di-reset tiap stage. Pemain level 36 di stage 2 menit 3 hanya bertemu musuh **×1,47**, padahal cap membolehkan sampai ×6,5. Musuh tidak pernah mengejar kekuatan pemain, jadi berdiri diam pun menang.
- Kurva XP sudah dinamis: level 10 butuh 93 XP, level 36 butuh 510, level 50 butuh 805. Masalahnya bukan XP, tapi musuh yang tidak ikut naik.

## 1. Kesulitan dan jam run

- **Jam tidak di-reset.** HUD atas menampilkan waktu total run. Kekuatan musuh memakai waktu run, bukan waktu stage. Jam boss tetap per stage (default **5 menit**, bisa diubah di menu).
- **Lantai level:** kekuatan musuh minimal `lantai × cap(level tim)`, supaya pemain yang naik level cepat tetap dikejar.
- **Pilihan kesulitan di menu**, dikirim bersama Start seperti jarak boss:

| | Easy | Normal | Hard | Hardcore |
|---|---|---|---|---|
| HP musuh | ×1 | ×1,6 | ×2,4 | ×3,2 |
| Damage musuh | ×1 | ×1,4 | ×1,9 | ×2,5 |
| Spawn | ×1 | ×1,3 | ×1,6 | ×1,9 |
| Naik per menit (run) | 0,06 | 0,12 | 0,18 | 0,25 |
| Lantai level | 0 | 0,45 | 0,6 | 0,75 |
| Musuh proyektil mulai | menit 8 | menit 5 | menit 3 | menit 1 |
| Lain-lain | sama dengan sekarang | | elite +50% | **tanpa revive**: tumbang = keluar sampai run selesai, skor ×3 |

- Easy = setelan sekarang (sesuai permintaan).
- **Kriteria lolos (balance bot):** di Normal ke atas, bot yang **hanya berdiri diam** harus tumbang sebelum boss pertama. Bot yang kiting tetap bisa mengalahkan boss 1 (Normal ≥ 80% seed, Hard ≥ 50%, Hardcore ≥ 20%).

## 2. Musuh proyektil dan penanda serangan (ala God of War)

- Spitter dan musuh baru **Archer** menembakkan proyektil server-authoritative, mulai dari menit run sesuai tabel di atas.
- **Penanda:**
  - lingkaran merah di tanah di titik jatuh proyektil;
  - panah di tepi layar untuk serangan dari luar pandangan, merah = berat, kuning = ringan;
  - ikon kecil di atas pemain tepat sebelum kena.
- **Efek di client sendiri:** cam shake, flash, dan suara dipicu langsung oleh client saat proyektil musuh menyentuh tubuh lokal, tanpa menunggu server. Damage tetap diputuskan server.
- Dodge (Caps Lock / F) memberi i-frame terhadap proyektil.

## 3. Mini-boss dan boss baru

- **Mini-boss:** versi kecil boss (skala 0,5, HP 25%, sebagian serangan). Muncul di tengah jam boss (contoh menit 2:30 dari 5:00) dan sebagai hasil "SSR" gerombolan. Dropnya chest Emas.
- **Boss baru keluarga golem** (model blocky baru):

| Boss | Gaya serangan |
|---|---|
| Magma Golem | jejak api, hujan meteor, ledakan saat HP 50% |
| Crystal Golem | duri kristal jarak jauh, memantulkan proyektil saat perisai aktif |
| Iron Colossus | serudukan, gelombang kejut berlapis, armor tebal di punggung |
| Bone Golem | tombak tulang, memanggil kerangka, bangkit sekali dengan HP 30% |

- **Variasi boss:** tiap kemunculan dapat satu afiks acak dari Murka (lebih cepat), Kembar (dua boss, HP masing-masing 60%), Berlapis (perisai yang harus dipecah), dan Badai (hazard arena lebih sering). Afiks tampil di banner boss.

## 4. Gerombolan acak dengan reel gacha

- Saat gerombolan dipanggil, reel gacha (dipakai ulang dari chest) berputar 1,5 detik lalu berhenti di jenis monster dan tingkat **E / D / C / B / A / S / SS / SSR**.
- Tingkat menentukan jumlah, porsi elite, dan isi. SS = ada mini-boss, SSR = 2 mini-boss.
- Hadiah naik sesuai tingkat: koin dan peluang chest.

## 5. Chest bertingkat dan lebih sering

| Chest | Peluang muncul | Harga | Lantai kartu | Luck |
|---|---|---|---|---|
| Kayu | 60% | ×1 | Common | +0,6 |
| Perak | 25% | ×1,5 | Rare | +0,8 |
| Emas | 12% | ×2,5 | Epic | +1,0 |
| Pelangi | 3% | ×4 | Legendary | +1,5 |

- Tingkat chest **terlihat** di map (warna), harga beda. Peluang tetap jomplang.
- Isi chest: 1–3 kartu (acak, kebanyakan 1–2). Lantai tingkat chest berlaku untuk **satu kartu saja**; sisanya kocok biasa. Contoh: Pelangi berisi 3 kartu = 1 Legendary + 2 kartu acak.
- Chest awal per stage 8 → 14; muncul ulang tiap 10–20 dtk → 6–12 dtk.
- **Animasi buka chest dibuat lebih "nagih":**
  - tutup bergetar makin cepat, cahaya warna tingkat bocor dari celah;
  - "fake-out": sesekali warna naik satu tingkat di detik terakhir, hanya kalau hasilnya memang tingkat itu;
  - ledakan cahaya warna rarity, lalu kartu dibalik satu-satu.
- **Jackpot dapat dari mana** (dijelaskan di menu "Cara main"):
  - **Chest berbayar:** 3% per buka, dapat kartu Legendary + koin 3× harga chest.
  - **Mesin slot:** tiga angka 7 (peluang 0,0027%), dapat Legendary + koin 10× biaya putaran.

## 6. Evolusi skill

- Senjata di level maksimal (7) memunculkan kartu **Evolusi I → II → III**. Di kartu itu pemain memilih **Evolusi** atau **Tetap**. Tetap = kartu diganti stat murni senjata itu (+10% damage).
- Tiap senjata punya satu jalur evolusi. Tiap tingkat memperkuat bentuk barunya:

| Senjata | Evolusi |
|---|---|
| Meteor | satu meteor raksasa, area ×2,5 / ×3,5 / ×5 |
| Bolt Wand | satu bolt tembus lebar yang membelah saat kena |
| Orbit Blades | pisau memutar jauh lalu kembali seperti badai |
| Shock Aura | aura menyusut lalu meledak berkala |
| Boomerang Axe | kapak raksasa yang memantul antar musuh |
| Chain Spark | petir yang bercabang ×2 tiap lompatan |
| Nova | nova ganda bertingkat |
| Saw | gergaji tinggal di tanah sebagai jebakan |
| Thunder Stomp | slam memanggil 3 petir |
| Ember | jejak api permanen di belakang pemain |
| Shards | badai serpihan mengelilingi target |
| Darts | rentetan panah pelacak |
| Spore | jamur yang meledak berantai |

## 7. Juice dan tampilan

- **Combo besar di kanan bawah** ala Dynasty Warriors: angka besar miring dengan outline, "KILL" kecil di bawahnya, pengali koin, dan bar waktu. Ukuran dan warna naik per tier.
- **Milestone kill:** tiap kelipatan 100 kill muncul efek, dan tiap 1000 kill efeknya lebih besar (flash layar, partikel, suara).

  | Kill | 100 | 200 | 300 | 500 | 700 | 1000 | 2000 | 5000 |
  |---|---|---|---|---|---|---|---|---|
  | Tingkat | E | D | C | B | A | S | SS | SSR |
  | Warna | abu | hijau | biru | ungu | merah | emas | pelangi | pelangi berkilau |

- **Popup transparan:** semua popup (banner, prompt, kartu, slot, peta, tutorial) memakai latar semi-transparan. Pengaturan "Transparansi popup" 0–80%, default 35%.

## 8. Latensi

- **Sekarang:**
  - Gerak sendiri diprediksi client, jadi 0 ms.
  - Hasil dari server (damage, kill, pickup) baru terlihat setelah ping + sampai 50 ms (tick 20 Hz) + interpolasi.
- **Rencana:**
  - Tampilkan ping (ms) di samping FPS.
  - Naikkan tick server 20 → 30 Hz. Ukur dulu biaya CPU Durable Object.
  - Efek lokal instan: proyektil musuh mengenai diri sendiri, pickup koin dan XP (angka naik dulu, dikoreksi server), dan bunyi kill senjata sendiri.
  - Event dikirim tanpa menunggu snapshot penuh.
- Diukur dengan ping nyata ke `wrangler dev`, plus simulasi lag 100/200 ms di browser.

## 9. Urutan kerja (tiap fase: tes sim, balance bot, cek browser)

1. **Fase A, tantangan:** jam run, kesulitan Easy–Hardcore, proyektil musuh + penanda, latensi.
2. **Fase B, juice:** chest bertingkat + animasi, gerombolan gacha, combo kanan bawah, milestone E–SSR, popup transparan.
3. **Fase C, konten:** mini-boss, 4 golem baru + afiks boss, evolusi 13 senjata.

## 10. Hasil implementasi

- **Kesulitan**: Easy / Normal / Hard / Hardcore di menu; jam run tidak di-reset antar stage; Hardcore tanpa revive, skor ×3.
- **Proyektil**: Spitter melempar mortir (Normal+); panah ancaman di layar untuk ludahan, mortir dan laser; cam shake tetap di client masing-masing.
- **Mini-boss**: Prism Sentinel di tengah jam boss (4 laser satu map, ditandai dulu, lompat untuk menghindar). Versi mini boss (boss + `elite`) muncul di gerombolan SSR: HP ×0,25, ukuran ½, drop chest Emas, tidak mengakhiri arena.
- **Boss baru**: Magma Golem (mortir), Crystal Golem (cincin kristal), Iron Colossus (seruduk + gelombang ganda), Bone Golem (tombak tulang, pasukan, bangkit sekali di 30%). Urutan arena: Golem, Magma, Queen, Crystal, Warden, Colossus, Treant, Bone.
- **Variasi boss** (acak per arena, tampil di banner): Murka (lebih cepat), Kembar (dua boss 60% HP, arena selesai saat keduanya mati), Berlapis (perisai 30% HP), Badai (mortir ke semua pemain).
- **Gerombolan**: reel E…SSR 1,5 detik sebelum muncul; rank menaikkan jumlah dan elite; SS/SSR membawa mini-boss; dibersihkan = koin semua pemain + chest gratis.
- **Chest**: Kayu / Perak / Emas / Pelangi dengan harga ×1 / ×1,5 / ×2,5 / ×4, sinar warna di atas chest, warna di minimap; 1–3 kartu, lantai rarity hanya untuk 1 kartu; animasi buka (getar makin cepat, cahaya naik rarity sampai rarity asli, ledakan, kartu dibalik).
- **Evolusi senjata**: setelah Lv 7, kartu Evolusi (3×) selalu berpasangan dengan kartu Tetap (+10% damage). Contoh Meteor → Meteor Tunggal (1 meteor, area ×2,5 / ×3,5 / ×5).
- **Juice**: combo besar di kanan bawah ala musou; rank kill E…SSR tiap 100 kill (1000 lebih besar); pengaturan Transparansi popup 0–80% (default 35%).
- **Latensi**: tick server 30 Hz, ping tampil di samping FPS.

### Balance bot (Normal, 5 seed)

| Bot | 1 pemain | 2 pemain | 4 pemain |
|---|---|---|---|
| Diam | mati 23–138 dtk | mati ≤ 37 dtk | - |
| Kiting (menang boss 1) | 4/5 | 0/5 | 1/5 |

Bot tim bergerak bergerombol dan tidak melompati laser, jadi co-op bot lebih sering kalah. Angka sengaja tidak diturunkan: pemain manusia bermain lebih baik daripada bot.
