# Changelog

All notable changes to **Universal Video Downloader** are documented in this file.

## v1.0.9 — 2026-12-30 (İlk Sürüm / Initial Release)

### Yeni Özellikler / New Features
- **Otomatik Medya Tespiti / Automatic Media Detection:** `MP4`, `WebM`, `Ogg`, `HLS (.m3u8)`, `Audio` (`MP3`, `M4A`, `AAC`, `WAV`, `Opus`) ve deneysel `DASH (.mpd)` tespiti (`webRequest` + DOM taraması).
- **İkili İndirme Seçeneği / Dual Download Modes:** Popup kartında hem yeni sekme açmadan **`Direct Download`** hem de gelişmiş **`Downloader Tab`** (kalite seçimi, paralel segment indirme, AES-128 çözme, `fMP4` `#EXT-X-MAP`, duraklat/devam/iptal).
- **`Referer`/`Origin` Korumalı CDN Desteği:** `declarativeNetRequest` oturum kuralları ile orijinal oynatıcı başlıklarını hem `downloader.html` hem doğrudan indirme isteklerine aktarır (`HTTP 403`/`404` engellerini aşar).
- **Slideshow Studio:** Müzikli resim/slayt paylaşımlarını iki yöntemle videoya çevirir — **Tarayıcıda `.webm` kaydı** (`<canvas>` + `AudioContext` + `MediaRecorder`) veya **`ffmpeg` ile `.mp4` komutu + `make_slideshow.bat` + varlık indirme**.
- **İkon Üzerinde Sayaç (Badge) & `TR / EN` Dil Desteği:** Yakalanan medya sayısı eklenti simgesinde görünür; popup, downloader ve Slideshow Studio arasında `chrome.storage.local` ile kalıcı `TR / EN` geçişi.
- **Taşınabilir Bookmarklet:** Kurulum gerektirmeyen sürükle-bırak bookmarklet ve derleyici betikleri (`bookmarklet/compile.js`, `bookmarklet/inject.js`).

### Hata Düzeltmeleri / Bug Fixes
- MV3 service worker uyku sonrası bellek kaybı `chrome.storage.session` ile giderildi.
- `20 KB` mikro-varlık filtresinin `.m3u8`/`.mpd` manifestlerini ve Facebook/Instagram `bytestart`/`Content-Range` parçalarını elemesi düzeltildi.
- `#EXT-X-KEY` içinde `=`/`, ` içeren imzalı URI ayrıştırması, `METHOD=NONE`, worker kuyruğu sıra kayması ve sonsuz retry döngüsü düzeltildi.
- `bookmarklet_core.js` içindeki eksik `parseHexIV`/`getSequenceIV` tanımlandı ve `compile.js` regex-güvenli minifier ile yeniden yazıldı.
- `content.js` içinde `document_start` `MutationObserver` çökmesi, `blob:` URL sızıntısı ve boş `<iframe>` yanıt yarışı giderildi.
- `slideshow.js` içindeki `make_slideshow.bat` satır kırılması, klasör uyumsuzluğu, yerel dosya uzantısı ayrıştırması ve arka plan sekme donması düzeltildi.
- `manifest.json` üst düzey `icons` (`16/32/48/128`) eklendi.

### İyileştirmeler / Improvements
- Altyazı HLS listeleri (`sublist`/`subtitle`/`caption`/`.vtt`) `Subtitle (HLS)` olarak etiketlenip ana video akışlarının altında listelendi.
- Popup kartlarında HTML escaping (XSS koruması) ve `Audio` kayıtları için önizleme kapatma eklendi.
- Slideshow Studio sıralama butonları `←` / `→` / `✕` olarak netleştirildi ve görsel önbelleği (`cachedPageImages`) ile `<svg><image>` / CSS `background-image` taraması eklendi.
