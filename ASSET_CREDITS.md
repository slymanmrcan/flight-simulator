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
| Motor / rüzgar sesleri | Freesound (CC0), OpenGameArt | Araştırılacak; yoksa prosedürel |

## Eksik / prosedürel fallback
| Asset | Neden eksik | Fallback |
|---|---|---|
| — | — | — |

## Yazılım lisansları
| Paket | Lisans | Not |
|---|---|---|
| `three` (`0.187.0`) | MIT | 3B render motoru |
| `@0x62/jsbsim-wasm` (`1.2.4-beta.4`) | SDK: **MIT**, WASM (`JSBSim`): **LGPL-2.1** | Değiştirilmemiş `.wasm`/`.mjs` kullanılır; `public/THIRD_PARTY_LICENSES.txt` ile kaynak ve LGPL-2.1 bildirimi statik çıktıda sunulur. Upstream GPL uçak XML'leri (`c172x`/`c172p`) **kullanılmaz** (kendi clean-room C172 XML tanımımız yazılır). |
