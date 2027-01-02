# TASKS

## 📍 KALDIĞIMIZ YER
| | |
|---|---|
| **Şu anki faz** | Faz 5 — QA |
| **Son tamamlanan adım** | **5.5** İndirme boyutu ve açılış süresi |
| **Sıradaki adım** | **5.6** Dokümanlar |
| **Bekleyen (kullanıcı)** | 5.6'ya geçiş için onay. Hazır GLB isteğe bağlı. |
| **Çalıştırma ve yayınlama** | [Statik yayın, Docker Compose ve Vite komutları](README.md) |
| **Son güncelleme** | 2027-01-02 |

**Nasıl devam edilir:** Yeni oturumda "kaldığımız yerden devam" demen yeterli → bu tablo okunur, sıradaki adım yapılır, test edilir, tablo + `DEVELOPMENT_LOG.md` güncellenir, onayın beklenir.

### İlerleme
```
Faz 0 Hazırlık        ████████░░ 5/6  (harici GLB isteğe bağlı)
Faz 1 Oynanabilir     ██████████ 10/10
Faz 2 Dünya           ██████████ 9/9
Faz 3 Görsel kalite   ██████████ 7/7
Faz 4 Sürükleyicilik  ██████████ 7/7
Faz 5 QA              ████████░░ 5/6
TOPLAM                          43/45
```

---

Durum işaretleri: `[ ]` bekliyor · `[~]` devam · `[x]` bitti · `[!]` bloklu
Kural: Her madde küçük, tek oturumda bitirilebilir ve sonunda oyun çalışır durumda olmalı.

## Faz 0 — Hazırlık
- [x] Şartnameyi özetle → `docs/SPEC.md`
- [x] İhtiyaç & karar listesi → `docs/REQUIREMENTS_AND_DECISIONS.md`
- [x] Görev listesi, geliştirme günlüğü, asset kredisi şablonu, test planı
- [x] Kullanıcı onayı: açık kararlar (D1–D7)
- [ ] İsteğe bağlı harici GLB. Yerel C172, Poyraz S, Toros ST ve Şimşek X ile uçuş için indirme gerekmiyor.
- [x] `git init`, `.gitignore`

## Faz 1 — Oynanabilir temel
- [x] 1.1 Vite + TS + Three iskeleti, render loop, `src/` modül yapısı, ESLint/Prettier, Vitest
- [x] 1.2 Sabit adımlı (120 Hz) sim döngüsü + interpolasyon; `FlightDynamics` arayüzü
- [x] 1.3 JSBSim wasm spike (zaman kutulu) → karar D1
- [x] 1.4 FDM implementasyonu (JSBSim veya 6-DOF) + birim testleri (kalkış hızı, süzülme, stall)
- [x] 1.5 Düz zemin + 1500 m pist, iniş takımı yay-sönüm, fren, burun tekerleği yönlendirme
- [x] 1.6 Prosedürel C172 (TC-ALT) + kontrol yüzeyi bağlama
- [x] 1.7 Klavye girişi (yumuşatmalı), ASSISTED/REALISTIC
- [x] 1.8 Takip kamerası (yay tabanlı)
- [x] 1.9 Temel HUD (IAS, ALT, VS, HDG, RPM, gaz, flap) + F3 paneli
- [x] 1.10 Playwright kurulum + duman testi + kalkış/iniş senaryosu ✅ Faz 1 kabul

## Faz 2 — Dünya

P ile açılan menüden ana meydanı, adayı veya yaylayı seç. Uçuşa havada başlamak için Kıyı turu, Göl vadisi veya Zirveler seçeneklerini kullan. R son seçilen piste döndürür. F3 panelinde çizim istatistikleri ve yerden yükseklik bulunur.

- [x] 2.1 Deterministik yükseklik fonksiyonu (fraktal + ridged + warp) — worker'da bake
- [x] 2.2 Hidrolik erozyon (offline/worker) + kıyı/ada maskesi
- [x] 2.3 Chunk + quadtree LOD + dikiş (skirt/morph) + frustum culling
- [x] 2.4 Arazi zemin sorgusu = render kaynağı; çarpışma/kaza tespiti
- [x] 2.5 Havalimanı düzleştirme (ana + ikincil + dağ pisti), pist işaretleri
- [x] 2.6 Biyom haritası: orman, tarla, kum, kaya, kar
- [x] 2.7 Instanced ağaçlar (LOD + impostor)
- [x] 2.8 Nehir/göl, yollar (spline), köyler, kasaba, landmark'lar
- [x] 2.9 Basit okyanus düzlemi (Faz 3'te shader)

### Uçak seçimi

Masaüstünde sol üstteki uçak adına tıkla veya P tuşuna bas. Telefonda duraklatma düğmesine dokun. **Yeni uçuş** altında uçak seçip bir meydana veya hava rotasına bas. **Devam et** mevcut uçuşu sürdürür. **Piste dön** seçtiğin uçakla son meydana döner. Uçuş sırasında R etkin uçağı aynı meydana getirir.

| Uçak | Özellik | Yardımlı modda burnu kaldır |
|---|---|---|
| C172 · TC-ALT | Üstten kanatlı eğitim uçağı | 55 kt |
| Poyraz S · TC-POY | Alçak kanat, iki koltuk, sportif uçuş | 55 kt |
| Toros ST · TC-TOR | Geniş kanat, büyük lastik, kısa pist | 50 kt |
| Şimşek X · TC-SMX | Kısa kanat, akrobasi ve keskin dönüş | 55 kt |

**Akrobasi için** P → Şimşek X → Kıyı turu’nu seç. Yardımlı modda küçük düzeltmeler için kısa bas. Takla için ↓, sol tono için ←, sağ tono için → tuşunu basılı tut. Tuşu bıraktığında uçak toparlamaya başlar. ↓ ile bir yan oka birlikte basmak keskin dönüş yaptırır. Telefonda kolu tam aşağı veya tam yana çekip tut. Çapraz aşağı çekmek dönüşü daraltır.

Akrobasiye düz uçuşta, yerden en az 100 m yüksekte ve en az 115 kt hızda başla. Motor çalışır, gaz en az %70 ve flaplar kapalı olmalı. Kalkıştan beri ↓ basılıysa düz uçuşa geçip tuşa tekrar bas. T ile Gerçekçi moda geçtiğinde kumandaları doğrudan yönetirsin.

**Dar dönüşü denemek için** Poyraz S ile Kıyı turu’nu aç. Yardımlı modda flapları kapalı tut. ← veya → ile yatış yap, dönüşü daraltmak için aynı anda ↓ tuşunu basılı tut. Telefonda kolu çapraz aşağı çek. Düşük hızda ve yere yakınken ek yatış azalır. Kumandayı bırakınca uçak kanatlarını düzeltir.

## Faz 3 — Görsel kalite

Her adımda aynı rotalarda FPS ve p95 kare süresini önceki sürümle karşılaştır. Desteklenen cihazlarda GPU süresini de ölç. Sonuçları `DEVELOPMENT_LOG.md` dosyasına yaz ve sonraki adım için onay bekle.

- [x] 3.1 Renk yönetimi, HDR, ACES ton eşleme ve sRGB çıkışı
- [x] 3.2 Atmosfer + güneş konumu + gün döngüsü. Takram değerlendirildi, indirme boyutu için sahnenin kendi Rayleigh ve Mie hesabı kullanıldı.
- [x] 3.3 İki kademeli CSM, yakın ağaç gölgeleri ve uçak temas gölgesi
- [x] 3.4 Arazi PBR malzemeleri (yükseklik/eğim blend, triplanar, detail normal, anti-tiling)
- [x] 3.5 Hacimsel bulutlar, arazi gölgeleri ve tasarruf modu için hafif bulut katmanı
- [x] 3.6 Okyanus yüzeyi (Gerstner dalgaları, Fresnel yansıması, güneş parıltısı, köpük, derinlik rengi)
- [x] 3.7 Bloom, kenar yumuşatma (MSAA, desteklenmediğinde SMAA) ve hafif renk düzenlemesi

## Faz 4 — Sürükleyicilik
- [x] 4.1 Kokpit kamerası + panel göstergeleri
- [x] 4.2 Devre bağlı pervane bulanıklığı, tekerlekler, amortisörler, motor ve pist titreşimi, seyir ışıkları ve iniş farları
- [x] 4.3 Uçuş sesleri (marş, motor, pervane, rüzgâr, tekerlek, temas, stall, ortam), kokpit akustiği ve ses kontrolleri
- [x] 4.4 Beş hava seçeneği, görüş, ışık, rüzgâr, türbülans, kokpit titreşimi, yağmur ve hava sesleri
- [x] 4.5 Diğer kameralar (yakın, kanat, orbit), FOV/zoom
- [x] 4.6 Mini harita + tam harita
- [x] 4.7 Yükleme aşamaları, hata sonrası yeniden deneme, canlı ana menü, saklanan ayarlar, öncelikli uçuş uyarıları ve gamepad

## Faz 5 — QA
- [x] 5.1 Fizik test paketi (dört uçak, sonuçlar `docs/TEST_REPORT.md`)
- [x] 5.2 Playwright senaryoları ve 10 dakikalık bellek uçuşu (bkz. `docs/TEST_PLAN.md`)
- [x] 5.3 7 zorunlu ekran görüntüsü (`node scripts/screenshots.mjs`) ve eleştirel görsel inceleme
- [x] 5.4 Profilleme, dört kalite düzeyi, otomatik kalite, bellek sızıntısı kontrolü
- [x] 5.5 İndirme boyutu ve açılış süresi. Projede GLB veya doku dosyası olmadığı için Meshopt ve KTX2 kullanılmadı. Harici GLB eklenirse yeniden ele alınır
- [ ] 5.6 Dokümanlar: README, ARCHITECTURE, PHYSICS, TEST_REPORT, deploy
