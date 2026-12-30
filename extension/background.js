// Universal Video Downloader - Background Service Worker

const STORAGE_KEY = 'detectedVideosByTab';
const MAX_TRACKED_REQUESTS = 2000;

// Map to store detected videos by tab ID: Map<number, Map<string, VideoEntry>>
const detectedVideos = new Map();
// Temporary cache of original Referer/Origin headers keyed by webRequest requestId
const requestHeadersById = new Map();
// Session declarativeNetRequest rule IDs keyed by downloader tab ID
const downloaderRuleByTab = new Map();
// Temporary DNR rule IDs for direct-download requests, keyed by Chrome downloadId
const directDownloadRuleById = new Map();
let directDownloadRuleSeq = 0;
let loadPromise = null;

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

function sanitizeFilename(name) {
  if (typeof name !== 'string') return 'Video Stream';
  const cleaned = name
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 120);
  return cleaned || 'Video Stream';
}

function serializeState() {
  const obj = {};
  detectedVideos.forEach((tabMap, tabId) => {
    const entries = [];
    tabMap.forEach((video) => {
      entries.push(video);
    });
    if (entries.length > 0) {
      obj[String(tabId)] = entries;
    }
  });
  return obj;
}

function saveState() {
  if (!chrome.storage || !chrome.storage.session) return;
  try {
    const p = chrome.storage.session.set({ [STORAGE_KEY]: serializeState() });
    if (p && typeof p.catch === 'function') {
      p.catch(() => {});
    }
  } catch (e) {
    // Ignore storage errors when session storage is unavailable
  }
}

function updateBadge(tabId) {
  if (!tabId || !chrome.action || !chrome.action.setBadgeText) return;
  try {
    const count = detectedVideos.has(tabId) ? detectedVideos.get(tabId).size : 0;
    const text = count > 0 ? String(count > 99 ? '99+' : count) : '';
    const p1 = chrome.action.setBadgeText({ tabId, text });
    if (p1 && typeof p1.catch === 'function') p1.catch(() => {});
    if (count > 0 && chrome.action.setBadgeBackgroundColor) {
      const p2 = chrome.action.setBadgeBackgroundColor({ tabId, color: '#06b6d4' });
      if (p2 && typeof p2.catch === 'function') p2.catch(() => {});
    }
  } catch (e) {
    // Ignore badge errors on closed or restricted tabs
  }
}

function ensureLoaded() {
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    if (!chrome.storage || !chrome.storage.session) return;
    try {
      const data = await chrome.storage.session.get(STORAGE_KEY);
      const saved = data && data[STORAGE_KEY];
      if (!saved || typeof saved !== 'object') return;
      Object.keys(saved).forEach((tabIdStr) => {
        const tabId = parseInt(tabIdStr, 10);
        if (Number.isNaN(tabId)) return;
        const list = saved[tabIdStr];
        if (!Array.isArray(list)) return;
        if (!detectedVideos.has(tabId)) {
          detectedVideos.set(tabId, new Map());
        }
        const tabMap = detectedVideos.get(tabId);
        list.forEach((video) => {
          if (video && isHttpUrl(video.url) && !tabMap.has(video.url)) {
            tabMap.set(video.url, video);
          }
        });
        updateBadge(tabId);
      });
    } catch (e) {
      // Ignore storage read failures
    }
  })();
  return loadPromise;
}

// Helper to determine media type from URL and Content-Type header
function getVideoType(url, contentType = '') {
  const ct = (contentType || '').toLowerCase();
  const pathname = getPathnameLower(url);
  const isManifest = ct.includes('mpegurl') || ct.includes('apple-mpeg') || pathname.endsWith('.m3u8');
  if (isManifest) {
    if (pathname.includes('sublist') || pathname.includes('subtitle') || pathname.includes('caption') || pathname.endsWith('.vtt')) {
      return 'Subtitle (HLS)';
    }
    return 'HLS (m3u8)';
  }
  if (ct.includes('dash+xml') || pathname.endsWith('.mpd')) return 'DASH (mpd)';
  if (ct.includes('video/mp4') || pathname.endsWith('.mp4')) return 'MP4';
  if (ct.includes('video/webm') || pathname.endsWith('.webm')) return 'WebM';
  if (ct.includes('video/ogg') || pathname.endsWith('.ogv')) return 'Ogg';
  if (ct.startsWith('audio/') || pathname.endsWith('.mp3') || pathname.endsWith('.m4a') || pathname.endsWith('.aac') || pathname.endsWith('.wav') || pathname.endsWith('.opus')) {
    return 'Audio';
  }
  return 'Direct Video';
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

// Warm up state on service worker startup
ensureLoaded();

// Capture original Referer and Origin headers so downloader.html can replay them
if (chrome.webRequest && chrome.webRequest.onBeforeSendHeaders) {
  chrome.webRequest.onBeforeSendHeaders.addListener(
    (details) => {
      if (details.tabId < 0 || !Array.isArray(details.requestHeaders)) return;
      let referer = '';
      let origin = '';
      for (const h of details.requestHeaders) {
        if (!h || !h.name) continue;
        const name = h.name.toLowerCase();
        if (name === 'referer') referer = h.value || '';
        else if (name === 'origin') origin = h.value || '';
      }
      if (referer || origin) {
        if (requestHeadersById.size >= MAX_TRACKED_REQUESTS) {
          const oldestKey = requestHeadersById.keys().next().value;
          requestHeadersById.delete(oldestKey);
        }
        requestHeadersById.set(details.requestId, { referer, origin });
      }
    },
    { urls: ['<all_urls>'] },
    ['requestHeaders', 'extraHeaders']
  );

  if (chrome.webRequest.onCompleted) {
    chrome.webRequest.onCompleted.addListener(
      (details) => { requestHeadersById.delete(details.requestId); },
      { urls: ['<all_urls>'] }
    );
  }
  if (chrome.webRequest.onErrorOccurred) {
    chrome.webRequest.onErrorOccurred.addListener(
      (details) => { requestHeadersById.delete(details.requestId); },
      { urls: ['<all_urls>'] }
    );
  }
}

// Monitor response headers to detect videos by MIME type and manifest extensions
chrome.webRequest.onHeadersReceived.addListener(
  (details) => {
    const { url, tabId, responseHeaders, type } = details;
    if (tabId < 0 || !isHttpUrl(url) || !Array.isArray(responseHeaders)) return;

    // Skip scripts, stylesheets, images, and main document frames
    if (type === 'script' || type === 'stylesheet' || type === 'image' || type === 'main_frame') return;

    const pathname = getPathnameLower(url);

    // Skip HLS/DASH stream segments (.ts / .m4s) as they must be downloaded via manifest files
    if (pathname.endsWith('.ts') || pathname.endsWith('.m4s')) return;

    // Find Content-Type header
    const contentTypeHeader = responseHeaders.find((h) => h.name && h.name.toLowerCase() === 'content-type');
    if (!contentTypeHeader || !contentTypeHeader.value) return;
    const contentType = contentTypeHeader.value.toLowerCase();

    // Exclude HTML responses
    if (contentType.includes('text/html')) return;

    const isGenericType = contentType.includes('application/octet-stream') || contentType.includes('text/plain');
    const isManifest =
      contentType.includes('mpegurl') ||
      contentType.includes('apple-mpeg') ||
      contentType.includes('dash+xml') ||
      pathname.endsWith('.m3u8') ||
      pathname.endsWith('.mpd');

    const isDirectVideo =
      contentType.startsWith('video/') ||
      (isGenericType && (pathname.endsWith('.mp4') || pathname.endsWith('.webm') || pathname.endsWith('.ogv')));

    const isDirectAudio =
      contentType.startsWith('audio/') ||
      (isGenericType && (pathname.endsWith('.mp3') || pathname.endsWith('.m4a') || pathname.endsWith('.aac') || pathname.endsWith('.wav') || pathname.endsWith('.opus')));

    if (!isManifest && !isDirectVideo && !isDirectAudio) return;

    // Exclude small direct video/audio assets (micro-animations, UI clicks, trackers under 20KB)
    // Never apply this size filter to .m3u8 / .mpd manifests or partial range chunks (Facebook/Instagram send small first ranges).
    if ((isDirectVideo || isDirectAudio) && !isManifest) {
      const isRangeRequest = url.includes('bytestart=') || url.includes('byteend=') || url.includes('range=');
      if (!isRangeRequest) {
        const contentRangeHeader = responseHeaders.find((h) => h.name && h.name.toLowerCase() === 'content-range');
        const rangeMatch = contentRangeHeader && contentRangeHeader.value
          ? contentRangeHeader.value.match(/\/(\d+)\s*$/)
          : null;
        if (rangeMatch) {
          const totalSize = parseInt(rangeMatch[1], 10);
          if (!Number.isNaN(totalSize) && totalSize < 20480) return;
        } else {
          const contentLengthHeader = responseHeaders.find((h) => h.name && h.name.toLowerCase() === 'content-length');
          if (contentLengthHeader && contentLengthHeader.value) {
            const size = parseInt(contentLengthHeader.value, 10);
            if (!Number.isNaN(size) && size < 20480) return;
          }
        }
      }
    }

    const reqHeaders = requestHeadersById.get(details.requestId) || null;
    const capturedReferer = (reqHeaders && reqHeaders.referer) || details.initiator || '';
    const capturedOrigin = (reqHeaders && reqHeaders.origin) || '';

    ensureLoaded().then(() => {
      chrome.tabs.get(tabId, (tab) => {
        if (chrome.runtime.lastError) return;
        const pageUrl = tab ? tab.url : '';

        let detectedUrl = url;
        if (url.includes('bytestart=') || url.includes('byteend=') || url.includes('range=')) {
          detectedUrl = cleanVideoUrl(url);
        }

        if (!isHttpUrl(detectedUrl)) return;

        // Skip if the media URL is the same as the page URL
        if (detectedUrl === pageUrl || detectedUrl + '/' === pageUrl) return;

        addDetectedVideo(tabId, detectedUrl, contentType, '', {
          referer: capturedReferer || pageUrl,
          origin: capturedOrigin
        });
      });
    });
  },
  { urls: ['<all_urls>'] },
  ['responseHeaders']
);

// Function to add a video to the registry
function addDetectedVideo(tabId, url, contentType = '', title = '', meta = {}) {
  if (!isHttpUrl(url)) return;

  if (!detectedVideos.has(tabId)) {
    detectedVideos.set(tabId, new Map());
  }

  let cleanUrl = url;
  if (url.includes('bytestart=') || url.includes('byteend=') || url.includes('range=')) {
    cleanUrl = cleanVideoUrl(url);
  }
  if (!isHttpUrl(cleanUrl)) return;

  const tabMap = detectedVideos.get(tabId);
  const sanitizedTitle = title ? sanitizeFilename(title) : '';
  const referer = meta && meta.referer ? String(meta.referer) : '';
  const origin = meta && meta.origin ? String(meta.origin) : '';

  if (tabMap.has(cleanUrl)) {
    const entry = tabMap.get(cleanUrl);
    let dirty = false;
    if (sanitizedTitle && sanitizedTitle !== 'Video Stream' && entry.title !== sanitizedTitle) {
      entry.title = sanitizedTitle;
      dirty = true;
    }
    if (referer && !entry.referer) {
      entry.referer = referer;
      dirty = true;
    }
    if (origin && !entry.origin) {
      entry.origin = origin;
      dirty = true;
    }
    if (dirty) saveState();
    return;
  }

  // Register synchronously before chrome.tabs.get to prevent duplicate-insert race conditions
  const newVideo = {
    url: cleanUrl,
    type: getVideoType(cleanUrl, contentType),
    title: sanitizedTitle || 'Video Stream',
    detectedAt: Date.now(),
    isActive: false,
    referer: referer,
    origin: origin
  };
  tabMap.set(cleanUrl, newVideo);
  updateBadge(tabId);
  saveState();

  chrome.tabs.get(tabId, (tab) => {
    if (!sanitizedTitle && !chrome.runtime.lastError && tab && tab.title) {
      const entry = tabMap.get(cleanUrl);
      if (entry && entry.title === 'Video Stream') {
        entry.title = sanitizeFilename(tab.title);
        saveState();
      }
    }

    // Notify popup if active
    chrome.runtime.sendMessage({
      action: 'video-detected',
      tabId: tabId,
      video: tabMap.get(cleanUrl) || newVideo
    }).catch(() => {
      // Ignore error when popup is not open
    });
  });
}

// Handle message requests from popup/content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  ensureLoaded().then(() => {
    if (!message || !message.action) {
      sendResponse({ success: false });
      return;
    }

    if (message.action === 'get-detected-videos') {
      const tabId = message.tabId;
      const list = [];
      if (detectedVideos.has(tabId)) {
        detectedVideos.get(tabId).forEach((value) => {
          list.push(value);
        });
      }
      sendResponse({ videos: list });
    } else if (message.action === 'report-videos') {
      const tabId = sender.tab ? sender.tab.id : null;
      if (tabId && Array.isArray(message.videos)) {
        message.videos.forEach((rawUrl) => {
          if (!isHttpUrl(rawUrl)) return;
          if (rawUrl !== sender.url && rawUrl + '/' !== sender.url) {
            addDetectedVideo(tabId, rawUrl);
          }
        });
      }
      sendResponse({ success: true });
    } else if (message.action === 'clear-videos') {
      const tabId = message.tabId;
      if (detectedVideos.has(tabId)) {
        detectedVideos.get(tabId).clear();
        updateBadge(tabId);
        saveState();
      }
      sendResponse({ success: true });
    } else if (message.action === 'video-active') {
      const tabId = sender.tab ? sender.tab.id : null;
      const cleanedUrl = message.url ? cleanVideoUrl(message.url) : '';
      if (tabId && isHttpUrl(cleanedUrl)) {
        if (!detectedVideos.has(tabId)) {
          detectedVideos.set(tabId, new Map());
        }
        const tabMap = detectedVideos.get(tabId);

        // Mark all others as inactive
        tabMap.forEach((video) => {
          video.isActive = false;
        });

        const cleanTitle = message.title ? sanitizeFilename(message.title) : '';

        if (tabMap.has(cleanedUrl)) {
          const entry = tabMap.get(cleanedUrl);
          entry.isActive = true;
          if (cleanTitle && cleanTitle !== 'Video Stream') {
            entry.title = cleanTitle;
          }
        } else {
          tabMap.set(cleanedUrl, {
            url: cleanedUrl,
            type: getVideoType(cleanedUrl),
            title: cleanTitle || 'Video Stream',
            detectedAt: Date.now(),
            isActive: true
          });
        }

        updateBadge(tabId);
        saveState();

        // Broadcast update to popup UI
        chrome.runtime.sendMessage({
          action: 'video-active-changed',
          tabId: tabId,
          url: cleanedUrl
        }).catch(() => {
          // Ignore errors if popup is closed
        });
      }
      sendResponse({ success: true });
    } else if (message.action === 'register-download-headers') {
      const downloaderTabId = sender.tab ? sender.tab.id : null;
      if (!downloaderTabId || !chrome.declarativeNetRequest || !chrome.declarativeNetRequest.updateSessionRules) {
        sendResponse({ success: false });
        return;
      }

      const referer = typeof message.referer === 'string' ? message.referer : '';
      const origin = typeof message.origin === 'string' ? message.origin : '';
      if (!referer && !origin) {
        sendResponse({ success: false });
        return;
      }

      const ruleId = (downloaderTabId % 100000) + 1000;
      const requestHeaders = [];
      if (referer) {
        requestHeaders.push({ header: 'Referer', operation: 'set', value: referer });
      }
      if (origin) {
        requestHeaders.push({ header: 'Origin', operation: 'set', value: origin });
      } else {
        requestHeaders.push({ header: 'Origin', operation: 'remove' });
      }

      chrome.declarativeNetRequest.updateSessionRules({
        removeRuleIds: [ruleId],
        addRules: [{
          id: ruleId,
          priority: 1,
          action: {
            type: 'modifyHeaders',
            requestHeaders
          },
          condition: {
            tabIds: [downloaderTabId],
            resourceTypes: ['xmlhttprequest', 'other', 'media']
          }
        }]
      }).then(() => {
        downloaderRuleByTab.set(downloaderTabId, ruleId);
        sendResponse({ success: true, ruleId });
      }).catch((err) => {
        sendResponse({ success: false, error: err && err.message ? err.message : 'DNR rule failed' });
      });
    } else if (message.action === 'direct-download') {
      const url = typeof message.url === 'string' ? message.url : '';
      if (!isHttpUrl(url)) {
        sendResponse({ success: false, error: 'Invalid URL' });
        return;
      }

      const type = String(message.type || '').toLowerCase();
      const pathname = getPathnameLower(url);
      let ext = '.mp4';
      if (pathname.endsWith('.webm') || type.includes('webm')) ext = '.webm';
      else if (pathname.endsWith('.mp3')) ext = '.mp3';
      else if (pathname.endsWith('.m4a')) ext = '.m4a';
      else if (pathname.endsWith('.aac')) ext = '.aac';
      else if (pathname.endsWith('.wav')) ext = '.wav';
      else if (pathname.endsWith('.opus')) ext = '.opus';
      else if (pathname.endsWith('.ogv') || pathname.endsWith('.ogg') || type.includes('ogg')) ext = '.ogg';
      else if (pathname.endsWith('.m3u8') || type.includes('m3u8') || type.includes('hls')) ext = '.m3u8';
      else if (pathname.endsWith('.mpd') || type.includes('mpd') || type.includes('dash')) ext = '.mpd';
      else if (type.includes('audio')) ext = '.mp3';

      const base = sanitizeFilename(message.title || 'downloaded_video');
      const filename = base.toLowerCase().endsWith(ext) ? base : `${base}${ext}`;
      const referer = typeof message.referer === 'string' ? message.referer : '';
      const origin = typeof message.origin === 'string' ? message.origin : '';

      const startDownload = (tempRuleId) => {
        chrome.downloads.download(
          {
            url,
            filename,
            saveAs: true
          },
          (downloadId) => {
            if (chrome.runtime.lastError) {
              if (tempRuleId && chrome.declarativeNetRequest && chrome.declarativeNetRequest.updateSessionRules) {
                chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [tempRuleId] }).catch(() => {});
              }
              sendResponse({ success: false, error: chrome.runtime.lastError.message });
            } else {
              if (tempRuleId && downloadId !== undefined) {
                directDownloadRuleById.set(downloadId, tempRuleId);
                // Safety TTL cleanup in case download event is missed
                setTimeout(() => {
                  if (directDownloadRuleById.has(downloadId)) {
                    const rId = directDownloadRuleById.get(downloadId);
                    directDownloadRuleById.delete(downloadId);
                    if (chrome.declarativeNetRequest && chrome.declarativeNetRequest.updateSessionRules) {
                      chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [rId] }).catch(() => {});
                    }
                  }
                }, 60000);
              }
              sendResponse({ success: true, downloadId });
            }
          }
        );
      };

      if ((referer || origin) && chrome.declarativeNetRequest && chrome.declarativeNetRequest.updateSessionRules) {
        directDownloadRuleSeq = (directDownloadRuleSeq + 1) % 50000;
        const tempRuleId = 200000 + directDownloadRuleSeq;
        const requestHeaders = [];
        if (referer) {
          requestHeaders.push({ header: 'Referer', operation: 'set', value: referer });
        }
        if (origin) {
          requestHeaders.push({ header: 'Origin', operation: 'set', value: origin });
        } else {
          requestHeaders.push({ header: 'Origin', operation: 'remove' });
        }

        chrome.declarativeNetRequest.updateSessionRules({
          removeRuleIds: [tempRuleId],
          addRules: [{
            id: tempRuleId,
            priority: 1,
            action: {
              type: 'modifyHeaders',
              requestHeaders
            },
            condition: {
              urlFilter: url,
              resourceTypes: ['other', 'media', 'xmlhttprequest']
            }
          }]
        }).then(() => {
          startDownload(tempRuleId);
        }).catch(() => {
          startDownload(null);
        });
      } else {
        startDownload(null);
      }
    } else {
      sendResponse({ success: false });
    }
  });
  return true;
});

// Clean up temporary direct-download DNR rules when download finishes
if (chrome.downloads && chrome.downloads.onChanged) {
  chrome.downloads.onChanged.addListener((delta) => {
    if (!delta || !directDownloadRuleById.has(delta.id)) return;
    const state = delta.state && delta.state.current;
    if (state === 'complete' || state === 'interrupted') {
      const ruleId = directDownloadRuleById.get(delta.id);
      directDownloadRuleById.delete(delta.id);
      if (chrome.declarativeNetRequest && chrome.declarativeNetRequest.updateSessionRules) {
        chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [ruleId] }).catch(() => {});
      }
    }
  });
}

// Clean up when tab is closed
chrome.tabs.onRemoved.addListener((tabId) => {
  ensureLoaded().then(() => {
    if (detectedVideos.delete(tabId)) {
      saveState();
    }
  });
  if (downloaderRuleByTab.has(tabId)) {
    const ruleId = downloaderRuleByTab.get(tabId);
    downloaderRuleByTab.delete(tabId);
    if (chrome.declarativeNetRequest && chrome.declarativeNetRequest.updateSessionRules) {
      chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [ruleId] }).catch(() => {});
    }
  }
});

// Clean up on tab navigation to keep list fresh and prevent historic pollution
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url) {
    ensureLoaded().then(() => {
      if (detectedVideos.delete(tabId)) {
        saveState();
      }
      updateBadge(tabId);
    });
  }
});
