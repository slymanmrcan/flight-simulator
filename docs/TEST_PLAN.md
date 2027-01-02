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

`tests/flightEnvelope.test.ts` aşağıdakileri dört uçakta ve yardımsız uçuşta sınar. Beklentiler uçağın ağırlığından, kanat alanından ve kuvvet dengesinden hesaplanır.

| Test | Kabul kriteri |
|---|---|
| Kuvvet ve enerji dengesi | Tırmanış, seyir, alçalma, dalış ve zoom'da yükseklik + hız enerjisi, itki eksi sürüklemeyle en çok %3 + 1,5 m farklı |
| Stall hızı | Ağırlık ve kanat alanından hesaplanan hızın %95–110'u, her flap kademesinde daha düşük |
| 45° yatışlı dönüş | 1,3–1,5 g, dönüş hızı hesaptan en çok %7 farklı, iki yönde |
| Kararlılık | Burun 3 sn, yalpa 8 sn içinde toparlanır, yavaş salınım sönümlenir |
| Kalkış | 180–480 m'de yerden kesilme, 10 kt karşı rüzgârda en az %15 kısa, 12 kt yan rüzgârda merkezden en çok 9 m sapma |
| İniş | 3,5° yaklaşma, sakin havada ve 8 kt yan rüzgârda sert iniş olmadan 650 m içinde duruş |
| İrtifa | 2400 m'de daha yavaş ama pozitif tırmanış, 3350 m'ye kadar çalışan motor |
| Yakıt ve motor | Seyirde 4–6 saat, yakıt bitince süzülme, havada yeniden çalıştırma |
| Dünya | Her yönde ve haritanın dört köşesine yakın aynı uçuş, rüzgârla sürüklenme |
| Rastgele kumanda | 12 uçuşta geçerli sayılar, nedeni belli kaza |

`tests/terrainWorld.test.ts` ayrıca dört uçağı üç pistten beş havada yardımlı kaldırır ve aynı rotayı 30, 60 ve 144 FPS'te karşılaştırır.

## B. Tarayıcı testleri (Playwright, Chromium)
Faz 1 kabul testi için `npm run test:e2e` komutunu çalıştır. Playwright, 5173 portundaki yerel Vite sunucusunu kullanır veya gerektiğinde başlatır. Chromium kurulumu gerekiyorsa `npx playwright install chromium` komutunu kullan. Test, yalnızca geliştirme sürümünde bulunan `window.__ALTITUDE__.sim` üzerinden durumu okur. Gaz, kalkış, iniş ve fren komutları gerçek klavye olaylarıyla verilir.

Dosyalar tek işçiyle çalıştırılmalı (`npm run test:e2e -- --workers=1`). Aynı anda açılan birkaç sahne kare hızını ve süreleri bozar.

| Senaryo | Nerede sınanır |
|---|---|
| Yükleme, konsol ve ağ hatası olmaması | `flight.spec.mjs`, `scenarios.spec.mjs` (her testte) |
| Ana menü, ayarlar, gamepad | `menu.spec.mjs` |
| Pistte ve havada başlama, uçak değişimi | `flight.spec.mjs` |
| Aynı piste kısa uçuş ve iniş | `flight.spec.mjs` |
| Tam meydan turu: kalkış, dört dönüş, son yaklaşma, iniş ve duruş. Tur boyunca hiç uyarı çıkmamalı | `scenarios.spec.mjs` |
| Sola ve sağa dönüş, bırakınca düzelme | `scenarios.spec.mjs` |
| Motor durunca süzülme ve yeniden çalıştırma | `scenarios.spec.mjs` |
| Gerçekçi modda stall ve toparlanma | `scenarios.spec.mjs` |
| Kaza nedeni, donan uçuş, **R** ve **Ana menü** ile dönüş | `scenarios.spec.mjs` |
| Göstergeler = uçuş verisi (hız, irtifa, dikey hız, baş, gaz, devir, flap, yakıt) | `scenarios.spec.mjs`, kokpit için `flight.spec.mjs` |
| Kamera, duraklatma, tasarruf modu | `flight.spec.mjs` |
| Hava, ses, açılış hataları | `weather.spec.mjs`, `audio.spec.mjs`, `startup.spec.mjs` |
| Görüntü kalitesi, otomatik düşüş, seçimin saklanması | `menu.spec.mjs`, `flight.spec.mjs` |
| Uzun uçuşta bellek | `node scripts/soak.mjs 10` |

Meydan turunu `scripts/circuitPilot.mjs` uçurur. Uçuş verisini okur, yalnız gerçek klavye olayı gönderir. Tur gerçek zamanda yaklaşık 4,5 dakika sürer. Kısa bir kontrol için `npx playwright test -g "Sola ve sağa"` gibi tek test çalıştır.

`soak.mjs` açık bir geliştirme sunucusu ister. Her turda uçağı, rotayı, havayı ve görüntü kalitesini değiştirir, haritayı ve ana menüyü açar. Ardından aynı park konumunda çöp toplamadan sonra JS belleğini, canlı JSBSim kopyalarını, DOM düğümlerini, dinleyicileri ve GPU kaynaklarını sayar. WebGL çağrılarını da izleyerek silinmemiş nesneleri ve kapladıkları yaklaşık baytı bulur. Her turda otomatik kalitenin bütün adımlarından ve dört düzeyden geçer. İlk dört tur önbellekleri doldurur. Sonraki turların ikinci yarısı birinciden belirgin büyükse betik hata verir. Komut satırında dakika sayısı verilebilir, karşılaştırma için en az 8 tur gerekir.

## C. Zorunlu ekran görüntüleri
1. Pistte kalkış pozisyonu 2. Alçak kıyı uçuşu 3. Dağ vadisi 4. Bulut içinde/üstünde yüksek irtifa 5. Gün batımı 6. Kokpit 7. İniş yaklaşması

Geliştirme sunucusu açıkken `node scripts/screenshots.mjs` yedi görüntüyü aynı konum, saat ve gazla 1920×1080 çeker ve `screenshots/required/` altına yazar. Karşılaştırma için klasör adı ver (`node scripts/screenshots.mjs screenshots/required/after`). `--only=2-kiyi,5-gun-batimi` seçilenleri çeker, `--no-hud` göstergeleri gizler. Konsol veya ağ hatasında ve kazada betik hata verir.

Her biri için kontrol: yüzen obje, arazi dikişi, doku tekrarı, uçak ölçeği, gölge hataları, ışık, eksik malzeme, kamera clipping, renkler, boş sahne, UI çakışması.

## D. Performans
Ölçülmeyen donanım için iddia yok. Betikler açık bir geliştirme sunucusu ister.

- `node scripts/terrain-bench.mjs --gpu --sea --clouds --quality=low` komutunu `medium`, `high` ve `ultra` ile tekrarla. Betik seçilen düzeyi sabit tutar, düzey verilmezse Orta'yı kullanır.
- `node scripts/startup-bench.mjs` ilk açılışta inen dosyaların sıkıştırılmış boyutunu ve menünün açılma süresini dört bağlantı hızında ölçer. Gerçek sunucunun sıkıştırmasını görmek için önce Docker imajını çalıştır: `docker build -t altitude-bench . && docker run --rm -p 127.0.0.1:8099:8080 altitude-bench`.
- `node scripts/profile.mjs` üç rotada ve kokpitte kare başına JavaScript süresini, en çok süren işlevleri, çöp toplamayı ve ayrılan belleği yazar. `--quality=ultra` ve `--mobile` eklenebilir.
- `npm test` otomatik kalitenin kararlarını farklı ekran hızlarında, tek tük takılmalarda, yavaş cihazda ve tarayıcının kare hızını kendisi sınırladığı durumda sınar.
- Tarayıcı testleri kaliteyi Orta'da sabitler. Başka programların yükü böylece görüntüyü test ortasında değiştirmez.
- F3'teki `Quality` satırı etkin düzeyi ve çözünürlük oranını gösterir.


## E. Faz 2 dünyası ve çizim yükü

- `npm test` araziyi aynı ve farklı tohumlarla üretir. Kıyıyı, en yüksek noktayı, gölün nehir boyunca denize boşalmasını ve üç pistin iki yaklaşma yönünü denetler. Gerçek yükseklik verisinde üç pistten 55 kt’de kalkışla birer dakika uçulur.
- Zemin sınamalarında iki üçgenin eğimi, su, bina, pist, apron ve yamaç çarpışmaları yer alır. Çizim sınamaları görünmeyen parçaların elenmesini, sabit kamerada GPU verisinin tekrar gönderilmemesini, tasarruf modunda parça ve ağaç sayısının azalmasını ve su yüzeyi ile fizik örneklerinin hizasını kontrol eder.
- `npm run test:e2e` ana pistte kalkış, aynı piste iniş ve fren ile birlikte P menüsündeki üç meydanı, üç havada başlangıcı ve R ile dönüşü sınar. Görüntüler `screenshots/world-*.jpg` konumuna yazılır.
- `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` açıkken ayrı bir terminalde `node scripts/terrain-bench.mjs` çalıştırılır. Betik park ve kıyı slalomunu ölçtükten sonra uçağı sabit koordinatlara yerleştirir. Kıyı rotasında önce arazi, sonra su, yerleşimler ve ağaçlar eklenir. Sonraki geçişler göl, dağ ve yoğun ormanı kapsar. Tasarruf modunda orman ve kıyı tekrarlanır.
- Her konumda 1,25 saniye beklenir ve en az üç saniye boyunca çizilen kareler arası gerçek süreler kaydedilir. `p95ms` bu aralıkların yüzde 95’inin altında kaldığı değerdir. Çizim çağrısı, üçgen ve parça sayıları son kareye aittir. Fizik adımları ayrı sayılır. F3 paneli anlık ölçümleri ve yerden yüksekliği gösterir.
- Geliştirme sunucusu, tarayıcı önbelleği ve diğer yükler sonuçları etkileyebilir. Üretim derlemesi ayrıca `npm run preview -- --host 127.0.0.1 --port 4173 --strictPort` ve `node scripts/smoke.mjs http://127.0.0.1:4173/ screenshots/phase2-f3.png` ile kontrol edilir.

## F. Faz 3 görüntü kalitesi ve performans

- Her adım öncesinde ve sonrasında E bölümündeki `node scripts/terrain-bench.mjs` ölçümünü aynı çözünürlük ve cihazda çalıştır. Park ve tasarruf için 30, dengeli uçuş için 60 FPS sınırını dikkate al. Kıyı, göl, dağ ve yoğun ormanda FPS, p95 kare süresi, fizik hızı ve çizim çağrılarını karşılaştır. Kareleri sayarken her görüntü için bir kez çalışan `onPostRender` kullanılır. Three.js'in `info.render.frame` sayacı görüntü işleme geçişlerini de sayar.
- Ayrı bir turda `node scripts/terrain-bench.mjs --gpu` ile her üçüncü karede `EXT_disjoint_timer_query_webgl2` üzerinden çizimi ölç. `gpuMedianMs` tamamlanan sorguların ortanca GPU süresini, `gpuSamples` örnek sayısını gösterir. Destek yoksa veya zamanlayıcı kesintiye uğrarsa süre boş kalır. Bu değer tarayıcının kare aralığından farklıdır.
- F3'te `Color` satırını ve ölçüm tablosundaki `hdr` alanını kontrol et. HDR destekli dengeli modda sahne doğrusal renklerle çizilir ve ACES ile sRGB'ye aktarılır. Tasarruf modunda ve `EXT_color_buffer_float` yokken ACES doğrudan ekrana uygulanır. Uçak boyası, güneş, sisle birleşen ufuk ve pist ışıklarını iki modda da incele.
- `npm run test:e2e` duraklatmada pencere boyutu değişimini, üç kez tasarrufa geçip geri dönünce GPU doku sayısını ve HDR uzantısı kapatılmış Chromium'da doğrudan çizimi denetler.
- Duraklatmada günün saatini sürükle. Sabah, öğle, 18.58 gün batımı ve geceyi karşılaştır. Su, sis, pist ışıkları ve yerleşim pencereleri geçişe uymalı. Sabit, gerçek hız, 60× ve 600× seçeneklerinde değişen yalnızca günün saati olmalı. `npm run test:e2e` saat ayarının duraklatılan fiziği değiştirmediğini, sabit saati ve hızlandırmayı sınar.
- Dağ rotasında güneş alçaldığında sırtların arkasındaki gölgeleri kontrol et. Tasarruf modunda uzak dağ ve ağaç gölgeleri kapanmalı. Yeniden dengeli moda geçince gölgeler geri gelmeli.

- 3.3 için ana meydanda gölgeyi sabah, öğle, akşam ve gece karşılaştır. Kule ve hangarların gölgeleri ışık yönünü izlemeli. Tekerleklerin altındaki yumuşak temas izi burun kalktıkça azalmalı, 5 m AGL'de tamamen sönmeli. Ormanda yakındaki ağaçların gölgeleri dengeli modda görünmeli. F3'te `Shadows` satırında dengeli modda 2 × 2048² ve 172 m, tasarrufta 2 × 768² ve 100 m bekleniyor.
- `npm test` iki gölge kamerasının üç farklı konumda yakın ve uzak noktaları kapsamasını, eğim ve süspansiyona göre lastik boşluklarını, su ve irtifa sınırlarını denetler. `npm run test:e2e` üç mod değişimi boyunca tek atlasın boyutunu, doku sayısını ve üç pist ile üç hava başlangıcında temas gölgesinin görünürlüğünü kontrol eder.
- 3.4 için kıyıda tarla izlerini ve kum geçişini, dağda dik kayaları ve kar sınırını incele. Aynı rotada tasarruf moduna geçip geri dön. Doku tekrarına, yamaçta uzamaya, uzakta titreşime ve parça sınırlarında dikişlere bak. `npm test` kaya, kum, kar ve tarla ağırlıklarının doğru kanallarda saklandığını sınar.
- 3.5 için dengeli modda **P → Zirveler** ile başla. F3'te `Clouds` satırında HDR açıkken `3B`, tasarrufta veya HDR desteği yokken `Hafif` görünmeli. Dengeli modda dağların önündeki ve arkasındaki bulutları, kanat kenarlarını ve güneş alçalınca bulutların renklerini incele. Uçuş değiştirirken önceki rotadan iz kalmamalı.
- `node scripts/terrain-bench.mjs --gpu --clouds` ana rotalara 2.040 m'de bulut katmanı içinde ve 3.420 m'de katmanın üstünde iki uçuş ekler. Aynı turu `--mobile` ile tekrarla. `npm test` bulut dokularının tekrarlanabilirliğini ve güneş saatinden bağımsız hareketi, `npm run test:e2e` katmanın alt ve üstten görünmesini, duraklatmada sabit kalmasını ve güç modları arasında GPU dokularının serbest bırakılmasını denetler.
- 3.6 için **P → Kıyı slalomu** ile dalga tepelerini, güneş parıltısını, kıyıya ilerleyen köpükleri ve ıslak kumu incele. Açık denizde 200–420 m arasında tırmanırken dalgalar yumuşakça düzleşmeli. Göl ve nehirde deniz köpüğü oluşmamalı. Tasarrufta yüzeydeki hareket sürmeli.
- `node scripts/terrain-bench.mjs --gpu --sea` ile 45 m açık deniz, 85 m kumsal ve tasarruf modunda açık deniz rotalarını ölç. Aynı turu `--mobile` ile tekrarla. `npm test` ızgaranın sabit aralıklarla ilerlediğini ve yüksekte veya tasarrufta hafif geometrinin tekrar kullanıldığını denetler. `npm run test:e2e` aynı ışıkta ve aynı anda 20 m'den dalgalı ve düz yüzeyleri karşılaştırır. Sabit güneşte hareketi ve duraklatmada görüntünün sabit kaldığını sınar.
- 3.7 için F3'te `Effects` satırını kontrol et. Dengeli HDR modunda 4× veya 2× MSAA, bunlar kullanılamıyorsa SMAA bekleniyor. 18.40'ta denizdeki yansımaları ve 22.30'da pist lambalarını incele. Gövde yazıları, kanat destekleri ve ekrandaki göstergeler okunaklı kalmalı. Tasarrufta ve HDR desteği yokken `Doğrudan` görünmeli.
- `npm run test:e2e` ile HDR için çoklu örnekleme desteği kapalıyken SMAA'yı ve karanlık zeminde iki farklı şiddette ışığın çevresindeki pikselleri denetle. Tasarrufa geçerken iki parlama tamponu ve varsa üç SMAA tamponu serbest kalmalı. Dönüşte doku sayısı ilk karede eski değerine ulaşmalı. `node scripts/terrain-bench.mjs --gpu --sea --clouds` komutunu masaüstünde ve `--mobile` ile tekrarla.

- 4.1 için **C** ile kokpite gir, **P → Kıyı turu** ile başla. Yatışta yapay ufuk dışarıdaki ufukla aynı yönde dönmeli. Baş değiştikçe üstteki sabit işaret yön kartında sayısal ekranın gösterdiği başı göstermeli. **F** ve **V** ile flapları, **W** ve **S** ile gazı değiştir. Aşağı bakarak kolları kontrol et. Gece işaretler okunaklı kalmalı. **R** bakışı ortalamalı. **Shift + C** ile normal takibe dön.
- `npm test` ters uçuşta göz konumunu ve takip kamerasına dönüşü sınar. `npm run test:e2e` gösterge açılarını aynı karenin uçuş verisiyle karşılaştırır, duraklatmayı ve dört uçak arasında geçişte GPU kaynaklarını denetler. `node scripts/terrain-bench.mjs --gpu --cockpit` kıyı ve orman rotalarını iki kamerayla ve iki güç modunda ölçer. `--mobile` ile tekrarla.

- 4.5 için **P → Kıyı turu** ile başla ve **C** ile beş kamerayı dolaş. Kanat kamerası dört uçakta da kanadın içine girmemeli ve uçakla birlikte yatmalı. Serbest kamerada dönüş yaparken bakış yönü ve ufuk sabit kalmalı. **Z / X**, tekerlek ve telefonda iki parmakla yakınlaştırmayı dene. Menüde görüş açısını sürüklerken arkadaki görüntü değişmeli.

- 4.6 için **P → Kıyı turu** ile başla. Dönüşte mini harita uçağın çevresinde dönmeli, **K** kuzeyi göstermeli. **M** ile büyük haritayı aç, sürükle ve yakınlaştır. Uçuş kaldığı yerde beklemeli ve **Esc** ile sürmeli. Telefonda mini harita gaz kolu ile göstergelerin arasında kalmalı, dokununca açılmalı.

- 4.7 için oyunu aç. Apronda park etmiş uçak yavaşça dönen kamerayla görünmeli, uçak seçince değişmeli. **Pistten başla**, **P → Ana menü** ve **Esc** ile ekranlar arasında gez. **Ayarlar** içindeki seçimleri değiştirip sayfayı yenile, korunmalılar. **Kıyı turu**nda **↑** ile dal. Yere birkaç saniye kala **DÜŞÜK İRTİFA** kırmızı görünmeli, piste normal yaklaşmada görünmemeli.
- Gerçek bir gamepad ile menüde gez, kalk, kamerayı çevir ve haritayı aç. Uçuşta gamepad'i çıkar, oyun duraklamalı. `npm run test:e2e -- scripts/menu.spec.mjs` aynı akışı taklit edilen bir gamepad ile sınar. Diğer tarayıcı testleri menüyü atlamak için `#pist` adresini kullanır.

- 4.2 için **P → Toros ST → Ana meydan** ile başla. Dış kameradan **I** ile motoru durdurup yeniden çalıştır. Pervane durduğunda disk kaybolmalı. Takside **A / D** burun tekerleğini çevirmeli, **B** ile fren yaparken tekerlekler yavaşlamalı. **C** ile kokpite geç. **P** ile saati 22.30'a al. Menüdeki far düğmesi ve uçuşta **L** aynı farları ve **LAND** anahtarını değiştirmeli. Seyir ışıkları çalışmayı sürdürmeli.
- `npm test` tekerleklerin dönüş yönünü, virajdaki hız farkını, kalkıştan sonraki yavaşlamayı, frenleri ve kokpit titreşimini denetler. `npm run test:e2e` motor duruşunu, tekerlek ve amortisör hareketini, rota değişimini ve farların pistteki parlaklığa etkisini sınar. `node scripts/terrain-bench.mjs --gpu --cockpit --lights` aynı gece yaklaşmasını farlar açık ve kapalı ölçer. Dokunmatik emülasyon için `--mobile` ekle.

- 4.3 için ilk tuş veya dokunuşta sesi kontrol et. **I** ile motoru durdurup tekrar çalıştır. Gaz verirken devri, havada motoru kestiğinde rüzgârı ve **C** ile kokpitten dışarı geçince ses farkını dinle. **K** ile sessize alıp **R** ile piste dön. Ses kapalı kalmalı. Tekrar **K** ile seçilen seviyeye dön. Duraklatmada, yardım ekranında, sekme gizliyken ve telefonu dik tutarken ses durmalı.
- `npm run test:e2e -- scripts/audio.spec.mjs` çalışan ses çıkışını örnekler ve sessize alındığında ses işlemenin durduğunu kontrol eder. Ayrı bir `OfflineAudioContext` ile motor, pervane, rüzgâr, ortam, tekerlek, ilk temas, kokpit filtresi ve stall uyarısının ses düzeylerini karşılaştırır. `node scripts/offline.mjs` bağlantı kapalıyken hoparlörü ve ses kaydırıcısını dokunarak sınar.
- Vite açıkken `node scripts/terrain-bench.mjs --audio --gpu` çalıştır. Aynı kıyı rotasını iki kamerada ses kapalı ve açık karşılaştır. `--mobile` ile tekrar et. Her koşuda simülasyon sıfırlandıktan sonra ses motorunun beklenen durumda olduğu kontrol edilir. `renderCapacity` alanı destek varsa Chromium'un Web Audio için verdiği tek anlık değerdir. Toplam işlemci kullanımını göstermez.

- 4.4 için **P → Hava durumu** ile beş seçeneği dene. Hava seçiminden sonra **Devam et** ile uçuş aynı noktadan sürmeli. Hafif yağmurda önce pistteki tulumu ve ıslak zemini, ardından kokpitte damlaları ve seslerini kontrol et. Uçak değiştirdikten sonra seçim korunmalı. Rüzgârlı dağ koşulunda **Zirveler** rotasını aç. F3 ile dikey akımı izle. Hava hızının yer hızından farklı olmasını bekle.
- `npm test` tekrarlanabilir rüzgârı, yüzeye yakın hız azalmasını, C172 ile yan rüzgârda kalkışı, kokpit titreşimini ve bulutların üstünde yağmurun kesilmesini sınar. `npm run test:e2e -- scripts/weather.spec.mjs scripts/audio.spec.mjs` menüyü, rüzgârın uçuş modeline iletilmesini, yağmurun duraklatmada donmasını ve hava seslerini kontrol eder. Üretim derlemesinde `node scripts/offline.mjs` ile çevrimdışı yağmurlu uçuşu ve dokunmatik kontrolleri dene.
- Vite çalışırken `node scripts/terrain-bench.mjs --weather --gpu` ve sonra aynı komutu `--mobile` ile çalıştır. Ses açık ve güneş saati sabitken iki kamerada beş hava durumunun FPS, p95, ortanca GPU süresi, fizik hızı ve çizim çağrılarını karşılaştır. Ayrı uçuşlarda rüzgâr nedeniyle konum ve görünen arazi az miktarda değişebilir.

## G. Mobil yatay uçuş ve çevrimdışı açılış

- `npm run test:e2e -- scripts/startup.spec.mjs scripts/weather.spec.mjs` ile WebGL 2 kullanılamadığında hata mesajını, arazi yükleme hatasından sonra yeniden denemeyi ve WebGL görüntüsü geri geldiğinde duraklatılan uçuşun devamını denetle. Hava durumu listesi odaktayken **R**, uçuşu sıfırlamadan Rüzgârlı dağ seçeneğine geçmeli.
- Üretim paketini alt klasörde sunarken `node scripts/offline.mjs http://127.0.0.1:4187/oyun/` örneğindeki adresi kendi test adresinle değiştir. Önbellekte açılış görseli, uçaklar, arazi ve WASM bulunmalı. Bağlantı kesildikten sonra **Uçak ve rota** menüsü açılmalı.
- Vite geliştirme sunucusunda `node scripts/terrain-bench.mjs --mobile --gpu` ile Chromium'da 844 × 390, DPR 3 ve dokunmatik giriş kullan. İlk turda tasarruf açık olmalı. Menüden kapattıktan sonra dört rotayı dengeli modda ölç. Grafik işlemcisi test bilgisayarına aittir.
- `npm run build` ile çevrimdışı dosya listesini üret. `npm run preview -- --host 127.0.0.1 --port 4173 --strictPort` açıkken ikinci terminalde `node scripts/offline.mjs` çalıştır. Geliştirme sunucusu çevrimdışı önbellek kurmaz.
- Betik ilk kurulumdan sonra sekmeyi kapatır. Bağlantı kapalıyken yeni sekmede tüm oyun isteklerinin servis çalışanından geldiğini, uçuş motorunu, araziyi, yatay ve dikey geçişi, duraklatmayı, FPS göstergesini, kıyı turunu, flapları ve dokunmatik kalkışı denetler. Görseller `screenshots/phone-*` altına yazılır.
- Gerçek telefon kontrolü için üretim dosyalarını HTTPS sitesinin kökünde sun. Ana ekrana eklenen uygulamayı bağlantı varken aç. Duraklatma menüsünde “Çevrimdışı uçuş hazır” görünce tamamen kapat, uçak modunda tekrar aç. Yatay ekranı, çentik boşluklarını, iki parmakla eşzamanlı gaz ve uçuş kolunu ve uygulama değiştirince duraklamayı kontrol et. İki güç modunda da uzun uçuş sonrası “Son ölçüm” değerini ve ısınmayı kaydet. Site verileri temizlenirse çevrimiçi kurulum tekrarlanır.

## H. Uçak seçimi ve performansı

- Kıyı slalomunda düz uçuşun her halkayı geçmediğini, kaçırılan halkanın uçuşu kesmediğini ve ters yönde geçişin ikinci kez sayılmadığını kontrol et. `tests/slalom.test.ts` geçiş, yön ipucu, sonuç ve sıfırlamayı sınar. `tests/terrainWorld.test.ts` dört uçakla da yön ipuçlarını izleyerek sekiz halkanın geçilebildiğini doğrular.
- Pistten hızlı başlatmayı ve duraklatma menüsünden farklı uçakla parkura girmeyi dene. Bitişte **Tekrar uç** seçeneğinin ilerlemeyi sıfırladığını doğrula. **R** ile piste, Şimşek X ile Kıyı turu’na dönünce halkalar kaldırılmalı ve akrobasi komutları yeniden çalışmalı.

- `npm test` her uçakla üç pistten kalkışı ve bir dakika boyunca araziyi aşmayı sınar. Poyraz S, Toros ST ve Şimşek X için ana pistte göstergede önerilen hızda kalkış, tırmanış, iniş ve fren kontrol edilir. Aynı irtifa ve gaz ayarında seyir hızları da karşılaştırılır.
- `npm run test:e2e` seçimden sonra “Devam et” ile eski uçağın korunmasını, uçak değişiminde sahnedeki tek oyuncu uçağını, üç çevrim boyunca geometri ve doku sayılarını, havada başlamayı ve son piste dönüşü sınar.
- Vite açıkken `node scripts/terrain-bench.mjs --gpu --aircraft=poyraz` komutunu `toros`, `simsek` ve `c172` ile tekrarla. Dokunmatik emülasyon için `--mobile` ekle. Karşılaştırırken aynı anda başka GPU testi çalıştırma.
- Üretimde `node scripts/offline.mjs` dört önizlemenin önbellekte olduğunu, bağlantı kapalıyken dokunmatik menüden Poyraz ile uçuşa başlanabildiğini, Şimşek ile uçuş kolunu sağa çekip tutunca tononun başladığını ve bırakınca uçağın toparladığını ve Toros ile pistten kalkılabildiğini denetler.
- Şimşek X ile Kıyı turu’na başla. Yardımlı modda Boşluk, Q ve E ile manevra başlamadığını kontrol et. Kısa basış ile basılı tutmayı karşılaştır. ↓ ile takla, ← ve → ile iki yönde tono yap. Hareketi yarıda kesip uçağın toparladığını gör. Tono sırasında duraklatıp devam et ve komutun takılı kalmadığını doğrula. T ile Gerçekçi moda geçişi, R ile piste dönüşü sına.
- `tests/controls.test.ts` ve `tests/chaseCamera.test.ts` giriş koşullarını, kalkışta basılı kalan oku, peş peşe tam dönüşleri, kısmi manevraları, ters uçuşu, yükü, kumandayı bırakınca toparlamayı, kameranın dikey geçişlerini ve sekiz saniyelik keskin dönüşü sınar.
- Şimşek X toparlama testleri 640 m irtifada, 72 m/sn başlangıç hızı ve tam gazla başlar. Dört saniye sonra ayrı uçuşlarda ↓, ← veya → bir saniye tutulur. Bırakmayı izleyen beş saniyede ↓ için burun ufkun 2° altına inmemeli, yan oklar için yön sapması 15°’yi aşmamalı. Beşinci saniyede yatış 1°’den ve dikey hızın mutlak değeri 3 m/sn’den küçük olmalı.
- `tests/controls.test.ts` içinde Poyraz S, 640 m irtifa, 51 m/sn başlangıç hızı ve %75 gazla 8 saniye düz uçar. 150 ms süreli ↑ ve ↓ girişleri ayrı ayrı denenir. Ardından bağımsız uçuşlarda 8 saniyelik sağ yatış, sağ yatışla birlikte çekiş ve dokunmatik kolla çapraz sol çekiş karşılaştırılır. Yön değişimi, yük, stall, kayma, kumandayı bırakınca tırmanış ve kanatların düzlenmesi ölçülür. Düşük hız, yere yakın uçuş ve tam flapta ek yatışın azalması da sınanır.
