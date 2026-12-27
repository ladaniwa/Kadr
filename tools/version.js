'use strict';
// iOS shows major.minor.build. GitHub keeps the existing vX.Y-build.N contract.
module.exports = function versionInfo(plist) {
  const display = plist.match(/<key>CFBundleShortVersionString<\/key>\s*<string>(\d+\.\d+(?:\.\d+)?)<\/string>/)[1];
  const build = Number(plist.match(/<key>CFBundleVersion<\/key>\s*<string>(\d+)<\/string>/)[1]);
  const [major, minor, suffix] = display.split('.');
  if (suffix !== undefined && suffix !== String(build)) throw Error('Inconsistent bundle versions');
  return { version: major + '.' + minor, build, display };
};
