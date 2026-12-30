// Translate panel preferences into a self-contained policy input.
// Only five bounded scores cross the bridge. Zero means no observations.
// The previous score loses 25% of its weight per new observation.
const WifiHistory = createWifiHistory(scores => post('learning',{scores}));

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
