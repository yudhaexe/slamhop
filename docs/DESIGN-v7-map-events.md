# v7: map baru dan event acak (map terasa hidup)

Status: selesai di v0.7.0. Untuk tes offline: `slamhop.session().game.cheat_event(biome)` memunculkan event berikutnya sekarang.

## Tujuan
Tiap map punya cuaca/bahaya sendiri yang muncul acak, mengubah cara bermain beberapa detik, dan kadang menguntungkan. Pemain punya alasan bergerak, membaca map, dan memakai glider/dodge.

## Map (biome)
| # | Map | Medan | Event yang bisa muncul |
|---|-----|-------|------------------------|
| 0 | Hutan Rimba | bukit, sungai, pohon rapat | Akar Penjerat, Hujan Emas |
| 1 | Ngarai Merah | plateau tinggi, jurang | Tornado, Badai Pasir, Hujan Emas |
| 2 | Rawa Kabut | rendah, banyak kolam | Lumpur Hisap, Akar Penjerat, Hujan Emas |
| 4 | **Gurun Pasir** (baru) | bukit pasir landai, hampir tanpa air, sedikit pohon mati | Badai Pasir, Lumpur Hisap, Tornado |
| 5 | **Tundra Salju** (baru) | bukit bersalju, danau beku, pinus | Badai Salju, Akar Penjerat, Hujan Emas |

Arena boss tetap #3. Stage memilih acak dari 5 map lapangan.

## Event
Jadwal: event pertama 45 detik setelah stage mulai, lalu tiap 70–100 detik. Peringatan 3 detik (banner + nama + tip), event berjalan 22 detik. Tidak muncul saat boss dipanggil, di arena, atau saat hukuman anti-cheat.

| Event | Efek ke pemain | Efek ke musuh | Cara lolos / untung |
|-------|----------------|---------------|---------------------|
| **Akar Penjerat** | tiap 2,5 dtk akar muncul di bawah tiap pemain (lingkaran hijau 1 dtk), lalu mengikat 1,5 dtk + damage kecil | musuh di area ikut terikat (melambat) | dodge atau lari keluar sebelum akar muncul; dodge juga melepas ikatan |
| **Lumpur Hisap** | 6 + 2/pemain kolam lumpur di sekitar pemain: lari ×0,35, lompat ×0,5, sedikit tersedot ke tengah | musuh di lumpur melambat | hindari kolam coklat; pancing musuh ke lumpur |
| **Tornado** | 1 + 1/3 pemain tornado mengejar pelan (3,5 m/dtk); kena = terlempar ke atas (pakai glider!) + damage kecil | musuh yang kena terlempar + damage besar | pancing tornado ke gerombolan musuh |
| **Badai Pasir** | kabut pekat (pandangan ±45 m), angin mendorong ke satu arah | spawn +25% | bertahan sampai selesai: +25 koin tiap pemain hidup |
| **Badai Salju** | kabut putih, tanah licin (cengkeraman 25%) | semua musuh melambat | manfaatkan musuh yang lambat |
| **Hujan Emas** | koin berjatuhan di sekitar pemain selama 11 dtk | — | kumpulkan; menyebar sehingga harus bergerak |

## Teknis
- Sim: `World.event`, `event_t`, `event_next`, `event_dir`; hazard baru `H_VINE` (r negatif = masih peringatan), `H_SAND`, `H_TORNADO`.
- Snapshot membawa event (jenis, sisa waktu, arah angin).
- Gerak pemain dihitung di client, jadi efek ikat/lumpur/tornado/angin/licin diterapkan di `client::steer` dari hazard dan event di snapshot. Server tetap hanya menerima posisi (maks 8 m per update, maks 25 m di atas tanah), sehingga lontaran tornado dibatasi di bawah itu.
- Damage ke pemain dan semua efek ke musuh dihitung di server.
- Klien: banner event, kabut pasir/salju, visual akar/lumpur/tornado, panah ancaman untuk akar.

## Di luar lingkup v7
Event yang mengubah bentuk tanah (gempa, banjir), cuaca per region, musim.
