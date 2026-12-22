# Riset: game sejenis, efek visual, camera shake

Dikumpulkan 2026-12-22. Angka Megabonk berasal dari wiki fan (megabonk.org), bukan resmi, dan bisa berubah karena patch.

## 1. Game sejenis

### Struktur stage dan boss
- **Megabonk.** Tier 1/2/3 berisi 1, 2 dan 3 stage (Forest, Desert, final). Timer per stage: miniboss di 3:00, swarm di 4:00 dan 7:00, miniboss kedua di 8:00, Final Swarm di 10:00. Portal boss ada di lokasi acak; pemain sendiri yang memilih kapan masuk. Setelah boss, muncul portal ke stage berikutnya. https://megabonk.org/guides/mechanics/timer/ · https://megabonk.org/guides/mechanics/boss-portal/
- **Risk of Rain 2 (teleporter).** Semua pemain hidup harus berada di zona selama ≥ 90 dtk. Laju charge = porsi pemain di dalam zona. Aktivasi memunculkan boss. https://riskofrain2.wiki.gg/wiki/Teleporter
- **Vampire Survivors.** Stage berdurasi 30 menit, lalu Reaper muncul sebagai penutup run yang pasti. **Brotato.** 20 wave; wave 20 berisi boss. https://vampire-survivors.fandom.com/wiki/Stages · https://brotato.wiki.spellsandguns.com/Waves

### Skala kesulitan (model RoR2, yang paling lengkap dan publik)
```
playerFactor = 1 + 0.3*(players-1)
timeFactor   = 0.0506 * difficulty * players^0.2
stageFactor  = 1.15^stagesCompleted
coeff        = (playerFactor + minutes*timeFactor) * stageFactor
enemyLevel   = 1 + (coeff - playerFactor)/0.33     // +30% HP, +20% dmg per level
```
- Batas keras 40 musuh hidup (RoR2), ±500 di Vampire Survivors.
- Budget chest +50% per pemain tambahan.
- Elite tier 1: HP 3–5×, damage 2×.
- Sumber: https://riskofrain2.wiki.gg/wiki/Difficulty · https://riskofrain2.wiki.gg/wiki/Directors

### Progres dan ekonomi
- Megabonk mulai dengan 2 slot tambahan terkunci, maksimal 4 tome dan ±4 senjata.
- Harga chest naik setiap kali chest dibuka; chest gratis tidak menaikkan harga.
- Bobot rarity (model komunitas): Common 70 / Rare 15 / Epic 6 / Legendary 1.5, bergeser oleh Luck.
- Sumber: https://megabonk.org/guides/stats/ · https://rogueranker.com/megabonk-key/
- Interactable Megabonk:
  - Charge Shrine (berdiri di zona → pilih 1 dari 3 stat)
  - Challenge Shrine (wave → chest)
  - Greed Shrine (+5% kesulitan → hadiah ekonomi)
  - Boss Curse (boss tambahan + chest)
  - Sumber: https://megabonk.org/guides/mechanics/shrines/
- Map Megabonk: Forest (bukit, lembah, pohon, high ground), Desert (sandstorm, tornado). https://megabonk.org/guides/maps/
- Gerak Megabonk: lari ±10, bunny hop menjaga kecepatan, slide di turunan bisa sampai ±50. https://gamer-guides.com/megabonk/movement-guide/
- Pelajaran Megabonk patch 1.0.12: tanpa batas, run bisa berjalan 5 jam di 1.5 fps. Final Swarm dibuat mematikan supaya run berakhir di 20–45 menit. https://megabonk.org/guides/patch-notes/V1.0.12

### Prinsip balance (kesimpulan kita)
1. Kesulitan didorong waktu; kekuatan pemain didorong pilihan pemain sendiri (chest, shrine). Berlama-lama berarti rugi.
2. Jumlah entitas dibatasi keras. Setelah batas tercapai, kesulitan naik lewat kualitas musuh (HP, damage, elite), bukan jumlah. Ini juga jawaban untuk masalah memori dan lag.
3. Co-op diskalakan sub-linear: +30% per pemain dan `players^0.2`, bukan ×N.
4. Ujung endless harus pasti berakhir (Reaper, Final Swarm).
5. Risiko bisa dipilih untuk hadiah (Greed/Challenge Shrine).
6. Hati-hati dengan loop stacking (CC tak terbatas, multiplier liar). Pakai batas dan rumus menurun seperti `k/(k+1)`.

## 2. Repo efek visual (three.js r0.188, vanilla JS)

| Repo | Lisensi | Status | Dipakai untuk |
|---|---|---|---|
| [pmndrs/postprocessing](https://github.com/pmndrs/postprocessing) | Zlib | aktif (v6.39.6) | Bloom, SMAA, Vignette, ChromaticAberration, ShockWave dalam **satu** `EffectPass`. Peer `three <0.188`, jadi perlu `overrides` di package.json |
| [Alchemist0823/three.quarks](https://github.com/Alchemist0823/three.quarks) | MIT | aktif (v0.18, peer `>=0.182`) | partikel GPU-batched: percikan hit, ledakan, trail slash, editor quarks.art |
| [FarazzShaikh/THREE-CustomShaderMaterial](https://github.com/FarazzShaikh/THREE-CustomShaderMaterial) | MIT | aktif | opsional; air toon dan goyang pohon (bisa diganti `onBeforeCompile`) |
| [pmndrs/meshline](https://github.com/pmndrs/meshline) | MIT | stabil | opsional; garis tebal untuk petir |
| [ashima/webgl-noise](https://github.com/ashima/webgl-noise) | MIT | stabil | noise untuk air, angin, dissolve |
| [N8python/n8ao](https://github.com/N8python/n8ao) | CC0 | aktif | AO; terlalu berat untuk GPU terintegrasi, hanya opsi "High" |

Hindari:
- realism-effects, ShaderParticleEngine: sudah ditinggalkan.
- TrailRendererJS: tanpa lisensi.
- lygia: lisensi non-komersial.
- Library khusus React (drei Trail/Sparkles, wawa-vfx).

Catatan teknis:
- `LightningStrike.js` sudah tidak ada di r188.
- `Water.js` merender pantulan (scene digambar dua kali), terlalu berat. Pakai shader air toon (seri tutsplus "Creating Toon Water for the Web").

## 3. Camera shake dan "juice"

Sumber: Squirrel Eiserloh, GDC 2016, *Math for Game Programmers: Juicing Your Cameras With Math*.

- **Trauma** 0..1 ditambah oleh kejadian, berkurang linear (±1.2/dtk).
- Besar guncangan = `trauma²` (atau `³`): kejadian kecil terasa halus, kejadian besar terasa keras.
- Offset dari **noise halus** (bukan `random()` per frame, yang terasa seperti jitter): yaw, pitch dan **roll** ditambah sedikit translasi.
- Guncangan bersifat **aditif** di atas kamera, tidak mengubah arah bidik.
- Pelengkap:
  - FOV kick saat slide dan dash.
  - Kamera "dip" berpegas saat mendarat, besarnya sesuai kecepatan jatuh.
  - Roll kecil saat strafe dan slide.
  - Hit-stop 30–60 ms untuk crit, kill boss dan slam.
- Wajib ada opsi "kurangi guncangan" (aksesibilitas).
