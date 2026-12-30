// Universal Video Downloader - Content Script

function isHttpUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url);
}

function getPathnameLower(url) {
  try {
    return new URL(url).pathname.toLowerCase();
  } catch (e) {
    return '';
  }
}

function safeSendMessage(payload) {
  try {
    const p = chrome.runtime.sendMessage(payload);
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        // Content script disconnected or service worker sleeping
      });
    }
  } catch (e) {
    // Ignore invalidated extension context errors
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

// Helper: Traverse video, source elements and parent datasets to get a direct HTTP(S) video URL
function getSourceUrl(video) {
  // 1. Direct src / currentSrc
  const src = video.currentSrc || video.src;
  if (src && !src.startsWith('blob:') && isHttpUrl(src)) {
    return src;
  }

  // 2. Data attributes on video itself
  for (const attr of video.attributes) {
    if (attr.name.startsWith('data-') && (attr.value.includes('.mp4') || attr.value.includes('.m3u8') || attr.value.includes('.mpd'))) {
      if (!attr.value.startsWith('blob:')) return attr.value;
    }
  }

  // 3. Child <source> elements
  const sources = video.querySelectorAll('source');
  for (const source of sources) {
    const sSrc = source.src || source.getAttribute('src');
    if (sSrc && !sSrc.startsWith('blob:')) {
      return sSrc;
    }
  }

  // 4. Ancestor attributes (up to 5 levels)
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

// Helper: Clean range query parameters from video URL
function cleanUrl(url) {
  if (!url) return '';
  try {
    const urlObj = new URL(url, window.location.href);
    urlObj.searchParams.delete('bytestart');
    urlObj.searchParams.delete('byteend');
    urlObj.searchParams.delete('range');
    return urlObj.href;
  } catch (e) {
    return url;
  }
}

// Track active playing video and cache already-scanned inline scripts
let lastActiveUrl = '';
const scannedScripts = new WeakSet();

function reportActiveVideo() {
  const videos = document.querySelectorAll('video');
  let activeVideo = null;

  for (const video of videos) {
    const isPlaying = !video.paused && !video.ended && video.readyState >= 2;
    if (isPlaying && isInViewport(video)) {
      activeVideo = video;
      break;
    }
  }

  if (!activeVideo) {
    let maxArea = 0;
    for (const video of videos) {
      if (isInViewport(video)) {
        const rect = video.getBoundingClientRect();
        const area = rect.width * rect.height;
        if (area > maxArea) {
          maxArea = area;
          activeVideo = video;
        }
      }
    }
  }

  if (activeVideo) {
    const rawUrl = getSourceUrl(activeVideo);
    if (!rawUrl || rawUrl.startsWith('blob:')) return;
    const cleanedUrl = cleanUrl(rawUrl);
    if (!isHttpUrl(cleanedUrl)) return;

    if (cleanedUrl !== lastActiveUrl) {
      lastActiveUrl = cleanedUrl;
      const title = getVideoTitle(activeVideo);

      safeSendMessage({
        action: 'video-active',
        url: cleanedUrl,
        title: title
      });
    }
  }
}

function normalizeScriptUrl(raw) {
  const unescaped = raw.replace(/\\\//g, '/').replace(/[\\)\]}]+$/, '');
  try {
    const parsed = new URL(unescaped);
    if (!isHttpUrl(parsed.href)) return '';
    return parsed.href;
  } catch (e) {
    return '';
  }
}

// Function to scan the DOM for video elements
function scanDOM() {
  const videoUrls = new Set();
  const pageUrl = window.location.href;

  const elements = document.querySelectorAll('video, audio, source');
  elements.forEach((el) => {
    let src = el.src || el.currentSrc;
    if (!src && el.tagName.toLowerCase() === 'source') {
      src = el.getAttribute('src');
    }

    if (!src || src.startsWith('blob:')) return;

    try {
      src = new URL(src, pageUrl).href;
    } catch (e) {
      return;
    }

    if (!isHttpUrl(src)) return;

    const urlObj = new URL(src);
    if (
      src === pageUrl ||
      src + '/' === pageUrl ||
      urlObj.pathname === '/' ||
      urlObj.pathname === ''
    ) {
      return;
    }

    const pathname = urlObj.pathname.toLowerCase();
    if (
      pathname.endsWith('.html') ||
      pathname.endsWith('.js') ||
      pathname.endsWith('.css') ||
      pathname.endsWith('.ts') ||
      pathname.endsWith('.m4s')
    ) {
      return;
    }

    videoUrls.add(src);
  });

  // Check inline script tags for HLS/MP4 patterns (skip already scanned nodes)
  const scriptTags = document.querySelectorAll('script:not([src])');
  const hlsRegex = /https?:\\?\/\\?\/[^\s"'`<>]+?\.m3u8[^\s"'`<>]*/g;
  const mp4Regex = /https?:\\?\/\\?\/[^\s"'`<>]+?\.mp4[^\s"'`<>]*/g;

  scriptTags.forEach((script) => {
    if (scannedScripts.has(script)) return;
    const content = script.textContent;
    if (!content) return;
    scannedScripts.add(script);

    hlsRegex.lastIndex = 0;
    let match;
    while ((match = hlsRegex.exec(content)) !== null) {
      const normalized = normalizeScriptUrl(match[0]);
      if (!normalized || normalized === pageUrl) continue;
      const pathname = getPathnameLower(normalized);
      if (pathname.endsWith('.ts') || pathname.endsWith('.m4s')) continue;
      videoUrls.add(normalized);
    }

    mp4Regex.lastIndex = 0;
    while ((match = mp4Regex.exec(content)) !== null) {
      const normalized = normalizeScriptUrl(match[0]);
      if (!normalized || normalized === pageUrl) continue;
      if (normalized.includes('analytics') || normalized.includes('pixel')) continue;
      const pathname = getPathnameLower(normalized);
      if (pathname.endsWith('.ts') || pathname.endsWith('.m4s')) continue;
      videoUrls.add(normalized);
    }
  });

  if (videoUrls.size > 0) {
    safeSendMessage({
      action: 'report-videos',
      videos: Array.from(videoUrls)
    });
  }
}

// Initial scans & setups
scanDOM();
setTimeout(reportActiveVideo, 500);

// Watch for DOM changes safely (document.body may be null at document_start)
let observerStarted = false;
function startObserver() {
  if (observerStarted) return;
  const target = document.body || document.documentElement;
  if (!target) return;
  observerStarted = true;

  const observer = new MutationObserver((mutations) => {
    let shouldScan = false;
    let shouldCollectImages = false;
    for (const mutation of mutations) {
      if (mutation.addedNodes.length > 0) {
        for (const node of mutation.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE) {
            if (
              node.tagName === 'VIDEO' ||
              node.tagName === 'SOURCE' ||
              (typeof node.querySelector === 'function' && node.querySelector('video, source'))
            ) {
              shouldScan = true;
            }
            if (
              node.tagName === 'IMG' ||
              node.tagName === 'IMAGE' ||
              (typeof node.querySelector === 'function' && node.querySelector('img, image'))
            ) {
              shouldCollectImages = true;
            }
          }
        }
      }
      if (shouldScan && shouldCollectImages) break;
    }

    if (shouldScan) {
      scanDOM();
      setTimeout(reportActiveVideo, 200);
    }
    if (shouldCollectImages && window === window.top) {
      scheduleImageCache();
    }
  });

  observer.observe(target, {
    childList: true,
    subtree: true
  });
}

if (document.body || document.documentElement) {
  startObserver();
} else {
  document.addEventListener('DOMContentLoaded', startObserver, { once: true });
}

document.addEventListener('DOMContentLoaded', () => {
  startObserver();
  scanDOM();
  setTimeout(reportActiveVideo, 300);
});

window.addEventListener('load', () => {
  scanDOM();
  reportActiveVideo();
});

function pickLargestFromSrcset(srcset) {
  if (!srcset) return '';
  const parts = srcset.split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) return '';
  const last = parts[parts.length - 1].split(/\s+/)[0];
  try {
    return new URL(last, window.location.href).href;
  } catch {
    return '';
  }
}

// Cache seen story/slider images so slides removed from DOM during navigation are kept
const cachedPageImages = new Map();
let imageCacheTimer = null;

function scheduleImageCache() {
  if (imageCacheTimer) return;
  imageCacheTimer = setTimeout(() => {
    imageCacheTimer = null;
    collectPageImages();
  }, 500);
}

function collectPageImages() {
  const pushImage = (rawUrl, w, h, alt = '') => {
    if (!rawUrl) return;
    let url = rawUrl;
    try {
      url = new URL(rawUrl, window.location.href).href;
    } catch {
      return;
    }
    if (!isHttpUrl(url) || cachedPageImages.has(url)) return;
    if (w < 120 || h < 120) return;
    const lower = url.toLowerCase();
    if (lower.includes('emoji') || lower.includes('favicon') || lower.includes('sprite')) return;
    cachedPageImages.set(url, {
      url,
      width: w,
      height: h,
      alt: String(alt || '').trim().slice(0, 60)
    });
  };

  // 1. <img> elements (currentSrc, src, data-src, srcset)
  document.querySelectorAll('img').forEach((img) => {
    const rect = img.getBoundingClientRect();
    const w = Math.max(img.naturalWidth || 0, Math.round(rect.width || 0));
    const h = Math.max(img.naturalHeight || 0, Math.round(rect.height || 0));
    const candidates = [
      img.currentSrc,
      img.src,
      img.getAttribute('data-src'),
      pickLargestFromSrcset(img.getAttribute('srcset') || img.getAttribute('data-srcset'))
    ];
    const best = candidates.find((c) => c && !String(c).startsWith('data:'));
    if (best) {
      pushImage(best, w, h, img.alt);
    }
  });

  // 2. <svg><image> elements (used in some Facebook/Instagram cards and stories)
  document.querySelectorAll('svg image').forEach((svgImg) => {
    const rect = svgImg.getBoundingClientRect();
    const w = Math.round(rect.width || 0);
    const h = Math.round(rect.height || 0);
    const href = svgImg.getAttribute('href') || svgImg.getAttribute('xlink:href') || '';
    if (href && !href.startsWith('data:')) {
      pushImage(href, w, h, svgImg.getAttribute('aria-label') || '');
    }
  });

  // 3. CSS background-image elements (used by TikTok/Instagram/Facebook sliders & cards)
  document.querySelectorAll('div, a, span, figure, section, article, li').forEach((el) => {
    const rect = el.getBoundingClientRect();
    const w = Math.round(rect.width || 0);
    const h = Math.round(rect.height || 0);
    if (w < 120 || h < 120) return;
    const bg = window.getComputedStyle(el).backgroundImage;
    if (!bg || bg === 'none' || !bg.includes('url(')) return;
    const regex = /url\((['"]?)(https?:\/\/[^'")]+)\1\)/gi;
    let match;
    while ((match = regex.exec(bg)) !== null) {
      pushImage(match[2], w, h, el.getAttribute('aria-label') || '');
    }
  });

  return Array.from(cachedPageImages.values());
}

// Listen for on-demand scan requests from popup or slideshow studio
try {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message && message.action === 'scan-now') {
      lastActiveUrl = '';
      scanDOM();
      reportActiveVideo();
      sendResponse({ success: true });
    } else if (message && message.action === 'get-page-images') {
      // Only answer from the top-level frame so empty iframes cannot overwrite the response
      if (window !== window.top) return;
      sendResponse({
        success: true,
        title: document.title || 'Slideshow',
        pageUrl: window.location.href,
        pageOrigin: window.location.origin,
        images: collectPageImages()
      });
    }
  });
} catch (e) {
  // Ignore if messaging API is unavailable
}

// Periodic scans
setInterval(scanDOM, 3000);
setInterval(reportActiveVideo, 1500);

// Global event triggers for instant response
document.addEventListener('play', () => {
  setTimeout(reportActiveVideo, 100);
}, true);

document.addEventListener('playing', () => {
  setTimeout(reportActiveVideo, 100);
}, true);
