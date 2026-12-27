/* Save bank: ten slots for each mode in localStorage. A slot holds one line of summary, then the save itself,
   so the list can be drawn without parsing whole games and the two can never disagree. */
const Saves = (() => {
  const MODES = ['free', 'story', 'mission'], SLOTS = 10, OLD = 'site-director-save', RECORDS = 'sd-records';
  const key = (mode, i) => `sd-${mode}-${i}`;
  const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  /* when storage is full setItem throws and the old value stays as it was */
  const set = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
  const drop = (k) => { try { localStorage.removeItem(k); } catch { /* storage unavailable */ } };

  /* Storage holds about five million characters and a 700-person save is mostly repeated field names, so each common
     piece of JSON is stored as one private-use character. Saves depend on the order: only ever add to the end. */
  const WORDS = ['{"id":', ...'name role skill morale look eng since trait ask dept team c st out late trust pro con away did'.split(' ').map((k) => `,"${k}":`),
    ',"role":"agent"', ',"st":"active"', ',"trait":null', ',"ask":1', ',"dept":null', ',"out":0', ',"late":0', ',"team":null', ',"c":null', '},"'];
  const code = new Map(WORDS.map((w, n) => [w, String.fromCharCode(0xE000 + n)]));
  const finder = new RegExp([...WORDS].sort((a, b) => b.length - a.length).map((w) => w.replace(/[{}]/g, '\\$&')).join('|'), 'g');
  const PRIVATE = /[\uE000-\uF8FF]/g;
  const pack = (json) => json.replace(PRIVATE, (c) => '\\u' + c.charCodeAt(0).toString(16)).replace(finder, (w) => code.get(w));
  const unpack = (text) => text.replace(PRIVATE, (c) => WORDS[c.charCodeAt(0) - 0xE000] ?? c);

  function meta(mode, i) {
    const raw = get(key(mode, i));
    if (raw === null) return null;
    try {
      const cut = raw.indexOf('\n'), m = JSON.parse(raw.slice(0, cut));
      if (cut > 0 && m && typeof m === 'object' && raw[cut + 1] === '{' && raw.endsWith('}')) return { ...m, mode };
    } catch { /* reported as damaged below */ }
    return { mode, damaged: true, site: 'Damaged save', director: '', day: 0, cash: 0, hc: 0, label: 'This save cannot be read', at: 0 };
  }
  const list = (mode) => Array.from({ length: SLOTS }, (_, i) => meta(mode, i));
  const free = (mode) => list(mode).indexOf(null);
  function read(mode, i) { const m = meta(mode, i), raw = m && !m.damaged && get(key(mode, i)); return raw ? unpack(raw.slice(raw.indexOf('\n') + 1)) : null; }
  const write = (mode, i, m, json) => set(key(mode, i), JSON.stringify(m) + '\n' + pack(json));
  const clear = (mode, i) => drop(key(mode, i));
  function last() {
    const all = MODES.flatMap((mode) => list(mode).map((m, i) => ({ mode, i, meta: m }))).filter((x) => x.meta && !x.meta.damaged);
    return all.sort((a, b) => b.meta.at - a.meta.at)[0] || null;
  }

  function records() { try { const r = JSON.parse(get(RECORDS)); return r && typeof r === 'object' ? r : {}; } catch { return {}; } }
  const record = (id) => records()[id] || null;
  function setRecord(id, r) {
    const all = records(), old = all[id];
    if (old && (old.stars > r.stars || (old.stars === r.stars && old.day <= r.day))) return true;
    all[id] = { stars: r.stars, day: r.day };
    return set(RECORDS, JSON.stringify(all));
  }

  /* versions before 1.3 kept one game under one key */
  function migrate() {
    const raw = get(OLD), i = raw === null ? -1 : free('free');
    if (i < 0) return;
    let m = {};
    try { const s = JSON.parse(raw); m = { mode: 'free', site: s.site, director: s.director, day: s.day, cash: Math.round(s.cash), hc: Object.keys(s.staff).length, label: 'Free play', at: Date.now() }; } catch { /* kept, and listed as damaged */ }
    /* one key at a time: a large save may not fit twice, so put the old one back if the copy fails */
    if (write('free', i, m, raw)) drop(OLD);
    else { drop(OLD); if (!write('free', i, m, raw)) set(OLD, raw); }
  }
  migrate();

  return { MODES, SLOTS, list, read, write, clear, free, last, record, setRecord };
})();
