# TASKS

## 📍 KALDIĞIMIZ YER
| | |
|---|---|
| **Şu anki faz** | Faz 1 — Oynanabilir temel |
| **Son tamamlanan adım** | **1.5** Düz zemin + 1500 m pist, iniş takımı yay-sönüm, fren, burun tekerleği yönlendirme |
| **Sıradaki adım** | **1.6** Geçici uçak modeli (prosedürel C172 veya indirilen GLB) + kontrol yüzeyi bağlama |
| **Bekleyen (kullanıcı)** | Uçak modeli indirme (Sketchfab) — bloklamaz |
| **Son güncelleme** | 2026-12-27 |

**Nasıl devam edilir:** Yeni oturumda "kaldığımız yerden devam" demen yeterli → bu tablo okunur, sıradaki adım yapılır, test edilir, tablo + `DEVELOPMENT_LOG.md` güncellenir, onayın beklenir.

### İlerleme
```
Faz 0 Hazırlık        ████████░░ 5/6  (uçak modeli bekleniyor)
Faz 1 Oynanabilir     █████░░░░░ 5/10
Faz 2 Dünya           ░░░░░░░░░░ 0/9
Faz 3 Görsel kalite   ░░░░░░░░░░ 0/7
Faz 4 Sürükleyicilik  ░░░░░░░░░░ 0/7
Faz 5 QA              ░░░░░░░░░░ 0/6
TOPLAM                          10/45
```

---

Durum işaretleri: `[ ]` bekliyor · `[~]` devam · `[x]` bitti · `[!]` bloklu
Kural: Her madde küçük, tek oturumda bitirilebilir ve sonunda oyun çalışır durumda olmalı.

## Faz 0 — Hazırlık
- [x] Şartnameyi özetle → `docs/SPEC.md`
- [x] İhtiyaç & karar listesi → `docs/REQUIREMENTS_AND_DECISIONS.md`
- [x] Görev listesi, geliştirme günlüğü, asset kredisi şablonu, test planı
- [x] Kullanıcı onayı: açık kararlar (D1–D7)
- [!] Uçak modeli indirme (Sketchfab, kullanıcı) — prosedürel fallback ile bloklamaz
- [x] `git init`, `.gitignore`

## Faz 1 — Oynanabilir temel
- [x] 1.1 Vite + TS + Three iskeleti, render loop, `src/` modül yapısı, ESLint/Prettier, Vitest
- [x] 1.2 Sabit adımlı (120 Hz) sim döngüsü + interpolasyon; `FlightDynamics` arayüzü
- [x] 1.3 JSBSim wasm spike (zaman kutulu) → karar D1
- [x] 1.4 FDM implementasyonu (JSBSim veya 6-DOF) + birim testleri (kalkış hızı, süzülme, stall)
- [x] 1.5 Düz zemin + 1500 m pist, iniş takımı yay-sönüm, fren, burun tekerleği yönlendirme
- [ ] 1.6 Geçici uçak modeli (prosedürel C172 veya indirilen GLB) + kontrol yüzeyi bağlama
- [ ] 1.7 Klavye girişi (yumuşatmalı), ASSISTED/REALISTIC
- [ ] 1.8 Takip kamerası (yay tabanlı)
- [ ] 1.9 Temel HUD (IAS, ALT, VS, HDG, RPM, gaz, flap) + F3 paneli
- [ ] 1.10 Playwright kurulum + duman testi + kalkış/iniş senaryosu ✅ Faz 1 kabul

## Faz 2 — Dünya
- [ ] 2.1 Deterministik yükseklik fonksiyonu (fraktal + ridged + warp) — worker'da bake
- [ ] 2.2 Hidrolik erozyon (offline/worker) + kıyı/ada maskesi
- [ ] 2.3 Chunk + quadtree LOD + dikiş (skirt/morph) + frustum culling
- [ ] 2.4 Arazi zemin sorgusu = render kaynağı; çarpışma/kaza tespiti
- [ ] 2.5 Havalimanı düzleştirme (ana + ikincil + dağ pisti), pist işaretleri
- [ ] 2.6 Biyom haritası: orman, tarla, kum, kaya, kar
- [ ] 2.7 Instanced ağaçlar (LOD + impostor)
- [ ] 2.8 Nehir/göl, yollar (spline), köyler, kasaba, landmark'lar
- [ ] 2.9 Basit okyanus düzlemi (Faz 3'te shader)

## Faz 3 — Görsel kalite
- [ ] 3.1 Renk yönetimi, HDR, tonemap, post-fx zinciri (postprocessing)
- [ ] 3.2 Atmosfer (takram) + güneş konumu + gün döngüsü
- [ ] 3.3 CSM gölgeler + kontakt gölge
- [ ] 3.4 Arazi PBR malzemeleri (yükseklik/eğim blend, triplanar, detail normal, anti-tiling)
- [ ] 3.5 Volumetrik bulutlar + fallback
- [ ] 3.6 Okyanus shader (Gerstner, Fresnel, glint, köpük, derinlik rengi)
- [ ] 3.7 Bloom, AA (SMAA/TAA), hafif grading

## Faz 4 — Sürükleyicilik
- [ ] 4.1 Kokpit kamerası + panel göstergeleri
- [ ] 4.2 Pervane disk blur, tekerlek, amortisör, titreşim, ışıklar
- [ ] 4.3 Ses motoru (motor, pervane, rüzgar, tekerlek, temas, stall, ortam)
- [ ] 4.4 Hava presetleri (görüş, ışık, rüzgar, türbülans, yağmur)
- [ ] 4.5 Diğer kameralar (yakın, kanat, orbit), FOV/zoom
- [ ] 4.6 Mini harita + tam harita
- [ ] 4.7 Ana menü (canlı arka plan), yükleme ekranı, ayarlar, uyarılar, gamepad

## Faz 5 — QA
- [ ] 5.1 Fizik test paketi tamamla
- [ ] 5.2 Playwright senaryoları (bkz. `docs/TEST_PLAN.md`)
- [ ] 5.3 7 zorunlu ekran görüntüsü + eleştirel görsel inceleme
- [ ] 5.4 Profilleme, adaptif kalite, bellek sızıntısı kontrolü
- [ ] 5.5 Asset optimizasyonu (Meshopt, KTX2)
- [ ] 5.6 Dokümanlar: README, ARCHITECTURE, PHYSICS, TEST_REPORT, deploy
