# SLAMHOP v2 — Spec & System Design (diimplementasikan; lihat §6 untuk penyimpangan dari draft)

Basis: v1 di [`DESIGN.md`](DESIGN.md) dan riset di [`RESEARCH.md`](RESEARCH.md).
Keputusan pengguna (2026-12-22):
- **Gaya:** semua blocky.
- **Boss:** tiap 5 level; semua pemain berkumpul di tengah, diteleport ke arena boss, lalu diteleport ke map acak baru.
- **Skill:** slot terbuka bertahap sesuai level.
- **XP:** gem milik pemain yang mengambilnya.

Prinsip: **semua angka di config**, semua acak memakai **seed** (server dan client menghasilkan map yang sama), dan **batas keras** untuk semua yang bisa menumpuk (musuh, partikel, pickup, multiplier).

## 1. Spec

### 1.1 Loop permainan
```
Lobby → Stage 1 (map acak) ──[jam stage habis (default 5:00): panggilan boss]──
      → hitung mundur 10 dtk → semua pemain diteleport → Arena Boss
      → boss mati: 1 chest hadiah gratis per pemain (keluar arena menunggu chest dibuka, maks 30 dtk)
      → Stage 2 (map acak baru, lebih sulit, jam mulai dari 0) → …
Endless. Game over = semua pemain tumbang (di stage maupun arena).
```
- **Pemicu boss: waktu, bukan level.** Jarak boss dipilih di menu ("Boss muncul tiap": 3/5/7/10/15 menit, default 5) dan dikirim bersama pesan Start; server membatasi 60–1800 dtk (`BOSS_AFTER`, `BOSS_AFTER_RANGE`, `BOSS_TELEPORT_DELAY` = 10 dtk di `config.rs`). Level tetap per pemain. Gate berbasis level rata-rata bisa dimainkan (satu pemain farming, satu menyeret rata-rata) dan zona aman altar bisa di-camp; jam stage sama untuk semua dan tempo run bisa ditebak.
- **Teleport otomatis** setelah hitung mundur: tidak perlu berdiri di altar, jadi tidak ada lagi ward altar (sumber abuse) maupun overtime. Altar tetap ada sebagai penanda; beam-nya menyala selama hitung mundur. Pemain tumbang ikut diteleport dan tetap bisa di-revive di arena.
- **Makin lama makin ganas:** di dalam stage, multiplier musuh naik dengan waktu (dibatasi cap level/stage).
- **Arena boss:** map tersendiri (bundar, ±40 m) dengan pilar penutup dan hazard. Boss memanggil minion terbatas. Chest hanya muncul setelah boss mati (hadiah).

### 1.2 Map acak (per stage, dari seed)
| Fitur | Detail |
|---|---|
| Ukuran | radius 58 → **110 m** (±3.6× luas) |
| Terrain | Noise berlapis (fBm) dengan **teras/plateau** (high ground) yang dihubungkan **ramp**. Lembah = low ground. Bentuk tepi bukan lingkaran sempurna |
| Air | Danau dan sungai di bawah `WATER_LEVEL`. Di dalam air: gerak 0.65×, tidak bisa slide, lompat lebih rendah. Musuh darat juga melambat (sebagian musuh bisa berenang cepat) |
| Pohon | 150–400 pohon blocky (batang + tajuk kotak bertingkat), bergoyang kena angin. Batang punya tabrakan (Jolt + sim), tajuk tidak |
| Batu, reruntuhan | Blok tabrakan untuk tempat berlindung, sebagian bisa dipanjat untuk high ground |
| Jump pad | 3–6 per map; melontarkan pemain ke plateau atau melintasi lembah |
| Biome | Dipilih acak per stage: **Hutan** (pohon rapat, sungai), **Ngarai** (plateau tinggi, jembatan, sedikit air), **Rawa** (banyak air dangkal, kabut). Palet warna dan campuran musuh berbeda |
| Chest | Muncul **acak** di titik valid (tidak di air, tidak terlalu dekat pemain). **Hilang setelah dibuka**, lalu muncul chest baru di tempat acak lain setelah 20–40 dtk. Jumlah aktif = 4 + 2·(pemain−1) |
| Shrine | Charge Shrine (stat), **Challenge Shrine** (wave elite → chest gratis), **Greed Shrine** (+kesulitan stage ini, +emas dan luck), Air Mancur (heal, sekali pakai) |

### 1.3 Progres per pemain
- **XP, level, emas: milik sendiri.**
  - Gem dan koin jadi milik pemain yang mengambilnya. Magnet per pemain.
  - Kurva XP per pemain: `xp_needed(l) = 5 + 6·(l−1) + (l−1)^1.6`.
- **Level up = 1 kartu 3 pilihan** (Luck menambah peluang pilihan ke-4). **Chest = 1 kartu** dengan peluang rarity lebih tinggi.
- **Semua diacak:**
  - Isi kartu dari pool senjata, tome dan stat.
  - Rarity di-roll per kartu (bobot ala Megabonk, digeser Luck).
  - Besar bonus per rarity diacak dalam rentang.
  - Fitur "Reroll" (1 gratis per stage, berikutnya bayar emas).
- **Slot terbuka per level** (tabel di config):

| Level | Slot senjata | Slot tome |
|---|---|---|
| 1 | 2 | 2 |
| 5 | 3 | 2 |
| 10 | 3 | 3 |
| 15 | 4 | 3 |
| 20 | 4 | 4 |

- **Level maks tiap skill** = `min(7, 1 + level_pemain/3)` untuk senjata dan `min(10, 1 + level_pemain/2)` untuk tome. Kartu yang melewati batas tidak ditawarkan.
- **Harga chest per pemain:** `15 · 1.25^dibuka · stageCostMult`.

### 1.4 Konten tambahan (semua orisinal)
- **Senjata baru (3), total 9:**
  - Slide Saw: lingkaran gergaji yang hanya aktif saat slide, sinergi gerak.
  - Thunder Stomp: slam lebih besar, menyambar petir.
  - Ember Trail: jejak api di belakang pemain saat lari cepat.
- **Tome baru (3), total 15:** Jump (lompat lebih tinggi), Slide (boost slide lebih besar), Gold (emas lebih banyak).
- **Musuh baru (3), total 8:**
  - Leaper: melompat ke high ground mengejar pemain.
  - Wisp: terbang, mengabaikan air dan tebing.
  - Shieldbearer: tahan damage dari depan.
- **Boss:** 3 boss lama dibuat ulang blocky dengan pola serangan per fase (HP 50%: pola baru). Ditambah 1 boss rotasi baru (Treant di biome hutan).
- **Elite dengan afiks acak:** Cepat, Lapis Baja, Meledak saat mati, Regen, Pemanggil.

### 1.5 Skala musuh (model RoR2, sub-linear, dibatasi)
```
n            = jumlah pemain
playerFactor = 1 + 0.3·(n−1)
coeff        = (playerFactor + menit_di_stage · 0.06 · n^0.2) · 1.25^stage · greedMult
cap          = 1.6 + 0.12·levelRataRata + 0.6·stage            // multiplier MAKS
mult         = min(coeff, cap)
HP musuh     = HP_dasar · mult^1.15
Damage musuh = Damage_dasar · (1 + 0.6·(mult−1))
```
- **Batas multiplier** mengikat kekuatan musuh pada kekuatan pemain (level rata-rata) dan stage. Ini syarat "makin susah tapi tetap bisa dikalahkan".
- **Jumlah musuh:**
  - `alive_cap = min(70 + 45·(n−1) + 10·stage, 300)` dan `spawn_rate ∝ playerFactor`.
  - Setelah cap tercapai, kesulitan naik lewat elite dan HP, bukan jumlah.
- **Boss:** `HP = HP_dasar · (0.6 + 0.4·n) · 1.35^tier · (1 + 0.08·levelRataRata)`.
- **Jumlah boss dibatasi:** 1 boss per arena. Mulai tier 3 ditambah 1 mini-boss pengawal (maks 2 sekaligus). Minion panggilan boss maks 12.
- **Setelah batas jumlah tercapai, musuh dibuat makin keras, bukan makin banyak:**

| Pengeras | Naik dengan | Batas |
|---|---|---|
| HP | `mult^1.15` | ikut `cap` |
| Damage | `1 + 0.6·(mult−1)` | ikut `cap` |
| Armor (kurangi damage) | `+3%` per stage | maks 40% |
| Peluang elite (HP 3×, damage 1.5×, 1–2 afiks acak) | waktu + stage | maks 35% |
| Kecepatan | `+4%` per stage | maks +30% (supaya tetap bisa dikejar/dihindari) |

  Contoh hitung:
  - 1 pemain, stage 1, menit 5, level 8: mult 1.3, HP musuh ±1.35×.
  - 4 pemain, stage 3, menit 5, level rata-rata 20: mult 3.6, HP ±4.4×, damage ±2.5×, armor 9%.

### 1.6 Gaya visual blocky dan animasi
- Semua model dari balok bersudut tumpul (Sculta `box | bevel`).
- **Bagian tubuh terpisah** (kepala, badan, lengan ×2, kaki ×2) dengan titik pivot di sendi (`pivot()` Sculta → node glTF).
- **State machine animasi pemain** (procedural, blend 0.1–0.15 dtk):

| State | Pose |
|---|---|
| idle | napas |
| run | ayun lengan dan kaki sesuai kecepatan |
| **slide** | transisi: badan miring ke belakang, satu kaki depan lurus, tangan menahan, plus debu |
| **jump** | lutut ditekuk, tangan naik |
| fall | tangan terbuka |
| **land** | squash 0.1 dtk; makin keras jatuhnya makin dalam |
| swim | gaya renang |
| downed | rebah, tangan terangkat |

- **Musuh blocky** dengan animasi jalan sederhana per bagian (tetap instanced: 1 InstancedMesh per bagian per jenis).
- **Look toon:** `MeshToonMaterial` dengan gradient 3 tingkat, outline hanya untuk pemain dan boss.

### 1.7 Efek ("juice")
- **Post-processing** (pmndrs/postprocessing, satu `EffectPass`):
  - Bloom selektif untuk emissive, proyektil dan crit.
  - SMAA.
  - Vignette.
  - Chromatic aberration berdenyut saat terluka.
  - ShockWave saat slam dan boss.
- **Partikel** (three.quarks, pooled, maks 3000 partikel hidup):
  - Percikan hit dan crit.
  - Ledakan Bomber.
  - Trail slash Axe dan Orbit.
  - Debu slide, cipratan air dan mendarat.
  - Ledakan level-up.
  - Pancaran chest.
  - Kolom cahaya teleport.
  - Petir berupa garis tebal dengan bloom.
- **Kamera:**
  - Shake berbasis trauma (`trauma²` dengan noise halus, termasuk roll). Pemicu: terluka, slam, boss, ledakan dekat, mendarat keras.
  - FOV kick saat slide.
  - Dip berpegas saat mendarat.
  - Roll kecil saat strafe.
  - Hit-stop 40 ms untuk crit besar dan kill boss.
  - Opsi "Guncangan: Normal / Kurang / Mati".
- **Musuh:** flash putih saat terkena, knockback dengan squash, mati dengan dissolve dan serpihan Jolt (sudah ada).
- **Air:** shader toon (gelombang vertex dan buih di tepi). **Pohon:** goyang angin di vertex shader.
- **Kualitas otomatis:** Low / Med / High. Turun otomatis kalau fps < 45 selama 3 dtk: matikan bloom, kurangi partikel, setengah resolusi.

## 2. Arsitektur (perubahan dari v1)

```
crates/sim
  mapgen.rs    seed + biome → heightfield (grid 2D), air, pohon, batu, ramp, jump pad, titik spawn
  arena.rs     menjadi query ke Map aktif (height, gradient, collide, water_depth)
  director.rs  coeff/cap, spawn, elite affix, overtime
  progress.rs  XP/level/slot/kartu per pemain, roll rarity
  world.rs     fase: Lobby | Stage{n} | BossArena{tier} | Teleport{t}; per-pemain gem/koin
  net.rs       Welcome + MapInfo{seed, biome, stage}; snapshot dengan interest radius
crates/client  + map info ke JS (heightfield sebagai Float32Array, daftar pohon dan batu, air)
web/src
  physics.js   Jolt heightfield + collider pohon/batu dibangun ulang tiap ganti map
  world3d.js   terrain, air, pohon instanced, props (dipisah dari render.js)
  anim.js      state machine pose blocky
  fx.js        postprocessing + three.quarks + trauma camera + hit-stop + quality
```
- **Map sebagai data, bukan fungsi tetap.** Heightfield grid 256×256 (sel ±0.9 m, ±256 KB f32), dibuat dari seed di sim. Server dan client membuatnya sendiri dari seed yang sama, jadi tidak ada map yang dikirim lewat jaringan.
- **Interest management:** snapshot hanya berisi musuh, pickup dan proyektil dalam radius 55 m dari pemain penerima. Bandwidth tetap ±< 40 KB/s per pemain meskipun map 3.6× lebih luas.
- **Spatial grid** diperbesar mengikuti ukuran map (sel 3 m, ±75×75). Memori dialokasikan sekali.
- **Pool tetap**, tidak ada alokasi per frame: musuh ≤ 300, proyektil ≤ 400, pickup ≤ 400 (gem tertua digabung saat penuh), partikel ≤ 3000, debris ≤ 160.

### ADR baru
| # | Keputusan | Alasan |
|---|---|---|
| 8 | Map dibuat dari seed di Rust, tidak dikirim | Deterministik, 0 bandwidth, tes bisa memakai map yang sama |
| 9 | Boss di map terpisah (arena), stage berganti setelah boss | Sesuai permintaan; memberi ritme lapangan → klimaks → map baru |
| 10 | Kesulitan model RoR2 + **cap tergantung level rata-rata dan stage** | Makin sulit tapi tidak lepas dari kekuatan pemain → tetap bisa dikalahkan |
| 11 | Progres per pemain, gem milik pengambil | Pilihan pengguna; insentif bergerak |
| 12 | postprocessing + three.quarks (2 dependency) | Efek kelas atas dengan 1 pass gabungan dan partikel ter-batch; MIT/Zlib |
| 13 | Animasi procedural per bagian (bukan skeletal) | Sculta tidak membuat rig; gaya blocky cocok dengan animasi bagian kaku |
| 14 | Kualitas grafis adaptif | Jaminan tidak lag di GPU terintegrasi |

### Error matrix (tambahan)
| Kejadian | Penanganan |
|---|---|
| Pemain putus saat altar charging | Dihitung dari pemain yang masih terhubung |
| Pemain bergabung saat arena boss | Masuk sebagai penonton sampai stage berikutnya, lalu muncul dengan level 1 + bonus level = rata-rata tim ÷ 2 |
| Semua tumbang di arena | Game over, skor tersimpan |
| Map gen gagal memenuhi syarat (misal tengah di air) | Seed+1 hingga 8× lalu fallback ke template aman; tes memeriksa 1000 seed |
| fps rendah | Kualitas turun otomatis, diberi tahu di HUD |
| Library efek gagal dimuat | Game jalan tanpa post-processing |

## 3. Kriteria balance (diuji bot headless)
- Bot 1 pemain mengalahkan boss stage 1 di ≥ 80% seed. Bot 4 pemain mencapai stage 3 di ≥ 60% seed.
- Median run bot berakhir antara stage 3 dan 6. Tidak ada run yang abadi: jam boss per stage dan cap memastikan run berakhir sebelum ±45 menit.
- Waktu membunuh musuh biasa (TTK) tetap di rentang 0.3–2 dtk pada build rata-rata di setiap stage.
- Performa: 300 musuh, 4 pemain, efek High: ≤ 8 ms CPU/frame; draw call ≤ 180.

## 4. Tiket (urutan kerja)
1. **sim/mapgen:** heightfield seed + biome, air, pohon, batu, ramp, jump pad, titik valid, dan test 1000 seed.
2. **sim:** arena → Map, collide pohon dan batu, air di movement, jump pad.
3. **sim:** progres per pemain (XP, emas, level, slot, batas skill, kartu dari chest, reroll) + test.
4. **sim:** fase stage, altar dan arena boss, teleport, map baru; director baru (coeff, cap, overtime, elite afiks, greed/challenge shrine) + test.
5. **sim:** konten baru (3 senjata, 3 tome, 3 musuh, boss ber-fase) + bot balance diperbarui sampai kriteria §3 lolos.
6. **net:** MapInfo, interest radius, field per pemain; leaderboard + stage tercapai.
7. **aset Sculta blocky:** pemain dan 8 musuh (bagian dengan pivot), 4 boss, pohon ×3 biome, batu, props, altar, chest.
8. **web:** world3d (terrain, air shader, pohon instanced bergoyang), Jolt map dinamis.
9. **web:** anim.js (state machine pose pemain dan musuh).
10. **web:** fx.js (postprocessing, quarks, trauma camera, hit-stop, kualitas adaptif); HUD per pemain (slot terkunci, altar, overtime, panah tujuan).
11. Uji 2–4 browser, perbarui README dan DESIGN.

Perkiraan: ini perombakan besar (±2–3× kode v1). Dikerjakan berurutan per tiket; tiap tiket diuji sebelum lanjut.

## 5. Handover
Setelah selesai, `README.md` diperbarui: konfigurasi map (`crates/sim/src/config.rs` bagian MapGen), tabel slot, rumus kesulitan, cara menjalankan bot balance per stage, dan cara mengatur kualitas grafis.

## 6. Hasil implementasi dan penyimpangan dari draft

Semua tiket §4 selesai. Angka di bawah adalah nilai akhir di `config.rs`, setelah dikalibrasi dengan bot balance.

| Topik | Draft | Akhir | Alasan |
|---|---|---|---|
| Skala HP per pemain | `0.3·(n−1)` | `PLAYER_FACTOR 0.05·(n−1)` + `SPAWN_PLAYER_FACTOR 0.45` (lebih banyak musuh, bukan musuh lebih tebal) | Skala HP dan jumlah spawn tadinya dihitung dua kali, sehingga tim 4 pemain mati di stage 1 |
| Aturan boss | level tertinggi | **level rata-rata tim** ≥ 5·(boss+1) | Pemain yang paling kuat menyeret tim yang lemah ke boss |
| Altar | hanya berdiri 3 dtk | + **denyut ward** tiap 0.75 dtk: mendorong dan merusak (15% HP maks) musuh non-boss dalam 10 m | Tim mati saat menunggu altar terisi |
| Boss | HP saja | + **enrage** setelah 60 dtk (naik dalam 60 dtk, sampai +120% kecepatan dan 2× damage) | Run macet 45 menit melawan Golem tier 5 |
| Penyembuhan | — | 8 darah tersebar (25 HP, respawn 15 dtk) + musuh drop darah 10% (8 HP), maks 40 di lantai | Permintaan pengguna |
| Navigasi musuh | kejar lurus | **flow field** (Dijkstra, grid 2.4 m per pemain, refresh 0.4 dtk, budget 2 field/tick) + separation + blokir tebing | Musuh tersangkut di pohon/tebing dan menumpuk |
| Partikel | three.quarks | partikel instanced sendiri + bloom | Satu dependency lebih sedikit; efek yang dibutuhkan cukup |
| Interest | — | snapshot hanya memuat musuh/proyektil/pickup dalam 60 m dari penerima; boss selalu dikirim | Bandwidth 4 pemain × 300 musuh |

**Navigasi: kenapa bukan library.** Kandidat yang dicek: [recast-navigation-js](https://www.npmjs.com/package/recast-navigation) dan [navcat](https://www.pkgstats.com/pkg:navcat) (navmesh JS), serta [dodgy](https://lib.rs/crates/dodgy) dan [bevy_orca](https://docs.rs/bevy_orca) (ORCA/RVO Rust). AI musuh berjalan di server Rust (Durable Object, wasm, 20 Hz), jadi library JS tidak bisa dipakai. Navmesh juga harus dibangun ulang per map seed. Untuk ratusan musuh yang mengejar ≤ 4 target, flow field per pemain lebih murah daripada pathfinding per musuh. Separation sederhana sudah cukup mencegah tumpukan, jadi ORCA penuh tidak diperlukan.

**Hasil bot balance** (8 seed per jumlah pemain, `cargo test -p sim --release --test balance -- --ignored --nocapture`):

| Pemain | Boss 1 kalah | Sampai stage 3 | Panjang run |
|---|---|---|---|
| 1 | 8/8 | 7/8 | 7–23 menit |
| 2 | 8/8 | 7/8 | 7–23 menit |
| 4 | 7/8 | 7/8 | 7–23 menit |

Tidak ada run yang macet sampai 45 menit.

**Belum diukur:** target performa §3 (≤ 8 ms CPU, ≤ 180 draw call dengan 300 musuh). Uji browser di stage 1 menunjukkan ±168 draw call per frame dan ±42 fps di laptop dev, dan kualitas adaptif otomatis turun ke Sedang.

## 7. Batch v2.1: tambahan setelah v2

| Topik | Implementasi |
|---|---|
| Telegraph di tanah tidak rata | Ring shockwave, root, meteor dan racun digambar di shader terrain (`uDecal[24]` via `onBeforeCompile`), jadi selalu menempel ke lereng. Percikan ring mengikuti tinggi tanah. |
| Peta penuh (M) | Gambar terrain di-bake sekali per map dari `map_heights` (air, pasir, tebing, hill shading, pohon); marker live untuk pemain, chest, shrine, altar, boss. Zoom 1–6×. |
| Dodge + energi | `F`: roll 0.28 dtk pada 16 m/s, kebal 0.4 dtk (server), biaya 35 dari 100, regen 20/dtk (Reflex tome menambah). Energi hanya untuk dodge. |
| Lindungi pemain yang memilih kartu | `ROLL_PROTECT` 6 dtk kebal saat kartu terbuka; terisi ulang setelah selesai memilih. Gelembung biru terlihat oleh tim (flag 64). |
| Kartu baru | 4 senjata (Crystal Shards, Seeker Darts, Meteor Call, Spore Cloud), 5 tome (Thorns, Leech, Reflex, Slayer, Ruin), 4 berkah sekali pakai (25% peluang menggantikan kartu terakhir). |
| Gacha chest | Reel 1.5 dtk melambat ke rarity terbaik penawaran; ketuk/angka = lewati. Reveal berjenjang sesuai rarity: common tenang, rare kilat biru, epic kilat ungu + shake kecil, legendary sapuan cahaya + shake + hit-stop 80 ms. Tanpa loop animasi; `prefers-reduced-motion`/"kurangi gerakan" mematikan reel. |
| Visual | HP bar hijau, darah di tanah = plus hijau, XP = orb bercahaya, animasi jalan dan lari terpisah, pose roll. |
| Shader preset | Stylized / Realism / Retro + slider grading (lihat README). |
| Chest dan jangkauan ambil | Chest di field 4 → **8** (+3 per pemain tambahan, sebelumnya +2), respawn 20–40 → **10–20 dtk**: dengan kecepatan jalan, 4 chest di map radius ~110 m terlalu jarang terlihat. Jangkauan ambil 1.0 → **1.5 m**, magnet 3.5 → **6 m** (× stat Magnet), jangkauan E (chest/shrine) 3 → **4 m**. |

Riset UI/efek yang dipakai: antisipasi singkat sebelum reveal dan eskalasi per rarity ([Choreographed Emotion](https://medium.com/n3twork/choreographed-emotion-6-steps-to-a-great-card-reveal-ux-a6e6bb8487dd), [reward juice](https://gamejuice.pages.dev/articles/reward-progression-juice-levelups-loot)), tempo sedikit lebih cepat dari nyaman dan feedback berlapis ([Balatro](https://blakecrosley.com/guides/design/balatro), [80.lv](https://80.lv/articles/balatro-s-card-movements-shaders-recreated-in-unity)), dan ketidakpastian singkat sebagai sumber rasa senang ([Kotaku](https://kotaku.com/why-opening-loot-boxes-feels-like-christmas-according-1793446800)). Glow hanya di momen penting, tanpa emoji di UI.

**Bot balance setelah konten baru** (8 seed; bot tidak memilih Slide Saw karena tidak pernah slide):

| Mode bot | Pemain | Boss 1 kalah | Sampai stage 3 |
|---|---|---|---|
| Sprint | 1 | 7/8 | 6/8 |
| Sprint | 2 | 8/8 | 8/8 |
| Sprint | 4 | 8/8 | 8/8 |
| Jalan (`WALK=1`) | 1 | 8/8 | 5/8 |
| Jalan | 2 | 7/8 | 6/8 |
| Jalan | 4 | 7/8 | 7/8 |

Pemain yang selalu jalan memang sedikit lebih sulit di stage lanjut (solo 5/8 ke stage 3), tapi tetap bisa menang. Ember sekarang aktif di atas 3.5 m/s supaya tidak mati saat berjalan.

Setelah chest 8 dan jangkauan ambil lebih besar (5 seed): sprint dan jalan sama-sama boss 1 5/5 di 1, 2 dan 4 pemain; stage 3 tercapai 5/5 kecuali jalan 2 pemain 4/5. Run tetap berakhir di stage 2–9, jadi game tidak jadi terlalu mudah.

## 8. Efek, lingkungan, suara

**Lapisan efek** (`web/src/vfx.js`). Setiap efek disusun dari lapisan dengan perilaku fisik sendiri:

| Lapisan | Perilaku |
|---|---|
| flash | inti aditif 40–120 ms: momen impact |
| fireball | gumpalan panas yang mengembang, naik, mendingin ke merah tua (ledakan) |
| spark | memanjang searah kecepatan, warna mendingin putih → hue → gelap, drag + gravitasi, tergelincir di tanah |
| ember | bara aditif, melayang naik, berkedip |
| smoke | alpha-blended dan terkena cahaya; asap muncul setelah fireball, kecil lalu membesar; debu berwarna tanah biome |
| chunk | puing solid, gravitasi penuh, memantul di terrain |
| light | 3 point light tetap (tanpa recompile shader), menyala lalu meredup; mati di kualitas Rendah |
| scorch | decal terrain yang mendingin dari merah menyala ke gosong |

**Aturan proyektil** (sama untuk semua senjata, satu hue per senjata di semua lapisan): muzzle flash saat muncul → badan menghadap arah gerak → trail di ruang dunia → impact sesuai yang dikenai (musuh: event HIT dengan arah knockback · tanah: debu + puing + percikan · habis di udara: fizzle kecil). Server mengirim arah knockback di slot `b` event HIT; client mengirim id proyektil (stride 5).

**Lingkungan.** Skybox prosedural (gradien, matahari + halo, awan blocky yang bergerak, bintang di arena; satu draw). Rumput: satu draw instanced, tile 48 m yang di-wrap di vertex shader mengikuti kamera, tinggi/kepadatan dari tekstur heightmap (tidak di air, tebing, pasir, plaza), memudar dekat kamera; 10rb tuft di Tinggi, 5rb di Sedang, mati di Rendah; unlit dan tanpa shadow (lihat §9). Tanah: butiran blocky 25 cm, patch noise, pita batuan di lereng (shader).

**Suara** (`web/src/sfx.js`): tiap bunyi 1–4 lapisan (tone, noise terfilter, sub-bass), jitter pitch untuk bunyi yang sering, kompresor master + reverb ruang kecil, volume ledakan/meteor/kill menurun dengan jarak, slider volume.

## 9. Performa render

Diukur di browser otomasi, 1920×855, kualitas Tinggi, awal run:

| Langkah | FPS |
|---|---|
| Sebelum | 30–34 |
| Pool instanced kosong disembunyikan + upload hanya instance terpakai (`web/src/instancing.js`) | ±+1 (lebih terasa saat VFX ramai) |
| FXAA digabung ke pass grade (ganti SMAA terpisah), shockwave jadi pass on-demand | 34 |
| Shadow map dirender ulang maks ~40 Hz (`shadowMap.autoUpdate = false`) | 47 |
| + resolusi dinamis | 54 (skala 0,9) |

**Render berdasarkan pandangan.** Pohon dan batu: satu InstancedMesh per jenis untuk seluruh peta, jadi three.js tidak pernah meng-cull-nya. Sekarang tiap frame hanya instance di dalam frustum kamera (margin 8 m supaya bayangan dari tepi layar tetap ada) dan dalam jarak kabut yang dikirim ke GPU (`CulledInstances`, `web/src/instancing.js`). Hasil: sekitar 40% instance digambar, segitiga per frame 289rb → 222rb. Enemy di luar pandangan tidak di-pose (matriks per joint) dan tidak digambar. Di Intel Iris Xe FPS-nya hampir tidak berubah karena GPU ini terbatas fill-rate, bukan verteks; hematnya terasa di GPU diskrit dan saat enemy banyak (CPU).

**Rumput unlit.** Bilah rumput tipis membuat GPU boros per pixel; dengan cahaya per-fragmen (Lambert), rumput memotong FPS sampai separuh di peta hutan. Sekarang MeshBasic dengan gradasi warna pangkal → ujung (kabut tetap berlaku), 10rb tuft di Tinggi dan 5rb di Sedang. A/B bergantian: biayanya di dalam noise pengukuran.

Resolusi dinamis: FPS < 52 selama 1 s menurunkan resolusi 10% (min 60%); baru kalau sudah mentok, kualitas turun satu level. Resolusi naik lagi setelah 5 s di atas 58 FPS. Shadow map 2048 di Tinggi, 1024 di Sedang. Tidak pindah ke WebGPU: rantai post-processing (`postprocessing`) hanya WebGL, dan laporan forum three.js r183 menunjukkan WebGPURenderer lebih berat di CPU untuk scene dengan banyak mesh.

## 10. Tutorial kontrol

Kartu kontrol di kiri tiap awal run (keyboard atau sentuh sesuai perangkat). Game tidak dijeda: baris dicoret begitu kontrolnya dipakai, kartu hilang saat semua dipakai atau setelah 25 s; H menampilkan/menyembunyikan. Dodge: Caps Lock (sebelah A) atau F; Caps Lock memicu dodge 150 ms karena macOS tidak mengirim keyup saat tombol ditahan.
