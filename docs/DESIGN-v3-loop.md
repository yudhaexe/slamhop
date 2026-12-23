# SLAMHOP v3: loop "sekali lagi" (gacha, slot, combo, layar nyaris)

Status: **disetujui dan diimplementasi** (tes sim 29/29; EV slot terukur 0,958× biaya dari 100rb putaran). Semua hadiah in-game; tidak ada uang sungguhan, tidak ada pembelian. Peluang ditampilkan apa adanya; animasi tidak pernah menampilkan hasil yang berbeda dari yang dihitung server.

Semua angka di bawah adalah default di `crates/sim/src/config.rs` (sim) atau `web/src/content.js` (tampilan), jadi bisa disetel tanpa mengubah logika.

## 1. Chest: pity dan jackpot (sim + HUD)

| Aturan | Default | Catatan |
|---|---|---|
| Pity | chest ke-10 tanpa Epic+ dijamin **Epic+** | penghitung per pemain, reset saat dapat Epic+ |
| Jackpot | 3% per chest berbayar | kartu Legendary + koin 3× harga chest, efek layar emas |
| Chest hadiah boss | dijamin Epic+ | memakai reel gacha yang sama |

- HUD: meter pity kecil di samping koin ("Pity 7/10").
- Panel reel menampilkan tabel peluang (Common/Rare/Epic/Legendary/Jackpot dalam %).

## 2. Shrine mesin slot (shrine jenis baru, sim + web)

- Muncul seperti shrine lain (1–2 per stage). Berdiri di dekatnya lalu tekan **E** untuk memutar.
- Biaya: 50% harga chest saat itu. Jeda 3 detik antar putaran, maksimal 8 putaran per shrine.
- 3 gulungan; simbol dan bobotnya: Koin 30, Hati 22, Kristal 22, Bintang 14, Tengkorak 9, 7 3.

| Hasil | Hadiah |
|---|---|
| 7-7-7 | **JACKPOT**: kartu Legendary + koin 10× biaya |
| 3 simbol sama | Koin: 6× biaya · Hati: HP penuh · Kristal: XP 1 level · Bintang: kartu Rare+ · Tengkorak: **kutukan** (gelombang elite 20 detik, koin 3× biaya kalau bertahan) |
| 2 sama | koin 2,5× · heal 30% · XP ¼ level · 1 kartu biasa · tujuh: koin 3× · tengkorak: tidak ada |
| tidak ada | tidak dapat apa-apa |

- Target nilai harapan sekitar 1,0× biaya, supaya tidak jadi pemeras koin. Angka koin (6× / 2,5×) dan "dua bintang = kartu" (bukan reroll gratis) disetel supaya target itu tercapai. Hadiah non-koin dinilai: kartu = 2 biaya, Rare+ = 3, Legendary = 5, HP penuh = 2, 1 level XP = 3. Tes `slot_shrine_expected_value_is_about_its_cost` memutar 100rb kali dan mengunci EV di 0,85–1,15.
- RNG di server. Event `SLOT` membawa tiga simbol, dan client hanya menganimasikan hasil itu.
- Hadiah kartu masuk antrean kartu yang sudah ada (kebal saat memilih tetap berlaku).

## 3. Combo kill (sim + HUD + suara)

- Kill dalam jendela **2,5 detik** dari kill sebelumnya menambah combo pemain itu. Lewat jendela, combo putus.
- Tier: 10 / 25 / 50 / 100 kill memberi pengali koin ×1,25 / ×1,5 / ×2 / ×3 untuk koin yang diambil pemain itu.
- HUD: angka combo di kanan tengah, membesar tiap tier, dengan bar sisa jendela. Saat putus muncul ringkasan "COMBO 37 · +120 koin".
- Suara: tick kill dengan nada naik per 5 combo, dan stinger tiap naik tier.

## 4. Layar game over "nyaris" (web)

- Rekor pribadi di `localStorage` per mode (solo/room): waktu bertahan, stage, kill, skor.
- Baris utama dipilih otomatis:
  - "REKOR BARU!", atau
  - "Kurang 1:20 dari rekormu (12:05)" dengan bar progres menuju rekor, atau
  - "Boss berikutnya tinggal 0:45" kalau mati menjelang panggilan boss.
- Tombol **Main Lagi** besar, langsung terfokus (Enter / satu ketukan), dengan senjata awal yang sama.

## Di luar lingkup v3

Meta-progres antar run, misi harian, dan login streak (tidak dipilih).

## Urutan kerja dan tes

1. sim: pity + jackpot + chest boss Epic+ → tes peluang dan pity.
2. sim: shrine slot + event `SLOT` → tes EV 100rb putaran, batas putaran, jeda.
3. sim: combo + pengali koin → tes jendela dan tier.
4. web: tabel peluang + meter pity, animasi slot, HUD combo + suara, layar game over.
5. balance bot (5 seed × 1/2/4 pemain) untuk memastikan ekonomi koin tidak meledak.
