/* Story and missions: goals, board reviews, being fired or promoted, and the sites your deputies run.
   Only the site you run is Sim.S. The others sit in career.sites and are ticked through Sim.visit. */
const Campaign = (() => {
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  const S = () => Sim.S, C = () => Sim.S?.career;
  const sum = (a) => a.reduce((x, y) => x + y, 0);

  /* ---------- gauges ---------- */
  const live = () => S().contracts.filter((c) => c.isLive);
  const G = {
    leads: { name: 'Empty officer chairs', low: true, fmt: 'num', get: () => Sim.vacantLeads().length },
    seats: { name: 'Seats filled with certified agents', fmt: 'pct', get: () => { const t = S().teams.length * D.TEAM_SIZE; return t ? Sim.byRole('agent').filter((p) => p.team && p.st === 'active').length / t * 100 : null; } },
    live: { name: 'Accounts live', fmt: 'num', get: () => live().length },
    ontime: { name: 'People here and on time', fmt: 'pct', get: () => S().ontime },
    sla: { name: 'Contract targets met', fmt: 'pct', get: () => { const x = live().flatMap(Sim.clauses); return x.length ? x.filter((q) => q.ok).length / x.length * 100 : null; } },
    rel: { name: 'Weakest client relationship', fmt: 'num', get: () => { const x = live(); return x.length ? Math.min(...x.map((c) => c.rel)) : null; } },
    profit: { name: 'Daily operating profit', fmt: 'usd', get: () => Sim.profit7() },
    acc: { name: 'Client accounts', fmt: 'num', get: () => S().contracts.length },
    floors: { name: 'Operations floors open', fmt: 'num', get: () => Sim.opsFloors().filter((f) => !f.build).length },
    rep: { name: 'Reputation', fmt: 'num', get: () => S().rep },
    eng: { name: 'Engagement', fmt: 'num', get: () => Sim.average('eng') },
    stay: { name: 'Expected to stay 90 days', fmt: 'pct', get: () => (Sim.byRole('agent').length ? Sim.retention() * 100 : null) },
    know: { name: 'Site knowledge', fmt: 'num', get: () => S().know },
    proc: { name: 'Process score', fmt: 'num', get: () => Sim.procIndex() },
    cph: { name: 'Cost per agent hour', low: true, fmt: 'usd', get: () => Sim.costHour() },
    kept: { name: 'Original accounts kept', fmt: 'num', get: () => C() ? C().base.accounts - C().lost : null },
    rsites: { name: 'Sites in your region', fmt: 'num', get: () => 1 + (C()?.sites.length || 0) },
    rsla: { name: 'Contract targets met, weakest site', fmt: 'pct', get: () => region('sla', (a) => Math.min(...a)) },
    rstay: { name: 'Expected to stay 90 days, weakest site', fmt: 'pct', get: () => region('stay', (a) => Math.min(...a)) },
    rprofit: { name: 'Daily profit, all sites', fmt: 'usd', get: () => region('profit', sum) },
    racc: { name: 'Client accounts, all sites', fmt: 'num', get: () => region('acc', sum) },
    rhc: { name: 'People, all sites', fmt: 'num', get: () => sum([S(), ...(C()?.sites || []).map((x) => x.S)].map((s) => Object.keys(s.staff).length)) },
  };
  const gauge = (g) => { const v = G[g].get(); return Number.isFinite(v) ? v : null; };
  function region(g, fold) {
    const v = [gauge(g), ...(C()?.sites || []).map((x) => Sim.visit(x.S, () => gauge(g)))].filter((x) => x != null);
    return v.length ? fold(v) : null;
  }
  /* what the player sees rounded is what counts, so 80% never reads as a miss against 80% */
  function row({ g, t }) {
    const m = G[g], v = gauge(g), r = v == null ? null : m.fmt === 'usd' && Math.abs(t) < 100 && t ? Math.round(v * 10) / 10 : Math.round(v);
    return { g, name: m.name, v, t, low: !!m.low, fmt: m.fmt, ok: r != null && (m.low ? r <= t : r >= t) };
  }
  const say = (x) => (x.v == null ? 'no reading' : x.fmt === 'pct' ? Math.round(x.v) + '%' : x.fmt === 'usd' ? (x.v < 0 ? '-$' : '$') + Math.abs(Math.round(x.v)).toLocaleString('en-US') : Math.round(x.v));

  /* ---------- sites ---------- */
  const EASY = ['telco', 'retail', 'food', 'travel', 'tech', 'game', 'util'];
  /* n different industries, fixed by the seed */
  function mix(seed, n) {
    const a = [...EASY]; let x = Math.abs(seed | 0) + 1;
    return Array.from({ length: n }, () => { x = (x * 16807) % 2147483647; return a.splice(x % a.length, 1)[0]; });
  }
  /* long contracts, so nothing runs out in the middle of a mission */
  const extend = (s, days) => { for (const c of s.contracts) c.end = Math.max(c.end, s.day + days); return s; };
  function openSite(site, o) {
    const s = S(), seed = Math.floor(Sim.rnd() * 1e9), [a, b] = mix(seed, 2);
    const state = Sim.visit(s, () => {
      const n = Sim.stage({ seed, site, director: s.director, mode: 'story', day: s.day, hour: s.hour, rep: 26, spare: 2, skill: [48, 66], tenure: [10, 160], ontime: 88, know: 48,
        accounts: [{ ind: a, day: 2, night: 0, live: true, rel: 55 }, { ind: b, day: 0, night: 1, live: true, rel: 55 }], leads: 1, mgrs: true, ...o });
      extend(n, 90); n.sub = true;
      return n;
    });
    state.hour = s.hour - 1; /* chapters open inside a tick, and sites() runs at the end of that same tick */
    const p = Sim.visit(state, () => Sim.candidates('som')[0]);
    C().sites.push({ dep: { name: p.name, skill: p.skill, look: p.look, pro: p.pro, con: p.con, trait: p.trait }, S: state });
    return p.name;
  }

  /* ---------- story ---------- */
  const STORY = {
    name: 'Story', text: 'Take over a newly bought site, make it work, then run a region. Miss too many targets and the board lets you go.',
    chapters: [
      { id: 'handover', name: 'The handover', days: 27,
        text: 'Head office bought this site last week and gave it to you. Two accounts are signed and neither is live yet. Fill every officer chair, get agents certified, and have people arriving on time before the phones open.',
        goals: [{ g: 'leads', t: 0 }, { g: 'seats', t: 85 }, { g: 'ontime', t: 88 }, { g: 'live', t: 2 }],
        kpi: [{ g: 'leads', t: 1 }, { g: 'ontime', t: 86 }] },
      { id: 'results', name: 'First results', days: 40, hold: 7,
        text: 'The phones are ringing. The board now wants proof: meet your contracts, keep the clients calm and stop losing money.',
        goals: [{ g: 'sla', t: 85 }, { g: 'ontime', t: 89 }, { g: 'rel', t: 60 }, { g: 'profit', t: 0 }],
        kpi: [{ g: 'sla', t: 70 }, { g: 'seats', t: 85 }, { g: 'ontime', t: 86 }, { g: 'stay', t: 60 }] },
      { id: 'grow', name: 'Room to grow', days: 75, hold: 3,
        text: 'You have earned some trust. Win new clients, lease a second operations floor, and keep service steady while the site fills up.',
        goals: [{ g: 'acc', t: 4 }, { g: 'floors', t: 2 }, { g: 'seats', t: 80 }, { g: 'sla', t: 75 }],
        kpi: [{ g: 'sla', t: 70 }, { g: 'profit', t: 0 }, { g: 'ontime', t: 87 }, { g: 'stay', t: 62 }] },
      { id: 'second', name: 'A second site', days: 70, hold: 7,
        text: 'The board has given you another site. A deputy runs whichever one you are not in. Open your career page to see both and to move between them.',
        goals: [{ g: 'rsla', t: 75 }, { g: 'rstay', t: 65 }, { g: 'rprofit', t: 1500 }, { g: 'racc', t: 7 }],
        kpi: [{ g: 'rsla', t: 65 }, { g: 'rprofit', t: 0 }, { g: 'ontime', t: 87 }, { g: 'rstay', t: 60 }],
        enter: () => `${openSite('Hillside Two', { cash: 45000, fill: 0.8, sups: 0.7, morale: 56, eng: 50, trust: 50, depts: { rec: 2, trn: 1, hr: 1, qa: 1, wfm: 1, it: 1, fac: 1 } })} is the deputy at Hillside Two.` },
      { id: 'region', name: 'The region', days: 90, hold: 7,
        text: 'A third site joins your list and the regional director is about to retire. Show the board that all three sites hold up at the same time.',
        goals: [{ g: 'rsites', t: 3 }, { g: 'rhc', t: 300 }, { g: 'rsla', t: 75 }, { g: 'rprofit', t: 4000 }, { g: 'rep', t: 45 }],
        kpi: [{ g: 'rsla', t: 65 }, { g: 'rprofit', t: 1500 }, { g: 'ontime', t: 87 }, { g: 'rstay', t: 62 }],
        enter: () => `${openSite('Bayfront Three', { cash: 60000, fill: 0.9, sups: 1, morale: 60, eng: 54, trust: 54, depts: { rec: 2, trn: 1, hr: 2, qa: 1, wfm: 1, it: 1, fac: 1, fin: 1 } })} is the deputy at Bayfront Three.` },
    ],
  };

  /* ---------- missions ---------- */
  const MISSIONS = {
    savior: { name: 'Savior', days: 70, text: 'Three failing accounts, empty officer chairs and little cash. Win the clients back.',
      brief: 'The last director walked out. Three clients are close to leaving, half the supervisors are gone and the bank is calling. Lose two of these accounts and it is over.',
      goals: [{ g: 'kept', t: 2 }, { g: 'sla', t: 80 }, { g: 'rel', t: 66 }, { g: 'profit', t: 0 }],
      fail: () => C().base.accounts - C().lost < 2,
      setup(seed) {
        const [a, b, c] = mix(seed, 3);
        return Sim.stage({ seed, cash: 32000, loan: 30000, rep: 20, spare: 1, fill: 0.68, sups: 0.35, mgrs: false, skill: [42, 60], morale: 45, eng: 42, trust: 42, tenure: [5, 120], know: 40, ontime: 83, leads: 0,
          accounts: [{ ind: a, day: 2, night: 0, live: true, sl: 58, csat: 63, qa: 65, rel: 62 }, { ind: b, day: 1, night: 0, live: true, sl: 62, csat: 65, qa: 66, rel: 65 }, { ind: c, day: 0, night: 1, live: true, sl: 55, csat: 62, qa: 64, rel: 61 }],
          depts: { rec: 1, trn: 1, hr: 1, fac: 1 } });
      } },
    process: { name: 'Process improver', days: 80, text: 'A steady site that wastes money every hour. Fix how the work gets done.',
      brief: 'The clients are patient and the seats are full, yet almost nothing is left at the end of the week. Four processes are broken. Open Site, then Process, to see which ones and start fixing them.',
      goals: [{ g: 'proc', t: 56 }, { g: 'cph', t: 0 }, { g: 'sla', t: 80 }, { g: 'profit', t: 300 }],
      setup(seed) {
        const [a, b, c] = mix(seed, 3), keys = Object.keys(D.PROCESSES), procs = {}; let x = Math.abs(seed | 0) + 7;
        for (let i = 0; i < 4; i++) { x = (x * 16807) % 2147483647; procs[keys.splice(x % keys.length, 1)[0]] = i < 2 ? 1 : 2; }
        const s = Sim.stage({ seed, cash: 75000, loan: 20000, rep: 30, spare: 1, fill: 0.95, sups: 1, mgrs: true, skill: [48, 66], morale: 58, eng: 52, trust: 55, tenure: [20, 220], know: 48, ontime: 87, leads: 0, procs, pay: 1.28,
          accounts: [{ ind: a, day: 2, night: 0, live: true, rel: 62 }, { ind: b, day: 1, night: 0, live: true, rel: 60 }, { ind: c, day: 0, night: 1, live: true, rel: 60 }],
          depts: { rec: 2, trn: 2, hr: 2, qa: 2, wfm: 1, it: 2, fac: 2, fin: 1, cs: 1 } });
        return s;
      } },
    retention: { name: 'Retention', days: 85, text: 'People keep leaving and take what they know with them. Give them a reason to stay.',
      brief: 'Pay is 12% under the market and nobody trusts the office. The people who knew how things work have left, so new agents learn by guessing. Slow the exits and rebuild what the site knows.',
      goals: [{ g: 'stay', t: 80 }, { g: 'know', t: 56 }, { g: 'eng', t: 60 }, { g: 'sla', t: 70 }],
      setup(seed) {
        const [a, b, c] = mix(seed, 3);
        return Sim.stage({ seed, cash: 70000, loan: 0, rep: 24, spare: 1, fill: 0.78, sups: 0.75, mgrs: true, skill: [38, 58], morale: 44, eng: 36, trust: 32, tenure: [2, 45], know: 22, ontime: 84, pay: 0.88, leads: 0, procs: { kb: 2, coach: 2 },
          accounts: [{ ind: a, day: 2, night: 0, live: true, rel: 52 }, { ind: b, day: 1, night: 0, live: true, rel: 52 }, { ind: c, day: 0, night: 1, live: true, rel: 50 }],
          depts: { rec: 2, trn: 1, hr: 1, qa: 1, wfm: 1, it: 1, fac: 1 } });
      } },
  };

  /* ---------- running a career ---------- */
  const plan = () => { const c = C(); return c.kind === 'story' ? STORY.chapters[c.chap] : MISSIONS[c.id]; };
  const goals = () => plan().goals.map((x) => row(C().base[x.g] != null ? { g: x.g, t: C().base[x.g] } : x));
  const level = (v) => (v >= 70 ? 'Secure' : v >= 45 ? 'Steady' : v >= 25 ? 'Under watch' : 'Final warning');
  function card(id, title, text, tone = '', btn = 'Continue') {
    const x = { id, title, text, tone, btn }; C().inbox.push(x); Sim.emit('brief', x);
  }
  const ack = () => C()?.inbox.shift();
  function standing(by) {
    const c = C(), was = c.stand;
    if (c.done) return;
    c.stand = Math.round(cl(c.stand + by, 0, 100));
    if (was >= 25 && c.stand < 25 && c.stand > 0) card('warning', 'Final warning', 'The board has lost patience. One more bad result could end your time here.', 'bad', 'I understand');
  }

  function idleCost(s) {
    const twin = JSON.parse(JSON.stringify({ ...s, career: undefined, sub: true }));
    return Sim.visit(twin, () => { for (let i = 0; i < 24 * 9; i++) { if (Sim.S.event) Sim.answerEvent(0); Sim.tick(); } return Sim.costHour(); });
  }
  function begin(kind, id, o = {}) {
    const seed = o.seed ?? Math.floor(Math.random() * 1e9), M = kind === 'mission' ? MISSIONS[id] : null;
    let s;
    if (M) s = extend(M.setup(seed), M.days + 30);
    else {
      const [a, b] = mix(seed, 2);
      s = extend(Sim.stage({ seed, cash: 95000, rep: 20, spare: 1, fill: 0, sups: 0, mgrs: false, ontime: 90, leads: 0, depts: { rec: 2, trn: 1, hr: 1, fac: 1 },
        accounts: [{ ind: a, day: 1, night: 0, live: false, ramp: 13 }, { ind: b, day: 0, night: 1, live: false, ramp: 18 }] }), 110);
    }
    s.mode = kind; s.site = o.site || s.site || 'Harbor One'; s.director = o.director || s.director || 'Director';
    const days = M ? M.days : STORY.chapters[0].days;
    s.career = { kind, id: M ? id : 'story', chap: 0, from: s.day, by: s.day + days, hold: 0, stand: 60, revs: [], next: s.day + 14, inbox: [], sites: [], done: false, stars: 0, lost: 0, base: { accounts: s.contracts.length } };
    /* the cost target is a cut against what this very site costs when nobody steps in */
    if (id === 'process') s.career.base.cph = +(idleCost(s) * 0.96).toFixed(1);
    if (M) card('brief', M.name, `${M.brief} You have ${days} days.`, '', 'Start work');
    else chapterCard(0);
    return s;
  }
  function chapterCard(i, extra = '') {
    const ch = STORY.chapters[i];
    card('chapter', `Chapter ${i + 1}: ${ch.name}`, `${ch.text}${extra ? ' ' + extra : ''} You have ${ch.days} days.`, '', 'Start work');
  }
  function nextChapter() {
    const c = C(), s = S(), early = s.day <= c.by;
    standing(early ? 14 : 6); c.hold = 0;
    if (c.chap === STORY.chapters.length - 1) {
      c.done = true; c.stars = 3;
      card('promoted', 'Regional director', `The board voted this morning. ${s.director}, the region is yours, ${1 + c.sites.length} sites and ${gauge('rhc')} people. You can keep running it for as long as you like.`, 'good', 'Take the job');
      Sim.emit('won', { id: 'story', stars: 3, day: s.day });
      return;
    }
    card('done', `${STORY.chapters[c.chap].name}: done`, early ? 'The board noticed that you finished in time.' : 'It took longer than the board wanted, but it is done.', 'good');
    c.chap++;
    const ch = STORY.chapters[c.chap], extra = ch.enter?.() || '';
    c.from = s.day; c.by = s.day + ch.days;
    chapterCard(c.chap, extra);
  }
  function review() {
    const c = C(), s = S(), rows = plan().kpi.map(row).filter((x) => x.v != null);
    c.next = s.day + 14;
    if (!rows.length) return;
    const bad = rows.filter((x) => !x.ok), delta = (rows.length - bad.length) * 4 - bad.length * 8;
    c.revs.unshift({ d: s.day, rows: rows.map(({ g, v, t, ok }) => ({ g, v, t, ok })), delta }); c.revs.length = Math.min(c.revs.length, 12);
    card('review', bad.length ? 'Board review: targets missed' : 'Board review: all targets met',
      bad.length ? `${bad.map((x) => `${x.name}: ${say(x)}, wanted ${x.low ? 'at most' : 'at least'} ${say({ ...x, v: x.t })}`).join('. ')}.` : 'The board is happy with how the site is run.', bad.length ? 'bad' : 'good');
    standing(delta);
  }
  function win() {
    const c = C(), s = S(), left = (c.by - s.day) / (c.by - c.from);
    c.done = true; c.stars = left >= 0.35 ? 3 : left >= 0.12 ? 2 : 1;
    card('won', `${MISSIONS[c.id].name}: mission complete`, `You did it on day ${s.day} with ${pl(Math.max(0, c.by - s.day), 'day')} to spare. ${pl(c.stars, 'star')} of 3. You can keep running the site.`, 'good');
    Sim.emit('won', { id: c.id, stars: c.stars, day: s.day });
  }
  const pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

  /* end of every day on the site you run */
  function daily() {
    const c = C(), s = S();
    if (!c || c.done || s.over) return;
    c.hold = goals().every((x) => x.ok) ? c.hold + 1 : 0;
    if (c.kind === 'mission') {
      if (c.hold >= 3) win();
      else if (plan().fail?.()) Sim.end('accounts');
      else if (s.day > c.by) Sim.end('deadline');
      return;
    }
    if (c.hold >= (plan().hold || 2)) nextChapter();
    else if (s.day > c.by) {
      c.by = s.day + 20;
      card('late', 'Deadline missed', `The board expected "${plan().name}" to be finished by now. You have 20 more days.`, 'bad', 'I understand');
      standing(-18);
    }
    if (!c.done && s.day >= c.next) review();
    if (c.stand <= 0) Sim.end('fired');
  }
  /* a client left or a contract ran out */
  function lost(x) {
    const c = C(); if (!c || c.done) return;
    c.lost++;
    if (c.kind === 'story') { card('lost', `${x.name} is gone`, 'The board heard about it before you called them.', 'bad'); standing(-6); }
  }
  /* one hour at every site you are not in */
  function sites() {
    const c = C(), s = S();
    for (const x of c.sites) {
      x.S.world = s.world; x.S.mkt = s.mkt;
      Sim.visit(x.S, () => { AI.manage(x.dep.skill); x.S.event = null; Sim.tick(); });
      if (x.S.red >= 10) {
        x.S.cash = 10000; x.S.red = 0;
        card('bailout', `${x.S.site} needed a rescue`, `${x.S.site} was ten days in the red, so head office covered its debts. Spend some time there.`, 'bad');
        standing(-8);
        if (c.stand <= 0 && !c.done) Sim.end('fired');
      }
    }
  }
  function switchTo(i) {
    const cur = S(), c = cur.career, x = c?.sites[i];
    if (!x || cur.over) return false;
    const next = x.S;
    delete cur.career; cur.sub = true;
    delete next.sub; next.career = c; next.mode = cur.mode; next.world = cur.world; next.mkt = cur.mkt;
    next.director = cur.director; next.me = cur.me; next.muted = cur.muted;
    x.S = cur; Sim.use(next);
    return true;
  }
  function siteCards() {
    const one = (i, s, dep) => ({ i, site: s.site, dep, hc: Object.keys(s.staff).length, sla: gauge('sla'), profit: gauge('profit'), cash: s.cash });
    return [one(null, S(), null), ...(C()?.sites || []).map((x, i) => Sim.visit(x.S, () => one(i, x.S, x.dep)))];
  }
  function head() {
    const c = C(), g = goals(), met = g.filter((x) => x.ok).length, days = Math.max(0, c.by - S().day);
    if (c.done) return { title: c.kind === 'story' ? 'Regional director' : `${plan().name}: complete`, sub: 'Keep the good work going.', days: 0, met: g.length, total: g.length, stand: c.stand };
    return { title: c.kind === 'story' ? `Chapter ${c.chap + 1}: ${plan().name}` : plan().name, sub: `${met === g.length ? `All goals met, hold them ${pl(Math.max(1, (c.kind === 'mission' ? 3 : plan().hold || 2) - c.hold), 'more day')}` : `${met} of ${g.length} goals met`}, ${pl(days, 'day')} left`, days, met, total: g.length, stand: c.stand };
  }

  return { STORY, MISSIONS, G, begin, gauge, goals, head, level, ack, daily, lost, sites, switchTo, siteCards };
})();
if (typeof globalThis !== 'undefined') globalThis.Campaign = Campaign;
