// Universal Video Downloader - Injected Bookmarklet Core
(function() {
  // Prevent double loading
  if (window.__videoDownloaderLoaded) {
    window.__videoDownloaderOpen();
    return;
  }
  window.__videoDownloaderLoaded = true;

  // Configuration
  const CONCURRENT_DOWNLOADS = 5;
  const MAX_RETRIES = 3;

  // Active state registry
  const detectedUrls = new Set();
  const detectedVideos = [];

  // Downloading State
  let activeSegments = [];
  let initSegmentBuffer = null;
  let downloadQueue = [];
  let downloadedSegments = [];
  let activeDownloadsCount = 0;
  let downloadRunId = 0;
  let failedSegmentsCount = 0;
  let isPaused = false;
  let isCancelled = false;
  let totalSegmentsCount = 0;
  let completedSegmentsCount = 0;
  let bytesDownloaded = 0;
  let startTime = 0;
  let speedInterval = null;
  let lastBytesDownloaded = 0;
  const keyCache = new Map();

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeFilename(name) {
    if (typeof name !== 'string') return 'video_stream';
    const cleaned = name
      .replace(/[\x00-\x1f\x7f]/g, '')
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\s+/g, ' ')
      .replace(/^[.\s]+|[.\s]+$/g, '')
      .slice(0, 120);
    return cleaned || 'video_stream';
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

  // Create UI elements
  const panel = document.createElement('div');
  panel.id = 'video-downloader-floating-panel';
  
  const style = document.createElement('style');
  style.textContent = `
    #video-downloader-floating-panel {
      position: fixed;
      top: 40px;
      right: 40px;
      width: 380px;
      max-height: 580px;
      background: rgba(11, 15, 25, 0.9);
      backdrop-filter: blur(20px);
      -webkit-backdrop-filter: blur(20px);
      border: 1px solid rgba(255, 255, 255, 0.08);
      border-radius: 20px;
      color: #f1f5f9;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      box-shadow: 0 20px 40px rgba(0,0,0,0.5);
      z-index: 999999;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      box-sizing: border-box;
      transition: opacity 0.3s ease;
    }
    #video-downloader-floating-panel * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    #video-downloader-floating-panel .panel-header {
      background: rgba(255, 255, 255, 0.02);
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      padding: 14px 18px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      cursor: move;
      user-select: none;
    }
    #video-downloader-floating-panel .panel-title {
      font-size: 14px;
      font-weight: 700;
      letter-spacing: 0.5px;
      background: linear-gradient(135deg, #06b6d4 0%, #8b5cf6 100%);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }
    #video-downloader-floating-panel .close-btn {
      background: transparent;
      border: none;
      color: #94a3b8;
      font-size: 18px;
      cursor: pointer;
      line-height: 1;
      transition: color 0.2s;
    }
    #video-downloader-floating-panel .close-btn:hover {
      color: #ef4444;
    }
    #video-downloader-floating-panel .panel-body {
      padding: 16px;
      overflow-y: auto;
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 14px;
      scrollbar-width: thin;
      scrollbar-color: rgba(255, 255, 255, 0.1) transparent;
    }
    #video-downloader-floating-panel .panel-body::-webkit-scrollbar {
      width: 4px;
    }
    #video-downloader-floating-panel .panel-body::-webkit-scrollbar-thumb {
      background: rgba(255,255,255,0.1);
      border-radius: 2px;
    }
    #video-downloader-floating-panel .empty-state {
      text-align: center;
      padding: 30px 10px;
      color: #94a3b8;
      font-size: 13px;
    }
    #video-downloader-floating-panel .video-card {
      background: rgba(255, 255, 255, 0.02);
      border: 1px solid rgba(255, 255, 255, 0.06);
      border-radius: 12px;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      transition: border-color 0.25s, box-shadow 0.25s;
    }
    #video-downloader-floating-panel .video-card:hover {
      border-color: rgba(6, 182, 212, 0.4);
    }
    #video-downloader-floating-panel .video-card.active {
      background: rgba(30, 41, 59, 0.85);
      border-color: #06b6d4;
      box-shadow: 0 0 14px rgba(6, 182, 212, 0.25);
    }
    #video-downloader-floating-panel .video-title {
      font-size: 12px;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      line-height: 1.4;
    }
    #video-downloader-floating-panel .video-meta {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 10px;
    }
    #video-downloader-floating-panel .badge {
      background: rgba(6, 182, 212, 0.15);
      color: #06b6d4;
      padding: 1px 5px;
      border-radius: 3px;
      font-size: 8px;
      font-weight: 700;
      text-transform: uppercase;
    }
    #video-downloader-floating-panel .badge.hls {
      background: rgba(139, 92, 246, 0.15);
      color: #8b5cf6;
    }
    #video-downloader-floating-panel .badge.now-playing {
      background: rgba(239, 68, 68, 0.2);
      color: #ef4444;
      border: 1px solid rgba(239, 68, 68, 0.35);
      animation: bookmarklet-badge-pulse 1.5s infinite alternate;
    }
    @keyframes bookmarklet-badge-pulse {
      0% { opacity: 0.75; transform: scale(0.97); }
      100% { opacity: 1; transform: scale(1.03); }
    }
    #video-downloader-floating-panel .video-url {
      color: #64748b;
      font-family: monospace;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      flex: 1;
    }
    #video-downloader-floating-panel .download-btn {
      background: linear-gradient(135deg, #06b6d4 0%, #8b5cf6 100%);
      color: white;
      border: none;
      padding: 8px 12px;
      border-radius: 8px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      width: 100%;
      transition: opacity 0.2s;
    }
    #video-downloader-floating-panel .download-btn:hover {
      opacity: 0.9;
    }
    /* Controls area */
    #video-downloader-floating-panel .setup-view {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    #video-downloader-floating-panel .select-label {
      font-size: 12px;
      font-weight: 600;
      color: #e2e8f0;
    }
    #video-downloader-floating-panel .select-input {
      background: #0f172a;
      border: 1px solid rgba(255, 255, 255, 0.08);
      color: white;
      padding: 8px 12px;
      border-radius: 8px;
      font-size: 12px;
      width: 100%;
      cursor: pointer;
      outline: none;
    }
    /* Progress area */
    #video-downloader-floating-panel .progress-view {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 4px 0;
    }
    #video-downloader-floating-panel .progress-stats {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
    }
    #video-downloader-floating-panel .percent-val {
      font-size: 24px;
      font-weight: 700;
    }
    #video-downloader-floating-panel .segment-val {
      font-size: 11px;
      color: #94a3b8;
    }
    #video-downloader-floating-panel .speed-eta {
      font-size: 11px;
      color: #94a3b8;
      text-align: right;
      line-height: 1.4;
    }
    #video-downloader-floating-panel .speed-highlight {
      font-weight: 600;
      color: #06b6d4;
    }
    #video-downloader-floating-panel .progress-bar-bg {
      width: 100%;
      height: 6px;
      background: rgba(255, 255, 255, 0.05);
      border-radius: 3px;
      overflow: hidden;
    }
    #video-downloader-floating-panel .progress-bar-fill {
      height: 100%;
      width: 0%;
      background: linear-gradient(90deg, #06b6d4, #8b5cf6);
      border-radius: 3px;
      transition: width 0.2s ease;
    }
    #video-downloader-floating-panel .control-row {
      display: flex;
      gap: 8px;
    }
    #video-downloader-floating-panel .btn-sub {
      flex: 1;
      padding: 8px;
      border-radius: 6px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      border: 1px solid rgba(255,255,255,0.08);
      background: rgba(255,255,255,0.04);
      color: white;
    }
    #video-downloader-floating-panel .btn-sub:hover {
      background: rgba(255,255,255,0.08);
    }
    #video-downloader-floating-panel .btn-sub.danger {
      background: #ef4444;
      border: none;
    }
    #video-downloader-floating-panel .btn-sub.danger:hover {
      background: #dc2626;
    }
    /* Console log */
    #video-downloader-floating-panel .log-console {
      background: #020617;
      border: 1px solid rgba(255,255,255,0.08);
      border-radius: 8px;
      padding: 10px;
      font-family: monospace;
      font-size: 10px;
      color: #a7f3d0;
      height: 100px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    #video-downloader-floating-panel .log-line.error {
      color: #fca5a5;
    }
    #video-downloader-floating-panel .log-line.warn {
      color: #fcd34d;
    }
    /* Action row */
    #video-downloader-floating-panel .action-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-top: 6px;
      border-top: 1px solid rgba(255,255,255,0.06);
    }
    #video-downloader-floating-panel .scanner-info {
      font-size: 10px;
      color: #64748b;
    }
    #video-downloader-floating-panel .scan-btn {
      background: rgba(255, 255, 255, 0.05);
      border: 1px solid rgba(255, 255, 255, 0.08);
      color: #94a3b8;
      font-size: 10px;
      padding: 4px 8px;
      border-radius: 4px;
      cursor: pointer;
    }
    #video-downloader-floating-panel .scan-btn:hover {
      color: white;
      background: rgba(255, 255, 255, 0.1);
    }
  `;
  document.head.appendChild(style);

  // Render HTML Structure
  panel.innerHTML = `
    <div class="panel-header" id="downloader-drag-handle">
      <span class="panel-title">Video Downloader</span>
      <button class="close-btn" id="downloader-close-btn">&times;</button>
    </div>
    <div class="panel-body" id="downloader-panel-body">
      <!-- Main Content area -->
    </div>
  `;
  document.body.appendChild(panel);

  const dragHandle = panel.querySelector('#downloader-drag-handle');
  const bodyContainer = panel.querySelector('#downloader-panel-body');
  const closeBtn = panel.querySelector('#downloader-close-btn');

  // Drag Panel Event Handlers
  let isDragging = false;
  let offsetX, offsetY;

  dragHandle.addEventListener('mousedown', (e) => {
    isDragging = true;
    offsetX = e.clientX - panel.offsetLeft;
    offsetY = e.clientY - panel.offsetTop;
  });

  document.addEventListener('mousemove', (e) => {
    if (isDragging) {
      panel.style.left = (e.clientX - offsetX) + 'px';
      panel.style.top = (e.clientY - offsetY) + 'px';
      panel.style.right = 'auto';
      panel.style.bottom = 'auto';
    }
  });

  document.addEventListener('mouseup', () => {
    isDragging = false;
  });

  // Close Event
  closeBtn.addEventListener('click', () => {
    panel.style.opacity = '0';
    setTimeout(() => {
      panel.style.display = 'none';
    }, 300);
  });

  // UI state navigation helper
  window.__videoDownloaderOpen = function() {
    panel.style.display = 'flex';
    panel.style.opacity = '1';
    runPageScanner();
  };

  // Log in overlay console
  function overlayLog(msg, type = 'info') {
    const consoleEl = panel.querySelector('.log-console');
    if (!consoleEl) return;
    const line = document.createElement('div');
    line.className = `log-line ${type}`;
    line.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
    consoleEl.appendChild(line);
    consoleEl.scrollTop = consoleEl.scrollHeight;
  }

  // Network Request Interception (Monkey Patching XHR & Fetch)
  const originalFetch = window.fetch;
  window.fetch = async function(...args) {
    const res = await originalFetch.apply(this, args);
    const url = args[0] instanceof Request ? args[0].url : args[0];
    if (typeof url === 'string') {
      inspectUrl(url);
    }
    return res;
  };

  const originalXHROpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method, url, ...rest) {
    if (typeof url === 'string') {
      inspectUrl(url);
    }
    return originalXHROpen.apply(this, [method, url, ...rest]);
  };

  // Inspect dynamic URLs for stream formats
  function inspectUrl(url) {
    if (url.includes('.m3u8') || url.includes('.mpd')) {
      const type = url.includes('.m3u8') ? 'HLS (m3u8)' : 'DASH (mpd)';
      addVideo(url, type);
    }
  }

  // Helper to strip range parameters from video URLs to download the full file
  function cleanVideoUrl(url) {
    try {
      const urlObj = new URL(url);
      urlObj.searchParams.delete('bytestart');
      urlObj.searchParams.delete('byteend');
      urlObj.searchParams.delete('range');
      return urlObj.href;
    } catch (e) {
      return url;
    }
  }

  // Helper: Check if element is visible and in viewport
  function isInViewport(el) {
    const rect = el.getBoundingClientRect();
    const viewHeight = Math.max(document.documentElement.clientHeight, window.innerHeight);
    const viewWidth = Math.max(document.documentElement.clientWidth, window.innerWidth);
    const inViewport = !(rect.bottom < 0 || rect.top > viewHeight || rect.right < 0 || rect.left > viewWidth);
    if (!inViewport) return false;
    if (rect.width === 0 || rect.height === 0) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) {
      return false;
    }
    return true;
  }

  // Helper: Traverse video, source elements and parent datasets to get the original video URL
  function getSourceUrl(video) {
    let src = video.currentSrc || video.src;
    if (src && !src.startsWith('blob:')) {
      return src;
    }
    for (const attr of video.attributes) {
      if (attr.name.startsWith('data-') && (attr.value.includes('.mp4') || attr.value.includes('.m3u8') || attr.value.includes('.mpd'))) {
        if (!attr.value.startsWith('blob:')) return attr.value;
      }
    }
    const sources = video.querySelectorAll('source');
    for (const source of sources) {
      const sSrc = source.src || source.getAttribute('src');
      if (sSrc && !sSrc.startsWith('blob:')) {
        return sSrc;
      }
    }
    let parent = video.parentElement;
    let depth = 0;
    while (parent && depth < 5) {
      for (const attr of parent.attributes) {
        if (attr.name.startsWith('data-') && (attr.value.includes('.mp4') || attr.value.includes('.m3u8') || attr.value.includes('.mpd'))) {
          if (!attr.value.startsWith('blob:')) return attr.value;
        }
      }
      parent = parent.parentElement;
      depth++;
    }
    return '';
  }

  // Helper: Extract actual description or title from nearby posts (Instagram, TikTok, YouTube)
  function getVideoTitle(video) {
    if (video.getAttribute('aria-label')) return video.getAttribute('aria-label');
    if (video.getAttribute('title')) return video.getAttribute('title');
    
    const hostname = window.location.hostname;
    if (hostname.includes('instagram.com')) {
      const article = video.closest('article');
      if (article) {
        const captionEl = article.querySelector('h1, h2, [role="link"], span');
        if (captionEl && captionEl.textContent.trim().length > 3) {
          return captionEl.textContent.trim().substring(0, 60);
        }
      }
      let sibling = video.parentElement;
      while (sibling && sibling !== document.body) {
        const text = sibling.innerText || sibling.textContent;
        if (text && text.trim().length > 5 && text.trim().length < 150) {
          return text.trim().split('\n')[0].substring(0, 60);
        }
        sibling = sibling.parentElement;
      }
    } else if (hostname.includes('youtube.com')) {
      const titleEl = document.querySelector('h1.ytd-watch-metadata, #container h1');
      if (titleEl) return titleEl.textContent.trim();
    } else if (hostname.includes('tiktok.com')) {
      const descEl = document.querySelector('[data-e2e="browse-video-desc"], h1');
      if (descEl) return descEl.textContent.trim().substring(0, 60);
    }
    
    let parent = video.parentElement;
    let depth = 0;
    while (parent && depth < 4) {
      const heading = parent.querySelector('h1, h2, h3, h4');
      if (heading && heading.textContent.trim().length > 3) {
        return heading.textContent.trim().substring(0, 60);
      }
      parent = parent.parentElement;
      depth++;
    }
    return document.title || 'Video Stream';
  }

  // Active video status scanner for bookmarklet
  function checkActiveVideo() {
    const videos = document.querySelectorAll('video');
    let activeUrl = '';
    
    for (const video of videos) {
      const isPlaying = !video.paused && !video.ended && video.readyState >= 2;
      if (isPlaying && isInViewport(video)) {
        activeUrl = cleanVideoUrl(getSourceUrl(video));
        const newTitle = getVideoTitle(video);
        const entry = detectedVideos.find(v => v.url === activeUrl);
        if (entry && newTitle && newTitle !== 'Video Stream') {
          entry.title = newTitle;
        }
        break;
      }
    }
    
    let changed = false;
    detectedVideos.forEach(v => {
      const isAct = v.url === activeUrl;
      if (v.isActive !== isAct) {
        v.isActive = isAct;
        changed = true;
      }
    });
    
    if (changed) {
      const listEl = panel.querySelector('.video-list-container');
      if (listEl) {
        renderScanView();
      }
    }
  }

  // Add detected video to registry
  function addVideo(url, type) {
    // Skip HLS segments (.ts / .m4s) as they must be downloaded via manifest files
    if (url.includes('.ts') || url.includes('.m4s')) return;

    let cleanUrl = url;
    if (url.includes('bytestart=') || url.includes('byteend=') || url.includes('range=')) {
      cleanUrl = cleanVideoUrl(url);
    }

    if (detectedUrls.has(cleanUrl)) return;
    detectedUrls.add(cleanUrl);
    
    let pageTitle = document.title || 'Video Stream';
    pageTitle = pageTitle.replace(/[\\/:*?"<>|]/g, '_');

    detectedVideos.push({
      url: cleanUrl,
      type: type,
      title: pageTitle,
      isActive: false,
      detectedAt: Date.now()
    });

    // Re-render scan list if active
    const listEl = panel.querySelector('.video-list-container');
    if (listEl) {
      renderScanView();
    }
  }

  // Core DOM and Performance scanner
  function runPageScanner() {
    const pageUrl = window.location.href;
    const elements = document.querySelectorAll('video, audio, source');
    
    elements.forEach(el => {
      let src = el.src || el.currentSrc;
      if (!src && el.tagName.toLowerCase() === 'source') {
        src = el.getAttribute('src');
      }
      
      if (!src) return;

      try {
        src = new URL(src, pageUrl).href;
      } catch (e) {
        return;
      }

      const urlObj = new URL(src);
      if (src === pageUrl || 
          src + '/' === pageUrl || 
          urlObj.pathname === '/' || 
          urlObj.pathname === '') {
        return;
      }

      if (src.includes('.html') || src.includes('.js') || src.includes('.css')) {
        return;
      }

      if (src.startsWith('http')) {
        const type = src.includes('.m3u8') ? 'HLS (m3u8)' : 
                     src.includes('.mpd') ? 'DASH (mpd)' : 'Direct Video';
        addVideo(src, type);
      }
    });

    // 2. Scan resource logs in performance buffer
    try {
      const resources = performance.getEntriesByType('resource');
      resources.forEach(res => {
        const url = res.name;
        if (url.includes('.m3u8') || url.includes('.mpd')) {
          const type = url.includes('.m3u8') ? 'HLS (m3u8)' : 'DASH (mpd)';
          addVideo(url, type);
        } else if (url.includes('.mp4') || url.includes('.webm')) {
          const isSegment = url.includes('.ts') || 
                            url.includes('.m4s') || 
                            url.includes('.m4v') || 
                            url.includes('.m4a') || 
                            url.includes('bytestart=') || 
                            url.includes('byteend=') || 
                            url.includes('/fragment/') || 
                            url.includes('/range/') ||
                            (url.includes('mime=video') && url.includes('range='));
          if (!isSegment) {
            addVideo(url, 'MP4/WebM Stream');
          }
        }
      });
    } catch (e) {}

    renderScanView();
  }

  // Renders scanning results page in floating overlay
  function renderScanView() {
    if (detectedVideos.length === 0) {
      bodyContainer.innerHTML = `
        <div class="empty-state">
          <p>Scanning page for media streams...</p>
          <p style="margin-top: 8px; font-size:11px; color:#64748b;">Play the video to trigger network loader.</p>
        </div>
        <div class="action-row">
          <span class="scanner-info">Detected: 0 videos</span>
          <button class="scan-btn" id="overlay-scan-btn">Re-scan DOM</button>
        </div>
      `;
    } else {
      // Sort: Active playing videos to the top, then sort by detected time
      detectedVideos.sort((a, b) => {
        if (a.isActive && !b.isActive) return -1;
        if (!a.isActive && b.isActive) return 1;
        return (b.detectedAt || 0) - (a.detectedAt || 0);
      });

      let cardsHtml = '';
      detectedVideos.forEach((video, index) => {
        const isHls = video.type.includes('HLS') || video.type.includes('m3u8');
        const badgeClass = isHls ? 'badge hls' : 'badge';
        const cardClass = video.isActive ? 'video-card active' : 'video-card';
        const activeBadgeHtml = video.isActive ? `<span class="badge now-playing">🔴 NOW PLAYING</span>` : '';
        const safeTitle = escapeHtml(video.title);
        const safeUrl = escapeHtml(video.url);
        const safeType = escapeHtml(video.type);
        cardsHtml += `
          <div class="${cardClass}">
            <div class="video-title" title="${safeTitle}">${safeTitle}</div>
            <div class="video-meta">
              ${activeBadgeHtml}
              <span class="${badgeClass}">${safeType}</span>
              <span class="video-url" title="${safeUrl}">${safeUrl}</span>
            </div>
            <button class="download-btn" data-index="${index}">🚀 Download Stream</button>
          </div>
        `;
      });

      bodyContainer.innerHTML = `
        <div class="video-list-container" style="display:flex; flex-direction:column; gap:10px;">
          ${cardsHtml}
        </div>
        <div class="action-row">
          <span class="scanner-info">Detected: ${detectedVideos.length} videos</span>
          <button class="scan-btn" id="overlay-scan-btn">Re-scan DOM</button>
        </div>
      `;
    }

    panel.querySelector('#overlay-scan-btn').addEventListener('click', runPageScanner);

    panel.querySelectorAll('.download-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const index = parseInt(e.target.getAttribute('data-index'), 10);
        setupStreamDownload(detectedVideos[index]);
      });
    });
  }

  // Transition UI state to Download Setup (handles Master vs Media parsing)
  async function setupStreamDownload(video) {
    const safeTitle = escapeHtml(video.title);
    const safeUrl = escapeHtml(video.url);
    bodyContainer.innerHTML = `
      <div class="setup-view">
        <div class="video-title" style="font-size:13px; font-weight:600; margin-bottom: 4px;">${safeTitle}</div>
        <div style="font-size: 11px; color:#94a3b8; word-break:break-all;">Source: ${safeUrl}</div>
        <div style="height:1px; background:rgba(255,255,255,0.06); margin:8px 0;"></div>
        
        <div id="setup-controls">
          <p style="font-size:12px; color:#94a3b8;">Analyzing stream details...</p>
        </div>
        
        <div class="log-console" style="margin-top: 10px;">
          <div class="log-line">Initializing stream analyzer...</div>
        </div>
      </div>
    `;

    overlayLog(`Fetching stream manifest...`);
    
    if (!video.url.includes('.m3u8')) {
      // Direct File download setup
      renderDirectSetup(video);
      return;
    }

    try {
      const res = await fetch(video.url);
      if (!res.ok) throw new Error(`HTTP status ${res.status}`);
      const text = await res.text();

      if (text.includes('#EXT-X-STREAM-INF')) {
        // Master Playlist
        overlayLog('Master playlist detected. Extracting variant streams.');
        const lines = text.split('\n');
        const variants = [];
        let currentInfo = null;

        for (let i = 0; i < lines.length; i++) {
          const line = lines[i].trim();
          if (line.startsWith('#EXT-X-STREAM-INF:')) {
            const resMatch = line.match(/RESOLUTION=(\d+x\d+)/);
            const bandwidthMatch = line.match(/BANDWIDTH=(\d+)/);
            currentInfo = {
              resolution: resMatch ? resMatch[1] : 'Unknown Quality',
              bandwidth: bandwidthMatch ? Math.round(parseInt(bandwidthMatch[1], 10) / 1024) + ' kbps' : 'Unknown Bitrate'
            };
          } else if (line && !line.startsWith('#') && currentInfo) {
            currentInfo.url = new URL(line, video.url).href;
            variants.push(currentInfo);
            currentInfo = null;
          }
        }

        if (variants.length > 0) {
          renderHlsMasterSetup(video, variants);
        } else {
          throw new Error('No qualities found in HLS stream.');
        }
      } else {
        // Simple HLS Playlist
        overlayLog('Simple media playlist detected.');
        renderHlsMediaSetup(video, video.url);
      }
    } catch (e) {
      overlayLog(`Analysis failed: ${e.message}`, 'error');
      
      // CORS warning fallback for HLS
      panel.querySelector('#setup-controls').innerHTML = `
        <div style="font-size:12px; color:#fca5a5; margin-bottom: 12px; line-height: 1.5;">
          <strong>⚠️ CORS Bağlantı Engeli (CORS Block):</strong><br>
          Bu site güvenlik önlemleri nedeniyle tarayıcı üzerinden doğrudan veri indirilmesine izin vermiyor.<br><br>
          <strong>Çözüm:</strong> Eklenti sürümümüzü yükleyin! Chrome Eklentisi bu engeli tamamen aşar ve videoyu tek tıkla indirir.
        </div>
        <button class="btn-sub" id="btn-back-scan" style="width:100%;">Geri Dön</button>
      `;
      panel.querySelector('#btn-back-scan').addEventListener('click', renderScanView);
    }
  }

  function renderDirectSetup(video) {
    panel.querySelector('#setup-controls').innerHTML = `
      <p style="font-size:12px; margin-bottom:12px; color:#a7f3d0;">Direct file stream detected. Ready for download.</p>
      <button class="download-btn" id="start-overlay-dl" style="padding:10px 14px;">🚀 Start Download</button>
      <button class="btn-sub" id="btn-back-scan" style="margin-top:8px; width:100%;">Back</button>
    `;
    panel.querySelector('#btn-back-scan').addEventListener('click', renderScanView);
    panel.querySelector('#start-overlay-dl').addEventListener('click', () => {
      startDirectDownload(video.url, video.title);
    });
  }

  function renderHlsMasterSetup(video, variants) {
    let selectOptions = '';
    variants.forEach((v, idx) => {
      selectOptions += `<option value="${idx}">${v.resolution} (${v.bandwidth})</option>`;
    });

    panel.querySelector('#setup-controls').innerHTML = `
      <div style="display:flex; flex-direction:column; gap:8px; margin-bottom:12px;">
        <label class="select-label">Select Video Quality</label>
        <select class="select-input" id="quality-overlay-select">
          ${selectOptions}
        </select>
      </div>
      <button class="download-btn" id="start-overlay-dl" style="padding:10px 14px;">🚀 Start Download</button>
      <button class="btn-sub" id="btn-back-scan" style="margin-top:8px; width:100%;">Back</button>
    `;
    panel.querySelector('#btn-back-scan').addEventListener('click', renderScanView);
    panel.querySelector('#start-overlay-dl').addEventListener('click', () => {
      const idx = parseInt(panel.querySelector('#quality-overlay-select').value, 10);
      executeHlsDownload(variants[idx].url, video.title);
    });
  }

  function renderHlsMediaSetup(video, mediaPlaylistUrl) {
    panel.querySelector('#setup-controls').innerHTML = `
      <p style="font-size:12px; margin-bottom:12px; color:#a7f3d0;">HLS stream detected. Ready for download.</p>
      <button class="download-btn" id="start-overlay-dl" style="padding:10px 14px;">🚀 Start Download</button>
      <button class="btn-sub" id="btn-back-scan" style="margin-top:8px; width:100%;">Back</button>
    `;
    panel.querySelector('#btn-back-scan').addEventListener('click', renderScanView);
    panel.querySelector('#start-overlay-dl').addEventListener('click', () => {
      executeHlsDownload(mediaPlaylistUrl, video.title);
    });
  }

  // Execute direct video download (with progress) in bookmarklet
  async function startDirectDownload(url, title) {
    isPaused = false;
    isCancelled = false;
    renderProgressView(title);
    overlayLog('Initializing direct file download...');
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP status ${response.status}`);
      const contentLength = response.headers.get('content-length');
      const totalBytes = contentLength ? parseInt(contentLength, 10) : 0;
      
      overlayLog(`File size: ${totalBytes ? (totalBytes / 1024 / 1024).toFixed(2) + ' MB' : 'Unknown'}`);

      const reader = response.body.getReader();
      const chunks = [];
      let receivedBytes = 0;
      
      startSpeedCalc();

      while (true) {
        if (isCancelled) {
          overlayLog('Download cancelled.', 'error');
          renderScanView();
          return;
        }
        if (isPaused) {
          await new Promise(r => setTimeout(r, 500));
          continue;
        }

        const { done, value } = await reader.read();
        if (done) break;

        chunks.push(value);
        receivedBytes += value.length;
        bytesDownloaded = receivedBytes;

        const fill = panel.querySelector('#bar-fill-overlay');
        const pctEl = panel.querySelector('#pct-overlay');
        const segEl = panel.querySelector('#seg-overlay');
        
        if (totalBytes > 0) {
          const pct = Math.round((receivedBytes / totalBytes) * 100);
          if (fill) fill.style.width = `${pct}%`;
          if (pctEl) pctEl.textContent = `${pct}%`;
          if (segEl) segEl.textContent = `Downloaded ${(receivedBytes/1024/1024).toFixed(2)} MB`;
        } else {
          if (pctEl) pctEl.textContent = 'Downloading';
          if (segEl) segEl.textContent = `Downloaded ${(receivedBytes/1024/1024).toFixed(2)} MB`;
        }
      }

      clearInterval(speedInterval);
      overlayLog('Assembling video binary...');
      const blob = new Blob(chunks, { type: 'video/mp4' });
      triggerBrowserDownload(blob, `${title}.mp4`);

    } catch (e) {
      overlayLog(`CORS block detected. Direct download failed.`, 'warn');
      
      // CORS Fallback UI for Instagram/Facebook stories
      const controls = panel.querySelector('.progress-view') || bodyContainer;
      clearInterval(speedInterval);
      
      controls.innerHTML = `
        <div style="font-size:12px; line-height:1.5; display:flex; flex-direction:column; gap:10px;">
          <div style="color:#fca5a5; font-weight:600;">⚠️ CORS Engeli Algılandı (CORS Blocked)</div>
          <p style="color:#94a3b8; font-size:11px;">
            Instagram veya ilgili sunucu, bu videonun tarayıcı üzerinden doğrudan JS kodu ile indirilmesini engelliyor.
          </p>
          <div style="background:rgba(6, 182, 212, 0.05); padding:10px; border-radius:8px; border:1px dashed rgba(6,182,212,0.2);">
            <strong>Çözüm A (Kolay):</strong> Eklenti sürümümüzü kurun. Eklenti CORS engelini aşarak doğrudan kaydeder.<br><br>
            <strong>Çözüm B (Manuel):</strong> Videoyu aşağıdaki butondan yeni sekmede açın, ardından sağ tıklayıp <strong>"Videoyu Farklı Kaydet..."</strong> (veya Ctrl+S) diyerek doğrudan bilgisayarınıza kaydedin.
          </div>
          <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" class="download-btn" style="text-decoration:none; padding:10px 14px; text-align:center; display:block;">
            🔗 Videoyu Yeni Sekmede Aç
          </a>
          <button class="btn-sub" id="btn-back-scan" style="width:100%;">Geri Dön</button>
        </div>
      `;
      panel.querySelector('#btn-back-scan').addEventListener('click', renderScanView);
    }
  }

  // Prepare UI for progress
  function renderProgressView(title) {
    bodyContainer.innerHTML = `
      <div class="progress-view">
        <div class="video-title" style="font-size:12px; margin-bottom: 2px;">${escapeHtml(title)}</div>
        <div class="progress-stats">
          <div style="display:flex; flex-direction:column;">
            <span class="percent-val" id="pct-overlay">0%</span>
            <span class="segment-val" id="seg-overlay">Preparing download...</span>
          </div>
          <div class="speed-eta">
            <div>Speed: <span class="speed-highlight" id="spd-overlay">0.0 MB/s</span></div>
            <div>ETA: <span class="speed-highlight" id="eta-overlay">--:--</span></div>
          </div>
        </div>
        <div class="progress-bar-bg">
          <div class="progress-bar-fill" id="bar-fill-overlay"></div>
        </div>
        <div class="control-row">
          <button class="btn-sub" id="pause-overlay-btn">⏸️ Pause</button>
          <button class="btn-sub danger" id="cancel-overlay-btn">⏹️ Cancel</button>
        </div>
        <div class="log-console" style="margin-top: 4px;">
          <div class="log-line">Starting download pipeline...</div>
        </div>
      </div>
    `;

    panel.querySelector('#pause-overlay-btn').addEventListener('click', (e) => {
      isPaused = !isPaused;
      e.target.textContent = isPaused ? '▶️ Resume' : '⏸️ Pause';
      overlayLog(isPaused ? 'Download paused.' : 'Download resumed.');
    });

    panel.querySelector('#cancel-overlay-btn').addEventListener('click', () => {
      if (confirm('Cancel download?')) {
        isCancelled = true;
        downloadRunId++;
        clearInterval(speedInterval);
        renderScanView();
      }
    });
  }

  // Fetch playlist segments and execute HLS concurrent downloader
  async function executeHlsDownload(playlistUrl, title) {
    isPaused = false;
    isCancelled = false;
    renderProgressView(title);
    overlayLog('Downloading media playlist...');

    try {
      const res = await fetch(playlistUrl);
      if (!res.ok) throw new Error(`HTTP status ${res.status}`);
      const text = await res.text();

      // Parse media playlist segments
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

      let seqIdx = mediaSequence;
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
              uri: new URL(info.URI, playlistUrl).href,
              iv: info.IV ? parseHexIV(info.IV) : null
            };
            overlayLog(`Encrypted streams found (AES-128). Key URL will be fetched.`, 'warn');
          } else {
            overlayLog(`Warning: Unknown encryption ${info.METHOD || 'UNKNOWN'}`, 'error');
            currentKey = null;
          }
        } else if (line.startsWith('#EXT-X-MAP:')) {
          const info = parseAttributes(line.substring(11));
          if (info.URI) {
            parsedInitSegmentUrl = new URL(info.URI, playlistUrl).href;
            overlayLog('fMP4 init segment detected.');
          }
        } else if (line.startsWith('#EXTINF:')) {
          currentDuration = parseFloat(line.split(':')[1].split(',')[0]) || 0;
        } else if (!line.startsWith('#')) {
          parsedSegments.push({
            url: new URL(line, playlistUrl).href,
            duration: currentDuration,
            sequence: seqIdx,
            key: currentKey ? { ...currentKey } : null
          });
          seqIdx++;
        }
      }

      activeSegments = parsedSegments;
      initSegmentBuffer = null;
      totalSegmentsCount = activeSegments.length;

      if (totalSegmentsCount === 0) {
        throw new Error('No video segments detected in playlist.');
      }

      if (parsedInitSegmentUrl) {
        overlayLog('Fetching fMP4 init segment...');
        const initRes = await fetch(parsedInitSegmentUrl);
        if (!initRes.ok) throw new Error(`Init segment HTTP ${initRes.status}`);
        initSegmentBuffer = await initRes.arrayBuffer();
      }

      overlayLog(`Found ${totalSegmentsCount} video segments. Downloading...`);

      // Reset State
      downloadRunId++;
      const runId = downloadRunId;
      completedSegmentsCount = 0;
      failedSegmentsCount = 0;
      bytesDownloaded = 0;
      activeDownloadsCount = 0;
      downloadedSegments = new Array(totalSegmentsCount);
      downloadQueue = activeSegments.map((segment, index) => ({
        segment,
        index,
        retries: 0
      }));
      isPaused = false;
      isCancelled = false;
      startTime = Date.now();

      startSpeedCalc();

      // Launch Workers
      for (let i = 0; i < CONCURRENT_DOWNLOADS; i++) {
        bookmarkletWorker(i, runId);
      }

    } catch (e) {
      overlayLog(`Stream fetch error: ${e.message}`, 'error');

      // CORS or fetch error warning
      const controls = panel.querySelector('.progress-view') || bodyContainer;
      clearInterval(speedInterval);

      controls.innerHTML = `
        <div style="font-size:12px; line-height:1.5; display:flex; flex-direction:column; gap:10px;">
          <div style="color:#fca5a5; font-weight:600;">⚠️ CORS Engeli Algılandı</div>
          <p style="color:#94a3b8; font-size:11px;">
            HLS akışı segmentlerine erişim CORS engeli nedeniyle engellendi. Bu durum Instagram, Twitter ve benzeri sitelerde yaygındır.
          </p>
          <div style="background:rgba(139,92,246,0.05); padding:10px; border-radius:8px; border:1px dashed rgba(139,92,246,0.3); color:#c084fc;">
            <strong>Kesin Çözüm:</strong> Chrome Eklentisi sürümümüzü yükleyin. Eklenti CORS engellerine takılmaz ve tüm HLS / m3u8 videolarını sorunsuz bir şekilde birleştirip indirir.
          </div>
          <button class="btn-sub" id="btn-back-scan" style="width:100%;">Geri Dön</button>
        </div>
      `;
      panel.querySelector('#btn-back-scan').addEventListener('click', renderScanView);
    }
  }

  // Concurrent queue worker inside bookmarklet
  async function bookmarkletWorker(workerId, runId) {
    activeDownloadsCount++;

    try {
      while (downloadQueue.length > 0 && !isCancelled && runId === downloadRunId) {
        if (isPaused) {
          await new Promise(r => setTimeout(r, 500));
          continue;
        }

        const item = downloadQueue.shift();
        if (!item) break;

        const { segment, index } = item;
        overlayLog(`Worker ${workerId}: Fetching segment ${index + 1}/${totalSegmentsCount}`);

        try {
          const buffer = await fetchAndDecryptSegment(segment);
          if (isCancelled || runId !== downloadRunId) return;

          downloadedSegments[index] = buffer;
          completedSegmentsCount++;
          bytesDownloaded += buffer.byteLength;

          // Update Progress UI
          const pct = Math.round((completedSegmentsCount / totalSegmentsCount) * 100);
          const fill = panel.querySelector('#bar-fill-overlay');
          const pctEl = panel.querySelector('#pct-overlay');
          const segEl = panel.querySelector('#seg-overlay');

          if (fill) fill.style.width = `${pct}%`;
          if (pctEl) pctEl.textContent = `${pct}%`;
          if (segEl) segEl.textContent = `Downloaded ${completedSegmentsCount} / ${totalSegmentsCount} segments`;

        } catch (e) {
          if (isCancelled || runId !== downloadRunId) return;
          if (item.retries < MAX_RETRIES) {
            item.retries++;
            overlayLog(`Worker ${workerId}: Segment ${index + 1} failed: ${e.message}. Retry ${item.retries}/${MAX_RETRIES}...`, 'warn');
            downloadQueue.push(item);
            await new Promise(r => setTimeout(r, 1000));
          } else {
            failedSegmentsCount++;
            overlayLog(`Worker ${workerId}: Segment ${index + 1} permanently failed: ${e.message}`, 'error');
          }
        }
      }
    } finally {
      if (runId === downloadRunId) {
        activeDownloadsCount--;
        if (activeDownloadsCount === 0 && !isCancelled) {
          finishBookmarkletDownload();
        }
      }
    }
  }

  // Fetch segment + decrypt on active tab context
  async function fetchAndDecryptSegment(segment) {
    const res = await fetch(segment.url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    let buffer = await res.arrayBuffer();

    if (segment.key) {
      const keyInfo = segment.key;
      let keyBytes;

      // Key caching
      if (keyCache.has(keyInfo.uri)) {
        keyBytes = keyCache.get(keyInfo.uri);
      } else {
        overlayLog(`Loading security keys...`);
        const keyRes = await fetch(keyInfo.uri);
        if (!keyRes.ok) throw new Error(`Failed to load keys: ${keyRes.status}`);
        keyBytes = await keyRes.arrayBuffer();
        keyCache.set(keyInfo.uri, keyBytes);
      }

      const iv = keyInfo.iv || getSequenceIV(segment.sequence);
      
      // Import and decrypt via Web Crypto API
      const cryptoKey = await crypto.subtle.importKey(
        'raw',
        keyBytes,
        { name: 'AES-CBC' },
        false,
        ['decrypt']
      );

      buffer = await crypto.subtle.decrypt(
        { name: 'AES-CBC', iv: iv },
        cryptoKey,
        buffer
      );
    }

    return buffer;
  }

  // Periodical speed & ETA updates
  function startSpeedCalc() {
    lastBytesDownloaded = 0;
    if (speedInterval) clearInterval(speedInterval);
    
    speedInterval = setInterval(() => {
      if (isPaused) return;

      const currentBytes = bytesDownloaded;
      const diffBytes = currentBytes - lastBytesDownloaded;
      lastBytesDownloaded = currentBytes;

      const speedMB = (diffBytes / 1024 / 1024).toFixed(2);
      const spdEl = panel.querySelector('#spd-overlay');
      if (spdEl) spdEl.textContent = `${speedMB} MB/s`;

      const etaEl = panel.querySelector('#eta-overlay');
      if (etaEl && diffBytes > 0 && totalSegmentsCount > 0 && completedSegmentsCount > 0) {
        const avg = currentBytes / completedSegmentsCount;
        const remaining = totalSegmentsCount - completedSegmentsCount - failedSegmentsCount;
        if (remaining > 0) {
          const remBytes = avg * remaining;
          const seconds = Math.round(remBytes / diffBytes);

          let displayTime = '--:--';
          if (seconds >= 0) {
            const m = Math.floor(seconds / 60);
            const s = seconds % 60;
            displayTime = `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
          }
          etaEl.textContent = displayTime;
        } else {
          etaEl.textContent = '00:00';
        }
      }
    }, 1000);
  }

  // Combine segments and save file
  function finishBookmarkletDownload() {
    clearInterval(speedInterval);
    const validSegments = downloadedSegments.filter(Boolean);
    if (validSegments.length === 0) {
      overlayLog('Download failed: no segments could be retrieved.', 'error');
      return;
    }

    overlayLog('Assembling media segments...');

    const parts = initSegmentBuffer ? [initSegmentBuffer, ...validSegments] : validSegments;
    const isFmp4 = Boolean(initSegmentBuffer);
    const mergedBlob = new Blob(parts, { type: isFmp4 ? 'video/mp4' : 'video/mp2t' });
    const pageTitle = sanitizeFilename(document.title || 'video_stream');

    triggerBrowserDownload(mergedBlob, `${pageTitle}${isFmp4 ? '.mp4' : '.ts'}`);
  }

  // Trigger file download
  function triggerBrowserDownload(blob, filename) {
    overlayLog('Saving video to host computer...');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    
    bodyContainer.innerHTML = `
      <div style="text-align:center; padding: 20px 10px; display:flex; flex-direction:column; gap:12px;">
        <span style="font-size:36px;">🎉</span>
        <div style="font-size:14px; font-weight:600; color:#10b981;">Download Completed!</div>
        <p style="font-size:12px; color:#94a3b8; line-height:1.5;">The file has been saved to your downloads folder.</p>
        <button class="btn-sub" id="btn-back-scan" style="margin-top:10px; width:100%;">Return to dashboard</button>
      </div>
    `;
    panel.querySelector('#btn-back-scan').addEventListener('click', renderScanView);
  }

  // Trigger scanning initially
  runPageScanner();

  // Periodical active video scanner
  setInterval(checkActiveVideo, 1500);
})();
