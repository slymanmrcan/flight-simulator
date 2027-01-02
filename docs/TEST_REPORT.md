# TEST REPORT

Yalnızca çalıştırılan testlerin sonuçları yazılır. Kriterler `TEST_PLAN.md` dosyasında.

## 2027-01-02 — 5.5 İndirme boyutu ve açılış süresi

| Kontrol | Sonuç |
|---|---|
| Playwright Chromium, `--workers=1` | 37/37 geçti, 9,6 dk |
| Vitest | 240/240 geçti |
| Üretim derlemesi, Docker imajı | Geçti |
| `node scripts/offline.mjs` ve `smoke.mjs`, Docker imajına karşı | Geçti, konsol hatası yok |
| Brotli, gzip, sıkıştırmasız ve HTTP/1.0 istekleri | Doğru tür, sıkıştırma ve önbellek başlıkları |

`node scripts/startup-bench.mjs --runs=9`, önceki ve yeni Docker imajı, Apple M4, boş önbellek. Bağlantı ve işlemci Chromium içinde yavaşlatıldı. Her değer ikişer ölçümün aralığı.

| | Önce | Sonra |
|---|---|---|
| Açılışta inen toplam (kB) | 1019 | 698 |
| Uçuş motoru (kB) | 552 | 364 |
| Ana JavaScript (kB) | 350 | 218 |
| Menü, sınırsız bağlantı (s) | 0,55–0,56 | 0,55–0,58 |
| Menü, ev interneti 20 Mb/s (s) | 0,80–0,84 | 0,75–0,78 |
| Menü, telefon 4G 9 Mb/s, 4 kat yavaş işlemci (s) | 1,98–2,06 | 1,76–1,80 |
| Menü, yavaş 4G 1,6 Mb/s, 4 kat yavaş işlemci (s) | 6,32–6,64 | 4,78–4,80 |

İşlemci yavaşlatması yalnız ana iş parçacığını etkiler, araziyi üreten iş parçacığı tam hızda çalışır. Gerçek telefonda açılış daha uzun sürer. Yayındaki site yeni sürümle ölçülmedi.

## 2027-01-02 — 5.4 Profil, görüntü kalitesi ve bellek

| Kontrol | Sonuç |
|---|---|
| Playwright Chromium, `--workers=1` | 37/37 geçti, 9,5 dk |
| Vitest | 240/240 geçti |
| `node scripts/soak.mjs 10` | Geçti, 15 tur |
| Üretim derlemesi ve `node scripts/offline.mjs` | Geçti |

Ölçümlerin tamamı Apple M4 ve Chromium ile alındı. Başka donanım denenmedi.

### İşlemci

`node scripts/profile.mjs`, Orta düzey, 1440×900, 2× piksel yoğunluğu.

| Rota | JS ortalama (ms) | JS p95 (ms) | En uzun kare (ms) | Ayrılan bellek (KB/kare) |
|---|---|---|---|---|
| Kıyı | 1,09 | 1,7 | 2,5 | 63 |
| Kıyı, kokpit | 1,03 | 1,8 | 2,9 | 48 |
| Orman | 1,06 | 1,6 | 2,8 | 59 |
| Dağ | 0,86 | 1,4 | 2,7 | 47 |

60 FPS için kare başına 16,7 ms var. Çöp toplama kare başına en fazla 0,01 ms sürdü. Ultra düzeyde de JS süresi 0,85–1,14 ms.

### Ortanca GPU süresi (ms)

`node scripts/terrain-bench.mjs --gpu --sea --clouds --quality=…`

| Rota | Düşük 1280×800 | Orta 1920×1200 | Yüksek 2560×1600 | Ultra 2880×1800 |
|---|---|---|---|---|
| Slalom | 1,67 | 3,90 | 6,34 | 8,55 |
| Kıyı | 1,74 | 3,68 | 6,45 | 8,28 |
| Göl | 1,83 | 4,06 | 6,63 | 8,77 |
| Dağ | 1,79 | 4,05 | 6,80 | 9,43 |
| Orman | 2,14 | 4,72 | 7,83 | 9,68 |
| Açık deniz | 1,31 | 3,71 | 5,69 | 7,67 |
| Kumsal | 1,86 | 4,21 | 6,76 | 8,83 |
| Bulut içinde | 1,85 | 4,43 | 7,17 | 10,24 |

Dört düzeyde de uçuş 60,0–60,3 FPS, p95 kare aralığı 17,4–18,4 ms. Ultra bu ekranda kendi sınırına (3840×2400) ulaşmadı, ekranın tam çözünürlüğünde çizdi.

### Otomatik kalite

Kıyı uçuşunda her kare birden çok kez çizdirilerek ekran kartı gerçekten yavaşlatıldı.

| Yük | Başlangıç | Sonuç |
|---|---|---|
| 7 kat | 43 FPS | Yaklaşık 5 saniyede Orta %70'e indi, 60 FPS |
| 14 kat | 33 FPS | İlk 2 saniyede Düşük'e geçti, 60 FPS |
| Yük kalkınca | 60 FPS | Çözünürlük 23. ve 45. saniyede birer adım yükseldi, kare hızı düşmedi |

14 kat yükte oyun 12 saniye sonra üst adımı yeniden denedi, kare hızı yaklaşık 2 saniye 35–41 FPS'e düştü, sonra geri indi.

### Bellek

Her turda uçak, rota, hava, beş kamera, otomatik kalitenin bütün adımları ve dört düzey gezildi.

| | İlk tur | Son tur | En yüksek |
|---|---|---|---|
| JS belleği (MB) | 14,8 | 15,0 | 15,6 |
| Canlı JSBSim kopyası | 1 | 1 | 1 |
| DOM düğümü | 1082 | 1086 | 1087 |
| Olay dinleyicisi | 109 | 109 | 109 |
| GPU geometrisi / dokusu / programı | 124 / 25 / 48 | 128 / 25 / 48 | 128 / 25 / 48 |
| Silinmemiş WebGL nesnesi | 734 | 756 | 756 |
| GPU belleği, yaklaşık (MB) | 194,7 | 195,0 | 195,0 |

GPU değerleri üçüncü turdan sonra hiç değişmedi. Sayaç, bilerek silinmeden bırakılan 6 MB'lık iki nesneyle sınandı ve ikisini de buldu. GPU belleği WebGL çağrılarındaki boyutlardan hesaplanır, tarayıcının kendi payını içermez. 10 dakikadan uzun uçuş ve fiziksel telefon ölçülmedi.

## 2027-01-02 — 5.3 Ekran görüntüleri ve görsel inceleme

| Kontrol | Sonuç |
|---|---|
| `node scripts/screenshots.mjs` | 7/7 görüntü |
| Playwright Chromium, `--workers=1` | 36/36 geçti, 9,3 dk |
| Vitest | 225/225 geçti |
| Üretim derlemesi ve `node scripts/offline.mjs` | Geçti |

İlk tarayıcı turunda uzak ağaçların boyunu sınayan test kaldı (35/36), ağaç geçişi düzeltilip paketin tamamı yeniden çalıştırıldı. Bir Vitest turunda, başka programlar işlemciyi doldururken 7 uzun test 5 saniyelik süre sınırını aştı. Yapay yükle aynı sayıda zaman aşımı yeniden üretildi, hiçbirinde yanlış sonuç yoktu.

Yedi görüntü 1920×1080 çekildi: pist, kıyı, vadi, bulut, gün batımı, kokpit ve yaklaşma. Betik konsol hatası, ağ hatası veya kaza görmedi. Bulunan kusurlar ve düzeltmeler `DEVELOPMENT_LOG.md` dosyasında.

### GPU süresi

Apple M4, Chromium, `node scripts/terrain-bench.mjs --gpu --sea`. Ortanca değerler, ms. Ölçüm, ağaç geçişinin son hâlinden önceki sürümle yapıldı.

| Rota (dengeli, 1920×1200) | Önce | Sonra |
|---|---|---|
| Park | 4,88 | 4,86 |
| Slalom | 4,03 | 4,26 |
| Kıyı | 4,60 | 4,06 |
| Göl | 4,90 | 4,15 |
| Dağ | 4,72 | 4,18 |
| Orman | 5,58 | 4,68 |
| Kumsal | 5,10 | 4,47 |

Uçuş görünümleri 60, park ve tasarruf 30 FPS'te kaldı. Tek turluk ölçümde farkların çoğu ölçüm oynaması sayılmalı, hızlanma iddiası yok. Aynı turda tasarruf modunda orman 1,70'ten 2,68 ms'ye çıktı. Sabit kamerada üç tekrarla, ağaç geçişinin son hâliyle bakılınca artış görülmedi: orman 1,60–1,84 → 1,56–1,88 ms, kıyı 1,56–1,80 → 1,22–1,58 ms, göl 1,50–1,77 → 1,31–1,72 ms.

## 2027-01-02 — 5.2 Tarayıcı senaryoları

| Kontrol | Sonuç |
|---|---|
| Playwright Chromium, `--workers=1` | 36/36 geçti, 9,4 dk |
| Vitest | 225/225 geçti |
| `node scripts/soak.mjs 10` | Geçti, 15 tur |
| Üretim derlemesi ve `node scripts/offline.mjs` | Geçti |

Meydan turunda C172 yaklaşık 248. saniyede piste değdi ve pist ortasının 3 m yanında durdu. Tur boyunca hiç uyarı çıkmadı, iniş sert sayılmadı.

### Bellek

Masaüstü Chromium, 1440×900. Her turda uçak, rota, hava ve görüntü kalitesi değişti, harita, beş kamera ve ana menü açıldı. Ölçümler çöp toplamadan sonra aynı park konumunda alındı.

| | İlk tur | Son tur | En yüksek |
|---|---|---|---|
| JS belleği (MB) | 14,4 | 14,4 | 15,4 |
| Canlı JSBSim kopyası | 1 | 1 | 1 |
| JSBSim belleği (MB) | 16,3 | 16,3 | 16,3 |
| DOM düğümü | 1031 | 1036 | 1036 |
| Olay dinleyicisi | 108 | 108 | 108 |
| GPU geometrisi | 126 | 128 | 128 |
| GPU dokusu | 25 | 25 | 25 |
| Gölgelendirici programı | 48 | 48 | 48 |

Kıyı turundaki ölçümlerde kare hızı 60 FPS'te kaldı. İlk 10 dakikalık deneme geometri ve program artışı bildirdi. O sürüm her turda kamerayı yalnız bir kez değiştirdiği için ölçümler farklı kameralarla alınıyordu. Her tur beş kamerayı da gezince artış kalmadı.

### Kapsam dışı

- Senaryolar C172 ile sınandı. Diğer uçakların uçuş zarfı 5.1 testlerinde.
- Bellek telefonda ve 10 dakikadan uzun uçuşta ölçülmedi. GPU belleği bayt olarak değil, kaynak sayısıyla izlendi.
- Kaza ekranı gerçek dalışlarla sınandı. Beş kaza nedeninin her biri tarayıcıda ayrı ayrı üretilmedi.

## 2027-01-02 — 5.1 Fizik test paketi

| Kontrol | Sonuç |
|---|---|
| Vitest (24 dosya) | 225/225 geçti, 24 sn |
| Playwright Chromium, `--workers=1` | 30/30 geçti |
| Üretim derlemesi ve `node scripts/offline.mjs` | Geçti |

### Ölçülen performans

Deniz seviyesi, sakin hava, başlangıç yakıtı (%79). Değerler yardımsız uçuş modelinden alındı.

| | C172 | Poyraz S | Toros ST | Şimşek X |
|---|---|---|---|---|
| Stall, flapsız / tam flap (kt) | 49 / 41 | 50 / 41 | 44 / 37 | 49 / 41 |
| Yerden kesilme (m) | 438 | 395 | 357 | 315 |
| 15 m yüksekliği aşma (m) | 840 | 742 | 732 | 609 |
| 75 kt'de tam gaz tırmanış (fpm) | 633 | 882 | 566 | 1255 |
| %75 gazda düz uçuş (kt) | 100 | 119 | 88 | 148 |
| Tam gazda düz uçuş (kt) | 124 | 146 | 108 | 183 |
| En iyi süzülme oranı | 10,1 | 11,0 | 9,4 | 13,7 |
| Tırmanışın 100 fpm'e düştüğü irtifa (ft) | 14.800 | 19.700 | 13.900 | 26.200 |

Son satır 250 m adımlarla ölçüldü.

### Testlerin duyarlılığı

Modele bilerek dört hata eklendi. Eski uçuş adaptörü, ters işaretli indüklenmiş sürükleme, kaldırılmış kuyruk etkisi ve ters doğu rüzgârı denemelerinin her biri en az dört testi düşürdü. Değişiklikler geri alındı.

### Bilinen sapmalar

- Sabit hatveli pervane tam gaz düz uçuşta motorun 2700 devir sınırını aşar. C172 2890, Şimşek X 3500 devire çıkar. Motor bundan zarar görmez.
- İndüklenmiş sürükleme katsayısı dört uçakta aynı. Kısa kanatlı Şimşek X bu yüzden benzer gerçek uçaklardan daha iyi süzülür.
- Viril (spin) ayrıca doğrulanmadı.
