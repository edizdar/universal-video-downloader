// Universal Video Downloader - Downloader Script

// Configuration
const CONCURRENT_DOWNLOADS = 5;
const MAX_RETRIES = 3;

// State Variables
let targetUrl = '';
let targetTitle = 'downloaded_video';
let targetType = '';
let targetReferer = '';
let targetOrigin = '';
let isMasterPlaylist = false;
let variantPlaylists = [];
let segments = [];
let initSegmentUrl = null;
let initSegmentBuffer = null;
let downloadQueue = [];
let downloadedSegments = [];
let activeDownloadsCount = 0;
let downloadRunId = 0;
let failedSegmentsCount = 0;
let isPaused = false;
let isCancelled = false;

// Progress Tracking
let totalSegmentsCount = 0;
let completedSegmentsCount = 0;
let bytesDownloaded = 0;
let startTime = 0;
let speedInterval = null;
let lastBytesDownloaded = 0;

// Encryption Cache
const keyCache = new Map();

// DOM Elements
const titleDisplay = document.getElementById('video-title-display');
const urlDisplay = document.getElementById('video-url-display');
const formatDisplay = document.getElementById('format-value');
const statusDisplay = document.getElementById('status-value');
const setupContainer = document.getElementById('setup-container');
const resolutionGroup = document.getElementById('resolution-group');
const resolutionSelect = document.getElementById('resolution-select');
const startBtn = document.getElementById('start-btn');
const progressContainer = document.getElementById('progress-container');
const percentDisplay = document.getElementById('percent-display');
const segmentsDisplay = document.getElementById('segments-display');
const speedDisplay = document.getElementById('speed-display');
const etaDisplay = document.getElementById('eta-display');
const barFill = document.getElementById('bar-fill');
const pauseBtn = document.getElementById('pause-btn');
const cancelBtn = document.getElementById('cancel-btn');
const successContainer = document.getElementById('success-container');
const logTerminal = document.getElementById('log-terminal');

function isHlsStream(url, type = '') {
  const t = (type || '').toLowerCase();
  const u = (url || '').toLowerCase();
  return u.includes('.m3u8') || t.includes('hls') || t.includes('m3u8');
}

function isDashStream(url, type = '') {
  const t = (type || '').toLowerCase();
  const u = (url || '').toLowerCase();
  return u.includes('.mpd') || t.includes('dash') || t.includes('mpd');
}

function sanitizeFilename(name) {
  if (typeof name !== 'string') return 'downloaded_video';
  const cleaned = name
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 120);
  return cleaned || 'downloaded_video';
}

function getDirectExtension(url, type = '') {
  const t = (type || '').toLowerCase();
  let pathname = '';
  try {
    pathname = new URL(url).pathname.toLowerCase();
  } catch (e) {
    pathname = (url || '').toLowerCase();
  }

  if (pathname.endsWith('.webm') || t.includes('webm')) return '.webm';
  if (pathname.endsWith('.mp3')) return '.mp3';
  if (pathname.endsWith('.m4a')) return '.m4a';
  if (pathname.endsWith('.aac')) return '.aac';
  if (pathname.endsWith('.wav')) return '.wav';
  if (pathname.endsWith('.opus')) return '.opus';
  if (pathname.endsWith('.ogv') || pathname.endsWith('.ogg') || t.includes('ogg')) return '.ogg';
  if (t.includes('audio')) return '.mp3';
  return '.mp4';
}

function buildOutputFilename(baseTitle, ext) {
  const cleanBase = sanitizeFilename(baseTitle);
  if (cleanBase.toLowerCase().endsWith(ext.toLowerCase())) {
    return cleanBase;
  }
  return `${cleanBase}${ext}`;
}

function parseAttributes(attrString) {
  const info = {};
  const attrRegex = /([A-Z0-9-]+)=("[^"]*"|[^,]*)/g;
  let match;
  while ((match = attrRegex.exec(attrString)) !== null) {
    const key = match[1].trim();
    const val = match[2].replace(/^"|"$/g, '').trim();
    info[key] = val;
  }
  return info;
}

async function registerDownloadHeaders() {
  if (!targetReferer && !targetOrigin) return;
  try {
    const res = await new Promise((resolve) => {
      chrome.runtime.sendMessage(
        {
          action: 'register-download-headers',
          referer: targetReferer,
          origin: targetOrigin,
          url: targetUrl
        },
        (response) => {
          if (chrome.runtime.lastError) {
            resolve({ success: false, error: chrome.runtime.lastError.message });
          } else {
            resolve(response || { success: false });
          }
        }
      );
    });
    if (res && res.success) {
      log(`Applied Referer header: ${targetReferer || '(origin only)'}`);
    } else {
      log(`Could not apply Referer header: ${(res && res.error) || 'unknown error'}`, 'warn');
    }
  } catch (e) {
    log(`Could not apply Referer header: ${e.message}`, 'warn');
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const params = new URLSearchParams(window.location.search);
  targetUrl = params.get('url') || '';
  targetTitle = sanitizeFilename(params.get('title') || 'downloaded_video');
  targetType = params.get('type') || '';
  targetReferer = params.get('referer') || '';
  targetOrigin = params.get('origin') || '';

  if (!targetUrl) {
    log('Error: No target URL provided.', 'error');
    statusDisplay.textContent = 'Error';
    return;
  }

  titleDisplay.textContent = targetTitle;
  urlDisplay.textContent = targetUrl;
  log(`Initializing downloader for: ${targetTitle}`);
  log(`Source URL: ${targetUrl}`);

  await registerDownloadHeaders();
  analyzeSource();
});

function log(msg, type = 'info') {
  const timestamp = new Date().toLocaleTimeString();
  const entry = document.createElement('div');
  entry.className = `log-entry ${type}`;
  entry.textContent = `[${timestamp}] ${msg}`;
  logTerminal.appendChild(entry);
  logTerminal.scrollTop = logTerminal.scrollHeight;
}

function resolveUrl(url, baseUrl) {
  try {
    return new URL(url, baseUrl).href;
  } catch (e) {
    return url;
  }
}

function parseHexIV(hexString) {
  const hex = hexString.replace(/^0x/i, '').padStart(32, '0');
  const iv = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    iv[i] = parseInt(hex.substr(i * 2, 2), 16);
  }
  return iv;
}

function getSequenceIV(sequenceNum) {
  const iv = new Uint8Array(16);
  const view = new DataView(iv.buffer);
  view.setUint32(12, sequenceNum >>> 0, false);
  return iv;
}

async function analyzeSource() {
  statusDisplay.textContent = 'Analyzing...';
  log('Fetching source manifest...');

  if (!isHlsStream(targetUrl, targetType) && !isDashStream(targetUrl, targetType)) {
    isMasterPlaylist = false;
    formatDisplay.textContent = 'Direct Video File';
    statusDisplay.textContent = 'Ready';
    log('Direct video file detected. Ready to download.');
    startBtn.disabled = false;
    return;
  }

  try {
    const response = await fetch(targetUrl, { credentials: 'include' });
    if (!response.ok) throw new Error(`HTTP status ${response.status}`);
    const text = await response.text();

    if (isHlsStream(targetUrl, targetType)) {
      formatDisplay.textContent = 'HLS (m3u8)';
      parseHLSManifest(text);
    } else if (isDashStream(targetUrl, targetType)) {
      formatDisplay.textContent = 'DASH (mpd)';
      log('DASH (.mpd) support is experimental. Attempting to parse...', 'warn');
      statusDisplay.textContent = 'Unsupported';
      log('DASH (.mpd) downloading is not fully supported in this version.', 'error');
    }
  } catch (err) {
    log(`Failed to analyze manifest: ${err.message}`, 'error');
    if (err.message.includes('403') || err.message.includes('404')) {
      log(
        'Hint: The CDN returned 403/404. The stream token may have expired, or this URL may be a subtitle/wrong manifest. Reload the video page and choose the main HLS (m3u8) stream.',
        'warn'
      );
    }
    statusDisplay.textContent = 'Analysis Failed';
  }
}

function parseHLSManifest(text) {
  if (text.includes('#EXT-X-STREAM-INF')) {
    isMasterPlaylist = true;
    log('Master playlist detected. Extracting video qualities...');

    const lines = text.split('\n');
    variantPlaylists = [];

    let currentStreamInfo = null;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.startsWith('#EXT-X-STREAM-INF:')) {
        const resMatch = line.match(/RESOLUTION=(\d+x\d+)/);
        const bandwidthMatch = line.match(/BANDWIDTH=(\d+)/);
        currentStreamInfo = {
          resolution: resMatch ? resMatch[1] : 'Unknown Resolution',
          bandwidth: bandwidthMatch ? Math.round(parseInt(bandwidthMatch[1], 10) / 1024) + ' kbps' : 'Unknown Bitrate'
        };
      } else if (line && !line.startsWith('#') && currentStreamInfo) {
        currentStreamInfo.url = resolveUrl(line, targetUrl);
        variantPlaylists.push(currentStreamInfo);
        currentStreamInfo = null;
      }
    }

    if (variantPlaylists.length > 0) {
      log(`Found ${variantPlaylists.length} stream qualities.`);

      resolutionSelect.innerHTML = '';
      variantPlaylists.forEach((variant, index) => {
        const option = document.createElement('option');
        option.value = index;
        option.textContent = `${variant.resolution} (${variant.bandwidth})`;
        resolutionSelect.appendChild(option);
      });

      resolutionGroup.style.display = 'flex';
      statusDisplay.textContent = 'Select Quality';
      startBtn.disabled = false;
    } else {
      throw new Error('No quality streams found in master playlist.');
    }
  } else {
    isMasterPlaylist = false;
    log('Media playlist detected. Ready to download.');
    statusDisplay.textContent = 'Ready';
    startBtn.disabled = false;
  }
}

function parseMediaPlaylist(text, playlistUrl) {
  const lines = text.split('\n');
  const parsedSegments = [];

  let currentKey = null;
  let parsedInitSegmentUrl = null;
  let mediaSequence = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith('#EXT-X-MEDIA-SEQUENCE:')) {
      mediaSequence = parseInt(line.split(':')[1], 10) || 0;
      break;
    }
  }

  let segmentIndex = mediaSequence;
  let currentDuration = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (line.startsWith('#EXT-X-KEY:')) {
      const info = parseAttributes(line.substring(11));

      if (info.METHOD === 'NONE') {
        currentKey = null;
      } else if (info.METHOD === 'AES-128' && info.URI) {
        currentKey = {
          method: info.METHOD,
          uri: resolveUrl(info.URI, playlistUrl),
          iv: info.IV ? parseHexIV(info.IV) : null
        };
        log(`Encryption detected: AES-128. Key URL: ${currentKey.uri}`, 'warn');
      } else {
        log(`Unsupported encryption method: ${info.METHOD || 'UNKNOWN'}`, 'error');
        currentKey = null;
      }
    } else if (line.startsWith('#EXT-X-MAP:')) {
      const info = parseAttributes(line.substring(11));
      if (info.URI) {
        parsedInitSegmentUrl = resolveUrl(info.URI, playlistUrl);
        log(`fMP4 init segment detected: ${parsedInitSegmentUrl}`);
      }
    } else if (line.startsWith('#EXTINF:')) {
      currentDuration = parseFloat(line.split(':')[1].split(',')[0]) || 0;
    } else if (!line.startsWith('#')) {
      parsedSegments.push({
        url: resolveUrl(line, playlistUrl),
        duration: currentDuration,
        sequence: segmentIndex,
        key: currentKey ? { ...currentKey } : null
      });
      segmentIndex++;
    }
  }

  return { segments: parsedSegments, initSegmentUrl: parsedInitSegmentUrl };
}

startBtn.addEventListener('click', async () => {
  isPaused = false;
  isCancelled = false;
  pauseBtn.textContent = '⏸️ Pause';
  successContainer.style.display = 'none';
  setupContainer.style.display = 'none';
  progressContainer.style.display = 'flex';
  statusDisplay.textContent = 'Downloading...';
  startTime = Date.now();

  if (!isHlsStream(targetUrl, targetType) && !isDashStream(targetUrl, targetType)) {
    const ext = getDirectExtension(targetUrl, targetType);
    const filename = buildOutputFilename(targetTitle, ext);
    log(`Starting direct video file download via native download manager: ${filename}`);
    triggerBlobSaveDirect(targetUrl, filename);
  } else {
    let mediaPlaylistUrl = targetUrl;

    if (isMasterPlaylist) {
      const selectedIndex = parseInt(resolutionSelect.value, 10);
      mediaPlaylistUrl = variantPlaylists[selectedIndex].url;
      log(`Selected quality: ${variantPlaylists[selectedIndex].resolution}`);
    }

    try {
      log('Fetching media segments playlist...');
      const res = await fetch(mediaPlaylistUrl, { credentials: 'include' });
      if (!res.ok) throw new Error(`HTTP status ${res.status}`);
      const text = await res.text();

      const parsed = parseMediaPlaylist(text, mediaPlaylistUrl);
      segments = parsed.segments;
      initSegmentUrl = parsed.initSegmentUrl;
      initSegmentBuffer = null;
      totalSegmentsCount = segments.length;

      if (totalSegmentsCount === 0) {
        throw new Error('No media segments found in playlist.');
      }

      if (initSegmentUrl) {
        log('Fetching fMP4 initialization segment...');
        const initRes = await fetch(initSegmentUrl, { credentials: 'include' });
        if (!initRes.ok) throw new Error(`Failed to fetch init segment: HTTP ${initRes.status}`);
        initSegmentBuffer = await initRes.arrayBuffer();
      }

      log(`Total segments to download: ${totalSegmentsCount}`);
      initializeHLSDownload();
    } catch (err) {
      log(`Initialization failed: ${err.message}`, 'error');
      statusDisplay.textContent = 'Error';
      progressContainer.style.display = 'none';
      setupContainer.style.display = 'flex';
    }
  }
});

function initializeHLSDownload() {
  downloadRunId++;
  const runId = downloadRunId;

  completedSegmentsCount = 0;
  failedSegmentsCount = 0;
  bytesDownloaded = 0;
  activeDownloadsCount = 0;
  downloadedSegments = new Array(totalSegmentsCount);
  downloadQueue = segments.map((segment, index) => ({
    segment,
    index,
    retries: 0
  }));
  isPaused = false;
  isCancelled = false;

  startSpeedCalculation();

  for (let i = 0; i < CONCURRENT_DOWNLOADS; i++) {
    downloadWorker(i, runId);
  }
}

async function downloadWorker(workerId, runId) {
  activeDownloadsCount++;

  try {
    while (downloadQueue.length > 0 && !isCancelled && runId === downloadRunId) {
      if (isPaused) {
        await new Promise((resolve) => setTimeout(resolve, 500));
        continue;
      }

      const item = downloadQueue.shift();
      if (!item) break;

      const { segment, index } = item;
      log(`Worker ${workerId}: Fetching segment ${index + 1}/${totalSegmentsCount}`);

      try {
        const buffer = await fetchSegment(segment);
        if (isCancelled || runId !== downloadRunId) return;

        downloadedSegments[index] = buffer;
        completedSegmentsCount++;
        bytesDownloaded += buffer.byteLength;

        updateHLSProgress();
      } catch (err) {
        if (isCancelled || runId !== downloadRunId) return;

        if (item.retries < MAX_RETRIES) {
          item.retries++;
          log(
            `Worker ${workerId}: Segment ${index + 1} failed (${err.message}). Retry ${item.retries}/${MAX_RETRIES}...`,
            'warn'
          );
          downloadQueue.push(item);
          await new Promise((resolve) => setTimeout(resolve, 1000));
        } else {
          failedSegmentsCount++;
          log(
            `Worker ${workerId}: Segment ${index + 1} permanently failed after ${MAX_RETRIES} retries: ${err.message}`,
            'error'
          );
        }
      }
    }
  } finally {
    if (runId === downloadRunId) {
      activeDownloadsCount--;
      if (activeDownloadsCount === 0 && !isCancelled) {
        finishHLSDownload();
      }
    }
  }
}

async function fetchSegment(segment) {
  const res = await fetch(segment.url, { credentials: 'include' });
  if (!res.ok) throw new Error(`HTTP status ${res.status}`);
  let arrayBuffer = await res.arrayBuffer();

  if (segment.key) {
    arrayBuffer = await decryptSegmentData(arrayBuffer, segment);
  }

  return arrayBuffer;
}

async function decryptSegmentData(encryptedBuffer, segment) {
  const keyInfo = segment.key;
  let keyBytes;

  if (keyCache.has(keyInfo.uri)) {
    keyBytes = keyCache.get(keyInfo.uri);
  } else {
    log(`Fetching decryption key: ${keyInfo.uri}`);
    const keyRes = await fetch(keyInfo.uri, { credentials: 'include' });
    if (!keyRes.ok) throw new Error(`Failed to fetch AES key: ${keyRes.status}`);
    keyBytes = await keyRes.arrayBuffer();
    keyCache.set(keyInfo.uri, keyBytes);
  }

  const ivBytes = keyInfo.iv || getSequenceIV(segment.sequence);

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'AES-CBC' },
    false,
    ['decrypt']
  );

  return await crypto.subtle.decrypt(
    { name: 'AES-CBC', iv: ivBytes },
    cryptoKey,
    encryptedBuffer
  );
}

function updateHLSProgress() {
  const pct = totalSegmentsCount > 0 ? Math.round((completedSegmentsCount / totalSegmentsCount) * 100) : 0;
  percentDisplay.textContent = `${pct}%`;
  barFill.style.width = `${pct}%`;
  segmentsDisplay.textContent = `Downloaded ${completedSegmentsCount} / ${totalSegmentsCount} segments`;
}

function startSpeedCalculation() {
  lastBytesDownloaded = 0;
  if (speedInterval) clearInterval(speedInterval);

  speedInterval = setInterval(() => {
    if (isPaused) return;

    const currentBytes = bytesDownloaded;
    const speedBytesPerSec = currentBytes - lastBytesDownloaded;
    lastBytesDownloaded = currentBytes;

    const speedMB = (speedBytesPerSec / 1024 / 1024).toFixed(2);
    speedDisplay.textContent = `${speedMB} MB/s`;

    if (speedBytesPerSec > 0 && totalSegmentsCount > 0 && completedSegmentsCount > 0) {
      const avgSegmentSize = currentBytes / completedSegmentsCount;
      const remainingSegments = totalSegmentsCount - completedSegmentsCount - failedSegmentsCount;
      if (remainingSegments > 0) {
        const remainingBytes = avgSegmentSize * remainingSegments;
        const etaSeconds = Math.round(remainingBytes / speedBytesPerSec);
        etaDisplay.textContent = formatETA(etaSeconds);
      } else {
        etaDisplay.textContent = '00:00';
      }
    }
  }, 1000);
}

function formatETA(seconds) {
  if (seconds < 0 || Number.isNaN(seconds)) return '--:--';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;

  const pad = (n) => n.toString().padStart(2, '0');

  if (h > 0) {
    return `${h}:${pad(m)}:${pad(s)}`;
  }
  return `${pad(m)}:${pad(s)}`;
}

function finishHLSDownload() {
  clearInterval(speedInterval);
  const validSegments = downloadedSegments.filter(Boolean);

  if (validSegments.length === 0) {
    log('Download failed: no segments could be retrieved.', 'error');
    statusDisplay.textContent = 'Error';
    progressContainer.style.display = 'none';
    setupContainer.style.display = 'flex';
    return;
  }

  if (failedSegmentsCount > 0) {
    log(`Warning: ${failedSegmentsCount} segment(s) failed and were skipped.`, 'warn');
  } else {
    log('All segments downloaded successfully.');
  }

  log('Merging segments into output file...');
  statusDisplay.textContent = 'Muxing...';

  const parts = initSegmentBuffer ? [initSegmentBuffer, ...validSegments] : validSegments;
  const isFmp4 = Boolean(initSegmentBuffer);
  const mimeType = isFmp4 ? 'video/mp4' : 'video/mp2t';
  const ext = isFmp4 ? '.mp4' : '.ts';
  const filename = buildOutputFilename(targetTitle, ext);

  const mergedBlob = new Blob(parts, { type: mimeType });
  log(`Download finished. File size: ${(mergedBlob.size / 1024 / 1024).toFixed(2)} MB`);

  triggerBlobSave(mergedBlob, filename);
}

function triggerBlobSave(blob, filename) {
  statusDisplay.textContent = 'Completed';
  progressContainer.style.display = 'none';
  successContainer.style.display = 'flex';

  const blobUrl = URL.createObjectURL(blob);

  chrome.downloads.download(
    {
      url: blobUrl,
      filename: filename,
      saveAs: true
    },
    (downloadId) => {
      if (chrome.runtime.lastError) {
        log('Extension download API failed, using fallback click download...', 'warn');
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } else {
        log(`Download started. Download ID: ${downloadId}`);
      }
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    }
  );
}

function triggerBlobSaveDirect(url, filename) {
  chrome.downloads.download(
    {
      url: url,
      filename: filename,
      saveAs: true
    },
    (downloadId) => {
      if (chrome.runtime.lastError) {
        log('Download failed: ' + chrome.runtime.lastError.message, 'error');
        statusDisplay.textContent = 'Error';
        progressContainer.style.display = 'none';
        setupContainer.style.display = 'flex';
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.target = '_blank';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } else {
        statusDisplay.textContent = 'Completed';
        progressContainer.style.display = 'none';
        successContainer.style.display = 'flex';
        log(`Native download started. Download ID: ${downloadId}`);
      }
    }
  );
}

pauseBtn.addEventListener('click', () => {
  isPaused = !isPaused;
  pauseBtn.textContent = isPaused ? '▶️ Resume' : '⏸️ Pause';
  statusDisplay.textContent = isPaused ? 'Paused' : 'Downloading...';
  log(isPaused ? 'Download paused.' : 'Download resumed.');
});

cancelBtn.addEventListener('click', () => {
  if (confirm('Are you sure you want to cancel the download?')) {
    isCancelled = true;
    downloadRunId++;
    clearInterval(speedInterval);
    progressContainer.style.display = 'none';
    setupContainer.style.display = 'flex';
    statusDisplay.textContent = 'Cancelled';
    log('Download cancelled by user.', 'error');
  }
});
