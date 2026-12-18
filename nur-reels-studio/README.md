# Nur Reels Studio

Türkçe ayet, hadis ve söz kayıtlarını CSV/XLSX dosyasından alıp 9:16 sosyal medya videosuna dönüştüren Electron masaüstü uygulaması. Açıklama metinleri Instagram, TikTok ve YouTube Shorts için hazırlanır; otomatik paylaşım yapılmaz.

> **v0.5.0:** metin okunabilirliği ve altın çizgi kontrolleri geliştirildi; önizleme ve dışa aktarma aynı metin çizim motorunu kullanır. Yumuşak arka plan, kalın kontur ve halo için Hafif/Okunaklı/Güçlü ayarları vardır; metin taşması ve satır sonu kırpılması iyileştirildi. Ayrıntılar için [`RELEASE_NOTES.md`](RELEASE_NOTES.md).

> **Demo içeriği uyarısı:** `examples/sample.csv` içindeki satır yalnızca uygulama akışını sınamak içindir; dini bir alıntı değildir. Repoda üretilmiş video bulunmaz. Uygulama, ayarlardaki ortak Gemini anahtarıyla Gemini TTS seslendirmesi üretebilir veya kullanıcının kendi ses dosyasını kullanabilir.

## Gereksinimler

- Node.js 22 veya uyumlu güncel LTS
- Windows 10/11 (uygulama ve `.exe` hedefi)
- Gemini TTS ve açıklama üretimi için internet bağlantısı
- `npm install`, Electron ile `ffmpeg-static` / `ffprobe-static` ikililerini kurar. Ayrı bir FFmpeg kurulumu gerekmez.

## Kurulum ve çalıştırma

```bash
npm install
npm start
```

İlk açılışta örnek CSV için `examples/sample.csv` dosyasını seçin. Uygulama Windows Belgeler klasöründe `Nur Reels Studio\\wallpapers`, `Nur Reels Studio\\music` ve `Nur Reels Studio\\output` klasörlerini hazırlar. Örnek wallpaper görselleri ve telifsiz, sentetik ambient ses dosyası ilk kurulumda ilgili klasörlere kopyalanır; klasörleri Ayarlar'dan değiştirebilirsin. Kendi ses dosyanı yüklediğinde TTS adımı atlanır. Başlık ve metin bloklarını önizlemede seçip taşıyabilir, yeniden boyutlandırabilir, ok tuşlarıyla konumlandırabilir ve çift tıklayarak düzenleyebilirsin.

Wallpaper veya müzik klasörü boşsa, önizlemede ilgili klasör uyarısı görünür ve tıklayarak klasör seçebilirsin. Kurulum `.exe` dosyası release sürecinde sessiz kurulumla test edilir ve kurulu uygulamayla gerçek bir MP4 üretilip doğrulanır.

## Windows `.exe` paketleme

Windows makinesinde proje klasöründe:

```bash
npm install
npm run dist
```

NSIS kurulum dosyası `release/` dizinine yazılır. Kurulum yeri seçilebilir; masaüstü ve Başlat menüsü kısayolları oluşturulur. Uygulama/kurulum simgeleri `assets/nur-reels-icon.svg` kaynağından `npm run icons` ile üretilir (`build/icon.ico`, 16/32/256 px PNG örnekleri). FFmpeg/ffprobe ve Canvas'ın yerel ikilileri paket dışı (asar-unpacked) tutulur. Electron ve FFmpeg ikililerinin indirilmesi nedeniyle ilk kurulum/paketleme internet gerektirir.

## İçerik dosyası biçimi

İlk sayfa/sekme veya CSV başlık satırı şu sütunları içermelidir:

| tur | metin_tr | kaynak | baslik (isteğe bağlı) | alt_baslik (isteğe bağlı) | wallpaper | muzik |
|---|---|---|---|---|---|---|
| ayet / hadis / soz | değiştirilmeden kullanılacak Türkçe metin | CSV'deki kaynak | video başlığı | başlık altı kaynak/alt başlık | isteğe bağlı dosya adı | isteğe bağlı dosya adı |

- Wallpaper ve müzik için sabit, rastgele veya CSV sütunundan seçim yapılabilir; mevcut seçim modu korunur. Boş `wallpaper` / `muzik` alanları genel seçime bırakılır.
- Ayet/hadis/söz metni ve kaynak otomatik olarak üretilmez veya düzeltilmez. Kaynak bilgisinin tek kaynağı içe aktarılan satırdır.
- Toplu üretim sırayla ilerler; bir satır hata alırsa kalan satırlar işlenir.
- Her başarılı satır için yalnızca `001.mp4` ve companion `001.srt` oluşturulur; sessiz veya yazısız alternatifler üretilmez. Sosyal medya açıklamaları arayüzden ayrıca oluşturulur.

## Video ve ses akışı

1. Gemini TTS varsayılan olarak `gemini-3.8-flash-tts`, API `v1beta` ve `Neno` sesini kullanır; model ve ses adı ayarlardan değiştirilebilir. Transcript aynen gönderilir. Ham PCM gerekiyorsa FFmpeg ile 24 kHz / 16-bit WAV'a dönüştürülür. Metin, ses ve stil talimatlarına göre üretilen ses önbelleğe alınır.
2. Yüklenen veya üretilen sesin tepe değerine göre normalize edilen dalga biçiminde seçim yapılır; başlangıç/bitiş saniyeleri, tutamaçlar ve oynatma imleci eşzamanlıdır. Aralık dinlenebilir, döngüye alınabilir ve sessiz baş/son otomatik kırpılabilir. Video süresi **müzik girişi (0–4 sn) + sakin ses/altyazı girişi (0–0,5 sn, varsayılan 0,25) + seçilen ses + müzik kuyruğu (0–15 sn, varsayılan 3)** olarak hesaplanır. Müzik offset'i korunur; fade-out (0–6 sn, varsayılan 2) ve müzik seviyesi ayarlanabilir.
3. Başlık, alt başlık/kaynak ve gövde metni farklı boyut ve fontlarla çizilir. Altı OFL font pakete dahildir. Yüzde tabanlı blok koordinatları önizleme ve 1080×1920 render arasında ortaktır; başlık altına isteğe bağlı ince altın çizgi eklenebilir.
4. Metin `@napi-rs/canvas` ile şeffaf 1080×1920 PNG katmanına çizilir. Hareketli efektler 540×960 çözünürlükte 8 saniyelik, 15 FPS döngü olarak bir kez üretilir ve FFmpeg tarafından 30 FPS çıktı boyunca tekrar kullanılır.
5. FFmpeg tek H.264/AAC MP4 üretir; ayarlanabilir `aecho` ve sidechain ile müzik ducking uygulanır. Önizleme ve final render aynı FFmpeg filtre grafiğini kullanır. Her MP4'e zamanlanmış companion `.srt` yazılır; çıktı süresi `ffprobe` ile doğrulanır.

## Açıklama botu ve gizlilik

- Varsayılan model alanı `gemini-3.8-flash` olarak ayarlanmıştır; 17 Aralık 2026 itibarıyla model adı ve ücretsiz katman bilgisi Google'ın resmi model dokümanında kontrol edilmiştir: [Gemini 3.8 Flash](https://ai.google.dev/gemini-api/docs/models/gemini-3.8-flash). Ücretsiz katman/erişim koşulları değişebilir; güncel koşulları Google dokümanından kontrol edin.
- API anahtarını yalnızca uygulamanın ayarlarına kendiniz girin. Uygulama anahtarı Electron `safeStorage` ile şifreli saklar, arayüze açık değerini geri vermez ve loglamaz. Anahtarı ayarlardan silebilirsiniz. Depolama için platformun güvenli anahtar kasası gerekir.
- Aynı şifreli anahtar Gemini TTS ve sosyal medya açıklama üretiminde kullanılır. Açıklama isteğinde anahtar yoksa veya istek başarısız olursa şablon metinleri kullanılır. 429 yanıtlarında model, kota türü ve bekleme süresi Türkçe gösterilir; dakikalık kota için geri sayımlı en fazla üç otomatik deneme yapılır, günlük kotada yarın/alternatif model/anahtar yönlendirmesi verilir. API anahtarı veya parçası hata ve loglara yazılmaz. Gemini açıklama üretiminde kaynak veya dini metin oluşturmaz.
- Uygulama platformlara otomatik yükleme yapmaz. Yalnızca çıktı klasörünü açar ve Instagram, TikTok veya YouTube Studio sayfalarına kısayol verir.

## Testler

```bash
npm test
```

Örnek render ölçümü (bu geliştirme sandbox'ında CPU ile):

- İlk, her kareyi ayrı Canvas/PNG ile hazırlayan prototip: **30 sn video / 2 dk 04,6 sn** render.
- Efekt katmanını bir kez üretip 8 sn döngüyle kullanan sürüm: **30 sn video / 40,5 sn** render (yaklaşık 3,1 kat hızlanma; yaklaşık 0,74× gerçek zaman).
- Son dosya: H.264, AAC, 1080×1920, 30 FPS; `ffprobe` hedef 30,000 sn ve çıktı 30,000 sn ölçtü; fark **0,000 sn**.
- Sidechain doğrulaması için konuşma yerine test tonu kullanılır; gerçek seslendirme düzeyi ve üslubu kullanılan Gemini TTS ayarlarına bağlıdır.
- Örnek CSV `examples/sample.csv` içindedir. İki özgün wallpaper `assets/wallpapers/` içindedir. Test sırasında üretilen MP4 ve sentetik ambient dosyası depoya eklenmemiştir.

## Geliştirme notu

Uygulama içi metinler, hata mesajları ve kod yorumları Türkçedir. Gemini anahtarı kaynak dosyalara, `.env` dosyasına veya README'ye eklenmez. Örnek wallpaper'lar bu proje için üretilmiş yerel demo varlıklarıdır; müzik ve videolar kullanıcı klasörlerinden sağlanır.
