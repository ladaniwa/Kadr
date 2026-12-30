// The caller supplies a local calendar and consumes change notifications.
function createLedger(clock,dirty=()=>{},painted=()=>{}){
  const kinds = ['wifi', 'cell', 'other'];
  const fields = ['rx', 'tx', 'in', 'out', 'errors', 'drops'];
  // Indices 6–9 hold measured milliseconds, peak receive bits/s, player and web bytes.
  const blank = () => Array(10).fill(0);
  const pad = (n) => String(n).padStart(2, '0');
  const key = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const days = (now) =>
    Array.from({ length: 90 }, (_, i) =>
      key(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i, 12))
    );
  const table = new Map();
  let today='',dates=[];
  const fresh = () => ({ day: '', month: '', wifi: [0, 0], cell: [0, 0] });
  let totals = fresh();
  function charge(kind, delta = 0) {
    const date = key(clock()),
      month = date.slice(0, 7);
    if (totals.month !== month) {
      totals = fresh();
      totals.month = month;
    }
    if (totals.day !== date) {
      totals.day = date;
      totals.wifi[0] = totals.cell[0] = 0;
    }
    if (!['wifi', 'cell'].includes(kind)) return [0, 0];
    if (valid(delta) && delta > 0 && Number.isSafeInteger(totals[kind][1] + delta)) {
      totals[kind][0] += delta;
      totals[kind][1] += delta;
      dirty();
    }
    return totals[kind].slice();
  }
  function calendar(now) {
    if (today === key(now)) return;
    today = key(now);
    dates = days(now);
    compact();
  }
  // After 30 days fold each network into one daily row, retaining all counters.
  function compact() {
    for (const [id, row] of table) {
      const age = dates.indexOf(id.slice(0, 10));
      if (age < 0) {
        table.delete(id);
        dirty();
        continue;
      }
      if (age < 30 || id.slice(11, 13) === '00') continue;
      const day = id.slice(0, 11) + '00' + id.slice(13);
      const total = table.get(day) || blank();
      merge(total, row);
      table.set(day, total);
      table.delete(id);
      dirty();
    }
  }
  function reset(){
    totals=fresh();table.clear();today='';dates=[];
  }
  function init(raw) {
    reset();
    calendar(clock());
    if (typeof raw !== 'string' || !raw || raw.length > 512000) return;
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    if (
      parsed?.version !== 1 ||
      !parsed.hours ||
      typeof parsed.hours !== 'object' ||
      Array.isArray(parsed.hours)
    )
      return;
    charge('wifi');
    for (const [id, row] of Object.entries(parsed.hours)) {
      if (
        !/^\d{4}-\d\d-\d\dT([01]\d|2[0-3])\/(wifi|cell|other)$/.test(id) ||
        !Array.isArray(row) ||
        row.length !== 10 ||
        !row.every((n) => Number.isSafeInteger(n) && n >= 0 && n < 96e12)
      )
        continue;
      const mask=parsed.missing?.[id];
      if(Number.isInteger(mask)&&mask>0&&mask<=3){
        if(mask&1)row[4]=null;
        if(mask&2)row[5]=null;
      }
      if (dates.includes(id.slice(0, 10))) table.set(id, row);
      else dirty();
      const kind = id.slice(14),
        date = id.slice(0, 10);
      if (kind !== 'other' && date <= today && date.startsWith(totals.month)) {
        const n = row[8] + row[9];
        if (Number.isSafeInteger(totals[kind][1] + n)) {
          totals[kind][1] += n;
          if (date === today) totals[kind][0] += n;
        }
      }
    }
    compact();
    const old = parsed.totals;
    if (old?.month === totals.month) {
      for (const kind of ['wifi', 'cell']) {
        const pair = old[kind];
        if (
          Array.isArray(pair) &&
          pair.length === 2 &&
          pair.every((n) => Number.isSafeInteger(n) && n >= 0) &&
          pair[1] >= pair[0]
        ) {
          totals[kind][1] = Math.max(totals[kind][1], pair[1]);
          if (old.day === today) totals[kind][0] = Math.max(totals[kind][0], pair[0]);
        }
      }
    }
  }
  const valid = (n) => Number.isSafeInteger(n) && n >= 0 && n < 4e12;
  function merge(dst, src) {
    for (let i = 0; i < 10; i++) dst[i] = i === 7 ? Math.max(src[i], dst[i]) : dst[i]===null || src[i]===null ? null : dst[i] + src[i];
  }
  function record(kind, data) {
    if (!kinds.includes(kind)) return;
    const now = clock();
    calendar(now);
    const id = today + 'T' + pad(now.getHours()) + '/' + kind;
    const row = table.get(id)?.slice() || blank();
    merge(row, data);
    if (!row.every((n,i)=>valid(n)||((i===4||i===5)&&n===null))) return;
    table.set(id, row);
    dirty();
    painted();
  }
  function add(kind, diff, dt) {
    if (!diff || !['wifi', 'cell'].includes(kind) || !(dt > 500 && dt < 6500)) return;
    const data = fields.map((k,i) => i>=4 && !Object.hasOwn(diff,k) ? null : diff[k]);
    if (data.some((n,i)=>n===null ? i<4 || Object.hasOwn(diff,fields[i]) : !valid(n)||n>=(i<2?2e9:1e7))) return;
    record(kind, [...data, Math.round(dt), Math.round((diff.rx * 8000) / dt), 0, 0]);
  }
  function observed(index, delta, kind) {
    if (!valid(delta) || !delta) return;
    const data = blank();
    data[index] = delta;
    record(kind, data);
  }
  function encode(){
    // v1 readers still receive numeric rows. Absence is independent of a measured zero.
    const hours={},missing={};
    for(const [id,row] of table){
      const mask=(row[4]===null?1:0)|(row[5]===null?2:0);
      if(mask)missing[id]=mask;
      hours[id]=mask?row.map(n=>n??0):row;
    }
    return JSON.stringify({version:1,hours,totals,missing:Object.keys(missing).length?missing:undefined});
  }
  return {init,reset,encode,charge,calendar,table,dates:()=>dates,add,observed,blank,pad,merge};
}
function thresholds(totals,limits,delta){
    const hits = [];
    for (let i = 0; i < 3; i++) {
      const limit = limits[i] * 1e6;
      if (!limit) continue;
      const threshold = [100, 80, 50].find(
        (n) => totals[i] >= (limit * n) / 100 && totals[i] - delta < (limit * n) / 100
      );
      if (threshold) hits.push({i,percent:threshold});
    }
    return hits;
}
