// Invoked only by the native "Open in Kadr" button. No polling, network APIs, frames,
// script parsing, bridge or DOM mutation. The native side revalidates every result.
(() => {
  const page = location.href, urls = [];
  let protectedVideo = false;
  if (window.self !== window.top || page.length > 4096) return {page: '', urls};
  const videos = document.querySelectorAll('video');
  for (let i = 0; i < Math.min(videos.length, 32) && urls.length < 8; i++) {
    const v = videos[i];
    try {
      if (v.mediaKeys || v.webkitKeys) { protectedVideo = true; continue; }
      if (v.hidden || v.srcObject) continue;
      if (typeof v.checkVisibility === 'function' &&
          !v.checkVisibility({checkOpacity:true, checkVisibilityCSS:true})) continue;
      const rect = v.getBoundingClientRect(), style = getComputedStyle(v);
      if (rect.width < 1 || rect.height < 1 || style.display === 'none' ||
          style.visibility !== 'visible' || Number(style.opacity) === 0) continue;
      const value = v.currentSrc;
      if (typeof value !== 'string' || value.length === 0 || value.length > 4096) continue;
      const url = new URL(value);
      if (url.protocol !== 'https:' ||
          url.username || url.password || url.hash || !/\.(mp4|m3u8)$/i.test(url.pathname)) continue;
      if (!urls.includes(url.href)) urls.push(url.href);
    } catch (_) { /* An unsupported element does not invalidate a separate clear video. */ }
  }
  return protectedVideo ? {page, urls, protected: true} : {page, urls};
})()
