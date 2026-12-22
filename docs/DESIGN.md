# SLAMHOP — Spec & System Design

Co-op arena survivor (genre: 3D "survivors-like" roguelite, mekanik ala Megabonk) untuk browser.
Identitas sendiri: nama, karakter, senjata, musuh, boss dan aset semuanya orisinal (dibuat dengan Sculta).

## 1. Spec (apa yang dimainkan)

| Item | Keputusan |
|---|---|
| Kamera | Third-person, terkunci di belakang karakter (karakter selalu menghadap arah kamera). Panah ←/→ memutar, ↑/↓ memiringkan. Tanpa mouse |
| Kontrol | **Keyboard saja.** WASD gerak, panah kamera, Space lompat (tahan = auto bunny hop), Shift/C slide, E buka chest, 1/2/3 pilih upgrade, Enter mulai, Tab skor tim, Esc keluar (hanya di lobby / game over). Tidak ada pause; mode Offline berhenti saat kartu upgrade terbuka |
| Movement ala Apex | Slide dari lari = dorongan kecepatan, gesekan rendah, makin cepat di turunan. Slide-jump menjaga momentum. Bunny hop: lompat tepat saat mendarat tidak kena gesekan. Kontrol udara 0.85× kecepatan lari, tidak bisa menambah kecepatan di atas batas. Mendarat cepat = **Slam** (damage area kecil) |
| Senjata | Auto-attack, maks 4 slot, tiap senjata level 1–7. Bolt Wand, Orbit Blades, Shock Aura, Boomerang Axe, Chain Spark, Frost Nova |
| Tome (pasif) | Damage, Cooldown, Area, Projectile, Move Speed, XP, Max HP, Regen, Magnet, Crit, Luck. Maks 4 slot |
| Level up | XP tim dibagi bersama (team level). Tiap level, **tiap pemain** dapat kartu 3 pilihan sendiri. Rarity (common/rare/epic/legendary) di-roll per kartu, dipengaruhi Luck, menentukan besar bonus |
| Boss | Tiap kelipatan 5 team level. Rotasi 3 boss (Golem: shockwave; Hive Queen: spawn minion + ludah; Warden: charge). HP diskalakan tier × jumlah pemain. Saat boss hidup, spawn biasa dikurangi. Boss mati → semua pemain dapat 1 pilihan legendary + skor besar |
| Musuh | Grunt (chaser), Runner (cepat), Brute (tank), Spitter (ranged), Bomber (meledak). Skala naik terhadap waktu: rate spawn, HP, elite |
| Ekonomi | Musuh drop XP gem + koin. Chest di arena, buka dengan koin (E) → 1 upgrade. Charge shrine: berdiri di lingkaran 3 detik → buff stat permanen |
| Endless | Tidak ada akhir. Game over saat semua pemain mati |
| Co-op | Maks 4. Pemain mati = **tumbang**, tidak bisa bangun sendiri: hanya teman yang berdiri ≤ 2.5 m selama 3 detik yang bisa revive (progres turun kalau teman pergi). Di atas teman yang tumbang muncul tag "TOLONG!" + bar progres. Semua tumbang = game over |
| Mode | **Main Solo** = room online berkode acak (skor masuk leaderboard). **Offline** = simulasi Rust penuh di tab, pause saat kartu, tidak masuk leaderboard |
| Skor | Satu skor tim per sesi: kill × bobot musuh + boss × 1000 × tier + detik bertahan × 2. Dihitung server |
| Leaderboard | Global top 50, **satu baris per sesi**: nama tim (kode room), nama pemain, skor, level, waktu, boss dibunuh, tanggal |

## 2. Arsitektur

```
browser (Vite + three.js)            Cloudflare (1 Worker, Rust/workers-rs)
 ├─ render, input, HUD (JS)           ├─ static assets (web/dist)
 ├─ Jolt Physics (WASM)               ├─ /api/room/:code/ws → Durable Object Room (Rust sim 20 Hz)
 │   ├─ karakter kapsul vs terrain    └─ /api/leaderboard   → Durable Object Leaderboard (GET publik)
 │   │  heightfield, pilar, dinding
 │   └─ debris rigid body saat kill
 └─ client.wasm (Rust)
     ├─ aturan gerak (steer → Jolt → after_physics), 120 Hz
     ├─ decode snapshot binary
     └─ offline: World lokal penuh
            shared crate: crates/sim (pure Rust, tanpa dependency)
```

- `crates/sim`: semua aturan game (movement, musuh, senjata, upgrade, boss, skor) + protokol biner. Satu sumber kebenaran untuk client dan server.
- `crates/client`: wasm-bindgen. Bungkus `sim` untuk browser, ekspos buffer `Float32Array` agar three.js menggambar pakai `InstancedMesh` (ratusan musuh, 1 draw call per jenis).
- `crates/server`: Worker + 2 Durable Object.
- `web/`: three.js, HUD HTML/CSS, aset `.glb`.
- `web/src/physics.js`: Jolt Physics (paket npm `jolt-physics`, WASM). Membangun heightfield dari `arena_height` Rust yang sama dengan server, jadi posisi tetap konsisten.
- `assets/sculta/*.sculta` → `web/public/models/*.glb` lewat `SCULTA=... scripts/build.sh` (Sculta CLI).

### ADR
1. **Cloudflare, bukan Netlify.** Netlify Functions tidak bisa memegang WebSocket/loop game. Durable Object bisa, dan bisa ditulis dalam Rust. Satu deploy: aset statis + server.
2. **Posisi pemain client-authoritative, sisanya server-authoritative.** Gerakan sendiri terasa 0 ms (anti lag). Server menjepit kecepatan (anti teleport). Musuh, damage, XP, skor dihitung server, jadi leaderboard tidak bisa dicurangi dengan mudah.
3. **Snapshot biner 20 Hz, client interpolasi 100 ms.** ~8 byte/musuh → < 50 KB/s per pemain di 300 musuh.
4. **Satu crate `sim` untuk solo dan online.** Solo tidak butuh server sama sekali.
5. **Semua angka balancing di `crates/sim/src/config.rs`.** Mudah diubah tanpa menyentuh logika.
6. **Aset Sculta organik** (SDF `smooth_add`, `tube`, `revolve`, lalu `decimate` agar ringan untuk instancing ratusan musuh), animasi prosedural (bob, squash, condong) karena Sculta tidak membuat rig. Model diekspor menghadap +Z (konvensi yaw sim), tanpa rotasi tambahan.
7. **Jolt Physics untuk karakter lokal dan debris, bukan untuk aturan game.** Rust (`movement::steer`) memutuskan kecepatan (lari, slide, bunny hop, lompat), Jolt `CharacterVirtual` memindahkan kapsul melawan terrain/pilar/dinding, lalu `movement::after_physics` membaca hasil (mendarat, normal tanah untuk slide menurun, Slam). Server tidak menjalankan Jolt: musuh dan damage tetap di sim Rust yang deterministik; server hanya menjepit loncatan posisi > 8 m. Test & bot balancing memakai `movement::step` (integrator analitik) dengan aturan kecepatan yang sama.

### Error matrix
| Kejadian | Penanganan |
|---|---|
| Room penuh (4) | Server tolak join, client tampilkan "room penuh" |
| WebSocket putus | Server langsung menghapus slot pemain. Client coba sambung ulang 3× (sebagai slot baru), lalu kembali ke menu |
| Semua pemain keluar | Room simpan skor (jika > 0) ke leaderboard, berhenti tick |
| Pesan rusak / tak dikenal | Diabaikan |
| Posisi pemain melompat terlalu jauh | Server tolak, pakai posisi terakhir yang sah |
| Leaderboard DO gagal | Game tetap jalan, skor tidak tersimpan, log error |

## 3. Tiket
1. sim: arena (heightfield + pilar), movement + test
2. sim: musuh, spawn, spatial grid, senjata, XP, level up, boss, chest, shrine, skor + test
3. sim: protokol biner + test round-trip
4. client wasm + web: render, input, HUD, solo mode
5. server: Room DO + Leaderboard DO, online mode client
6. aset Sculta → glb
7. deploy script + README handover
8. Jolt Physics, kontrol keyboard penuh, model Sculta organik, tag revive

## 4. Handover
Lihat `README.md` (cara build, dev lokal, deploy, struktur, tempat ubah balancing).
