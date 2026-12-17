# Nur Reels Studio

Türkçe ayet, hadis ve söz kayıtlarını CSV/XLSX dosyasından alıp 9:16 sosyal medya videosuna dönüştüren Electron masaüstü uygulaması. Açıklama metinleri Instagram, TikTok ve YouTube Shorts için hazırlanır; otomatik paylaşım yapılmaz.

> **Demo içeriği uyarısı:** `examples/sample.csv` içindeki satır yalnızca uygulama akışını sınamak içindir; dini bir alıntı değildir. Repoda üretilmiş video ve müzik dosyası bulunmaz. Uygulama çalışırken Edge TTS üzerinden seçilen Türkçe sesle seslendirme üretir veya kullanıcının kendi ses dosyasını kullanır.

## Gereksinimler

- Node.js 22 veya uyumlu güncel LTS
- Windows 10/11 (uygulama ve `.exe` hedefi)
- Edge TTS ve Gemini kullanımı için internet bağlantısı
- `npm install`, Electron ile `ffmpeg-static` / `ffprobe-static` ikililerini kurar. Ayrı bir FFmpeg kurulumu gerekmez.

## Kurulum ve çalıştırma

```bash
npm install
npm start
```

İlk açılışta örnek CSV için `examples/sample.csv` dosyasını seçin. Uygulama Windows Belgeler klasöründe `Nur Reels Studio\\wallpapers`, `Nur Reels Studio\\music` ve `Nur Reels Studio\\output` klasörlerini hazırlar. Örnek wallpaper görselleri ve telifsiz, sentetik ambient ses dosyası ilk kurulumda ilgili klasörlere kopyalanır; klasörleri Ayarlar'dan değiştirebilirsin. Ses dosyası yüklersen Edge-TTS adımı atlanır.

Wallpaper veya müzik klasörü boşsa, önizlemede ilgili klasör uyarısı görünür ve tıklayarak klasör seçebilirsin. Kurulum `.exe` dosyası release sürecinde sessiz kurulumla test edilir ve kurulu uygulamayla gerçek bir MP4 üretilip doğrulanır.

## Windows `.exe` paketleme

Windows makinesinde proje klasöründe:

```bash
npm install
npm run dist
```

NSIS kurulum dosyası `release/` dizinine yazılır. Kurulum yeri seçilebilir; masaüstü kısayolu oluşturulur. FFmpeg/ffprobe ve Canvas'ın yerel ikilileri paket dışı (asar-unpacked) tutulur. Electron ve FFmpeg ikililerinin indirilmesi nedeniyle ilk kurulum/paketleme internet gerektirir.

## İçerik dosyası biçimi

İlk sayfa/sekme veya CSV başlık satırı şu sütunları içermelidir:

| tur | metin_tr | kaynak | wallpaper | muzik |
|---|---|---|---|---|
| ayet / hadis / soz | değiştirilmeden kullanılacak Türkçe metin | CSV'deki kaynak | isteğe bağlı dosya adı | isteğe bağlı dosya adı |

- `wallpaper` ve `muzik` boşsa ilgili klasörden rastgele dosya seçilir; mümkün olduğunda aynı dosya art arda kullanılmaz.
- Ayet/hadis/söz metni ve kaynak otomatik olarak üretilmez veya düzeltilmez. Kaynak bilgisinin tek kaynağı içe aktarılan satırdır.
- Toplu üretim sırayla ilerler; bir satır hata alırsa kalan satırlar işlenir.
- `001.mp4`, `001_aciklama.txt` biçiminde çıktı verir. Video başına üç platform metni yazılır.

## Video ve ses akışı

1. Seçilen Edge TTS Türkçe sesiyle MP3 seslendirme önce oluşturulur; WordBoundary ve SentenceBoundary metaverisi istenir ve video yanında `001_kelime-zamanlari.json` biçiminde saklanır. WordBoundary gelmezse cümle metaverisi kullanılır; ikisi de yoksa kelime zamanları karakter uzunluğuna göre tahmin edilir. TTS yerine dosya yüklenirse aynı ses ölçme/render akışı sürer.
2. Ses süresi `ffprobe` ile ölçülür. Video süresi **1 sn giriş + ses süresi + 2 sn çıkış** şeklinde hesaplanır.
3. Metin ve kaynak `@napi-rs/canvas` ile tek şeffaf 1080×1920 PNG katmanına çizilir. Hareketli efektler ayrıca Canvas'la 540×960 çözünürlükte 8 saniyelik, 15 FPS döngü olarak bir kez üretilir; 30 FPS çıktı boyunca FFmpeg tarafından tekrar kullanılır. Böylece 900 kare için Canvas/PNG üretimi yapılmaz. Arka plan görseli sabittir; yavaş zoom, ışık huzmeleri, parçacık ve vinyet uygulanır.
4. FFmpeg H.264/AAC MP4'ü üretir. Seslendirmeye ayarlanabilir `aecho` uygulanır. Kuru ses sinyali sidechain detector olarak kullanılır; seslendirme boyunca ambient müzik otomatik kısılır, sonda fade-out yapılır.
5. Çıktı süresi `ffprobe` ile yeniden doğrulanır ve arayüzde raporlanır.

## Açıklama botu ve gizlilik

- Varsayılan model alanı `gemini-3.8-flash` olarak ayarlanmıştır; 17 Aralık 2026 itibarıyla model adı ve ücretsiz katman bilgisi Google'ın resmi model dokümanında kontrol edilmiştir: [Gemini 3.8 Flash](https://ai.google.dev/gemini-api/docs/models/gemini-3.8-flash). Ücretsiz katman/erişim koşulları değişebilir; güncel koşulları Google dokümanından kontrol edin.
- API anahtarını yalnızca uygulamanın ayarlarına kendiniz girin. Uygulama anahtarı Electron `safeStorage` ile şifreli saklar, arayüze açık değerini geri vermez ve loglamaz. Anahtarı ayarlardan silebilirsiniz. Depolama için platformun güvenli anahtar kasası gerekir.
- Anahtar yoksa veya Gemini isteği başarısız olursa şablon metinleri kullanılır. 429 hatalarında artan bekleme denenir. API yalnızca sosyal medya açıklaması yazar; kaynak veya dini metin üretmek için kullanılmaz.
- Uygulama platformlara otomatik yükleme yapmaz. Yalnızca çıktı klasörünü açar ve Instagram, TikTok veya YouTube Studio sayfalarına kısayol verir.

## Testler

```bash
npm test
```

Örnek render ölçümü (bu geliştirme sandbox'ında CPU ile):

- İlk, her kareyi ayrı Canvas/PNG ile hazırlayan prototip: **30 sn video / 2 dk 04,6 sn** render.
- Efekt katmanını bir kez üretip 8 sn döngüyle kullanan sürüm: **30 sn video / 40,5 sn** render (yaklaşık 3,1 kat hızlanma; yaklaşık 0,74× gerçek zaman).
- Son dosya: H.264, AAC, 1080×1920, 30 FPS; `ffprobe` hedef 30,000 sn ve çıktı 30,000 sn ölçtü; fark **0,000 sn**.
- Sidechain doğrulaması için konuşma yerine geçici 1 kHz test tonu kullanıldı. 1 kHz ölçüm bileşeni çıkarıldığında ambient seviyesinin giriş aralığında yaklaşık −60,53 dBFS, seslendirme aralığında −68,05 dBFS olduğu ölçüldü: yaklaşık **7,52 dB ducking**. Bu ölçüm gerçek bir Edge TTS ses örneğiyle yapılmış değildir.
- Örnek CSV `examples/sample.csv` içindedir. İki özgün wallpaper `assets/wallpapers/` içindedir. Test sırasında üretilen MP4 ve sentetik ambient dosyası depoya eklenmemiştir.

## Geliştirme notu

Uygulama içi metinler, hata mesajları ve kod yorumları Türkçedir. Gemini anahtarı kaynak dosyalara, `.env` dosyasına veya README'ye eklenmez. Örnek wallpaper'lar bu proje için üretilmiş yerel demo varlıklarıdır; müzik ve videolar kullanıcı klasörlerinden sağlanır.
