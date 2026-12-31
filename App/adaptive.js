// Session-local policy. Times in ms, positions and contiguous buffer in seconds,
// throughput and indicated bitrate in bits/s. No host, clock or storage access.
function completeRange(v) {
  return Number.isFinite(v.duration) && v.duration > 0 && Number.isFinite(v.pos) &&
    v.pos >= 0 && v.pos <= v.duration && Number.isFinite(v.buffer) &&
    v.buffer >= 0 && v.pos + v.buffer >= v.duration - 0.05;
}
function createAdaptive() {
  const profiles = { adsl:[45,90], normal:[20,40], unstable:[60,120], save:[5,15], fast:[0,32] };
  let weak, steps, strong, reducedAt, priorPeak, headroom;
  let drain, target, stable, last, falling, previous, cap, recovery;
  function reset() {
    priorPeak = headroom = weak = steps = strong = 0;
    reducedAt = -Infinity;
    drain = target = stable = last = falling = cap = recovery = 0;
    previous = null;
  }
  reset();
  function update(v, net, settings, now) {
    const result = (goal, reason, risk = 0, confidence = 'none') =>
      ({ goal, cap, risk, reason, confidence });
    if (!net.allowed || net.costly || net.limited || net.kind !== 'wifi') {
      reset();
      return result(0, 'network');
    }
    const [base, high] = Object.hasOwn(profiles, settings.profile) ? profiles[settings.profile] : profiles.fast;
    const manual = settings.buffer;
    const fixed = Number.isInteger(manual) && manual >= 10 && manual <= 90 ? manual : 0;
    // Only the range contiguous with the playhead counts. Never infer an end on live video.
    if (completeRange(v)) {
      reset();
      return result(fixed || base, 'complete');
    }
    if (v.paused || v.mediaError) {
      reset();
      return result(fixed || base, v.paused ? 'paused' : 'error');
    }
    const automatic = !!settings.adapt && !(v.quality > 0);
    if (!automatic) cap = weak = steps = strong = recovery = 0;
    const speed = v.speed > 0 ? v.speed : settings.speed > 0 ? settings.speed : 1;
    const ratio = Number.isFinite(v.rate) && Number.isFinite(v.peak) && v.rate > 0 && v.peak > 0 ? v.rate / (v.peak * speed) : null;
    const dt = previous ? (now - previous.time) / 1000 : 0;
    const continuous = dt > 0 && dt < 4 && previous.speed === speed &&
      previous.id === v.id && previous.epoch === v.epoch && previous.automatic === automatic &&
      previous.profile === settings.profile && v.pos >= previous.pos && v.pos - previous.pos < dt * speed + 2;
    if (previous && !continuous) reset();
    const drop = continuous ? previous.buffer - v.buffer : 0;
    falling = continuous && drop > .3 * dt ? falling + dt : 0;
    // Smooth consecutive losses. A refill or discontinuity invalidates the slope.
    const loss = falling ? Math.min(speed, drop / dt) : 0;
    drain = loss && drain ? .65 * drain + .35 * loss : loss;
    const horizon = drain && v.buffer > 0 ? Math.ceil(v.buffer / drain) : Infinity;
    const shrinking = falling >= 3 && (v.buffer < 16 || horizon <= 15);
    const risk = shrinking && horizon <= 45 ? horizon : 0;
    const newStall = continuous && Number.isFinite(previous.stalls) && Number.isFinite(v.stalls) && v.stalls > previous.stalls;
    // The native log is cached between polls. Count changed transfers only.
    const fresh = !continuous || v.bytes === undefined ||
      (Number.isFinite(v.bytes) && Number.isFinite(previous.bytes) && v.bytes > previous.bytes);
    if (ratio === null || ratio >= 1.05) weak = 0;
    else if (fresh) weak = Math.min(2, weak + 1);
    previous = { id:v.id, epoch:v.epoch, automatic, bytes:v.bytes, speed, profile:settings.profile, time:now, pos:v.pos, buffer:v.buffer, stalls:v.stalls };
    if (!target && !continuous && settings.history > 60) target = Math.round(base + (high - base) / 4);
    let reason = 'steady';
    if (v.stalled || newStall || shrinking || (ratio !== null && ratio < 1.15) || (v.buffer < 4 && v.pos > 8)) {
      reason = v.stalled || newStall ? 'stall' : shrinking ? 'falling' :
        ratio !== null && ratio < 1.15 ? 'throughput' : 'low';
      stable = recovery = 0;
      // Raise in quarter-profile steps. Reserve maximum for acute pressure.
      const urgent = v.stalled || newStall || (risk && risk <= 12) ||
        (ratio !== null && ratio < .85) || v.buffer < 4;
      const weight = urgent ? 1 : shrinking ? .75 : .5;
      target = Math.max(target, Math.round(base + weight * (high - base)));
      last = now;
      const acute = newStall || (v.stalled && ratio < 1.05) || risk || (ratio !== null && ratio < .85);
      if (automatic && ratio !== null && (acute || weak >= 2) &&
          (!cap || newStall || (fresh && now - reducedAt >= 5000))) {
        const safe = Math.max(250000, Math.min(100000000, Math.floor(Math.min(v.peak, v.rate / speed) * .8)));
        if (!cap || safe < cap * .9) {
          priorPeak = Math.max(priorPeak, v.peak);
          cap = safe;
          reducedAt = now;
          steps = 0;
        }
      }
    } else if (v.buffer > 12 && !falling && (ratio === null || ratio > 1.6)) {
      stable += continuous ? dt : 0;
      if (stable >= 12 && now - last >= 20000) target = base;
    } else stable = 0;
    if (cap) {
      const healthy = continuous && v.buffer >= 15 && falling < 3 && !v.stalled && !newStall && ratio > 1.4;
      recovery = healthy ? recovery + dt : 0;
      strong = healthy ? Math.min(2, strong + Number(fresh)) : 0;
      // A lower rendition can look healthy despite too little headroom for the old one.
      headroom = healthy && v.rate > 1.4 * priorPeak * speed ? headroom + dt : 0;
      if (recovery >= 25 && strong >= 2 && (steps < 3 || headroom >= 25)) {
        const budget = Math.min(100000000, Math.floor(v.rate / speed * .65));
        steps = Math.min(4, steps + 1);
        if (headroom >= 25 && (steps === 4 || cap >= budget || cap >= 80000000)) {
          cap = priorPeak = headroom = 0;
        } else if (steps < 4) cap = Math.max(cap, Math.min(budget, Math.round(cap * 1.25)));
        strong = recovery = 0;
      }
    }
    // Qualitative evidence, not a calibrated probability.
    const confidence = !risk ? 'none' : ratio !== null && ratio < 1 ? 'corroborated' : 'trend';
    return result(fixed || Math.max(target, base), reason, risk, confidence);
  }
  return { reset, update };
}

function createWifiHistory(persist) {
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
  function saveScores() { persist(scores ? [...scores] : []); }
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

}
