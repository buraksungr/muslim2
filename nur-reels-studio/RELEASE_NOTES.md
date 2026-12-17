# Nur Reels Studio 0.1.2

## Düzeltmeler

- Windows kurulum paketine `ffmpeg.exe` ve `ffprobe.exe` açıkça dahil edilir ve `app.asar.unpacked` altına çıkarılır.
- Uygulama açılışında medya ikililerinin dosya yolları doğrulanır. Eksikler arayüzde tam yoluyla bildirilir ve render düğmeleri devre dışı kalır.
- Edge-TTS bağlantı/üretim hataları, ffprobe ve ffmpeg çalıştırma hatalarından ayrı mesajlarla gösterilir.
- Boş wallpaper veya müzik klasörleri hem önizlemede hem üretim ön kontrolünde açıkça belirtilir; üretim seslendirme başlamadan durur.
- Belgeler altındaki varsayılan wallpaper ve müzik klasörlerine ilk kurulumda iki örnek görsel ve telifsiz, sentetik ambient örneği kopyalanır.
- Windows release akışı installer'ı sessizce kurar, kurulu `.exe` üzerinden gerçek video render eder, ffmpeg/ffprobe dosyalarını ve MP4 süresini doğrular.

## Kullanım ve bilinen sınırlar

- Gemini API anahtarını yalnızca uygulama içindeki **Ayarlar → Gemini API anahtarı** alanına gir; `safeStorage` ile şifreli tutulur. Repoya veya `.env` dosyasına koyma.
- Instagram, TikTok ve YouTube'a otomatik yükleme yoktur; yalnızca yükleme sayfalarına kısayol sağlanır.
- Edge-TTS resmi olmayan bir servistir; erişilebilirliği ve koşulları değişebilir. Ağ erişimi yoksa kendi ses dosyanı yükleyebilirsin.
- Örnek ambient WAV uygulama tarafından sinüs dalgaları ve düşük seviyeli gürültüyle sentetik olarak üretilmiştir; üçüncü taraf müzik kaydı içermez.
- Örnek CSV dini alıntı içermez. Gerçek içerik kullanıcı tarafından sağlanır.
