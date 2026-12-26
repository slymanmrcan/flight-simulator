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
