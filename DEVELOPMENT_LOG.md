# DEVELOPMENT LOG

Her oturum sonunda: ne yapıldı, ne doğrulandı (gerçek komut/çıktı), sıradaki adım.

---

## 2026-12-27 — Oturum 1: Faz 0 hazırlık
**Yapılanlar**
- Çalışma klasörü incelendi: boş, git yok. Node v26.15.1, npm 11.21.3.
- Kütüphaneler için ön web araştırması: takram atmosphere/clouds (MIT, `three` + `postprocessing` peer-dep), jsbsim-wasm (SDK MIT, JSBSim LGPL-2.1, uçak XML lisansları denetlenmeli), Sketchfab "FREE Cessna 172SP" (NLM-Group, CC BY olarak listeleniyor, indirme için giriş gerekli).
- Oluşturulan dokümanlar: `docs/SPEC.md`, `docs/REQUIREMENTS_AND_DECISIONS.md`, `docs/TEST_PLAN.md`, `TASKS.md`, `ASSET_CREDITS.md`, `DEVELOPMENT_LOG.md`.

**Doğrulanmayanlar** — Hiçbir paket kurulmadı, hiçbir asset indirilmedi, kod yazılmadı.

**Sıradaki** — Kullanıcı onayı (D1–D7) → Faz 1.1 proje iskeleti.

---

## 2026-12-27 — Oturum 1 (devam): Adım 1.1 — Proje iskeleti
**Yapılanlar**
- Paketler: `three@0.187.0` (`postprocessing@6.39.6` peer-dep'i `three <0.188` istediği için 0.187'ye sabitlendi), `vite@8.4.6`, `typescript@6.0.3`, `vitest@5.1.2`, `eslint@10`, `typescript-eslint@8`, `prettier@3`.
- Takram paketleri (`three-atmosphere@0.19.1`, `three-clouds@0.7.6`) peerDependencies'te React/R3F listeliyor → Faz 3'te vanilla kullanımın React gerektirmediği doğrulanacak (henüz kurulmadı).
- Dosyalar: `src/core/Engine.ts` (WebGL2 renderer, sRGB, ACES tonemap, `Timer` tabanlı loop, dt clamp, resize), `src/debug/DebugOverlay.ts` (F3: FPS, frame time, draw call, üçgen, geometri/doku), `src/environment/PlaceholderScene.ts` (GEÇİCİ: zemin, 1500 m pist, akşamüstü güneşi, ölçek kutusu), `src/utils/math.ts` (`damp`, `clamp`, `lerp`), `tests/math.test.ts`.
- tsconfig: TS 6'da `baseUrl` deprecated → kaldırıldı, `paths` göreli.

**Doğrulama (gerçek çıktılar)**
- `tsc --noEmit` ✅, `eslint` ✅, `vitest` 3/3 ✅, `vite build` ✅ (JS 533 kB / gzip 132 kB).

**Not** — Sandbox içinde `vite`/`vitest` sessizce exit 255 veriyor (native binding); bu komutlar sandbox dışında çalıştırılıyor.

**Sıradaki** — 1.2 sabit adımlı sim döngüsü + `FlightDynamics` arayüzü.
- Tarayıcı duman testi (`node scripts/smoke.mjs`, headless Playwright Chromium 161, GPU: ANGLE Metal / Apple M4): konsolda hata yok, 404 yok, F3 paneli → 60 FPS, 3 draw call, 16 üçgen. Ekran görüntüsü `screenshots/step-1.1.png` (geçici sahne: zemin, pist, ölçek kutusu).

---

## 2026-12-27 — Oturum 2: Adım 1.2 — Sabit adımlı (120 Hz) sim döngüsü & `FlightDynamics`
**Yapılanlar**
- `src/utils/math.ts`: `Vec3`, `Quat`, sıfır-tahsisli (zero-alloc) `lerpVec3`, en kısa yol `slerpQuat`, `lerpAngle`, `quatFromHeading` ve SI ↔ havacılık birim sabitleri (`MPS_TO_KT`, `M_TO_FT`, `MPS_TO_FPM`).
- `src/physics/FlightDynamics.ts`: SI tabanlı `FlightState`, `ControlInputs`, ortak zemin/rüzgar sorgusu `EnvironmentQuery` (`FLAT_CALM_ENVIRONMENT`), `FlightInitState`, değiştirilebilir `FlightDynamics` arayüzü, sıfır-tahsisli `copyFlightState` / `interpolateFlightState` ve geçici `IdleFlightDynamics` (`idle-stub`).
- `src/core/SimulationLoop.ts`: Sabit `120 Hz` (`dt = 1/120 s`) akümülatör döngüsü, yüksek tazeleme hızlı ekranlarda (144/240 Hz, 0-adımlı kareler) bozulmayan `prevState → currState` `alpha` interpolasyonu, spiral-of-death koruması (`maxSubSteps = 16`), duraklatma ve sıcak FDM değiştirme (`setFdm`).
- `src/main.ts` & `src/environment/PlaceholderScene.ts`: Sim döngüsü render döngüsüne bağlandı, geçici uçak bloğunun poz/oryantasyonu interpole durumdan beslendi; F3 paneline aktif FDM, fizik Hz/adım/α, konum ve IAS/ALT/AoA satırları eklendi.
- `vite.config.ts`: `@types/node` gerektirmeden standart `URL` ile `@` alias çözümlemesi düzeltildi.
- Testler: `tests/math.test.ts` (6 test) ve `tests/simulationLoop.test.ts` (4 test: 30 FPS vs 240 FPS kare hızından bağımsız 120 adım/sn, 0-adımlı kare interpolasyonu, spiral-of-death sınırı, pause).

**Doğrulama (gerçek çıktılar)**
- `npm run typecheck` (`tsc --noEmit`) ✅
- `npm run lint` (`eslint src tests`) ✅
- `npm test` (`vitest run`) → 2 dosya, 10/10 test geçti ✅
- `npm run build` → `dist/assets/index-*.js` 541.38 kB (gzip 134.57 kB) ✅
- Tarayıcı duman testi (`node scripts/smoke.mjs`, Apple M4 / ANGLE Metal): konsol hatası yok, 60 FPS, `FDM: idle-stub`, `Physics: 120 Hz (2 step, α=0.15)`, `Position: 0.0, 1.4, -20.0 m`. Ekran görüntüsü: `screenshots/step-1.2.png`.

**Sıradaki** — 1.3 JSBSim wasm spike (zaman kutulu) → karar D1.

---

## 2026-12-27 — Oturum 2 (devam): Adım 1.3 — JSBSim WASM spike & Karar D1
**Yapılanlar & Bulgular**
- `@0x62/jsbsim-wasm@1.2.4-beta.4` paketi incelendi ve kuruldu (`jsbsim_wasm.wasm` 1.59 MB ham / **493 kB gzip**).
- **Performans ölçümü (Apple M4, Node v26):** WASM ilk yükleme ~18.6 ms; 120 Hz sabit adımda her adımda 8 özellik yazma + `sdk.run()` + 22 özellik okuma toplam **13.5 µs/adım** (1 sn gerçek uçuş başına yalnızca **1.62 ms CPU**).
- **Özellik & arazi doğrulaması:**
  - `FGPiston` (180 HP O-360) + `FGPropeller` (75" sabit hatveli pervane) + 3 noktalı `BOGEY` iniş takımı MEMFS üzerinden sorunsuz yüklendi; pervane torku / sola çekme eğilimi ve statik itki (~652 lbf) doğal çalışıyor.
  - `position/terrain-elevation-asl-ft` **yazılabilir (`RW`)** olarak doğrulandı (yükseltilmiş pistlerde iniş takımı `WOW=1` ile oturuyor). *Bilinen sınır:* C++ `FGGroundCallback` sanal sınıfı embind'de açık olmadığı için JSBSim temas düzlemi normali dikey `(0,1,0)` kabul ediyor; düzleştirilmiş pistlerde (dağ pistleri dahil) birebir doğru, pist dışı dik yamaç/su/engel çarpışmaları adaptör katmanında `EnvironmentQuery.groundAt(x, z)` ile ek olarak denetlenecek.
  - WGS-84 yarıçapı (`6378137 m`) üzerinden `(x, y, z)` ↔ `(lat-gc-rad, long-gc-rad, h-sl-ft)` dönüşümü ve `resetToInitialConditions` 15 km mesafede `<0.001 m` hatayla doğrulandı.
- **Lisans denetimi & Karar D1:**
  - SDK MIT, değiştirilmemiş WASM LGPL-2.1 → `public/THIRD_PARTY_LICENSES.txt` ve `ASSET_CREDITS.md` eklendi.
  - Upstream JSBSim `c172x.xml` ve FlightGear `c172p.xml` dosyaları **GPL-2.0** olduğu için **reddedildi**.
  - **Karar D1:** Yetkili FDM olarak `@0x62/jsbsim-wasm` kabul edildi; uçak/motor/pervane XML tanımları açık havacılık literatürü (NACA 2412 / C172 POH / ders kitabı türevleri) kullanılarak %100 orijinal **clean-room XML** olarak Adım 1.4'te yazılacak.
- **Kod:** `src/physics/jsbsim/loadJsbsim.ts`, `src/physics/jsbsim/jsbsim-wasm.d.ts`, `tests/jsbsimSpike.test.ts` eklendi; `src/main.ts` içinde tarayıcıda streaming WASM yüklemesi F3 paneline (`JSBSim: wasm ready`) bağlandı.

**Doğrulama (gerçek çıktılar)**
- `npm run typecheck` ✅, `npm run lint` ✅
- `npm test` → 3 dosya, 11/11 test geçti (`tests/jsbsimSpike.test.ts` 36 ms) ✅
- `npm run build` → `dist/assets/jsbsim_wasm-*.wasm` (493.01 kB gzip) sorunsuz üretildi ✅
- Tarayıcı duman testi (`node scripts/smoke.mjs`, Chromium + ANGLE Metal): konsol hatası yok, 404 yok, F3 panelinde `JSBSim: wasm ready`, 60 FPS ✅

**Sıradaki** — 1.4 JSBSim `FlightDynamics` adaptörü + clean-room C172 XML + fizik birim testleri (kalkış hızı, düz uçuş, tırmanış, süzülme, stall).

---

## 2026-12-27 — Oturum 3: Adım 1.4 — JSBSim `FlightDynamics` adaptörü, clean-room C172 XML & fizik test paketi
**Yapılanlar**
- **Clean-room C172 XML paketi (`src/aircraft/c172/`):**
  - GPL kaynaklardan bağımsız, açık havacılık literatüründen (NACA 2412 3B kanat eğrileri, Roskam GA kararlılık/kontrol türevleri, NACA 75" 2 palli sabit hatveli pervane $C_T(J)$/$C_P(J)$ tabloları) sıfırdan yazıldı:
    - `xml/skyhawk172.xml`: 174 ft² kanat, 2250 lbs toplam uçuş ağırlığı (2×125 lbs yakıt + mürettebat), 3 noktalı `BOGEY` iniş takımı, yer etkisi (`kCLge`/`kCDge`), stall sonrası $C_L$ düşüşü ve burun-aşağı $C_m$ toparlanma momenti, Vernier gaz kam eğrisi, flap aktüatörü (0–30°) ve burun tekerleği yönlendirmesi (±16°).
    - `xml/cleanroom_o360.xml`: 360 in³ atmosferik 4 silindirli piston motor (180 HP @ 2700 RPM, ~650–750 RPM rölanti).
    - `xml/cleanroom_fp75.xml`: 75" sabit hatveli 2 palli pervane (`C_THRUST` / `C_POWER` tabloları).
- **Koordinat & FDM adaptörü (`src/physics/jsbsim/`):**
  - `coords.ts`: Yerel SI ENU metre (`+X` Doğu, `+Y` İrtifa, `-Z` Kuzey) ↔ JSBSim jeosentrik `(lat, lon, h-sl)` dönüşümü ve JSBSim NED 3-2-1 Euler `(psi, theta, phi)` ↔ Three.js kuaterniyon (`YXZ`) çift yönlü sıfır-tahsisli dönüşümleri.
  - `JsbsimFlightDynamics.ts`: `FlightDynamics` tam implementasyonu (`jsbsim-wasm`); `EnvironmentQuery` zemin yüksekliği, yüzey yuvarlanma sürtünmesi (`asphalt`/`grass`/`dirt`/`rock`) ve 3B rüzgar vektörü köprüsü; motor ateşleme/durdurma, yakıt takibi, dikme sıkışması, stall ve kaza (`crashed`) tespiti; `reset()` üzerinde yakıt tankı ve `simTime(0)` sıfırlaması ile bit-birebir determinizm.
- **Uygulama & F3 entegrasyonu (`src/main.ts`):**
  - Başlangıçta `IdleFlightDynamics` ile ilk kareyi bloklamadan çizip WASM hazır olur olmaz `sim.setFdm(jsbsimFdm)` ile canlı geçiş; F3 paneline aktif FDM (`jsbsim-wasm`), dikey hız (`fpm`), motor (`RPM`, gaz %, yakıt %) ve aerodinamik kuvvetler (`L / D / T / W` kN) eklendi.
- **Fizik birim testleri (`tests/jsbsimFlightDynamics.test.ts`):**
  - `docs/TEST_PLAN.md` §A kapsamındaki 10 yeni test: koordinat/kuaterniyon round-trip (40×40 km), yükseltilmiş pistte (420 m MSL) süspansiyon/rölanti dengesi, pist hızlanması (~308 m'de 55 KIAS, <45 kt yerde kalma, rotasyon ve tırmanış), ~2400 RPM düz uçuş (100–115 KTAS, `|VS| <= 100 fpm`), 74 KIAS deniz seviyesi tırmanış (600–750 fpm), motor kapalı 68 KIAS süzülme (~9:1), flapsız (~48 KIAS) ve tam flaplı (~41 KIAS) stall + <300 ft kayıpla toparlanma, 30° yatışta koordinesiz dönüşte irtifa kaybı, 60 kt'dan frenle düz duruş, bit-birebir determinizm ve baş rüzgarı tepkisi.

**Doğrulama (gerçek çıktılar)**
- `./node_modules/.bin/tsc --noEmit` ✅, `./node_modules/.bin/eslint src tests` ✅
- `npm test` (`vitest run`) → 4 dosya, **21/21 test geçti** (toplam 652 ms) ✅
- `npm run build` → `dist/assets/index-*.js` 660.25 kB (gzip 170.50 kB) + `jsbsim_wasm-*.wasm` (gzip 493.01 kB) ✅
- Tarayıcı duman testi (`node scripts/smoke.mjs`, Chromium + ANGLE Metal / Apple M4): konsol hatası yok, 404 yok, 60 FPS, `FDM: jsbsim-wasm`, `Position: -0.0, 1.4, -20.0 m`, `Engine: 746 RPM · Thr 0% · Fuel 79%`, `Forces: L 0.0 · D 0.00 · T 0.17 · W 10.0 kN`. Ekran görüntüsü: `screenshots/step-1.4.png` ✅

**Sıradaki** — 1.5 Düz zemin + 1500 m pist, iniş takımı yay-sönüm, fren, burun tekerleği yönlendirme.

---

## 2026-12-27 — Oturum 3 (devam): Adım 1.5 — Düz zemin, 1500 m ICAO pist, iniş takımı yay-sönüm, fren & burun tekerleği yönlendirme
**Yapılanlar**
- **Pist veri modeli & ortak zemin sorgusu (`src/airports/`):**
  - `MainAirport.ts`: `MAIN_RUNWAY` (`1500 m × 30 m`, Pist `36/18`, banket + aşım alanı tanımları) ve eşik hizalama yardımcısı `getRunwayThresholdSpawn`.
  - `FlatRunwayEnvironment.ts`: Hem render hem FDM tarafından paylaşılan `EnvironmentQuery` implementasyonu; pist kaplamasında `'asphalt'`, banket/aşım kuşağında `'dirt'`, çevredeki düz ovada `'grass'` döndürür (eğimli/yükseltilmiş pistleri de destekler).
- **1500 m ICAO pist ve zemin görseli (`src/airports/RunwayMesh.ts`, `src/environment/PlaceholderScene.ts`):**
  - Anizotropik filtreli, `polygonOffset` ile z-fighting korumalı yüksek çözünürlüklü prosedürel asfalt kaplama: kenar çizgileri, eşik piyano şeritleri, `36` / `18` pist numaraları, kesikli orta hat, 150/225 m temas bölgesi işaretleri, 300 m hedefleme blokları, lastik aşınma izleri ve sıkıştırılmış banket/aşım tabanı.
  - Düz zemin üzerine hız ve sapma algısını netleştiren doğal tonlu prosedürel çayır dokusu eklendi.
- **İniş takımı, fren ve burun tekerleği yönlendirmesi (`skyhawk172.xml`, `FlightDynamics.ts`, `JsbsimFlightDynamics.ts`, `main.ts`):**
  - `NOSE` ve `LEFT_MAIN`/`RIGHT_MAIN` dikmelerine oleo/yay-çelik geri-sekme sönümü (`damping_coeff_rebound`: `1500` ve `2600 lbs/ft/s`) eklendi; kuyruk sürtmesi (`TAIL_SKID`) ve kanat ucu teması (`LEFT_WINGTIP`, `RIGHT_WINGTIP`) için `STRUCTURE` temas noktaları tanımlandı.
  - Hıza duyarlı bungee burun tekerleği yönlendirmesi: düşük taksi hızlarında dar dönüşler için **±22°**, yüksek hız koşularında (55–60 kt) aşırı sapmayı önlemek için **±4.5°** (`FlightState.noseSteerRad` olarak dışa açıldı).
  - Yüzeye bağlı yuvarlanma ve frenleme sürtünmesi (`asphalt` vs `dirt` vs `grass`) `runIc()` sonrasında da korunacak şekilde bağlandı; temas anı dikey hızına göre normal iniş / sert iniş (`hardLanding`, `> 3.0 m/s`) / kaza (`crashed`, `> 8.5 m/s` veya yüksek hızda kanat ucu çarpması) ayrımı eklendi.
  - F3 paneline `Ground` satırı (`asphalt · WOW 1 · Gear 0.20/0.27/0.26 · Steer 0.0°`) eklendi.
- **Birim testleri (`tests/groundAndRunway.test.ts`):**
  - 5 yeni test: `1500 m × 30 m` asfalt / banket / çim eşlemesi, açılı/yükseltilmiş pist sorgusu, iniş darbesi sönümleme (sekmeden oturma + normal vs sert iniş ayrımı), frenlemede burun dikmesine ağırlık transferi ve asfalt vs çim duruş/yuvarlanma farkı, düşük hız taksi (±22°) vs yüksek hız (55 kt, <7°) bungee burun tekerleği yönlendirmesi.

**Doğrulama (gerçek çıktılar)**
- `./node_modules/.bin/tsc --noEmit` ✅, `./node_modules/.bin/eslint src tests` ✅
- `npm test` (`vitest run`) → 5 dosya, **26/26 test geçti** (720 ms) ✅
- `npm run build` → `dist/assets/index-*.js` 667.86 kB (gzip 173.24 kB) ✅
- Tarayıcı duman testi (`node scripts/smoke.mjs`, Chromium + ANGLE Metal / Apple M4): konsol hatası yok, 404 yok, 60 FPS, 4 draw call, 18 üçgen, `Ground: asphalt · WOW 1 · Gear 0.20/0.27/0.26 · Steer 0.0°`. Ekran görüntüsü: `screenshots/step-1.5.png` ✅

**Sıradaki** — 1.6 Geçici uçak modeli (prosedürel C172 veya indirilen GLB) + kontrol yüzeyi bağlama.

---

## 2026-12-27 — Faz 1, adımlar 1.6–1.10

- **1.6** — `C172Visual.ts` içinde TC-ALT dış modeli, gövde kesitleri ve kanat profillerinden üretildi. Flaplar, aileronlar, dümenler, pervane, burun tekerleği ve süspansiyon fizik verisine bağlı. Düşük güneş, gölge, pist kenar ışıkları ve tarla dokusu yer hızını ve yüksekliği okumaya yardımcı oluyor.
- **1.7** — `FlightControls.ts` her 120 Hz fizik adımının başında klavye komutlarını yumuşatır. Yardımlı mod yerde başı korur, havada yatışı, dümeni ve trimi dengeler, düşük güçte yere yakın alçalmayı yumuşatır. Gerçekçi modda pilot doğrudan kumanda eder. JSBSim konum ve hızın tek kaynağıdır. R ile sıfırlama önceki kumandaları temizler. İki kanadın yer teması da JSBSim'in `contact/unit[4]/WOW` ve `contact/unit[5]/WOW` alanlarından okunur.
- **1.8** — `ChaseCamera.ts` gaz verildiğinde uçağın arkasına geçer. Yay tabanlı yön, yükseklik açısı ve mesafe takibi, fareyle çevirme, tekerlekle yakınlaştırma, C ile ortalama ve yakın takip eklendi.
- **1.9** — Türkçe HUD hava hızı, irtifa, dikey hız, baş, gaz, motor devri, flap ve yakıtı gösterir. H yardım, T uçuş modu, P duraklatma, R piste dönüş, U gösterge gizleme, F3 teknik bilgiler. Yardımlı ilk kalkış için W ile tam gaz verilir, 55 kt'de ↓ yaklaşık üç saniye basılı tutulur. S gazı azaltır, B frenler.
- **1.10** — `npm run test:e2e` yerel Playwright testlerini başlatır. Testler geliştirme sürümündeki telemetriyi yalnızca okur ve uçağı tarayıcıdan klavye ile yönetir. Ekran görüntüleri `screenshots/step-1.10.png` ve `screenshots/step-1.10-flight.png` (Git dışında).

**Doğrulama**

- `npm run typecheck`, `npm run lint`, `npm test` (7 dosya, 37/37), `npm run build` ve değişen kodun biçim kontrolü geçti.
- Playwright Chromium 2/2 geçti. Son koşuda 55 kt pist eşiğinden 326 m ileride görüldü. 56 ft irtifada 65 kt ölçüldü. Gaz kesildikten sonra 1021 m'de normal temas ve frenle yaklaşık 1150 m'de duruş kaydedildi. İkinci senaryo kamera, flap, duraklatma, tam gazdan sıfırlama ve HUD görünürlüğünü sınadı.
- Derlenmiş sürümde `node scripts/smoke.mjs http://127.0.0.1:4173/ screenshots/phase1-f3.png` ile Chromium, Apple M4, 1600×900 pist görünümünde F3 anlık 60 FPS, 90 çizim çağrısı, 61.076 üçgen, JSBSim 120 Hz gösterdi. Konsol veya ağ hatası görülmedi. Vite'ın WASM paketi için verdiği `node:module` uyarısı bu denemede yüklemeyi engellemedi.

**Kapsam** — Tarayıcı uçuşu aynı pist üzerinde düz kalkış ve iniştir. Tam meydan turu sınanmadı. Yer düz, tarla deseni 8 km'de bir tekrarlanıyor. Ufuktaki dağlar gökyüzü efektidir. Üç boyutlu arazi, kokpit ve ses sonraki fazlarda. Sırada 2.1 var.

## 2026-12-27 — Faz 1 sonrası tarayıcı yükü

- Varsayılan dengeli mod uçuşta 60 FPS, hareketsiz parkta 30 FPS hedefliyor. P menüsündeki isteğe bağlı tasarruf modu görüntüyü 30 FPS ve 1.024.000 piksel ile sınırlar. Sayfa yeniden açıldığında dengeli mod seçilir. Arayüz her iki modda da ekran çözünürlüğünde kalır.
- Duraklatma, yardım, kaza veya gizli sekmede sürekli çizim kesilir. Duraklatılmışken boyut veya mod değişikliğinde görüntü bir kez yenilenir. Görünür sekmeye geçince havadaki uçak pilot devam edene dek bekler.
- Göstergeler en fazla saniyede 30 kez güncellenir. Gizli HUD ve F3 için gereksiz DOM güncellemeleri ve metin hesapları atlanır. F3 çizim tamponu boyutunu ve sınırlanmamış kare süresini gösterir.
- Pist ve çevresi önden arkaya çizilir. Küçük ışıkların, kabin koltuklarının ve hızlı dönen pervanenin katı gölgeleri kaldırıldı. Gökyüzünde yalnızca silüetlerin görünebildiği açılarda dağ hesabı yapılır.

**Karşılaştırma** — Apple M4 üzerinde Playwright Chromium, 1440×900 CSS piksel, 2× piksel yoğunluğu, aynı klavye komutları. Park 4 sn, duraklatma 2,5 sn, kalkış sonrası sağa yatış 6,5 sn örneklendi.

| Ölçüm | Önce | Dengeli | Tasarruf |
|---|---:|---:|---:|
| Uçuşta WebGL boyutu | 2880×1800 | 1920×1200 | 1280×800 |
| Sağa yatışta kare/sn | 60 | 60 | 30 |
| Sağa yatışta fizik adımı/sn | 120 | 120 | 120 |
| Sağa yatışta çizim çağrısı/kare | 90 | 77 | 77 |
| Sağa yatışta tarayıcı ana iş parçacığı görev süresi (ms/sn) | 139,9 | 147,9 | 111,0 |
| Sağa yatışta HUD değişikliği/sn | 342 | 101 | 103 |

Parkta dengeli modda ana iş parçacığı görev süresi 157,1 → 84,4 ms/sn, duraklatmada 99,1 → 0,7 ms/sn ölçüldü. Duraklatmada 60 → 0 kare/sn. Tekil ölçümler sırasında dengeli modda aktif dönüşün ana iş parçacığı süresi düşmedi. Piksel ve çizim çağrısı sayıları doğrudan güç tüketimi ölçümü değildir. Farklı cihazlarda ve uzun uçuşta testler Faz 5'te kalıyor.

**Doğrulama** — Tip kontrolü, lint, üretim derlemesi, değişen dosyaların biçim kontrolü, 37 birim/entegrasyon testi ve 3 Playwright senaryosu geçti. Son uçuşta temas pistin 1021. metresinde, duruş 1150. metresinde gerçekleşti. Geçici test kopyasında 30/60/90/120/144/165/240 Hz zaman damgalarıyla iki modda da 120 Hz sabit adım kontrol edildi. Yapay sekme görünürlüğü değişiminde parkta otomatik devam, gaz açıkken duraklatılmış kalma ve P ile devam doğrulandı.

## 2026-12-27 — Faz 2, kıyı dünyası

- **2.1–2.2** — 172 tohumlu 40,96 × 40,96 km sahada 1025 × 1025 yükseklik noktası bulunuyor. Çok ölçekli sırtlar ve kıyı maskesi, damlacık erozyonu, nehir, göl, pistlerin tesviyesi ve biyomlar worker içinde bir kez üretiliyor. Dizi tamponları ana iş parçacığına devredildikten sonra worker kapanıyor. Uçuş motoru bu sırada paralel yükleniyor.
- **2.3** — Tek bir 16 × 16 hücreli ağ farklı ölçeklerde çiziliyor. Dörtlü ağaçtan yalnız görüş alanındaki kara parçaları seçiliyor. Ayrıntı geçişinde ara noktalar üst düzeyin kenar ve köşegenlerine kayıyor. Sabit parçalarda GPU matris yüklemesi tekrarlanmıyor.
- **2.4–2.5** — Fizik ve kamera, yakındaki görünür ağla aynı 40 m hücreler ve aynı üçgen köşegeni üzerinden yükseklik okuyor. JSBSim çarpışma değerlendirmesi eğim normalini hesaba katıyor. Binalar 128 m’lik bloklara ayrılmış yaklaşık dairesel engeller. Ana meydan 8 m, Ada 26 m, Yayla 630 m yüksekte. Pistler sırasıyla 1500, 900 ve 650 m. P menüsünde meydanların yanında Kıyı turu, Göl vadisi ve Zirveler havada başlangıçları bulunuyor. R son seçilen piste döndürüyor.
- **2.6–2.9** — Orman, tarla, kum, kaya ve kar katmanları ile arazi gölgeleri önceden hesaplanıyor. Ağaçlar 81 tekrar kullanılabilir bölgede, yakında çapraz yüzeyler ve uzakta kameraya bakan tek yüzeyle çiziliyor. Beş köy, bir kıyı kasabası, yollar, deniz feneri, çan kulesi ve meydan yapıları var. Göl 115 m yüksekte ve nehirle denize bağlanıyor. Aynı su seviyesindeki kesitleri birleştirmek kıyı ölçümünde suyun katkısını 14.134 üçgenden 2.834’e indirdi.

**Ölçüm** — `node scripts/terrain-bench.mjs`, Apple M4, Playwright Chromium ve ANGLE Metal, 1440 × 900 CSS piksel, 2× piksel yoğunluğu. Üçer saniyelik örnekler alındı. Dengeli modda çizim tamponu 1920 × 1200, tasarrufta 1280 × 800. Önceki düz sahne kıyı koordinatlarında 60,1 FPS ve 17,6 ms p95, gölde 59,9 ve 17,9 ms, dağda 60,2 ve 17,8 ms verdi.

| Son sürüm | FPS | p95 (ms) | Çizim çağrısı | Üçgen | Parça |
|---|---:|---:|---:|---:|---:|
| Ana pistte bekleme | 30,3 | 34,2 | 105 | 119.316 | 79 |
| Kıyı, temel arazi | 60,0 | 17,7 | 77 | 87.136 | 72 |
| Su eklendi | 59,8 | 18,0 | 79 | 89.970 | 72 |
| Yapılar ve yollar eklendi | 60,1 | 17,8 | 84 | 110.768 | 72 |
| Kıyı, ormanlarla birlikte | 60,1 | 17,7 | 98 | 112.352 | 72 |
| Göl | 60,2 | 17,7 | 101 | 125.088 | 80 |
| Dağ | 60,1 | 17,7 | 94 | 128.062 | 77 |
| Yoğun orman, alçak uçuş | 59,9 | 18,0 | 104 | 260.014 | 76 |
| Yoğun orman, tasarruf | 30,3 | 34,5 | 96 | 163.702 | 61 |
| Kıyı, tasarruf | 30,2 | 34,5 | 90 | 100.780 | 52 |

Fizik her iki ayarda 120 Hz sabit adımla çalıştı. Kısa örneklerde zaman aralığının kare sınırlarına denk gelmesi nedeniyle sayaç 120–121 adım/sn gösterdi. Hazır olma süresi bu çalıştırmada 443 ms idi. Worker ölçümünde yükseklik üretimi 90,2 ms, erozyon 13,6 ms, su 1,9 ms, tesviye 4,6 ms, biyomlar 38,3 ms sürdü. Ana iş parçacığında doku ve arazi kurulumu 33,4 ms, su 5,6 ms, yerleşimler 12,8 ms, ormanlar 21,9 ms, pist çizgileri 5,3 ms sürdü. Bu veriler tek cihazdaki kısa geçişleri kapsıyor. Güç tüketimi ve diğer donanımlar ölçülmedi.

**Doğrulama** — Tip kontrolü, lint, biçim kontrolü, 56 Vitest testi, dört Playwright senaryosu ve üretim derlemesi geçti. İlk Playwright turunda uçuş tamamlandı, iki geliştirme modülü isteği başarısız raporlandı. Üç bağımsız yüklemede dosyalar 200 döndü ve aynı testler değiştirilmeden tekrar geçti. Üretim sürümünde Vite’ın JSBSim için verdiği `node:module` uyarısına rağmen F3 ile uçuş motoru doğrulandı, konsol ve ağ hatası görülmedi.

Simülasyon testinde ana, ada ve yayla pistlerinde uçak sırasıyla 423, 424 ve 461. metre civarında 2 m AGL’yi geçti. Gerçek zamanlı tarayıcı testinde ana pistte 55 kt 327. metrede, temas 1023. metrede, tam duruş 1152. metrede gerçekleşti. Ek tarayıcı denemesinde altı başlangıç noktası beş kez dolaşıldı. Her turun sonunda 135 geometri, 19 doku ve 18 WebGL programı ölçüldü. Su ve fener çarpışmasında kaza ekranı ve R ile dönüş çalıştı.

**Sınırlar** — Tek tek ağaçlarda çarpışma yok. Bina konturları yaklaşık. Ağaç temas gölgeleri, rüzgâr tulumları ve deniz yüzeyi sabit. Uzun süreli bellek ve düşük donanım denemeleri ile gelişmiş atmosfer, su ve malzeme çalışmaları sonraki fazlarda.

## 2026-12-27 — Faz 3, adım 3.1 — HDR ve renk yönetimi

- Dengeli modda sahne tek bir doğrusal HDR tamponuna çiziliyor. Three.js `OutputPass` ACES ton eşlemeyi ve sRGB dönüşümünü son aşamada bir kez uyguluyor. Mevcut Three.js eklentisi yeterli olduğu için yeni paket eklenmedi. HUD ayrı kalıyor.
- Gökyüzü, güneş, sis, ağaç temas gölgeleri, pist ve uçak ışıkları aynı renk akışına alındı. Geç öğleden sonra için güneşin rengi, ortam ışığı ve pozlama ayarlandı. Güneşe bakan 1920 × 1200 karede ton eşleme öncesi en yüksek kanal değeri 27 idi. 627.543 pikselde en az bir kanal 1'i geçti. Geçersiz değer veya WebGL hatası görülmedi.
- İlk RGBA16F denemesinden sonra opak görüntü için piksel başına 4 baytlık R11F_G11F_B10F seçildi. Renk ve derinlik için ortak destek varsa 4×, ardından 2× MSAA kullanılıyor. Bu Mac'te 4× çalıştı. Örneklenmeyecek derinlik verisi kopyalanmıyor. HDR geçişi kare başına bir çizim çağrısı ve bir üçgen ekliyor.
- Tasarruf modunda HDR tamponu serbest kalıyor. Bu modda ve `EXT_color_buffer_float` bulunmayan cihazlarda ACES doğrudan ekrana uygulanıyor. F3'te `Color` satırı aktif yolu gösteriyor. Çıkış sRGB, HDR sahne içi hesaplama için kullanılıyor.

**Performans** — Apple M4, Chromium ve ANGLE Metal. `node scripts/terrain-bench.mjs` ile adımın hemen öncesinde ve sonunda aynı konumlarda, 1,25 sn ısınma ve en az 3 sn ölçümle karşılaştırıldı. Görüntü 1440 × 900 CSS piksel, cihaz piksel oranı 2, dengeli tampon 1920 × 1200, tasarruf 1280 × 800. Son sütun ayrı `--gpu` turunda her üçüncü kareyi ölçen WebGL zamanlayıcısından alındı.

| Sahne | Önce FPS | 3.1 FPS | Önce p95 (ms) | 3.1 p95 (ms) | 3.1 ortanca GPU (ms) |
|---|---:|---:|---:|---:|---:|
| Park | 30,3 | 30,3 | 34,4 | 34,3 | 3,47 |
| Kıyı | 60,1 | 60,2 | 17,5 | 17,6 | 2,92 |
| Göl | 60,1 | 60,2 | 17,5 | 17,8 | 2,92 |
| Dağ | 60,1 | 60,3 | 17,5 | 17,8 | 3,11 |
| Yoğun orman | 60,1 | 60,1 | 17,5 | 17,8 | 3,39 |
| Orman, tasarruf | 30,1 | 30,1 | 34,0 | 34,3 | 1,66 |
| Kıyı, tasarruf | 30,3 | 30,2 | 34,2 | 34,6 | 1,52 |

Uçuşta 60, parkta ve tasarrufta 30 FPS sınırı korundu. Kısa ölçüm pencerelerinde fizik sayacı 120–121 adım/sn gösterdi. Ayrı bir maliyet kontrolünde aynı 3.1 kıyı turu, aynı çözünürlük ve 4× MSAA ile iki kez doğrudan ve iki kez HDR ile çizildi. Her karede GPU zaman sorgusu yapıldı. Ortanca GPU süresi doğrudan çizimde 2,29–2,32 ms, HDR ile 3,39–3,47 ms oldu. Bu sonuçlar tek cihazda kısa uçuşları kapsıyor.

**Doğrulama** — Tip kontrolü, lint, biçim kontrolü, 56 Vitest testi, 6 Playwright senaryosu ve üretim derlemesi geçti. Yeni tarayıcı testleri duraklatmada boyut değişimini, üç tasarruf döngüsünde doku sayısını ve HDR uzantısız çalışmayı sınadı. Gerçek zamanlı uçuşta 55 kt 327. metrede, temas 1023. metrede ve duruş 1152. metrede kaydedildi. Vite'ın mevcut JSBSim `node:module` uyarısı sürüyor. Üretim sürümünde F3, JSBSim 120 Hz ve HDR çıktısı doğrulandı. Konsol ve ağ hatası görülmedi.

Yerel görseller `screenshots/phase3-before/`, `screenshots/phase3-1/`, `screenshots/step-3.1-bay.png`, `screenshots/step-3.1-light.png` ve `screenshots/phase3-1-f3.png` içinde. 3.2 atmosfer ve gün döngüsü için kullanıcı onayı bekleniyor.

## 2026-12-27 — Faz 3, adım 3.2 ve mobil çevrimdışı uçuş

- Gökyüzü malzemesi irtifaya ve güneş açısına göre Rayleigh ve Mie saçılmasını yaklaşık hesaplıyor. Başlangıç saati 17.30. Sabit 39° kuzey enlemi ve 21° güneş deklinasyonuyla tek bir yaz günü modelleniyor. Ay güneşin karşısında. Yıldızlar ve bulutlar prosedürel. Takram değerlendirildi. Mobil boyutu ve ek çizim yükünü sınırlamak için mevcut Three.js geçişinde analitik hesap seçildi. Yeni paket, atmosfer dokusu veya çizim geçişi eklenmedi.
- Duraklatma menüsünde saati sürüklemek, fiziği ilerletmeden görüntüyü yeniliyor. Sabit, gerçek zaman, 60× ve 600× yalnızca gökyüzü saatini etkiliyor. Işık, sis, su, orman, yerleşim pencereleri ve pist ışıkları ortak güneş verisini kullanıyor. Arazi ve yapılarda sabit yöne işlenmiş koyuluklar azaltıldı. Gece aynı ışık ve gölge haritası Ay için kullanılıyor.
- Ana işaretçisi dokunmatik olan cihazlarda yatay düzen ve 30 FPS tasarruf modu varsayılan. Ekran kilidi desteklenmezse telefonu çevirmek yeterli. Dikey konuma geçişte uçuş duruyor. Gaz, uçuş kolu, fren ve flaplar klavye ile aynı uçuş modeline bağlı. Duraklatma menüsünde son FPS ölçümü görülebiliyor.
- Üretim derlemesi bir web uygulaması manifesti ve sürümlü servis çalışanı üretiyor. Yalnızca listelenen statik dosyalar saklanıyor. Önbellek kurulumunda eksik dosya varsa yeni sürüm devreye girmiyor. Güncelleme eski sekmeler kapandıktan sonra etkinleşiyor. Harita cihazda üretiliyor. Kaynak haritaları liste dışında. İlk çevrimiçi açılışta duraklatma menüsünde “Çevrimdışı uçuş hazır” beklenmeli. Kullanıcı veya tarayıcı site verilerini silerse indirme tekrarlanır.
- 3.1 çıktısı 2.474.197 bayt, dosya bazında gzip ile 723.256 bayttı. Yeni önbellek listesi 12 dosya, 2.502.845 bayt, gzip ile 739.152 bayt. Fark 15.896 sıkıştırılmış bayt. Servis çalışanının kendisi ayrıca 1.732 bayt. Bunlar dosya toplamları. Gerçek ağ tüketimi sıkıştırma, HTTP önbelleği ve güncellemelere bağlı. Yeni ücretli servis gerekmiyor. Telefonda ilk kurulum için üretim çıktısı HTTPS üzerinden sunulmalı. Bu oturumda dışarıya yayın yapılmadı.

**Performans** — Aynı Apple M4, Chromium ve ANGLE Metal. Her satır için 1,25 sn ısınma ve en az 3 sn ölçüm. `node scripts/terrain-bench.mjs --gpu` ile adımın başında ve sonunda her üçüncü karede GPU sorgusu yapıldı. Masaüstü 1440 × 900, DPR 2. Dengeli tampon 1920 × 1200 ve tasarruf 1280 × 800.

| Masaüstü | FPS önce → sonra | p95 ms önce → sonra | Ortanca GPU ms önce → sonra |
|---|---:|---:|---:|
| Park | 30,1 → 30,2 | 34,9 → 34,6 | 3,54 → 3,82 |
| Kıyı | 60,1 → 60,1 | 17,5 → 18,0 | 3,62 → 3,24 |
| Göl | 60,2 → 60,3 | 18,0 → 18,1 | 3,12 → 3,03 |
| Dağ | 60,1 → 60,1 | 17,6 → 18,0 | 3,27 → 3,13 |
| Yoğun orman | 60,2 → 60,2 | 17,7 → 18,2 | 3,45 → 3,41 |
| Orman, tasarruf | 30,1 → 30,1 | 34,6 → 35,0 | 1,55 → 1,56 |
| Kıyı, tasarruf | 30,3 → 30,3 | 34,8 → 35,1 | 1,54 → 1,51 |

`node scripts/terrain-bench.mjs --mobile --gpu` ile dokunmatik kontroller hazırken atmosferin öncesi ve sonrası karşılaştırıldı. Chromium mobil görünüm 844 × 390, DPR 3. Tasarruf tamponu 1488 × 687, dengeli 1688 × 780. Bu ölçümlerde GPU yine Apple M4.

| Mobil görünüm | FPS önce → sonra | p95 ms önce → sonra | Ortanca GPU ms önce → sonra |
|---|---:|---:|---:|
| Park | 30,2 → 30,3 | 34,8 → 34,3 | 1,52 → 1,48 |
| Kıyı, tasarruf | 30,2 → 30,2 | 34,4 → 34,6 | 1,35 → 1,44 |
| Orman, tasarruf | 30,1 → 30,2 | 50,0 → 34,4 | 1,77 → 1,49 |
| Kıyı | 60,2 → 60,1 | 17,7 → 17,7 | 2,33 → 2,16 |
| Göl | 60,3 → 60,0 | 17,9 → 17,7 | 2,16 → 2,11 |
| Dağ | 59,7 → 60,0 | 18,3 → 17,7 | 2,15 → 2,33 |
| Yoğun orman | 60,0 → 60,3 | 18,4 → 17,8 | 2,54 → 2,47 |

Masaüstünde kıyı, göl, dağ ve ormanın çizim sayıları 99, 102, 95 ve 105 olarak kaldı. Fizik 120–121 adım/sn. Mobil dengeli modda ortanca GPU farkı −0,17 ile +0,18 ms arasındaydı. Kısa ve hız sınırlı ölçümlerden telefonun pil, ısınma veya uzun uçuş performansı çıkarılamaz.

**Kare aralıkları** — Atmosfer eklendikten sonraki ilk GPU sorgusuz mobil orman turunda tasarruf modunda p95 50,7 ms oldu. Daha uzun ölçümde ekranın yenileme zamanı ile çizim hedefi arasındaki farkın 0,5 ms eşiğine geldiği anlarda bir uzun ve bir kısa kare görüldü. Motor, kabul edilen erken yenilemede sonraki hedefi o ana göre hesaplıyor. Kalan yenilemelerde mevcut zamanlama korunuyor. Aynı orman uçuşunda 450 ardışık karede 24–43 ms aralığı dışında kalanların sayısı 39'dan sıfıra, en uzun aralık 51,6 ms'den 35,8 ms'ye düştü. Son turda en kısa aralık 30,9 ve p95 34,6 ms oldu. Zamanlama koşulu ayrıca 59,94, 60, 60,003, 90, 120 ve 144 Hz sentetik zaman damgalarında iki FPS sınırı ile sınandı.

**Gün batımı** — Mobil görünümde 600× hızda 19.02–20.33 aralığındaki kıyı uçuşu dokuz saniye boyunca ortalama 30,1 FPS verdi. Başlangıçta ve sonda 18 doku, 70 geometri ve 77 çizim çağrısı vardı. WebGL hata döndürmedi. Görseller `screenshots/phone-sunset.png` ve `screenshots/phone-dusk.png`.

**Doğrulama** — Tip kontrolü, lint, Prettier, 60 Vitest testi, yedi Playwright senaryosu ve üretim derlemesi geçti. İlk tarayıcı turunda Vite'ın Three.js modülüne giden tek bir istek hata verdi. Dört açılışta HTTP 200 döndü ve art arda iki tam test turunda hata tekrarlanmadı. Son klavye uçuşunda 55 kt 327. metrede, iniş 1026. metrede, duruş 1155. metrede kaydedildi. Üretimdeki F3 kontrolünde JSBSim 120 Hz, HDR ve ACES etkin, konsol temizdi. Vite'ın mevcut JSBSim `node:module` uyarısı sürüyor.

`node scripts/offline.mjs` üretim önizlemesinde ilk sekmeyi kapattıktan sonra çevrimdışı yeni sekme açtı. Sayfa, CSS, JS, arazi işçisi ve WASM istekleri yerel önbellekten geldi. Dokunmatik girişle kıyı turu, ekran döndürme, flaplar ve pistten kalkış sınandı. Gaz ve uçuş koluyla irtifa 31 ft'den 87 ft'ye çıktı. Test Chromium dokunmatik emülasyonunda yapıldı. Gerçek Android ve iOS cihazlarda ekran kilidi, ana ekrandan açılış, kalıcı depolama ve ısınma ayrıca sınanmalı.

Yerel görseller `screenshots/day-sunset.jpg`, `screenshots/day-night-runway.jpg`, `screenshots/phone-coast.png`, `screenshots/phone-menu.png`, `screenshots/phone-climb.png` ve `screenshots/phase3-2-f3.png`. 3.3 gölge çalışması için kullanıcı onayı bekleniyor.

## 2026-12-27 — Faz 3, adım 3.3 — Kademeli gölgeler ve temas

- Three.js 0.187 ile gelen `SunLight` aynı atlası paylaşan iki gölge kademesi kullanıyor. Gölge kamerası görüş alanını izliyor. Kademeler arasında yumuşak geçiş ve gölge dokusu üzerinde sabitlenmiş örnekleme var. PCF filtresi ve yüzeyden uzaklık ayarları eğik güneşte kanat üzerindeki çizgileri azaltacak şekilde ayarlandı. Gündüz güneş, gece Ay yönü geçerli.
- Dengeli modda atlas 2560 × 1280 ve menzil 172 m. Tasarrufta 1536 × 768 ve 100 m. Atlas alanı tasarrufta %64 azalıyor. Önceki tek harita 1024 × 1024 idi. Yeni modlar sırasıyla 3,13 ve 1,13 kat piksel içeriyor. Çözünürlük ve mesafe F3'te `Shadows` satırında görülebiliyor. Yakına öncelik verildiği için uzak dağların tüm araziye düşen gölgeleri hesaplanmıyor.
- Kule, hangarlar, park uçakları, evler ve deniz feneri gölge veriyor. Yol ve apron yüzeyleri gölge alıyor. Yakındaki ağaçların gövde ve yaprak gölgeleri mevcut doku ve geometriyle eğime göre yansıtılıyor. Bu yaklaşık gölgeler tasarrufta kapalı. Ormandaki binlerce ağaç iki kademede yeniden çizilmiyor.
- Uçağın sabit parçaları yalnızca gölge kamerasına görünen tek bir geometride toplandı. Cam maskesi, kontrol yüzeyleri ve tekerlekler bağımsız kaldı. Ana pistte ilk CSM denemesi 139 çağrıydı. Birleştirme ve küçük ayrıntıların elenmesiyle temas gölgesi dahil 108 oldu. Önceki sürümde 106 idi.
- Gövdenin ve üç lastiğin altında tek bir yüzey üzerinde yumuşak temas gölgesi çiziliyor. Tekerlekler ayrı ayrı süspansiyon hareketi, uçak yönelimi ve zemin eğimine göre izleniyor. Temas gölgesi 5 m AGL'de tamamen sönüyor ve su üzerinde çizilmiyor.
- Yeni bağımlılık veya indirilecek doku yok. Üretimde çevrimdışı listedeki 12 dosya 2.508.283 bayt. Gzip toplamı 739.152 bayttan 741.011 bayta çıktı. ZIP, statik siteyi kaynak haritaları olmadan içeriyor. Önceki sürümün ZIP'i korundu.

**Performans** — Tablolarda 3.2 → 3.3 karşılaştırılıyor. İki sürüm aynı Apple M4, Chromium ve ANGLE Metal üzerinde aynı rotalarda ölçüldü. Her konumda 1,25 sn ısınma, en az 3 sn örnekleme ve üç karede bir GPU zaman sorgusu kullanıldı. Masaüstü için `node scripts/terrain-bench.mjs --gpu` ile 1440 × 900, DPR 2, 1920 × 1200 dengeli ve 1280 × 800 tasarruf tamponları kullanıldı.

| Masaüstü | FPS | p95 (ms) | Ortanca GPU (ms) | Çizim çağrısı |
|---|---:|---:|---:|---:|
| Park | 30,3 → 30,3 | 34,6 → 34,2 | 3,22 → 3,96 | 106 → 108 |
| Kıyı | 60,2 → 60,1 | 17,6 → 17,7 | 3,00 → 3,58 | 99 → 98 |
| Göl | 60,2 → 60,2 | 17,5 → 17,8 | 2,85 → 3,04 | 102 → 101 |
| Dağ | 60,2 → 60,2 | 17,5 → 17,8 | 2,79 → 2,91 | 95 → 94 |
| Yoğun orman | 60,1 → 60,2 | 17,8 → 17,8 | 3,41 → 3,10 | 105 → 104 |
| Orman, tasarruf | 30,2 → 30,1 | 34,4 → 34,4 | 1,42 → 1,59 | 95 → 94 |
| Kıyı, tasarruf | 30,3 → 30,3 | 34,3 → 34,3 | 1,35 → 1,41 | 90 → 89 |

Mobil görünüm `node scripts/terrain-bench.mjs --mobile --gpu` ile Chromium'da 844 × 390, DPR 3, dokunmatik giriş açık olarak çalıştırıldı. Tamponlar tasarrufta 1488 × 687 ve dengeli modda 1688 × 780. Fiziksel bir telefonun grafik işlemcisi, pil tüketimi ve ısınması ölçülmedi.

| Mobil görünüm | FPS | p95 (ms) | Ortanca GPU (ms) | Çizim çağrısı |
|---|---:|---:|---:|---:|
| Park | 30,3 → 30,2 | 34,8 → 34,3 | 1,26 → 1,77 | 105 → 107 |
| Kıyı, tasarruf | 30,2 → 30,2 | 34,4 → 34,1 | 1,37 → 1,65 | 96 → 95 |
| Orman, tasarruf | 30,2 → 30,2 | 34,6 → 34,3 | 1,41 → 1,89 | 97 → 96 |
| Kıyı | 60,1 → 60,1 | 18,0 → 18,3 | 2,12 → 2,22 | 106 → 105 |
| Göl | 60,2 → 60,2 | 18,0 → 18,0 | 2,01 → 2,11 | 103 → 102 |
| Dağ | 60,1 → 60,0 | 18,0 → 18,1 | 2,20 → 2,11 | 96 → 95 |
| Yoğun orman | 60,2 → 60,0 | 17,8 → 17,9 | 2,25 → 2,35 | 108 → 107 |

Dengeli uçuşta masaüstünde 60,1–60,2 FPS, mobil görünümde 60,0–60,2 FPS ölçüldü. Mobil tasarrufta iki rota da 30,2 FPS verdi. Fizik 120–121 adım/sn. Dengeli uçuşlarda p95 en fazla 0,3 ms arttı. Ortanca GPU süresinde en büyük artış parkta görüldü. Masaüstünde 0,74 ms, mobil görünümde 0,51 ms artış oldu. Mobil tasarruf modunda orman uçuşunun farkı 0,48 ms oldu. Kısa ölçümler FPS sınırı ve koşular arasındaki değişkenlik dikkate alınarak yorumlanmalı. Üretim önizlemesinde F3 iki adet 1280² kademe, 172 m, HDR ve 120 Hz fizik gösterdi. Konsol hatası görülmedi.

**Doğrulama** — Tip kontrolü, ESLint, Prettier, 62 Vitest testi, üretim derlemesi ve ZIP doğrulaması geçti. İlk Playwright turunda Vite'ın geliştirme istemcisi ve iki arazi modülü için `net::ERR_ABORTED` kaydedildi. Uçak iniş ve duruşa ulaşsa da ağ kontrolü başarısız oldu. Ağ kontrolünü değiştirmeden ayrı çalıştırılan yedi senaryo geçti. 55 kt 327. metrede, temas 1023. metrede, duruş 1152. metrede kaydedildi. Üç güç modu değişiminde gölge atlası doğru boyutlara döndü ve doku sayısı artmadı. Üç pist başlangıcında temas gölgesi açık, üç hava başlangıcında kapalıydı. Üretim sürümü çevrimdışı yeni sekmede açıldı. Dokunmatik kumandalarla 31 ft'den 87 ft'ye tırmanıldı. Vite'ın JSBSim `node:module` uyarısı sürüyor.

Karşılaştırma görüntüleri `screenshots/shadow-before/` ve `screenshots/shadow-after/` içinde. Aynı kamera açısından `tower.jpg` kule ve hangarları, `wheel.jpg` lastik temasını, `high.jpg` kanat izini gösteriyor. 3.4 arazi malzemeleri için kullanıcı onayı bekleniyor.

## 2026-12-27 — Poyraz S, Toros ST ve uçak seçimi

**Kullanım** — P veya masaüstündeki uçak adı menüyü açar. Dokunmatik ekranda duraklatma simgesi kullanılır. Yeni uçuş için önce uçak, sonra pist veya hava rotası seçilir. “Devam et” seçimi iptal eder. “Piste dön” seçilen uçakla son meydana gider. Sayfa yeniden açıldığında varsayılan C172’dir.

- Poyraz S, TC-POY tescilli iki koltuklu bir spor uçağı. Alçak kanadı, yukarı kıvrık uçları ve bombeli kanopisi var. Toros ST, TC-TOR tescilli geniş üst kanatlı kısa pist uçağı. Büyük açık lastikler, çift kanat desteği ve daha dik kuyruk kullanıyor. İki uçak da kurgusal. Üçünün gövde kaplamaları, perçinleri, panel çizgileri, pilot ve kulaklığı, kontrol yüzeyleri ve ışıkları yerelde üretiliyor. Hazır bir 3B uçak modeli eklenmedi. Araştırma kaydı `ASSET_CREDITS.md` içinde.
- JSBSim, ortak `skyhawk172.xml` şablonunu yüklerken kanat ölçülerini, boş ağırlığı, ataleti, profil sürüklemesini, depo yüksekliğini ve kanat ucu temasını uçağa göre ayarlar. Şablonu `c172Model.ts` doldurur. Motor, pervane, ana iniş takımı bağlantıları ve temel aerodinamik eğriler ortaktır. Değerler oyun için tasarlandı. Gerçek uçak verisi olarak kullanılmamalıdır.
- Yardımlı moddaki ilk Poyraz pist testinde uçak frenleme sırasında sol çime çıktı. Pervane torku düzeltmesi artık kanat alanı ve açıklığına göre ölçekleniyor. Elle kumandada bu düzeltme uygulanmıyor. Aynı başlangıçta (640 m, 51 m/sn, %75 gaz, 60 sn yardımlı uçuş) gösterge hızları C172 için 97,7 kt, Poyraz için 114,8 kt, Toros için 87,1 kt ölçüldü. Yardımlı kalkış yönlendirmesi aynı sırayla 55, 55 ve 50 kt.
- Boya ve camda görüş açısı, güneş ve gün saatine bağlı yaklaşık gökyüzü yansıması var. Dünya ikinci kez çizilmiyor. Kuyruk ışığı, kanat ucu seyir ışıkları ve çakarlar tek çağrıda çiziliyor. Sabit kanat panelleri ve yatay kuyruk uçları birleştirildi. Küçük oval parçaların üçgen sayısı azaltıldı. Parkta kamera 14,6 m yerine 12,8 m mesafede. Sadece etkin uçak sahnede tutuluyor.
- Yeni bağımlılık yok. Menüdeki üç WebP önizlemesi oyundaki uçaklardan üretildi. Toplam 33.902 bayt. Çevrimdışı liste 12 dosyadan 15 dosyaya, gzip toplamı 741.011 bayttan 780.035 bayta çıktı.

**Performans** — Başlangıçtaki C172 ve yeni üç uçak aynı Apple M4 üzerinde Chromium ve ANGLE Metal ile sırayla ölçüldü. `node scripts/terrain-bench.mjs --gpu --aircraft=poyraz` komutu her uçak için tekrarlandı. Dokunmatik emülasyonda `--mobile` eklendi. Her konumda 1,25 saniye ısınma ve en az 3 saniye örnekleme yapıldı. Masaüstünde 1920 × 1200 ve 1280 × 800, mobil görünümde 1688 × 780 ve 1488 × 687 çizim tamponları kullanıldı.

Tablolardaki değerler sırasıyla **FPS / p95 kare aralığı (ms) / ortanca GPU süresi (ms) / çizim çağrısı**. Park ve tasarruf 30 FPS ile, dengeli uçuş 60 FPS ile sınırlı. Mobil görünüm fiziksel telefonda işlemci, pil veya ısınma ölçümü sağlamaz.

| Masaüstü | Önce, C172 | C172 | Poyraz S | Toros ST |
|---|---:|---:|---:|---:|
| Park | 30,0 / 34,5 / 3,76 / 108 | 30,1 / 34,4 / 3,78 / 102 | 30,1 / 34,7 / 4,25 / 102 | 30,2 / 34,4 / 4,02 / 99 |
| Kıyı | 60,1 / 18,0 / 3,54 / 98 | 60,1 / 17,7 / 3,63 / 92 | 60,1 / 18,0 / 3,54 / 92 | 60,2 / 17,9 / 3,40 / 89 |
| Göl | 60,2 / 18,1 / 3,04 / 101 | 60,2 / 17,4 / 3,08 / 95 | 60,2 / 17,6 / 3,01 / 95 | 60,2 / 18,0 / 2,94 / 92 |
| Dağ | 60,2 / 17,9 / 3,10 / 94 | 60,2 / 17,8 / 2,87 / 88 | 60,2 / 17,7 / 3,03 / 88 | 60,2 / 18,0 / 2,75 / 85 |
| Orman | 60,1 / 18,0 / 3,20 / 104 | 60,2 / 17,8 / 3,12 / 98 | 60,2 / 17,7 / 3,32 / 97 | 60,2 / 17,9 / 3,14 / 95 |
| Orman, tasarruf | 30,1 / 34,6 / 1,60 / 94 | 30,2 / 34,6 / 1,61 / 88 | 30,1 / 34,6 / 1,58 / 88 | 30,1 / 34,7 / 1,57 / 86 |
| Kıyı, tasarruf | 30,2 / 34,6 / 1,45 / 89 | 30,2 / 34,5 / 1,52 / 83 | 30,3 / 34,2 / 1,27 / 83 | 30,3 / 34,4 / 1,49 / 80 |

| Mobil görünüm | Önce, C172 | C172 | Poyraz S | Toros ST |
|---|---:|---:|---:|---:|
| Park | 30,3 / 34,4 / 1,84 / 107 | 30,3 / 34,3 / 1,70 / 101 | 30,3 / 34,5 / 1,87 / 101 | 30,0 / 34,5 / 1,64 / 98 |
| Kıyı | 60,1 / 18,2 / 2,29 / 105 | 60,1 / 17,9 / 2,24 / 99 | 60,2 / 18,3 / 2,19 / 99 | 60,3 / 18,3 / 2,15 / 96 |
| Göl | 60,1 / 17,9 / 2,12 / 102 | 60,2 / 17,8 / 2,27 / 96 | 60,0 / 18,0 / 2,00 / 96 | 60,0 / 18,1 / 1,98 / 93 |
| Dağ | 60,0 / 17,9 / 2,20 / 95 | 60,1 / 17,9 / 2,21 / 89 | 60,3 / 17,7 / 2,01 / 89 | 60,1 / 18,2 / 2,04 / 86 |
| Orman | 60,3 / 18,1 / 2,30 / 107 | 60,1 / 17,9 / 2,58 / 101 | 60,0 / 18,0 / 2,35 / 101 | 60,0 / 18,2 / 2,31 / 98 |
| Orman, tasarruf | 30,2 / 34,2 / 1,66 / 96 | 30,2 / 34,6 / 1,68 / 90 | 30,2 / 34,2 / 1,75 / 90 | 30,2 / 34,8 / 1,72 / 87 |
| Kıyı, tasarruf | 30,2 / 34,6 / 1,59 / 95 | 30,2 / 34,4 / 1,62 / 89 | 30,2 / 34,5 / 1,54 / 89 | 30,2 / 34,6 / 1,58 / 86 |

Dengeli uçuşta masaüstü 60,1–60,2 FPS, mobil görünüm 60,0–60,3 FPS verdi. Fizik saniyede 120–121 adım yaptı. Masaüstünde kıyı uçuşu 98 çağrıdan C172 ve Poyraz için 92’ye, Toros için 89’a indi. Başlangıçtaki C172’ye göre en büyük ortanca GPU artışı masaüstü parkta Poyraz ile 0,49 ms oldu. Mobil dengeli orman uçuşunda C172 için 0,28 ms artış ölçüldü. Dengeli uçuş rotalarında p95 en çok 0,3 ms, tasarrufta 0,6 ms arttı. Kısa, FPS sınırlı ölçümlerde küçük farklar koşudan koşuya değişebilir.

**Doğrulama** — Tip kontrolü, ESLint, değişen kodun Prettier kontrolü, 71 Vitest testi, sekiz Playwright testi ve üretim derlemesi geçti. Vite’ın JSBSim için mevcut `node:module` uyarısı sürüyor. Her uçak üç pistten de havalandı. Ana pistte klavye ile C172 koşusunda 55 kt 327. metrede, temas 1024. metrede ve tam duruş 1154. metrede gerçekleşti.

Üç uçak dokuz değişim boyunca aynı ana pistte sırayla yüklendi. Her defasında sahnede tek oyuncu uçağı kaldı. C172 ve Poyraz’da sahne 66 geometri ve 19 doku, Toros’ta 69 geometri ve 18 doku kullandı. Tekrarlarda sayılar sabit kaldı. Bu deneme uzun süreli bellek profilini kapsamıyor.

`node scripts/offline.mjs` üretim önizlemesini ağ kapalıyken yeni sekmede açtı. Üç önizleme, arazi işçisi, JS ve WASM dahil bütün istekler servis çalışanından geldi. Poyraz’la kıyı turu, ekran döndürme, Toros’a geçiş, flaplar ve dokunmatik kalkış sınandı. İrtifa 31 ft’den 93 ft’ye yükseldi.

Oyun içi görüntüler `screenshots/aircraft/` dizininde. `menu.jpg` seçim panelini, `poyraz-sunset.jpg` ve `poyraz-ridge.jpg` alçak kanatlı uçağı, `toros-summit.jpg` ve `toros-night.jpg` dağ uçuşu ile gece ışıklarını gösteriyor. Bu çalışma uçaklara odaklandı. 3.4 arazi malzemeleri ayrı adım olarak duruyor.

---

## 2026-12-27 — Docker Compose ile yerel çalıştırma

Docker, oyunu Node.js 24 ile derliyor. Caddy yalnızca derlenen dosyaları `127.0.0.1:8080` üzerinden sunuyor. Port `ALTITUDE_PORT` ile değiştirilebiliyor. [README](README.md) ilk kurulum, tekrar açma, durdurma ve Vite ile geliştirme komutlarını içeriyor.

OrbStack üzerinde `docker compose config --quiet` ve `docker compose up -d --build --wait` geçti. `docker compose stop web` sonrasında `docker compose up -d` yeniden derleme yapmadan servisi başlattı. Sağlık kontrolü geçti. WASM ve JS modülü doğru içerik türleriyle sunuldu. Kaynak haritası ve `package.json` istekleri 404 döndü.

`node scripts/offline.mjs http://127.0.0.1:8080/` ile 15 dosyanın önbelleğe alındığı doğrulandı. Ağ kapalıyken yeni sekmede Toros ST dokunmatik kontrollerle 31 ft'den 93 ft'ye tırmandı.

Yerel tip kontrolü, ESLint, 71 birim testi, Vite ile 8 Playwright testi ve üretim derlemesi geçti. JSBSim için mevcut `node:module` uyarısı sürüyor.

Sıradaki görsel çalışma 3.4 arazi PBR malzemeleri.

---

## 2026-12-27 — Faz 3, adım 3.4 — Arazi dokuları ve manevra tepkisi

### Arazi

- Arazi artık Three.js `MeshStandardMaterial` ile çiziliyor. İşçi, önceki renk dokusunun dört kanalına kaya örtüsünü, yüzey gölgelenmesini, kum veya kar miktarını ve tarla oranını yazıyor. Kaya ve kar dağılımı yüksekliğe ve eğime bağlı. Malzemelerin pürüzlülüğü ve güneşe tepkisi farklı.
- 512 × 512 ayrıntı dokusunun kırmızı kanalı su ve yakındaki çim için kullanılıyor. Diğer kanallarda kesintisiz kaya kabartısı ve yüzey normalini hesaplayan iki eğim var. Aynı doku farklı yön ve ölçeklerde örnekleniyor. Yakındaki dik yüzeylerde üç eksenden örnekleme 3,2–6 km arasında kademeli olarak kapanıyor. Tasarruf modunda iki yan izdüşüm atlanıyor. Tarla dokusu yalnızca tarla görünen yerlerde okunuyor.
- Tarlalarda parsel genişlikleri, ekin renkleri ve sıra izleri değişti. Son gürültü katmanının piksel verisi doğrudan yeniden kullanılıyor. Ek doku indirmesi, çizim geçişi veya bağımlılık yok. Arazi geometrisi ve çarpışma kaynağı korunuyor. Çevrimdışı listede 15 dosya ve toplam 2.560.910 bayt var.

### Uçuş

- Yardımlı mod daha önce tüm uçaklarda en fazla 32° yatış istiyordu. Yükseklik dümeni de yatışta bile aynı tırmanış hızını hedefliyordu. Yeni ayarda yatış arttıkça çekişin tırmanışa ayrılan kısmı azalıyor. Dönüş sırasında burnu yatayda çeviren açısal hız sönümleme hesabından düşülüyor. Gerekli ek kaldırma için kumanda, geçici düzeltmeyi yükseklik dümenine veriyor. Böylece dönüşten sonra trimde daha az düzeltme kalıyor.
- Yeterli hız ve yükseklikte flaplar kapalıyken yatışla birlikte tam çekişin hedefi Poyraz S’te 62°, C172’de 48°, Toros ST’de 44°. Bunlar oyun içi kumanda hedefleri. Gerçekleşen yatış kısa süreliğine daha büyük olabilir. Ek yatış yerden 20–80 m arasında ve kalkış için önerilen hızdan 10–36 kt daha yüksek hızlarda kademeli açılıyor. Flaplar açıldıkça azalıyor.
- Kısa ↑ ve ↓ girişlerinin etkisi yumuşatıldı. Gerçekçi modda klavyenin tam sapmaya ulaşması daha uzun sürüyor. Tam dümen hareketi ve elle trim korunuyor. Dokunmatik kolla çapraz çekişte dairesel alanın yatışı azaltması yardımlı modda telafi edildi. JSBSim, 120 Hz fizik adımı, stall eşiği ve kaza sınırları aynı. Rakip uçak veya savaş mekaniği eklenmedi.
- Poyraz S karşılaştırmasında başlangıç 640 m, 51 m/sn, %75 gaz. Sekiz saniye düz uçuş sonrası ayrı denemelerde 150 ms ↓ girişinin tepe burun hareketi 3,14° → 1,39°, ↑ girişininki 3,06° → 1,47° oldu. Sekiz saniye → ile yön değişimi 45,08° → 90,91°, → ve ↓ birlikteyken 54,90° → 151,56° oldu. İkinci manevrada hız yaklaşık 101 kt’den 89 kt’ye indi. Tepe yük 2,22 g oldu, stall görülmedi.
- Kıyı turunda tarayıcı girdileriyle beş saniye sağ yatış ve çekişte 64,18°, dokunmatik emülasyonda sol çapraz çekişte 61,04° yatış görüldü. Kumanda bırakıldıktan yaklaşık altı saniye sonra yatışlar 0,11° ve 0,08° oldu.

### Performans

Aynı Apple M4, Chromium ve ANGLE Metal üzerinde C172 ile `node scripts/terrain-bench.mjs --gpu` ve `--mobile --gpu` çalıştırıldı. Her noktada 1,25 sn ısınma ve en az 3 sn örnekleme yapıldı. Değerler önce → sonra şeklinde. Masaüstü tamponları 1920 × 1200 ve 1280 × 800, mobil emülasyonda 1688 × 780 ve 1488 × 687. Mobil ölçüm fiziksel telefon performansını göstermiyor.

| Masaüstü | FPS | p95 (ms) | Ortanca GPU (ms) | Çizim çağrısı |
|---|---:|---:|---:|---:|
| Park | 30,3 → 30,3 | 34,4 → 34,5 | 4,46 → 4,26 | 102 → 102 |
| Kıyı | 60,1 → 60,2 | 18,1 → 17,7 | 2,97 → 3,34 | 92 → 92 |
| Göl | 60,2 → 60,1 | 17,9 → 17,8 | 2,72 → 3,31 | 95 → 95 |
| Dağ | 60,2 → 60,1 | 18,0 → 17,7 | 2,71 → 3,27 | 88 → 88 |
| Orman | 60,2 → 60,2 | 17,9 → 18,0 | 3,01 → 3,58 | 98 → 98 |
| Orman, tasarruf | 30,2 → 30,1 | 34,4 → 34,3 | 1,55 → 2,38 | 88 → 89 |
| Kıyı, tasarruf | 30,2 → 30,2 | 34,3 → 34,1 | 1,48 → 1,51 | 83 → 83 |

| Mobil emülasyon | FPS | p95 (ms) | Ortanca GPU (ms) | Çizim çağrısı |
|---|---:|---:|---:|---:|
| Park | 30,3 → 30,2 | 34,3 → 34,4 | 1,53 → 2,03 | 101 → 101 |
| Kıyı | 60,2 → 60,0 | 17,8 → 18,3 | 1,87 → 2,31 | 99 → 99 |
| Göl | 60,0 → 60,1 | 18,0 → 18,1 | 2,36 → 2,18 | 96 → 96 |
| Dağ | 60,2 → 60,2 | 18,0 → 18,0 | 2,80 → 2,12 | 89 → 89 |
| Orman | 60,1 → 60,0 | 18,0 → 18,2 | 2,95 → 2,46 | 101 → 101 |
| Orman, tasarruf | 30,3 → 30,2 | 34,4 → 34,3 | 1,57 → 1,92 | 90 → 90 |
| Kıyı, tasarruf | 30,2 → 30,2 | 34,5 → 34,3 | 1,38 → 1,60 | 89 → 89 |

Masaüstünde dengeli uçuşta ortanca GPU süresi 0,37–0,59 ms arttı. En yüksek artış tasarrufta orman rotasında 0,83 ms oldu. Fizik 120–121 adım/sn. Ölçümler kısa ve kare hızı sınırlı. Aynı bilgisayarda çalışan diğer işler ve son karede görünür ağaç sayısı değişebiliyor. Karşılaştırmalar `screenshots/ground-before/screenshots/` ve `screenshots/ground-final/screenshots/` içinde. Klavye ve dokunmatik manevra görüntüleri `screenshots/ground-final/` içinde.

### Doğrulama

Tip kontrolü, ESLint, değişen kodun Prettier kontrolü, 78 Vitest testi ve üretim derlemesi geçti. Vite'ın JSBSim için verdiği mevcut `node:module` uyarısı sürüyor. İlk Playwright turunda kalkış, iniş ve fren tamamlandı ancak Three.js için tek bir `net::ERR_ABORTED` kaydı ağ kontrolünü başarısız kıldı. Ayrı ölçüm sunucusu kapatıldıktan sonra aynı sekiz test değişiklik yapılmadan geçti. Son turda C172, 328. metrede 55 kt’ye ulaştı, 1010. metrede piste temas etti ve 1138. metrede durdu.

Yerel Docker servisi yeniden derlendi ve sağlık kontrolünden geçti. `node scripts/offline.mjs http://127.0.0.1:8080/` ile bağlantı kapalıyken yeni sekmede tüm istekler servis çalışanından geldi. Poyraz S ile kıyı turu ve Toros ST ile 31 ft’den 88 ft’ye dokunmatik kalkış doğrulandı.

Sıradaki görsel adım 3.5 volumetrik bulutlar ve düşük maliyetli seçenek.

## 2026-12-27 — Şimşek X ile serbest akrobasi

Kullanıcı bu aşamada serbest akrobasi ve keskin dönüşleri seçti. Şimşek X (TC-SMX) hangardaki dördüncü uçak. Yerel modelin kısa, neredeyse düz kanadı, kırmızı gövdesi ve şimşek desenleri var. Motor ve pervane diğer uçaklarla ortak. Kanat açıklığı 26 ft, alanı 132 ft². Kütle, atalet, sürükleme ve kanatçık etkisi bu kurgusal uçak için ayarlandı. İlk iniş denemesinde fren sırasında uçak çime çıktı. Pervane torku düzeltmesine kanatçık etkinliği de katılınca pistte durdu. Diğer üç uçağın kanatçık katsayısı 0,165 olarak kaldı.

### Kumanda ve kamera

Şimşek X’in hava turları 72 m/sn ve tam gazla açılıyor. Yardımlı modda Boşluk taklayı, Q ve E iki yönde tonoyu başlatıyor. Dokunmatik düğmeler uçuş kolunun üstünde. Manevra başlarken gaz, motor, flap, hız, yatış, yatış hızı, dikey hız ve yerden yükseklik kontrol ediliyor. Arka arkaya denemelerde kanatlar düz görünürken yatış hızının hâlâ 180°/sn’yi geçebildiği görüldü. Yeni manevra için bu hızın 25°/sn’ye düşmesi bekleniyor. T ile Gerçekçi moda geçince otomatik manevra sona eriyor.

Yardımcı, JSBSim’in gövde açısal hızlarını 120 Hz’de izleyip dümen, kanatçık ve irtifa dümeni komutlarını veriyor. Stall, aşırı yük ve çarpışma kuralları korunuyor. Taklada ve Şimşek X’in manuel uçuşunda kamera, dikey geçişlerde yön açısının aniden değişmesinden etkilenmemek için gövde yönelimini kuaterniyonla takip ediyor. Yardımlı tonoda ufuk referansı korunuyor.

640 m ve 72 m/sn ile başlayan düz zemin denemesinde tam gaz, sağ ok ve aşağı ok ile 7,55 saniyede 179,96° dönüş, 74,1° azami yatış ve 3,65 g tepe yükü ölçüldü. Aynı koşullarda taklanın tepe yükü 5,25 g, en düşük gösterge hızı 66,7 kt oldu. Manevra ve toparlanma boyunca ölçülen dönüş taklada 360,3°, sol tonoda −357,6°, sağ tonoda 358,4° oldu. Bu değerler oyun içi ölçümler. Gerçek bir uçağın performans verileri olarak kullanılmamalı.

### Çizim ve doğrulama

Apple M4 üzerinde Chromium/Metal ile aynı kısa kıyı, göl, dağ ve orman rotaları çalıştırıldı. Her hücre sırasıyla FPS, p95 kare süresi (ms), ortanca GPU süresi (ms) ve son karedeki çizim çağrısını gösteriyor.

| Rota | Şimşek X masaüstü | Şimşek X telefon emülasyonu |
|---|---|---|
| Kıyı | 60,1 / 18,4 / 3,47 / 92 | 60,3 / 18,2 / 2,24 / 99 |
| Göl | 60,3 / 18,2 / 3,18 / 95 | 60,1 / 18,2 / 2,16 / 96 |
| Dağ | 60,3 / 18,0 / 3,22 / 88 | 60,0 / 18,4 / 2,18 / 89 |
| Orman | 60,2 / 18,1 / 3,45 / 97 | 60,1 / 18,2 / 2,39 / 101 |
| Kıyı, tasarruf | 30,3 / 35,2 / 1,70 / 83 | 30,2 / 35,4 / 1,80 / 89 |
| Orman, tasarruf | 30,1 / 35,2 / 2,00 / 88 | 30,1 / 35,3 / 2,00 / 90 |

3.4’teki C172 ölçümlerine göre dengeli kıyı uçuşunda masaüstü p95 süresi 17,7 ms’den 18,4 ms’ye geldi. Çizim çağrısı 92’de kaldı. Tüm rotalarda fizik 120–121 adım/sn. Testler kare hızı sınırlı ve kısa süreli. Telefon ölçümü aynı bilgisayarda emülasyonla yapıldı.

ESLint, tip kontrolü, değişen kodun Prettier kontrolü, 89 Vitest testi, dokuz Playwright testi ve üretim derlemesi geçti. JSBSim’in mevcut `node:module` uyarısı devam ediyor. Üç model değiştirme çevriminde Şimşek X sahnesinde 66 geometri ve 19 doku sayıldı, WebGL hata kodu sıfır kaldı. Ters uçuşta duraklatma ve devam, iki yönde tono, kamera ve piste dönüş tarayıcıda doğrulandı. 568×320 ve 844×390 görünümlerinde uçak seçimi ve sağ tono kontrol edildi.

Yerel Docker servisi yeniden derlendi ve sağlıklı çalışıyor. Çevrimdışı telefon emülasyonunda dört önizleme dahil oyun dosyaları servis çalışanından yüklendi. Kıyı turunda Şimşek X ile tam gaz başlangıcı ve dokunmatik sağ tono komutu, ardından Toros ST ile 31 ft’den 88 ft’ye kalkış doğrulandı. Yardım metni güncellendikten sonra Şimşek X tarayıcı testi tekrar geçti.

Sonraki görsel adım 3.5 volumetrik bulutlar ve düşük maliyetli seçenek.

## 2026-12-27 — Şimşek X’te basılı tutarak akrobasi

Yardımlı modda Boşluk, Q, E ve üç otomatik manevra düğmesi kaldırıldı. Kısa girişler normal uçuş düzeltmesi olarak kalıyor. Tek başına ↓, ← veya → 0,3 saniye basılı tutulunca takla ya da tono başlıyor. Basılı tutmaya devam edince uçak tekrar dönebiliyor. Tuşu bırakınca Yardımlı mod düz uçuşa dönmeye çalışıyor. ↓ ile yan ok birlikte kullanıldığında keskin dönüş korunuyor. Telefonda aynı seçim kolun yönü ve ne kadar çekildiğiyle yapılıyor. Gerçekçi mod ve diğer uçakların kumandaları korundu.

Kumanda, manevraya başlama koşullarını ilk girişte kontrol ediyor. Böylece kalkış sırasında basılı tutulan ↓, hız ve irtifa kazanınca beklenmedik bir taklaya dönüşmüyor. Yardımlı uçuşta yüksek hızda toparlarken irtifa dümeni sınırlandırılıyor. Uzun tonolarda kanatların konumuna göre dümen yönü değişiyor. Takla yarıda kesilince kamera dikey ve ters konumlarda uçağı izlemeyi sürdürüyor ve ufka yavaşça dönüyor.

640 m irtifa, 72 m/sn ve tam gazla başlayan JSBSim denemesinde 11 saniyelik çekiş yaklaşık bir takla sürdü. 10 saniyelik kesintisiz sağ tonoda yaklaşık 4 m, solda 12 m irtifa kazanıldı. Taklanın tepesinde tuşu bırakınca, 60 Hz örneklemede kameranın tek karedeki en yüksek açı değişimi ilk denemedeki yaklaşık 27°’den 2°’nin altına indi. Hız ve irtifa manevra süresini etkiliyor. Arka arkaya yapılan taklalar özellikle yüksekte hız kaybettirebiliyor.

ESLint, tip kontrolü, Prettier, 94 Vitest testi ve üretim derlemesi geçti. Docker servisi güncellendi ve sağlık kontrolünden geçti. Çevrimdışı Chromium telefon emülasyonunda Şimşek X ile sağ kolu yana çekip tutma, bırakma ve ardından Toros ST ile kalkış doğrulandı.

Playwright turunda Şimşek X dahil sekiz test geçti. C172 testi pistte uçuşu ve frenlemeyi tamamladıktan sonra iki geliştirme dosyası için `net::ERR_ABORTED` kaydı nedeniyle ağ kontrolünde kaldı. Aynı test tek başına, kod değişikliği yapılmadan tekrar çalıştırıldı ve geçti.

## 2026-12-27 — Şimşek X’te manevra sonrası salınım

Yardımlı modda yatış komutu daha yavaş artıyor ve bırakınca daha çabuk sıfırlanıyor. Tono yarıda kesildiğinde keskin dönüş için sağlanan ek kaldırma komutla birlikte azalıyor. Büyük dikey hız hatalarında otomatik trim sabit kalıyor. Hızlı uçuşta burnu aşağı iten düzeltme sınırlandı. Gerçekçi mod ve diğer uçaklar değişmedi.

640 m irtifada, 72 m/sn başlangıç hızı ve tam gazla dört saniye uçtuktan sonra bir saniyelik girişleri ayrı ayrı denedim. Bırakmayı izleyen beş saniyede ↓ ile en düşük burun açısı −4,5°’den −0,5°’ye, → ile en büyük yön sapması 24,4°’den 11,4°’ye geldi. Dik tırmanışta taklayı kesmek hâlâ ciddi hız kaybına ve uzun toparlanmaya yol açabiliyor.

Prettier, ESLint, tip kontrolü, 97 Vitest testi ve üretim derlemesi geçti. Şimşek X dahil sekiz Playwright testi ilk turda geçti. C172 uçuşu tamamlandı fakat `MainAirport.ts` isteğinde `net::ERR_ABORTED` kaydı nedeniyle ağ kontrolü başarısız oldu. Aynı test tek başına tekrarlandığında geçti. Yerel Docker servisi güncellendi ve çevrimdışı dokunmatik uçuş testi geçti.

## 2026-12-27 — Kıyı slalomu

Ana pistin batısındaki kıyıda sekiz halkalı, yaklaşık 3,8 km uzunluğunda bir rota var. Pistteki hızlı başlangıç düğmesi mevcut uçağı kullanıyor. Duraklatma menüsünde dört uçaktan biri seçilebiliyor. Parkur havada, 110 m irtifada ve %75 gazla başlıyor. Şimşek X’te parkur sırasında Yardımlı modun basılı tutma hareketleri devre dışı. Serbest uçuşta aynı kumandalarla takla ve tono yapılabiliyor.

Her halkanın düzlemi ile uçağın iki kare arasındaki yolunun kesişimi kontrol ediliyor. Uçağın merkezi açıklıktan geçerse halka sayılıyor. Kaçırılan halkalar kırmızı işaretleniyor, uçuş kesilmiyor. Sonuç sekiz saniye gösteriliyor. Bu sırada tekrar uçmak veya serbest uçuşa devam etmek mümkün. Aynı anda en fazla üç halka çiziliyor ve sonraki turlarda aynı geometri kullanılıyor. Yerel üretim paketinin gzip toplamı 794.167 bayttan 796.015 bayta çıktı.

Dört uçakla JSBSim denemelerinde yalnızca sağ ve sol oklarla sekiz halka geçildi. Chromium’da C172 ile yön göstergesi takip edilerek 8/8 tamamlandı, tekrar uçuş ve piste dönüş doğrulandı. 568×320 ve 844×390 dokunmatik ekranlarda menü kontrol edildi. Yerel Docker servisi güncellendi. Çevrimdışı telefon emülasyonunda slalom, ilk halka, serbest uçuşa dönüş ve kalkış geçti. Dış sunucuya yayın yapılmadı.

Prettier, ESLint, tip kontrolü, 104 Vitest testi ve üretim derlemesi geçti. Playwright turunda 10 testten 9’u geçti. C172 kalkış ve iniş senaryosu, geliştirme sunucusundaki Three.js isteğinin kesilmesi nedeniyle ağ kontrolünde kaldı. Tek başına tekrar çalıştırılınca geçti.

## 2026-12-27 — Deniz, arazi ve gün ışığı

Denizde iki yönde ilerleyen dalgalar, güneş yansımaları ve kıyıda parçalı köpük için mevcut arazi dokusu kullanılıyor. Göl ve nehir daha sakin. Dalgalar uçuşla duruyor ve günün saatini hızlandırınca aynı hızda kalıyor. Su seviyesi ve uçuş fiziği değişmedi. Kıyıya ıslak kum, tarlalara farklı genişliklerde ekim şeritleri, dik yamaçlara eğimli kaya katmanları eklendi.

Dengeli modda arazi çizilirken güneş yönünde 160–2560 m arasında beş yükseklik örneği alınıyor. Sırtların arkasında doğrudan ışık azalıyor. Ağaçların zemin gölgeleri 620 m’ye kadar uzanıyor. Tasarruf modunda bu iki işlem kapalı. Yeni doku dosyası eklenmedi. Aynı yerel Node.js sürümünde çevrimdışı paketin gzip toplamı 796.015 bayttan 797.355 bayta çıktı.

Apple M4 ve Chromium ile 1920×1200 çizim tamponunda C172 slalom, kıyı, göl, dağ ve orman rotalarında 60,0–60,2 FPS görüldü. Kare süresinin 95. yüzdelik değeri 17,6–18,0 ms, fizik 120 Hz idi. İlk slalom ölçümünde ortanca GPU süresi 3,23 ms’den 3,84 ms’ye çıktı. `0d98cab` ve yeni sürümle dönüşümlü dörder koşuda tur medyanlarının ortalaması sırasıyla 3,78 ve 3,83 ms oldu. Aynı bilgisayardaki 844×390 dokunmatik emülasyonda tasarruf modu yaklaşık 30, dengeli mod yaklaşık 60 FPS verdi. Fiziksel telefon ölçümü yapılmadı.

## 2026-12-28 — 3.5 Hacimsel bulutlar

Dengeli HDR modunda 1.570–3.200 m aralığında rüzgârla sürüklenen parçalı bulutlar var. Arazi işçisi bir kez 256² Perlin örtü haritası ve 64³ Worley dokusu hazırlıyor. M4 masaüstü ölçümünde bu işlem 23,2 ms sürdü. Mevcut Three.js sahnesiyle ve yerel metre koordinatlarıyla çalışıyor. Ek paket veya indirilecek doku yok. Yerel derlemenin çevrimdışı gzip toplamı 797.355 bayttan 800.513 bayta çıktı.

Işınlar her eksende çizim boyutunun üçte birinde en fazla 36 adımda örnekleniyor. Yoğun bölgelerde işlem erken bitiyor. Önceki karenin örnekleri kamera hareketine ve rüzgâra göre yeni kareye taşınıyor. Konum ve saat sıçramalarında, boyut ve güç modu değişimlerinde geçmiş temizleniyor. Güneşe doğru iki yoğunluk örneği bulutun kendi gölgesini veriyor. Dağlar ve uçak ile örtüşmede her ışın için opaklık ağırlıklı tek mesafe kullanılıyor. Dağların bulutla kesiştiği yerlerde bu yaklaşık hesap görünür olabilir. Araziye düşen yumuşak gölge aynı örtü haritasından hesaplanıyor.

Tasarrufta ve HDR desteği yokken gökyüzünde hareketli, güneşe göre aydınlatılan bir katman kullanılıyor. Bu modda hacim ve araziye düşen bulut gölgeleri kapalı. F3 panelinde etkin seçenek görünüyor. Bulutlar oyun durduğunda duruyor. Güneş saatini hızlandırmak rüzgârı hızlandırmıyor. Uçuş fiziği değişmedi.

Apple M4, Chromium, C172. Aynı rotalar için `ae50285` ile yeni sürüm karşılaştırıldı. Dengeli modda 1920 × 1200, tasarrufta 1280 × 800 çizim tamponu kullanıldı. İlk iki sayısal sütunda önceki ve yeni kare hızları, sonraki sütunlarda önceki ve yeni süreler bulunuyor.

| Rota | Önce FPS | 3.5 FPS | p95 ms | Ortanca GPU ms |
| --- | ---: | ---: | ---: | ---: |
| Kıyı slalomu | 60,0 | 60,1 | 18,1 → 17,8 | 3,75 → 3,96 |
| Kıyı | 60,3 | 60,2 | 17,9 → 17,7 | 3,77 → 3,69 |
| Göl | 60,1 | 60,0 | 17,9 → 17,9 | 3,23 → 3,42 |
| Dağ | 60,1 | 60,3 | 17,7 → 17,8 | 3,24 → 3,39 |
| Orman | 60,1 | 60,3 | 17,9 → 17,7 | 3,60 → 3,72 |
| Bulut içi | — | 60,1 | 17,7 | 3,58 |
| Bulut üstü | — | 60,1 | 17,7 | 3,28 |
| Orman, tasarruf | 30,1 | 30,2 | 34,4 → 34,5 | 1,55 → 1,85 |
| Kıyı, tasarruf | 30,3 | 30,2 | 34,7 → 34,4 | 1,82 → 1,74 |

Dengeli moddaki beş ortak rotanın ortanca GPU sürelerinin ortalaması 3,52 ms'den 3,64 ms'ye çıktı. Hacimsel çizim iki ek çizim çağrısı kullanıyor. Tasarrufta çağrı sayısı değişmedi. Kısa ölçümlerde işletim sistemi ve GPU yükü süreleri etkileyebilir.

Aynı M4 üzerinde 844 × 390 dokunmatik Chromium emülasyonunda dengeli modda kıyı, göl, dağ ve orman 60,2–60,3 FPS'den 60,1–60,2 FPS'ye, p95 aralığı 17,7–18,1 ms'den 17,7–18,3 ms'ye geldi. GPU medyanları 2,25–2,60 ms ve 2,36–2,76 ms idi. Bulut içinde 60,2 FPS, üstünde 60,1 FPS görüldü. Tasarrufta slalom, kıyı ve orman 30,1–30,3 FPS verdi. Fizik her iki ekranda da yaklaşık 120 Hz'de kaldı. Fiziksel telefon ölçümü yapılmadı.

Prettier, ESLint, TypeScript kontrolü, 106 Vitest testi, üretim derlemesi ve 12 Playwright senaryosu geçti. Yerel Docker sürümünde F3 panelinde 3B bulutlar görüldü. Çevrimdışı dokunmatik emülasyonda slalom, uçak değişimi, tono ve Toros ST ile kalkış geçti. Sekiz sahnenin önceki ve yeni görüntüleri yerel `screenshots/clouds/comparison.html` dosyasında karşılaştırılabilir. Bu dosya Git dışında tutuluyor.

## 2026-12-28 — 3.6 Deniz yüzeyi

Dengeli modda dört farklı yönden gelen Gerstner dalgaları yakındaki deniz yüzeyini yatay ve düşey hareket ettiriyor. 3 m aralıklı ızgara kamerayı tam hücrelerle izliyor. Dalga yüksekliği sığ suda, kameradan 86–135 m uzaklıkta ve 200–420 m irtifada kademeli olarak azalıyor. Işık hesabında dalga eğimleri 2,7 km'ye kadar devam ediyor. Kıyı köpükleri sığlığa doğru ilerliyor. Göl ve nehir sakin kalıyor. Dalgalar görsel, denize temas hâlâ ortalama su seviyesinde hesaplanıyor.

Deniz için tek çizim çağrısı korunuyor. Yakında 17.672 üçgen, 420 m ve üstünde veya tasarruf modunda önceki 512 üçgen kullanılıyor. Tasarrufta da ince dalgalar, güneş parıltısı ve kıyı köpüğü hareketli. Dengeli modda gökyüzü yansıması için mevcut bulut örtüsü örnekleniyor. Bu yaklaşık hesapta uçak veya arazi yansıması yok. Yeni doku, ayrı bir yansıma geçişi veya bağımlılık eklenmedi. Yerel çevrimdışı paketin gzip boyutu 800.513 bayttan 801.861 bayta çıktı.

Apple M4, Chromium, C172 ile `338af6e` ve 3.6 için aynı rotalar ölçüldü. Çizim tamponu dengeli modda 1920 × 1200, tasarrufta 1280 × 800. GPU süresi tüm karenin çizimini kapsıyor.

| Rota | 3.5 FPS | 3.6 FPS | p95 ms | Ortanca GPU ms |
| --- | ---: | ---: | ---: | ---: |
| Açık deniz, 45 m | 60,2 | 60,3 | 17,8 → 17,5 | 2,77 → 3,14 |
| Kumsal, 85 m | 60,3 | 60,0 | 18,0 → 17,6 | 3,37 → 3,59 |
| Kıyı slalomu | 60,1 | 60,2 | 17,5 → 17,7 | 3,76 → 3,92 |
| Kıyı, 640 m | 60,2 | 60,2 | 17,6 → 17,4 | 3,90 → 3,81 |
| Göl | 60,1 | 60,0 | 17,5 → 17,6 | 3,36 → 3,46 |
| Dağ | 60,0 | 60,0 | 17,6 → 17,6 | 3,42 → 3,56 |
| Orman | 60,0 | 60,1 | 17,7 → 17,5 | 3,82 → 3,82 |
| Açık deniz, tasarruf | 30,3 | 30,3 | 34,4 → 34,2 | 1,43 → 1,21 |
| Kıyı, tasarruf | 30,0 | 30,3 | 34,3 → 34,2 | 1,68 → 1,60 |
| Orman, tasarruf | 30,3 | 30,1 | 34,4 → 34,2 | 2,38 → 2,04 |

Masaüstünde en büyük GPU süresi artışı ekranın çoğunu denizin kapladığı açık deniz rotasında 0,37 ms oldu. Kumsalda artış 0,22 ms idi. Kısa turlarda diğer sistem yükleri de ölçümleri etkileyebilir. Çizim çağrılarının sayısı aynı kaldı. Fizik yaklaşık 120 Hz'de çalıştı.

Aynı M4 üzerinde 844 × 390 dokunmatik Chromium emülasyonunda açık deniz ve kumsal iki sürümde de 60,2 FPS verdi. Açık denizde p95 17,6 → 17,4 ms, ortanca GPU süresi 2,25 → 2,23 ms oldu. Kumsalda p95 17,7 → 17,5 ms, ortanca GPU süresi 2,41 → 2,48 ms oldu. Tasarrufta açık deniz her iki sürümde 30,3 FPS verdi. Fiziksel telefon ölçümü yapılmadı.

Ek görüntü kontrolünde sabit kamerayla 512 × 176 piksellik bir deniz kesiti örneklendi. Hücre sınırında kameranın 0,2 mm ilerlemesiyle RGB kanalı başına ortalama mutlak değişim 255 üzerinden 0,023, 420 m geçişinde 0,018 oldu. Güneş ve bulutlar sabit tutulduğunda 256 saniyelik dalga döngüsünün başı ve sonu aynı görüntüyü verdi. On alçalma ve tırmanıştan sonra geometri, doku ve program sayıları 68, 23 ve 23 olarak kaldı.

Prettier, ESLint, TypeScript, üretim derlemesi, 107 Vitest testi ve 12 Playwright senaryosu geçti. Yerel Docker sürümü konsol hatasız açıldı. Çevrimdışı dokunmatik emülasyonda slalom, uçak değişimi, tono ve kalkış geçti. Sekiz sahne için 3.5 ve 3.6 görüntülerini karşılaştıran yerel `screenshots/sea/comparison.html` dosyası 1200 ve 390 piksel genişlikte kontrol edildi. Görüntüler ve karşılaştırma dosyası Git dışında tutuluyor.

## 2026-12-28 — 3.7 Parlama, kenar yumuşatma ve renk

Dengeli HDR modunda parlak yansımalar, güneş ve pist lambaları çevrelerine yumuşak ışık yayıyor. Parlak bölgeler her eksende dörtte bir çözünürlükte ayrılıyor. Yatay ve dikey Gauss filtresi iki küçük tamponu sırayla kullanıyor. 1920 × 1200 çizim boyutunda iki adet 480 × 300 R11F_G11F_B10F tampon toplam 1.152.000 bayt tutuyor. Tam çözünürlükte tek çıkış geçişi parlamayı doğrusal renkte ekliyor, Three.js'in ACES dönüşümünü, gölge ve aydınlık alanlara hafif renk düzenlemesini ve sRGB dönüşümünü uyguluyor. Koyu tonlar hafifçe açıldı. Gösterge ve menüler bu işlemlerin dışında.

M4'te kanat destekleri ve gövde yazıları 4× MSAA ile daha düzgün göründü. Donanım destekliyorsa 4× veya 2× MSAA korunuyor. Paketlenmiş HDR ile ortak örnek sayısı yoksa Three.js'in SMAA geçişi kullanılıyor. İkisi aynı anda çalışmıyor. SMAA önceki kareyi kullanmıyor. F3 panelinin `Effects` satırı etkin seçeneği gösteriyor.

Tasarruf ve HDR desteği olmayan cihazlarda doğrudan çizim sürüyor. Önceki ve yeni sürümde aynı zaman adımlarıyla kaydedilen tasarruf görüntüsü birebir aynı çıktı. Tasarrufa geçerken iki parlama tamponu ve kullanılıyorsa üç SMAA tamponu serbest bırakılıyor. Duraklatma sırasında ilk karede hazır olmaları için iki sabit SMAA tablosu korunuyor. MSAA desteği kapatılarak yapılan üç geçişte doku sayısı her seferinde 30 → 21 → 30 oldu. Yeni bağımlılık eklenmedi. SMAA'nın gömülü tablolarıyla birlikte yerel çevrimdışı paketin gzip boyutu 801.861 bayttan 841.621 bayta çıktı.

Apple M4, Chromium, C172 ile `efc5f2e` ve 3.7 karşılaştırıldı. Masaüstünde 4× MSAA ile 1920 × 1200, tasarrufta 1280 × 800 çizim tamponu kullanıldı. GPU ölçümü tüm kareyi kapsıyor.

| Rota | 3.6 FPS | 3.7 FPS | p95 ms | Ortanca GPU ms |
| --- | ---: | ---: | ---: | ---: |
| Kıyı slalomu | 60,2 | 60,0 | 18,0 → 17,6 | 3,88 → 3,92 |
| Kıyı | 60,3 | 60,1 | 17,7 → 17,9 | 3,87 → 3,81 |
| Göl | 60,2 | 60,0 | 17,6 → 18,0 | 3,46 → 3,55 |
| Dağ | 60,0 | 60,3 | 17,9 → 17,7 | 3,45 → 3,55 |
| Orman | 60,0 | 60,2 | 17,9 → 17,7 | 3,67 → 3,79 |
| Açık deniz | 60,3 | 60,0 | 17,8 → 17,7 | 3,12 → 3,42 |
| Kumsal | 60,3 | 60,1 | 17,7 → 17,6 | 3,50 → 3,59 |
| Bulut içi | 60,3 | 60,3 | 17,7 → 17,7 | 3,53 → 3,77 |
| Bulut üstü | 60,2 | 60,2 | 17,7 → 17,7 | 3,20 → 3,42 |
| Orman, tasarruf | 30,1 | 30,1 | 34,1 → 34,2 | 1,92 → 2,04 |
| Kıyı, tasarruf | 30,0 | 30,0 | 34,5 → 34,5 | 1,56 → 1,75 |
| Açık deniz, tasarruf | 30,0 | 30,0 | 34,5 → 34,4 | 1,21 → 1,31 |

Masaüstünde dengeli moddaki dokuz uçuş rotasının GPU medyanlarının ortalaması 3,52 ms'den 3,65 ms'ye çıktı. p95 her iki sürümde en fazla 18,0 ms idi. MSAA kullanılan yolda parlama için üç küçük çizim çağrısı eklendi. SMAA gereken cihazlarda ayrıca üç tam ekran çağrısı var. Tasarrufta çizim çağrısı değişmedi. Üç saniyelik kısa turlarda sistem yükü ve GPU frekansı süreleri etkileyebilir.

Aynı M4 üzerinde 844 × 390 dokunmatik Chromium emülasyonunda dengeli moddaki sekiz rota 60,0–60,3 FPS'den 60,1–60,2 FPS'ye geldi. p95 aralığı 17,7–18,2 ms'den 17,6–18,2 ms'ye, GPU medyanlarının ortalaması 2,46 ms'den 2,44 ms'ye geldi. Tasarrufta slalom, kıyı, orman ve açık deniz iki sürümde de 30,0–30,3 FPS verdi. Fizik hızı masaüstünde ve emülasyonda yaklaşık 120 Hz olarak kaldı. Fiziksel telefon ölçümü yapılmadı.

Prettier, ESLint, TypeScript, üretim derlemesi, 107 Vitest testi ve 13 Playwright senaryosu geçti. Yerel Docker sürümünde F3 panelinde 4× MSAA, bloom ve renk düzenlemesi doğrulandı. Çevrimdışı dokunmatik emülasyonda slalom, uçak değişimi, tono ve Toros ST kalkışı geçti. 11 sahnenin 3.6 ve 3.7 görüntülerini karşılaştıran `screenshots/finish/comparison.html` dosyası 1200 ve 390 piksel genişlikte denendi. Dosya yerel olarak Git dışında tutuluyor. Faz 3 tamamlandı. Sırada 4.1 kokpit kamerası ve panel göstergeleri var.

## 2026-12-28 — 4.1 Kokpit ve uçuş göstergeleri

**C** veya dokunmatik kamera düğmesiyle takip, kokpit ve yakın takip arasında geçiş yapılıyor. Kamera pilotun sol koltuğunda gövdenin konumunu ve yönelimini doğrudan izliyor. Sürükleyerek çevreye bakılabiliyor. Fare tekerleği görüş açısını değiştiriyor. Çift tık bakışı ortalıyor. **R** ve uçak seçimi pilotun bakışını ortalıyor. Kokpitten çıkışta dış kameranın görüş açısı ve yakın kırpma mesafesi geri geliyor.

Dört model aynı temel gösterge düzenini kullanıyor. Tavan, kanat destekleri, döşeme, motor kaportası ve tescil uçağa göre değişiyor. Uçuş modelinin çizilen kareye ait değerleri hava hızı, yapay ufuk, üç ibreli altimetre, dönüş, yön, dikey hız, devir ve yakıt göstergelerine aktarılıyor. Dönüş ibresi sapma ve yatış hızını, bilye yan kayma açısını izliyor. Bilye yanal ivmeyi yaklaşık olarak temsil ediyor. Analog kadranların hız, dikey hız ve devir sınırları 200 kt, ±2.000 ft/dk ve 3.000 RPM. Sayısal ekran bu sınırların dışındaki değerleri de gösteriyor. Lövye, gaz ve flap hareketli. Elektrik anahtarları, karışım kolu ve ayar düğmeleri dekoratif.

Kabin ilk kez kokpite geçerken oluşturuluyor. Sabit parçalar tek geometride, ölçekler ve yazılar tek kaplamada birleşiyor. İbreler ve kartlar konum veya açı değiştiriyor. Yalnızca 384 × 288 piksellik ekranın değişen değerleri saniyede en fazla on kez dokuya yazılıyor. Dış kameradayken kabin çizilmiyor ve göstergeler güncellenmiyor. Uçak değişiminde geometri, malzeme ve kaplamalar serbest bırakılıyor. Harici model veya yeni bağımlılık eklenmedi.

### 4.1 performans ölçümü

Apple M4 üzerinde Metal kullanan Chromium'da, her rota için 1,25 saniye ısınma ve 3 saniye örnekleme yapıldı. 3.7'de `node scripts/terrain-bench.mjs --gpu`, 4.1'de ek olarak `--cockpit` kullanıldı. Kıyı ve ormanda aynı konum, yön ve hızdan başlandı. Kokpitin görüş açısı 74°, dış kameranınki 46° olduğu için görünen arazi miktarı da değişiyor. GPU verileri kare süresinin medyanı, p95 iki kare arasındaki sürenin 95. yüzdeliği.

| Masaüstü 1440 × 900 | 3.7 takip FPS | 4.1 takip FPS | 4.1 kokpit FPS | 4.1 takip → kokpit GPU (ms) | 4.1 kokpit p95 (ms) |
|---|---:|---:|---:|---:|---:|
| Kıyı | 60,2 | 60,2 | 60,1 | 3,93 → 3,85 | 18,6 |
| Orman | 60,2 | 60,3 | 60,3 | 3,73 → 4,30 | 17,9 |
| Kıyı, tasarruf | 30,3 | 30,3 | 30,3 | 1,75 → 1,72 | 34,5 |
| Orman, tasarruf | 30,1 | 30,1 | 30,2 | 2,00 → 1,89 | 34,6 |

Dengeli modda dış kameranın çizim çağrısı sayısı kıyıda 97, ormanda 104 olarak kaldı. Kokpitte sırasıyla 102 ve 105 çağrı ölçüldü. Dış kamerada kıyı ve orman için p95, 3.7'de 17,7 ve 17,8 ms iken 4.1'de 18,5 ve 18,3 ms çıktı. Kısa örneklerdeki süreler sistem yüküne göre değişebilir. İlk geçişte kabinin hazırlanması sabit hız ölçümünün dışında.

Aynı M4'te 844 × 390 dokunmatik Chromium emülasyonunda kokpit iki rotada da dengeli modda 60,2 FPS, tasarrufta 30,3 FPS verdi. Dengeli modda kıyı ve orman GPU medyanları takipte 2,55 ve 2,77 ms, kokpitte 2,66 ve 3,49 ms oldu. Her iki ekranda fizik 120–121 Hz ölçüldü. Fiziksel telefon sınanmadı.

Rota ölçümlerinin ardından ilk girişteki gecikme için sabit panel dokusundaki benek sayısı azaltıldı ve kabin hazırlığı kamera komutuna taşındı. Masaüstünde kıyı uçuşunda ilk kokpit karesinin önceki kareyle arası bir denemede 81,3 ms iken bu düzenlemeden sonra 59,9 ms oldu. Aynı uçakta sonraki iki giriş 17,6 ve 17,0 ms sürdü. İlk açılışta kısa bir takılma görülebilir. Sıkıştırılmış çevrimdışı paket 841.621 bayttan 853.708 bayta çıktı.

Prettier, ESLint, TypeScript, üretim derlemesi, 108 Vitest testi ve 14 Playwright senaryosu geçti. Yerel Docker sürümünde çevrimdışı dokunmatik kamera değişimi, slalom, uçak seçimi, tono ve Toros ST kalkışı doğrulandı. Dört uçak arasında dış kamerada üç, kokpitte iki tur değişim boyunca her modelin doku ve geometri sayıları sabit kaldı. Git dışındaki `screenshots/cockpit/gallery.html` içinde 11 görünüm, `screenshots/cockpit/final/kokpit.mp4` içinde Docker sürümünden 16,8 saniyelik kıyı uçuşu var. Galeri 1440 ve 390 piksel genişlikte sınandı. Sıradaki adım 4.2.

## 2026-12-28 — 4.2 Pervane, iniş takımı, titreşim ve ışıklar

Dört uçakta pervane kanatları 125–765 RPM arasında kademeli olarak saydam bir diske dönüşüyor. Disk kokpitte daha silik. Tekerlekler yerde kendi doğrultularındaki hıza göre dönüyor. Dönüşte iç ve dış tekerleğin hızları farklı. Kalkıştan sonra tekerlekler yavaşlıyor ve fren yalnızca ana tekerlekleri durduruyor. Burun çatalı yönlendirmeyi, ana bacaklar her tekerleğin JSBSim sıkışma değerini izliyor. Uçuş fiziği değişmedi.

Motor devri ve yerdeki hız pilotun görüşüne hafif bir titreşim ekliyor. Sistemin hareketi azaltma tercihi açıkken bu etki kapanıyor. Türbülansın kokpite etkisi 4.4'te hava durumuyla birlikte ele alınacak.

İniş farları ilk açılışta yanıyor. Uçuşta **L** ve duraklatma menüsündeki düğme aynı ayarı değiştiriyor. Kokpitteki **LAND** anahtarı bu ayarı gösteriyor. Seyir, kuyruk ve çakar ışıkları bağımsız çalışıyor. Burundaki iki farın ışığı pist, arazi ve yerleşim yüzeylerinde 155 metreye kadar tek bir hüzme olarak hesaplanıyor. Farlar için ayrı bir gölge geçişi yok. Ağaçlar ve su bu ışığı almıyor.

Yarım kalan tarayıcı testlerinde iki sorun saptandı. Motor dururken diskin son bulanıklık değeri artık sıfırlanıyor. Pistten hava rotasına geçiş testinde fizik konumu anında değiştiği için ilk çizimden önce eski amortisör konumu okunuyordu. Test artık yeni uçuşun ilk simülasyon adımından sonra ölçüyor. Yakın çekimde görülen burun çatalının kaportadan taşması ve pervane kanatlarının dönüş yönüne göre açısı da düzeltildi.

### 4.2 doğrulama

Değişen kod için Prettier, `npm run typecheck`, `npm run lint`, `npm test` (113 test), `npm run test:e2e` (16 senaryo) ve `npm run build` geçti. C172 ana pistte 55 kt'a ulaştı, kalktı, aynı piste indi ve pist başından 1.138 m ileride durdu. Dört uçak arasında tekrarlı geçişlerde her görünüm için geometri ve doku sayıları sabit kaldı. Gece far testi kokpitten pistteki piksel parlaklığını karşılaştırdı.

Vite üretim önizlemesinde `node scripts/smoke.mjs` konsol hatası bildirmedi. `node scripts/offline.mjs` ile bağlantı kesildikten sonra yeni sekmede açılış, dokunmatik far kumandası, slalom, uçak değişimi, tono ve Toros ST kalkışı geçti. Çevrimdışı paket 16 dosya, gzip ile 857.492 bayt. Yeni bağımlılık veya indirilen model yok.

Git dışında tutulan `screenshots/mechanics/gallery.html` dosyasında 10 sahnenin 4.1 ve 4.2 görüntüleri ile `after/toros.mp4` içinde 23,7 saniyelik sessiz motor çalıştırma ve taksi kaydı var. Galeride 20 görüntünün yüklenmesi, karşılaştırma kaydırıcısı, sürüm seçimi ve video oynatma 1440 × 900 ve 390 × 844 boyutlarında doğrulandı.

### 4.2 performans ölçümü

Apple M4 ve Chromium üzerinde C172 ile `node scripts/terrain-bench.mjs --gpu --cockpit --lights` çalıştırıldı. Her rotada 1,25 saniye ısınmadan sonra en az 3 saniye ölçüm alındı. Aşağıdaki tabloda 4.1'in önceki yerel kaydı (`screenshots/mechanics/before/desktop.log`) ile son 4.2 ölçümü (`screenshots/mechanics/verified/desktop.log`) karşılaştırılıyor. Masaüstü çizim boyutu 1920 × 1200. GPU süreleri ortanca değerlerdir.

| Rota | 4.1 → 4.2 FPS | p95 kare süresi (ms) | GPU (ms) | Çizim çağrısı |
|---|---:|---:|---:|---:|
| Park | 30,0 → 30,0 | 34,6 → 35,0 | 4,01 → 4,12 | 107 → 109 |
| Kıyı, takip | 60,2 → 60,1 | 17,9 → 17,9 | 3,54 → 3,82 | 97 → 98 |
| Orman, takip | 60,2 → 60,1 | 17,9 → 17,8 | 4,12 → 4,01 | 104 → 105 |
| Kıyı, kokpit | 60,2 → 60,2 | 17,9 → 17,9 | 3,90 → 4,97 | 102 → 103 |
| Orman, kokpit | 60,2 → 60,2 | 18,1 → 17,9 | 4,08 → 4,12 | 105 → 106 |
| 4.2 gece yaklaşması, far kapalı → açık | 60,2 → 60,2 | 17,9 → 17,8 | 3,66 → 3,74 | 100 → 100 |

Kıyıda kokpitin GPU süresi bu kısa ölçümde 1,07 ms arttı. Kare hızı ve p95 aynı kaldı. Gece farları açmak ayrı bir çizim çağrısı eklemedi. Tasarrufta 1280 × 800 çizim boyutunda kıyı ve orman 30,1–30,2 FPS verdi. Fizik 120–121 Hz ölçüldü. Kısa ölçümlerdeki GPU farkları sistem yüküne göre değişebilir.

Aynı komuta `--mobile` eklenerek bu Mac'te 844 × 390 dokunmatik Chromium emülasyonu çalıştırıldı. Dengeli çizim 60,0–60,3 FPS, tasarruf 30,1–30,3 FPS verdi. Gece yaklaşmasında farlar kapalıyken 60,1 FPS ve 2,62 ms, açıkken 60,2 FPS ve 2,76 ms ölçüldü. İki durumda da 101 çizim çağrısı vardı. Fiziksel telefonda ölçüm yapılmadı.

Görev listesindeki 45 maddenin 33'ü tamamlandı. İsteğe bağlı harici GLB dışında 11 madde kaldı. Sırada 4.3 ses motoru var.

## 2026-12-28 — 4.3 Uçuş sesleri

- Dört uçak da ortak dört silindirli motor ve iki kanatlı pervane modelini kullanıyor. Web Audio ilk etkileşimde kısa ses örneklerini üretiyor. Marş, motor devri, gaz, pervane, stereo hava akımı, yüzeye ve frenlemeye bağlı tekerlek sesi, ilk temas ve stall uyarısı uçuş verilerini izliyor. Kokpit filtresi dış sesleri azaltıyor, uyarıyı koruyor.
- Başlangıç seviyesi %65. K veya hoparlör düğmesi sesi kapatıp önceki seviyeye getiriyor. Duraklatma menüsünde seviye ayarlanabiliyor. Duraklatmada, gizli sekmede, dik telefon ekranında ve sessizde kısa bir geçişten sonra ses işleme askıya alınıyor.
- Harici ses dosyası veya bağımlılık eklenmedi. Altı ses tamponunun ham verisi yaklaşık 1,01 MiB. Bu değer tarayıcının toplam bellek kullanımını kapsamıyor. Çevrimdışı paketteki 16 dosyanın sıkıştırılmış toplamı 857.492 bayttan 859.834 bayta çıktı.
- Tip denetimi, lint, üretim derlemesi, 115 Vitest ve 18 Chromium testi geçti. Ses testleri çalışan çıkışı örnekledi, duraklatma ve sessizi doğruladı. Ayrı bir çevrimdışı ses testinde uçuş durumlarına göre sinyal düzeyleri karşılaştırıldı. Üretim sürümünde konsol temizdi. Çevrimdışı dokunmatik testte ses kontrolleri ve 31 ft'ten 88 ft'e kalkış geçti.
- Yerel dinleme örneği `screenshots/audio/altitude.wav`. Aynı ses motoruna 16 saniyelik örnek uçuş verileri verildi. Bu dosya oyun paketine dahil değil.

### 4.3 performans ölçümü

Apple M4 ve Chromium'da `node scripts/terrain-bench.mjs --audio --gpu` komutu C172 ile aynı kıyı rotasında çalıştırıldı. Dokunmatik emülasyon için `--mobile` eklendi. Her koşuda 1,25 saniye ısınma ve en az 3 saniye ölçüm yapıldı. Oklar ses işleme askıdayken ve çalışırken alınan sonuçları gösteriyor.

| Görünüm | FPS | p95 kare süresi (ms) | Ortanca GPU (ms) | Çizim çağrısı |
|---|---:|---:|---:|---:|
| Masaüstü 1920 × 1200, takip | 60,2 → 60,2 | 18,1 → 17,9 | 3,58 → 3,58 | 98 |
| Masaüstü 1920 × 1200, kokpit | 60,3 → 60,2 | 17,8 → 17,9 | 4,08 → 3,75 | 103 |
| Dokunmatik 844 × 390, tasarruf, takip | 30,3 → 30,1 | 34,4 → 34,5 | 1,72 → 1,61 | 90 |
| Dokunmatik 844 × 390, tasarruf, kokpit | 30,1 → 30,1 | 34,6 → 34,4 | 2,13 → 2,46 | 86 |

Çizim çağrısı sayıları değişmedi. Fizik 120–121 Hz ölçüldü. Bu kısa karşılaştırma aynı Mac'te yapıldı. Fiziksel telefonda performans, toplam işlemci kullanımı ve pil tüketimi ölçülmedi.

Görev listesindeki 45 maddenin 34'ü tamamlandı. İsteğe bağlı harici GLB dışında 10 madde kaldı. Sırada 4.4 hava durumu var.

## 2026-12-28 — 4.4 Hava durumu ve hava sesleri

- Duraklatma menüsünde Açık, Parçalı bulutlu, Kapalı, Hafif yağmur ve Rüzgârlı dağ seçilebiliyor. Başlangıçtaki sakin ve parçalı bulutlu hava korundu. Seçim yeni uçuşta ve uçak değişikliğinde korunuyor. Sayfa yenilenince sıfırlanıyor.
- Her 120 Hz fizik adımında konum ve simülasyon zamanından yatay rüzgâr ve dikey hava akımı hesaplanıyor. JSBSim, rüzgâr göstergesi, pist tulumu, kokpit titreşimi ve sesler aynı veriyi kullanıyor. F3 yatay hız, dikey akım ve türbülans şiddetini gösteriyor. Park ve iniş ipuçları yer hızını izliyor.
- Kontrol denemelerinde tam yan rüzgâr yerdeki C172'yi sürükledi. Yatay rüzgâr yüzeyde %30'a düşüyor ve 42 m AGL'de tam değerine ulaşıyor. Dikey türbülans tekerlek temasında sıfır. Üç pistte Kapalı, Hafif yağmur ve Rüzgârlı dağ ile dokuz yardımlı C172 kalkışı pist genişliği içinde gerçekleşti. 10 saniyelik park denemelerinde en büyük yer değiştirme 9 cm oldu.
- Bulut örtüsü, gölge, güneş, sis ve yansımalar hava seçimini izliyor. Açık havada hacimsel bulut çizimi atlanıyor. Yağmurda pist hafifçe parlıyor. Uçak hızını ve rüzgârı izleyen damlalar dışarıda tek çizim çağrısıyla işleniyor. Pilot görüşünde cama tutunan damlalar için bir çağrı daha var. Yağmur 1.850–2.450 m deniz seviyesi yüksekliği arasında sönüyor.
- Dışarıdaki yağmur stereo, kokpit camına çarpan damlalar ayrı bir ses. Yüzey rüzgârı ve türbülans mevcut hava akımı örneğini kullanıyor. İki ek ses tamponu 768.000 bayt ham veri tutuyor. Yeni bağımlılık veya indirilen ses dosyası yok. 16 dosyalık çevrimdışı paketin sıkıştırılmış boyutu 859.834 bayttan 864.040 bayta çıktı.

### 4.4 performans ölçümü

Apple M4, Chromium ve C172 ile `node scripts/terrain-bench.mjs --weather --gpu` çalıştırıldı. Sonra `--mobile` eklenerek tekrarlandı. Ses açık, güneş saati sabit. Her koşuda aynı kıyı başlangıcından 1,25 saniye ısınma ve en az 3 saniye ölçüm yapıldı. Rüzgâr uçağı sürüklediğinden son konum ve görünen arazi az miktarda değişebiliyor. Masaüstünde 1920 × 1200 çizim boyutu, dokunmatik emülasyonda 844 × 390 ekran ve tasarrufta 1488 × 687 çizim boyutu kullanıldı.

Aşağıdaki çiftlerde ilk değer takip kamerası, ikinci değer kokpit için. GPU süreleri ortancadır.

| Hava | Masaüstü FPS | Masaüstü p95 (ms) | Masaüstü GPU (ms) | Tasarruf FPS | Tasarruf p95 (ms) | Tasarruf GPU (ms) |
|---|---:|---:|---:|---:|---:|---:|
| Açık | 60,3 / 60,1 | 17,7 / 17,9 | 3,70 / 3,53 | 30,2 / 30,2 | 34,5 / 34,5 | 1,65 / 1,69 |
| Parçalı bulutlu | 60,0 / 60,3 | 17,6 / 17,7 | 3,62 / 4,94 | 30,1 / 30,2 | 34,7 / 34,6 | 1,69 / 1,88 |
| Kapalı | 60,3 / 60,2 | 17,9 / 17,7 | 3,65 / 3,81 | 30,0 / 30,3 | 34,4 / 34,7 | 1,72 / 1,85 |
| Hafif yağmur | 60,3 / 60,2 | 18,3 / 17,7 | 3,64 / 5,22 | 30,2 / 30,3 | 34,3 / 34,8 | 1,80 / 1,81 |
| Rüzgârlı dağ | 60,3 / 60,2 | 18,7 / 17,9 | 3,53 / 3,97 | 30,3 / 30,3 | 34,4 / 35,0 | 1,72 / 1,88 |

Fizik 120–121 Hz ölçüldü. Masaüstü kokpitinde yağmurun ortanca GPU süresi, açık havadan 1,69 ms ve parçalı bulutlu havadan 0,28 ms yüksekti. Açık havada hacimsel bulut çizimi de kapalı. Kamera ve modların tümünde kare hızı hedefi korundu. Kısa ölçümlerden toplam işlemci yükü veya pil tüketimi çıkarılamaz. Fiziksel telefon ölçülmedi. Ham kayıtlar yerel `screenshots/weather/desktop.log` ve `screenshots/weather/mobile.log` dosyalarında.

Tip denetimi, ESLint, değiştirilen kodun Prettier denetimi, üretim derlemesi, 118 Vitest ve 20 Chromium testi geçti. Üretim sürümü çevrimdışı açıldı. Dokunmatik emülasyonda yağmur seçimi uçak değişiminde ve ekran döndürmede korundu. Parçalı bulutlu havaya döndükten sonra dokunmatik kalkış 31 ft'ten 88 ft'e ulaştı. Menü 568 × 320, 844 × 390, 1024 × 680 ve 1440 × 900 ekranlarda taşmadı.

Yerel `screenshots/weather/altitude-weather.mp4` dosyası gerçek zamanlı üç oyun kaydını birleştiriyor. Pistte ve kokpitte yağmur, kıyı uçuşu ve rüzgârlı dağ rotasını içeriyor. Görüntü ve stereo ses doğrudan oyundan alındı. 21,4 saniyelik video oyun paketine dahil değil.

Görev listesindeki 45 maddenin 35'i tamamlandı. İsteğe bağlı harici GLB dışında 9 madde kaldı. Sırada 4.5 kamera seçenekleri var.

## 2026-12-29 — Yayın öncesi açılış ve uçuş kontrolü

- WebGL 2 kapalıyken açılışın siyah ekranda kaldığı doğrulandı. Açılışta oyunun kıyı uçuşundan bir kare ve yükleme aşamaları görünüyor. Başlatma hatalarında açıklama ve yeniden deneme bağlantısı var. Uçuş sırasında WebGL görüntüsü kesilirse fizik ve ses duruyor. Görüntü geri geldikten sonra pilot devam edebiliyor.
- Pistteki **Uçak ve rota** düğmesi mevcut menüyü açıyor. Park kamerası ve dar ekran yerleşimi tekerlekleri görünür bırakacak şekilde ayarlandı. Hava durumu listesinde **R** ile Rüzgârlı dağ seçmek artık uçuşu sıfırlamıyor.
- Tip denetimi, ESLint, değiştirilen kodun Prettier kontrolü, 124 Vitest testi ve üretim derlemesi geçti. İki işçili Playwright koşusunda bir Three.js geliştirme isteği iptal edildi ve 24/25 test geçti. Geliştirme ve ZIP sürümlerinde altışar temiz açılışta hata tekrarlanmadı. `npm run test:e2e -- --workers=1` ile 25/25 test geçti.
- Kaynak haritaları üretim çıktısından çıkarıldı. 932.785 baytlık yerel ZIP açılıp 18 dosya derleme çıktısıyla karşılaştırıldı. Kök adreste üretim konsolu temizdi. ZIP içeriği `/oyun/` altından sunuldu ve çevrimdışı 17 dosyalık önbellek doğrulandı. Dokunmatik Chromium emülasyonunda Toros ST kalkışı 31 ft'ten 90 ft'e ulaştı. Fiziksel telefonda veya herkese açık bir sunucuda test yapılmadı.

## 2027-01-01 — Uçuş açıkları ve daha gerçekçi harita

### Uçuş

- Yardımlı modda C172, Poyraz S ve Toros ST yüksek irtifada tırmanış istenince stall'da kalıyordu. C172 4.500 m'den başlayan 60 saniyelik denemenin 43 saniyesini stall'da geçirdi ve 17 m/sn ile alçaldı. Yardımcı artık hücum açısını sınırlıyor ve önce burnu indiriyor. İrtifa, gaz, flap, hız ve kumanda birleşimlerinden oluşan, uçak başına 240 ve toplam 960 denemede bir saniyeyi aşan stall veya kaza olmadı. Gerçekçi modda stall'a giren uçak T ile 1,7–3,2 saniyede toparladı.
- Hız sınırı yoktu. C172 dalışta 242 kt'ye çıkıyordu. Her uçağa aşılmaması gereken hız, gösterge uyarısı ve bu hızın %20 üzerinde yapısal hasar eklendi.
- Çarpışma yalnız ağırlık merkezinde ölçülüyordu. Kanat açıklığı artık yamaç, bina ve ekranda çizilen ağaçlarla karşılaştırılıyor. 12 m/sn altındaki yer hareketinde bu kontrol kapalı.
- Kaza ekranı nedeni gösteriyor.

### Harita

- Orman dağılımındaki tekrar eden çapraz şeritler giderildi, dağ eteklerindeki elips sınırlar kırıldı. Nehir yaklaşık 210 m'den 120 m'ye daraltıldı. Turkuaz su ve kumsal yerine daha koyu su ve ağaçlı kıyı var.
- Yerleşim sayısı 6'dan 18'e çıktı. Köyler cami çevresinden dağılan eğri sokaklar ve çevredeki çiftlik evlerinden oluşuyor. Anakaradaki köyleri bağlayan yeni yollar eğimi gözeten bir en kısa yol aramasıyla üretiliyor ve nehirden köprüyle geçiyor.
- Akçalıman'a dalgakıran, iki iskele ve bağlı tekneler, denize altı gezen tekne, sırtlara 16 rüzgâr türbini eklendi. Pusulanın altında en yakın yerin adı, uzaklığı ve yönü yazıyor.

### Doğrulama

Tip denetimi, ESLint, Prettier, üretim derlemesi, 137 Vitest ve `--workers=1` ile 25 Chromium testi geçti. Eski ve yeni sürüm aynı makinede `node scripts/terrain-bench.mjs --gpu` ile ölçüldü. Dengeli uçuş görünümleri 60, tasarruf görünümleri 30 FPS'te kaldı. Ortanca GPU süresi kıyıda 3,33 → 3,75 ms, ormanda 3,92 → 3,90 ms, tasarrufta 1,78 → 1,67 ms. Yerleşimlerin yükleme süresi 15 → 57 ms. Çevrimdışı paket gzip ile 934.585 bayt. Fiziksel telefonda ölçüm yapılmadı.

**Sınırlar** — Türbin kulelerinde çarpışma var, dönen kanatlarda yok. Köprülerin altından geçilemez.

## 2027-01-01 — 4.5 Kamera seçenekleri, yakınlaştırma ve görüş açısı

- Takip, kokpit ve yakın takibe kanat ve serbest kamera eklendi. Kanat kamerası her uçağın kanat açıklığına ve uç yüksekliğine göre yerleşir, gövdeyle birlikte döner. Serbest kamera dünya yönünü ve düz ufku korur, 9–117 m arasında uzaklaşır.
- **C** ileri, **Shift + C** geri geçer. Menüde kamera listesi var. Kamera değişince adı kısa süre ekranda görünür. Piste dönüş artık seçilen kamerayı korur. Önceden yakın takip normal takibe dönüyordu.
- **Z / X**, tekerlek ve iki parmakla yakınlaştırma aynı sınırları kullanır. İki parmak hareketi bakışı çevirmez. Çift tıklama artık her kamerada bakışı ve yakınlığı sıfırlar.
- Görüş açısı 36–66° arasında ayarlanır, kokpit ve kanat kamerası değişimin yarısını uygular. Duraklatılmış uçuş menüden yeniden çizilir.
- Telefon menüsünün sıkışık yerleşimi 370 yerine 400 piksele kadar geçerli. 750×342, 844×390 ve 667×375 ekranlarda menü kaydırmadan sığdı.

**Doğrulama** — Tip denetimi, ESLint, Prettier, üretim derlemesi, 142 Vitest ve `--workers=1` ile 26 Chromium testi geçti. Masaüstünde kıyı rotasında beş kamera da 60 FPS'te kaldı. Dört uçağın kanat görüntüsü incelendi. Çevrimdışı paket gzip ile yaklaşık 936 kB.

**Sınırlar** — Serbest kamera zeminin altına inmez ama araya giren tepe, ağaç veya binanın içinden geçebilir. Görüş açısı sayfa yenilenince sıfırlanır. İki parmak hareketi birim testinde sınandı, fiziksel telefonda denenmedi.

**Sıradaki** — 4.6 Mini harita ve tam harita.

## 2027-01-01 — 4.6 Mini harita ve tam harita

- Harita görüntüsü uçulan arazinin kendi verisinden üretiliyor. Yükseklik, su ve zemin ağırlıkları arazi işçisinde 1025×1025 piksele dönüşüyor, eğimler kuzeybatıdan ışık alıyor. Ek görsel indirilmiyor. Yollar, yerleşimi kuran aynı çizgilerden geliyor.
- Mini harita 4 km yarıçapı uçuş yönü yukarıda gösterir, saniyede en fazla 15 kez ve yalnız uçak hareket edince çizilir. Slalomda kalan halkalar görünür.
- **M** veya mini harita büyük haritayı açar ve uçuşu duraklatır. Sürükleme, tekerlek, iki parmak ve düğmelerle gezilir. Yer adları üst üste binmez ve panellerin altına yazılmaz. En yakın yerleşim ve pistin uzaklığı ile yönü gösterilir.

**Doğrulama** — Tip denetimi, ESLint, Prettier, üretim derlemesi, 148 Vitest ve `--workers=1` ile 27 Chromium testi geçti. Üretim paketinde çevrimdışı telefon testi geçti. Mini harita açık ve kapalıyken ana iş parçacığı yükü ölçüm oynamasının içinde kaldı: masaüstünde 147–150 ve 133–157 ms/sn, telefon emülasyonunda 100–114 ve 102–105 ms/sn. Masaüstü 60, tasarruf modu 28–30 FPS. Harita görüntüsü yüklemeye yaklaşık 17 ms ekliyor. 667×331 ile 1920×1080 arasındaki yedi ekranda mini harita göstergelerle çakışmadı. Çevrimdışı paket gzip ile yaklaşık 940 kB.

**Sınırlar** — Büyük harita açıkken uçuş durur. Haritada hedef seçme yok. Çok yakınlaştırınca arazi yumuşak görünür, çünkü bir piksel 40 m'dir. İki parmak hareketi fiziksel telefonda denenmedi.

**Sıradaki** — 4.7 Canlı ana menü, ek ayarlar, uyarılar ve gamepad.

## 2027-01-01 — 4.7 Canlı ana menü, ayarlar, uyarılar ve gamepad

- Oyun apronda park etmiş uçağın canlı görüntüsüyle açılır. Uçak seçince modeli ve uçuş dinamiği birlikte değişir. Peş peşe seçimlerde yalnız sonuncusu uygulanır. Yardım, ayarlar ve harita açıldıkları ekrana döner. `#pist` adresi menüyü atlar.
- Kamera, görüş açısı ve yeni anahtarlar **Ayarlar** ekranında. Ses, tasarruf, görüş açısı, yardımlı uçuş, mini harita, ipuçları, gamepad ekseni ve son uçak tarayıcıda saklanır. Bozuk kayıt varsayılana döner.
- Uyarılar tek bir öncelik sırasından geçer ve kırmızı veya sarı görünür. Yeni uyarılar: düşük irtifa, az yakıt ve biten yakıt. Düşük irtifa 7 saniye sonraki yolu arazi, su ve binalarla karşılaştırır. İpuçları kapatılınca uyarılar kalır.
- Standart yerleşimli gamepad ile uçuş, menü ve harita kullanılır. Ekran değişirken basılı kalan düğme yeni ekranda iş yapmaz. Bağlantı koparsa uçuş duraklar.
- Çevrimdışı çalışan uygulama `#` içeren adreste sayfayı önbellekte bulamıyordu, düzeltildi.

**Doğrulama** — Tip denetimi, ESLint, Prettier, üretim derlemesi, 160 Vitest ve `--workers=1` ile 30 Chromium testi geçti. Üretim paketinde çevrimdışı telefon testi geçti. Üç pistin iki yönünde 3,5° yaklaşmada irtifa uyarısı çıkmadı. C172 kıyı turunda tam dalışta uyarı 94 m'de, çarpmaya yaklaşık 8 saniye kala geldi. Masaüstünde menü 30, uçuş 60 FPS. Telefon emülasyonunda ikisi de 30 FPS. Menü 667×320 ile 1920×1080 arasında taşmadı, yalnız 1000×600 pencerede dikey kaydırma gerekti. Çevrimdışı paket gzip ile yaklaşık 944 kB.

**Sınırlar** — Gamepad taklit edilen girdiyle sınandı, gerçek bir gamepad ve fiziksel telefon denenmedi. Tarayıcının "standart" olarak tanımadığı gamepad'ler çalışmaz. Gamepad ile harita açıkken panel düğmeleri arasında gezilmez. Telefonda menü paneli uçağın büyük bölümünü örter.

**Sıradaki** — 5.1 Fizik test paketini tamamla.

## 2027-01-02 — 5.1 Fizik test paketi

- Dört uçak için 15'er zarf testi eklendi. Önceki ölçümler yalnız C172'yi kapsıyordu. Beklentiler ağırlık, kanat alanı ve kuvvet dengesinden hesaplanır. Her uçak ayrıca üç pistten beş havada yardımlı kalkar.
- **Motor yüksekte duruyordu.** Karışım hep tam zengindi, 2000–3000 m arasında dört uçağın motoru da 0 devire iniyordu. Gösterge motoru çalışıyor saydığı için uyarı çıkmıyordu. Karışım artık 1000 m üzerinde hava basıncıyla birlikte azalır. 1000 m altındaki güç değişmedi.
- Rüzgârda havada başlayınca ilk karede hava hızı ve yan kayma yanlış okunuyordu, düzeltildi.

**Doğrulama** — Tip denetimi, ESLint, Prettier, üretim derlemesi, 225 Vitest ve `--workers=1` ile 30 Chromium testi geçti. Çevrimdışı telefon testi geçti. Zirveler rotasında dört uçağın başlangıç trimi yeni güçle kontrol edildi, değiştirmek gerekmedi. Ölçülen performans ve bilinen sapmalar `docs/TEST_REPORT.md` dosyasında.

**Sınırlar** — Viril ayrıca doğrulanmadı. Motorun durduğu tam irtifa uçağa göre ayrı ayrı ölçülmedi.

**Sıradaki** — 5.2 Playwright senaryoları.

## 2027-01-02 — 5.2 Playwright senaryoları

- Altı tarayıcı senaryosu eklendi: tam meydan turu, sola ve sağa dönüş, göstergelerin uçuş verisiyle karşılaştırılması, motor durması ve yeniden çalıştırma, stall ve toparlanma, kaza ekranı ve dönüş yolları.
- Meydan turunu `scripts/circuitPilot.mjs` uçurur. Uçuş verisini okur, yalnız klavye tuşlarına basar.
- `scripts/soak.mjs` uzun uçuşta JS belleğini, canlı JSBSim kopyalarını, DOM düğümlerini, dinleyicileri ve GPU kaynaklarını izler, büyüme görürse hata verir.
- Senaryolar oyunda hata çıkarmadı, `src` değişmedi.

**Doğrulama** — Tip denetimi, ESLint, Prettier, üretim derlemesi, 225 Vitest ve `--workers=1` ile 36 Chromium testi geçti. Çevrimdışı telefon testi geçti. 10 dakikalık, 15 turluk bellek uçuşunda büyüme görülmedi. Ölçümler `docs/TEST_REPORT.md` dosyasında.

**Sınırlar** — Yeni senaryolar yalnız C172 ile uçar. Bellek telefonda ölçülmedi. Tarayıcı testlerinin tamamı artık yaklaşık 9,5 dakika sürüyor, bunun 4,3 dakikası meydan turu.

**Sıradaki** — 5.3 Zorunlu ekran görüntüleri ve görsel inceleme.

## 2027-01-02 — 5.3 Zorunlu ekran görüntüleri ve görsel inceleme

`scripts/screenshots.mjs` yedi zorunlu görüntüyü her seferinde aynı konum, saat ve gazla çeker. İncelemede bulunan kusurlar ve düzeltmeleri:

- **Köşeli kıyı.** Su çizgisi 40 m'lik arazi üçgenlerini izliyordu. Artık aynı derinlik verisinin yumuşatılmış eğrisini izler, altındaki ıslak kum görünür. Uzakta kara ile denizin birbirine karıştığı çizgili alanlar da bu yolla kalktı.
- **Noktalı uzak ağaçlar.** Ağaçlar noktalı desenle belirip kayboluyordu. Geçiş artık çoklu örnekleme kapsamasıyla yapılır, ağaçlar tam boyda kalır.
- **Kamuflaj gibi kayalar.** Açık ve koyu taş arasındaki kontrast azaltıldı, ince doku eklendi.
- **Gökyüzü.** İnce yüksek bulutlardaki tekrar eden çizgiler kırıldı. Üst sınırda düz kesilen bulutlar yuvarlandı.
- **Göl.** Tek renk yüzeye rüzgâr izleri, bulut gölgesi ve bulut yansıması eklendi.
- **Gün batımı.** Güneş almayan kara neredeyse siyahtı, gökyüzünden gelen dolgu ışığı artırıldı.
- **C172 ve Toros ST kanadı.** Gövde üstündeki orta parçanın sol yarısında yüzey yönü tersti, üzerine gövde altı gölgesi de boyanmıştı. Parça tek gövde olarak yeniden kuruldu.
- **Uçak gölgesi.** Dengeli modda gölge haritası kademe başına 1280² yerine 2048².
- **Kokpit.** Hız göstergesinde üst üste binen yazı göbeğin altına indi, direğin kestiği tescil plakası kaydırıldı.
- **Meydan çimi.** Tarlalarla arasındaki düz kenar yumuşatıldı.

**Doğrulama** — Tip denetimi, ESLint, Prettier (`src`, `scripts`), üretim derlemesi, 225 Vitest ve `--workers=1` ile 36 Chromium testi geçti. Çevrimdışı telefon testi geçti. Dört uçak ve tasarruf modu gözle kontrol edildi. GPU ölçümleri `docs/TEST_REPORT.md` dosyasında. Çevrimdışı paket gzip ile yaklaşık 945 kB.

**Sınırlar** — Fizik su sınırını hâlâ arazi üçgenlerinden okur. Çizilen su çizgisi buna göre birkaç metre denize kayabilir, bu şeride inen uçak suya çarpmış sayılır. Alçak güneşte uçak gölgesinin kenarında yakından bakınca ince dişler seçilir. Çoklu örnekleme olmayan cihazlarda uzak ağaçlar kademeli değil birden görünür, bu yol gözle incelenmedi. Fiziksel telefon denenmedi.

**Sıradaki** — 5.4 Profilleme, adaptif kalite ve bellek kontrolü.

## 2027-01-02 — 5.4 Profilleme, adaptif kalite ve bellek kontrolü

- **Profil.** `scripts/profile.mjs` kare başına JavaScript süresini ve ayrılan belleği işlev işlev gösterir. JS kare başına yaklaşık 1 ms, düzeltmeye değer bir darboğaz çıkmadı. GPU süresini en çok çözünürlük belirliyor, tek bir katman öne çıkmıyor.
- **Dört kalite düzeyi.** Düşük ve Orta önceki tasarruf ve dengeli görüntünün aynısı. Yüksek ve Ultra çözünürlüğü, gölge ve arazi menzilini, orman sıklığını artırır, Ultra bulutları da keskinleştirir. Bütün değerler `src/core/quality.ts` tablosunda.
- **Otomatik kalite.** Varsayılan seçim. Kare hızı düşünce çözünürlüğü %85 ve %70'e, yetmezse düzeyi Düşük'e indirir. Uçuş rahatlayınca yükseltmeyi dener, başarısız her denemeden sonra iki kat uzun bekler. Kaliteyi düşürmek işe yaramıyorsa (örneğin tarayıcı pil tasarrufunda kare hızını kendisi yarıya indirmişse) görüntüyü geri verir. Tasarruf modu aynı yöntemi 30 FPS ile kullanır.
- **Bulutlar.** Çözünürlük değişince bulutlar birkaç kare noktalı görünüyordu. Önceki kareler artık yeni boyuta taşınır. Rota veya hava değişince ilk karede sekiz örnek birden alınır.
- **Bellek.** `scripts/soak.mjs` artık silinmemiş WebGL nesnelerini ve baytlarını da sayar, her turda bütün kalite adımlarını gezer. 10 dakikada büyüme görülmedi.

**Doğrulama** — Tip denetimi, ESLint, Prettier, üretim derlemesi, 240 Vitest ve `--workers=1` ile 37 Chromium testi geçti. Çevrimdışı telefon testi geçti. Otomatik kalite gerçek ekran kartı yüküyle denendi. Dört düzey iki sahnede gözle karşılaştırıldı. Ölçümler `docs/TEST_REPORT.md` dosyasında. Çevrimdışı paket gzip ile yaklaşık 947 kB.

**Sınırlar** — Yalnız bu Mac ölçüldü. GTX 1650 ve Ryzen 5500U hedefleri ile fiziksel telefon denenmedi. Ekran 60 FPS ile sınırlı olduğu için boş GPU gücü görünmez, yükseltme denemesi ağır sahnede kısa bir yavaşlama yaratabilir. Otomatik, Orta'nın üstüne çıkmaz. Orta'dan Düşük'e geçiş (bulut ve deniz değişir) gözle fark edilir.

**Sıradaki** — 5.5 Asset optimizasyonu.

## 2027-01-02 — 5.5 İndirme boyutu ve açılış süresi

Projede GLB, glTF veya büyük doku dosyası yok. Uçaklar, arazi ve dokular kodla üretiliyor, Meshopt ve KTX2'nin sıkıştıracağı bir şey bulunmuyor. Adım indirme boyutuna ve açılış süresine çevrildi.

- **Sunucu sıkıştırması.** Nginx her istekte en düşük gzip düzeyiyle sıkıştırıyordu. Dosyalar artık Docker derlemesinde Brotli ve gzip'in en yüksek düzeyiyle bir kez sıkıştırılır (`scripts/precompress.mjs`).
- **Vekil sunucu arkasında sıkıştırma.** HTTP/1.0 ile bağlanan bir vekil (Nginx'in eski varsayılanı) dosyaları hiç sıkıştırılmadan alıyordu. Artık o da gzip alır.
- **Önbellek.** Adında içerik özeti olan dosyalar bir yıl saklanır. `index.html`, `sw.js` ve adı değişmeyen dosyalar her seferinde sunucuya sorulur.
- **Kenar yumuşatma tabloları.** SMAA yalnız donanımsal MSAA olmayan ekran kartlarında indirilir. Diğerleri açılışta yaklaşık 38 kB (gzip) daha az indirir.
- **Yinelenen dosya.** Uçuş motorunun JavaScript'i pakette iki kez vardı, kullanılmayan kopyayı çevrimdışı kurulum da indiriyordu. Kaldırıldı.

**Denenip bırakılanlar** — `wasm-opt` uçuş motorunu sıkıştırılmış halde %1'den az küçülttü. Uçuş motorunu sayfadan önceden yüklemek yavaş 4G'de yaklaşık %4 kazandırdı, diğer bağlantılarda açılışı geciktirdi.

**Doğrulama** — Tip denetimi, ESLint, Prettier (`src`, `scripts`, `tests`), üretim derlemesi, 240 Vitest ve `--workers=1` ile 37 Chromium testi geçti. Docker imajına karşı çevrimdışı telefon testi geçti. Açılışta inen veri 1019 kB'tan 698 kB'a indi. Çevrimdışı paket gzip ile yaklaşık 914 kB. Ölçümler `docs/TEST_REPORT.md` dosyasında.

**Sınırlar** — Kazanç Docker imajında ölçüldü, yayındaki sitede ve fiziksel telefonda ölçülmedi. Başka bir statik sunucuda sıkıştırma o sunucunun ayarına bağlıdır. Kalan indirmenin yarısı uçuş motoru, üçte biri çoğu Three.js olan ana JavaScript.

**Sıradaki** — 5.6 Dokümanlar.
