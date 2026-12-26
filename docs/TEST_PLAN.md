# TEST PLAN

Sonuçlar `TEST_REPORT.md`'ye yalnızca gerçekten çalıştırıldıktan sonra yazılır.

## A. Fizik birim testleri (Vitest, headless FDM)
| Test | Kabul kriteri (yaklaşık C172) |
|---|---|
| Pist hızlanması | Tam gazda ~55 KIAS'a ~300–450 m içinde ulaşma |
| Kalkış | Rotasyon ~55 kt; <45 kt'da havalanmama |
| Düz uçuş | ~2400 RPM'de ~100–115 KTAS, VS ±100 fpm (trimli) |
| Tırmanış | Vy ~74 kt'da deniz seviyesinde ~600–750 fpm |
| Süzülme | Motor kapalı ~68 kt'da süzülme oranı ~9:1 |
| Stall | Flapsız ~48 KIAS, full flap ~40 KIAS civarı; AoA ~16° üstünde CL düşüşü |
| Stall toparlanma | Burun aşağı + gaz ile <300 ft kayıpla toparlanma |
| Koordinesiz dönüş | 30° yatışta irtifa kaybı (elevator sabit) |
| Fren | 60 kt'dan tam duruş; dengeli |
| Determinizm | Aynı girdi dizisi → aynı durum |

## B. Tarayıcı testleri (Playwright, Chromium)
Uygulama `window.__ALTITUDE_TEST__` gibi yalnızca dev/test build'de açık bir API sunar (durum okuma, girdi enjekte etme).
- Yükleme: konsol hatası yok, 404 asset yok
- Ana menü butonları
- Pistte / havada başlama
- Gaz → hız artışı; kalkış; düz uçuş; sola/sağa dönüş
- Motor kapat → süzülme; stall gözlemi + toparlanma
- Arazi çarpışması → kaza durumu; R ile sıfırlama
- İniş + fren ile duruş
- Kamera değiştirme, duraklatma, grafik presetleri
- HUD değerleri = FDM durumu
- Bellek: 10 dk uçuş sonrası JS heap / GPU kaynak sayısı trendi

## C. Zorunlu ekran görüntüleri
1. Pistte kalkış pozisyonu 2. Alçak kıyı uçuşu 3. Dağ vadisi 4. Bulut içinde/üstünde yüksek irtifa 5. Gün batımı 6. Kokpit 7. İniş yaklaşması

Her biri için kontrol: yüzen obje, arazi dikişi, doku tekrarı, uçak ölçeği, gölge hataları, ışık, eksik malzeme, kamera clipping, renkler, boş sahne, UI çakışması.

## D. Performans
Bu Mac'te Low/Medium/High/Ultra için ortalama FPS ve frame time (F3 paneli + Playwright tracing). Ölçülmeyen donanım için iddia yok.
