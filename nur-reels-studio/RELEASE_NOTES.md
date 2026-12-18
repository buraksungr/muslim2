# Nur Reels Studio v0.3.0 (incelemede)

## Pencere ve simge

- Windows başlık çubuğu ve uygulama menüsü yerine koyu temalı özel üst çubuk; küçültme, büyütme/geri alma ve kapatma kontrolleri.
- Pencere boyutu/konumu ve büyütülme durumu saklanır; devam eden render sırasında kapatma onayı istenir. Windows 11 başlık çubuğu yerleşim/snap kontrolleri korunur.
- Özgün kemerli ışık simgesi SVG kaynağından çok boyutlu ICO ve PNG olarak üretilir; uygulama, kurulum/kaldırma, masaüstü ve Başlat menüsü simgelerinde kullanılır.

## Metin, seçim ve kılavuzlar

- Başlık, alt başlık/kaynak ve metin katmanları satır başına düzenlenebilir; her birinin fontu, puntosu, rengi, görünürlüğü ve hizalaması bağımsızdır. CSV başlığı desteklenir; yoksa başlık kaynak alanından türetilir.
- Önizlemede sürükleme, boyutlandırma, ok tuşları ve çift tıklayarak metin düzenleme; akıllı kenar/merkez hizalama, yapışma ve eşit aralık göstergeleri bulunur. Alt tuşu yapışmayı geçici kapatır; kılavuzlar render görüntüsüne çizilmez.

## Ses ve hareket

- Dalga biçimi normalize edilir; zaman cetveli, senkron başlangıç/bitiş tutamaçları ve sayı alanları, oynatma imleci, seçimi dinleme/döngü ve sessizliği kırpma bulunur.
- Ses yalnızca kullanıcının Ayarlar'a girdiği Gemini anahtarıyla üretilir; kendi ses dosyanı yükleme seçeneği korunur. Eko/kuru A/B ve isteğe bağlı müzikli önizleme, render ile aynı FFmpeg filtre grafiğini kullanır.
- Giriş/ses gecikmesi 0–0,5 sn arasında ayarlanabilir (varsayılan 0,25 sn); kuyruk 0,75 sn'dir. 7 sn'lik ses seçimi yaklaşık 8 sn'lik MP4 üretir.
- Ken Burns zoom ve parçacıklar Canvas'ta kare kare çizilir; sabit seed, güvenli metin bölgeleri ve Sakin/Orta/Belirgin hazır ayarları desteklenir. FFmpeg `zoompan` kullanılmaz.
- Her başarılı içerik satırı için tek sesli MP4 ve eşlik eden SRT üretilir. İçerik metni/kaynağı CSV'den gelir; uygulama dini metin veya kaynak uydurmaz.

## Doğrulama

- Bu PR'da Windows CI kurulum dosyasını derleyip Actions artifact olarak yükleyecek; test sonuçları PR'da güncellenecek.
- Yerel testler, ikon boyutları, pencere durumu, akıllı kılavuz yapışması, metin katmanları, ses kırpma/filtreleri ve motion davranışını kapsar.
- Manuel Windows pencere etkileşimi ve canlı Gemini TTS çağrısı ayrıca doğrulanmadıysa PR test raporunda açıkça belirtilecektir.

> Güvenlik: API anahtarını yalnızca uygulamanın kendi Ayarlar alanına girin. Kaynak koduna, repoya veya loglara API anahtarı eklemeyin.
