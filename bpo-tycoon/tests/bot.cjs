// Headless autoplay: node tests/bot.js [days] [seeds]. Prints balance and checks invariants.
const vm = require('vm'), fs = require('fs'), path = require('path'), assert = require('assert');
const W = path.join(__dirname, '../app/src/main/assets/www');
const days = +process.argv[2] || 200, seeds = +process.argv[3] || 6, first = +process.argv[4] || 1;
function engine() {
  const ctx = vm.createContext({ console, Math, JSON });
  for (const f of ['data.js', 'ai.js', 'sim.js']) vm.runInContext(fs.readFileSync(path.join(W, f), 'utf8'), ctx);
  return { Sim: ctx.Sim, D: ctx.D };
}
function invariants(Sim, D) {
  const S = Sim.S;
  assert(Number.isFinite(S.cash) && Number.isFinite(S.rep));
  for (const t of S.teams) {
    if (t.fi != null) assert.equal(S.floors[t.fi].pods[t.pi][t.shift], t.id);
    assert(Sim.agentsOf(t.id).length <= D.TEAM_SIZE);
    for (const k of ['sup', 'sme']) if (t[k]) assert(S.staff[t[k]], 'dangling ' + k);
    assert(Sim.contract(t.c));
  }
  S.floors.forEach((f) => f.pods.forEach((p) => ['day', 'night'].forEach((s) => p[s] && assert(Sim.team(p[s])))));
  for (const p of Sim.staff()) { assert(D.PROS[p.pro] && D.CONS[p.con] && p.trust >= 0 && p.trust <= 100); assert(p.eng >= 0 && p.eng <= 100 && p.morale >= 0 && p.morale <= 100 && p.skill >= 0 && p.skill <= 100); if (p.team) assert(Sim.team(p.team)); }
}
function play(seed, bot) {
  const { Sim, D } = engine();
  let S = Sim.newGame({ seed });
  const rows = [];
  while (S.day <= days && !S.over) {
    if (S.event) Sim.answerEvent(bot !== 'lazy' ? 0 : Sim.currentEvent().opts.length - 1);
    if (S.hour === 8) {
      invariants(Sim, D);
      if (bot !== 'lazy') {
        if (S.cash < 6000) Sim.borrow(10000); else if (S.loan && S.cash > 60000) Sim.repay(10000);
        if (Sim.vacantLeads().length) Sim.fillAllLeads();
        for (const d in D.DEPTS) if (Sim.deptStaff(d).length < Sim.deptNeed(d) && S.cash > 9000) Sim.hireDept(d, Sim.candidates('staff', d)[0]);
        if (Sim.openReqs().length > 12 && Sim.deptStaff('rec').length < 6 && S.cash > 15000) Sim.hireDept('rec', Sim.candidates('staff', 'rec')[0]);
        const need = S.teams.filter((t) => t.fi == null).length;
        S.floors.forEach((f, i) => f.pods.forEach((p, j) => { if (!p.fit && need && S.cash > 12000) Sim.fitPod(i, j); }));
        if (bot === 'good') for (const g in S.pay) while (S.pay[g] < S.mkt.wage - 0.02 && Sim.setPay(g, 1));
        if (bot === 'good' && S.cash > 30000) S.autoAct = true;
        for (const b of ['hmo', 'career', 'loyal', 'attend', 'allow']) if (bot === 'good' && S.cash > 50000) S.ben[b] = true;
        if (S.teams.some((t) => t.fi == null) && S.floors.every((f) => f.build <= 0 && f.pods.every((p) => p.fit)) && S.floors.every((f) => !f.build)) { if (S.cash < Sim.floorCost() + 10000) Sim.borrow(20000); if (S.cash > Sim.floorCost() + 10000) Sim.buildFloor(); }
        for (const l of S.leads) if (!l.bid && need === 0 && Sim.openReqs().length < 8 && S.leads.filter((x) => x.bid).length < 1 && S.cash > 9000) Sim.bid(l.id, 1);
        for (const c of S.contracts) if (c.offer) Sim.answerOffer(c.id, c.offer.type === 'renew' || (need === 0 && S.cash > 12000));
        for (const u in D.UPGRADES) if (!S.upgrades[u] && !Sim.upgradeBlock(u) && S.cash > D.UPGRADES[u].cost + 45000) { Sim.buyUpgrade(u); break; }
      } else {
        for (const l of S.leads) if (!l.bid) Sim.bid(l.id, 0);
        while (S.pay.agent > 0.83 && Sim.setPay('agent', -1));
        if (S.teams.some((t) => t.fi == null)) S.floors.forEach((f, i) => f.pods.forEach((p, j) => Sim.fitPod(i, j)));
      }
    }
    Sim.tick();
    if (S.hour === 0 && S.day % 25 === 0) {
      const before = Sim.save(); S = Sim.load(before); assert.equal(Sim.save().length, before.length);
      rows.push(`d${S.day} $${Math.round(S.cash / 1000)}k rep${S.rep.toFixed(0)} hc${Sim.headcount()} acc${S.contracts.length} fl${S.floors.length} mor${(Sim.staff().reduce((a, p) => a + p.morale, 0) / Sim.headcount()).toFixed(0)} eng${Sim.average('eng').toFixed(0)} ont${S.ontime.toFixed(0)} know${S.know.toFixed(0)} ${S.world.clim} keep${(Sim.retention() * 100).toFixed(0)} attr${(S.attr * 3000).toFixed(0)} mkt${S.mkt.wage.toFixed(2)} ` + S.contracts.slice(0, 4).map((c) => `${c.sl.toFixed(0)}/${c.csat.toFixed(0)}/${c.qa.toFixed(0)}r${c.rel.toFixed(0)}`).join(' '));
    }
  }
  console.log(`\nseed ${seed} ${bot}: ${S.over ? 'BANKRUPT day ' + S.day : 'alive'}; goals ${S.goals.length}/${D.GOALS.length}`);
  if (process.env.V) console.log(rows.join('\n'));
  return S;
}
for (let i = first; i < first + seeds; i++) play(i * 101, 'good');
// 'plain' runs the site well but never touches pay, benefits or culture
for (let i = first; i < first + Math.min(2, seeds); i++) play(i * 101, 'plain');
if (first === 1) for (let i = 1; i <= 2; i++) play(i * 77, 'lazy');
