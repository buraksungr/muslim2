# Nur Reels Studio v0.4.1

## Önizleme sahnesi düzeltmesi

- 9:16 önizleme sahnesi artık grid alanının gerçek ölçülerini `ResizeObserver` ile okuyup alana sığan en büyük dikdörtgen olarak boyutlanır; CSS `aspect-ratio`/yüzde yükseklik döngüsünün sahneyi sıfıra indirmesi önlenir.
- Metin ve hareket Canvas'larının arka tamponları sahne boyutu ve ekran yoğunluğuna göre güncellenir. Sahne görünür olduğunda çizim yeniden yapılır; boyut geçersiz veya sıfırken çizim atlanır.
- Metin taşıma, boyutlandırma ve akıllı kılavuz etkileşimi 1080×1920 mantıksal koordinat sistemine ölçeklenir.
- Açıklama çekmecesi, sağ panel akordeonları, pencere boyutları ve büyütülmüş pencere sonrası 9:16 önizleme doğrulanır.

## v0.4.0 özellikleri korunuyor

- Windows yerel başlık çubuğu kaplama düğmeleri ve çift tıklamayla büyütme/geri alma.
- Başlık, alt başlık ve metin için bağımsız kontur, halo/gölge ve yumuşak karartma ayarları; Kapalı, Hafif, Okunaklı ve Güçlü hazır ayarları.
- Müzik girişi, ses sonrası kuyruk ve fade-out zamanlaması; offset, kısa müziğin crossfade döngüsü ve konuşma sırasında sidechain ducking.
- Gemini 429 kota açıklaması ve sınırlı otomatik yeniden deneme; API anahtarının hata veya loglara yazılmaması.
- Her içerik satırı için tek sesli, müzikli, ekranda metin ve gömülü altyazı içeren MP4 ile companion SRT. Sessiz veya yazısız alternatif üretilmez.

## Doğrulama

Windows Actions smoke testi 1100×700, 1343×895, 1920×1080 ve büyütülmüş pencere durumunda sahnenin her iki kenarının 200 px üzerinde olduğunu ve 9:16 oranının 1 px içinde kaldığını denetler. Aynı kontroller açıklama çekmecesi açma/kapama ve metin ayar akordeonunu daraltma/açma sonrasında da yapılır. Boyut ekran görüntüleri Actions artifact'ine eklenir.

Metin/kaynak CSV'den gelir; uygulama ayet, hadis veya kaynak uydurmaz. Gemini anahtarını yalnızca uygulamanın kendi Ayarlar alanına girin; repoya veya loglara eklemeyin.
