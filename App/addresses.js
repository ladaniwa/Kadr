// Validation for the trusted panel. Opening a URL and saving it have different rules.
const Address = (() => {
  const domain = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
  const local = /(?:^|\.)(?:local|internal|localhost|lan|home|home\.arpa|onion)$/;
  const video = /\.(?:m3u8|mp4|m4v|mov)$/i;
  const account =
    /\/(?:account|auth|callback|login|oauth|password|register|reset|session|token|user)(?:[/.;=]|$)/i;
  const signed = /\/(?:access_token|auth_token|signature|sig|bearer|expires|key|secret)(?:[/.;=]|$)/i;

  function host(raw) {
    if (typeof raw !== 'string') return '';
    const name = raw
      .trim()
      .toLowerCase()
      .replace(/^https:\/\//, '')
      .replace(/\/$/, '');
    return name.length <= 150 && domain.test(name) && !local.test(name) ? name : '';
  }

  function https(text) {
    if (typeof text !== 'string' || text.length > 8192 || /[\s\\\x00-\x1f\x7f]/.test(text)) return;
    // Reject ambiguous authority forms before URL normalization strips them.
    const authority = /^https:\/\/([^/?#]+)/i.exec(text)?.[1];
    if (!authority || /[@%]/.test(authority) || /:(?!443$)/.test(authority)) return;
    try {
      const url = new URL(text);
      if (
        !url.username &&
        !url.password &&
        !url.port &&
        url.href.length <= 8192 &&
        host(url.hostname) === url.hostname
      )
        return url;
    } catch {
      return;
    }
  }

  function publicPath(path) {
    try {
      // Check encoded path segments as well as ordinary account routes.
      const decoded = decodeURIComponent(path);
      return (
        !/[?#\\@\x00-\x1f\x7f]/.test(decoded) &&
        !decoded.includes('//') &&
        !/%[0-9a-f]{2}/i.test(decoded) &&
        !account.test(decoded) &&
        !signed.test(decoded)
      );
    } catch {
      return false;
    }
  }

  function homePath(site, input) {
    if (input === '' || input == null) return '';
    if (typeof input !== 'string' || input.startsWith('//') || input.length > 700 || /[?#\\]/.test(input))
      return null;
    const url = https(input.startsWith('/') ? 'https://' + site + input : input);
    if (!url || url.hostname !== site || url.pathname.length > 500 || !publicPath(url.pathname)) return null;
    return url.pathname;
  }

  function bookmark(url) {
    if (!url || url.href.includes('?') || url.pathname === '/' || url.pathname.length > 900 || !publicPath(url.pathname)) return '';
    const episode = url.hash.length <= 100 && /^#t:\d+(?:-[a-z]:\d+)*$/i.test(url.hash);
    return url.href.includes('#') && !episode ? '' : url.href;
  }

  function stableVideo(text) {
    const url = https(text);
    return url &&
      url.href.length <= 1200 &&
      !/[?#]/.test(url.href) &&
      video.test(url.pathname) &&
      publicPath(url.pathname)
      ? url.href
      : '';
  }

  return { host, https, publicPath, homePath, bookmark, stableVideo, isVideo: (path) => video.test(path) };
})();
