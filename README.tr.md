# Yıldız Kaçışı

Arkanda çöken bir yıldız var ve dalgası her saniye biraz daha yükseliyor. **Yıldız Kaçışı**, tarayıcıda çalışan dikey kaydırmalı bir uzay nişancı oyunudur: düşman filolarının, mayın tarlalarının ve dev muhafızların arasından geç, mermileri sıyırarak çarpanını büyüt ve dalgaya yakalanmadan kaç.

## Öne çıkanlar

- **Çöküş dalgası.** Ekranın altından turuncu bir dalga yükselir. Takviyeyi (boost) açınca dalga geri çekilir, daha hızlı ilerlersin ve daha çok puan alırsın, ama enerji harcarsın. Enerjin kalkanın ve atılmanla aynı yerden beslenir; ne zaman hızlanacağın senin kararın.
- **Sıyırma ve çarpan.** Mermilerin hemen yanından geçmek enerji ve çarpan kazandırır. Art arda vuruşlar çarpanı x8'e kadar çıkarır; hasar alınca x1'e düşer.
- **Faz atlaması ve nova bombası.** Kısa bir atılma seni bir anlığına dokunulmaz yapar; bomba ekrandaki bütün mermileri siler.
- **25 seviyelik kampanya.** Beş sektör (Kızıl Bulutsu, Buz Kuşağı, Yarık, İkiz Aylar, Çöken Yıldız), her sektörün sonunda bir boss: Gözcü, Kovan Ana, Yarık Kurdu, İkiz Aylar ve üç evreli Çöken Yıldız Bekçisi. Her seviyede üç yıldız.
- **13 düşman türü ve tehlikeler.** Dalgalanan dronlar, takipçiler, taretler, mayın döşeyenler, açılıp kapanan kalkanlı muhafızlar, bölünen kristaller, hedef çizip dalan mızrakçılar, nişancılar, göktaşları; işaretli ışın sütunları, çekim kuyuları ve yaklaşınca patlayan mayınlar.
- **Hangar.** Üç gemi (Serçe: yelpaze atış, Kartal: delici mızrak, Turna: güdümlü füzeler) ve sekiz yükseltme. Para birimi, düşmanlardan düşen yıldız tozu.
- **Sekiz güçlendirici.** Silah düzeyi, kalkan, bomba, mıknatıs, aşırı yük, zaman bükücü, yardımcı dron ve enerji.
- **Kipler.** Kampanya, sonsuz kaçış (her 2,5 dakikada bir boss), günlük görev (herkes için aynı tohum ve iki kural değiştirici), boss koşusu (beş boss art arda, süreye karşı).
- **Çok oyunculu.** Aynı cihazda iki kişilik ortak oyun (klavyeyi paylaşarak ya da iki oyun koluyla) ve 2-4 kişilik çevrimiçi yarış: herkes aynı tohumla uçar, rakipler soluk gemiler olarak görünür, 3 dakikanın sonunda en yüksek skor kazanır.
- **Skor tabloları, 18 başarım ve bulut kaydı** (game.cayadev.com'da giriş yapan oyuncular için).
- **Erişilebilirlik.** Azaltılmış hareket (sistem ayarına uyar ya da elle açılır), ekran sarsıntısını kapatma, otomatik ateş, dokunmatik hassasiyeti, klavye ve oyun koluyla menü gezintisi.
- **Türkçe ve İngilizce.** Oyun dili sitenin ve tarayıcının diline göre seçilir; oyun içinden değiştirilebilir.

## Kontroller

| | Klavye | Oyun kolu | Dokunmatik |
|---|---|---|---|
| Hareket | WASD / oklar | Sol çubuk / yön tuşları | Ekranda parmağını kaydır |
| Takviye (basılı tut) | Shift ya da K | RT ya da RB | Takviye düğmesi |
| Faz atlaması | Boşluk ya da J | A | Atılma düğmesi |
| Nova bombası | Q, E, B ya da L | B ya da Y | Bomba düğmesi |
| Duraklat | Esc ya da P | Start | Sağ üstteki düğme |

Ateş kendiliğinden açıktır (Ayarlar'dan kapatılabilir; kapalıyken Z ile ateş edilir). Aynı cihazda iki kişilik oyunda 1. oyuncu WASD, Sol Shift, Boşluk ve Q; 2. oyuncu oklar, Sağ Shift, Enter ve / tuşlarını kullanır.

## Geliştirme

Oyun bağımlılıksızdır: derleme adımı yoktur, statik dosyalarla çalışır.

```bash
# herhangi bir yerel sunucuyla aç
python3 -m http.server 8080
# tarayıcıda http://localhost:8080
```

Oyun game.cayadev.com dışında açıldığında CaYaGame SDK'sı **tek başına kipe** geçer: misafir oyuncu, yerel kayıt ve skor. Çevrimiçi yarışı denemek için oyunu aynı tarayıcıda iki sekmede açıp ikisinde de oda kur; mesajlar sekmeler arasında gider. Başka dili denemek için adrese `?lang=en` ekle.

```bash
npm test          # benzetim, ilerleme, yarış, çeviri ve tanım dosyası testleri
npm run art       # simge ve kapak görsellerini yeniden üretir (Python + Pillow)
```

### Dosyalar

- `cayagame.json`: game.cayadev.com tanım dosyası (kipler, skor tabloları, başarımlar, diller).
- `js/core/`: oyunun kuralları. `sim.js` çizimden bağımsız, sabit adımlı ve tohumlu benzetimdir (aynı tohum aynı oyunu üretir); `data.js` gemi, düşman, seviye ve yükseltme verisi; `progress.js` kayıt mantığı.
- `js/render.js` canvas çizimi, `js/audio.js` WebAudio ile üretilen ses ve müzik (ses dosyası yok), `js/input.js` klavye, oyun kolu ve dokunmatik, `js/net.js` çevrimiçi yarış, `js/app.js` menüler ve akış.
- `js/boot.js`: önce sitenin SDK'sını (`/sdk/v1/cayagame.js`), yoksa `vendor/cayagame.js` kopyasını yükler. Tarayıcı deposu kapalı bir çerçevede açılırsa SDK'nın küçük yedeği `js/sdk-lite.js` kullanılır.
- `locales/tr.json`, `locales/en.json`: bütün metinler.

## Emeği geçenler

- Yapım: Çağan Turgut (CaYaDev).
- Yazı tipi: [Geist](https://vercel.com/font), Vercel ve basement.studio, SIL Open Font License 1.1 (`assets/fonts/OFL-Geist.txt`).
- `vendor/cayagame.js`: CaYaGame SDK v1.0.1 (game.cayadev.com).
- Bütün görseller canvas ile çizilir, bütün sesler tarayıcıda üretilir; dışarıdan alınmış görsel ya da ses yoktur.

## Lisans

MIT. Ayrıntı için `LICENSE` dosyasına bak.
