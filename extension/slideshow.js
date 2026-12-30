// Universal Video Downloader - Slideshow Studio

const params = new URLSearchParams(window.location.search);
const sourceTabId = parseInt(params.get('tabId') || '', 10);

let allImages = []; // { id, url, alt, selected, isLocal, file }
let detectedAudios = []; // { url, title, referer, origin }
let localAudioFile = null;
let sourcePageUrl = '';
let sourcePageOrigin = '';
let isRendering = false;

const imageGrid = document.getElementById('image-grid');
const selectedCountEl = document.getElementById('selected-count');
const imagesStatus = document.getElementById('images-status');
const audioSelect = document.getElementById('audio-select');
const localAudioInput = document.getElementById('local-audio-input');
const localImagesInput = document.getElementById('local-images-input');
const outputMode = document.getElementById('output-mode');
const durationInput = document.getElementById('duration-input');
const aspectSelect = document.getElementById('aspect-select');
const titleInput = document.getElementById('title-input');
const transitionSelect = document.getElementById('transition-select');
const webmPanel = document.getElementById('webm-panel');
const ffmpegPanel = document.getElementById('ffmpeg-panel');
const renderWebmBtn = document.getElementById('render-webm-btn');
const webmProgress = document.getElementById('webm-progress');
const webmFill = document.getElementById('webm-fill');
const webmStatus = document.getElementById('webm-status');
const downloadAssetsBtn = document.getElementById('download-assets-btn');
const downloadBatBtn = document.getElementById('download-bat-btn');
const ffmpegCmdEl = document.getElementById('ffmpeg-cmd');
const copyCmdBtn = document.getElementById('copy-cmd-btn');
const actionStatus = document.getElementById('action-status');
const rescanBtn = document.getElementById('rescan-btn');
const selectAllBtn = document.getElementById('select-all-btn');
const clearSelBtn = document.getElementById('clear-sel-btn');
const canvas = document.getElementById('render-canvas');

function sanitizeFilename(name) {
  const cleaned = String(name || 'slideshow_video')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/^[._]+|[._]+$/g, '')
    .slice(0, 80);
  return cleaned || 'slideshow_video';
}

function getDimensions() {
  const ratio = aspectSelect.value;
  if (ratio === '16:9') return { w: 1280, h: 720 };
  if (ratio === '1:1') return { w: 1080, h: 1080 };
  return { w: 720, h: 1280 };
}

function getSelectedImages() {
  return allImages.filter((i) => i.selected);
}

function getExtFromUrl(url, fallback = '.jpg') {
  const raw = String(url || '');
  try {
    const p = new URL(raw).pathname.toLowerCase();
    const m = p.match(/\.(jpg|jpeg|png|webp|gif|mp3|m4a|aac|wav|ogg|opus)$/);
    return m ? m[0] : fallback;
  } catch {
    const cleanPath = raw.split(/[?#]/)[0].toLowerCase();
    const m = cleanPath.match(/\.(jpg|jpeg|png|webp|gif|mp3|m4a|aac|wav|ogg|opus)$/);
    return m ? m[0] : fallback;
  }
}

function setStatus(msg, cls = '') {
  actionStatus.textContent = msg;
  actionStatus.className = `status-text ${cls}`.trim();
}

function renderImages() {
  imageGrid.innerHTML = '';
  const selected = getSelectedImages();
  selectedCountEl.textContent = String(selected.length);

  if (allImages.length === 0) {
    imageGrid.innerHTML = `<div class="empty-msg" style="grid-column:1/-1;">Henüz görsel yok. "Sayfayı Yeniden Tara" veya "Dosya Ekle" kullan.</div>`;
    updateFfmpegCommand();
    return;
  }

  allImages.forEach((img, idx) => {
    const order = img.selected ? selected.indexOf(img) + 1 : 0;
    const item = document.createElement('div');
    item.className = img.selected ? 'img-item selected' : 'img-item';

    const thumb = document.createElement('img');
    thumb.src = img.url;
    thumb.alt = img.alt || `Slide ${idx + 1}`;
    thumb.addEventListener('click', () => {
      img.selected = !img.selected;
      renderImages();
    });
    item.appendChild(thumb);

    if (order > 0) {
      const badge = document.createElement('span');
      badge.className = 'img-order';
      badge.textContent = String(order);
      item.appendChild(badge);
    }

    const controls = document.createElement('div');
    controls.className = 'img-controls';

    const leftBtn = document.createElement('button');
    leftBtn.textContent = '←';
    leftBtn.title = 'Sola taşı (slayt sırası)';
    leftBtn.disabled = idx === 0;
    leftBtn.addEventListener('click', () => {
      if (idx > 0) {
        [allImages[idx - 1], allImages[idx]] = [allImages[idx], allImages[idx - 1]];
        renderImages();
      }
    });

    const rightBtn = document.createElement('button');
    rightBtn.textContent = '→';
    rightBtn.title = 'Sağa taşı (slayt sırası)';
    rightBtn.disabled = idx === allImages.length - 1;
    rightBtn.addEventListener('click', () => {
      if (idx < allImages.length - 1) {
        [allImages[idx + 1], allImages[idx]] = [allImages[idx], allImages[idx + 1]];
        renderImages();
      }
    });

    const delBtn = document.createElement('button');
    delBtn.textContent = '✕';
    delBtn.title = 'Listeden kaldır';
    delBtn.addEventListener('click', () => {
      const [removed] = allImages.splice(idx, 1);
      if (removed && removed.isLocal && removed.url) {
        URL.revokeObjectURL(removed.url);
      }
      renderImages();
    });

    controls.appendChild(leftBtn);
    controls.appendChild(rightBtn);
    controls.appendChild(delBtn);
    item.appendChild(controls);

    imageGrid.appendChild(item);
  });

  updateFfmpegCommand();
}

function renderAudioOptions() {
  const prevVal = audioSelect.value;
  audioSelect.innerHTML = `<option value="">(Ses yok — sessiz slayt)</option>`;
  detectedAudios.forEach((a, idx) => {
    const opt = document.createElement('option');
    opt.value = String(idx);
    opt.textContent = `🎵 ${a.title || 'Ses Akışı'} — ${a.url.slice(0, 55)}`;
    audioSelect.appendChild(opt);
  });
  if (prevVal && audioSelect.querySelector(`option[value="${prevVal}"]`)) {
    audioSelect.value = prevVal;
  } else if (detectedAudios.length > 0 && !localAudioFile) {
    audioSelect.value = '0';
  }
  updateFfmpegCommand();
}

async function scanSourceTab() {
  if (Number.isNaN(sourceTabId)) {
    imagesStatus.textContent = 'Kaynak sekme belirtilmedi; yerel dosya ekleyebilirsin.';
    renderImages();
    return;
  }

  imagesStatus.textContent = 'Sayfa görselleri ve ses akışları taranıyor...';

  // Fetch images from the top-level frame of the source tab (ignore empty iframes)
  try {
    const res = await chrome.tabs.sendMessage(sourceTabId, { action: 'get-page-images' }, { frameId: 0 });
    if (res && res.success) {
      if (res.pageUrl) sourcePageUrl = res.pageUrl;
      if (res.pageOrigin) sourcePageOrigin = res.pageOrigin;
      if (res.title && (!titleInput.value || titleInput.value === 'slideshow_video')) {
        titleInput.value = sanitizeFilename(res.title);
      }
      const existingUrls = new Set(allImages.map((i) => i.url));
      let added = 0;
      (res.images || []).forEach((img) => {
        if (!existingUrls.has(img.url)) {
          allImages.push({
            id: `${Date.now()}_${Math.random()}`,
            url: img.url,
            alt: img.alt,
            selected: false,
            isLocal: false,
            file: null
          });
          added++;
        }
      });
      if (allImages.length === 0) {
        imagesStatus.textContent = 'Görsel bulunamadı. Kaynak sayfayı F5 ile yenileyip "Sayfayı Yeniden Tara"ya bas veya "Dosya Ekle" ile bilgisayardan seç.';
      } else {
        imagesStatus.textContent = `${allImages.length} görsel hazır (${added} yeni bulundu). Kullanmak istediklerine tıkla.`;
      }
    } else {
      imagesStatus.textContent = 'Kaynak sayfayı F5 ile yenileyip "Sayfayı Yeniden Tara"ya bas veya "Dosya Ekle" ile bilgisayardan seç.';
    }
  } catch {
    imagesStatus.textContent = 'Kaynak sayfayı F5 ile yenileyip "Sayfayı Yeniden Tara"ya bas veya "Dosya Ekle" ile bilgisayardan seç.';
  }

  // Fetch detected audio entries from background
  chrome.runtime.sendMessage({ action: 'get-detected-videos', tabId: sourceTabId }, (response) => {
    if (!chrome.runtime.lastError && response && Array.isArray(response.videos)) {
      detectedAudios = response.videos.filter((v) => {
        const t = (v.type || '').toLowerCase();
        return t === 'audio' || /\.(mp3|m4a|aac|wav|opus)(\?|$)/i.test(v.url || '');
      });
      renderAudioOptions();
    }
  });

  renderImages();
}

function getSelectedAudioMeta() {
  if (localAudioFile) {
    return {
      isLocal: true,
      file: localAudioFile,
      filename: `audio${getExtFromUrl(localAudioFile.name, '.mp3')}`,
      referer: '',
      origin: ''
    };
  }
  const idx = audioSelect.value;
  if (idx !== '' && detectedAudios[Number(idx)]) {
    const a = detectedAudios[Number(idx)];
    return {
      isLocal: false,
      url: a.url,
      filename: `audio${getExtFromUrl(a.url, '.mp3')}`,
      referer: a.referer || '',
      origin: a.origin || ''
    };
  }
  return null;
}

function buildFfmpegFilesAndScript() {
  const selected = getSelectedImages();
  const duration = Math.max(0.5, parseFloat(durationInput.value) || 3);
  const { w, h } = getDimensions();
  const outName = `${sanitizeFilename(titleInput.value)}.mp4`;
  const audio = getSelectedAudioMeta();

  const slideNames = selected.map((img, i) => {
    const ext = img.isLocal && img.file ? getExtFromUrl(img.file.name, '.jpg') : getExtFromUrl(img.url, '.jpg');
    return `slide_${String(i + 1).padStart(2, '0')}${ext}`;
  });

  const slidesTxtLines = [];
  slideNames.forEach((n) => {
    slidesTxtLines.push(`file '${n}'`);
    slidesTxtLines.push(`duration ${duration}`);
  });
  if (slideNames.length > 0) {
    // ffmpeg concat demuxer needs the last image repeated without duration
    slidesTxtLines.push(`file '${slideNames[slideNames.length - 1]}'`);
  }

  const audioArg = audio ? `-i "${audio.filename}" -shortest -c:a aac -b:a 192k` : '-an';
  const vf = `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black,format=yuv420p`;
  const cmd = `ffmpeg -y -f concat -safe 0 -i slides.txt ${audioArg} -vf "${vf}" -c:v libx264 -r 30 -movflags +faststart "${outName}"`;

  const batEchoLines = slidesTxtLines.map((line) => `  echo ${line}`).join('\r\n');
  const batContent = [
    '@echo off',
    'chcp 65001 >nul',
    'echo Slideshow olusturuluyor...',
    '(',
    batEchoLines,
    ') > slides.txt',
    cmd,
    'echo.',
    `echo Tamamlandi: ${outName}`,
    'pause'
  ].join('\r\n');

  return { slideNames, slidesTxtLines, audio, cmd, batContent, outName };
}

function updateFfmpegCommand() {
  const selected = getSelectedImages();
  if (selected.length === 0) {
    ffmpegCmdEl.textContent = 'Önce soldan en az 1 görsel seç.';
    return;
  }
  const { cmd } = buildFfmpegFilesAndScript();
  ffmpegCmdEl.textContent = cmd;
}

function toggleOutputMode() {
  const isWebm = outputMode.value === 'webm';
  webmPanel.style.display = isWebm ? 'flex' : 'none';
  ffmpegPanel.style.display = isWebm ? 'none' : 'flex';
  updateFfmpegCommand();
}

async function applyHeadersForUrl(referer, origin, url) {
  if (!referer && !origin) return;
  await new Promise((resolve) => {
    chrome.runtime.sendMessage(
      { action: 'register-download-headers', referer, origin, url },
      () => resolve()
    );
  });
}

function downloadToFolder(blobOrUrl, isBlob, folder, filename) {
  const url = isBlob ? URL.createObjectURL(blobOrUrl) : blobOrUrl;
  chrome.downloads.download(
    {
      url,
      filename: `${folder}/${filename}`,
      saveAs: false
    },
    () => {
      if (isBlob) {
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
    }
  );
}

function downloadBlobFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function loadImageBitmapFromItem(imgItem) {
  let blob;
  if (imgItem.isLocal && imgItem.file) {
    blob = imgItem.file;
  } else {
    const res = await fetch(imgItem.url, { credentials: 'include' });
    if (!res.ok) throw new Error(`Görsel indirilemedi (HTTP ${res.status}): ${imgItem.url}`);
    blob = await res.blob();
  }
  return await createImageBitmap(blob);
}

function drawCoverContain(ctx, bitmap, cw, ch, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const scale = Math.min(cw / bitmap.width, ch / bitmap.height);
  const dw = bitmap.width * scale;
  const dh = bitmap.height * scale;
  const dx = (cw - dw) / 2;
  const dy = (ch - dh) / 2;
  ctx.drawImage(bitmap, dx, dy, dw, dh);
  ctx.restore();
}

async function renderWebmSlideshow() {
  if (isRendering) return;
  const selected = getSelectedImages();
  if (selected.length === 0) {
    setStatus('Önce en az 1 görsel seç.', 'err');
    return;
  }

  isRendering = true;
  renderWebmBtn.disabled = true;
  webmProgress.style.display = 'flex';
  webmFill.style.width = '5%';
  webmStatus.textContent = 'Görseller yükleniyor...';
  setStatus('');

  let audioCtx = null;
  let audioSource = null;
  let canvasStream = null;
  let stream = null;
  let recorder = null;
  let renderTimer = null;
  const bitmaps = [];

  try {
    const { w, h } = getDimensions();
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    if (selected.some((i) => !i.isLocal) && (sourcePageUrl || sourcePageOrigin)) {
      await applyHeadersForUrl(sourcePageUrl, sourcePageOrigin, selected[0].url);
    }

    for (let i = 0; i < selected.length; i++) {
      webmStatus.textContent = `Görsel ${i + 1}/${selected.length} yükleniyor...`;
      bitmaps.push(await loadImageBitmapFromItem(selected[i]));
    }

    const durationSec = Math.max(0.5, parseFloat(durationInput.value) || 3);
    const totalSec = durationSec * bitmaps.length;
    const useFade = transitionSelect.value === 'fade';
    const fadeSec = useFade ? Math.min(0.45, durationSec * 0.25) : 0;

    canvasStream = canvas.captureStream(30);
    const audioMeta = getSelectedAudioMeta();
    const combinedTracks = [...canvasStream.getVideoTracks()];

    if (audioMeta) {
      webmStatus.textContent = 'Ses dosyası yükleniyor...';
      let audioBytes;
      if (audioMeta.isLocal) {
        audioBytes = await audioMeta.file.arrayBuffer();
      } else {
        await applyHeadersForUrl(audioMeta.referer || sourcePageUrl, audioMeta.origin || sourcePageOrigin, audioMeta.url);
        const res = await fetch(audioMeta.url, { credentials: 'include' });
        if (!res.ok) throw new Error(`Ses indirilemedi (HTTP ${res.status})`);
        audioBytes = await res.arrayBuffer();
      }
      audioCtx = new AudioContext();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
      const decoded = await audioCtx.decodeAudioData(audioBytes);
      const dest = audioCtx.createMediaStreamDestination();
      audioSource = audioCtx.createBufferSource();
      audioSource.buffer = decoded;
      audioSource.loop = decoded.duration < totalSec;
      audioSource.connect(dest);
      dest.stream.getAudioTracks().forEach((t) => combinedTracks.push(t));
    }

    stream = new MediaStream(combinedTracks);
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
        ? 'video/webm;codecs=vp8,opus'
        : 'video/webm';

    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_000_000 });
    const chunks = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const donePromise = new Promise((resolve) => {
      recorder.onstop = resolve;
    });

    const drawFrame = (elapsedSec) => {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);

      const idx = Math.min(bitmaps.length - 1, Math.floor(elapsedSec / durationSec));
      const inSlideSec = elapsedSec - idx * durationSec;

      if (useFade && idx > 0 && inSlideSec < fadeSec) {
        const alpha = inSlideSec / fadeSec;
        drawCoverContain(ctx, bitmaps[idx - 1], w, h, 1 - alpha);
        drawCoverContain(ctx, bitmaps[idx], w, h, alpha);
      } else {
        drawCoverContain(ctx, bitmaps[idx], w, h, 1);
      }
    };

    // Draw first frame before starting recorder so frame 0 is never black
    drawFrame(0);
    recorder.start(250);
    if (audioSource) audioSource.start(0);

    const startMs = performance.now();
    const totalMs = totalSec * 1000;

    await new Promise((resolve) => {
      renderTimer = setInterval(() => {
        const now = performance.now();
        const elapsedMs = now - startMs;
        const elapsedSec = elapsedMs / 1000;
        const pct = Math.min(100, Math.round((elapsedMs / totalMs) * 100));
        webmFill.style.width = `${pct}%`;
        webmStatus.textContent = `Kaydediliyor... %${pct} (${Math.min(elapsedSec, totalSec).toFixed(1)}s / ${totalSec.toFixed(1)}s)`;

        drawFrame(elapsedSec);

        if (elapsedMs >= totalMs) {
          clearInterval(renderTimer);
          renderTimer = null;
          resolve();
        }
      }, 33);
    });

    recorder.stop();
    if (audioSource) {
      try { audioSource.stop(); } catch {}
    }
    await donePromise;

    const blob = new Blob(chunks, { type: 'video/webm' });
    if (blob.size === 0) {
      throw new Error('Kayıt boş çıktı (0 byte).');
    }
    const outName = `${sanitizeFilename(titleInput.value)}.webm`;
    downloadBlobFile(blob, outName);

    webmFill.style.width = '100%';
    webmStatus.textContent = `Tamamlandı: ${outName} (${(blob.size / 1024 / 1024).toFixed(2)} MB)`;
    setStatus('WebM videosu indirildi!', 'ok');
  } catch (err) {
    setStatus(`Hata: ${err.message}`, 'err');
    webmStatus.textContent = `Kayıt başarısız: ${err.message}`;
  } finally {
    if (renderTimer) {
      clearInterval(renderTimer);
      renderTimer = null;
    }
    if (recorder && recorder.state === 'recording') {
      try { recorder.stop(); } catch {}
    }
    if (stream) {
      stream.getTracks().forEach((t) => { try { t.stop(); } catch {} });
    }
    if (canvasStream) {
      canvasStream.getTracks().forEach((t) => { try { t.stop(); } catch {} });
    }
    bitmaps.forEach((b) => { try { b.close(); } catch {} });
    if (audioCtx) {
      try { await audioCtx.close(); } catch {}
    }
    isRendering = false;
    renderWebmBtn.disabled = false;
  }
}

// Event listeners
outputMode.addEventListener('change', toggleOutputMode);
durationInput.addEventListener('input', updateFfmpegCommand);
aspectSelect.addEventListener('change', updateFfmpegCommand);
titleInput.addEventListener('input', updateFfmpegCommand);
audioSelect.addEventListener('change', () => {
  if (audioSelect.value !== '') localAudioFile = null;
  updateFfmpegCommand();
});

localAudioInput.addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  localAudioFile = file || null;
  if (localAudioFile) {
    audioSelect.value = '';
    setStatus(`Yerel ses seçildi: ${localAudioFile.name}`, 'ok');
  }
  e.target.value = '';
  updateFfmpegCommand();
});

localImagesInput.addEventListener('change', (e) => {
  const files = Array.from(e.target.files || []);
  files.forEach((file) => {
    allImages.push({
      id: `${Date.now()}_${Math.random()}`,
      url: URL.createObjectURL(file),
      alt: file.name,
      selected: true,
      isLocal: true,
      file
    });
  });
  e.target.value = '';
  imagesStatus.textContent = `${files.length} yerel görsel eklendi ve seçildi.`;
  renderImages();
});

rescanBtn.addEventListener('click', scanSourceTab);
selectAllBtn.addEventListener('click', () => {
  allImages.forEach((i) => { i.selected = true; });
  renderImages();
});
clearSelBtn.addEventListener('click', () => {
  allImages.forEach((i) => { i.selected = false; });
  renderImages();
});

renderWebmBtn.addEventListener('click', renderWebmSlideshow);

downloadAssetsBtn.addEventListener('click', async () => {
  const selected = getSelectedImages();
  if (selected.length === 0) {
    setStatus('Önce en az 1 görsel seç.', 'err');
    return;
  }
  const { slideNames, slidesTxtLines, audio } = buildFfmpegFilesAndScript();
  const folder = sanitizeFilename(titleInput.value);

  for (let i = 0; i < selected.length; i++) {
    const img = selected[i];
    if (img.isLocal && img.file) {
      downloadToFolder(img.file, true, folder, slideNames[i]);
    } else {
      downloadToFolder(img.url, false, folder, slideNames[i]);
    }
  }

  if (audio) {
    if (audio.isLocal && audio.file) {
      downloadToFolder(audio.file, true, folder, audio.filename);
    } else {
      downloadToFolder(audio.url, false, folder, audio.filename);
    }
  }

  const slidesTxtBlob = new Blob([slidesTxtLines.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' });
  downloadToFolder(slidesTxtBlob, true, folder, 'slides.txt');
  setStatus(`Dosyalar (${selected.length} görsel${audio ? ' + ses' : ''} + slides.txt) Downloads/${folder}/ klasörüne gönderildi.`, 'ok');
});

downloadBatBtn.addEventListener('click', () => {
  const selected = getSelectedImages();
  if (selected.length === 0) {
    setStatus('Önce en az 1 görsel seç.', 'err');
    return;
  }
  const { batContent } = buildFfmpegFilesAndScript();
  const folder = sanitizeFilename(titleInput.value);
  const blob = new Blob([batContent], { type: 'text/plain;charset=utf-8' });
  downloadToFolder(blob, true, folder, 'make_slideshow.bat');
  setStatus(`make_slideshow.bat dosyası Downloads/${folder}/ klasörüne indirildi.`, 'ok');
});

copyCmdBtn.addEventListener('click', async () => {
  const text = ffmpegCmdEl.textContent || '';
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    setStatus('ffmpeg komutu kopyalandı.', 'ok');
  } catch {
    setStatus('Kopyalama başarısız; kutudan manuel kopyala.', 'err');
  }
});

// Init
toggleOutputMode();
scanSourceTab();
