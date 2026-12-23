# SLAMHOP

Co-op survivor 3D untuk browser (genre survivors-like): senjata menyerang otomatis, map acak per stage (bukit, sungai, pohon, jump pad), level/koin/slot skill per pemain, chest acak, shrine, boss sesuai jam stage (default tiap 5 menit, pilihan 3–15 menit di menu; semua diteleport ke arena setelah hitung mundur 10 detik) → chest hadiah → map baru yang lebih sulit, endless. Loop "sekali lagi": pity chest (ke-10 dijamin Epic+), jackpot chest 3%, shrine mesin slot, combo kill (koin sampai ×3), dan layar game over yang membandingkan dengan rekormu (lihat `docs/DESIGN-v3-loop.md`). Tantangan v4: 4 tingkat kesulitan (Hardcore tanpa revive, skor ×3), mini-boss laser, 8 boss dengan variasi acak, gerombolan gacha E–SSR, chest bertingkat, evolusi senjata setelah Lv 7 (lihat `docs/DESIGN-v4-challenge.md`). Maks 8 pemain online. Gerak: slide, slide-jump, bunny hop, slam, berenang.
Nama, karakter, musuh, boss dan aset semuanya orisinal (model dibuat dengan [Sculta](https://github.com/wrong-nebula/sculta)).

Desain v1: [`docs/DESIGN.md`](docs/DESIGN.md). Desain v2 (map acak, progres per pemain, boss arena, rumus kesulitan, hasil balance): [`docs/DESIGN-v2.md`](docs/DESIGN-v2.md).

## Kontrol (keyboard saja)

| Tombol | Aksi |
|---|---|
| W A S D | Jalan |
| Shift | Sprint (default toggle; bisa diganti ke tahan di Pengaturan). Tanpa sprint = jalan |
| Caps Lock / F | Dodge roll: cepat dan kebal 0.4 dtk, pakai 35 energi (energi hanya untuk dodge, isi ulang sendiri) |
| ← → | Putar kamera (karakter ikut menghadap) |
| ↑ ↓ | Miringkan kamera |
| Space | Lompat (tahan = auto bunny hop) |
| C / Ctrl | Slide (saat bergerak). Ctrl+W: di fullscreen ditangkap game, di jendela biasa browser minta konfirmasi sebelum keluar |
| E | Buka chest (bayar koin) / pakai shrine |
| 1 2 3 | Pilih kartu upgrade |
| R | Acak ulang kartu (pertama tiap stage gratis, lalu +10 koin) |
| M | Peta penuh: zoom dengan scroll / + − / pinch, geser dengan drag, posisi pemain lain |
| H | Tampilkan / sembunyikan kartu kontrol (muncul otomatis tiap awal run) |
| O | Pengaturan |
| Enter | Mulai game (lobby / main lagi) |
| Tab | Skor tim |
| Esc | Tutup peta/pengaturan; keluar ke menu (hanya di lobby / game over) |

**HP / tablet (Android):** jempol kiri di mana saja = joystick, geser di setengah kanan = putar kamera, tombol Lompat (tahan = bunny hop), Slide, Dodge, Sprint (toggle), E dan Peta di kanan bawah. Game masuk fullscreen landscape saat mulai, kualitas awal Rendah.

Tumbang tidak bisa bangun sendiri. Teman harus berdiri di dekatmu (≤ 2.5 m) selama 3 detik.

**Pengaturan** (tombol di menu, ikon gir di HUD, atau O), tersimpan di browser:
- Gaya grafis: **Stylized** (default), **Realism** (tone mapping AgX, SSAO, pantulan environment, material tanah PBR), **Retro** (pixel).
- Kualitas, bloom, kecerahan, kontras, saturasi, vignette, aberasi warna.
- Resolusi dinamis (default on), rumput (on/off), tampilkan FPS (kanan atas), volume suara.
- Getaran kamera, kurangi gerakan (tanpa reel gacha).
- Mode sprint (toggle/tahan).

Jika fps < 45 selama 3 detik, kualitas turun satu tingkat otomatis.

**Kartu:** kartu menaikkan level item yang sudah kamu punya (sampai batas yang naik bersama level: senjata `1+lvl/3` maks 7, tome `1+lvl/2` maks 10), atau mengisi slot kosong dengan item baru. Kartu tidak pernah menimpa item lain. Kartu **Berkah** langsung berlaku tanpa slot. Kartu dari chest dibuka dengan reel. Selama memilih kartu pemain kebal maks 6 detik (penting di multiplayer).

## Struktur

```
crates/sim      aturan game murni Rust + test
                  map.rs (map acak dari seed), nav.rs (flow field musuh), combat.rs (senjata, AI, director),
                  world.rs (stage, jam boss, arena, progres per pemain), net.rs (protokol biner + interest 60 m)
crates/client   wasm-bindgen: prediksi gerak, decode snapshot, mode offline, buffer render
crates/server   Cloudflare Worker (workers-rs): Durable Object Room (20 Hz) + Leaderboard
web/            Vite + three.js: world3d.js (terrain/air/pohon), anim.js (rig blocky + pose), fx.js (postprocessing,
                  camera shake, hit-stop, kualitas adaptif), render.js, hud.js, physics.js (Jolt), sfx.js
assets/sculta   sumber model (.sculta) → web/public/models/*.glb
scripts/build.sh  build semua
```

Alur gerak per langkah 120 Hz: `Game.steer()` (Rust, aturan kecepatan) → Jolt `CharacterVirtual` (tabrakan terrain/pilar/dinding) → `Game.after_physics()` (mendarat, slam, normal tanah).

## Prasyarat

- Rust + `rustup target add wasm32-unknown-unknown`
- `cargo install worker-build` (0.9.x)
- `cargo install wasm-bindgen-cli --version 0.2.130` (harus sama dengan versi di `Cargo.lock`)
- Node 20+ (wrangler terpasang sebagai devDependency di `web/`)
- Opsional: Sculta CLI, hanya untuk mengubah model

## Build

```bash
bash scripts/build.sh                      # client wasm + web/dist
SCULTA=/path/to/sculta bash scripts/build.sh   # + ekspor ulang semua model dari assets/sculta
```

## Jalan lokal

```bash
bash scripts/build.sh
cd crates/server && ../../web/node_modules/.bin/wrangler dev --port 8787
# buka http://127.0.0.1:8787
```

`wrangler dev` membaca daftar file `web/dist` saat start: **restart wrangler setelah build ulang**, kalau tidak file JS baru disajikan sebagai HTML.

Untuk mengubah JS/CSS dengan hot reload: jalankan wrangler seperti di atas, lalu `cd web && npx vite` dan buka http://127.0.0.1:5173 (Vite mem-proxy `/api` ke 8787).

## Deploy (Cloudflare)

```bash
bash scripts/build.sh
cd crates/server
../../web/node_modules/.bin/wrangler login     # sekali, akun Cloudflare kamu
../../web/node_modules/.bin/wrangler deploy
```

Satu Worker menyajikan aset statis dan server game. Butuh Durable Objects (paket Workers gratis mendukung DO berbasis SQLite).
Kenapa bukan Netlify: Netlify Functions tidak bisa memegang WebSocket dan loop game; Durable Object bisa.

## Mengubah balancing

- `crates/sim/src/config.rs`: semua angka (gerak, air, jump pad, slot per level, batas skill, XP, harga chest, jam boss, skala kesulitan, batas musuh, darah, enrage).
- Rumus kesulitan: `coeff = (1 + 0.05(n−1) + menit·0.06·n^0.2) · 1.25^stage · (1+greed)`, dibatasi `cap = 1.6 + 0.12·rataLevel + 0.6·stage`. HP musuh = base·mult^1.15, damage = base·(1+0.6(mult−1)). Musuh hidup maks `min(70+45(n−1)+10·stage+8·menit, 300)`.
- `crates/sim/src/content.rs`: tabel musuh, boss, senjata, tome.
- Nama/deskripsi tampilan: `web/src/content.js`.

Setelah mengubah `sim`, build ulang (client) dan restart wrangler (server ikut di-compile).

## Test

```bash
cargo test -p sim
# bot balancing headless (lama): berapa lama bot bertahan per jumlah pemain
cargo test -p sim --release --test balance -- --ignored --nocapture
# bot yang hanya jalan (tidak sprint)
WALK=1 cargo test -p sim --release --test balance -- --ignored --nocapture
```

Mode Offline punya helper uji `slamhop.session().game.cheat_level()` di console (naik level instan, tidak tersedia online). Boss dipanggil oleh jam stage, bukan level. Untuk uji cepat di console sebelum klik Offline: `const s=document.getElementById('boss-every'); s.add(new Option('1','1')); s.value='1'` (minimum server 60 detik).

Bot balance bisa difokuskan: `ONLY=4 SEEDS=8 TRACE=60 cargo test ...` (jumlah pemain, jumlah seed, cetak status tiap 60 detik).

## Aset (Sculta)

Model ditulis sebagai skrip di `assets/sculta/*.sculta` (Z-up, depan = −Y). Ekspor GLB mengubahnya ke Y-up dengan depan +Z, sama dengan konvensi yaw game, jadi renderer tidak memutar model.

```bash
sculta eval --scene --out web/public/models/<nama>.glb assets/sculta/<nama>.sculta
sculta render --scene --view quad --out preview.png assets/sculta/<nama>.sculta   # cek visual
# atau semua sekaligus: SCULTA=/path/ke/sculta bash scripts/build.sh
```

Kontrak rig (dibaca `web/src/anim.js`): node sendi `body, head, arm_l, arm_r, leg_l, leg_r, tail, wing_l, wing_r, jaw` dengan pivot di sendinya; hiasan bernama `<sendi>__x` dengan pivot yang sama. Pohon: `trunk` + `leaves` (leaves bergoyang). Chest: `base` + `lid`. Material bernama `glow*` ikut bloom.
Material `suit` pada `player` diwarnai per pemain oleh renderer; jangan ganti namanya.
Sculta berlisensi GPL-3.0 dan hanya dipakai sebagai alat; GLB hasilnya milik proyek ini.
