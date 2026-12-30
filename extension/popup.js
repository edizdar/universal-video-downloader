// Universal Video Downloader - Popup Script

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const t = (k) => (window.UVD_I18N ? window.UVD_I18N.t(k) : k);
let lastRenderedVideos = [];

document.addEventListener('DOMContentLoaded', async () => {
  const container = document.getElementById('video-list-container');
  const clearBtn = document.getElementById('clear-btn');
  const slideshowBtn = document.getElementById('slideshow-btn');
  const helpLink = document.getElementById('help-link');

  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!activeTab) return;

  const tabId = activeTab.id;

  function renderVideos(videos) {
    lastRenderedVideos = Array.isArray(videos) ? videos : [];
    container.innerHTML = '';

    if (!videos || videos.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <span class="empty-icon">🔍</span>
          <p class="empty-text">${t('emptyState')}</p>
        </div>
      `;
      return;
    }

    // Sort: Active playing videos first, then video streams before subtitles, then by detected time
    videos.sort((a, b) => {
      if (a.isActive && !b.isActive) return -1;
      if (!a.isActive && b.isActive) return 1;
      const aSub = (a.type || '').toLowerCase().includes('subtitle');
      const bSub = (b.type || '').toLowerCase().includes('subtitle');
      if (aSub !== bSub) return aSub ? 1 : -1;
      return b.detectedAt - a.detectedAt;
    });

    videos.forEach((video) => {
      const item = document.createElement('div');
      item.className = video.isActive ? 'video-item active' : 'video-item';

      const videoType = video.type || 'Direct Video';
      const videoTitle = video.title || 'Video Stream';
      const videoUrl = video.url || '';

      const isHls = videoType.includes('HLS') || videoType.includes('m3u8');
      const isDash = videoType.includes('DASH') || videoType.includes('mpd');
      const isAudio = videoType.toLowerCase().includes('audio');
      const badgeClass = isHls ? 'badge hls' : isAudio ? 'badge audio' : 'badge';

      // We can preview direct MP4/WebM videos (never audio/HLS/DASH)
      const canPreview = !isHls && !isDash && !isAudio;

      const safeTitle = escapeHtml(videoTitle);
      const safeUrl = escapeHtml(videoUrl);
      const safeType = escapeHtml(videoType);

      let previewHtml = '';
      if (canPreview) {
        previewHtml = `
          <div class="video-preview-container">
            <video class="video-preview" src="${safeUrl}" muted preload="metadata" loop></video>
            <span class="preview-overlay">${escapeHtml(t('previewHover'))}</span>
          </div>
        `;
      }

      const activeBadgeHtml = video.isActive
        ? `<span class="badge now-playing">${escapeHtml(t('nowPlaying'))}</span>`
        : '';

      const buttonsHtml = (isHls || isDash)
        ? `
          <div class="btn-row">
            <button class="download-btn tab-download-btn" data-url="${encodeURIComponent(videoUrl)}" data-title="${encodeURIComponent(videoTitle)}" data-type="${encodeURIComponent(videoType)}" data-referer="${encodeURIComponent(video.referer || '')}" data-origin="${encodeURIComponent(video.origin || '')}">
              ${escapeHtml(t('downloaderTab'))}
            </button>
            <button class="download-btn secondary direct-download-btn" data-url="${encodeURIComponent(videoUrl)}" data-title="${encodeURIComponent(videoTitle)}" data-type="${encodeURIComponent(videoType)}" data-referer="${encodeURIComponent(video.referer || '')}" data-origin="${encodeURIComponent(video.origin || '')}">
              ${escapeHtml(t('directShort'))}
            </button>
          </div>
        `
        : `
          <div class="btn-row">
            <button class="download-btn direct-download-btn" data-url="${encodeURIComponent(videoUrl)}" data-title="${encodeURIComponent(videoTitle)}" data-type="${encodeURIComponent(videoType)}" data-referer="${encodeURIComponent(video.referer || '')}" data-origin="${encodeURIComponent(video.origin || '')}">
              ${escapeHtml(t('directDownload'))}
            </button>
            <button class="download-btn secondary tab-download-btn" data-url="${encodeURIComponent(videoUrl)}" data-title="${encodeURIComponent(videoTitle)}" data-type="${encodeURIComponent(videoType)}" data-referer="${encodeURIComponent(video.referer || '')}" data-origin="${encodeURIComponent(video.origin || '')}">
              ${escapeHtml(t('tabShort'))}
            </button>
          </div>
        `;

      item.innerHTML = `
        ${previewHtml}
        <div class="video-info">
          <div class="video-title" title="${safeTitle}">${safeTitle}</div>
          <div class="video-meta">
            ${activeBadgeHtml}
            <span class="${badgeClass}">${safeType}</span>
            <span class="video-url" title="${safeUrl}">${safeUrl}</span>
          </div>
        </div>
        ${buttonsHtml}
      `;

      // Setup Hover-to-Play triggers for previews
      if (canPreview) {
        const videoPreview = item.querySelector('.video-preview');
        const previewContainer = item.querySelector('.video-preview-container');
        if (videoPreview) {
          videoPreview.addEventListener('loadedmetadata', () => {
            previewContainer.classList.add('has-preview');
          });
          videoPreview.addEventListener('error', () => {
            previewContainer.classList.remove('has-preview');
          });

          item.addEventListener('mouseenter', () => {
            if (previewContainer.classList.contains('has-preview')) {
              videoPreview.play().catch(() => {});
            }
          });
          item.addEventListener('mouseleave', () => {
            if (previewContainer.classList.contains('has-preview')) {
              videoPreview.pause();
              videoPreview.currentTime = 0;
            }
          });
        }
      }

      const tabBtn = item.querySelector('.tab-download-btn');
      if (tabBtn) {
        tabBtn.addEventListener('click', (e) => {
          const targetBtn = e.currentTarget;
          const url = decodeURIComponent(targetBtn.getAttribute('data-url'));
          const title = decodeURIComponent(targetBtn.getAttribute('data-title'));
          const type = decodeURIComponent(targetBtn.getAttribute('data-type') || '');
          const referer = decodeURIComponent(targetBtn.getAttribute('data-referer') || '');
          const origin = decodeURIComponent(targetBtn.getAttribute('data-origin') || '');

          const downloaderUrl = chrome.runtime.getURL('downloader.html') +
            `?url=${encodeURIComponent(url)}&title=${encodeURIComponent(title)}&type=${encodeURIComponent(type)}` +
            `&referer=${encodeURIComponent(referer)}&origin=${encodeURIComponent(origin)}`;

          chrome.tabs.create({ url: downloaderUrl });
        });
      }

      const directBtn = item.querySelector('.direct-download-btn');
      if (directBtn) {
        directBtn.addEventListener('click', (e) => {
          const targetBtn = e.currentTarget;
          const originalText = targetBtn.textContent;
          const url = decodeURIComponent(targetBtn.getAttribute('data-url'));
          const title = decodeURIComponent(targetBtn.getAttribute('data-title'));
          const type = decodeURIComponent(targetBtn.getAttribute('data-type') || '');
          const referer = decodeURIComponent(targetBtn.getAttribute('data-referer') || '');
          const origin = decodeURIComponent(targetBtn.getAttribute('data-origin') || '');

          targetBtn.disabled = true;
          targetBtn.textContent = t('starting');
          targetBtn.classList.remove('success', 'error');

          chrome.runtime.sendMessage(
            {
              action: 'direct-download',
              url,
              title,
              type,
              referer,
              origin
            },
            (response) => {
              if (chrome.runtime.lastError || !response || !response.success) {
                targetBtn.classList.add('error');
                targetBtn.textContent = t('failedTryTab');
                targetBtn.disabled = false;
                return;
              }
              targetBtn.classList.add('success');
              targetBtn.textContent = t('started');
              setTimeout(() => {
                targetBtn.classList.remove('success');
                targetBtn.textContent = originalText;
                targetBtn.disabled = false;
              }, 2000);
            }
          );
        });
      }

      container.appendChild(item);
    });
  }

  function loadVideos() {
    chrome.runtime.sendMessage({ action: 'get-detected-videos', tabId: tabId }, (response) => {
      if (chrome.runtime.lastError || !response) {
        renderVideos([]);
        return;
      }
      renderVideos(response.videos || []);
    });
  }

  // Trigger an on-demand scan on the active tab when popup opens
  chrome.tabs.sendMessage(tabId, { action: 'scan-now' }).catch(() => {
    // Ignore tabs where content script is not injected (e.g. chrome://)
  });

  loadVideos();

  chrome.runtime.onMessage.addListener((message) => {
    if (message.action === 'video-detected' && message.tabId === tabId) {
      loadVideos();
    } else if (message.action === 'video-active-changed' && message.tabId === tabId) {
      loadVideos();
    }
  });

  clearBtn.addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'clear-videos', tabId: tabId }, () => {
      renderVideos([]);
    });
  });

  if (slideshowBtn) {
    slideshowBtn.addEventListener('click', () => {
      const slideshowUrl = chrome.runtime.getURL('slideshow.html') + `?tabId=${encodeURIComponent(String(tabId))}`;
      chrome.tabs.create({ url: slideshowUrl });
    });
  }

  if (window.UVD_I18N) {
    window.UVD_I18N.onChange(() => renderVideos(lastRenderedVideos));
  }

  helpLink.addEventListener('click', (e) => {
    e.preventDefault();
    const instructionsUrl = chrome.runtime.getURL('instructions.html');
    chrome.tabs.create({ url: instructionsUrl });
  });
});
