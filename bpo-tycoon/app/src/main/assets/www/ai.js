/* The AI engine. It runs offline and decides three things:
   1. people: everyone has a strength, a weakness and trust in you. Each day they weigh what they could do and the strongest urges win.
   2. the world: seasons, the rival site and incidents, picked to fit the state of your site.
   3. deputies: site managers who run your other sites in story mode. */

/* fx: prod, qual = own output and quality. late, out, quit = multipliers. learn = extra learning. team = pull on the team's morale. mor = own morale */
D.PROS = {
  listener: { name: 'Good listener', does: 'Quality +4', qual: 4 },
  quick: { name: 'Fast on the keys', does: 'Output +5%', prod: 0.05 },
  early: { name: 'Always early', does: 'Almost never late', late: 0.2, out: 0.8 },
  loyal: { name: 'Loyal', does: 'Much less likely to quit', quit: 0.65 },
  learner: { name: 'Quick learner', does: 'Gains skill 50% faster', learn: 0.5 },
  cheer: { name: 'Lifts the room', does: 'Teams are happier around them', team: 2, mor: 2 },
  tough: { name: 'Thick-skinned', does: 'Copes with pressure', mor: 5 },
  mentor: { name: 'Happy to teach', does: 'Often coaches others', team: 1 },
};
D.CONS = {
  tardy: { name: 'Often late', does: 'Late three times as often', late: 3 },
  sickly: { name: 'Falls ill easily', does: 'Absent more often', out: 1.7 },
  gossip: { name: 'Spreads rumours', does: 'Drags the team down when unhappy', team: -2 },
  restless: { name: 'Watches the job ads', does: 'More likely to quit', quit: 1.4 },
  blunt: { name: 'Blunt with callers', does: 'Quality -4', qual: -4 },
  slow: { name: 'Slow with systems', does: 'Output -4%', prod: -0.04 },
  temper: { name: 'Short fuse', does: 'Clashes when it gets busy', team: -1 },
  money: { name: 'Always asks for more', does: 'Pushes for raises' },
};
/* how the client's own contact behaves */
D.MINDS = {
  strict: { name: 'Strict', does: 'Misses hurt more, passes please more', loss: 1.3, gain: 1.3 },
  patient: { name: 'Patient', does: 'Forgives a bad week', loss: 0.65, gain: 0.9 },
  growth: { name: 'Ambitious', does: 'Adds teams sooner', loss: 1, gain: 1, grow: 1 },
  frugal: { name: 'Watches every cent', does: 'Renews at a lower rate', loss: 1, gain: 1, cut: 0.96 },
};
/* lead = new business, acc = offer acceptance, vol = call volume, abs and late = attendance, col = daily rise in living costs, quit = resignations */
D.CLIMATE = {
  steady: { name: 'Steady season', does: 'No surprises expected.', w: 3 },
  boom: { name: 'Outsourcing boom', does: 'More clients are looking. Applicants are choosier.', lead: 1.6, acc: -0.05, w: 1.2 },
  slump: { name: 'Slow economy', does: 'Fewer new clients. Easier hiring.', lead: 0.5, acc: 0.08, quit: 0.85, w: 1 },
  peak: { name: 'Holiday peak', does: 'Call volume is up about 10%.', vol: 1.1, lead: 1.2, w: 1.1, ev: ['surge', 'absentpay', 'party'] },
  storm: { name: 'Typhoon season', does: 'More absences, late arrivals and power cuts.', abs: 0.025, late: 1.7, w: 1, ev: ['typhoon', 'power', 'net'] },
  flu: { name: 'Flu wave', does: 'More people call in sick.', abs: 0.035, w: 0.9, ev: ['flu'] },
  fuel: { name: 'Fuel and food prices climb', does: 'Living costs rise faster. Commutes take longer.', col: 0.0009, late: 1.4, w: 0.9, ev: ['prices', 'payroll'] },
  war: { name: 'Hiring war', does: 'Rivals chase your best people.', acc: -0.07, quit: 1.2, w: 0.9, ev: ['poach', 'rival'] },
};
D.RIVALS = ['Quorum Voice', 'Salita Global', 'Northgate Connect', 'Halcyon Desk'];
/* incidents the director treats as good news */
D.GOOD_NEWS = new Set(['viral', 'award', 'school', 'party']);

const AI = (() => {
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  const of = (v, lo, hi) => cl((v - lo) / (hi - lo), 0, 1); /* 0 at lo, 1 at hi; works in reverse too */
  const first = (p) => p.name.split(' ')[0];
  const S = () => Sim.S;

  /* ---------- character ---------- */
  const cache = {};
  function fx(p) {
    const k = p.pro + p.con;
    if (cache[k]) return cache[k];
    const a = D.PROS[p.pro] || {}, b = D.CONS[p.con] || {}, f = {};
    for (const n of ['prod', 'qual', 'learn', 'team', 'mor']) f[n] = (a[n] || 0) + (b[n] || 0);
    for (const n of ['late', 'out', 'quit']) f[n] = (a[n] ?? 1) * (b[n] ?? 1);
    return (cache[k] = f);
  }
  /* n is any whole number, so older saves get stable characters from the person's id */
  function character(p, n) {
    const a = Object.keys(D.PROS), b = Object.keys(D.CONS);
    p.pro = a[n % a.length]; p.con = b[Math.floor(n / a.length) % b.length]; p.trust ??= 55;
    return p;
  }
  const feel = (p, trust, morale = 0) => { p.trust = cl(p.trust + trust, 0, 100); p.morale = cl(p.morale + morale, 0, 100); };

  /* ---------- what people can do ----------
     want() returns how strongly someone feels the urge; anything under 1 is ignored.
     run() applies it and returns the line for the news feed. ask = you must decide. */
  const DUTY = {
    hr: ['sat down with the person most likely to quit', () => { const p = worst(); if (p) feel(p, 6, 8); }],
    qa: ['ran side-by-side coaching for the weakest agent', () => { const p = low(); if (p) p.skill = cl(p.skill + 4, 0, 94); }],
    it: ['patched the phones overnight', () => nudge('ticket', 0.12)],
    fac: ['fixed chairs and lights after hours', () => { for (const f of S().floors) f.wear = Math.max(0, f.wear - 5); }],
    cs: ['took a worried client to lunch', () => { const c = [...S().contracts].sort((a, b) => a.rel - b.rel)[0]; if (c) c.rel = cl(c.rel + 3, 0, 100); }],
    rec: ['found an extra applicant at a campus fair', () => { S().pipe += 1; }],
    trn: ['rewrote a confusing training module', () => nudge('kb', 0.12)],
    wfm: ['cleaned up next week\'s schedule', () => nudge('sched', 0.12)],
    fin: ['caught a billing error in your favour', () => Sim.money('revenue', 400)],
    sec: ['ran a clean-desk check', () => nudge('pay', 0.08)],
  };
  const agents = () => Sim.byRole('agent').filter((p) => p.st === 'active');
  const worst = () => agents().sort((a, b) => a.trust + a.morale - b.trust - b.morale)[0];
  const low = () => agents().sort((a, b) => a.skill - b.skill)[0];
  /* small gains add up to a full process level */
  function nudge(k, by) { S().procs[k] = cl(S().procs[k] + by, 1, 5); }
  const weakest = () => Object.entries(S().procs).sort((a, b) => a[1] - b[1])[0][0];

  const ACTS = {
    mentor: { mind: 'coaching a teammate', bub: 'talk', good: 1,
      want: (p, x) => p.team && x.mates.length > 1 && p.skill > 58 ? 0.5 * of(p.eng, 45, 80) + 0.4 * of(p.trust, 40, 80) + (p.pro === 'mentor' ? 0.6 : 0) : 0,
      run: (p, x) => { const q = x.mates.filter((m) => m !== p).sort((a, b) => a.skill - b.skill)[0]; q.skill = cl(q.skill + 4, 0, 92); feel(q, 2, 3); return `${p.name} coached ${first(q)} through a hard call.`; } },
    rally: { mind: 'lifting the team', bub: 'joy', good: 1,
      want: (p, x) => p.role === 'sup' && x.mates.length ? 0.9 * of(x.mood, 62, 40) + 0.5 * of(p.eng, 45, 75) + (p.pro === 'cheer' ? 0.5 : 0) : 0,
      run: (p, x) => { x.mates.forEach((m) => feel(m, 1, 3)); return `${p.name} got the team laughing again before the shift.`; } },
    study: { mind: 'learning the product', bub: 'talk', good: 1,
      want: (p) => p.role === 'agent' && p.skill < 72 ? 0.5 * of(p.eng, 50, 80) + (p.pro === 'learner' ? 0.65 : 0) : 0,
      run: (p) => { p.skill = cl(p.skill + 3, 0, 92); return `${p.name} stayed back to study the product guide.`; } },
    refer: { mind: 'bringing a friend to apply', bub: 'joy', good: 1,
      want: (p, x) => x.open ? 0.75 * of(p.trust, 50, 85) + 0.4 * of(p.morale, 55, 85) : 0,
      run: (p) => { S().pipe += 1; return `${p.name} brought a friend to the recruitment desk.`; } },
    save: { mind: 'going the extra mile for callers', bub: 'joy', good: 1,
      want: (p, x) => p.role === 'agent' && x.c?.isLive ? 0.55 * of(p.skill, 50, 85) + 0.35 * of(p.morale, 50, 85) + (p.pro === 'listener' ? 0.35 : 0) : 0,
      run: (p, x) => { x.c.csat = cl(x.c.csat + 0.8, 0, 98); x.c.rel = cl(x.c.rel + 0.6, 0, 100); return `${p.name} turned an angry ${x.c.name} caller into a thank-you note.`; } },
    duty: { mind: 'getting ahead of a problem', bub: 'talk', good: 1,
      want: (p) => p.dept ? 0.55 * of(p.skill, 45, 80) + 0.4 * of(p.eng, 45, 80) + (p.role === 'head' ? 0.25 : 0) + (p.pro === 'mentor' || p.pro === 'learner' ? 0.15 : 0) : 0,
      run: (p) => { const [text, go] = DUTY[p.dept]; go(); return `${p.name} (${D.DEPTS[p.dept].name}) ${text}.`; } },
    gossip: { mind: 'complaining to the others', bub: 'mad',
      want: (p, x) => x.mates.length > 1 ? 0.55 * of(p.trust, 55, 20) + 0.4 * of(p.morale, 58, 30) + (p.con === 'gossip' ? 0.5 : 0) : 0,
      run: (p, x) => { x.mates.forEach((m) => feel(m, -1.5, -1.5)); return `${p.name} told the team the site might close. It is not true.`; } },
    slack: { mind: 'doing the minimum', bub: 'cup',
      want: (p, x) => p.role === 'agent' && x.c?.isLive ? 0.95 * of(p.eng, 50, 22) + (p.con === 'slow' ? 0.15 : 0) : 0,
      run: (p, x) => { x.c.sl = cl(x.c.sl - 0.5, 0, 99); return `${p.name} stretched every break to twenty minutes.`; } },
    burn: { mind: 'calling in exhausted', bub: 'mad',
      want: (p, x) => x.c ? 0.7 * of(x.c.occ, 0.9, 1.15) + 0.6 * of(p.morale, 52, 25) - (p.pro === 'tough' ? 0.4 : 0) : 0,
      run: (p) => { p.away = S().day + 2; return `${p.name} went home exhausted and needs two days off.`; } },
    clash: { mind: 'arguing with a teammate', bub: 'mad', ask: 1,
      want: (p, x) => x.mates.length > 1 ? (p.con === 'temper' ? 0.6 : 0.1) + 0.5 * of(x.c?.occ ?? 0, 0.85, 1.1) + 0.4 * of(p.morale, 58, 32) : 0 },
    raise: { mind: 'asking for a raise', bub: 'q', ask: 1,
      want: (p) => S().day - p.since > 20 && p.skill > 55 ? 1.1 * of(Sim.compa(p), 1.03, 0.85) + (p.con === 'money' ? 0.55 : 0) + 0.25 * of(p.skill, 60, 90) : 0 },
    lead: { mind: 'hoping for a promotion', bub: 'q', ask: 1,
      want: (p) => ['agent', 'sme', 'sup'].includes(p.role) && !p.dev && p.skill > 66 ? 0.6 * of(p.skill, 64, 85) + 0.4 * of(p.eng, 50, 80) + 0.2 * of(S().day - p.since, 25, 90) : 0 },
    offer: { mind: 'thinking about another job', bub: 'mad', ask: 1,
      want: (p) => p.skill > 58 ? 0.9 * of(Sim.quitRisk(p), 0.004, 0.03) + 0.4 * of(p.trust, 50, 20) + (p.con === 'restless' ? 0.3 : 0) : 0 },
    leave: { mind: 'worried about family', bub: 'q', ask: 1, want: (p) => (p.id * 7 + S().day) % 173 === 0 ? 1.4 : 0 },
    idea: { mind: 'sketching a better process', bub: 'joy', ask: 1, good: 1,
      want: (p) => S().procs[weakest()] < 4.5 ? 0.25 + 0.5 * of(p.eng, 55, 85) + 0.35 * of(p.trust, 50, 85) + 0.2 * of(p.skill, 60, 85) + (p.pro === 'learner' ? 0.2 : 0) : 0 },
  };
  function scene() {
    const crew = {}, open = Sim.openReqs().length;
    for (const p of Sim.staff()) if (p.team && p.st === 'active') (crew[p.team] ||= []).push(p);
    const mood = {}; for (const t in crew) mood[t] = crew[t].reduce((a, p) => a + p.morale, 0) / crew[t].length;
    return (p) => ({ mates: crew[p.team] || [], mood: mood[p.team] ?? 60, c: p.c ? Sim.contract(p.c) : null, open });
  }
  const urges = (p, x) => Object.entries(ACTS).map(([k, a]) => [k, a.want(p, x)]).sort((a, b) => b[1] - a[1]);
  /* shown on a person's page */
  function mind(p) {
    if (p.st !== 'active') return [];
    return urges(p, scene()(p)).filter((u) => u[1] > 0.55).slice(0, 2).map(([k]) => ACTS[k].mind);
  }
  function news(text, tone, p, k) {
    const s = S();
    s.feed.unshift({ d: s.day, text, tone, id: p?.id, k }); s.feed.length = Math.min(s.feed.length, 24);
    if (p) Sim.emit('act', { id: p.id, bub: ACTS[k]?.bub, text, tone });
  }
  /* once a day: everyone weighs their options, only the strongest urges on the floor become actions */
  function people() {
    const s = S(), at = scene(), list = [], seen = {};
    /* the same story twice in a week gets old, so recent actions count for less */
    for (const f of s.feed.slice(0, 10)) if (f.k) seen[f.k] = (seen[f.k] || 0) + 1;
    for (const k of s.asked) seen[k] = (seen[k] || 0) + 5;
    for (const p of Sim.staff()) {
      if (p.st !== 'active' || p.out || s.day - (p.did ?? -99) < 12) continue;
      const x = at(p);
      for (const [k, u] of urges(p, x)) { const v = u + Sim.rnd() * 0.35 - (seen[k] || 0) * 0.12; if (v >= 1) list.push([v, p, k, x]); }
    }
    list.sort((a, b) => b[0] - a[0]);
    /* one person at most brings you a decision; the rest act on their own */
    const q = !s.event && s.day >= s.nextAsk && list.find((l) => ACTS[l[2]].ask);
    if (q) { ask(q[2], q[1], q[3]); q[1].did = s.day; }
    const max = 1 + Math.ceil(Sim.headcount() / 45), used = {}; let n = 0;
    for (const [, p, k, x] of list) {
      if (n >= max) break;
      if (ACTS[k].ask || p.did === s.day || used[k]) continue;
      news(ACTS[k].run(p, x), ACTS[k].good ? 'good' : 'warn', p, k);
      p.did = s.day; used[k] = (used[k] || 0) + 1; n++;
    }
  }

  /* ---------- decisions people bring to you ----------
     fx keys: cash, raise (share), trust, mor, leave (they go), stay (chance they remain), away (days), team (morale of teammates), dev, skill, proc, other (trust of the second person) */
  function ask(k, p, x) {
    const s = S(), q = k === 'clash' ? x.mates.find((m) => m !== p) : null;
    s.askd = { k, id: p.id, q: q?.id ?? null }; s.event = 'ask'; s.nextAsk = s.day + 6; s.asked = [k, ...s.asked].slice(0, 3);
    Sim.emit('act', { id: p.id, bub: ACTS[k].bub }); Sim.emit('event', current());
  }
  const ASKS = {
    raise: (p) => ['asks for a raise', `"I checked what others pay for this work. I would like to stay, but I need you to meet me halfway."`, [
      { t: 'Give an 8% raise', fx: { raise: 0.08, trust: 14, mor: 8 } }, { t: 'Promise a review next month', fx: { trust: -3 } }, { t: 'Say no', fx: { trust: -14, mor: -9 } }]],
    offer: (p) => ['has another offer', `${S().world.rival} wants ${first(p)} to start on Monday. You have until the end of the shift.`, [
      { t: 'Match the offer, 12% more pay', fx: { raise: 0.12, trust: 8, mor: 6 } }, { t: 'Talk about their future here', fx: { stay: cl(0.25 + p.trust / 140, 0.1, 0.9), trust: 6 } }, { t: 'Wish them well', fx: { leave: 1 } }]],
    lead: (p) => ['wants to move up', `"I already help half the team. What would it take to lead one?"`, [
      { t: 'Start a development plan', fx: { cash: -400, dev: 1, skill: 4, trust: 12, mor: 6 } }, { t: 'Ask them to be patient', fx: { trust: -5, mor: -3 } }]],
    clash: (p, q) => [`and ${q ? first(q) : 'a teammate'} are not speaking`, `It started over a shared headset. Now the whole bay is taking sides.`, [
      { t: 'Bring both into a room with HR', fx: { cash: -150, trust: 3, other: 3, team: 2 } }, { t: `Back ${first(p)}`, fx: { trust: 8, other: -14, team: -1 } }, { t: 'Let them sort it out', fx: { trust: -4, other: -4, team: -4 } }]],
    leave: (p) => ['needs time off', `A parent is in hospital in the province. ${first(p)} asks for five days.`, [
      { t: 'Five days, fully paid', fx: { away: 5, trust: 20, mor: 8, team: 1 } }, { t: 'Five days, unpaid', fx: { away: 5, trust: 2 } }, { t: 'Refuse, the bay is short', fx: { trust: -24, mor: -14, team: -3 } }]],
    idea: (p) => ['has an idea', `${first(p)} has drawn a better way to run "${D.PROCESSES[weakest()].name.toLowerCase()}" on the back of a pizza box. It might even work.`, [
      { t: 'Fund a small pilot', fx: { cash: -1200, proc: 0.5, trust: 9, mor: 5 } }, { t: 'Try the free half of it', fx: { proc: 0.2, trust: 4 } }, { t: 'Not now', fx: { trust: -5 } }]],
  };
  /* the open incident, whether it came from the world or from a person */
  function current() {
    const s = S();
    if (s.event !== 'ask') return D.EVENTS.find((e) => e.id === s.event) || null;
    const { k, id, q } = s.askd, p = s.staff[id];
    if (!p) { s.event = null; s.askd = null; return null; }
    const [title, text, opts] = ASKS[k](p, s.staff[q]);
    return { id: 'ask', title: `${p.name} ${title}`, text, opts, who: p };
  }
  function answer(fx) {
    const s = S(), { k, id, q } = s.askd, p = s.staff[id], o = s.staff[q]; s.askd = null;
    let out = '';
    if (fx.raise) p.ask = +(p.ask * (1 + fx.raise)).toFixed(3);
    feel(p, fx.trust || 0, fx.mor || 0);
    if (o && fx.other) feel(o, fx.other, fx.other / 2);
    if (fx.team && p.team) for (const m of Sim.staff()) if (m.team === p.team && m !== p) feel(m, fx.team / 2, fx.team);
    if (fx.away) p.away = s.day + fx.away;
    if (fx.dev) p.dev = 1;
    if (fx.skill) p.skill = cl(p.skill + fx.skill, 0, 94);
    if (fx.proc) nudge(weakest(), fx.proc);
    if (fx.leave || (fx.stay && Sim.rnd() > fx.stay)) { Sim.quit(p, k === 'offer' ? 'pay' : 'life'); out = `${p.name} left for ${s.world.rival}.`; } else if (fx.stay) out = `${p.name} is staying.`;
    if (out) news(out, fx.leave || !s.staff[id] ? 'warn' : 'good');
    return out;
  }

  /* ---------- the world ---------- */
  const climate = () => D.CLIMATE[S().world.clim];
  /* 0 = comfortable, 1 = in deep trouble. The director eases off when you struggle and pushes when you coast. */
  function strain() {
    const s = S(), live = s.contracts.filter((c) => c.isLive), cs = live.flatMap(Sim.clauses);
    return cl((s.cash < 8000 ? 0.25 : 0) + (s.red ? 0.25 : 0) + (cs.length ? cs.filter((x) => !x.ok).length / cs.length * 0.5 : 0) + (Sim.average('morale') < 50 ? 0.15 : 0), 0, 1);
  }
  function chooseClimate() {
    const w = S().world, h = strain(), kind = { slump: 1, steady: 1, boom: 1 };
    const opts = Object.entries(D.CLIMATE).filter(([k]) => k !== w.clim).map(([k, c]) => [k, c.w * (kind[k] ? 0.7 + h * 1.4 : 1.25 - h)]);
    let r = Sim.rnd() * opts.reduce((a, o) => a + o[1], 0);
    return (opts.find((o) => (r -= o[1]) <= 0) || opts[0])[0];
  }
  function world() {
    const s = S(), w = s.world, c = climate();
    if (c.col) s.mkt.col += c.col;
    if (!w.next && s.day >= w.until - 5) { w.next = chooseClimate(); news(`Outlook: ${D.CLIMATE[w.next].name.toLowerCase()} expected next week. ${D.CLIMATE[w.next].does}`, 'warn'); }
    if (s.day >= w.until) { w.clim = w.next || chooseClimate(); w.next = null; w.until = s.day + 14 + Math.floor(Sim.rnd() * 12); Sim.emit('climate', D.CLIMATE[w.clim]); }
    if (s.day % 7 === 5 && s.day > 14) rival();
  }
  /* the rival reads your site each week and picks its best move */
  function rival() {
    const s = S(), w = s.world, war = w.clim === 'war' ? 0.4 : 0;
    const target = agents().filter((p) => p.skill > 60).sort((a, b) => pull(b) - pull(a))[0];
    const moves = [['wait', 0.75], ['poach', target ? pull(target) * 0.6 + war : 0], ['undercut', of(s.rep, 20, 70) * 0.8 + s.leads.length * 0.06], ['pay', of(Sim.headcount(), 60, 300) * 0.6 + war]];
    const [move] = moves.map(([k, u]) => [k, u + Sim.rnd() * 0.5]).sort((a, b) => b[1] - a[1])[0];
    w.last = move;
    if (move === 'undercut') { w.under = s.day + 10; news(`${w.rival} is offering clients lower prices for the next ten days. Your bids are 8 points less likely to win.`, 'warn'); }
    if (move === 'pay') { s.mkt.wage += 0.012; news(`${w.rival} raised its starting pay. Market pay moves with it.`, 'warn'); }
    if (move === 'poach' && !s.event && s.day >= s.nextAsk) { ask('offer', target, scene()(target)); target.did = s.day; }
  }
  const pull = (p) => p.skill / 100 + (1 - Sim.compa(p)) * 2 + (55 - p.trust) / 60;
  /* how fitting an incident is right now */
  function fit(e) {
    const h = strain();
    let k = climate().ev?.includes(e.id) ? 3 : 1;
    if (D.GOOD_NEWS.has(e.id)) k *= 0.8 + h * 1.6; else k *= 1.2 - h * 0.7;
    if (e.id === 'survey' && Sim.average('eng') < 55) k *= 1.8;
    if (e.id === 'absentpay' && S().ontime < 88) k *= 1.8;
    if ((e.id === 'viral' || e.id === 'award') && S().rep > 45) k *= 1.5;
    return k;
  }

  /* ---------- deputies ---------- */
  /* what an option is worth to someone minding the shop */
  function worth(fx) {
    const cash = Sim.fxCash(fx), poor = S().cash < 15000 ? 2.2 : 1;
    return cash / 900 * poor + (fx.morale || 0) + (fx.eng || 0) + (fx.rel || 0) * 1.3 + (fx.rep || 0) * 2 - (fx.absent || 0) * 45 - (fx.quit || 0) * 200 - (fx.outage || 0) * 4 + (fx.skill || 0) * 5 +
      (fx.trust || 0) * 0.2 + (fx.mor || 0) * 0.1 + (fx.team || 0) + (fx.proc || 0) * 8 - (fx.raise || 0) * 20 - (fx.leave ? 6 : 0) - (fx.away || 0) * 0.2;
  }
  /* a deputy handles the daily routine; a weak one forgets things */
  function manage(skill) {
    const s = S();
    if (s.event) { const e = current(); if (e) Sim.answerEvent(e.opts.map((o, i) => [worth(o.fx), i]).sort((a, b) => b[0] - a[0])[0][1]); }
    if (s.hour !== 8 || Sim.rnd() > 0.45 + skill / 180) return;
    if (s.cash < 6000) Sim.borrow(10000); else if (s.loan && s.cash > 50000) Sim.repay(10000);
    if (Sim.vacantLeads().length) Sim.fillAllLeads();
    for (const d in D.DEPTS) if (Sim.deptStaff(d).length < Sim.deptNeed(d) && s.cash > 9000) Sim.hireDept(d, Sim.candidates('staff', d)[0]);
    for (const g in s.pay) if (s.pay[g] < s.mkt.wage - 0.03) Sim.setPay(g, 1);
    s.autoAct = s.cash > 20000;
    const homeless = s.teams.some((t) => t.fi == null);
    if (homeless && s.cash > 12000) s.floors.forEach((f, i) => f.pods.forEach((q, j) => { if (!q.fit && s.teams.some((t) => t.fi == null)) Sim.fitPod(i, j); }));
    if (homeless && s.cash > Sim.floorCost() + 15000 && s.floors.every((f) => !f.build && f.pods.every((q) => q.fit))) Sim.buildFloor();
    for (const c of s.contracts) if (c.offer) Sim.answerOffer(c.id, c.offer.type === 'renew' || (!homeless && s.cash > 15000));
    if (!homeless && s.contracts.length < 5 && Sim.openReqs().length < 8 && s.cash > 12000 && !s.leads.some((l) => l.bid)) { const l = s.leads.find((x) => Sim.winChance(x, 1) > 0); if (l) Sim.bid(l.id, 1); }
  }
  const fresh = () => ({ clim: 'steady', until: 16, next: null, rival: D.RIVALS[Math.floor(Sim.rnd() * D.RIVALS.length)], under: 0, last: 'wait' });

  return { fx, character, mind, people, current, answer, climate, strain, world, fit, manage, fresh, news, nudge };
})();
if (typeof globalThis !== 'undefined') globalThis.AI = AI;
