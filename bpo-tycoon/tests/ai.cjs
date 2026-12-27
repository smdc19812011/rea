/* checks the AI engine: node tests/ai.cjs */
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const W = path.join(__dirname, '../app/src/main/assets/www');
const ctx = { console, performance }; vm.createContext(ctx);
vm.runInContext(['data.js', 'ai.js', 'sim.js'].map((f) => fs.readFileSync(path.join(W, f), 'utf8')).join('\n') + '\n;globalThis.x={D,Sim,AI};', ctx);
const { D, Sim, AI } = ctx.x;
const opts = { seed: 9, site: 'T', director: 'D', mode: 'free', day: 40, cash: 90000, rep: 45, accounts: [{ ind: 'telco', day: 3, night: 2, live: true, rel: 50 }, { ind: 'retail', day: 2, night: 0, live: true }, { ind: 'bank', day: 1, live: false }], fill: 0.9, sups: 0.8, depts: { rec: 3, trn: 1, hr: 2, qa: 2, it: 1, wfm: 1, fac: 1, fin: 1, cs: 1 }, tenure: [10, 200] };

/* everyone has a character, and the same seed gives the same world */
const a = JSON.stringify(Sim.stage(opts)), b = JSON.stringify(Sim.stage(opts));
assert.equal(a, b);
for (const p of Sim.staff()) assert(D.PROS[p.pro] && D.CONS[p.con]);
assert(Sim.byRole('agent').length > 60 && Sim.S.contracts.length === 3);

/* play on: people act, seasons change, the rival moves, decisions survive a save */
const did = {}, seasons = new Set(), rivals = new Set(), kinds = new Set(); let asks = 0;
Sim.on((t, d) => { if (t === 'act') did[d.bub] = (did[d.bub] || 0) + 1; });
for (const seed of [1, 2, 3, 4, 5, 6]) {
  Sim.stage({ ...opts, seed, morale: 30 + seed * 10, trust: 20 + seed * 12, pay: 0.85 + seed * 0.04 });
  let t = 0;
  for (let h = 0; h < 24 * 90 && !Sim.S.over; h++) {
    Sim.tick(); if (seed > 2) AI.manage(80); seasons.add(Sim.S.world.clim); rivals.add(Sim.S.world.last);
    if (h % 24 === 9) for (const p of Sim.staff().slice(0, 50)) assert(Array.isArray(AI.mind(p)));
    if (Sim.S.event) {
      const saved = Sim.save(); assert(Sim.load(saved) !== false); const e = Sim.currentEvent();
      assert(e && e.title && e.text && !/undefined|NaN/.test(e.title + e.text + e.opts.map((o) => o.t)), JSON.stringify(e));
      if (e.who) { asks++; kinds.add(Sim.S.askd.k); }
      Sim.answerEvent(t++ % e.opts.length); assert(!Sim.S.event && !Sim.S.askd);
    }
  }
  for (const f of Sim.S.feed) assert(!/undefined|NaN|null/.test(f.text), f.text);
  for (const p of Sim.staff()) assert(p.trust >= 0 && p.trust <= 100 && p.morale >= 0 && p.morale <= 100);
  console.log(`seed ${seed} day ${Sim.S.day}: ${Sim.headcount()} staff, trust ${Sim.average('trust').toFixed(0)}, on time ${Sim.S.ontime.toFixed(0)}, knowledge ${Sim.S.know.toFixed(0)}`);
  console.log(Sim.S.feed.slice(0, 4).map((f) => '   ' + f.text).join('\n'));
}
console.log({ did, asks, kinds: [...kinds], seasons: [...seasons], rivals: [...rivals] });
assert(kinds.size >= 5 && seasons.size >= 5 && rivals.size >= 3);

/* a leaver in the middle of a decision must not break it */
Sim.stage(opts); const p = Sim.byRole('agent')[0]; Sim.S.event = 'ask'; Sim.S.askd = { k: 'raise', id: p.id, q: null }; Sim.quit(p, 'pay'); assert.equal(Sim.currentEvent(), null); Sim.answerEvent(0); assert(!Sim.S.event);

/* processes */
Sim.stage(opts); Sim.S.procs.flow = 1; const i0 = Sim.procIndex(); assert(Sim.startFix('flow', 'lean')); assert(!Sim.startFix('flow', 'lean'));
for (let h = 0; h < 24 * 16; h++) { if (Sim.S.event) Sim.answerEvent(0); Sim.tick(); }
assert(Sim.procIndex() > i0 && Sim.S.projects.length === 0); assert(Sim.costHour() > 0);

/* a site run by its deputy, without touching the one you see */
const other = Sim.stage({ ...opts, seed: 5 }); const mine = Sim.stage(opts); let heard = 0; Sim.on(() => heard++);
other.sub = true; for (let h = 0; h < 24 * 60; h++) Sim.visit(other, () => { Sim.tick(); AI.manage(70); });
assert(Sim.S === mine && heard === 0 && mine.day === 40 && other.day === 100); console.log('deputy: cash', Math.round(other.cash), 'accounts', other.contracts.length, 'red', other.red);

/* saves from version 1.0 */
Sim.load(fs.readFileSync(path.join(__dirname, 'save-1.0.json'), 'utf8')); for (const q of Sim.staff()) assert(q.pro && q.con);
const s1 = Sim.save(); Sim.load(s1); assert.equal(Sim.save(), s1); for (let h = 0; h < 240; h++) { if (Sim.S.event) Sim.answerEvent(0); Sim.tick(); }
console.log('ok');
