// Translate panel preferences into a self-contained policy input.
const Adaptive = (() => {
  const policy = createAdaptive();
  let decision;
  function reset() {
    policy.reset();
    decision = undefined;
  }
  function update(sample, network, profile, now) {
    decision = policy.update(sample, network, {
      profile, buffer: prefs.usage?.buffer, adapt: prefs.comfort?.adapt, speed: direct?.speed
    }, now);
    return decision.goal;
  }
  return { reset, update, cap: () => decision?.cap ?? 0, risk: () => decision?.risk ?? 0,
    complete: () => decision?.reason === 'complete' };
})();
