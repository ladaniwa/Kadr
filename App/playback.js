// Translate panel preferences into a self-contained policy input.
// Only five bounded scores cross the bridge. Zero means no observations.
// The previous score loses 25% of its weight per new observation.
const WifiHistory = (() => {
  const profiles = ['fast', 'normal', 'adsl', 'unstable', 'save'];
  let scores, last, available = true;
  function load(raw, unavailable = false) {
    available = !unavailable;
    scores = last = null;
    if (!available || typeof raw !== 'string' || !raw || raw.length > 64) return;
    try {
      const data = JSON.parse(raw);
      if (Array.isArray(data) && data.length === 6 && data[0] === 1)
        scores = data.slice(1).map(n => Number.isInteger(n) && n >= 0 && n <= 101 ? n : 0);
    } catch { /* Invalid optional data leaves learning disabled. */ }
  }
  function saveScores() { post('learning', { scores: scores ? [...scores] : [] }); }
  function clear(enabled) {
    if (!available) return;
    last = null;
    scores = enabled ? profiles.map(() => 0) : null;
    saveScores();
  }
  function observe(v, net, profile, now) {
    const i = profiles.indexOf(profile);
    if (!scores || i < 0 || !net.allowed || net.kind !== 'wifi' || net.limited || net.costly ||
        (v.speed !== undefined && v.speed !== 1) || v.paused || v.stalled || v.quality > 0 || v.mediaError || completeRange(v) || !(v.duration > 0) ||
        !Number.isFinite(v.bytes) || !Number.isFinite(v.pos)) {
      last = null;
      return;
    }
    const prev = last;
    last = { i, id:v.id, speed:v.speed, pos:v.pos, now, bytes:v.bytes, epoch:v.epoch, sampled:now };
    const dt = prev && (now - prev.now) / 1000;
    if (!prev || i !== prev.i || v.id !== prev.id || v.epoch !== prev.epoch || v.bytes < prev.bytes || v.speed !== prev.speed ||
        !(dt > 0 && dt < 4) || v.pos < prev.pos || v.pos - prev.pos > dt * (v.speed || 1) + 2) return;
    last.sampled = prev.sampled;
    if (v.bytes <= prev.bytes || now - prev.sampled < 15000 ||
        !Number.isFinite(v.rate) || !Number.isFinite(v.peak) || v.rate <= 0 || v.peak <= 0) return;
    last.sampled = now;
    const stress = Math.round(100 * Math.max(0, 1 - v.rate / (1.5 * v.peak))) + 1;
    const next = Math.round(.75 * (scores[i] || 51) + .25 * stress);
    if (next !== scores[i]) { scores[i] = next; saveScores(); }
  }
  return { load, clear, observe, available: () => available, reset: () => { last = null; }, enabled: () => !!scores,
    score: profile => scores?.[profiles.indexOf(profile)] || 0 };
})();

const Adaptive = (() => {
  const policy = createAdaptive();
  let decision, cause;
  function limitReason() {
    return decision?.cap ? cause : null;
  }
  function reset() {
    WifiHistory.reset();
    policy.reset();
    decision = cause = undefined;
  }
  function update(sample, network, profile, now) {
    WifiHistory.observe(sample, network, profile, now);
    const prior = decision?.cap || 0;
    decision = policy.update(sample, network, {
      profile, history: WifiHistory.score(profile), buffer: prefs.usage?.buffer, adapt: prefs.comfort?.adapt && !(typeof requestedHeight === 'number' && requestedHeight > 0), speed: direct?.speed
    }, now);
    if (!decision.cap) cause = null;
    else if (!prior || decision.cap < prior) cause = decision.reason;
    else if (decision.cap > prior) cause = 'recovery';
    return decision.goal;
  }
  return { reset, update, limitReason, cap: () => decision?.cap ?? 0, risk: () => decision?.risk ?? 0,
    complete: () => decision?.reason === 'complete' };
})();
