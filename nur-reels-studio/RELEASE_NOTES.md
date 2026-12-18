# Nur Reels Studio 0.2.0 (in review)

## Editor and motion updates

- Separate per-row title, subtitle/source, and body text editors; CSV `baslik`/`başlık` fields take precedence, otherwise title is derived from the first source segment before a comma. CSV text and source remain unchanged.
- Independent font, size, color, HEX, visibility, and optional single-word emphasis settings; live preview and Canvas render use the shared text renderer. Existing drag, resize, and alignment layout remains percentage-based.
- Seeded, smooth Canvas-per-frame Ken Burns zoom and configurable SVG-path particles are added without FFmpeg `zoompan`; existing light effects remain.

## Audio updates

- Audio selection has waveform range drag, per-row saved trims, silence-edge trimming, playback cursor, playback/stop and selected-range dry/wet preview.
- Render and audio preview share the FFmpeg audio filter graph for echo/reverb, fades, music level, and voice-triggered music ducking. The configurable quiet intro/speech delay defaults to 0.25 seconds and is clamped to 0–0.5 seconds; text and SRT start at the same offset. With the existing 0.75-second tail, a 7-second voice selection produces an 8-second target output.
- Render probes audio/video duration and records render/CPU timing. Each successful row remains one voiced MP4 plus one companion SRT; no silent or subtitle-free alternatives are generated.

## Verification

- Local `npm test`: 29/29 passed; syntax checks and `git diff --check` passed. Tests cover per-layer font size/color/visibility, CSV title derivation, seeded particles, SVG safety, smooth zoom, SRT timing, and shared filters.
- Local FFmpeg/ffprobe integration: a synthetic 37-second voice trimmed from 5–12 seconds rendered 7.00 seconds of voice. ffprobe reported an 8.024-second MP4 container, 8.000-second video stream, and 8.000-second AAC stream. This is the requested 7-second selection plus 0.25-second intro and 0.75-second tail. Echo/music preview previously probed to 8.000 seconds.
- Motion-on/off MP4 samples and frame-difference checks are saved under ignored `.tmp/test-results/`. Five adjacent 30 fps frame pairs had mean RGB absolute differences from 0.5105 to 0.5195 (stable; no alternating large jumps). Motion-on render was 11.64 s wall / 11.27 s CPU; motion-off 12.27 s wall / 11.81 s CPU on this sandbox.
- Windows installed-app validation remains pending for the latest commit; live Gemini and manual GUI interaction were not tested.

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
