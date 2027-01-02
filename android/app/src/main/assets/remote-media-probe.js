// A snapshot, not an extractor: inspect only the browser's selected resource on a
// rendered HTML video. No requests, listeners, DOM writes, bridge or frame messages.
// Every result is untrusted; native code rechecks the document, URL, type and grant.
(() => {
  const page = location.href, urls = [], types = [];
  const mp4 = 'video/mp4', hls = 'application/vnd.apple.mpegurl';
  const empty = reason => ({page, urls: [], types: [], reason});
  if (window.self !== window.top || page.length > 4096 || location.protocol !== 'https:') {
    return {page: '', urls: [], types: [], reason: 'unsupported_source'};
  }
  let protectedMedia = false, unsupported = false, waiting = false, unavailableFrame = false;
  let videosLeft = 32, framesLeft = 12;
  const visited = new Set(), clips = new WeakMap();

  function intersect(a, b) {
    const left = Math.max(a.left, b.left), right = Math.min(a.right, b.right);
    const top = Math.max(a.top, b.top), bottom = Math.min(a.bottom, b.bottom);
    return right > left && bottom > top ? {left, right, top, bottom} : null;
  }
  function viewport(view) {
    return {left: 0, top: 0, right: view.innerWidth, bottom: view.innerHeight};
  }
  function box(node, view, clip) {
    if (node.hidden || !node.isConnected) return null;
    if (typeof node.checkVisibility === 'function' &&
        !node.checkVisibility({checkOpacity:true, checkVisibilityCSS:true, contentVisibilityAuto:true})) return null;
    const style = view.getComputedStyle(node);
    if (style.display === 'none' || style.visibility !== 'visible' || Number(style.opacity) === 0) return null;
    let area = intersect(node.getBoundingClientRect(), clip);
    // checkVisibility does not cover overflow clipping. Cache the common ancestors
    // for this snapshot and also catch zero-opacity ancestors on older WebViews.
    let parent = node.parentElement;
    for (let i = 0; area && parent && i < 48; i++, parent=parent.parentElement) {
      let mask = clips.get(parent);
      if (!mask) {
        const s=view.getComputedStyle(parent);
        mask={invisible: s.display==='none' || s.contentVisibility==='hidden' || Number(s.opacity)===0};
        const x=/^(auto|scroll|hidden|clip|overlay)$/.test(s.overflowX);
        const y=/^(auto|scroll|hidden|clip|overlay)$/.test(s.overflowY);
        if (x || y) {
          const b=parent.getBoundingClientRect();
          mask.bounds={left:x?b.left:-Infinity,right:x?b.right:Infinity,
            top:y?b.top:-Infinity,bottom:y?b.bottom:Infinity};
        }
        clips.set(parent,mask);
      }
      if (mask.invisible) return null;
      if (mask.bounds) area=intersect(area,mask.bounds);
    }
    return parent ? null : area;
  }
  function declaredType(type) {
    if (typeof type !== 'string' || type.length > 256) return '';
    const base = type.split(';', 1)[0].trim().toLowerCase();
    if (base === mp4) return mp4;
    if (base === hls || base === 'application/x-mpegurl') return hls;
    return '';
  }
  function typeFor(video, url) {
    const path = url.pathname;
    const suffix = /\.mp4$/i.test(path) ? mp4 : /\.m3u8$/i.test(path) ? hls : '';
    if (video.hasAttribute('src')) return suffix;
    // Only a plain extensionless endpoint. A child type is meaningful exclusively
    // when that child was selected: <video src> takes precedence over its children.
    const leaf = path.slice(path.lastIndexOf('/') + 1);
    if (!suffix && (!/^[a-z0-9_~-]+$/i.test(leaf) || url.href.includes('?'))) return '';
    let matched = '';
    for (let i = 0; i < 16; ++i) {
      const child = video.children[i];
      if (!child) break;
      if (child.localName !== 'source' || child.src !== url.href) continue;
      if (!child.type && suffix) continue;
      const type = declaredType(child.type);
      if (!type || (suffix && type !== suffix) || (matched && matched !== type)) return '';
      matched = type;
    }
    return matched || suffix;
  }
  function inspect(video) {
    if (video.srcObject) { unsupported = true; return; }
    const value = video.currentSrc;
    if (!value) { waiting = true; return; } // Play or metadata selection may set this later.
    if (typeof value !== 'string' || value.length > 4096) { unsupported = true; return; }
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.port || url.username || url.password || url.href.includes('#')) {
      unsupported = true; return;
    }
    const type = typeFor(video, url);
    if (!type) { unsupported = true; return; }
    if (urls.length < 8 && !urls.includes(url.href)) { urls.push(url.href); types.push(type); }
  }
  function childClip(frame, view, visible) {
    // Clip the child's viewport to the visible part of its containing frame.
    // Account for frame borders and CSS scaling without reading its page data.
    const rect = frame.getBoundingClientRect(), sx = rect.width/frame.offsetWidth, sy = rect.height/frame.offsetHeight;
    const x = rect.left + frame.clientLeft*sx, y = rect.top + frame.clientTop*sy;
    const w = frame.clientWidth*sx, h = frame.clientHeight*sy;
    if (!(w > 0 && h > 0)) return null;
    return intersect(viewport(view), {
      left: (visible.left-x)*view.innerWidth/w, right: (visible.right-x)*view.innerWidth/w,
      top: (visible.top-y)*view.innerHeight/h, bottom: (visible.bottom-y)*view.innerHeight/h
    });
  }
  function scan(doc, view, clip, depth) {
    if (visited.has(doc)) return;
    visited.add(doc);
    const videos = doc.getElementsByTagName('video');
    for (let i = 0; videosLeft > 0 && videos[i]; ++i) {
      videosLeft--;
      const video=videos[i];
      try {
        if (video.mediaKeys || video.webkitKeys) { protectedMedia = true; continue; }
        if (box(video, view, clip)) inspect(video);
      } catch (_) { unsupported = true; }
    }
    const frames = doc.getElementsByTagName('iframe');
    for (let i = 0; framesLeft > 0 && frames[i]; ++i) {
      framesLeft--;
      const frame = frames[i];
      try {
        const visible = box(frame, view, clip);
        if (!visible) continue;
        if (depth >= 2) { unavailableFrame = true; continue; }
        // contentDocument is null for a foreign or opaque/sandboxed document. Do not
        // read its location, relay scripts, or inspect iframe URLs for media links.
        const child = frame.contentDocument;
        if (!child) { unavailableFrame = true; continue; }
        const childURL = new URL(child.URL), inner = child.defaultView;
        const inherited = childURL.href === 'about:srcdoc' || childURL.href === 'about:blank';
        if (!inner || (inherited ? inner.origin : childURL.origin) !== location.origin) {
          unavailableFrame = true; continue;
        }
        const next = childClip(frame, inner, visible);
        if (next) scan(child, inner, next, depth+1);
      } catch (_) { unavailableFrame = true; }
    }
  }

  scan(document, window, viewport(window), 0);
  if (protectedMedia) return {...empty('protected_media'), protected: true};
  if (urls.length) return {page, urls, types, reason:'ready'};
  return empty(unsupported ? 'unsupported_source' : waiting ? 'waiting_source' :
    unavailableFrame ? 'embedded_unavailable' : 'no_video');
})()
