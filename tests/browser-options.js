'use strict';
// Keep the explicit Linux/CI executable. Playwright can locate Edge on Windows
// for individual suites run outside build.ps1, without a Chromium download.
module.exports = (env = process.env, platform = process.platform) => {
  if (env.EDGE) return { executablePath: env.EDGE };
  return platform === 'win32' ? { channel: 'msedge' } : {};
};
