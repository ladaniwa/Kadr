// Session-local policy. Times in ms, positions and contiguous buffer in seconds,
// throughput and indicated bitrate in bits/s. No host, clock or storage access.
function completeRange(v) {
  return Number.isFinite(v.duration) && v.duration > 0 && Number.isFinite(v.pos) &&
    v.pos >= 0 && v.pos <= v.duration && Number.isFinite(v.buffer) &&
    v.buffer >= 0 && v.pos + v.buffer >= v.duration - 0.05;
}
function createAdaptive() {
  const profiles = { adsl:[45,90], normal:[20,40], unstable:[60,120], save:[5,15], fast:[0,32] };
  let target, stable, last, falling, previous, cap, recovery;
  function reset() {
    target = stable = last = falling = cap = recovery = 0;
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
    if (v.paused) {
      previous = null;
      stable = falling = recovery = 0;
      return result(fixed || Math.max(target, base), 'paused');
    }
    const speed = v.speed > 0 ? v.speed : settings.speed > 0 ? settings.speed : 1;
    const ratio = v.rate > 0 && v.peak > 0 ? v.rate / (v.peak * speed) : null;
    const dt = previous ? (now - previous.time) / 1000 : 0;
    const continuous = dt > 0 && dt < 4 && v.pos >= previous.pos && v.pos - previous.pos < dt * speed + 2;
    const drop = continuous ? previous.buffer - v.buffer : 0;
    falling = continuous && drop > .3 * dt ? falling + dt : 0;
    const shrinking = falling >= 3 && v.buffer < 16;
    const risk = shrinking && v.buffer > 0 ? Math.ceil(v.buffer * dt / drop) : 0;
    const newStall = continuous && v.stalls > previous.stalls;
    previous = { time:now, pos:v.pos, buffer:v.buffer, stalls:v.stalls };
    if (!target && !continuous && settings.history > 60) target = Math.round(base + (high - base) / 4);
    let reason = 'steady';
    if (v.stalled || newStall || shrinking || (ratio !== null && ratio < 1.15) || (v.buffer < 4 && v.pos > 8)) {
      reason = v.stalled || newStall ? 'stall' : shrinking ? 'falling' :
        ratio !== null && ratio < 1.15 ? 'throughput' : 'low';
      stable = recovery = 0;
      target = high;
      last = now;
      if (settings.adapt && v.rate > 0 && v.peak > 0 && (risk || newStall || ratio < 1.05)) {
        const safe = Math.max(250000, Math.floor(Math.min(v.peak, v.rate / speed) * 0.8));
        cap = cap ? Math.min(safe, cap) : safe;
      }
    } else if (v.buffer > 12 && !falling && (ratio === null || ratio > 1.6)) {
      if (++stable >= 12 && now - last >= 20000) target = base;
    } else stable = 0;
    if (cap) {
      recovery = continuous && v.buffer >= 15 && !falling && !v.stalled && ratio > 1.4 ? recovery + dt : 0;
      if (recovery >= 25) {
        cap = cap >= v.rate / speed * 0.65 ? 0 : Math.round(cap * 1.25);
        recovery = 0;
      }
    }
    // Qualitative evidence, not a calibrated probability.
    const confidence = !risk ? 'none' : ratio !== null && ratio < 1 ? 'corroborated' : 'trend';
    return result(fixed || Math.max(target, base), reason, risk, confidence);
  }
  return { reset, update };
}
