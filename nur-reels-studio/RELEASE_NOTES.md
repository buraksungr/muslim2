# Nur Reels Studio 0.1.1

Önizleme punto ve wallpaper yolu sorunlarını gideren bakım sürümü.

## Yenilikler ve düzeltmeler

- Punto, yazı tipi ve renk ayarı değişince önizleme anında güncellenir; render aynı punto değerini kullanır.
- 32–100 punto aralığı desteklenir; uzun metinler güvenli alana sığacak biçimde küçültülür.
- Varsayılan wallpaper klasörü `Belgeler\Nur Reels Studio\wallpapers` oldu. Yeni klasöre uygulamadaki örnek wallpaper'lar kopyalanır.
- Seçili satırın önizlemede seçilen wallpaper'ı render sırasında da kullanılır.
- Görsel eksik, bozuk veya klasör boşsa önizleme içinde **“Wallpaper bulunamadı, klasör seç”** uyarısı gösterilir.

## Kullanım ve bilinen sınırlar

- Gemini API anahtarını yalnızca uygulama içindeki **Ayarlar → Gemini API anahtarı** alanına gir; `safeStorage` ile şifreli tutulur. Repoya veya `.env` dosyasına koyma.
- Instagram, TikTok ve YouTube'a otomatik yükleme yoktur; yalnızca yükleme sayfalarına kısayol sağlanır.
- Edge-TTS resmi olmayan bir servistir; erişilebilirliği ve koşulları değişebilir. Ağ erişimi yoksa kendi ses dosyanı yükleyebilirsin.
- Örnek CSV dini alıntı içermez. Gerçek içerik, wallpaper ve müzik dosyaları kullanıcı tarafından sağlanır.
