# Geliştirme İçin Gerekenler & Açık Kararlar

Son güncelleme: 2026-12-27 · Durum: **Faz 0 — Hazırlık**

## 1. Ortam (doğrulandı)
| Öğe | Durum |
|---|---|
| Çalışma klasörü | `/Volumes/Main/Project-Main/flight-sim` — başlangıçta boştu |
| Node.js | v26.15.1 ✅ |
| npm | 11.21.3 ✅ |
| Git | Repo yoktu → `git init` yapılacak |
| Tarayıcı testi | Playwright (Chromium) kurulacak — `npx playwright install chromium` ağ ister |

## 2. Senden gerekenler (bloklayıcı / önemli)

### 2.1 Ağ erişimi izni 🔴
`npm install`, Playwright tarayıcı indirmesi, Poly Haven / ambientCG asset indirmeleri ağ gerektiriyor. Bu komutlar için sandbox dışı çalıştırma onayı vermen gerekecek.

### 2.2 Uçak modeli — Sketchfab 🔴
Sketchfab indirmeleri **giriş yapılmış hesap** gerektirir; bunu ben yapamam (kimlik bilgisi kullanmam).
- Önerilen: **"FREE Cessna 172SP" (NLM-Group)** — kokpitli, 2K PBR doku, sayfada CC BY olarak görünüyor (lisansı sayfada sen teyit et).
- Alternatif: **"Cessna 172KR with cockpit ver III"** — lisansını sayfada kontrol et.
- Yapman gereken: modeli **glTF** formatında indirip `assets-src/aircraft/` klasörüne koymak + sayfadaki lisans/yazar bilgisini bana iletmek.
- Model gelene kadar: detaylı prosedürel bir C172 (kutu-silindir değil, lofted gövde + airfoil kanat) geçici olarak kullanılır ve `ASSET_CREDITS.md`'de "eksik" olarak işaretlenir.

### 2.3 Test donanımı 🟡
GTX 1650 / Ryzen 5500U üzerinde ölçüm yapamam. Bu Mac'te ölçüm yapılacak; diğer donanımlar için F3 panelinden alacağın değerleri raporlara ekleriz.

## 3. Kütüphane değerlendirmesi (ön inceleme — kurulumda tekrar doğrulanacak)
| Kütüphane | Lisans | Ön karar | Not |
|---|---|---|---|
| `three` | MIT | ✅ | Takram paketlerinin desteklediği sürüme sabitlenecek |
| `postprocessing` | Zlib | ✅ | Takram paketleri buna peer-dep |
| `@takram/three-atmosphere` | MIT | ✅ aday | Rayleigh/Mie, sky, aerial perspective, sun/sky light |
| `@takram/three-clouds` | MIT | ✅ aday | Volumetrik, temporal; ağır — Low/Medium için fallback gerekli |
| `@0x62/jsbsim-wasm` | SDK: MIT, JSBSim: **LGPL-2.1** | ✅ kabul (D1) | `1.2.4-beta.4`: 120 Hz adım ~13.5 µs, `.wasm` 493 kB gzip, Node + Vite/Chromium doğrulandı |
| JSBSim `c172p/c172x` XML | **GPL-2.0** (denetlendi) | ❌ reddedildi | Upstream `c172x.xml` GPL olduğu için kullanılmaz; açık literatürden clean-room C172 XML yazılacak |
| `three-mesh-bvh` | MIT | ✅ | Bina/uçak raycast & çarpışma |
| `three-custom-shader-material` | MIT | ✅ aday | Arazi/su shader'ını PBR üzerine genişletmek için |
| `simplex-noise` | MIT | ✅ | Deterministik (seeded PRNG ile) |
| `meshoptimizer` / `gltf-transform` | MIT | ✅ (dev) | GLB sıkıştırma, KTX2 için `toktx`/`basisu` gerekebilir |

**Risk:** Takram paketleri ECEF/jeodezik koordinat varsayıyor; 40 km'lik yerel düz dünyamızla eşlemek için bir referans enlem/boylam seçip yerel ENU ↔ ECEF dönüşümü yapılacak. Spike'ta doğrulanacak.

## 4. Açık kararlar (önerilerim varsayılan kabul edilir, itiraz edersen değişir)
| # | Karar | Önerim |
|---|---|---|
| D1 | FDM | ✅ **Karar verildi (1.3):** `@0x62/jsbsim-wasm` (120 Hz'de ~13.5 µs/adım, LGPL-2.1) + kendi orijinal clean-room C172 XML tanımımız (upstream GPL XML'ler kullanılmaz). `FlightDynamics` arayüzü korunur. |
| D2 | Arazi kaynağı | Tamamen prosedürel (seed) + offline bake edilmiş heightmap (Float16, worker'da). Gerçek DEM opsiyonel ileri adım. |
| D3 | Dünya ölçeği | 40×40 km, chunk 1 km, quadtree LOD; floating origin kamerada. |
| D4 | Bulut | 3.5'te mevcut Three.js sahnesi ve yerel metre koordinatları kullanıldı. Dengeli HDR modunda düşük çözünürlüklü hacimsel çizim ve önceki kareden örnekleme, tasarrufta ve HDR desteği yokken gökyüzünde hareketli bir katman var. Takram ve ek doku indirmeleri gerekmedi. |
| D5 | Ses | Prosedürel sentez (Web Audio) + bulunursa CC0 kayıtlar (motor, rüzgar). |
| D6 | UI | Saf TS + CSS, framework yok. |
| D7 | Asset deposu | Orijinaller `assets-src/` (git'e girmez, LFS opsiyonel), optimize edilmiş çıktılar `public/assets/`. |

## 5. Gerçekçi beklenti
Tam şartname, profesyonel bir ekip için aylar süren bir kapsam. Plan: her fazın sonunda **oynanabilir** bir sürüm; küçük adımlar, her adımın sonunda onay. Öncelik sırası: oynanabilirlik → uçak/fizik → arazi/havalimanı → atmosfer/bulut/su → ses/UI cilası → performans/test.
