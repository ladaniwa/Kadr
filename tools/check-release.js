// Offline checks for this project's small, locally generated ZIP and unsigned IPA.
// --tracked also compares source entries with the current repository checkout.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const zlib=require('node:zlib');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const ipaFiles=new Set(['Info.plist','Kadr','AppIcon60x60@2x.png','AppIcon60x60@3x.png','hosts.json','ads.js','AdAway.txt',
 'ru.lproj/InfoPlist.strings','en.lproj/InfoPlist.strings','Panel.html','sensor.js','rules.json','PrivacyInfo.xcprivacy']);
const paths=[process.cwd(),os.homedir(),process.env.USERPROFILE,process.env.TEMP,process.env.TMPDIR]
  .filter(v=>v&&v.length>4).flatMap(v=>[v,v.replaceAll('\\','/')]);
const account=[os.hostname(),os.userInfo().username].filter(v=>v&&v.length>=4);
const flags=[
  [/([A-Z]:[\\/]+(?:Users|Documents and Settings)[\\/]|\/Users\/|\/home\/[^/]+\/|\/private\/var\/folders\/)/i,'local home path'],
  [/-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/,'private key'],
  [/\b(?:github_pat_|gh[pousr]_|sk-proj-)[\w-]{20,}/,'access token pattern'],
  [/https?:\/\/[^\s/@"'<>]+:[^\s/@"'<>]+@/i,'URL containing credentials'],
  [/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i,'unrecognized email address']
];
// Match only exact source lines, generated filter expressions and header literals.
function publicLiterals(text){
  const id='ag'+'ent';
  const header='User-'+'Ag'+'ent';
  text=text.replaceAll('\0'+header+'\0','\0\0').replaceAll('@"'+header+'":@"Kadr-iOS"','');
  for(const domain of [id+'.aralego.com',id+'.tamedia.com.tw','js-'+id+'.newrelic.com']){
    text=text.replaceAll('\n'+domain+'\n','\n\n').replaceAll('\n'+domain+'\r\n','\n\r\n')
      .replaceAll('"url-filter":"^https?://'+domain.replaceAll('.','\\\\.')+'/"','');
  }
  return text;
}
// The hosted Linux account also occurs in workflow expressions, dependencies
// and existing simulator diagnostics. Only remove these exact source literals.
const hostedUser='run'+'ner';
function sourceLiterals(name,text){
  const fixed={
    '.github/workflows/build.yml':["if: @.os == 'Windows'","if: @.os == 'macOS'",
      'app.ladaniwa.kadr.foundation.test/androidx.test.@.AndroidJUnitRunner'],
    'android/app/build.gradle':['androidx.test.@.AndroidJUnitRunner','androidx.test:@:1.7.0'],
    'android/app/src/androidTest/java/app/ladaniwa/kadr/PlaybackTest.kt':['import org.junit.@.RunWith'],
    'android/app/src/androidTest/java/app/ladaniwa/kadr/LifecycleBoundaryTest.kt':['import org.junit.@.RunWith'],
    'android/app/src/androidTest/java/app/ladaniwa/kadr/HorizonShellTest.kt':['import org.junit.@.RunWith'],
    'android/app/src/androidTest/java/app/ladaniwa/kadr/PlayerOverlayTest.kt':['import org.junit.@.RunWith'],
    'android/app/src/androidTest/java/app/ladaniwa/kadr/LocalAudioStudioTest.kt':['import org.junit.@.RunWith'],
    'android/app/src/androidTest/java/app/ladaniwa/kadr/LocalTlsDecoderTest.kt':['import org.junit.@.RunWith'],
    'android/app/src/androidTest/java/app/ladaniwa/kadr/PlayerWindowRegressionTest.kt':['import org.junit.@.RunWith'],
    'android/app/src/androidTest/java/app/ladaniwa/kadr/RemoteHandoffRegressionTest.kt':['import org.junit.@.RunWith'],
    'android/app/src/androidTest/java/app/ladaniwa/kadr/SubtitleGeometryRegressionTest.kt':['import org.junit.@.RunWith'],
    'android/app/src/androidTest/fixtures/b5-qa.md':['app.ladaniwa.kadr.foundation.test/androidx.test.@.AndroidJUnitRunner'],
    'tests/simulator-archive.m':['this @ actually made','root/special @ exercised','@ did not enforce unreadable mode'],
    'tests/simulator-lens.m':['A slow @ may hide chrome']
  };
  for(const literal of fixed[name]||[])text=text.replaceAll(literal.replace('@',hostedUser),'');
  return text;
}
function inspect(buf,identifiers=account,sourceName=''){
  for(const encoding of ['utf8','utf16le']){
    for(const offset of encoding==='utf16le'?[0,1]:[0]){
      let text=buf.subarray(offset).toString(encoding).replace(/AppIcon60x60@[23]x\.png/g,'').replaceAll('noreply@openai.com','')
        .replaceAll('evil.org@rezka.fi','').replaceAll('name:pass@example.org','');
      // Explicitly allow only synthetic negative URL cases and the standard HTTP header literal.
      if(sourceName==='android/app/src/test/java/app/ladaniwa/kadr/KadrRemoteUrlsTest.java')
        for(const literal of ['https://user:pw'+'@watch.example.org/v','https://watch.example.org%2f'+'@evil.example.org','https://token'+'@watch.example.org/key','https://user'+'@media.example.org/one.ts'])
          text=text.replaceAll(literal,'');
      if(sourceName==='android/app/src/test/java/app/ladaniwa/kadr/RemoteHandoffTest.kt')
        text=text.replaceAll('https://user'+'@site.example.org/a.mp4','');
      if(sourceName==='android/app/src/test/java/app/ladaniwa/kadr/SavedSiteOriginsTest.java')
        text=text.replaceAll('https://u:p'+'@example.org/','');
      if(sourceName==='android/app/src/main/java/app/ladaniwa/kadr/KadrRemoteBoundary.java')
        text=text.replaceAll('.header("User-'+'Ag'+'ent","Kadr")','');
      const lower=text.toLowerCase();
      for(const v of paths)assert(!lower.includes(v.toLowerCase()),'local build path');
      for(const a of identifiers){
        const checked=a==='ag'+'ent'?publicLiterals(text):
          a===hostedUser && sourceName?sourceLiterals(sourceName,text):text;
        const pattern=a.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
        assert(!new RegExp('(^|[^a-z0-9])'+pattern+'([^a-z0-9]|$)','i').test(checked),'local identifier');
      }
      for(const [pattern,reason] of flags)assert(!pattern.test(text),reason);
    }
  }
}
function checkImage(data){
  assert.equal(data.toString('hex',0,8),'89504e470d0a1a0a');
  let i=8;
  while(i<data.length){
    const kind=data.toString('ascii',i+4,i+8);
    assert(!['eXIf','tEXt','zTXt','iTXt','tIME'].includes(kind),'PNG has descriptive metadata');
    i+=data.readUInt32BE(i)+12;
  }
  assert.equal(i,data.length);
}
// A valid symbol name with the wrong two-level namespace ordinal can
// prevent dyld from starting the app; verify the actual SDK-linked imports.
function checkRuntimeImports(raw){
  const u=i=>raw.readUInt32LE(i);
  const string=i=>raw.toString('ascii',i,raw.indexOf(0,i));
  const libraries=[null];
  let table;
  for(let p=32;p<32+u(20);p+=u(p+4)){
    assert(u(p+4)>=8 && p+u(p+4)<=32+u(20));
    if(u(p)===2)table=p; // LC_SYMTAB
    if([0xc,0x80000018,0x8000001f,0x20,0x80000023].includes(u(p)))
      libraries.push(string(p+u(p+8)));
  }
  assert(table,'Missing Mach-O symbol table');
  for(let j=u(table+8);j<u(table+8)+16*u(table+12);j+=16){
    if((raw[j+4]&0x0e)!==0)continue;
    const name=string(u(table+16)+u(j));
    if(/^_OBJC_(?:META)?CLASS_\$_NSObject$/.test(name) || name==='_objc_retainBlock')
      assert.equal(libraries[raw[j+7]],'/usr/lib/libobjc.A.dylib','Wrong runtime library for '+name);
  }
}
// Source-only additions. Never include IDE state, debug signing keys or build outputs.
const androidSource = new Set([
  '.gitignore','README.md','settings.gradle','gradle.properties','gradlew','gradlew.bat',
  'gradle/wrapper/gradle-wrapper.jar','gradle/wrapper/gradle-wrapper.properties',
  'make-demo.py','panel/build.js','panel/panel.html','panel/foundation.js','panel/foundation.css','panel/dusk.webp',
  'app/build.gradle','app/src/main/AndroidManifest.xml','app/src/main/res/drawable/icon.xml',
  'app/src/main/res/raw/dusk.mp4','app/src/main/res/values/theme.xml','app/src/androidTest/assets/library-probe.mp4',
  'app/src/androidTest/assets/player-tracks-probe.mp4','app/src/androidTest/fixtures/generate-player-probe.sh',
  'app/src/main/java/app/ladaniwa/kadr/PlayerWindowPolicy.java','app/src/test/java/app/ladaniwa/kadr/PlayerWindowPolicyTest.java',
  'app/src/main/assets/remote-media-probe.js','app/src/androidTest/assets/kadr-qa-geometry.ts','app/src/androidTest/assets/track-names-chapters-probe.mp4','app/src/androidTest/fixtures/b5-qa.md','app/src/androidTest/assets/subtitle-geometry-probe.mp4','app/src/androidTest/fixtures/generate-subtitle-geometry-probe.sh',
  ...['BrowserAdRules','BrowserBarLayout','FullscreenOrientation','PlayerChromeLayout','KadrRemoteBoundary','KadrRemoteFailure','KadrRemoteSession','KadrRemoteTransport','KadrRemoteUrls','KadrRemoteOrigins','SavedSiteOrigins','SubtitleGeometry','KadrRemoteNetworkPolicy','KadrRemoteCalls','KadrRemoteCleanup','Mp4TrackCatalog'].map(k=>'app/src/main/java/app/ladaniwa/kadr/'+k+'.java'),
  ...['BrowserAdRulesTest','BrowserBarLayoutTest','FullscreenOrientationTest','PlayerChromeLayoutTest','KadrRemoteBoundaryTest','KadrRemoteUrlsTest','KadrRemoteNetworkPolicyTest','KadrRemoteCallsTest','Mp4TrackCatalogTest','SavedSiteOriginsTest','SubtitleGeometryTest'].map(k=>'app/src/test/java/app/ladaniwa/kadr/'+k+'.java'),
  ...['Codec','Session','MainActivity','LocalVideo','DocumentValidation','PanelHost','PlaybackController','PlaybackState','SafePreferencesStore','KadrHome','KadrScreens',
      'KadrLibraryModels','KadrLibraryScreen','KadrLibraryStore','LibraryDocumentImporter','LibraryImportPolicy','LibraryManager',
      'NativePlayerPlatform','PlayerSystemSession','KadrPlayerGestures','PlayerControlPolicy','KadrPlayerGlyph','KadrPlayerMenus','KadrPlayerOverlay','KadrTrackSelector','PlayerTrackModels','LocalTrackTitleProbe','PlayerChromeToolbar','PlayerNavigationWindow','RemotePlaybackMetrics','KadrRemoteBrowser','BrowserAdPreference','KadrThemeSetting','ThemePreference','ThemePreferenceStore','KadrBrowserFilterSetting','RemoteBrowserChrome','BrowserChromeIcon','RemoteDiscovery','RemoteDocumentState','RemoteBrowsingPolicy','RemoteCookiePersistence','SavedSiteShelf','PlayerSubtitleSurface','RemoteWeb','RemoteHost','RemotePlayback','design/KadrTheme','design/KadrComponents'].map(k=>'app/src/main/java/app/ladaniwa/kadr/'+k+'.kt'),
  ...['HostTest','ContractTest','LocalVideoTest','DocumentValidationTest','PlaybackStateTest','SafePreferencesStoreTest',
      'KadrLibraryStoreTest','LibraryImportPolicyTest','LibraryImportWorkersTest','PlayerControlPolicyTest','PlayerTrackModelsTest','PlayerOverlayProjectionTest','RemotePlaybackMetricsTest','RemoteDiscoveryTest','ThemePreferenceTest','RemoteDocumentStateTest','RemoteBrowsingPolicyTest','RemotePlaybackTest','RemoteHandoffTest'].map(k=>'app/src/test/java/app/ladaniwa/kadr/'+k+'.kt'),
  ...['ThemePreferenceUiTest','BrowserFilterSettingTest','RemoteBrowserChromeTest','PlaybackTest','LifecycleBoundaryTest','HorizonUi','HorizonShellTest','DurableSafChecks','PlayerOverlayTest','LocalAudioStudioTest','LocalTlsDecoderTest','PlayerWindowRegressionTest','RemoteHandoffRegressionTest','SubtitleGeometryRegressionTest'].map(k=>'app/src/androidTest/java/app/ladaniwa/kadr/'+k+'.kt')
].map(k=>'android/'+k));
function check(file,tracked=false){
  const ipa=file.endsWith('.ipa');
  assert(ipa||file.endsWith('.zip'),'Expected a release archive');
  const data=fs.readFileSync(file);
  const u=i=>data.readUInt32LE(i), short=i=>data.readUInt16LE(i);
  const end=data.lastIndexOf(Buffer.from('504b0506','hex'));
  assert(end>=0 && end+22===data.length,'Unexpected ZIP trailer');
  const count=short(end+10);
  const expected=tracked && !ipa ? new Set(require('node:child_process')
    .execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean)) : null;
  // The exact IPA whitelist remains independent of growth in the source tree.
  assert(count>0 && count<=(ipa?ipaFiles.size:512),'archive entry limit');
  let cursor=u(end+16),bytes=0,checked=0;
  const names=new Set(), digests={};
  let info;
  // Inspect decoded member names and payloads, not random compressed bit patterns.
  if(ipa)inspect(data);
  for(let j=0;j<count;j++){
    assert.equal(u(cursor),0x02014b50);
    const method=short(cursor+10),size=u(cursor+20),length=u(cursor+24),start=u(cursor+42);
    const name=data.toString('utf8',cursor+46,cursor+46+short(cursor+28));
    inspect(Buffer.from(name));
    assert.equal(u(start),0x04034b50);
    assert.equal(name,data.toString('utf8',start+30,start+30+short(start+26)));
    assert(!names.has(name) && !name.includes('..') && !name.includes('\\') && !name.startsWith('/'));
    names.add(name);
    assert((short(cursor+8)&1)===0 && [0,8].includes(method));
    assert(((u(cursor+38)>>>16)&0xf000)!==0xa000,'symlink');
    assert(!/(^|\/)(\.git|\.build|node_modules|\.env[^/]*)(\/|$)|\.(mobileprovision|p12|pfx|cer|pem|key|log|ipa|zip|dSYM|pdb|map)$/i.test(name),'forbidden release entry');
    assert(!/(^|\/)(PUBLISH(?:\.ru)?\.md|initial-commit\.txt)$/i.test(name),'private publishing material');
    if(ipa){
      assert(name.startsWith('Payload/Kadr.app/') && ipaFiles.has(name.slice(17)),'unexpected IPA file');
    }else{
      assert(androidSource.has(name) || /^(?:\.github\/(?:workflows\/(?:build\.yml)?)?$|source\.json$|App\/|tools\/|tests\/|docs\/|preview\/|\.gitignore$|\.gitattributes$|LICENSE$|README(\.ru)?\.md$|build\.ps1$|build-mac\.sh$)/.test(name) ||
        /^(?:\.github\/(?:ISSUE_TEMPLATE\/(?:(?:bug|feature)\.md)?|PULL_REQUEST_TEMPLATE\.md)|(?:CONTRIBUTING|ROADMAP|SECURITY)(?:\.ru)?\.md)$/.test(name),'unexpected source file');
    }
    const at=start+30+short(start+26)+short(start+28);
    if(!ipa){
      assert(start>=checked && at+size<=u(end+16),'overlapping or unordered members');
      inspect(data.subarray(checked,at));
      checked=at+size;
    }
    bytes+=length;assert(bytes<16*1024*1024,'unexpected archive size');
    let raw=data.subarray(at,at+size);
    if(method===8)raw=zlib.inflateRawSync(raw,{maxOutputLength:16*1024*1024});
    assert.equal(raw.length,length);assert.equal(zlib.crc32(raw),u(cursor+16));
    if(expected){
      assert(expected.delete(name),'unexpected tracked source: '+name);
      assert(fs.lstatSync(name).isFile() && raw.equals(fs.readFileSync(name)),'changed tracked source: '+name);
    }
    inspect(raw,account,ipa?'':name);
    if(name==='android/gradle/wrapper/gradle-wrapper.jar')
      assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),'2db75c40782f5e8ba1fc278a5574bab070adccb2d21ca5a6e5ed840888448046');
    if(name.endsWith('.png'))checkImage(raw);
    if(name==='Payload/Kadr.app/Kadr'){
      assert.equal(u(cursor+38)>>>16,0o100755,'executable mode');
      checkExecutable(raw);
      require('./sdk-binary')(raw);
      if(process.env.KADR_DEVICE_BINARY)
        assert(raw.equals(fs.readFileSync(process.env.KADR_DEVICE_BINARY)),'IPA binary differs from device build');
    }
    if(ipa && name.endsWith('/Info.plist')){
      info=raw.toString();
      const field=key=>info.split('<key>'+key+'</key>')[1]?.trim().match(/^<string>([^<]+)<\/string>/)?.[1];
      assert.equal(field('CFBundleIdentifier'),'app.ladaniwa.kadr');
      assert.equal(field('CFBundleExecutable'),'Kadr');
      assert.equal(field('MinimumOSVersion'),'16.0');
      const {version,build}=require('./version.js')(info);
      assert.equal(path.basename(file),'Kadr-'+version+'-build'+build+'-unsigned.ipa');
    }
    if(ipa && /\/(rules|hosts)\.json$/.test(name)){
      digests[name.endsWith('/rules.json')?'KadrCoreDigest':'KadrHostsDigest']=crypto.createHash('sha256').update(raw).digest('hex');
    }
    if(name.endsWith('/Panel.html')){
      const html=raw.toString(),script=html.match(/<script>([\s\S]+?)<\/script>/)[1];
      const hash=crypto.createHash('sha256').update(script).digest('base64');
      assert(html.includes("script-src 'sha256-"+hash+"'"));
    }
    cursor+=46+short(cursor+28)+short(cursor+30)+short(cursor+32);
  }
  if(!ipa){
    inspect(data.subarray(checked));
    for(const name of androidSource)assert(names.has(name),'missing Android source: '+name);
    for(const name of ['tests/ownership.json','tests/android-source.py','tests/android-panel.js','tests/android-browser.js'])
      assert(names.has(name),'missing Android test: '+name);
  }
  if(ipa){
    assert.equal(names.size,ipaFiles.size);
    for(const [key,digest] of Object.entries(digests))assert(info.includes('<key>'+key+'</key><string>'+digest+'</string>'),'incorrect rule cache key');
  }
  else for(const required of ['README.md','README.ru.md','App/main.m','App/Bridge.json','App/Bridge.def','App/BridgeSchema.h','App/protocol.js','App/core.js','App/accounting.js','tests/lifecycle.json','tests/core.js','tools/contract.js','App/KadrStore.h','App/KadrStore.m','App/KadrNetworkGuard.h','App/KadrNetworkGuard.m','App/KadrPathMonitor.h','App/KadrPathMonitor.m','App/KadrRequestClient.h','App/KadrRequestClient.m','App/KadrSiteSession.h','App/KadrSiteSession.m','App/KadrArchiveStore.h','App/KadrArchiveStore.m','App/KadrPlayerSurface.h','App/KadrPlayerSurface.m','App/KadrPlaybackSession.h','App/KadrPlaybackSession.m','App/PrivacyInfo.xcprivacy','docs/PRIVACY.md','docs/PRIVACY.ru.md'])assert(names.has(required));
  if(expected)assert(!expected.size,'missing tracked source: '+expected.values().next().value);
  console.log('PASS',path.basename(file),count,'entries. SHA256',crypto.createHash('sha256').update(data).digest('hex'));
}
if(require.main===module){
  const tracked=process.argv[2]==='--tracked',files=process.argv.slice(tracked?3:2);
  assert(files.length,'Supply an unsigned IPA or source ZIP');
  for(const file of files)check(file,tracked);
} else module.exports=Object.assign(inspect,{checkExecutable});

function checkExecutable(raw){
  assert.equal(raw.readUInt32LE(0),0xfeedfacf);
  assert.equal(raw.readUInt32LE(4),0x100000c);
  checkRuntimeImports(raw);
  assert(!raw.includes('__DWARF'));
  for(let i=32;i<32+raw.readUInt32LE(20);i+=raw.readUInt32LE(i+4)){
    assert(raw.readUInt32LE(i+4)>=8);
    assert.notEqual(raw.readUInt32LE(i),0x1d,'IPA must be unsigned');
    // Inspect Objective-C names separately from JSON keys such as "enabled".
    if(raw.readUInt32LE(i)===0x19){ // LC_SEGMENT_64
      const end=i+raw.readUInt32LE(i+4);
      const sections=raw.readUInt32LE(i+64);
      assert(i+72+80*sections<=end && end<=raw.length);
      for(let j=i+72;j<i+72+80*sections;j+=80){
        const section=raw.toString('ascii',j,j+16).split('\0')[0];
        assert(!['__entitlements','__ents_der'].includes(section),'embedded test entitlements');
        if(section!=='__objc_methname')continue;
        const offset=raw.readUInt32LE(j+48),size=Number(raw.readBigUInt64LE(j+40));
        assert(offset+size<=raw.length);
        const names=raw.toString('utf8',offset,offset+size).split('\0');
        for(const getter of ['enabled','hidden','opaque','userInteractionEnabled']){
          const expected='is'+getter[0].toUpperCase()+getter.slice(1);
          assert(!names.includes(getter),'Invalid UIKit getter '+getter+', expected '+expected);
        }
      }
    }
  }
}
