// The native player session owns timing, bitrate adaptation and checkpoint restoration.
const NativeStream = (() => {
  let playerTotal = 0, bytePath, byteKind;
  function sameVideoOptions(v, u) {
    if (!Array.isArray(v?.choices)) return [];
    const valid = v.choices
      .slice(0, 12)
      .filter(
        (opt) =>
          Number.isInteger(opt?.height) &&
          opt.height >= 144 &&
          opt.height <= 4320 &&
          Address.https(opt.url)?.origin === u.origin &&
          opt.url.length <= 2048
      );
    const options = valid.map(({ url, height }) => ({ url, height }));
    return options.length > 1 && options.some((opt) => opt.url === u.href) ? options : [];
  }
  function forgetStream() {
    if (prefs.pinned) {
      delete prefs.pinned;
      save();
    }
  }
  function switchPlayer(url, fromPage) {
    Library.begin();
    const u = Address.https(url);
    if (!u) return;
    u.hash = '';
    if (prefs.pinned?.url !== u.href) forgetStream();
    const choices = fromPage ? sameVideoOptions(media, u) : [];
    if (!fromPage) Usage.start();
    direct = {
      url: u.href,
      host: u.hostname,
      title: fromPage ? pageTitle : '',
      time: fromPage ? seconds(media.pos) : 0,
      fromPage,
      episode,
      failed: false,
      choices
    };
    requestedHeight = 0;
    startStream();
  }
  // Use only an existing, permanent bookmark. Signed stream URLs stay in memory.
  function checkpointForStream() {
    if (!prefs.remember || direct?.noProgress || libraryNotice === 'libraryDamaged') return;
    const entry = currentLibraryEntry();
    if (!entry || Library.suppressed(entry)) return;
    const { kind, url, episode = '' } = entry;
    if (kind === 'site' && (!direct.fromPage || last()?.url !== url || last().episode !== episode)) return;
    return { kind, url, episode };
  }
  function restorePosition(raw) {
    if (typeof raw !== 'string' || !raw || raw.length > 4096 || libraryNotice === 'libraryDamaged') return;
    try {
      const data = JSON.parse(raw);
      const url = Address.https(data?.url);
      if (
        !prefs.remember ||
        !url ||
        (data.pos !== 0 && !seconds(data.pos)) ||
        !seconds(data.duration) ||
        data.pos > data.duration ||
        !Number.isFinite(data.time) ||
        data.time <= 0 ||
        data.episode !== episodeID(data.episode)
      )
        return;
      const video = data.kind === 'video';
      const saved = video ? prefs.pinned : prefs.last[url.hostname];
      if (
        !saved ||
        saved.url !== data.url ||
        (!video && (data.kind !== 'site' || saved.episode !== data.episode))
      )
        return;
      const watched = finished(data.pos, data.duration, video ? 10 : 15);
      const pos = watched ? 0 : Math.floor(data.pos);
      if (!Library.restorePosition(data, pos, watched)) return;
      if (video) saved.time = pos;
      else {
        saved.pos = pos;
        saved.duration = Math.floor(data.duration);
      }
      save(true);
    } catch {
      // An unreadable transient checkpoint must not reset the library.
    } finally {
      post('checkpointConsumed', { snapshot: raw });
    }
  }
  function reconnectStream(state) {
    const u = Address.https(state?.url);
    if (!u || u.hostname !== state.host || !Number.isSafeInteger(state.id) || state.id <= 0) return false;
    const page = Address.https(state.pageURL);
    const fromPage = !!(
      state.fromPage &&
      page &&
      page.hostname === state.siteHost &&
      prefs.hosts.includes(state.siteHost)
    );
    if (fromPage) {
      prefs.host = state.siteHost;
      openURL = page.href;
    }
    streamID = state.id;
    nativeChart = [];
    direct = {
      url: u.href,
      host: u.hostname,
      time: seconds(state.time),
      lens: state.lens === true,
      fromPage,
      failed: false,
      episode: episodeID(state.episode),
      choices: fromPage ? sameVideoOptions(state, u) : [],
      noProgress: !!state.noProgress
    };
    opened = true;
    loading = false;
    requestedHeight = Number.isInteger(state.quality) ? state.quality : prefs.player.height;
    bytePath = net.pathEpoch; byteKind = net.kind;
    playerTotal = Number.isFinite(state.bytes) ? Math.max(0, state.bytes) : 0;
    Adaptive.reset();
    show('watch');
    refresh();
    return true;
  }
  function startStream() {
    resumeRequest = null;
    const stream = direct;
    if (!stream || stream.pendingResume || stream.localID) return;
    reset();
    opened = false;
    loading = false;
    if (!net.allowed) {
      if (stream.recovery) { show('gate'); return; }
      stream.failed = false;
      post('stop');
      show('gate');
      return;
    }
    const recovery = stream.recovery;
    if (recovery && (net.resumeID !== streamID || recovery !== net.resumeToken)) {
      delete stream.recovery;
      streamFailure(true);
      return;
    }
    if (recovery) stream.pendingResume = {
      id: streamID + 1, previousID: streamID, pathEpoch: net.pathEpoch, resumeToken: recovery
    };
    delete stream.tracks;
    stream.epoch = stream.cap = undefined;
    stream.failed = false;
    loading = true;
    opened = !recovery;
    heights = null;
    pipSupport = null;
    Adaptive.reset();
    bufferGoal = playerTotal = 0;
    bytePath = net.pathEpoch; byteKind = net.kind;
    if(supports('pip'))post('pip', { auto: prefs.pipAuto });
    const preload =
      prefs.wifi !== 'save' && net.kind === 'wifi' && !net.costly && !net.limited ? prefs.comfort.preload : 0;
    const checkpoint = checkpointForStream();
    const source = stream.fromPage
      ? {
          fromPage: true,
          ...(stream.choices?.length ? { choices: stream.choices } : {}),
          siteHost: prefs.host, sourceSession: webSession,
          pageURL: pageURL(openURL)?.href || "",
          episode: stream.episode || ''
        }
      : {};
    if (!recovery) Usage.endLens();
    if (!recovery) stream.lens = prefs.lens === true;
    const rejected = post('stream', {
      ...(stream.lens ? { lens: true, ru: language === 'ru' } : {}),
      ...source,
      ...(stream.noProgress ? { noProgress: true } : {}),
      ...(checkpoint ? { checkpoint } : {}),
      ...(recovery ? { resumeToken: recovery, previousID: streamID } : preload ? { preload } : {}),
      url: stream.url,
      host: stream.host,
      id: recovery ? stream.pendingResume.id : ++streamID,
      time: stream.time,
      limit: prefs.limit,
      wifi: prefs.wifi
    });
    if (rejected) {
      if (recovery) decide({ ...stream.pendingResume, accepted:false });
      else streamFailure();
      return;
    }
    if (recovery) {
      const request = stream.pendingResume;
      setTimeout(() => {
        if (direct === stream && direct.pendingResume === request) decide({ ...request, accepted:false });
      }, 10000);
      return;
    }
    didStart(false);
  }
  function decide(v) {
    const pending = direct?.pendingResume;
    if (!pending || !v || typeof v.accepted !== 'boolean' ||
        !['id','previousID','resumeToken','pathEpoch'].every(k => Number.isSafeInteger(v[k]) && v[k] === pending[k]) ||
        streamID !== pending.previousID) return;
    delete direct.pendingResume;
    delete direct.recovery;
    if(v.accepted)streamID=pending.id;
    if (!v.accepted || !net.allowed || net.pathEpoch !== pending.pathEpoch) {
      post('stop');
      streamFailure(true);
      return;
    }
    opened = true;
    Usage.endLens();
    didStart(true);
  }
  function didStart(recovery) {
    PlayerTools.start(recovery);
    Diagnostics.record(() => t('playerOpened'), 'playerOpened');
    show('watch');
    refresh();
  }
  function streamFailure(resumeFailed = false) {
    if (!direct) return;
    if(direct.localID){ LocalMovies.close(true); return; }
    direct.failed = true;
    loading = false;
    opened = false;
    failure = () => t(resumeFailed ? 'resumeFailed' : 'streamFailure');
    Diagnostics.record(() => t('streamUnavailable'), 'streamUnavailable');
    show('error');
  }
  function streamSample(v) {
    if (!direct || v.id !== streamID || !opened) return;
    if (direct.epoch !== undefined && !(v.epoch >= direct.epoch)) return;
    if (v.epoch !== undefined && direct.epoch !== v.epoch) {
      direct.epoch = v.epoch;
      direct.cap = undefined;
      Adaptive.reset();
      samples = [];
    }
    loading = false;
    const now = Date.now();
    if(direct.localID){
      acceptSampleTime(now);
      media={...v,wait:v.timing?.wait??0};
      direct.time=v.pos;
      PlayerTools.sample(media);
      refresh();return;
    }
    if (media && !media.stalled && v.stalled) Diagnostics.record(() => t('waiting'), 'waiting');
    if (Number.isFinite(v.bytes) && v.bytes > playerTotal) {
      // Cached access logs can span path changes. Attribute only a stable interval.
      const ambiguous = byteKind !== undefined && (byteKind !== net.kind || bytePath !== net.pathEpoch);
      Traffic.player(v.bytes - playerTotal, ambiguous ? 'other' : net.kind);
      Usage.bytes(v.bytes - playerTotal, true, ambiguous);
      playerTotal = v.bytes;
      bytePath = net.pathEpoch;
      byteKind = net.kind;
    }
    // A real unchanged counter measures zero new bytes. A missing log does not.
    else if (v.bytes === playerTotal) Usage.bytes(0, true);
    const goal = Adaptive.update(v, net, prefs.wifi, now);
    const cap = Adaptive.cap();
    const manual = prefs.usage?.buffer || 0;
    if (goal !== bufferGoal || cap !== direct.cap || direct.manual !== manual) {
      direct.manual = manual;
      bufferGoal = goal;
      direct.cap = cap;
      post('buffer', { id: streamID, seconds: goal, cap, manual, ...(v.epoch === undefined ? {} : { epoch:v.epoch }) });
    }
    acceptSampleTime(now);
    media = { ...v, wait: v.timing?.wait ?? 0 };
    PlayerTools.sample(media);
    Usage.sample(media, true);
    // Epoch changes invalidate trend evidence, not the visible session timeline.
    nativeChart.push(v.buffer);
    if (nativeChart.length > 60) nativeChart.shift();
    samples.push(v.buffer);
    if (samples.length > 60) samples.shift();
    // Native samples are withheld until the initial seek completes.
    const atStart = v.pos === 0 && v.duration > 0;
    if (v.pos > 0 || atStart) direct.time = v.pos;
    let changed = false;
    const current = currentLibraryEntry();
    if (direct.noProgress || (current && Library.suppressed(current))) {
      refresh();
      return;
    }
    if (prefs.pinned && prefs.pinned.url === direct.url && v.duration > 0) {
      const position = !finished(v.pos, v.duration, 10) ? Math.floor(v.pos) : 0;
      if ((atStart && prefs.pinned.time) || Math.abs(prefs.pinned.time - position) >= 5) {
        prefs.pinned.time = position;
        changed = true;
      }
    }
    if (
      direct.fromPage &&
      prefs.remember &&
      last() &&
      Address.bookmark(pageURL(openURL)) === last().url &&
      (!last().episode || last().episode === direct.episode) &&
      v.duration > 300 &&
      (atStart || v.pos >= 10)
    ) {
      const pos = !finished(v.pos, v.duration, 15) ? Math.floor(v.pos) : 0;
      if ((atStart && last().pos) || Math.abs(last().pos - pos) >= 5) {
        last().pos = pos;
        last().duration = v.duration;
        changed = true;
      }
    }
    if (changed) {
      save(true);
      saveProgress();
    }
    refresh();
  }
  function returnToSite() {
    if(direct?.localID){LocalMovies.close();return;}
    Usage.endLens();
    PlayerTools.stop();
    forgetStream();
    if (direct?.fromPage) {
      const page = pageURL(openURL);
      if (!page) { post('stop'); direct=null; opened=loading=false; reset(); show('sites'); return; }
      const saved = Address.bookmark(page) === last()?.url ? queueResume(last()) : null;
      openPage(page.href, saved, false, streamID);
      return;
    }
    closeViewing();
    direct = null;
    opened = loading = false;
    reset();
    show('sites');
    refresh();
  }
  return {
    checkpoint: checkpointForStream,
    forget: forgetStream,
    open: switchPlayer,
    restorePosition,
    reconnect: reconnectStream,
    start: startStream,
    decide,
    failure: streamFailure,
    sample: streamSample,
    returnToSite
  };
})();
