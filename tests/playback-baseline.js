'use strict';
// Deterministic policy comparison for 2.4. An idealised queue, not an AVPlayer or device measurement.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = ['adaptive','playback'].map(name => fs.readFileSync('App/'+name+'.js','utf8')).join('\n') + ';Adaptive';
const policy = new vm.Script(source);
const paths = {
  stable: () => 6,
  adsl: () => 1.6,
  dips: t => t % 90 < 40 ? 0.45 : 4,
  outage: t => t >= 30 && t < 44 ? 0 : 2.6
};
function run(path, variants) {
  const controller = policy.runInNewContext({ direct:null, prefs: { comfort: { adapt: true } } });
  const net = { kind: 'wifi', allowed: true };
  // One second per tick. Instant variant changes, no protocol overhead or transport retries.
  let pos = 0, waiting = 0, stalls = 0, stalled = false, buffer = 0, megabits = 0;
  let firstPlay = null, target = 45, warnings = 0;
  for (let t = 0; pos < 600; t++) {
    assert(t < 3600, 'Trace failed to finish');
    const rate = path(t);
    const cap = controller.cap() / 1e6;
    const peak = variants && cap && cap < 2 ? (cap >= 1.2 ? 1.2 : 0.6) : 2;
    const seconds = Math.min(rate / peak, Math.max(0, target - buffer), 600 - pos - buffer);
    buffer += seconds;
    megabits += seconds * peak;
    const blocked = buffer < 1 - 1e-8;
    if (blocked && firstPlay !== null) {
      if (!stalled) stalls++;
      waiting++;
    } else if (!blocked) {
      firstPlay ??= t + 1;
      buffer = Math.max(0, buffer - 1);
      pos++;
    }
    stalled = blocked && firstPlay !== null;
    target = controller.update({ duration:600, rate: rate * 1e6, peak: peak * 1e6, pos, buffer, stalls, stalled },
      net, 'adsl', t * 1000);
    if (controller.risk()) warnings++;
  }
  return { firstPlay, stalls, waiting, waitingPerHour: waiting * 3600 / pos,
    payloadMB: +((megabits / 8).toFixed(2)), warningTicks: warnings };
}
const results = {};
for (const [name, path] of Object.entries(paths)) {
  results[name] = { fixed: run(path, false), variants: run(path, true) };
  assert.equal(results[name].fixed.payloadMB, 150);
}
assert.equal(results.stable.fixed.waiting, 0);
assert.equal(results.stable.fixed.warningTicks, 0);
assert(results.adsl.fixed.waiting > 0 && results.outage.fixed.waiting > 0);
console.log(JSON.stringify({ model: 'Synthetic 600 s, ADSL profile, 2 Mbps or 0.6/1.2/2 Mbps', results }, null, 2));
