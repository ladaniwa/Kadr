'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const read=name=>fs.readFileSync('App/'+name,'utf8');
const main=read('main.m');
const cinema=main.match(/@interface Cinema[^]*?@end/)[0];
assert.doesNotMatch(cinema,/\b(pendingWrites|activeWrites|writer|movieQueue|movies|monitor|imageSession|releaseSession|probeSession|filter|hostFilter|waitingURL|webCommands)\b/);
for(const file of fs.readdirSync('App').filter(n=>/\.[hm]$/.test(n)))
  assert.doesNotMatch(read(file),/Bindings\.h/,file);
for(const script of ['build.ps1','build-mac.sh','tests/simulator.sh','tools/link.js']){
  const source=fs.readFileSync(script,'utf8');
  // The SDK-only JSON share sheet calls CGRectGetMidX/Y for its popover anchor.
  // Keep its CoreGraphics dependency explicit in device and simulator targets.
  if(script==='build-mac.sh' || script==='tests/simulator.sh')
    assert.match(source,/-framework CoreGraphics\b/,script+' must link CoreGraphics');
  for(const file of fs.readdirSync('App').filter(n=>n.endsWith('.m'))){
    const name=file.slice(0,-2);
    const token=script==='build.ps1'?"'"+name+"'":script==='tools/link.js'?'.build/'+name+'.o':'App/'+file;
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
assert.deepEqual(require('../tools/version')(read('Info.plist')),{version:'2.9',build:9,display:'2.9.9'});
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
