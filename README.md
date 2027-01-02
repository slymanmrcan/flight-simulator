# ALTITUDE

Uçuş simülatörü WebGL 2 destekli bir tarayıcıda çalışır. Komutları `compose.yaml` dosyasının bulunduğu proje klasöründe çalıştır.

## İlk uçuş

Oyun ana menüde açılır. Uçağını seçince aprondaki uçak değişir. **Pistten başla** ile ana meydandan kalk veya bir rotaya basıp havada başla. Telefonda ekranı yatay çevir. **Kontroller** düğmesi kullandığın cihaza uygun rehberi açar.

Uçarken **P** uçuşu duraklatır. Oradan devam edebilir, yeni bir uçuş seçebilir veya **Ana menü** ile aprona dönebilirsin. Menüyü atlayıp doğrudan pistte açmak için adresin sonuna `#pist` ekle.

## Statik sitede yayınla

1. Node.js 24 ile ilk kurulumda `npm ci`, ardından `npm run build` çalıştır. Hazır ZIP kullanıyorsan doğrudan ikinci adıma geç.
2. `dist/` klasörünün veya ZIP'in **içeriğini** HTTPS üzerinden sun. `index.html`, `sw.js` ve `assets/` aynı dizinde olmalı. Site kökü ve `/oyun/` gibi sonu eğik çizgiyle biten alt klasörler desteklenir.
3. Sunucu `.wasm` dosyalarını `application/wasm`, `.js` ve `.mjs` dosyalarını JavaScript olarak sunmalı. `index.html` ve `sw.js` için `Cache-Control: no-cache` kullan. Güncellemede tüm paketi birlikte yayınla. Brotli veya gzip sıkıştırması `.wasm` dosyasını da kapsamalı, yoksa ilk açılışta 1 MB'tan az yerine yaklaşık 2,6 MB iner.
4. Oyunu açıp ana menüde “Çevrimdışı uçuş hazır” yazısını bekle. Sekmeyi kapatıp bağlantısız yeniden aç ve bir rota seç. Güncelleme bekliyorsa açık oyun sekmelerinin tamamını kapatıp tekrar aç.

Yerel yayın kontrolü için `npm run preview -- --host 127.0.0.1 --port 4173 --strictPort` çalıştır. Başka bir terminalde `node scripts/smoke.mjs http://127.0.0.1:4173/` ve `node scripts/offline.mjs` ile açılışı ve çevrimdışı uçuşu sına. Testler Playwright Chromium kullanır.

## Docker ile çalıştır

Docker ve Compose kuruluysa ilk kurulumda ve oyun kodu değiştiğinde aşağıdaki komutu çalıştır. İlk derleme için internet gerekir. Docker, oyunu Node.js ile derler. Konteynerdeki Nginx derlenmiş dosyaları 8080 portunda HTTP üzerinden sunar. Dosyalar derleme sırasında Brotli ve gzip ile sıkıştırılır.

Compose mevcut `infra_net` ağını kullanır. Bu ağ henüz yoksa ilk çalıştırmadan önce bir kez `docker network create infra_net` komutuyla oluştur.

```sh
docker compose up -d --build --wait
```

Tarayıcıda [oyunu aç](http://127.0.0.1:8080/). Yayınlanan port yalnızca ana makineden erişilebilir. `infra_net` üzerindeki konteynerler oyuna `http://flight-sim:8080` üzerinden ulaşır.

| İşlem             | Komut                  |
| ----------------- | ---------------------- |
| Sonraki açılışlar | `docker compose up -d` |
| Durdur            | `docker compose stop`  |
| Durumu kontrol et | `docker compose ps`    |

8080 portu doluysa `ALTITUDE_PORT=8090 docker compose up -d --build --wait` komutunu kullan ve [8090 portundan aç](http://127.0.0.1:8090/). Sonraki açılışlarda da aynı port için komutun başına `ALTITUDE_PORT=8090` ekle.

## Nginx Proxy Manager ile yayınla

Nginx Proxy Manager konteynerinin de `infra_net` ağına bağlı olduğundan emin ol. **Proxy Hosts** bölümünde `flight.is-app.com` kaydını düzenle. **Scheme** alanına `http`, **Forward Hostname / IP** alanına `flight-sim`, **Forward Port** alanına `8080` gir. HTTPS sertifikası Proxy Manager'da kalır. `ALTITUDE_PORT` değişse bile ağ içindeki port 8080'dir.

## Ana makinedeki Nginx ile yayınla

Aynı Ubuntu makinesinde Docker dışında çalışan Nginx için oyuna ayrılan alan adının mevcut HTTPS `server` bloğunda aşağıdaki `location` bloğunu kullan. Mevcut bir `location /` varsa ikincisini ekleme. Sertifika ve TLS ayarları dış Nginx'te kalır. Konteynerin yapılandırması olan `nginx.conf` dosyasını ana makinenin Nginx ayarlarının üzerine kopyalama.

```nginx
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

- `ALTITUDE_PORT` değiştiyse `proxy_pass` içinde aynı portu kullan. `/oyun/` altından sunmak için `location /oyun/` ve `proxy_pass http://127.0.0.1:8080/;` kullan. Sondaki eğik çizgi, isteği iletirken `/oyun/` önekini kaldırır.

Ana makinedeki Nginx için önce oyun servisinin HTTP yanıtını kontrol et. Ardından yapılandırma geçerliyse dış Nginx'i yeniden yükle.

```sh
curl -I http://127.0.0.1:8080/
sudo nginx -t && sudo systemctl reload nginx
```

## C172 ile tırman ve alçal

Oyun ilk açılışta Yardımlı moddadır. **W** ile tam gaz ver. Hava hızı **55 kt** olunca **↓** tuşunu uçak yükselene kadar basılı tut, sonra bırak. Tam gazda tırmanış sürer. Düz uçuş için **S** ile gazı %75’e indir. Dikey hızı **VS** göstergesinden takip edebilirsin.

**P → Kıyı turu** ile havada başla. Küçük düzeltmeler için **↑** veya **↓** tuşuna kısa bas. Daha dik alçalmak için gazı azaltıp **↑** tuşunu basılı tut. Hız arttıkça ve yere yaklaştıkça yardım dalışı yumuşatır. Toparlanmak için yerden hâlâ yüksekteyken tuşu bırak.

**T** ile Gerçekçi moda geçince uçak o anki burun trimini korur. Havada başlayan turlarda trim başlangıç hızına ve irtifaya göre ayarlıdır. Gazı veya hızı değiştirince burnu yukarıda tutmak için sürekli **↓** gerekiyorsa **.** ile trimi biraz artır. Sürekli **↑** gerekiyorsa **,** ile azalt. Her kısa basıştan sonra uçağın tepkisini bekle.

Gerçekçi modda oyun pervane torkunun büyük kısmını gaz ve hıza bağlı küçük bir kanatçık hareketiyle dengeler. İrtifayı ve yönü sen tutarsın. **←** veya **→** tuşunu bırakınca kanatlar kendiliğinden düzlenmez. Dönüşten çıkmak için ters yöne kısa bas. Tuşu basılı tutarsan kumanda tam sapmaya kadar gider.

## Gamepad ile uç

Gamepad'i bağlayıp bir düğmesine bas. Ekrandaki ipuçları gamepad düğmelerine döner, **Kontroller** ekranına gamepad listesi eklenir. Düğme adları Xbox yerleşimine göredir.

| Gamepad | Uçuşta ne yapar? |
| --- | --- |
| RT / LT | Gazı artırır, azaltır. Ne kadar basarsan o kadar hızlı değişir |
| Sol kol | Aşağı çekince burun kalkar, yanlara yatırır, yerde yön verir |
| LB / RB | Dümen |
| Sağ kol | Etrafa bakar, basınca bakışı ortalar |
| A | Basılı tutunca frenler |
| B / X | Flapları açar, kapatır |
| Y | Sıradaki kamera |
| Yön tuşları | Yukarı farlar, aşağı motor, sol ve sağ trim |
| View / Menu | Harita, duraklatma |

Menülerde yön tuşları veya sol kolla gez, **A** ile seç, **B** ile geri dön. Kolu yukarı itince burnun kalkmasını istersen **Ayarlar → Gamepad ekseni ters** seçeneğini aç. Gamepad uçuşta koparsa oyun duraklar.

## Uyarıları izle

Ekranın altında her an yalnızca en önemli uyarı görünür. Kırmızı uyarıda hemen tepki ver.

| Uyarı | Ne yapmalı? |
| --- | --- |
| STALL | Burnu indir, hız kazan |
| DÜŞÜK İRTİFA | Bu yönde birkaç saniye sonra yere, suya veya binaya çarpacaksın. Burnu kaldır veya dön |
| AŞIRI HIZ | Gazı kes, burnu yavaşça kaldır |
| MOTOR DURDU, YAKIT BİTTİ, YAKIT AZ | Süzülerek en yakın piste yönel |
| SERT İNİŞ | Bir sonraki inişte daha yavaş alçal |

Piste normal alçalırken irtifa uyarısı çıkmaz. Kalkış ve akrobasi ipuçlarını **Ayarlar → Uçuş ipuçları** ile kapatabilirsin. Uyarılar açık kalır.

## Ayarlar

Ana menüdeki veya **P** ekranındaki **Ayarlar** düğmesinde tasarruf modu, görüntü kalitesi, ses, kamera, görüş açısı, yardımlı uçuş, mini harita, ipuçları ve gamepad ekseni bulunur. Bu seçimler ve son uçağın tarayıcıda saklanır. Kamera, hava durumu ve günün saati her açılışta başlangıç değerine döner.

**Görüntü kalitesi** başlangıçta **Otomatik**'tir. Uçuş Orta düzeyde başlar. Kare hızı 60'ın belirgin altına inerse oyun önce çözünürlüğü düşürür, yetmezse Düşük düzeye geçer. Uçuş rahatlayınca yeniden yükseltir. O an kullanılan düzey seçimin yanında yazar.

| Düzey | En yüksek çözünürlük | Fark |
|---|---|---|
| Düşük | 1280 × 800 | Hafif bulutlar, düz deniz, seyrek orman |
| Orta | 1920 × 1200 | Hacimsel bulutlar, dalgalar, ışık parıltısı |
| Yüksek | 2560 × 1600 | Daha uzağa giden gölge ve arazi ayrıntısı, sık orman |
| Ultra | 3840 × 2400 | En geniş ayrıntı, daha keskin bulutlar |

Otomatik, Orta'nın üstüne çıkmaz. Yüksek ve Ultra'yı kendin seçersin. Elle seçilen düzey uçuşta değişmez. **Tasarruf modu** açıkken Düşük düzey ve 30 FPS sınırı kullanılır.

## Sınırları bil

Uyarı hızını %20 aşan uçak dağılır. **AŞIRI HIZ** uyarısı C172'de 163, Poyraz S'de 175, Toros ST'de 155, Şimşek X'te 220 kt üzerinde çıkar.

Kanat ağaca, binaya veya yamaca değerse uçuş biter. Kaza ekranı nedeni açıklar. Gerçekçi modda stall'a girip toparlayamazsan **T** ile Yardımlı moda geç. Yardımcı önce burnu indirir, yeterli irtifa varsa uçağı düzeltir.

## Haritada yolunu bul

Sağ üstteki (telefonda soldaki) mini harita çevrendeki 4 km'yi gösterir. Uçtuğun yön hep yukarıdadır, kenardaki **K** kuzeyi işaret eder. Kıyı slalomunda sıradaki halkalar da görünür.

**M** tuşuna basınca veya mini haritaya dokununca büyük harita açılır ve uçuş duraklar. Sürükleyerek gez, fare tekerleği, **+ / −** düğmeleri ya da iki parmakla yakınlaş. Çift tıklayınca harita uçağa döner. Sol üstte en yakın köy ile pistin uzaklığı ve yönü yazar. **M**, **Esc** veya **Uçuşa dön** ile devam et.

Pusulanın altında en yakın köyün adı, uzaklığı ve yönü yazar. Köyleri bağlayan yolları izleyerek gezebilirsin. Akçalıman limanından kıyı boyunca güneye inip Köprübaşı'nda nehri geçebilir veya Gölbaşı'ndan Mersindere üzerinden Yaylaköy'e çıkan virajlı yolu takip edebilirsin. Yer adları ve harita kurgudur.

## Hava durumunu değiştir

**P → Hava durumu** menüsünden bir seçenek belirle. Telefonda sağ üstteki duraklatma düğmesini kullan. **Devam et** ile bulunduğun yerden uçabilir veya yeni bir başlangıç noktası seçebilirsin. Uçak değiştirince ve piste dönünce seçimin korunur. Sayfa yenilendiğinde sakin, parçalı bulutlu havada başlarsın.

| Hava | Uçuşta ne değişir? |
| --- | --- |
| Açık | Bulutsuz gökyüzü, uzun görüş mesafesi ve sakin hava. |
| Parçalı bulutlu | Hareketli bulutlar ve sakin hava. Kalkış çalışmak için uygun. |
| Kapalı | Dağınık ışık, daha kısa görüş ve hafif rüzgâr. |
| Hafif yağmur | Islak pist, düşük görüş, rüzgâr ve hafif sarsıntı. **C** ile kokpite geçip camdaki damlaları izle ve sesini dinle. |
| Rüzgârlı dağ | Daha kuvvetli yan rüzgâr ve dikey hava akımları. **Zirveler** rotasında dene. |

Rüzgâr göstergesi havanın **geldiği yönü** pusula derecesiyle, hızını knot (kt) cinsinden verir. Pistteki tulum rüzgârın gittiği yöne uzanır. Uçak yerde sabitken bile hava hızı göstergesi rüzgârı okuyabilir. Yere yaklaşırken rüzgâr zayıflar. Bulutların üzerine tırmandığında yağmur kesilir. Bilgisayarın hareket azaltma ayarı açıksa ek kokpit titreşimi kapanır.

## Uçuş sesleri

Uçuş başladıktan sonra bir tuşa bas veya ekrana dokun. **K** ya da sağ üstteki hoparlör sesi kapatıp önceki düzeye geri getirir. **P → Ses** kaydırıcısıyla seviyeyi ayarla. Ses ilk açılışta %65'tir. Ayarın sonraki açılışlarda da korunur. Oyun durakladığında veya sekmeyi gizlediğinde ses de durur.

Marşı duymak için pistte **I** ile motoru durdur, pervane durunca tekrar **I** tuşuna bas. **W** ile gaz verirken motor ve pervane hızlanır. **C** ile kokpite geçince dış sesler boğuklaşır. Havada motoru kessen de rüzgâr ve hava akımıyla dönmeye devam eden pervaneyi duyabilirsin. Stall uyarısı uçuş modelindeki stall durumunu izler.

## Kamerayı değiştir

**C** sıradaki, **Shift + C** önceki kameraya geçer. Telefonda kamera düğmesini kullan. **P → Ayarlar → Kamera** listesinden doğrudan da seçebilirsin.

| Kamera | Ne gösterir |
|---|---|
| Takip | Uçağı arkadan izler |
| Kokpit | Pilotun gözünden bakar |
| Yakın takip | Uçağı daha yakından izler |
| Kanat | Sol kanat ucundan gövdeye ve ileriye bakar, uçakla birlikte yatar |
| Serbest | Uçak dönse de baktığı yön değişmez, ufuk düz kalır |

- **Etrafa bak:** Görüntüyü sürükle. Çift tıklayınca bakış ve yakınlık başlangıca döner.
- **Yakınlaş ve uzaklaş:** **Z** ve **X** tuşlarını basılı tut, fare tekerleğini çevir veya telefonda iki parmağını kullan. En uzağa serbest kamera gider, yaklaşık 115 m.
- **Görüş açısını ayarla:** **P → Ayarlar → Görüş açısı** kaydırıcısını sürüklerken sonucu uçuş görüntüsünde görürsün. Kokpit ve kanat kamerası değişimin yarısını uygular. Başlangıç değeri 46°.

**R** seçtiğin kamerayı korur ve bakışı ortalar.

## Kokpitten uç

Takip kamerasındayken **C** tuşuna veya telefondaki kamera düğmesine bir kez bas. Kokpitte sürükleyerek yan camlara ve alt panele bakabilir, yakınlaşarak göstergeleri okuyabilirsin. **U** ekran yazılarını gizler.

**P → Kıyı turu** ile başla. İleri bakarken üst sırada soldan sağa hava hızını, yapay ufku ve altimetreyi görebilirsin. Görüntüyü aşağı sürükleyerek alt sıradaki dönüş, yön ve dikey hız göstergelerine bak. Motor devrini ve yakıtı görmek için sağa bak. Ortadaki ekranda gaz ve flap değerlerini de okuyabilirsin. Gece aydınlatmasını görmek için menüden saati 22.30'a getir.

Lövye, gaz kolu ve flap kolu uçuş kumandalarını izler. Alt sıradaki **LAND** anahtarı iniş farlarının durumunu gösterir. Diğer anahtarlar, karışım kolu ve ekranın ayar düğmeleri görsel ayrıntıdır. Uçuş için klavye veya dokunmatik kumandaları kullan.

## İniş farları ve pistte hareket

Pistte **P** ile saati 22.30'a getir. İniş farları başlangıçta açıktır. **Devam et** ile uçuşa dönüp **L** tuşuyla farları kapatıp aç. Kokpitte pist numarasının önündeki aydınlığı ve **LAND** anahtarını izle. Telefonda veya oyun duraklatılmışken menüdeki **İniş farları** düğmesini kullan. Seçimin uçak değiştirince de korunur.

Tekerlekleri yakından görmek için **P → Toros ST → Ana meydan** ile başla. Dış kamerayı sürükleyerek burna doğru çevir. **I** ile motoru durdurduğunda pervane yavaşlar ve kanatlar tek tek görünür. Motoru yeniden çalıştırıp **W** ile az gaz ver. **A / D** ile burun tekerleğini yönlendir, **B** ile fren yaparken amortisörleri izle. Kokpitte motor ve tekerlek hareketine bağlı hafif titreşim var. Sistem ayarlarında hareketi azaltma açıksa bu titreşim kapanır.

## Kıyı slalomu

Pistte **Kıyı slalomu** düğmesine bas veya **P** menüsünden uçağını ve parkuru seç. Havada, %75 gazla başlarsın. Yardımlı modda ilk halkaya düz uç. Ardından **←** ve **→** ile turuncu halkaya yönel. Telefonda sağdaki kolu kullan. Mavi halkalar yaklaşan dönüşleri gösterir.

Kaçırdığın halka kırmızı, geçtiğin halka yeşil işaretlenir. Sekiz halkanın ardından **Tekrar uç** ile başa dönebilir veya uçuşa devam edebilirsin. Serbest akrobasi için **P** menüsünden Şimşek X ve **Kıyı turu** seç. **R** son seçtiğin piste döndürür.

Dalga tepelerindeki parıltıyı görmek için **P** menüsünde saati 17.30'a getir ve denize doğru alçal. Tasarruf modunda dalgalar düz bir yüzey üzerinde hareket eder. Her iki modda da suya temas ortalama deniz seviyesinde hesaplanır.

## Bulutların arasında uç

**P → Zirveler** ile 6.330 ft irtifada başla. Tasarruf kapalıyken HDR destekli cihazlarda bulutların içinden geçebilir veya 10.500 ft üzerine tırmanarak tepelerini görebilirsin. Gün batımı renkleri için **P** menüsünde saati 18.45'e getir.

Telefonda tasarruf modu başlangıçta açıktır. Bu modda ve HDR desteği olmayan cihazlarda gökyüzünde daha hafif bir bulut katmanı görünür. Masaüstünde **F3** panelindeki **Clouds** satırından etkin modu kontrol edebilirsin.

## Gün batımı ve pist ışıkları

**P → Kıyı turu** ile başlayıp saati 18.40'a getir. Güneşin denize yansımasını görmek için batıya dön. Pist ışıklarını görmek için **R** ile meydana dönüp saati 22.30'a al.

HDR destekli cihazlarda tasarruf kapalıyken parlak ışıkların çevresine hafif bir parıltı eklenir. **F3 → Effects** satırında etkin kenar yumuşatma yöntemi görünür. Tasarruf modunda veya HDR desteği yokken oyun doğrudan ekrana çizilir.

## Docker olmadan geliştir

Node.js 24 ve npm kuruluysa ilk kurulumda veya `package-lock.json` değiştiğinde `npm ci` çalıştır. Geliştirme sunucusunu başlatmak için şu komutu kullan.

```sh
npm run dev
```

Vite'ın terminalde gösterdiği adresi aç (genellikle [localhost:5173](http://localhost:5173/)). Kod değişiklikleri tarayıcıya otomatik yansır. Sunucuyu durdurmak için `Ctrl+C` tuşlarına bas.
