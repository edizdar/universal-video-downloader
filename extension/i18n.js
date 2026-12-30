// Universal Video Downloader - Shared TR/EN i18n helper
(function () {
  const STORAGE_KEY = 'uvd_lang';
  const defaultLang = (typeof navigator !== 'undefined' && (navigator.language || '').toLowerCase().startsWith('tr')) ? 'tr' : 'en';
  let currentLang = defaultLang;

  const DICT = {
    tr: {
      // Popup
      slideshowBtn: '🎞️ Slayt',
      slideshowTitle: 'Müzikli resim / slayt video oluştur',
      clearAll: 'Temizle',
      emptyState: 'Bu sayfada henüz video algılanmadı.<br>Algılamayı tetiklemek için videoyu oynat.',
      previewHover: 'Önizleme',
      nowPlaying: '🔴 Oynatılıyor',
      downloaderTab: '📥 İndirici Sekme',
      directShort: '⚡ Direkt',
      directDownload: '⚡ Direkt İndir',
      tabShort: '🪟 Sekme',
      starting: '⏳ Başlıyor...',
      started: '✅ Başladı!',
      failedTryTab: '⚠️ Hata (Sekme Dene)',
      instructionsLink: 'Kullanım Rehberi',
      // Downloader
      dlFormatLabel: 'Format Türü',
      dlStatusLabel: 'Durum',
      dlPending: 'Analiz Bekliyor',
      dlIdle: 'Hazır',
      dlSelectRes: 'Çözünürlük Seç',
      dlStartBtn: '🚀 İndirmeyi Başlat',
      dlPauseBtn: '⏸️ Duraklat',
      dlResumeBtn: '▶️ Devam Et',
      dlCancelBtn: '⏹️ İptal',
      dlSuccess: 'İndirme tamamlandı! Dosya İndirilenler klasörüne kaydedildi.',
      dlConsoleTitle: 'Konsol Çıktısı',
      dlLoaded: 'Sistem yüklendi. Video analizi için hazır.',
      // Slideshow
      ssSubtitle: 'Müzikli resim / slayt paylaşımlarını .webm (tarayıcıda) veya .mp4 (ffmpeg) olarak video yap',
      ssRescan: '🔄 Sayfayı Yeniden Tara',
      ssImagesHeader: '1. Görseller',
      ssSelectedWord: 'seçili',
      ssSelectAll: 'Tümünü Seç',
      ssClear: 'Temizle',
      ssAddFiles: '➕ Dosya Ekle',
      ssHint: 'Görsele tıkla: seç/kaldır • ← / →: slayt sırasını değiştir • ✕: listeden sil',
      ssSection2: '2. Müzik / Ses ve Çıktı Seçenekleri',
      ssAudioLabel: 'Yakalanan Ses Akışı',
      ssNoAudioOpt: '(Ses yok — sessiz slayt)',
      ssLocalAudioLabel: 'veya Bilgisayardan Ses Seç (.mp3 / .m4a / .wav / .ogg)',
      ssOutputModeLabel: 'Çıktı Yöntemi',
      ssModeWebm: '🎬 Tarayıcıda Kaydet (.webm — Ek program gerekmez)',
      ssModeFfmpeg: '⚡ ffmpeg ile .mp4 (Hızlı .mp4 + .bat betiği + dosya indirme)',
      ssDurationLabel: 'Resim Süresi (sn)',
      ssAspectLabel: 'En-Boy Oranı',
      ssTitleLabel: 'Çıktı Dosya Adı',
      ssTransitionLabel: 'Geçiş Efekti (.webm)',
      ssTransFade: 'Yumuşak Geçiş (Fade)',
      ssTransNone: 'Geçiş Yok (Keskin)',
      ssRenderBtn: '🎬 Tarayıcıda Kaydet (.webm)',
      ssDlAssetsBtn: '📥 Resimleri + Sesi İndir',
      ssDlBatBtn: '📄 .bat Betiği İndir',
      ssCopyCmdBtn: '📋 Komutu Kopyala'
    },
    en: {
      // Popup
      slideshowBtn: '🎞️ Slides',
      slideshowTitle: 'Create music/image slideshow video',
      clearAll: 'Clear All',
      emptyState: 'No videos detected on this page yet.<br>Try playing the video to trigger detection.',
      previewHover: 'Preview (Hover)',
      nowPlaying: '🔴 Now Playing',
      downloaderTab: '📥 Downloader Tab',
      directShort: '⚡ Direct',
      directDownload: '⚡ Direct Download',
      tabShort: '🪟 Tab',
      starting: '⏳ Starting...',
      started: '✅ Started!',
      failedTryTab: '⚠️ Failed (Try Tab)',
      instructionsLink: 'Instructions Page',
      // Downloader
      dlFormatLabel: 'Format Type',
      dlStatusLabel: 'Status',
      dlPending: 'Pending Analysis',
      dlIdle: 'Idle',
      dlSelectRes: 'Select Resolution',
      dlStartBtn: '🚀 Initialize Download',
      dlPauseBtn: '⏸️ Pause',
      dlResumeBtn: '▶️ Resume',
      dlCancelBtn: '⏹️ Cancel',
      dlSuccess: 'Download completed successfully! The file has been saved to your downloads folder.',
      dlConsoleTitle: 'Console Output',
      dlLoaded: 'System loaded. Ready for video analysis.',
      // Slideshow
      ssSubtitle: 'Turn music + image slideshows into .webm (in-browser) or .mp4 (ffmpeg) videos',
      ssRescan: '🔄 Re-scan Page',
      ssImagesHeader: '1. Images',
      ssSelectedWord: 'selected',
      ssSelectAll: 'Select All',
      ssClear: 'Clear',
      ssAddFiles: '➕ Add Files',
      ssHint: 'Click image: select/unselect • ← / →: reorder slides • ✕: remove',
      ssSection2: '2. Audio & Export Options',
      ssAudioLabel: 'Detected Audio Stream',
      ssNoAudioOpt: '(No audio — silent slideshow)',
      ssLocalAudioLabel: 'or Pick Local Audio (.mp3 / .m4a / .wav / .ogg)',
      ssOutputModeLabel: 'Export Method',
      ssModeWebm: '🎬 Record in Browser (.webm — No extra tools)',
      ssModeFfmpeg: '⚡ ffmpeg to .mp4 (Fast .mp4 + .bat script + download assets)',
      ssDurationLabel: 'Slide Duration (s)',
      ssAspectLabel: 'Aspect Ratio',
      ssTitleLabel: 'Output Filename',
      ssTransitionLabel: 'Transition (.webm)',
      ssTransFade: 'Smooth Fade',
      ssTransNone: 'None (Cut)',
      ssRenderBtn: '🎬 Record in Browser (.webm)',
      ssDlAssetsBtn: '📥 Download Images + Audio',
      ssDlBatBtn: '📄 Download .bat Script',
      ssCopyCmdBtn: '📋 Copy Command'
    }
  };

  const listeners = new Set();

  function t(key) {
    return (DICT[currentLang] && DICT[currentLang][key]) || (DICT.en && DICT.en[key]) || key;
  }

  function applyStatic() {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const k = el.getAttribute('data-i18n');
      if (k) el.textContent = t(k);
    });
    document.querySelectorAll('[data-i18n-html]').forEach((el) => {
      const k = el.getAttribute('data-i18n-html');
      if (k) el.innerHTML = t(k);
    });
    document.querySelectorAll('[data-i18n-title]').forEach((el) => {
      const k = el.getAttribute('data-i18n-title');
      if (k) el.title = t(k);
    });
    const btn = document.getElementById('lang-btn');
    if (btn) {
      btn.textContent = currentLang === 'tr' ? 'EN' : 'TR';
      btn.title = currentLang === 'tr' ? 'Switch to English' : 'Türkçeye geç';
    }
    document.documentElement.lang = currentLang;
  }

  function setLang(lang) {
    currentLang = lang === 'tr' ? 'tr' : 'en';
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      try {
        const p = chrome.storage.local.set({ [STORAGE_KEY]: currentLang });
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch {}
    }
    applyStatic();
    listeners.forEach((fn) => {
      try { fn(currentLang); } catch {}
    });
  }

  function toggleLang() {
    setLang(currentLang === 'tr' ? 'en' : 'tr');
  }

  function init() {
    const bindBtn = () => {
      const btn = document.getElementById('lang-btn');
      if (btn && !btn.dataset.i18nBound) {
        btn.dataset.i18nBound = '1';
        btn.addEventListener('click', toggleLang);
      }
      applyStatic();
    };

    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindBtn, { once: true });
      } else {
        bindBtn();
      }
    }

    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      try {
        chrome.storage.local.get(STORAGE_KEY, (res) => {
          if (res && (res[STORAGE_KEY] === 'tr' || res[STORAGE_KEY] === 'en')) {
            currentLang = res[STORAGE_KEY];
            applyStatic();
            listeners.forEach((fn) => {
              try { fn(currentLang); } catch {}
            });
          }
        });
      } catch {}
    }
  }

  window.UVD_I18N = {
    t,
    getLang: () => currentLang,
    setLang,
    toggleLang,
    applyStatic,
    onChange: (fn) => listeners.add(fn)
  };

  init();
})();
