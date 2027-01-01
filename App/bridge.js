// Only this bundled panel is allowed to send commands to the host.
const post = (op, values = {}) => {
  if (!bridgeCommands.includes(op)) return;
  const message = { ...values, op };
  if (['open','stream','command','back','reloadPage','poster','probe','checkUpdates'].includes(op) && net.pathEpoch !== undefined) {
    if (!net.allowed || (net.costly && net.networkSession && ['poster','probe','checkUpdates'].includes(op))) return;
    message.pathEpoch = net.pathEpoch;
    if (op === 'command' || op === 'back' || op === 'reloadPage') message.webSession = webSession;
  }
  return sendPanelCommand(message);
};

// Only these adapters know the names used by the existing presentation layer.
const channel=createChannel(bridgeSchema,packet=>{
  if(packet.op==='preferencesFile'&&packet.value.action==='import')PreferenceFiles.sent(packet.seq);
  if(window.webkit?.messageHandlers?.controls)window.webkit.messageHandlers.controls.postMessage(packet);
  else window.KadrHost.postMessage(JSON.stringify(packet));
},packet=>{
  const type=({controlsExit:'lensExit',controlsSettings:'lensSettings',controlsUsage:'lensUsage'})[packet.type] || packet.type;
  let value=packet.value;
  // The iOS diagnostic row belongs to this UI only. A bundle match does not verify a signature.
  if(type==='installation'){
    const bundle=value.officialInstall && window.webkit?.messageHandlers?.controls?'app.ladaniwa.kadr':'';
    value={...value,bundle};
  }
  if(type==='streamRecovered'){
    const {request,bytes,quality}=value;
    value=request?{...request,bytes,quality}:{...value};
    if(value.lang){value.ru=value.lang==='ru';delete value.lang;}
    value.lens=value.customControls===true;
    delete value.customControls;
  }
  handlePanelEvent({type,value});
});
let hostState=()=>channel.state();
function closeViewing(){
  const target=channel.closeTarget();
  // A cancelled resume may already have mounted its successor on the host.
  if(target.resumeToken)streamID=Math.max(streamID,target.id);
  return post('stop',target);
}
let sendPanelCommand=message=>{
  const {op,...value}=message;
  if(op==='stop'&&!Object.keys(value).length){
    const target=channel.closeTarget();
    if(target.resumeToken)streamID=Math.max(streamID,target.id);
    Object.assign(value,target.resumeToken?target:channel.owner());
  }
  if(bridgeSchema.bindings.document.includes(op)&&!Object.hasOwn(value,'documentID'))value.documentID=channel.owner().documentID;
  if('ru' in value){value.lang=value.ru?'ru':'en';delete value.ru;}
  // A new document cannot reuse a previous playback gesture.
  if(op==='command' && value.action==='restore')value.paused=true;
  if((op==='wide'||op==='limit'||op==='resumeUsage') && !Object.hasOwn(value,'id'))value.id=streamID;
  if('lens' in value){value.customControls=value.lens;delete value.lens;}
  return channel.send(op,value);
};

// A restart sends the stored data and any active player before the init message.
const handlePanelEvent = (() => {
  let storedPosition = '',
    libraryCopy = '',
    libraryUnavailable = false;
  let emptyInstall = false;
  let recoveredStream = null,
    libraryState = '',
    trafficState = '',
    updateState = '';
  function forgetDocument(){
    openURL=tracked=pagePoster=pageTitle='';
    previous=webPoint=resumeRequest=null;
  }
  function onSample({ frame: v, top, url, webSession: session, pathEpoch }) {
    if (!net.allowed || (net.pathEpoch !== undefined &&
        (pathEpoch !== net.pathEpoch || session !== webSession))) return;
    if (session !== undefined && session !== webSession) return;
    const hidden=url?.resumable===false;
    if (top && !hidden && !pageURL(url)) return;
    if (direct || !opened || !committed || !v || typeof v.id !== 'string' || v.id.length > 48) return;
    for (const key of [
      'bytes',
      'hiddenSizes',
      'resources',
      'height',
      'wait',
      'buffer',
      'duration',
      'pos',
      'stalls',
      'mediaError'
    ]) {
      if (v[key] !== undefined && !metric(v[key])) return;
    }
    if (v.note !== undefined && typeof v.note !== 'string') return;
    if (v.target !== undefined && !metric(v.target)) return;
    if (v.video && !['pos', 'buffer', 'duration', 'stalls', 'wait'].every((k) => Number.isFinite(v[k])))
      return;
    if (
      prefs.block &&
      Number.isSafeInteger(v.ads) &&
      v.ads > 0 &&
      typeof v.frame === 'string' &&
      v.frame.length <= 48 &&
      (hiddenByFrame.has(v.frame) || hiddenByFrame.size < 128)
    )
      hiddenByFrame.set(v.frame, v.ads);
    if (
      prefs.block &&
      Number.isSafeInteger(v.adAttempts) &&
      v.adAttempts > 0 &&
      typeof v.frame === 'string' &&
      v.frame.length <= 48 &&
      (attemptsByFrame.has(v.frame) || attemptsByFrame.size < 128)
    )
      attemptsByFrame.set(v.frame, v.adAttempts);
    if (v.bytes > 0) {
      Traffic.web(v.bytes);
      Usage.bytes(v.bytes, false);
    }
    bytes += v.bytes ?? 0;
    if (net.costly) cellBytes += v.bytes ?? 0;
    count += v.resources ?? 0;
    missing += v.hiddenSizes ?? 0;
    if(hidden){
      if(top)forgetDocument();
      url='';
    }
    if (top) {
      if (!hidden && typeof v.title === 'string')
        pageTitle = v.title
          .slice(0, 120)
          .replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, ' ')
          .trim();
      pagePoster = Posters.clean(v.poster, url);
      pageType = ['movie', 'series'].includes(v.kind) ? v.kind : '';
      if (Array.isArray(v.timing) && v.timing.length === 4 && v.timing.every(Number.isFinite))
        timing = v.timing;
      const next = episodeID(v.episode);
      if (url !== openURL || (episode && next !== episode)) {
        previous = webPoint = null;
        tracked = '';
        media = null;
        samples = [];
      }
      episode = next;
      if (episode && media && !videoEpisodes.has(media.id) && videoEpisodes.size < 512)
        videoEpisodes.set(media.id, episode);
      openURL = url;
    }
    if (v.video && episode && !videoEpisodes.has(v.id) && videoEpisodes.size < 512)
      videoEpisodes.set(v.id, episode);
    if (
      v.video &&
      (videoEpisodes.get(v.id) || '') === episode &&
      (!media ||
        media.id === v.id ||
        sampleAge() > 3200 ||
        (!v.paused && (media.paused || v.duration > media.duration)))
    ) {
      if (media?.id !== v.id) {
        samples = [];
        Diagnostics.record(() => t('found'), 'found');
      }
      if (v.stalled && !media?.stalled) Diagnostics.record(() => t('stalled') + v.buffer + t('sec'), 'stalled');
      if (!v.stalled && media?.stalled) Diagnostics.record(() => t('resumed'), 'resumed');
      if (v.mediaError && !media?.mediaError) Diagnostics.record(() => t('videoError') + v.mediaError, 'videoError');
      media = v;
      Usage.sample(v, false);
      acceptSampleTime(Date.now());
      samples.push(v.buffer);
      if (samples.length > 60) samples.shift();
    }
    // No history dependency. Only the isolated main frame can identify an
    // episode/movie and a single target. Never copy media URLs into the ticket.
    if (top || media === v) {
      const page = Address.bookmark(pageURL(url));
      const known = session === webSession && top && page && page === url && committed &&
        v === media && v.single === true && typeof v.frame === 'string' && v.frame.length > 0 &&
        typeof v.paused === 'boolean' && (episode || pageType === 'movie') &&
        !v.mediaError && v.duration > 0 && v.pos < v.duration;
      const req = resumeRequest;
      if (req?.transient && v.video && v.duration > 0) {
        resumeRequest = null;
        if (known && (!req.returnToken || req.returnEpoch===net.pathEpoch) && req.url === page && req.episode === episode && req.frame !== v.frame &&
            req.id !== v.id && freshWebPoint(req) && Math.abs(req.duration - v.duration) < 0.5 &&
            req.pos > 0 && req.pos < v.duration && v.pos < req.pos) {
          post('command', { action: 'restore', webSession, id: v.id, page, episode,
            // A destroyed document cannot confirm the last user gesture.
            duration: req.duration, time: req.pos, paused: req.returnToken ? true : req.paused,
            ...(req.rate ? { rate: req.rate } : {}) });
        } else {
          warning = () => t('webManual');
          Diagnostics.record(warning);
        }
      }
      webPoint = known && v.pos > 0 ? { transient: true, url: page, episode, pos: v.pos,
        duration: v.duration, paused: v.paused, frame: v.frame, id: v.id,
        capturedAt: Date.now(), observedAt: performance.now(),
        rate: Number.isFinite(v.playbackRate) && v.playbackRate >= 0.5 && v.playbackRate <= 2 ? v.playbackRate : 0 } : null;
    }
    if (resumeRequest && !resumeRequest.transient && media === v && !media.paused && media.duration > 0) {
      const req = resumeRequest,
        url = Address.bookmark(pageURL(openURL));
      if (Date.now() > req.until || !prefs.remember) resumeRequest = null;
      else if (
        url &&
        entryKey(url, episode) === entryKey(req.url, req.episode) &&
        Math.abs(media.duration - req.duration) < 4
      ) {
        resumeRequest = null;
        if (media.pos < req.pos - 3 && req.pos < media.duration - 1)
          post('command', {
            action: 'seek',
            id: media.id,
            time: Math.max(1, req.pos - prefs.comfort.rewind)
          });
      }
    }
    if (top || media === v) remember(openURL);
    if (top || media === v || mode === 'stats') refresh();
  }
  function onPath(v) {
    const old = net;
    if (old.pathEpoch !== undefined && !(v.pathEpoch >= old.pathEpoch)) return;
    net = v;
    if(v.holding && v.kind==='off' && !v.allowed && v.networkSession && opened){
      if(!['settings','lte','library','sites'].includes(mode))show('gate');
      return;
    }
    // A native foreground ticket only permits the exact interrupted viewing.
    // It is not a general path permit. Never reopen signed or ambiguous pages.
    if (v.returnToken) {
      if (v.returnSession !== webSession || direct || !opened) { net=old; return; }
      const point=webPoint;
      if (point && point.id===v.returnFrame && point.episode===episode &&
          point.url===openURL && point.url===Address.bookmark(pageURL(openURL)) &&
          freshWebPoint(point) && v.meter?.mode>0 && !v.meter.revokePending &&
          v.meter.revision===old.meter?.revision && v.networkSession &&
          v.pathEpoch>old.pathEpoch && prefs.hosts.includes(prefs.host) &&
          !['wait','off'].includes(v.kind)) {
        openPage(point.url,{...point,paused:true,returnToken:v.returnToken,returnRevision:v.meter.revision},true,0,true);
      } else {
        opened=loading=false;reset();resumeRequest=null;
        post('stop');failure=()=>t('webManual');show('error');
      }
      return;
    }
    if(resumeRequest?.returnToken){
      // The first allowed path acknowledges the new WebView. A later
      // route, policy or grant change cancels the outstanding restore.
      if(!v.allowed || !v.networkSession || !v.meter?.viewing ||
         v.meter.revision!==resumeRequest.returnRevision ||
         (resumeRequest.returnEpoch!==undefined && resumeRequest.returnEpoch!==v.pathEpoch)){
        resumeRequest=null;webPoint=null;
      }else resumeRequest.returnEpoch=v.pathEpoch;
    }
    Sources.networkChanged(old);
    Updates.path();
    Posters.schedule();
    if(direct?.localID || (mode==='archive' && !opened)){ refresh(); return; }
    if (old.allowed !== net.allowed || old.kind !== net.kind || old.limited !== net.limited || old.costly !== net.costly) {
      Adaptive.reset();
      bufferGoal = 0;
      if (direct && opened) { direct.cap = 0; post('buffer', { id: streamID, seconds: 0, cap: 0 }); }
    }
    if (old.kind !== v.kind || old.allowed !== v.allowed) {
      Diagnostics.resetCounters();
      Diagnostics.record(() => networkName(v.kind), 'network');
    }
    // A path event is not an acknowledgement. Keep the old ID until the host decides.
    if (direct?.pendingResume) {
      if (!v.allowed) show('gate');
      return;
    }
    if (direct?.failed && !opened) { refresh(); return; }
    if (direct && opened && v.resumeID === streamID && v.resumeToken > 0) {
      direct.recovery = v.resumeToken;
      opened = loading = false;
      reset();
      if (v.allowed) { reopen(); return; }
    }
    if (v.kind === 'wait' || (mode === 'intro' && !opened)) return;
    if (awaitingSite) {
      // Native may report the same path before it accepts or rejects the request.
      if (!direct && opened && !v.allowed && !v.loaded && awaitingSite.webSession === webSession &&
          awaitingSite.epoch === v.pathEpoch && awaitingSite.revision === v.meter?.revision &&
          v.meter?.canRequest && savedSitePolicy()) return;
      awaitingSite = null;
    }
    if (mode === 'stay' && !v.allowed) { render(); return; }
    if (!direct && !prefs.host) {
      if (mode === 'stats') render();
      if (mode === 'wait') show('library');
      return;
    }
    if (mode === 'wait' && !prefs.auto) {
      show('library');
      return;
    }
    // A parked video must use the verified return ticket above. A plain
    // homepage has no frame to park. Reopen only that exact visible home
    // on a native foreground transition for the same web session.
    const closedHome = v.foregroundSession && v.foregroundSession === webSession &&
      opened && !direct && !v.loaded && !v.networkSession && old.networkSession &&
      old.meter?.viewing && v.pathEpoch > old.pathEpoch && openURL === home();
    if (closedHome && mode === 'watch' && !media && !episode && !webPoint && !resumeRequest &&
        v.meter?.revision === old.meter.revision && v.meter?.canRequest && savedSitePolicy() &&
        !Sources.suppressed(prefs.host) && pageURL(openURL)?.href === openURL) {
      openPage(openURL, null, true, 0, true);
      return;
    }
    if (closedHome && (v.allowed || mode === 'settings')) {
      // A covered or ambiguous page was discarded too. Never present it as live.
      opened = loading = false;
      resumeRequest = null;
      reset();
      if (mode === 'watch') { failure = () => t('webManual'); show('error'); }
      else refresh();
      return;
    }
    if (queuedSite && !direct && !opened && !v.loaded && !v.networkSession &&
        (mode === 'wait' || mode === 'gate') && !['off','wait'].includes(v.kind)) {
      const target = queuedSite;
      queuedSite = '';
      if (target === openURL && pageURL(target)?.href === target &&
          !Sources.suppressed(prefs.host) && v.meter?.canRequest && savedSitePolicy()) {
        openPage(target, resumeRequest, true, 0, true);
        return;
      }
    }
    if (!v.allowed && !direct && opened && v.pathEpoch !== undefined && !v.loaded) {
      const page = Address.bookmark(pageURL(openURL));
      if (resumeRequest?.transient) {
        resumeRequest = { transient:true, manual:true, paused:true, url:page };
      } else if (media) {
        resumeRequest = webPoint && sampleAge() < 4200 && webPoint.url === page ? webPoint :
          { transient: true, manual: true, paused: true, url: page };
      }
      // Exact validated document stays in RAM. Unknown identities require manual playback.
      const live = pageURL(openURL)?.href;
      if (!page && live) resumeRequest = { transient:true, manual:true, paused:true, url:live };
      openURL = live || home();
      opened = loading = false;
      reset();
    }
    if (mode === 'lte' && v.meter) {
      render();
      if (!opened || v.allowed || v.loaded) return;
    }
    if (mode === 'settings' && (v.networkSession !== old.networkSession || v.meter?.revision!==old.meter?.revision ||
        (opened && v.pathEpoch !== old.pathEpoch))) render();
    if (v.costly && !v.allowed) {
      if (opened && !v.loaded) {
        if (!direct) {
          const entry = currentLibraryEntry();
          if (entry && media && media.duration > 300 && media.pos >= 10 && media.pos < media.duration - 15) {
            entry.pos = media.pos;
            entry.duration = media.duration;
          }
          if (!resumeRequest) resumeRequest = queueResume(entry);
          openURL = pageURL(openURL)?.href || home();
        }
        opened = loading = false;
        reset();
      }
      if (
        !['sites', 'sourceEdit', 'library', 'traffic', 'updates','lte','preferencesTransfer'].includes(mode) &&
        !(mode === 'settings' && !v.loaded && !old.allowed)
      )
        show('gate');
      else refresh();
    } else if (!v.allowed) {
      // A disconnect during rule preparation leaves no live web view to resume.
      if (opened && loading && (v.loaded === false || v.loaded === 0)) {
        opened = loading = false;
        reset();
      }
      if (!opened && !['sites', 'sourceEdit', 'settings', 'library', 'traffic', 'updates','lte','preferencesTransfer'].includes(mode)) show('gate');
      else refresh();
    } else if (opened && v.loaded && ['stay','gate'].includes(mode)) {
      show('watch');
    } else if (!opened && ['wait', 'stay', 'gate'].includes(mode)) {
      reopen();
    } else refresh();
  }
  const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
  const flag = (value) => [0, 1, false, true].includes(value);
  const metric = (value) => Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER;
  const messagesWithData = new Set([
    'stores',
    'path',
    'sample',
    'streamSample',
    'mediaTracks',
    'streamRecovered',
    'variants',
    'installation',
    'error',
    'sleepEnded',
    'counters',
    'sessionPresence',
    'posterResult',
    'probeResult',
    'updateResult'
  ]);

  function validTiming(data) {
    if (!object(data)) return false;
    const keys = Object.keys(data);
    const extended = keys.length === 12;
    if (extended) {
      if (!keys.includes('firstMovement') || !keys.includes('startupWait') ||
          !(data.firstMovement === -1 || metric(data.firstMovement)) || !metric(data.startupWait) ||
          (data.firstMovement >= 0 && data.startupWait > data.firstMovement)) return false;
    } else if (keys.length !== 10) return false;
    return ['firstFrame','start','recovery','networkRecovery','preload','played','wait','missing','stops','changes']
      .every(k => keys.includes(k)) &&
      ['firstFrame', 'start', 'recovery', 'networkRecovery'].every(k => data[k] === -1 || metric(data[k])) &&
      ['preload', 'played', 'wait', 'missing'].every(k => metric(data[k])) &&
      ['stops', 'changes'].every(k => Number.isSafeInteger(data[k]) && data[k] >= 0);
  }
  // Ignore incomplete events before they can change connection or playback state.
  function accepts(type, v) {
    if (messagesWithData.has(type) && !object(v)) return false;
    switch (type) {
      case 'path':
        return (
          ['wait', 'wifi', 'cell', 'other', 'off'].includes(v.kind) &&
          flag(v.allowed) &&
          ['pathEpoch','resumeID','resumeToken','foregroundSession','returnToken','returnSession'].every(k =>
            v[k] === undefined || (Number.isSafeInteger(v[k]) && v[k] >= 0)) &&
          (!v.returnToken || (v.returnSession>0 && typeof v.returnFrame==='string' && v.returnFrame.length<=48)) &&
          ['costly', 'loaded', 'limited', 'networkSession', 'holding'].every((k) => v[k] === undefined || flag(v[k])) &&
          (v.meter===undefined || (object(v.meter) && [0,1,2,3].includes(v.meter.mode) && Number.isSafeInteger(v.meter.revision) && v.meter.revision>=0 && Number.isSafeInteger(v.meter.remaining) && v.meter.remaining>=0 && v.meter.remaining<=86400 && flag(v.meter.viewing) && (v.meter.canRequest===undefined || flag(v.meter.canRequest)) && (v.meter.revokePending===undefined || flag(v.meter.revokePending))))
        );
      case 'counters':
        return (
          object(v.stats) &&
          ['rx', 'tx', 'in', 'out', 'found'].every((k) => metric(v.stats[k])) &&
          ['drops','errors'].every(k=>v.stats[k]===undefined||metric(v.stats[k]))
        );
      case 'streamSample':
        return (
          Number.isSafeInteger(v.id) &&
          (v.epoch === undefined || (Number.isSafeInteger(v.epoch) && v.epoch >= 0)) &&
          (v.timing === undefined || validTiming(v.timing)) &&
          ['pos', 'buffer', 'duration'].every((k) => metric(v[k])) &&
          ['bytes', 'stalls', 'peak', 'rate'].every(k => v[k] == null || metric(v[k])) &&
          (v.targetSeconds == null || (metric(v.targetSeconds) && v.targetSeconds <= 120)) &&
          ['height', 'speed', 'quality', 'sleepUntil'].every(
            (k) => v[k] === undefined || metric(v[k])
          )
        );
      case 'sample':
        return object(v.frame) && (v.top === undefined || flag(v.top));
      case 'mediaTracks':
        return object(v);
      case 'variants':
        return Array.isArray(v.sizes) && v.sizes.length <= 256 && v.sizes.every(object);
      case 'http':
        return Number.isInteger(v) && v >= 100 && v <= 599;
      case 'error':
        return ['closed','timeout','dns','offline','tls','other'].includes(v.reason) &&
          (v.code===undefined||Number.isInteger(v.code));
      case 'init':
      case 'blocked':
      case 'playbackPosition':
        return typeof v === 'string';
      case 'page':
      case 'finish':
        return typeof v === 'string' || v?.resumable===false;
      case 'installation':
        return typeof v.bundle === 'string';
      default:
        return true;
    }
  }
  return (event) => {
    if (!object(event) || typeof event.type !== 'string') return;
    const { type, value: v } = event;
    if (!accepts(type, v)) return;
    if (clearing && !['cleared', 'clearUnavailable', 'path', 'init'].includes(type)) return;
    if (direct && ['start', 'page', 'finish', 'http', 'blocked', 'error', 'sample', 'filter'].includes(type))
      return;
    switch (type) {
      case 'preferencesFileResult': PreferenceFiles.receive(v); return;
      case 'diagnosticExportResult': Diagnostics.exportResult(v); return;
      case 'archive': LocalMovies.receive(v); return;
      case 'sessionPresence':
        showPresence(v);
        return;
      case 'posterResult':
        Posters.receive(v);
        return;
      case 'probeResult':
        Sources.receive(v);
        return;
      case 'updateResult':
        Updates.receive(v);
        return;
      case 'streamRecovered':
        recoveredStream = v;
        return;
      case 'playbackPosition':
        NativeStream.restorePosition(v);
        return;
      case 'stores':
        WifiHistory.load(v.learning, !!v.learningUnavailable);
        storedPosition = v.playbackPosition || '';
        libraryCopy = v.mirrored ? v.library : v.libraryCopy || '';
        libraryUnavailable = v.libraryUnavailable === true;
        updateState = v.updates || '';
        libraryState = v.library;
        trafficState = v.traffic;
        return;
      case 'init':
        emptyInstall = !v && !libraryState && !libraryCopy && !libraryUnavailable && !storedPosition;
        queuedSite = '';
        awaitingSite = null;
        const stored = Preferences.parse(v);
        prefs = Preferences.read(stored);
        Preferences.resetBackup();
        PreferenceFiles.reset();
        language = prefs.language;
        Sources.init(stored);
        Posters.reset();
        PlayerTools.init(stored);
        Usage.init(stored);
        Updates.init(updateState);
        updateState = '';
        libraryNotice = Library.init(libraryState, libraryCopy, libraryUnavailable) || '';
        libraryCopy = '';
        libraryUnavailable = false;
        Traffic.init(trafficState);
        libraryState = trafficState = '';
        if(supports('web'))post('zoom', { enabled: prefs.zoom });
        renderChrome();
        NativeStream.restorePosition(storedPosition);
        storedPosition = '';
        const live = recoveredStream;
        recoveredStream = null;
        if (LocalMovies.restore(live) || NativeStream.reconnect(live)) return;
        const primary = Sources.primary();
        if (primary) prefs.host = primary;
        openURL = primary ? home() : resume();
        if (supports('playback') && prefs.remember && prefs.pinned && Address.stableVideo(prefs.pinned.url)) {
          const saved = prefs.pinned;
          direct = {
            url: saved.url,
            host: Address.https(saved.url).hostname,
            time: saved.time || 0,
            fromPage: !!(saved.fromPage && prefs.host && last()),
            episode: last()?.episode || '',
            failed: false
          };
        }
        if ((!direct && (!supports('web') || !prefs.host || Sources.suppressed(prefs.host))) || !prefs.auto) show('library');
        else if (!direct && stored.auto === true && prefs.host && mode === 'wait')
          queuedSite = openURL;
        return;
      case 'sleepEnded':
        PlayerTools.receive(v);
        return;
      case 'mediaTracks':
        Tracks.receive(v);
        return;
      case 'variants':
        if (!opened || !direct || v.id !== streamID || !Array.isArray(v.sizes)) return;
        const availableHeights = [
          ...new Set(
            v.sizes.map((size) => size.height).filter((h) => Number.isInteger(h) && h >= 144 && h <= 4320)
          )
        ].sort((a, b) => a - b);
        if (v.selectedHeight !== undefined && (availableHeights.length < 2 ||
            (v.selectedHeight && !availableHeights.includes(v.selectedHeight)))) return;
        heights = availableHeights;
        if (v.selectedHeight !== undefined) {
          // The native menu already applied this cap. No feedback command.
          requestedHeight = v.selectedHeight;
          PlayerTools.quality(requestedHeight);
        } else if (requestedHeight && heights.length > 1) {
          requestedHeight = heights.filter((h) => h <= requestedHeight).at(-1) || heights[0];
          post('quality', { id: streamID, height: requestedHeight });
        } else requestedHeight = 0;
        if (mode === 'quality') render();
        refresh();
        return;
      case 'pipSupport':
        pipSupport = !!v;
        return;
      case 'lensUsage':
        Usage.prompt(v);
        return;
      case 'lensTracks':
        if (direct?.lens && v === streamID && opened && mode === 'watch') show('tracks');
        return;
      case 'controlsQuality':
        if (direct?.lens && v === streamID && opened && mode === 'watch' && direct.choices?.length > 1)
          action('quality');
        return;
      case 'lensSettings':
      case 'lensExit':
        if (direct?.lens && v === streamID && opened && mode === 'watch')
          action(type === 'lensExit' ? 'return' : 'settings');
        return;
      case 'restore':
        if (direct && v === streamID && opened) show('watch');
        return;
      case 'installation':
        // Objective-C may box a logical expression as an integer instead of a JSON boolean.
        const first = emptyInstall && !installation && flag(v.existing) && !v.existing &&
          flag(v.restored) && !v.restored;
        installation = v;
        if (first && !prefs.host && !libraryNotice) Intro.start();
        if (mode === 'settings') render();
        return;
      case 'backupResult':
        if (!v) Preferences.resetBackup();
        if (backupError !== !v) {
          backupError = !v;
          if (mode === 'settings') render();
        }
        return;
      case 'meterPolicyError':
        storageError = true;
        if(mode==='settings')render();
        return;
      case 'storageError':
        storageError = true;
        if (mode === 'settings') render();
        return;
      case 'clearUnavailable':
        if (clearing) {
          clearing = false;
          storageError = true;
          show('settings');
        }
        return;
      case 'cleared':
        if (!clearing) return;
        resumeRequest = null;
        clearing = false;
        storageError = !v;
        backupError = false;
        if (installation) installation = { bundle: installation.bundle };
        Preferences.resetBackup();
        PreferenceFiles.reset();
        libraryNotice = '';
        prefs = Preferences.defaults();
        language = prefs.language;
        inputMode = 'site';
        direct = null;
        opened = loading = false;
        openURL = '';
        Diagnostics.reset();
        filter = null;
        bytes = cellBytes = count = missing = 0;
        requestedHeight = 0;
        heights = null;
        pipSupport = null;
        Sources.init({});
        Posters.reset();
        PlayerTools.stop();
        PlayerTools.init({});
        Usage.reset();
        resetNavigation();
        Updates.reset();
        Library.reset();
        WifiHistory.load(undefined, !v);
        Traffic.reset();
        reset();
        renderChrome();
        show('library');
        return;
      case 'streamSample':
        NativeStream.sample(v);
        return;
      case 'openRejected':
        if (awaitingSite && awaitingSite.webSession === v && v === webSession && !direct && opened) {
          awaitingSite = null;
          opened = loading = false;
          resumeRequest = null;
          if (mode === 'watch') show('gate');
          return;
        }
        if (!direct && opened && v === webSession && (net.allowed || resumeRequest?.returnToken)) {
          opened = loading = false;
          resumeRequest = null;
          failure = () => t('webManual');
          show('error');
        }
        return;
      case 'resumeDecision':
        NativeStream.decide(v);
        return;
      case 'resumeFailed':
        if (opened && v === streamID) NativeStream.failure(true);
        return;
      case 'streamError':
        if (opened && v === streamID) NativeStream.failure();
        return;
      case 'path':
        if (clearing) {
          net = v;
          return;
        }
        onPath(v);
        return;
      case 'counters':
        Diagnostics.counters(v);
        if (mode === 'stats') render();
        return;
      case 'filter':
        filter = typeof v === 'object' && v ? v : { core: !!v, hosts: !!v };
        if (mode === 'settings') render();
        break;
      case 'popup':
        if (!direct && prefs.block) popups++;
        break;
      case 'start':
        Library.begin();
        pagePoster = pageType = pageTitle = ignoredEntry = '';
        reset();
        loading = true;
        break;
      case 'page':
        if (!opened) return;
        committed = true;
        if(v?.resumable===false){forgetDocument();break;}
        if (resumeRequest?.transient && (resumeRequest.manual || resumeRequest.url !== v)) {
          resumeRequest = null;
          warning = () => t('webManual');
          Diagnostics.record(warning);
        }
        if (pageURL(v)) openURL = v;
        remember(v);
        break;
      case 'finish':
        loading = false;
        if(v?.resumable===false){forgetDocument();break;}
        remember(v);
        break;
      case 'http':
        pageStatus = v;
        Diagnostics.record(() => t('http') + v, 'http');
        if (v >= 400) {
          loading = false;
          failure = () =>
            'HTTP ' +
            v +
            ' · ' +
            (v === 403
              ? t('denied')
              : v === 404
                ? t('missing')
                : v >= 500
                  ? t('serverError')
                  : t('pageFailure'));
          show('error');
        }
        break;
      case 'blocked':
        warning = () => t('blocked') + (v ? ' · ' + v : '');
        Diagnostics.record(warning);
        if (!committed) {
          loading = false;
          failure = warning;
          show('error');
        }
        break;
      case 'error':
        if (!net.allowed && v.reason === 'offline') {
          opened = loading = false;
          post('stop');
          show('gate');
          return;
        }
        loading = false;
        failure = () => t(({closed:'tabClosed',timeout:'timeout',dns:'dnsError',offline:'noInternet',
          tls:'tlsError'})[v.reason]||'pageFailure')+(v.reason==='other'&&Number.isInteger(v.code)?' ('+v.code+')':'');
        Diagnostics.record(() => t('error') + (v.code??v.reason), 'error');
        if (mode === 'watch') show('error');
        break;
      case 'sample':
        onSample(v);
        return;
      default:
        return;
    }
    refresh();
  };
})();
