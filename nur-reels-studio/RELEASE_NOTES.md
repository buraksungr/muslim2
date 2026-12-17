# Nur Reels Studio 0.1.0

İlk önizleme sürümü. CSV/XLSX kayıtlarından dikey sosyal medya videosu ve üç platform için açıklama hazırlamak üzere geliştirilmiştir.

## Özellikler

- CSV ve XLSX içerik listesinden `ayet`, `hadis` veya `soz` satırlarını sırayla işleme.
- Türkçe Edge-TTS ses seçimi veya kendi ses dosyanı yükleme; kelime/cümle zamanlaması ve karakter oranı yedeği.
- 9:16, 1080×1920, 30 FPS MP4; H.264 video ve AAC ses.
- Canvas metin/efekt katmanı, yavaş zoom, ışık huzmeleri, parçacıklar ve vinyet.
- Ayarlanabilir eko, müzik seviyesi ve seslendirme sırasında otomatik müzik ducking'i.
- Gemini destekli Instagram, TikTok ve YouTube Shorts açıklamaları; API anahtarı yoksa şablon yedeği.
- Toplu render kuyruğu, ilerleme göstergesi ve `ffprobe` süre doğrulaması.

## Kurulum ve kullanım

1. Windows kurulum dosyasını indirip çalıştır.
2. Uygulamada CSV/XLSX içerik dosyanı seç.
3. Wallpaper, müzik ve çıktı klasörlerini ayarla; istersen kendi ses dosyanı yükle.
4. Gemini API anahtarını yalnızca uygulama içindeki **Ayarlar → Gemini API anahtarı** alanına girip kaydet. Anahtar `safeStorage` ile şifreli tutulur; repoya veya `.env` dosyasına koyma.
5. Seçili videoyu veya listedeki tüm videoları üret.

## Bilinen sınırlar

- Instagram, TikTok ve YouTube'a otomatik yükleme yoktur. Uygulama yalnızca çıktı dosyalarını hazırlar ve yükleme sayfalarına kısayol verir.
- Edge-TTS resmi olmayan bir servistir; kullanılabilirliği veya koşulları değişebilir. Ağ erişimi yoksa kendi ses dosyanı yükleyebilirsin.
- Gemini ücretsiz katman limitleri Google tarafından değiştirilebilir. İstek sınırı/ağ hatalarında şablon açıklaması kullanılır.
- Örnek CSV dini alıntı içermez; gerçek içerikler kullanıcı tarafından sağlanmalıdır. Depoda video veya müzik dosyası dağıtılmaz.
