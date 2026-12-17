# Nur Reels Studio 0.1.4

## Medya seçimi ve önizleme

- Ayarlar → Görünüm bölümüne küçük görsel önizlemeli wallpaper galerisi eklendi. Sabit (seçilen görsel), Rastgele ve CSV sütununa göre modları kalıcı olarak kaydedilir.
- Müzik galerisi dosya adını ve süresini gösterir, dinleme/durdurma düğmesi sunar. Sabit, Rastgele, CSV'ye göre ve Müziksiz modları desteklenir.
- CSV satırındaki `wallpaper` ve `muzik` değerleri genel seçime önceliklidir; alan boşsa seçilen genel mod uygulanır. Toplu üretimde sabit mod satırlar arasında aynı medyayı kullanır.
- Görsel ve ses dosyaları uzantı yerine magic bytes ile tanınır. Desteklenen içerikler: JPEG/JFIF, PNG, WebP, AVIF, MP3, M4A, WAV, OGG ve FLAC.
- Medya klasörlerinde bulunan ve elenen dosya adetleri gösterilir; tanınmayan dosyalar dosya adı ve elenme nedeni ile listelenir. Türkçe karakterli ve boşluk içeren dosya adları desteklenir.
- Wallpaper önizlemesi medya yüklenene kadar gizlenir; boş kaynak veya kırık görsel simgesi gösterilmez.

## Testler ve kullanım

- Yerel Node testleri medya imza tanıma, Türkçe/JFIF seçimi, klasör kataloğu, sentetik örnek ses süresi ve sabit/rastgele/CSV/müziksiz seçim davranışlarını kapsar.
- Windows release akışı kurulu `.exe` üzerinde Türkçe isimli `.jpg` ve `.jfif` dosyalarıyla sabit, rastgele ve CSV seçimini doğrular. İlk render süresini ölçer ve 30 saniyelik hedef videonun ffprobe ile doğrulanmasını sağlar.
- Gemini API anahtarını yalnızca uygulama içindeki **Ayarlar → Gemini API anahtarı** alanına gir; `safeStorage` ile şifreli tutulur. Repoya veya `.env` dosyasına koyma.
- Otomatik sosyal medya yüklemesi yoktur. Dini içerik ve kaynak, kullanıcı CSV'sinden aynen alınır; Gemini yalnızca sosyal medya açıklaması yazar.
- Edge-TTS resmi olmayan bir servistir; erişilebilirliği ve koşulları değişebilir. Ağ erişimi yoksa kendi ses dosyanı yükleyebilirsin.
