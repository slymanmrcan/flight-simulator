# ALTITUDE — Ürün Şartnamesi (Özet)

> Orijinal görev metninin yoğunlaştırılmış, bağlayıcı özeti. Bölüm numaraları orijinal metinle aynıdır.
> Bu dosya context pencereleri arasında "gerçeğin kaynağı" olarak kullanılır.

## 1. Vizyon
- Tarayıcıda çalışan, açık dünya, **huzurlu serbest uçuş** simülatörü. Görev / skor / ilerleme / savaş **yok**.
- Sinematik, foto-gerçekçiye yakın görsellik. Kaçınılacaklar: çizgi film, low-poly, flat-shaded arazi, kutu-silindir uçak, tekrar eden ağaçlar, aşırı doygun renk, neon, fazla UI.
- Orijinal oyun, yalnızca yasal olarak yeniden kullanılabilir asset.

## 2. Teknoloji
- Three.js · TypeScript · Vite · WebGL2 · GLSL · Web Audio · glTF/GLB · Meshopt/Draco · KTX2 · Web Worker.
- React **yok** (zorunlu gerekçe olmadıkça).
- Değerlendirilecek: `@0x62/jsbsim-wasm`, `three-mesh-bvh`, `three-custom-shader-material`, `postprocessing`, `simplex-noise`, `@takram/three-atmosphere`, `@takram/three-clouds`.
- Çıktı: backend'siz statik site, ücretli API yok.

## 3. Asset stratejisi
- Önce hazır asset ara: Poly Haven, ambientCG, Sketchfab (CC0/CC BY), OpenGameArt, kamu malı DEM, lisansı doğrulanmış GitHub repoları.
- Uçak adayları (C172 benzeri):
  - https://sketchfab.com/3d-models/cessna-172kr-with-cockpit-ver-iii-e104f0a64da5499d9b8b9d60dc896cf8
  - https://sketchfab.com/3d-models/free-cessna-172sp-c9cadc2f026946da8cf9715a683739e9
- Her 3. parti asset → `ASSET_CREDITS.md` (URL, yazar, lisans, değişiklik). Asset'ler lokal saklanır.
- İndirilmemiş asset indirilmiş gibi gösterilmez. Erişim yoksa detaylı prosedürel fallback + dokümantasyon.

## 4. Dünya
- ~40×40 km kurgusal kıyı bölgesi; dağlar (≤2500 m), vadiler, falezler, plajlar, adalar, okyanus, nehir, göl, orman, tarla, köy yolları, köyler, kıyı kasabası, **2 havalimanı**, dağ pistleri, landmark'lar.
- Fraktal + ridged noise + domain warp + erozyon + biyom + yükseklik/eğim bazlı malzeme.
- Chunk'lı arazi, mesafe LOD, dikişsiz geçiş, frustum culling, instanced bitki örtüsü, floating origin (gerekirse), seed ile deterministik, arka planda üretim.
- Birim: metre. Render, zemin tespiti ve çarpışma **aynı** yükseklik kaynağını kullanır. Sınır yok — dünya okyanusla çevrili.

## 5. Grafik
- PBR, doğru renk yönetimi, HDR, filmik tonemap, ortam yansımaları, CSM, uçak yakını kontakt gölge, atmosferik perspektif, hafif bloom, AA, ölçülü color grading, detail normal, tiling kırma.
- Rayleigh/Mie atmosfer saçılması. Ayarlanabilir güneş + gün döngüsü (sabah, öğle, altın saat, gün batımı, gece). **Başlangıç: geç öğleden sonra.**

## 6. Bulut & Hava
- İçinden uçulabilen 3B volumetrik bulutlar (ray march, Worley/Perlin-Worley, düşük çözünürlük + temporal reprojection, bulut gölgesi). Zayıf donanım için ucuz fallback.
- Presetler: Açık, Parçalı bulutlu, Kapalı, Hafif yağmur, Rüzgarlı dağ. Hava görüşü, ışığı ve **uçuşu** etkiler.

## 7. Okyanus
- Çok yönlü Gerstner, animasyonlu normal, Fresnel, güneş parıltısı, derinliğe bağlı renk, kıyı köpüğü, ufukta atmosfer karışımı. Tam çözünürlüklü yansıma yerine ucuz yaklaşım.

## 8. Uçak görseli (kahraman asset)
- Gövde, kanat, iniş takımı, cam, koltuklar, gösterge paneli, pervane, aileron/elevator/rudder/flap, nav + iniş ışıkları, gölge, gerçekçi boya.
- Animasyon: RPM'e bağlı pervane + disk blur, kontrol yüzeyleri (gerçek input), tekerlek dönüşü, amortisör, motor titreşimi, türbülansta hafif kokpit titreşimi. Görsel model FDM'den bağımsız.

## 9. Uçuş fiziği
- Önce JSBSim (wasm) dene → başarılıysa yetkili FDM; durumu arcade hareketle ezme.
- Değiştirilebilir `FlightDynamics` arayüzü. Sabit adım **120 Hz**, render'dan bağımsız.
- Fallback: tam 6-DOF (kütle, atalet tensörü, itki, yoğunluk, AoA, sideslip, CL eğrileri, CD0, indüklenmiş sürükleme, stall/post-stall, momentler, sönüm, yüzey etkinliği, pervane, motor gecikmesi, flap, yer etkisi, rüzgar, türbülans, yakıt, iniş takımı, fren, sürtünme). Quaternion, SI birim.
- Davranış kabul kriterleri: pistte doğal hızlanma, kalkış için yeterli hız, tırmanışta hız kaybı, dalışta hız kazancı, motorsuz süzülme, stall + toparlanma, koordinesiz dönüşte irtifa kaybı, yan rüzgar tepkisi, iniş ve tam duruşa kadar fren. Referans: yaklaşık C172. `PHYSICS.md`'de tüm yaklaşımlar.

## 10. Havalimanları & zemin
- Ana: ~1500 m asfalt pist, işaretler (orta hat, eşik, numara), taksi yolu, apron, hangar, terminal, kule, rüzgar tulumu, kenar ışıkları, çit, çevre bitki örtüsü.
- İkincil: kısa kırsal pist, basit hangar, zorlu çevre arazi.
- Pist ve arazi yüksekliği birebir hizalı. Tekerlek çarpışması, süspansiyon, fren, yönlendirme.
- Ayrım: normal / sert / gövde üstü iniş, kaza, suya çarpma. Dağ/arazi/önemli binalardan geçiş yok. Kaza sonrası anında restart.

## 11. Kamera
- Sinematik takip (varsayılan, arkada-hafif yukarıda), yakın takip, kokpit, kanat, serbest orbit.
- Kare hızından bağımsız yay tabanlı yumuşatma, rotasyonel gecikme, mouse orbit, zoom, FOV, opsiyonel ufuk sabitleme, hıza bağlı ince davranış.

## 12. Kontroller
| Tuş | İşlev |
|---|---|
| W / S | Gaz artır / azalt |
| ↑ / ↓ | Burun aşağı / yukarı |
| ← / → | Sola / sağa yatış |
| A / D | Rudder sol / sağ |
| F / V | Flap aç / kapat |
| B | Fren |
| I | Motor çalıştır / durdur |
| L | İniş ışıkları |
| C | Kamera değiştir |
| Mouse / Scroll | Etrafa bak / Zoom |
| H | Kontrol yardımı |
| M | Harita |
| R | Uçağı sıfırla |
| P | Duraklat |
| Esc | Ana menü |

- Gamepad API opsiyonel. Klavye girişleri yumuşatılır.
- **ASSISTED** (stabilizasyon, otomatik rudder koordinasyonu, trim yardımı) / **REALISTIC** (direkt, manuel trim, tam stall). Yardım yalnızca kontrol girişleri üzerinden.

## 13. UI (Türkçe)
- Ana menü: Serbest Uçuş, Pistten Başla, Havada Başla, Havalimanı Seçimi, Hava Durumu, Günün Saati, Grafik Ayarları, Kontroller. Arka plan: apronda park etmiş uçağın canlı sinematik görüntüsü.
- HUD: IAS (kt), irtifa (ft), AGL, VS, heading, yapay ufuk, RPM, gaz %, yakıt, flap, rüzgar yön/hız, mini harita.
- Uyarılar: STALL, DÜŞÜK İRTİFA, AŞIRI HIZ, MOTOR DURDU, SERT İNİŞ, FREN AKTİF.
- Kapatılabilir kontrol rehberi, tüm UI'ı gizleme, gerçek ilerlemeli yükleme ekranı.

## 14. Ses
- Motor çalıştırma, rölanti, RPM'e bağlı motor, pervane, hıza bağlı rüzgar, kokpit boğuklaştırma, tekerlek, temas, stall uyarısı, ortam. **Müzik yok.**

## 15. Performans
- Hedef: GTX 1650 / Ryzen 5 5500U / Apple Silicon, Chromium. **Medium @1080p ≈ 60 FPS** (mümkün olduğunca).
- Low/Medium/High/Ultra: çözünürlük, gölge, arazi detayı, bitki yoğunluğu, görüş mesafesi, bulut, su, post-fx, AA. Adaptif kalite.
- F3 geliştirici paneli: FPS, frame time, draw call, üçgen, chunk sayısı, aktif obje, fizik adımı, konum, hız, AoA, aerodinamik kuvvetler, aktif FDM.
- Ölçülmeden performans iddiası yok.

## 16. Mimari
- `src/{core,physics,aircraft,terrain,environment,atmosphere,weather,water,airports,camera,controls,audio,ui,shaders,assets,debug,utils}`.
- Simülasyon ↔ render ayrımı, güçlü tipler, seed, config dosyaları (uçak, grafik preset, dünya). İleride çoklu uçak/multiplayer'a uygun; multiplayer şimdi yok.

## 17–18. Fazlar & Test
Bkz. [`TASKS.md`](../TASKS.md) ve [`TEST_PLAN.md`](./TEST_PLAN.md).

## 19. Teslimatlar
Kaynak kod, lokal asset'ler, `package.json`, `README.md`, `ASSET_CREDITS.md`, `ARCHITECTURE.md`, `PHYSICS.md`, `TEST_REPORT.md`, statik build, ekran görüntüleri.
Komutlar: `npm install`, `npm run dev`, `npm run build`, `npm run preview`. Statik hosting deploy dokümantasyonu. Uygulanan / kısmi / kalan özellikler açıkça ayrılır.

## 20. Çalışma kuralları
- Gerçekten inşa et; sahte test/ekran görüntüsü/ölçüm yok.
- Her zaman oynanabilir bir sürüm koru. Görsel hedefi sessizce düşürme; ama oynanabilirliği efekt uğruna feda etme.
- `DEVELOPMENT_LOG.md` ve `TASKS.md` sürekli güncel.
- **Kullanıcı kuralı:** İş küçük parçalara bölünür, her parça sonunda onay alınır.
