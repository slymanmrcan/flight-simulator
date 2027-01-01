# TEST REPORT

Yalnızca çalıştırılan testlerin sonuçları yazılır. Kriterler `TEST_PLAN.md` dosyasında.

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
