# Nur Reels Studio 0.1.5

## Başlık ve metin tasarımı

- Ayrı başlık, alt başlık/kaynak ve gövde metin blokları; CSV `baslik` ve `alt_baslik` sütunlarını destekler.
- Başlık ve gövde için farklı OFL fontları ve punto ayarları, isteğe bağlı ince altın çizgi.
- Altı paketlenmiş font: Cormorant Garamond, Playfair Display, EB Garamond, Lora, Amiri ve Marcellus; Türkçe karakter desteği.
- Blokları ayrı seçme, sürükleme, köşelerden yeniden boyutlandırma, ok tuşlarıyla 1 px / Shift+okla 10 px taşıma ve çift tıklayıp metni düzenleme. Yatay/dikey hizalama ve yüzde tabanlı koordinatlar ayarlara kaydedilir.

## Gemini TTS ve ses düzenleme

- Edge-TTS kaldırıldı. Gemini TTS varsayılanı `gemini-3.8-flash-tts`, API `v1beta`, ses `Neno`; model, ses ve üslup ayarlanabilir.
- Gemini API anahtarı TTS ve açıklama üretiminde ortaktır ve Electron `safeStorage` ile şifrelenir.
- WAV/PCM dönüştürme, yeniden denemeler, kota/ağ hata mesajları ve metin + model + ses + stil bazlı önbellek.
- Üretilen veya yüklenen ses için dalga biçimi, sayısal başlangıç/bitiş kırpması, seçim dinleme/döngü, otomatik sessizlik kırpma ve müzik başlangıç zamanı.
- Kuru/eko A/B ve müzikli/ducking önizlemesi; önizleme ve son render aynı FFmpeg filtre grafiğini kullanır.

## Çıktı ve doğrulama

- Her başarılı içerik satırı için yalnızca tek MP4 ve companion SRT üretilir; sessiz/yazısız alternatif yoktur.
- Önceki sabit, rastgele ve CSV wallpaper/müzik seçimleri korunur.
- Yerel Node testleri yüzde bazlı konum, klavye adımları, SRT intro zamanlaması, Gemini istek biçimi, PCM varsayılanı ve ortak FFmpeg filtre grafiğini doğrular.
- Windows CI, kurulum `.exe` dosyasını kurup fontların paketlenmesini, waveform ve eko önizlemesini, trimli ses + müzikli 30 saniyelik MP4 render'ını, companion SRT'yi ve ffprobe ses/video akışlarını denetler.

API anahtarını yalnızca uygulamanın kendi ayarlar alanına girin. Kaynak koduna, depoya, loglara veya bu dosyaya API anahtarı eklemeyin.
