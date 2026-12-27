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

## Kıyı slalomu

Pistte **Kıyı slalomu** düğmesine bas veya **P** menüsünden uçağını ve parkuru seç. Havada, %75 gazla başlarsın. Yardımlı modda ilk halkaya düz uç. Ardından **←** ve **→** ile turuncu halkaya yönel. Telefonda sağdaki kolu kullan. Mavi halkalar yaklaşan dönüşleri gösterir.

Kaçırdığın halka kırmızı, geçtiğin halka yeşil işaretlenir. Sekiz halkanın ardından **Tekrar uç** ile başa dönebilir veya uçuşa devam edebilirsin. Serbest akrobasi için **P** menüsünden Şimşek X ve **Kıyı turu** seç. **R** son seçtiğin piste döndürür.

## Docker olmadan geliştir

Node.js 24 ve npm kuruluysa ilk kurulumda veya `package-lock.json` değiştiğinde `npm ci` çalıştır. Geliştirme sunucusunu başlatmak için şu komutu kullan.

```sh
npm run dev
```

Vite'ın terminalde gösterdiği adresi aç (genellikle [localhost:5173](http://localhost:5173/)). Kod değişiklikleri tarayıcıya otomatik yansır. Sunucuyu durdurmak için `Ctrl+C` tuşlarına bas.
