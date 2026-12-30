<div align="center">
  <img src="https://raw.githubusercontent.com/edizdar/universal-video-downloader/main/logo.png" alt="Universal Video Downloader Logo" width="110" />
  <h1>Universal Video Downloader</h1>
  <p>
    <strong>Chrome Manifest V3 video &amp; HLS (.m3u8) downloader extension, bookmarklet, and music slideshow creator (TR / EN)</strong>
  </p>
  <p>
    <a href="https://github.com/edizdar/universal-video-downloader/releases/tag/v1.0.9"><img src="https://img.shields.io/badge/version-v1.0.9-06b6d4?style=flat-square" alt="Version v1.0.9" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-10b981?style=flat-square" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Chrome-Manifest%20V3-8b5cf6?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome Manifest V3" />
    <img src="https://img.shields.io/badge/languages-TR%20%7C%20EN-f59e0b?style=flat-square" alt="Languages TR | EN" />
  </p>
  <p>
    <a href="https://github.com/edizdar/universal-video-downloader/wiki">📚 Wiki</a> &bull;
    <a href="#-türkçe">Türkçe</a> &bull;
    <a href="#-english">English</a> &bull;
    <a href="CHANGELOG.md">Changelog</a> &bull;
    <a href="https://www.eroldizdar.tr">eroldizdar.tr</a>
  </p>
</div>

---

## 📸 Ekran Görüntüleri / Screenshots

<p align="center">
  <img src="https://raw.githubusercontent.com/edizdar/universal-video-downloader/main/screenshots/popup.png" alt="Popup UI" width="30%" />
  <img src="https://raw.githubusercontent.com/edizdar/universal-video-downloader/main/screenshots/downloader.png" alt="Downloader Dashboard" width="34%" />
  <img src="https://raw.githubusercontent.com/edizdar/universal-video-downloader/main/screenshots/slideshow.png" alt="Slideshow Studio" width="34%" />
</p>

---

## 🇹🇷 Türkçe

**Universal Video Downloader**, tarayıcıda oynattığınız doğrudan **MP4 / WebM / Ogg** videolarını, **HLS (`.m3u8`)** akışlarını, **ses dosyalarını** ve **müzikli resim/slayt paylaşımlarını** kolayca yakalayıp indirmenizi sağlayan açık kaynaklı bir **Chrome Manifest V3 eklentisi ve bookmarklet** aracıdır.

### Öne Çıkan Özellikler
- **Otomatik Medya Algılama:** `MP4`, `WebM`, `Ogg`, `HLS (.m3u8)` ve `Audio` (`MP3`, `M4A`, `AAC`, `WAV`, `Opus`) akışlarını ağ başlıkları ve DOM üzerinden yakalar; eklenti simgesinde anlık sayaç (badge) gösterir.
- **İkili İndirme Modu:** Her kartta iki seçenek bulunur:
  - **`Direct Download`:** Yeni sekme açmadan tek tıkla doğrudan indirir.
  - **`Downloader Tab`:** HLS kalite seçimi, paralel segment indirme, AES-128 şifre çözme, `fMP4` (`#EXT-X-MAP`) birleştirme ve duraklat/devam/iptal kontrolleri sunar.
- **`Referer` / `Origin` Korumalı CDN Desteği:** `declarativeNetRequest` oturum kurallarıyla orijinal oynatıcı başlıklarını aktararak korumalı video kaynaklarındaki `HTTP 403/404` hatalarını aşar.
- **Altyazı Ayrıştırma:** Altyazı HLS listeleri (`sublist`/`subtitle`/`caption`/`.vtt`) `Subtitle (HLS)` olarak etiketlenir ve ana video akışlarının altında listelenir.
- **Slideshow Studio (Müzikli Resim → Video):**
  - Sayfadaki `<img>`, `<svg><image>`, `data-src`/`srcset` ve CSS `background-image` görsellerini gezdikçe önbellekte biriktirir.
  - **2 çıktı yöntemi** sunar (açılır menüden seçilebilir):
    1. **Tarayıcıda Kaydet (`.webm`):** `<canvas>` + `AudioContext` + `MediaRecorder` ile ek program olmadan video oluşturur (`9:16` / `16:9` / `1:1`, Fade geçiş).
    2. **`ffmpeg` ile `.mp4`:** Hazır `ffmpeg` komutu, `slides.txt`, `make_slideshow.bat` ve tüm görsellerin/sesin tek klasöre indirilmesi.
- **Çift Dilli Arayüz (`TR / EN`):** Tüm ekranlarda tek tıkla dil geçişi ve kalıcı tercih.
- **Bookmarklet Sürümü:** Kurulum yapmadan yer imleri çubuğundan çalıştırılabilen tek dosyalık sürüm.

### Kurulum (Chrome / Edge / Brave)
1. [Releases](https://github.com/edizdar/universal-video-downloader/releases/tag/v1.0.9) sayfasından `Universal-Video-Downloader-v1.0.9-chrome-extension.zip` dosyasını indirip bir klasöre çıkartın (veya depoyu klonlayın).
2. Tarayıcıda **`chrome://extensions/`** (Edge için `edge://extensions/`) adresini açın.
3. Sağ üstten **Geliştirici modu (Developer mode)** anahtarını açın.
4. **Paketlenmemiş öğe yükle (Load unpacked)** butonuna tıklayıp `extension/` klasörünü seçin.
5. Eklentiyi araç çubuğuna sabitleyin.

### Hızlı Kullanım
1. Video veya müzikli slayt içeren sayfayı açıp oynatmayı başlatın.
2. Eklenti simgesinde tespit edilen medya sayısı görünür; simgeye tıklayın.
3. **MP4/WebM/Ses** için `Direct Download`, **HLS (`.m3u8`)** için `Downloader Tab` seçin.
4. Müzikli resimleri video yapmak için üst bardan **`Slayt`** (`Slideshow Studio`) butonuna tıklayın.

Detaylı rehber için: [GitHub Wiki — Kullanım Rehberi (TR)](https://github.com/edizdar/universal-video-downloader/wiki/Kullanim-Rehberi-TR)

---

## 🇬🇧 English

**Universal Video Downloader** is an open-source **Chrome Manifest V3 extension and bookmarklet** for detecting and downloading direct **MP4 / WebM / Ogg** videos, **HLS (`.m3u8`)** streams, **audio tracks**, and creating **music + image slideshow videos**.

### Key Features
- **Automatic Media Detection:** Captures `MP4`, `WebM`, `Ogg`, `HLS (.m3u8)`, and `Audio` (`MP3`, `M4A`, `AAC`, `WAV`, `Opus`) via `webRequest` headers and DOM scanning, with a live toolbar badge counter.
- **Dual Download Modes:** Every item offers both **`Direct Download`** (instant save without opening a new tab) and **`Downloader Tab`** (quality selector, concurrent HLS segments, AES-128 decryption, `fMP4` `#EXT-X-MAP`, pause/resume/cancel).
- **`Referer` / `Origin` Preservation:** Replays original player headers via `declarativeNetRequest` session rules to bypass hotlink `HTTP 403/404` blocks on protected CDNs.
- **Subtitle Filtering:** Marks subtitle HLS playlists as `Subtitle (HLS)` and sorts main video streams above them.
- **Slideshow Studio (Images + Music → Video):**
  - Collects and caches `<img>`, `<svg><image>`, `data-src`/`srcset`, and CSS `background-image` assets.
  - **Two export methods** in a dropdown:
    1. **Record in Browser (`.webm`):** Built-in `<canvas>` + `AudioContext` + `MediaRecorder` (`9:16` / `16:9` / `1:1`, optional fade).
    2. **`ffmpeg` to `.mp4`:** Generates ready-to-run `ffmpeg` command, `slides.txt`, `make_slideshow.bat`, and downloads all assets into one folder.
- **Bilingual UI (`TR / EN`):** Instant language toggle across Popup, Downloader, and Slideshow Studio.
- **Zero-Install Bookmarklet:** Self-contained bookmarklet with regex-safe minifier (`bookmarklet/compile.js`).

### Installation (Chrome / Edge / Brave)
1. Download and extract `Universal-Video-Downloader-v1.0.9-chrome-extension.zip` from [Releases](https://github.com/edizdar/universal-video-downloader/releases/tag/v1.0.9) (or clone this repository).
2. Open **`chrome://extensions/`** (or `edge://extensions/`).
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the `extension/` folder.
5. Pin **Universal Video Downloader** to your toolbar.

For full documentation, visit the [GitHub Wiki — User Guide (EN)](https://github.com/edizdar/universal-video-downloader/wiki/User-Guide-EN).

---

## ⚠️ DRM & Scope Notice
DRM-protected platforms (such as Netflix, Amazon Prime Video, Disney+) use hardware-backed CDM encryption and cannot be downloaded. Use this tool only for content you have permission to save for personal use.

## 🛠️ Developer
- **Erol Dizdar** — [https://www.eroldizdar.tr](https://www.eroldizdar.tr) &bull; [github.com/edizdar](https://github.com/edizdar)
- Licensed under the [MIT License](LICENSE).
