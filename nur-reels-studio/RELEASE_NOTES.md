# Nur Reels Studio v0.5.0

## Metin okunabilirliği

- Önizleme ve MP4 render aynı 1080×1920 Canvas çizim fonksiyonunu kullanır. Kontur, halo ve yumuşak karartma katmanları bu ortak motor içinde çizilir ve bitmap katmanları önbelleğe alınır.
- Kontur kalınlığı 0–24 px aralığındadır; yuvarlak birleşim/uç ve miter limiti 2 kullanılır. Kontur yolu içe taşmayacak şekilde çizilir.
- Halo 0–60 px blur ve 0–100% yoğunluk aralığında üç yumuşak geçişle oluşturulur.
- Metin arkası karartması 0–80% opacity, 0–120 px pay ve 0–120 px blur seçenekleriyle, keskin dikdörtgen kenar oluşturmayan feather/radial gradyan kullanır.
- Hazır ayarlar: Kapalı; Hafif (3 px kontur, 12 px halo, 15% karartma); Okunaklı (6 px, 24 px, 40%, varsayılan); Güçlü (10 px, 40 px, 60%).
- Metin satır sarmalama ve kenar güvenlik payıyla çizilir; son kelimenin son harfinin kırpılması engellenir.

## Altın çizgi ve metin yerleşimi

- Altın çizgi başlık ya da alt başlık altına konumlandırılabilir; yeri seçili metin bloğunun satır sayısı ve yüksekliğine göre hesaplanır. Uzunluğu ve kalınlığı ayarlanır, rengi başlık rengiyle eşleşir.
- Çizgi, alt başlığın üstüne bindirilmez. Metin çizimi ve PNG kareleri için otomatik regresyon testleri bulunur.

## Diğer iyileştirmeler

- İçerik tablosu alan adları Türkçe büyük/küçük harf ve alternatif kolon adlarına göre normalleştirilir; metin ve kaynak zorunluluğu korunur.
- Önizleme sahnesi, Windows başlık çubuğu, pencere ölçüleri, ses akışı ve yerel yükleyici smoke testleri sürdürülür.
- Gemini anahtarı koda, repoya veya loglara eklenmez; mevcut güvenli ayarlar akışı değişmeden kalır.

## Doğrulama

`npm test` ikon kaynaklarını üretir ve Node.js regresyon testlerini çalıştırır. Windows Actions ayrıca NSIS kurulumunu oluşturur, kurulu uygulamada ses/video üretimini ve arayüz boyutlarını doğrular.

---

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
