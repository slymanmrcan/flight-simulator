# TEST REPORT

Yalnızca çalıştırılan testlerin sonuçları yazılır. Kriterler `TEST_PLAN.md` dosyasında.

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
