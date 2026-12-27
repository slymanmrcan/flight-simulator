# ALTITUDE

Uçuş simülatörü WebGL 2 destekli bir tarayıcıda çalışır. Komutları `compose.yaml` dosyasının bulunduğu proje klasöründe çalıştır.

## Docker ile oyna

OrbStack veya Docker Desktop'ı aç. İlk kurulumda ve oyun kodu değiştiğinde aşağıdaki komutu çalıştır. İlk derleme için internet gerekir. Docker, Node.js'i ve proje bağımlılıklarını derleme sırasında kurar.

```sh
docker compose up -d --build --wait
```

Tarayıcıda [oyunu aç](http://127.0.0.1:8080/). Sunucu yalnızca bu bilgisayardan erişilebilir. Oyunu oynarken terminali kapatabilirsin.

| İşlem             | Komut                  |
| ----------------- | ---------------------- |
| Sonraki açılışlar | `docker compose up -d` |
| Durdur            | `docker compose stop`  |
| Durumu kontrol et | `docker compose ps`    |

8080 portu doluysa `ALTITUDE_PORT=8090 docker compose up -d --build --wait` komutunu kullan ve [8090 portundan aç](http://127.0.0.1:8090/). Sonraki açılışlarda da aynı port için komutun başına `ALTITUDE_PORT=8090` ekle.

## Kokpitten uç

Takip kamerasındayken **C** tuşuna veya telefondaki kamera düğmesine bir kez bas. Sonraki iki basışta sırasıyla yakın takibe ve normal takibe geçersin. Kokpitte sürükleyerek yan camlara ve alt panele bakabilir, fare tekerleğiyle göstergelere yaklaşabilirsin. Uçuş sırasında ileri bakmak için görüntüye çift tıkla. **U** ekran yazılarını gizler. **R** kokpitten çıkmadan uçağı piste döndürür ve bakışı ortalar.

**P → Kıyı turu** ile başla. Sağa yatarken yapay ufku ve altındaki yön göstergesini izle. Solda hava hızı ve dönüş göstergesi, sağda altimetre ve dikey hız var. Motor devrini ve yakıtı görmek için sağa bak. Ortadaki ekranda gaz ve flap değerlerini de okuyabilirsin. Gece aydınlatmasını görmek için menüden saati 22.30'a getir.

Lövye, gaz kolu ve flap kolu uçuş kumandalarını izler. Alt sıradaki anahtarlar, karışım kolu ve ekranın ayar düğmeleri görsel ayrıntıdır. Uçuş için klavye veya dokunmatik kumandaları kullan.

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
