# ASSET CREDITS

Projede kullanılan her 3. parti asset burada listelenir. **Yalnızca gerçekten indirilip `public/assets/` altına konan asset'ler "Kullanımda" bölümüne girer.**

## Kullanımda
| Asset | Tür | Kaynak URL | Yazar | Lisans | Değişiklikler | Lokal yol |
|---|---|---|---|---|---|---|
| — | — | — | — | — | — | — |

## Adaylar (henüz indirilmedi / lisans doğrulanmadı)
| Asset | Kaynak | Not |
|---|---|---|
| FREE Cessna 172SP (NLM-Group) | https://sketchfab.com/3d-models/free-cessna-172sp-c9cadc2f026946da8cf9715a683739e9 | CC BY olarak listeleniyor; Sketchfab girişi gerekli |
| Cessna 172KR with cockpit ver III | https://sketchfab.com/3d-models/cessna-172kr-with-cockpit-ver-iii-e104f0a64da5499d9b8b9d60dc896cf8 | Lisans doğrulanacak |
| HDRI (gökyüzü/IBL yedek) | https://polyhaven.com/hdris | CC0 |
| Asfalt, çim, kaya, kum PBR | https://ambientcg.com, https://polyhaven.com/textures | CC0 |
| Ağaç modelleri | Poly Haven / Sketchfab CC0 | Araştırılacak |

## Uçak araştırması

[Innerscene, Low-wing 4-seat light aircraft](https://www.innerscene.com/tools/library/3d-parts/low-wing-4-seat-light-aircraft-6b6636a0) yayıncı tarafından CC0 olarak listeleniyor. Denenen bağlantıdan uçak geometrisi yerine bir uyarı levhası geldi. Bu dosya ve yayıncının görselleri oyunda kullanılmıyor.

## Projeye özel görseller
| Öğe | Kaynak | Uygulama |
|---|---|---|
| C172 dış modeli | Sketchfab modeli indirilmedi | TC-ALT uçağı `src/aircraft/c172/C172Visual.ts` içinde, boyası `src/aircraft/AircraftPaint.ts` içinde üretilir. |
| Pervane, iniş takımı ve farlar | Dört uçak için özgün geometri ve ışık hesapları | `src/aircraft/c172/C172Visual.ts` pervaneyi ve lambaları, `src/aircraft/c172/LandingGear.ts` tekerlekleri ve amortisörleri, `src/environment/LandingLight.ts` farların aydınlattığı yüzeyleri oluşturur. |
| Kokpit ve göstergeler | ALTITUDE için özgün geometri ve kadranlar | Dört uçak için kabin `src/aircraft/Cockpit.ts` içinde, panel yazıları, kartlar ve ibreler `src/aircraft/CockpitPanel.ts` içinde üretilir. |
| Poyraz S, Toros ST ve Şimşek X | ALTITUDE için özgün kurgusal uçaklar | TC-POY, TC-TOR ve TC-SMX aynı yerel geometri ve kaplama kodunu kullanır. Harici model, marka dokusu veya uçak XML’i eklenmedi. |
| Uçak önizlemeleri | Oyunun kendi 3B modelleri | Menüdeki dört saydam WebP görseli `public/assets/aircraft/` içinde tutulur ve çevrimdışı pakete girer. |
| Açılış görseli | ALTITUDE kıyı uçuşu | `src/ui/coast.webp` oyunda C172 ile gün batımına yakın, göstergeler gizlenerek kaydedilmiş bir karedir. |
| Pist çevresi ve gökyüzü | Prosedürel kaplamalar | `src/environment/` ve `src/airports/RunwayMesh.ts` pist, tarla, yüzey ayrıntıları ve gökyüzünü yerel olarak üretir. |
| Kıyı dünyası | Harici harita veya model kullanılmıyor | `src/terrain/` içinde yükseklikler, biyomlar, su, ağaç dokuları, kasaba, köyler, yollar, fener ve havalimanı binaları projeye özel üretilir. |
| Ana ekran simgesi | ALTITUDE logosu | Projenin kendi vektör çizimi `public/altitude.svg` ve ondan üretilen 192 ve 512 piksel PNG dosyaları. |

## Uçuş sesleri

Marş, motor, pervane, hava akımı, ortam, tekerlek, piste temas, stall uyarısı, yağmur, cama vuran damlalar ve türbülans uğultusu ALTITUDE için `src/audio/flightSounds.ts` ve `src/audio/FlightAudio.ts` içinde Web Audio ile üretilir. Harici kayıt, müzik veya ses kütüphanesi kullanılmıyor.

## Yazılım lisansları
| Paket | Lisans | Not |
|---|---|---|
| `three` (`0.187.0`) | MIT | 3B render motoru |
| `@0x62/jsbsim-wasm` (`1.2.4-beta.4`) | SDK: **MIT**, WASM (`JSBSim`): **LGPL-2.1** | Değiştirilmemiş `.wasm`/`.mjs` kullanılır; `public/THIRD_PARTY_LICENSES.txt` ile kaynak ve LGPL-2.1 bildirimi statik çıktıda sunulur. Upstream GPL uçak XML'leri (`c172x`/`c172p`) **kullanılmaz** (kendi clean-room C172 XML tanımımız yazılır). |
