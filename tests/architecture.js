'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const read=name=>fs.readFileSync('App/'+name,'utf8');
const main=read('main.m');
const cinema=main.match(/@interface Cinema[^]*?@end/)[0];
assert.doesNotMatch(cinema,/\b(pendingWrites|activeWrites|writer|movieQueue|movies|monitor|imageSession|releaseSession|probeSession|filter|hostFilter|waitingURL|webCommands)\b/);
for(const file of fs.readdirSync('App').filter(n=>/\.[hm]$/.test(n)))
  assert.doesNotMatch(read(file),/Bindings\.h/,file);
for(const obsolete of ['tools/Bindings.h','tools/link.js','tests/objc-layout.js'])
  assert(!fs.existsSync(obsolete),'retired cross tooling: '+obsolete);
const text=file=>fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
const legacy=/KADR_CROSS|Bindings\.h|legacy-abi|objc-layout|rust-lld|tools[\\/]link\.js|aarch64-ios/i;
const windows=text('build.ps1');
assert.doesNotMatch(windows,legacy);
assert.doesNotMatch(windows,/iphoneos|objc|\.m\b|\.o\b|package\.js|xcrun|clang|\$lld\b/i);
assert.match(windows,/^node tools\/resources\.js\nAssert-KadrExit$/m);
assert.match(windows,/\$env:EDGE/);
const cTests=windows.split('\n').filter(line=>/^\s*&\s*\$zig\b/i.test(line));
for(const command of cTests)
  assert.match(command,/^\s*& \$zig cc -target x86_64-windows-gnu [^;]* tests\/[\w-]+\.c -o \.build\/[\w-]+\.exe$/i);
for(const suite of ['gestures','session','metered-policy','archive'])
  assert(cTests.some(line=>line.includes('cc -target x86_64-windows-gnu ') &&
    line.includes(' tests/'+suite+'.c ')),suite+' must run on Windows');
const device=text('build-mac.sh');
assert.match(device,/^xcrun --sdk iphoneos clang -isysroot "\$sdk" -arch arm64 -include tools\/device-build\.h -miphoneos-version-min=16\.0 /m);
assert.match(device,/mktemp -d \.build\/iphoneos\./);
assert.match(device,/ -o "\$device\/Kadr"\nnode tools\/package\.js "\$version" "\$device\/Kadr"/);
assert.match(text('tests/simulator.sh'),/^\s*xcrun --sdk iphonesimulator clang /m);
assert.match(text('tools/package.js'),/require\('\.\/sdk-binary'\)\(exe,process\.argv\[2\]\)/);
assert.match(text('tools/check-release.js'),/require\('\.\/sdk-binary'\)\(raw\)/);
assert.match(text('tools/device-build.h'),/!TARGET_OS_IOS \|\| TARGET_OS_SIMULATOR \|\| !defined\(__arm64__\)/);
for(const script of ['build-mac.sh','tests/simulator.sh']){
  const source=text(script);
  assert.doesNotMatch(source,legacy);
  assert.match(source,/-framework CoreGraphics\b/,script+' must link CoreGraphics');
  for(const file of fs.readdirSync('App').filter(n=>n.endsWith('.m'))){
    const name=file.slice(0,-2);
    const token='App/'+file;
    const imported=script==='tests/simulator.sh' && name==='main';
    assert.equal(source.split(token).length-1,imported?0:1,script+' '+token);
    if(imported)assert.equal(source.split('"$source_file"').length,2);
  }
}
const store=read('KadrStore.m');
assert.match(store,/__weak id<KadrStoreDelegate>/);
assert.match(store,/writer.maxConcurrentOperationCount=1/);
assert.match(store,/activeWrites.count \|\| deleting/);
assert(!main.includes('NSURLSessionDataDelegate') && !main.includes('nw_path_monitor_t'));
const network=read('KadrRequestClient.m'),path=read('KadrPathMonitor.m');
assert.match(path,/revision!=ticket/);
assert.match(path,/nw_path_monitor_cancel/);
assert.match(network,/__weak id<KadrRequestPolicy>/);
for(const field of ['HTTPShouldSetCookies=NO','URLCache=nil','HTTPCookieStorage=nil','URLCredentialStorage=nil'])
  assert.equal(network.split(field).length,3);
assert.match(network,/data.length>262144-imageBody.length/);
assert.match(network,/data.length>524288-releaseBody.length/);
assert(!main.includes('WKWebView *site') && !main.includes('WKContentRuleList *filter'));
const web=read('KadrSiteSession.m');
assert.match(web,/__weak id<KadrSiteHost>/);
assert.match(web,/webCommands.count>=32/);
assert.match(web,/removeScriptMessageHandlerForName:@"sensor"/);
assert.match(web,/seek\[@"paused"\]=@YES/);
assert(!main.includes('movieQueue') && !main.includes('movieTimes'));
const archive=read('KadrArchiveStore.m');
assert.match(archive,/__weak id<KadrArchiveHost>/);
assert.match(archive,/movieThumbSerial!=serial/);
assert.match(archive,/self->movieAsset!=asset/);
assert.match(archive,/AVAssetReferenceRestrictionForbidAll/);
assert.match(archive,/\[url stopAccessingSecurityScopedResource\]/);
assert(!archive.includes('Cinema'));
assert(main.includes('id<KadrPlayerSurface>'));
const surface=read('KadrPlayerSurface.m');
for(const type of ['KadrLensSurface','KadrAVKitSurface'])
  assert(surface.includes('@interface '+type+' : NSObject <KadrPlayerSurface>'));
assert.equal(surface.match(/if\(detached\)return;/g).length>=2,true);
assert.match(surface,/if\(!locked && !screen.player\)screen.player=player/);
assert.match(surface,/lens.video.player=player/);
assert(!surface.includes('[AVPlayer new]'));
assert.deepEqual(require('../tools/version')(read('Info.plist')),{version:'2.9',build:10,display:'2.9.10'});
for(const name of ['PanelCommands.h','PlaybackSession.h'])
  assert(!read(name).includes('canStartPictureInPictureAutomaticallyFromInline'),name);
assert.match(archive,/movieUnder\(file,movieFolder\(\).path\) && movieBytes\(file\)>0 \? movies\[key\] : nil/);
const chrome=read('LensView.h');
assert.match(surface,/\[lens unbindChrome\];[^]*?\[lens removeFromSuperview\]/);
assert.match(chrome,/\[self.tap removeTarget:nil action:NULL\]/);
assert.match(chrome,/\[self removeGestureRecognizer:self.tap\]/);
assert.match(chrome,/\[self.timeline removeTarget:nil action:NULL forControlEvents:UIControlEventValueChanged\]/);
for(const name of ['trackClose','trackDismiss','trackInfo'])
  assert(chrome.includes('[self.'+name+' removeTarget:nil action:NULL forControlEvents:UIControlEventTouchUpInside]'));
assert.equal(chrome.split('[self removeTrackRows];').length-1,2);
assert.match(chrome,/unsigned rgb=lensMatteRGB\(mode\)/);
assert.match(read('KadrPlayerSurface.h'),/static inline unsigned lensMatteRGB/);
console.log('PASS B2 ownership, compile units, chrome teardown, payload bounds and version');
