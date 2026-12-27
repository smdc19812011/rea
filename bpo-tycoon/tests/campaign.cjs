// Headless story and missions: node tests/campaign.cjs [seeds] [first]. A competent bot should mostly win, a lazy one should not.
const vm = require('vm'), fs = require('fs'), path = require('path'), assert = require('assert');
const W = path.join(__dirname, '../app/src/main/assets/www');
const seeds = +process.argv[2] || 3, first = +process.argv[3] || 1, only = process.argv[4];
function engine() {
  const ctx = vm.createContext({ console, Math, JSON });
  for (const f of ['data.js', 'ai.js', 'sim.js', 'campaign.js']) vm.runInContext(fs.readFileSync(path.join(W, f), 'utf8'), ctx);
  return ctx;
}
function good({ Sim, AI, D, Campaign }) {
  const S = Sim.S;
  if (S.career.id === 'process' && S.hour === 8) for (const k of Object.keys(S.procs).sort((a, b) => S.procs[a] - S.procs[b])) if (S.procs[k] < 3 && S.cash > D.FIXES.lean.cost + 7000 && !Sim.fixBlock(k, 'lean')) Sim.startFix(k, 'lean'); /* what the brief says, before anything else */
  AI.manage(200); /* the daily routine, never forgotten */
  if (S.hour !== 8) return;
  if (S.teams.some((t) => t.fi == null)) { if (S.cash > Sim.floorCost() + 4000 && S.floors.every((f) => !f.build && f.pods.every((q) => q.fit))) Sim.buildFloor(); return; } /* save up for the bays first */
  const c = S.career, g = Campaign.goals();
  if (S.cash > 15000 && c.id !== 'process') for (const b of ['hmo', 'career', 'loyal', 'attend', 'allow']) if (S.cash > 25000 || (c.id === 'retention' && b !== 'attend')) S.ben[b] = true;
  if (S.cash > 9000) for (const k of Object.keys(S.procs).sort((a, b) => S.procs[a] - S.procs[b])) if (S.procs[k] < 3 || c.id === 'process' || S.cash > 60000) for (const how of ['auto', 'lean']) if (S.cash > D.FIXES[how].cost + 12000 && !Sim.fixBlock(k, how)) Sim.startFix(k, how);
  if (S.cash > 20000 && c.id !== 'process' && !Sim.activityWait('hall')) Sim.runActivity('hall');
  for (const u in D.UPGRADES) if (!Sim.upgradeBlock(u) && !Sim.has(u) && S.cash > D.UPGRADES[u].cost + 60000) { Sim.buyUpgrade(u); break; }
  /* grow only when the chapter asks for it */
  const want = g.find((x) => (x.g === 'floors') && !x.ok);
  if (want && S.cash > Sim.floorCost() + 15000) Sim.buildFloor();
}
function lazy({ Sim }) { const e = Sim.S.event && Sim.currentEvent(); if (e) Sim.answerEvent(e.opts.length - 1); }

function run(kind, id, bot, seed, max) {
  const ctx = engine(), { Sim, Campaign } = ctx, seen = [];
  Campaign.begin(kind, id, { site: 'Test', director: 'Tess', seed });
  const c = () => Sim.S.career;
  let switched = false;
  while (!Sim.S.over && !c().done && Sim.S.day < max) {
    while (c().inbox.length) { const x = Campaign.ack(); assert(x.title && x.text && !/undefined|NaN|\[object/.test(x.title + x.text), JSON.stringify(x)); seen.push(`d${Sim.S.day} ${x.title}${x.id === 'review' ? ' ' + c().stand : ''}`); }
    (bot === 'good' ? good : lazy)(ctx);
    if (Sim.S.event && !Sim.currentEvent()) continue; /* the person left before asking */
    Sim.tick();
    if (process.env.G && Sim.S.hour === 0 && Sim.S.day % +process.env.G === 0) console.log('   d' + Sim.S.day, Math.round(Sim.S.cash), Campaign.goals().map((x) => `${x.g} ${x.v == null ? '-' : x.v.toFixed(1)}/${x.t}`).join(', '));
    if (Sim.S.hour === 0 && Sim.S.day % 20 === 0) {
      const a = Sim.save(); Sim.load(a); assert.equal(Sim.save().length, a.length, 'save round trip');
      for (const x of Campaign.goals()) assert(x.v == null || Number.isFinite(x.v), x.g);
      const h = Campaign.head(); assert(h.title && h.total === Campaign.goals().length);
      const cards = Campaign.siteCards(); assert.equal(cards.length, 1 + c().sites.length); assert(cards.every((x) => x.site && x.hc > 0));
    }
    if (c().sites.length && !switched) { /* there and back again */
      switched = true; const here = Sim.S.site, there = c().sites[0].S.site, people = Sim.headcount();
      assert(Campaign.switchTo(0)); assert.equal(Sim.S.site, there); assert.equal(c().sites[0].S.site, here); assert(!c().sites[0].S.career && c().sites[0].S.sub && !Sim.S.sub);
      for (let i = 0; i < 24; i++) { good(ctx); Sim.tick(); }
      assert.equal(c().sites[0].S.day, Sim.S.day, 'clocks agree'); assert.equal(c().sites[0].S.hour, Sim.S.hour);
      assert(Campaign.switchTo(0)); assert.equal(Sim.S.site, here); assert(Math.abs(Sim.headcount() - people) < 40);
    }
  }
  if (process.env.G) { const t = {}; for (const p of Sim.byRole('agent')) { const k = p.st + (p.team ? '+team' : ''); t[k] = (t[k] || 0) + 1; } console.log('   agents', JSON.stringify(t), 'seats', Sim.S.teams.length * 12, 'reqs', Sim.openReqs().length, 'pipe', Sim.S.pipe, 'attr', Sim.S.attr * 3000); }
  while (c().inbox.length) seen.push(`d${Sim.S.day} ${Campaign.ack().title}`);
  const S = Sim.S, res = c().done ? `won ${c().stars}*` : S.over ? S.ended : 'unfinished';
  console.log(`${kind === 'story' ? 'story' : id} ${bot} ${seed}: ${res}, day ${S.day}, chapter ${c().chap + 1}, standing ${c().stand}, cash ${Math.round(S.cash)}`);
  if (process.env.V || !(c().done || S.over)) console.log('   ' + seen.join(' | ') + '\n   ' + Campaign.goals().map((x) => `${x.g} ${x.v == null ? '-' : x.v.toFixed(1)}/${x.t}`).join(', '));
  if (res.startsWith('won') && kind === 'story') { const d = S.day; for (let i = 0; i < 240; i++) { good(ctx); Sim.tick(); } assert(Sim.S.day > d && !Sim.S.over, 'play goes on after the promotion'); }
  return res;
}
const jobs = [['story', null, 420], ['mission', 'savior', 200], ['mission', 'process', 200], ['mission', 'retention', 200]].filter((j) => !only || (j[1] || 'story') === only);
let bad = 0;
for (const [kind, id, max] of jobs) {
  const g = [], l = [];
  for (let i = first; i < first + seeds; i++) { g.push(run(kind, id, 'good', i * 101, max)); l.push(run(kind, id, 'lazy', i * 77, max)); }
  const wins = g.filter((x) => x.startsWith('won')).length;
  if (wins < Math.ceil(seeds * 0.6)) { bad++; console.log(`!! competent bot won only ${wins} of ${seeds}`); }
  if (l.some((x) => x.startsWith('won') || x === 'unfinished')) { bad++; console.log('!! the lazy bot was not stopped'); }
}
assert.equal(bad, 0); console.log('campaign ok');
