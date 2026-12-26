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
