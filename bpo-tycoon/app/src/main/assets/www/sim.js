/* Game engine: pure state and rules, no DOM. One tick = one hour. */
const Sim = (() => {
  let S = null;
  let quiet = 0; /* above 0 while another site is being simulated */
  const listeners = [];
  const emit = (type, data) => { if (!quiet) listeners.forEach((f) => f(type, data)); };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* seeded RNG kept in state so saves are reproducible */
  function rnd() {
    S.rng = (S.rng + 0x6d2b79f5) | 0;
    let t = Math.imul(S.rng ^ (S.rng >>> 15), 1 | S.rng);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const rr = (a, b) => a + rnd() * (b - a);
  const ri = (a, b) => Math.floor(rr(a, b + 1));
  const pick = (a) => a[Math.floor(rnd() * a.length)];

  const staff = () => Object.values(S.staff);
  const byRole = (r) => staff().filter((p) => p.role === r);
  const headcount = () => Object.keys(S.staff).length;
  const deptStaff = (d) => staff().filter((p) => p.dept === d);
  const contract = (id) => S.contracts.find((c) => c.id === id);
  const team = (id) => S.teams.find((t) => t.id === id);
  const teamsOf = (cid) => S.teams.filter((t) => t.c === cid);
  const opsFloors = () => S.floors.filter((f) => f.kind === 'ops');
  const policy = (k) => D.POLICIES[k].opts[S.policy[k]];
  const has = (u) => !!S.upgrades[u];

  function log(text, tone = '', go = null) {
    S.log.unshift({ d: S.day, h: S.hour, text, tone, go });
    S.log.length = Math.min(S.log.length, 60);
    emit('log', S.log[0]);
  }
  function money(cat, amt) {
    S.cash += amt;
    S.books[cat] = (S.books[cat] || 0) + amt;
  }

  /* ---------- people ---------- */
  function person(role, o = {}) {
    const p = {
      id: S.nextId++, name: pick(D.NAMES.first) + ' ' + pick(D.NAMES.last), role,
      skill: Math.round(rr(38, 60)), morale: Math.round(rr(60, 75)), look: ri(0, 23),
      eng: Math.round(rr(48, 60)), since: S.day, trait: null, ask: 1, dept: null, team: null, c: null, st: 'active', out: 0, late: 0, ...o,
    };
    return AI.character(p, ri(0, 1e6));
  }
  function add(p) { S.staff[p.id] = p; return p; }
  function unassign(p) {
    for (const t of S.teams) {
      if (t.sup === p.id) t.sup = null;
      if (t.sme === p.id) t.sme = null;
    }
    for (const c of S.contracts) {
      if (c.mgr === p.id) c.mgr = null;
      c.ams = c.ams.filter((i) => i !== p.id);
    }
    S.soms = S.soms.filter((i) => i !== p.id);
    p.team = null; p.c = null;
  }
  function remove(p) { unassign(p); delete S.staff[p.id]; emit('left', p.id); }
  function quit(p, why) {
    S.exits.push({ d: S.day, why }); S.leftTotal++;
    /* what they knew leaves with them */
    if (p.role === 'agent') S.know = clamp(S.know - 45 * Math.min(1, (S.day - p.since) / 60) / Math.max(20, byRole('agent').length), 0, 100);
    remove(p);
  }
  function payOf(p) {
    let v = basePay(p);
    if (shiftOf(p) === 'night') v *= 1 + policy('nd').mult;
    if (p.role === 'agent') v += policy('bonus').per;
    return v;
  }
  const groupOf = (role) => (role === 'agent' ? 'agent' : role === 'staff' || role === 'head' ? 'dept' : 'lead');
  const premium = (p) => (p.role === 'agent' && p.c && contract(p.c)?.prem) || 0;
  const basePay = (p) => D.ROLES[p.role].pay * p.ask * S.pay[groupOf(p.role)] + premium(p);
  /* 1 = paid exactly what the market pays for this job today */
  const compa = (p) => basePay(p) / (D.ROLES[p.role].pay * p.ask * S.mkt.wage);
  const livingCost = () => D.MARKET.living * S.mkt.col;
  /* how many times over the daily pay covers the cost of living */
  const comfort = (p) => (basePay(p) + (p.role === 'agent' ? policy('bonus').per + (S.ben.allow ? 3 : 0) : 0)) / livingCost();
  function setPay(group, dir) {
    const role = D.PAY_GROUPS[group].show, old = S.pay[group], next = +(old + dir * D.MARKET.step).toFixed(2);
    if (next > D.MARKET.max || (group === 'agent' ? D.ROLES.agent.pay * next < D.MARKET.minWage - 0.3 : next < 0.8)) return false;
    S.pay[group] = next;
    /* cuts sting more than raises please; undoing a change on the same day costs nothing */
    if (S.payBase.day !== S.day) S.payBase = { day: S.day, ...{ agent: S.pay.agent, lead: S.pay.lead, dept: S.pay.dept, [group]: old }, felt: {} };
    const felt = Math.max(-20, Math.min(8, (next - S.payBase[group]) * (next < S.payBase[group] ? 110 : 40))), d = felt - (S.payBase.felt[group] || 0);
    S.payBase.felt[group] = felt;
    for (const p of staff()) if (groupOf(p.role) === group) { p.trust = clamp(p.trust + d * 0.6, 0, 100); p.morale = clamp(p.morale + d, 0, 100); p.eng = clamp(p.eng + d * 0.5, 0, 100); }
    return !!role;
  }
  function shiftOf(p) {
    if (p.team) return team(p.team)?.shift || 'day';
    if (p.c && (p.role === 'am' || p.role === 'mgr')) {
      const c = contract(p.c);
      if (c && !c.need.day) return 'night';
    }
    return p.dept && p.id % 4 === 0 ? 'night' : 'day';
  }
  function inShift(shift, h) {
    return shift === 'day' ? h >= 8 && h < 17 : h >= 20 || h < 5;
  }
  /* late people miss the first hour of their shift */
  function onSite(p, h = S.hour) { const s = p.st === 'training' ? 'day' : shiftOf(p); return !p.out && inShift(s, h) && !(p.late && h === D.SHIFTS[s].from); }

  /* leadership chairs that should exist right now */
  function slots() {
    const out = [];
    for (const t of S.teams) {
      out.push({ key: 'sup:' + t.id, role: 'sup', t: t.id, c: t.c, who: t.sup });
      out.push({ key: 'sme:' + t.id, role: 'sme', t: t.id, c: t.c, who: t.sme });
    }
    for (const c of S.contracts) {
      out.push({ key: 'mgr:' + c.id, role: 'mgr', c: c.id, who: c.mgr });
      const n = teamsOf(c.id).length;
      const need = n >= 2 ? Math.ceil(n / 3) : 0;
      for (let i = 0; i < need; i++) out.push({ key: 'am:' + c.id + ':' + i, role: 'am', c: c.id, who: c.ams[i] || null });
    }
    const soms = Math.floor(S.contracts.length / 3);
    for (let i = 0; i < soms; i++) out.push({ key: 'som:' + i, role: 'som', who: S.soms[i] || null });
    return out;
  }
  const vacantLeads = () => slots().filter((s) => !s.who);
  function seat(slot, p) {
    unassign(p);
    p.role = slot.role; p.dept = null; p.st = 'active';
    if (slot.role === 'sup' || slot.role === 'sme') { team(slot.t)[slot.role] = p.id; p.team = slot.t; p.c = slot.c; }
    if (slot.role === 'mgr') { contract(slot.c).mgr = p.id; p.c = slot.c; }
    if (slot.role === 'am') { contract(slot.c).ams.push(p.id); p.c = slot.c; }
    if (slot.role === 'som') S.soms.push(p.id);
    if (!p.trait) p.trait = pick(Object.keys(D.TRAITS));
    emit('moved', p.id);
  }
  function candidates(role, dept = null) {
    const key = dept ? role + dept : role;
    const c = S.cands[key];
    if (c && c.day === S.day) return c.list;
    const list = [0, 1, 2].map(() => {
      const skill = clamp(ri(45, 82) + Math.round((S.pay[groupOf(role)] / S.mkt.wage - 1) * 25), 40, 88);
      return person(role, { dept, skill, trait: pick(Object.keys(D.TRAITS)), ask: +(0.82 + skill / 260 + rr(-0.05, 0.08)).toFixed(2) });
    });
    S.cands[key] = { day: S.day, list };
    return list;
  }
  /* people one rung below who could step up */
  function promotable(role) {
    const below = D.LADDER[D.LADDER.indexOf(role) - 1];
    return byRole(below).filter((p) => p.st === 'active' && p.skill >= 55).sort((a, b) => b.skill - a.skill).slice(0, 3);
  }
  /* chance that a leader or specialist says yes at your current scale */
  const leadAccept = (p) => clamp(0.93 + (S.pay[groupOf(p.role)] / S.mkt.wage - 1) * 2.2 + (S.ben.hmo ? 0.05 : 0) + (S.rep - 30) / 500, 0.1, 0.98);
  function declines(cand) {
    if (rnd() < leadAccept(cand)) return false;
    dropCand(cand);
    log(`${cand.name} turned down the offer${S.pay[groupOf(cand.role)] < S.mkt.wage * 0.97 ? ' for better pay elsewhere' : ''}.`, 'warn', 'people');
    return true;
  }
  function hireLead(slotKey, cand) {
    const slot = slots().find((s) => s.key === slotKey && !s.who);
    const cost = D.ROLES[cand.role].hire;
    if (!slot || S.cash < cost || declines(cand)) return false;
    money('hiring', -cost);
    dropCand(cand);
    add(cand); cand.since = S.day; seat(slot, cand);
    log(`${cand.name} joins as ${D.ROLES[slot.role].short}.`, 'good');
    checkGoals();
    return true;
  }
  function dropCand(cand) {
    for (const c of Object.values(S.cands)) c.list = c.list.filter((x) => x !== cand);
  }
  function promote(slotKey, id) {
    const slot = slots().find((s) => s.key === slotKey && !s.who);
    const p = S.staff[id];
    if (!slot || !p) return false;
    p.skill = Math.max(40, p.skill - 6); p.morale = clamp(p.morale + 18, 0, 100); p.eng = clamp(p.eng + 20, 0, 100); S.growth = Math.min(9, S.growth + 1.5);
    seat(slot, p);
    staff().forEach((x) => { if (x.c === p.c) x.morale = clamp(x.morale + 1, 0, 100); });
    log(`${p.name} is promoted to ${D.ROLES[slot.role].short}.`, 'good');
    checkGoals();
    return true;
  }
  /* bench first, then a ready internal person, then the best outside candidate */
  function fillAllLeads() {
    let n = 0;
    const order = ['mgr', 'sup', 'am', 'sme', 'som'];
    for (const s of vacantLeads().sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role))) {
      const idle = byRole(s.role).find((p) => !p.team && !p.c && !S.soms.includes(p.id));
      if (idle) { seat(s, idle); n++; continue; }
      const up = promotable(s.role).find((p) => p.skill >= 68);
      if (up) { promote(s.key, up.id); n++; continue; }
      for (const best of [...candidates(s.role)].sort((a, b) => b.skill - a.skill)) if (hireLead(s.key, best)) { n++; break; }
    }
    checkGoals();
    return n;
  }
  function hireDept(d, cand) {
    if (!cand) return false;
    const cost = D.ROLES[cand.role].hire;
    if (S.cash < cost || deptStaff(d).length >= D.DEPT_CAP) return false;
    if (cand.role === 'head' && deptStaff(d).some((p) => p.role === 'head')) return false;
    if (declines(cand)) return false;
    money('hiring', -cost);
    dropCand(cand);
    cand.since = S.day; cand.dept = d; add(cand);
    log(`${cand.name} joins ${D.DEPTS[d].name}.`, 'good');
    checkGoals();
    return true;
  }
  function dismiss(id) {
    const p = S.staff[id];
    if (!p) return;
    money('hiring', -Math.round(payOf(p) * 5));
    staff().forEach((x) => { x.morale = clamp(x.morale - (x.c && x.c === p.c ? 1.5 : 0.2), 0, 100); });
    remove(p);
    log(`${p.name} has left the company.`);
  }

  /* ---------- departments ---------- */
  function deptEff(d) {
    const ps = deptStaff(d).filter((p) => !p.out);
    if (!ps.length) return 0;
    const head = ps.some((p) => p.role === 'head') ? 1.25 : 1;
    const cap = ps.reduce((a, p) => a + 0.6 + p.skill / 150, 0) * head;
    return clamp(cap / Math.max(1, headcount() / D.DEPTS[d].span), 0, 1);
  }
  const deptNeed = (d) => Math.max(1, Math.ceil(headcount() / D.DEPTS[d].span));

  /* ---------- space ---------- */
  function buildFloor() {
    const n = opsFloors().length;
    const cost = floorCost();
    if (n >= D.MAX_OPS_FLOORS || S.cash < cost || S.floors.some((f) => f.build > 0)) return false;
    money('capex', -cost);
    S.floors.push({ n: S.floors.length + 1, kind: 'ops', wear: 0, build: 6, pods: [0, 1, 2].map(() => ({ fit: false, day: null, night: null })) });
    log(`Lease signed. Builders start on floor ${S.floors.length}.`, '', 'site');
    emit('floors');
    return true;
  }
  const floorCost = () => 22000 + opsFloors().length * 6000;
  const podCost = () => 5500;
  function fitPod(fi, pi) {
    const f = S.floors[fi], pod = f?.pods?.[pi];
    if (!pod || pod.fit || f.build > 0 || S.cash < podCost()) return false;
    money('capex', -podCost());
    pod.fit = true;
    placeTeams(); emit('floors');
    return true;
  }
  function freeSlots(shift) {
    const out = [], share = S.policy.share === 1;
    S.floors.forEach((f, fi) => {
      if (f.kind !== 'ops' || f.build > 0) return;
      f.pods.forEach((p, pi) => {
        if (!p.fit || p[shift]) return;
        if (!share && (p.day || p.night)) return;
        out.push({ fi, pi, shared: !!(p.day || p.night) });
      });
    });
    return out;
  }
  /* seat every team that has been sold but has no bay yet */
  function placeTeams() {
    let placed = 0;
    for (const t of S.teams) {
      if (t.fi != null) continue;
      const free = freeSlots(t.shift).sort((a, b) => score(b, t) - score(a, t));
      if (!free.length) continue;
      t.fi = free[0].fi; t.pi = free[0].pi;
      S.floors[t.fi].pods[t.pi][t.shift] = t.id;
      t.from = Math.max(t.from, S.day + 7);
      placed++;
    }
    if (placed) emit('floors');
    return placed;
  }
  function score(s, t) {
    const f = S.floors[s.fi];
    const same = f.pods.some((p) => [p.day, p.night].some((id) => id && team(id)?.c === t.c));
    return (same ? 4 : 0) + (s.shared ? 1 : 0) - s.fi * 0.1;
  }

  /* ---------- sales ---------- */
  function makeLead(first, want) {
    const pool = Object.keys(D.INDUSTRIES).filter((k) => {
      const c = D.INDUSTRIES[k].cert;
      return !c || has(c) || (S.rep > 28 && rnd() < 0.4);
    });
    const ind = want?.ind || (first ? 'telco' : pick(pool));
    const I = D.INDUSTRIES[ind];
    const used = new Set([...S.contracts, ...S.leads].map((x) => x.name));
    const names = D.CLIENTS[ind].filter((n) => !used.has(n));
    if (!names.length) return null;
    const size = first ? 1 : clamp(1 + Math.floor(rnd() * (1.3 + S.rep / 17)), 1, 6);
    let day = 0, night = 0;
    const mode = first ? 'day' : pick(['day', 'day', 'night', 'night', 'both']);
    if (mode === 'day') day = size;
    else if (mode === 'night') night = size;
    else { day = Math.ceil(size / 2); night = Math.max(1, Math.floor(size / 2)); }
    if (want) { day = want.day || 0; night = want.night || 0; }
    const hard = I.hard * rr(0.96, 1.05);
    return {
      id: S.nextId++, name: pick(names), ind, need: { day, night },
      rate: +(I.rate * S.mkt.wage * rr(0.94, 1.1) * (night && !day ? 1.06 : 1)).toFixed(2),
      weeks: first ? 8 : ri(6, 14), ramp: first ? 9 : ri(8, 13), hard,
      tgt: slaFor(ind, first), sec: I.sla.sec, soft: false, mind: first ? 'patient' : pick(Object.keys(D.MINDS)),
      exp: S.day + (first ? 60 : ri(7, 12)), bid: null, sure: !!first,
    };
  }
  /* every account signs its own service agreement: three core targets plus the clauses its industry cares about */
  function slaFor(ind, first) {
    const I = D.INDUSTRIES[ind], L = I.sla;
    const t = { sl: first ? 80 : L.sl, csat: Math.round(clamp(70 + S.rep / 9 + rr(-3, 4) + (L.csat || 0), 64, 85)), qa: Math.round(clamp(72 + S.rep / 9 + rr(-3, 4) + (L.qa || 0), 70, 90)) };
    const X = { aht: () => Math.round(I.aht * rr(0.93, 1) / 5) * 5, abn: () => ri(5, 8), fcr: () => ri(69, 75), attr: () => ri(14, 19), fill: () => ri(86, 92) };
    for (const k of first ? [] : L.x.slice(0, S.rep < 28 ? 1 : 2)) t[k] = X[k]();
    return t;
  }
  const EASE = { sl: -4, csat: -3, qa: -3, abn: 2, fcr: -4, attr: 4, fill: -6 };
  /* asking for softer targets before bidding lowers the chance to win */
  function soften(id) {
    const l = S.leads.find((x) => x.id === id);
    if (!l || l.bid || l.sure) return false;
    l.soft = !l.soft;
    for (const k in l.tgt) l.tgt[k] = k === 'aht' ? Math.round(l.tgt[k] * (l.soft ? 1.06 : 1 / 1.06)) : l.tgt[k] + (l.soft ? 1 : -1) * EASE[k];
    return true;
  }
  /* the one place that decides whether an account meets each clause */
  function clauses(c) {
    return Object.keys(c.tgt).map((k) => {
      const m = D.METRICS[k], v = c[k], t = c.tgt[k], slack = k === 'aht' ? 2 : 0.5;
      return { k, m, v, t, ok: m.low ? v <= t + slack : v >= t - slack };
    });
  }
  const LAUNCH_FEE = 4000; /* per fully staffed team at go-live */
  const BIDS = [{ name: 'Undercut', mult: 0.9, win: 0.2 }, { name: 'Fair price', mult: 1, win: 0 }, { name: 'Premium', mult: 1.13, win: -0.22 }];
  function winChance(l, b) {
    if (l.sure) return b === 2 ? 0.9 : 1;
    const cert = D.INDUSTRIES[l.ind].cert;
    if (cert && !has(cert)) return 0;
    const size = l.need.day + l.need.night;
    return clamp(0.32 + BIDS[b].win + S.rep / 160 - (S.rep < 8 ? 0.15 : 0) + deptEff('cs') * 0.14 + (has('copc') ? 0.1 : 0) - (l.soft ? 0.12 : 0) - (S.world.under > S.day ? 0.08 : 0) - size * 0.035, 0.05, 0.95);
  }
  function bid(id, b) {
    const l = S.leads.find((x) => x.id === id);
    if (!l || l.bid || winChance(l, b) === 0) return false;
    l.bid = { b, due: S.day + (l.sure ? 1 : 2), p: winChance(l, b) };
    log(`Proposal sent to ${l.name}.`, '', 'clients');
    return true;
  }
  /* starting readings for the clause metrics; also used to upgrade older saves */
  const FRESH = (ind) => ({ aht: D.INDUSTRIES[ind].aht, abn: 5, fcr: 74, attr: 10, fill: 100 });
  function sign(l) {
    const c = {
      id: l.id, name: l.name, ind: l.ind, need: l.need, rate: +(l.rate * BIDS[l.bid.b].mult).toFixed(2), hard: l.hard, tgt: l.tgt, sec: l.sec, mind: l.mind, prem: 0, ...FRESH(l.ind),
      weeks: l.weeks, start: S.day, live: S.day + l.ramp, end: S.day + l.ramp + l.weeks * 7, isLive: false,
      sl: 80, csat: 74, qa: 74, occ: 0.8, rel: 62, wk: 0, mgr: null, ams: [], hist: [], vol: 1, offer: null,
    };
    S.contracts.push(c);
    for (const s of ['day', 'night']) for (let i = 0; i < l.need[s]; i++) addTeam(c, s);
    const placed = placeTeams();
    log(`${l.name} signed. Go-live is in ${l.ramp} days.`, 'good', 'clients');
    const homeless = S.teams.filter((t) => t.c === c.id && t.fi == null).length;
    if (homeless) log(`${homeless} ${l.name} team${homeless > 1 ? 's have' : ' has'} no bay yet. Fit out more seats.`, 'warn', 'site');
    S.rep = clamp(S.rep + 1, 0, 100);
    emit('signed', { c, placed });
    checkGoals();
  }
  /* from = first day this team is expected to take calls */
  function addTeam(c, shift, from = c.live) {
    S.teams.push({ id: S.nextId++, c: c.id, shift, from, sup: null, sme: null, fi: null, pi: null });
  }
  function endContract(c, why) {
    for (const t of teamsOf(c.id)) {
      if (t.fi != null) S.floors[t.fi].pods[t.pi][t.shift] = null;
    }
    S.teams = S.teams.filter((t) => t.c !== c.id);
    staff().forEach((p) => { if (p.c === c.id) { p.team = null; p.c = null; } });
    S.contracts = S.contracts.filter((x) => x !== c);
    S.soms = S.soms.slice(0, Math.floor(S.contracts.length / 3));
    log(why, 'bad', 'clients');
    if (S.career) Campaign.lost(c);
    S.rep = clamp(S.rep - 4, 0, 100);
    emit('floors');
  }
  function answerOffer(cid, yes) {
    const c = contract(cid);
    if (!c?.offer) return;
    const o = c.offer; c.offer = null;
    if (o.type === 'expand' && yes) {
      c.need[o.shift]++; addTeam(c, o.shift, S.day + 9); placeTeams();
      log(`${c.name} adds a ${o.shift} team.`, 'good', 'clients');
    }
    if (o.type === 'renew') {
      if (yes) { c.end = S.day + o.weeks * 7; c.rate = o.rate; log(`${c.name} renews for ${o.weeks} weeks.`, 'good', 'clients'); S.rep = clamp(S.rep + 2, 0, 100); }
      else c.noRenew = true;
    }
  }
  function release(cid) { const c = contract(cid); if (c) endContract(c, `You ended the ${c.name} contract.`); }

  /* ---------- hourly operations ---------- */
  function leaderMods(t, c) {
    const m = { prod: 0, qual: 0, morale: 0, grow: 0 };
    const eff = (id, w) => {
      const p = S.staff[id];
      if (!p) return false;
      const tr = D.TRAITS[p.trait] || {};
      for (const k in m) m[k] += (tr[k] || 0) * w;
      return p;
    };
    const sup = eff(t.sup, 1), mgr = eff(c.mgr, 0.6);
    if (sup) { const x = AI.fx(sup); m.prod += x.prod * 0.5; m.qual += x.qual * 0.5; m.morale += x.team * 1.2; }
    if (sup) { m.prod += (sup.skill - 50) / 700; m.qual += (sup.skill - 50) / 9; m.morale += (sup.skill - 50) / 9; }
    else { m.prod -= 0.12; m.qual -= 7; m.morale -= 9; }
    if (mgr) { m.prod += 0.02; m.qual += 2; } else { m.prod -= 0.05; m.qual -= 3; m.morale -= 2; }
    if (S.staff[t.sme]) m.qual += 5;
    const n = teamsOf(c.id).length;
    if (n >= 2) { const f = c.ams.length / Math.ceil(n / 3); m.prod += f >= 1 ? 0.02 : -0.04; }
    return m;
  }
  const agentsOf = (tid) => staff().filter((p) => p.team === tid && p.role === 'agent');

  /* how far a process is from normal: -2 to 2 */
  const proc = (k) => S.procs[k] - 3;
  function runContracts() {
    const eff = S.eff, surge = AI.climate().vol || 1, know = (S.know - 50) * 0.06;
    const base = (0.9 + 0.13 * eff.wfm) * (0.93 + 0.08 * eff.it) * (1 + (has('crm') ? 0.05 : 0) + (has('ai') ? 0.09 : 0) + policy('bonus').prod) * (1 + 0.02 * proc('sched') + 0.03 * proc('flow') + 0.02 * proc('ticket'));
    const qbase = 8 * eff.qa + (has('speech') ? 6 : 0) + (has('ai') ? 4 : 0);
    const rosters = {};
    for (const p of staff()) if (p.role === 'agent' && p.team && p.st === 'active' && !p.out) (rosters[p.team] ||= []).push(p);
    for (const c of S.contracts) {
      if (!c.isLive) continue;
      let cap = 0, need = 0, bill = 0, q = 0, n = 0;
      for (const t of teamsOf(c.id)) {
        if (!inShift(t.shift, S.hour)) continue;
        /* clients tolerate an unseated team for ten days */
        if (S.day >= t.from + (t.fi == null ? 10 : 0)) need += D.TEAM_SIZE * 0.79 * c.hard * c.vol * surge * (0.94 + rnd() * 0.12);
        if (t.fi == null) continue;
        const ps = rosters[t.id] || [];
        const m = leaderMods(t, c);
        const wear = S.floors[t.fi].wear;
        const f = S.outage > 0 ? (has('wfh') ? 0.35 : 0.08) : 1;
        const opening = S.hour === D.SHIFTS[t.shift].from;
        for (const p of ps) {
          if (opening && p.late) continue;
          const x = AI.fx(p);
          cap += (0.56 + 0.62 * p.skill / 100) * (0.84 + 0.18 * p.morale / 100) * base * (1 + m.prod + x.prod) * (1 - wear / 700) * f;
          cap += 0.05 * (p.eng - 50) / 50 * f;
          q += 46 + p.skill * 0.42 + m.qual + x.qual + know + qbase + (p.morale - 60) * 0.08;
          n++; bill += f;
        }
      }
      if (!need) continue;
      const r = cap / need;
      const sl = clamp(r >= 1 ? 82 + (r - 1) * 90 : 82 - (1 - r) * 170, 4, 99);
      const qa = n ? clamp(q / n - (c.hard - 1) * 14, 20, 99) : 25;
      const csat = clamp(qa * 0.72 + sl * 0.26 + 1.5, 8, 98);
      const k = 0.07;
      c.sl += (sl - c.sl) * k; c.qa += (qa - c.qa) * k; c.csat += (csat - c.csat) * k;
      c.occ += (clamp(1 / Math.max(r, 0.01), 0.4, 1.3) - c.occ) * k;
      c.aht += (D.INDUSTRIES[c.ind].aht * (1 - 0.03 * proc('flow')) * (1.42 - 0.6 * (n ? qa / 100 : 0)) - c.aht) * k;
      c.abn += (clamp((100 - sl) * 0.28, 0.5, 60) - c.abn) * k;
      c.fcr += (clamp(qa * 0.8 + 6 + (has('crm') ? 3 : 0) + (has('ai') ? 2 : 0), 10, 97) - c.fcr) * k;
      const rev = bill * c.rate * (8 / 9) * (0.93 + 0.07 * eff.fin) * (1 + 0.012 * proc('pay'));
      S.hrs += bill;
      money('revenue', rev); c.wk += rev; c.today = (c.today || 0) + rev;
    }
    if (S.outage > 0) { S.outage--; if (!S.outage) log('Systems are back up.', 'good'); }
  }

  function payCosts() {
    let wages = 0;
    for (const p of staff()) wages += payOf(p) * (p.st === 'training' ? 0.75 : 1);
    money('wages', -wages / 24);
    let ben = 0; const heads = headcount(), agents = byRole('agent').length;
    for (const k in S.ben) if (S.ben[k] && D.BENEFITS[k].per) ben += D.BENEFITS[k].per * (D.BENEFITS[k].who === 'all' ? heads : agents);
    if (ben) money('benefits', -ben / 24);
    let rent = 0;
    for (const f of S.floors) rent += f.build > 0 ? 80 : f.kind === 'support' ? 160 : 150 + f.pods.filter((p) => p.fit).length * 45;
    money('rent', -rent / 24);
    let up = 0;
    for (const u in S.upgrades) up += D.UPGRADES[u].up;
    if (up) money('upkeep', -up / 24);
    if (S.loan) money('interest', -S.loan * 0.0016 / 24);
  }

  /* ---------- hiring pipeline ---------- */
  function openReqs() {
    const cnt = {};
    for (const p of staff()) if (p.role === 'agent' && p.team) cnt[p.team] = (cnt[p.team] || 0) + 1;
    const reqs = [];
    for (const t of S.teams) if (t.fi != null) for (let i = cnt[t.id] || 0; i < D.TEAM_SIZE; i++) reqs.push(t);
    return reqs;
  }
  /* a stand-in applicant for pay questions about a team; no team means a day-shift average */
  const applicant = (t) => ({ role: 'agent', ask: 1, c: t?.c ?? null, team: t?.id ?? null, dept: null, id: 1 });
  function acceptance(t) {
    const a = applicant(t), night = t?.shift === 'night';
    return clamp(0.76 + (compa(a) - 1) * 2.4 + Math.min(0, comfort(a) - 1.3) * 0.9 + (S.rep - 25) / 450 + (S.ben.hmo ? 0.05 : 0) + (S.ben.sign ? 0.12 : 0) + (AI.climate().acc || 0) + (night ? -0.07 + (policy('nd').mult - 0.2) * 0.6 : 0), 0.06, 0.97);
  }
  function declineReason(t) {
    const a = applicant(t), w = [['pay', 0.25 + Math.max(0, 1 - compa(a)) * 8], ['living', 0.1 + Math.max(0, 1.3 - comfort(a)) * 5], ['night', t.shift === 'night' ? 0.4 : 0], ['other', 0.4]];
    let x = rnd() * w.reduce((s, i) => s + i[1], 0);
    return (w.find((i) => (x -= i[1]) <= 0) || w[3])[0];
  }
  function funnelToday() {
    let f = S.funnel.at(-1);
    if (!f || f.d !== S.day) { f = { d: S.day, offers: 0, yes: 0, pay: 0, living: 0, night: 0, other: 0 }; S.funnel.push(f); S.funnel = S.funnel.filter((x) => x.d > S.day - 14); }
    return f;
  }
  function recruitHour() {
    if (S.hour < 9 || S.hour > 16) return;
    let reqs = openReqs();
    /* bench agents are redeployed before anyone new is hired */
    for (const p of byRole('agent')) {
      if (p.team || !reqs.length) continue;
      const t = reqs.shift(); p.team = t.id; p.c = t.c; emit('moved', p.id);
      p.skill = Math.max(35, p.skill - 5);
    }
    if (!reqs.length || !S.policy.auto) return;
    const n = deptStaff('rec').filter((p) => !p.out).reduce((a, p) => a + (p.role === 'head' ? 1.3 : 1) * (0.7 + p.skill / 170), 0);
    const src = policy('src');
    S.pipe += n * 0.31 * src.flow * (0.85 + S.rep / 250) * clamp(1 + (S.pay.agent / S.mkt.wage - 1) * 1.5, 0.4, 1.5) * (1 + 0.15 * proc('hire'));
    while (S.pipe >= 1 && reqs.length && S.cash > 500) {
      S.pipe -= 1;
      const t = reqs[0], f = funnelToday();
      f.offers++;
      if (rnd() >= acceptance(t)) { f[declineReason(t)]++; continue; }
      reqs.shift(); f.yes++;
      money('hiring', -src.cost - (S.ben.sign ? D.BENEFITS.sign.hire : 0));
      add(person('agent', { team: t.id, c: t.c, st: 'training', left: policy('trn').days, skill: Math.round(rr(32, 52) + src.skill + S.rep / 12) }));
      S.hired++;
    }
    S.pipe = Math.min(S.pipe, 4);
  }

  /* ---------- daily and weekly ---------- */
  /* What moves morale and engagement. The same lists drive the rules and the explanations on screen. */
  function moraleFactors(p) {
    const f = [['Pay against the market', clamp((compa(p) - 1) * 75, -18, 12)]], x = comfort(p);
    f.push(['Cost of living', x < 1.3 ? Math.max(-14, (x - 1.3) * 40) : Math.min(4, (x - 1.3) * 12)]);
    f.push(['Engagement', (p.eng - 50) * 0.25], ['Human resources', 6 * S.eff.hr], ['Recent events', S.mood]);
    const own = AI.fx(p).mor; if (own) f.push(['Personality', own]);
    f.push(['Trust in you', (p.trust - 55) * 0.12]);
    let am = 0; for (const u in S.upgrades) am += D.UPGRADES[u].morale || 0;
    f.push(['Amenities', 16 * (1 - Math.exp(-am / 14))]);
    if (shiftOf(p) === 'night') f.push(['Night shift', policy('nd').morale - 3]);
    if (p.role === 'agent') f.push(['Incentives', policy('bonus').morale]);
    const t = p.team && team(p.team), c = p.c && contract(p.c);
    if (t && c) {
      if (p.role === 'agent') f.push(['Supervisor', leaderMods(t, c).morale]);
      f.push(['Workload', -Math.max(0, c.occ - 0.92) * 45], ['Stressful account', -(D.INDUSTRIES[c.ind].stress || 0)]);
      if (t.fi != null) f.push(['Worn-out floor', -S.floors[t.fi].wear * 0.14]);
    }
    return f;
  }
  function engFactors(p) {
    const f = [['Activities', S.fun], ['Human resources', 8 * S.eff.hr], ['Recognition and incentives', p.role === 'agent' ? policy('bonus').morale * 0.8 : 0],
      ['Promotions from within', S.growth], ['Career path programme', S.ben.career ? 8 : 0], ['Health insurance', S.ben.hmo ? 5 : 0],
      ['Fair pay', clamp((compa(p) - 1) * 45, -9, 6)], ['Amenities', Math.min(6, Object.keys(S.upgrades).filter((u) => D.UPGRADES[u].morale).length)]];
    f.push(['Trust in you', (p.trust - 55) * 0.12], ['Coaching routine', proc('coach') * 2]);
    const t = p.team && team(p.team);
    if (t && p.role === 'agent') { const sup = S.staff[t.sup]; f.push(['Supervisor', sup ? (sup.skill - 50) / 7 + (sup.trait === 'people' ? 4 : sup.trait === 'micro' ? -4 : 0) : -9]); }
    return f;
  }
  const sum = (f, base) => clamp(f.reduce((a, x) => a + x[1], base), 5, 98);
  const moraleTarget = (p) => sum(moraleFactors(p), 53);
  const engTarget = (p) => sum(engFactors(p), 36);
  /* daily reasons to resign, each with its share of the risk */
  function quitParts(p, morale = p.morale, eng = p.eng) {
    const a = p.role === 'agent', k = a ? 1 : 0.45, t = p.team && team(p.team), c = p.c && contract(p.c), night = shiftOf(p) === 'night';
    const w = [['life', a ? 0.0034 : 0.0012], ['pay', Math.max(0, 1 - compa(p)) * 0.07 * k], ['living', Math.max(0, 1.3 - comfort(p)) * 0.022 * k],
      ['engage', Math.max(0, 58 - eng) * 0.00025 * k], ['burn', Math.max(0, 52 - morale) * 0.0006 * k + (c ? Math.max(0, c.occ - 0.95) * 0.012 * k : 0)],
      ['boss', a && t && !S.staff[t.sup] ? 0.003 : 0], ['night', night && !has('quiet') ? 0.0011 * k : 0]];
    let m = 1.4 - 0.7 * S.eff.hr;
    if (a && S.day - p.since < 15) m *= 1.4;
    if (has('daycare')) m *= 0.8;
    if (a && S.ben.loyal) m *= 0.8;
    if (S.ben.hmo) m *= 0.9;
    if (compa(p) > 1.05) m *= 0.85;
    m *= AI.fx(p).quit * (AI.climate().quit || 1) * (1 + (55 - p.trust) / 130);
    return w.map(([r, v]) => [r, v * m]);
  }
  const quitRisk = (p, morale, eng) => Math.min(0.2, quitParts(p, morale, eng).reduce((a, x) => a + x[1], 0));
  const stays = (p, days, morale, eng) => (1 - quitRisk(p, morale, eng)) ** days;
  const sample = () => { const a = byRole('agent').filter((p) => p.st === 'active'), n = Math.ceil(a.length / 60); return a.length ? a.filter((_, i) => i % n === 0) : [{ ...applicant(null), eng: 52, morale: 62, skill: 50, trust: 55, since: S.day - 30 }]; };
  /* where things settle if today's pay, benefits and culture stay as they are */
  function forecast() {
    const a = sample(), avg = (f) => a.reduce((x, p) => x + f(p), 0) / a.length;
    const settle = (p) => { const q = { ...p, eng: engTarget(p) }; return [moraleTarget(q), q.eng]; };
    const teams = S.teams.length ? S.teams : [null];
    return { accept: teams.reduce((x, t) => x + acceptance(t), 0) / teams.length, stay90: avg((p) => stays(p, 90, ...settle(p))), attr: avg((p) => 1 - stays(p, 30, ...settle(p))), compa: avg(compa), comfort: avg(comfort), morale: avg((p) => settle(p)[0]), eng: avg((p) => settle(p)[1]) };
  }
  const average = (k) => { const a = staff(); return a.length ? a.reduce((x, p) => x + p[k], 0) / a.length : 0; };
  /* share of today's team expected to still be here in 90 days */
  const retention = () => { const a = sample(); return a.reduce((x, p) => x + stays(p, 90), 0) / a.length; };
  function activityWait(k) { return Math.max(0, (S.acts[k] ?? -99) + D.ACTIVITIES[k].cd - S.day); }
  function runActivity(k) {
    const A = D.ACTIVITIES[k], cost = A.per * headcount();
    if (activityWait(k) || S.cash < cost) return false;
    const unfair = k === 'hall' && S.pay.agent < S.mkt.wage * 0.95;
    const gain = unfair ? -3 : A.gain * (0.7 + 0.3 * S.eff.hr) * (1 - S.fun / 30);
    if (cost) money('engage', -cost);
    S.acts[k] = S.day; S.fun = clamp(S.fun + gain, 0, 20);
    for (const p of staff()) { p.eng = clamp(p.eng + gain * 0.5, 0, 100); p.morale = clamp(p.morale + gain * 0.4, 0, 100); }
    if (A.rep) S.rep = clamp(S.rep + A.rep, 0, 100);
    if (A.absent) S.absent += A.absent;
    log(unfair ? 'The town hall turned into questions about pay.' : `${A.name}: engagement is up.`, unfair ? 'bad' : 'good');
    emit('party', { k, gain });
    checkGoals();
    return true;
  }
  function marketWeek() {
    const M = S.mkt, old = M.wage;
    M.col *= 1 + rr(0.0005, 0.006);
    M.wage += (M.col - M.wage) * 0.35 + rr(-0.004, 0.006);
    M.hist.push([S.day, +M.wage.toFixed(3), +M.col.toFixed(3)]); if (M.hist.length > 26) M.hist.shift();
    const gap = S.pay.agent / M.wage - 1;
    if (gap < -0.05) log(`Market pay for agents is now $${(D.ROLES.agent.pay * M.wage).toFixed(2)} a day. You are ${Math.round(-gap * 100)}% behind.`, 'warn', 'people');
    return M.wage - old;
  }
  function newDay() {
    const eff = S.eff;
    S.history.push({ d: S.day - 1, cash: Math.round(S.cash), rev: Math.round(S.books.revenue || 0), cost: Math.round(Object.entries(S.books).reduce((a, [k, v]) => (k === 'revenue' || k === 'capex' || k === 'loan' || k === 'process' ? a : a - v), 0)), hc: headcount(), hrs: Math.round(S.hrs) });
    S.hrs = 0;
    if (S.history.length > 90) S.history.shift();
    S.last = S.books; S.books = {};
    for (const c of S.contracts) { c.yday = c.today || 0; c.today = 0; }

    const trainees = staff().filter((p) => p.st === 'training');
    const tcap = deptStaff('trn').reduce((a, p) => a + (p.role === 'head' ? 14 : 10), 0);
    const pace = trainees.length ? clamp((tcap || 1.5) / trainees.length, 0, 1) : 1;
    let grads = 0, left = 0, washed = 0;
    const absentBase = (0.045 * (has('clinic') ? 0.75 : 1) * (has('wfh') ? 0.8 : 1)) * (S.ben.attend ? 0.7 : 1) * (1.25 - 0.4 * eff.wfm) + S.absent * (has('shuttle') || has('wfh') ? 0.6 : 1) + (AI.climate().abs || 0) - 0.006 * proc('sched');
    const lateBase = 0.045 * (1.25 - 0.4 * eff.wfm) * (1 - 0.18 * proc('sched')) * (AI.climate().late || 1) * (has('shuttle') ? 0.6 : 1);
    let due = 0, onTime = 0;
    S.absent = 0;
    S.mood *= 0.86; S.fun *= 0.94; S.growth *= 0.97;
    if (S.day % 7 === 1 && !S.sub) marketWeek();
    const lost = {}, crew = {};
    for (const p of staff()) {
      if (p.st === 'training') {
        p.left -= pace;
        if (p.left <= 0) {
          if (rnd() < 0.06) { remove(p); washed++; continue; }
          p.st = 'active'; p.skill = clamp(p.skill + policy('trn').skill * (0.6 + 0.4 * eff.trn), 20, 92); grads++;
          emit('moved', p.id);
        }
        continue;
      }
      p.morale = clamp(p.morale + (moraleTarget(p) - p.morale) * 0.16 + rr(-1.5, 1.5), 0, 100);
      p.eng = clamp(p.eng + (engTarget(p) - p.eng) * 0.09 + rr(-1, 1), 0, 100);
      const t = p.team && team(p.team), c = p.c && contract(p.c);
      const grow = t && c ? leaderMods(t, c).grow : 0;
      if (p.skill < 94) p.skill += (0.16 + 0.24 * eff.qa + 0.1 * eff.trn) * (1 + grow + AI.fx(p).learn + 0.08 * proc('coach') + (S.ben.career ? 0.2 : 0)) * (1 - p.skill / 110);
      const x = AI.fx(p), r1 = rnd(), r2 = rnd();
      p.trust += (55 - p.trust) * 0.004;
      p.out = p.away > S.day || r1 < absentBase * x.out + Math.max(0, 50 - p.morale) * 0.003 + Math.max(0, 48 - p.eng) * 0.0015 ? 1 : 0;
      p.late = !p.out && r2 < lateBase * x.late + Math.max(0, 50 - p.eng) * 0.002 ? 1 : 0;
      if (!(p.away > S.day)) { due++; if (!p.out && !p.late) onTime++; }
      if (p.role === 'agent' && c) crew[c.id] = (crew[c.id] || 0) + 1;
      if (rnd() < quitRisk(p)) {
        const parts = quitParts(p); let x = rnd() * parts.reduce((a, i) => a + i[1], 0);
        if (p.role === 'agent' && c) lost[c.id] = (lost[c.id] || 0) + 1;
        quit(p, (parts.find((i) => (x -= i[1]) <= 0) || parts[0])[0]); left++;
        if (p.role !== 'agent') log(`${p.name} (${p.dept ? D.DEPTS[p.dept].name : D.ROLES[p.role].short}) resigned.`, 'warn', p.dept ? 'depts' : 'people');
      }
    }
    if (grads) log(`${grads} trainee${grads > 1 ? 's' : ''} certified and on the floor.`, 'good');
    if (washed) log(`${washed} trainee${washed > 1 ? 's' : ''} did not pass certification.`);
    if (left >= 3) log(`${left} people resigned yesterday. Check morale.`, 'warn', 'people');
    if (due) S.ontime += (onTime / due * 100 - S.ontime) * 0.18;
    S.exits = S.exits.filter((x) => x.d > S.day - 30);
    if (S.autoAct && S.day % 7 === 3 && deptStaff('hr').length) autoActivity();
    S.attr = S.attr * 0.93 + 0.07 * (left / Math.max(10, headcount()));

    for (const f of S.floors) {
      if (f.build > 0) {
        f.build = Math.max(0, f.build - (0.75 + 0.6 * eff.fac));
        if (!f.build) { log(`Floor ${f.n} is ready. Fit out its bays.`, 'good', 'site'); emit('floors'); checkGoals(); }
        continue;
      }
      if (f.kind === 'ops') {
        const use = f.pods.reduce((a, p) => a + (p.day ? 1 : 0) + (p.night ? 1.3 : 0), 0);
        f.wear = clamp(f.wear + use * 0.7 - eff.fac * 3.6, 0, 100);
      }
    }

    for (const c of [...S.contracts]) {
      const seats = teamsOf(c.id).filter((t) => S.day >= t.from).length * D.TEAM_SIZE;
      if (seats) c.fill += (Math.min(100, (crew[c.id] || 0) / seats * 100) - c.fill) * 0.35;
      if (crew[c.id]) c.attr += ((lost[c.id] || 0) / crew[c.id] * 3000 - c.attr) / 30;
      c.vol = clamp(1 + (rnd() - 0.5) * 2 * D.INDUSTRIES[c.ind].swing * (1 - 0.35 * eff.wfm), 0.6, 1.5);
      if (!c.isLive && S.day >= c.live) {
        c.isLive = true; c.wkStart = S.day;
        const seats = teamsOf(c.id).length * D.TEAM_SIZE;
        const n = teamsOf(c.id).reduce((a, t) => a + agentsOf(t.id).filter((p) => p.st === 'active').length, 0);
        log(`${c.name} is live with ${n} of ${seats} agents.`, n ? 'good' : 'bad', 'clients');
        const fee = LAUNCH_FEE * n / D.TEAM_SIZE;
        if (fee) { money('revenue', fee); log(`${c.name} pays a launch fee of ${Math.round(fee).toLocaleString('en-US')} dollars.`, 'good'); }
      }
      if (c.isLive && S.day > c.wkStart && (S.day - c.wkStart) % 7 === 0) review(c);
      if (S.contracts.includes(c)) {
        if (c.end - S.day === 14 && c.rel >= 52 && !c.offer) {
          c.offer = { type: 'renew', weeks: ri(8, 14), rate: +(Math.max(c.rate, D.INDUSTRIES[c.ind].rate * S.mkt.wage * 0.97) * (c.rel > 78 ? 1.05 : 1.01) * (D.MINDS[c.mind].cut || 1)).toFixed(2) };
          log(`${c.name} offers to renew.`, 'good', 'clients');
        }
        if (S.day >= c.end) endContract(c, `The ${c.name} contract has ended.`);
      }
    }

    for (const l of [...S.leads]) {
      if (l.bid && S.day >= l.bid.due) {
        S.leads = S.leads.filter((x) => x !== l);
        if (rnd() < l.bid.p) sign(l); else log(`${l.name} chose another vendor.`, 'bad', 'clients');
      } else if (!l.bid && S.day >= l.exp) S.leads = S.leads.filter((x) => x !== l);
    }
    if (S.contracts.length && S.leads.length < 6 && rnd() < (0.2 + 0.34 * eff.cs + S.rep / 320) * (AI.climate().lead || 1)) {
      const l = makeLead();
      if (l) { S.leads.push(l); log(`${l.name} is looking for a vendor.`, '', 'clients'); }
    }
    if (!S.contracts.length && !S.leads.length) { const l = makeLead(true); if (l) { l.sure = false; S.leads.push(l); } }

    if (S.cash < 0) {
      S.red++;
      if (S.red === 3 && !S.sub) log('The board is worried. You have been in the red for 3 days.', 'bad', 'site');
      if (S.red >= 12 && !S.sub) end('cash');
    } else S.red = 0;

    processDay();
    if (!S.over && S.day >= S.nextEvent) rollEvent();
    if (!S.over) { if (!S.sub) AI.world(); AI.people(); }
    checkGoals();
    if (S.career && !S.over) Campaign.daily();
    emit('day');
  }
  function end(reason) { if (S.over) return; S.over = true; S.ended = reason; S.event = null; emit('over'); }

  /* ---------- processes and what the site knows ---------- */
  function fixBlock(k, how) {
    const P = D.PROCESSES[k], F = D.FIXES[how];
    if (S.procs[k] >= 4.95) return 'Already at the top level';
    if (S.projects.some((x) => x.k === k)) return 'Work is under way';
    if (S.projects.length >= 2) return 'Two projects at a time';
    if (!deptStaff(P.dept).length) return `Needs staff in ${D.DEPTS[P.dept].name}`;
    return S.cash < F.cost ? 'Not enough cash' : null;
  }
  function startFix(k, how) {
    if (fixBlock(k, how)) return false;
    money('process', -D.FIXES[how].cost);
    S.projects.push({ k, how, left: D.FIXES[how].days, days: D.FIXES[how].days });
    log(`${D.FIXES[how].name} started on ${D.PROCESSES[k].name.toLowerCase()}.`, '', 'site');
    return true;
  }
  function processDay() {
    for (const x of [...S.projects]) {
      const F = D.FIXES[x.how];
      x.left -= 0.7 + 0.45 * S.eff[D.PROCESSES[x.k].dept];
      if (x.left > 0) continue;
      S.projects = S.projects.filter((y) => y !== x);
      S.procs[x.k] = clamp(S.procs[x.k] + F.gain, 1, 5);
      if (F.slip && rnd() < F.slip) S.slips.push({ k: x.k, day: S.day + ri(12, 26) });
      if (x.how === 'lean') for (const p of staff()) p.eng = clamp(p.eng + 2, 0, 100);
      log(`${D.PROCESSES[x.k].name}: the new way of working is in place.`, 'good', 'site');
    }
    for (const x of S.slips.filter((y) => S.day >= y.day)) { S.procs[x.k] = clamp(S.procs[x.k] - 1, 1, 5); log(`${D.PROCESSES[x.k].name} has slipped back to old habits.`, 'warn', 'site'); }
    S.slips = S.slips.filter((y) => S.day < y.day);
    const a = byRole('agent').filter((p) => p.st === 'active');
    if (a.length) { const t = a.reduce((n, p) => n + 1 - Math.exp(-Math.max(0, S.day - p.since) / 60), 0) / a.length; S.know = clamp(S.know + (clamp(38 + 42 * t + proc('kb') * 9 + S.eff.trn * 4, 0, 100) - S.know) * 0.04, 0, 100); }
  }
  const procIndex = () => { const v = Object.values(S.procs); return (v.reduce((a, b) => a + b, 0) / v.length - 1) * 25; };
  const week = () => S.history.slice(-7);
  function costHour() { const w = week(), h = w.reduce((a, x) => a + (x.hrs || 0), 0); return h > 50 ? w.reduce((a, x) => a + x.cost, 0) / h : null; }
  function profit7() { const w = week(); return w.length ? w.reduce((a, x) => a + x.rev - x.cost, 0) / w.length : null; }
  /* HR picks the biggest activity that is fresh and costs under 6% of cash */
  function autoActivity() {
    const k = Object.keys(D.ACTIVITIES).filter((a) => !activityWait(a) && D.ACTIVITIES[a].per * headcount() < S.cash * 0.06 && !(a === 'hall' && S.pay.agent < S.mkt.wage * 0.95)).sort((a, b) => D.ACTIVITIES[b].gain - D.ACTIVITIES[a].gain)[0];
    if (k) runActivity(k);
  }
  function review(c) {
    const bad = clauses(c).filter((x) => !x.ok), miss = bad.length, weight = bad.reduce((a, x) => a + x.m.w, 0);
    let adj = 0;
    if (miss) adj = -c.wk * bad.reduce((a, x) => a + x.m.pen, 0); else if (c.csat > c.tgt.csat + 4) adj = c.wk * 0.04;
    if (adj) money(adj < 0 ? 'penalties' : 'revenue', adj);
    const mgr = S.staff[c.mgr];
    const mind = D.MINDS[c.mind];
    c.rel = clamp(c.rel + (miss ? (-4 * weight - Math.max(0, c.tgt.sl - c.sl) / 6) * mind.loss : 5 * mind.gain) + S.eff.cs * 2 + (mgr ? (mgr.skill - 50) / 20 : -4) + (S.soms.length ? 1 : 0), 0, 100);
    S.rep = clamp(S.rep + (miss === 0 ? 1.5 * (1 - S.rep / 115) : weight <= 1 ? -0.4 : -1.6), 0, 100);
    c.hist.push({ d: S.day, sl: Math.round(c.sl), csat: Math.round(c.csat), qa: Math.round(c.qa), bill: Math.round(c.wk), adj: Math.round(adj), miss, bad: bad.map((x) => x.k) });
    if (c.hist.length > 12) c.hist.shift();
    c.wk = 0;
    if (!miss) { S.passed++; log(`${c.name} review passed on all targets.`, 'good', 'clients'); }
    else log(`${c.name} review: missed ${bad.map((x) => (x.k === 'csat' || x.k === 'qa' ? x.m.name : x.m.name.toLowerCase())).join(', ')}. ${Math.round(-adj).toLocaleString('en-US')} dollars in penalties.`, 'bad', 'clients');
    if (c.rel < 14) { endContract(c, `${c.name} has pulled the account.`); S.rep = clamp(S.rep - 5, 0, 100); return; }
    if (c.rel > (mind.grow ? 70 : 80) && !c.offer && teamsOf(c.id).length < 8 && c.end - S.day > 20 && rnd() < 0.5) {
      c.offer = { type: 'expand', shift: c.need.day && (!c.need.night || rnd() < 0.5) ? 'day' : 'night' };
      log(`${c.name} wants to add a team.`, 'good', 'clients');
    }
  }

  /* ---------- events ---------- */
  function rollEvent() {
    if (S.event) return;
    S.nextEvent = S.day + ri(4, 8) + Math.round(AI.strain() * 3);
    const pool = D.EVENTS.filter((e) => S.day >= e.min && e.id !== S.lastEvent && (!e.needsClient || S.contracts.some((c) => c.isLive)) && !(e.skipIf && has(e.skipIf)));
    const w = pool.map((e) => e.w * AI.fit(e) * (e.rareIf && has(e.rareIf) ? 0.2 : 1) * (e.rareDept ? 1.6 - 1.35 * S.eff[e.rareDept] : 1));
    let r = rnd() * w.reduce((a, b) => a + b, 0);
    const e = pool.find((_, i) => (r -= w[i]) <= 0);
    if (!e) return;
    S.lastEvent = e.id; S.event = e.id;
    emit('event', e);
  }
  function fxCash(fx) {
    if (!fx.cash) return 0;
    if (fx.per === 'head') return fx.cash * headcount();
    if (fx.per === 'agent') return fx.cash * byRole('agent').length;
    return fx.cash;
  }
  function answerEvent(i) {
    const e = AI.current();
    if (!e || !e.opts[i]) return;
    const { fx, t } = e.opts[i];
    S.event = null;
    if (fx.cash) money('events', fxCash(fx));
    if (e.who) { AI.answer(fx); log(`${e.title}: ${t.charAt(0).toLowerCase() + t.slice(1)}.`); return; }
    if (fx.morale) { staff().forEach((p) => { p.morale = clamp(p.morale + fx.morale, 0, 100); }); S.mood = clamp(S.mood + fx.morale * 0.5, -15, 15); }
    if (fx.eng) { staff().forEach((p) => { p.eng = clamp(p.eng + fx.eng, 0, 100); }); S.fun = clamp(S.fun + fx.eng * 0.5, 0, 20); }
    if (fx.mkt) S.mkt.wage += fx.mkt;
    if (fx.col) S.mkt.col += fx.col;
    if (fx.rep) S.rep = clamp(S.rep + fx.rep, 0, 100);
    if (fx.rel) for (const c of S.contracts) c.rel = clamp(c.rel + fx.rel, 0, 100);
    if (fx.absent) S.absent += fx.absent;
    if (fx.wear) S.floors.forEach((f) => { f.wear = clamp(f.wear + fx.wear, 0, 100); });
    if (fx.outage) S.outage = fx.outage;
    if (fx.skill) byRole('agent').forEach((p) => { p.skill = clamp(p.skill + fx.skill, 0, 95); });
    if (fx.quit) {
      const a = byRole('agent').sort((x, y) => x.morale - y.morale).slice(0, Math.ceil(byRole('agent').length * fx.quit));
      a.forEach((p) => quit(p, 'pay'));
      if (a.length) log(`${a.length} agent${a.length > 1 ? 's' : ''} left.`, 'warn', 'people');
    }
    log(`${e.title}: ${t.charAt(0).toLowerCase() + t.slice(1)}.`);
  }

  /* ---------- money, upgrades, goals ---------- */
  const loanCap = () => Math.round((40000 + S.rep * 1500) / 5000) * 5000;
  function borrow(n) { if (S.loan + n > loanCap()) return false; S.loan += n; money('loan', n); return true; }
  function repay(n) { n = Math.min(n, S.loan); if (S.cash < n) return false; S.loan -= n; money('loan', -n); return true; }
  function upgradeBlock(u) {
    const x = D.UPGRADES[u];
    const miss = (x.needs || []).filter((d) => !deptStaff(d).length);
    if (miss.length) return 'Needs staff in ' + miss.map((d) => D.DEPTS[d].name).join(' and ');
    if (S.cash < x.cost) return 'Not enough cash';
    return null;
  }
  function buyUpgrade(u) {
    if (has(u) || upgradeBlock(u)) return false;
    money('capex', -D.UPGRADES[u].cost);
    S.upgrades[u] = S.day;
    if (D.UPGRADES[u].rep) S.rep = clamp(S.rep + D.UPGRADES[u].rep, 0, 100);
    log(`${D.UPGRADES[u].name} is in place.`, 'good');
    emit('floors'); checkGoals();
    return true;
  }
  const GOAL = {
    win1: () => S.contracts.length > 0,
    lead: () => byRole('sup').length > 0,
    live: () => S.contracts.some((c) => c.isLive) && byRole('agent').filter((p) => p.st === 'active' && p.team).length >= 10,
    support: () => Object.keys(D.DEPTS).filter((d) => deptStaff(d).length).length >= 6,
    sla: () => S.passed > 0,
    acc2: () => S.contracts.length >= 2,
    night: () => S.contracts.some((c) => c.isLive && c.need.night),
    floor2: () => opsFloors().filter((f) => !f.build).length >= 2,
    hc100: () => headcount() >= 100,
    eng65: () => headcount() >= 50 && average('eng') >= 65,
    keep: () => headcount() >= 100 && retention() >= 0.8,
    cert: () => ['iso', 'pci', 'hipaa', 'copc'].some(has),
    rep50: () => S.rep >= 50,
    acc5: () => S.contracts.length >= 5,
    floor5: () => opsFloors().filter((f) => !f.build).length >= 5,
    hc300: () => headcount() >= 300,
  };
  function checkGoals() {
    if (S.mode !== 'free') return;
    for (const g of D.GOALS) {
      if (S.goals.includes(g.id) || !GOAL[g.id]()) continue;
      S.goals.push(g.id); money('grants', g.r);
      log(`Goal met: ${g.t}. Head office grants ${g.r.toLocaleString('en-US')} dollars.`, 'good');
      emit('goal', g);
    }
  }
  const nextGoal = () => (S.mode !== 'free' ? null : D.GOALS.find((g) => !S.goals.includes(g.id)) || null);
  function title() {
    const h = headcount();
    return h >= 300 ? 'Regional vice president' : h >= 180 ? 'Senior site director' : h >= 80 ? 'Site director' : 'New site director';
  }

  /* ---------- lifecycle ---------- */
  function refreshEff() { for (const d in D.DEPTS) S.eff[d] = deptEff(d); }
  function tick() {
    if (S.over || S.event) return;
    S.hour++;
    if (S.hour >= 24) { S.hour = 0; S.day++; refreshEff(); newDay(); }
    refreshEff();
    recruitHour(); runContracts(); payCosts();
    if (S.hour === 9) checkGoals();
    emit('hour');
    if (S.career?.sites.length && !S.over) Campaign.sites();
  }
  const PEOPLE_DEFAULTS = () => ({
    pay: { agent: 1, lead: 1, dept: 1 }, payBase: { day: 0, felt: {} }, mkt: { wage: 1, col: 1, hist: [[1, 1, 1]] },
    ben: {}, acts: {}, fun: 0, growth: 0, exits: [], funnel: [], autoAct: false,
  });
  const MIND_DEFAULTS = () => ({ mode: 'free', procs: Object.fromEntries(Object.keys(D.PROCESSES).map((k) => [k, 3])), projects: [], slips: [], know: 50, ontime: 91, hrs: 0, feed: [], askd: null, asked: [], nextAsk: 10 });
  /* saves from version 1.0 lack the labour market, engagement and extra contract clauses; before 1.3 nobody had a character */
  function upgradeSave(s) {
    const old = s.policy.pay;
    for (const [k, v] of Object.entries(PEOPLE_DEFAULTS())) if (s[k] === undefined) s[k] = v;
    for (const [k, v] of Object.entries(MIND_DEFAULTS())) if (s[k] === undefined) s[k] = v;
    if (old !== undefined) { const m = [0.88, 1, 1.15][old]; s.pay = { agent: m, lead: m, dept: m }; delete s.policy.pay; }
    const people = [...Object.values(s.staff), ...Object.values(s.cands).flatMap((c) => c.list)];
    for (const p of people) { p.eng ??= Math.round(p.morale * 0.5 + 27); p.late ??= 0; if (!p.pro) AI.character(p, Math.imul(p.id, 2654435761) >>> 8); }
    const minds = Object.keys(D.MINDS); for (const c of [...s.contracts, ...s.leads]) c.mind ??= minds[c.id % minds.length];
    for (const c of s.contracts) { for (const [k, v] of Object.entries(FRESH(c.ind))) c[k] ??= v; c.prem ??= 0; c.sec ??= 20; }
    if (!s.world) { const now = S; S = s; s.world = AI.fresh(); s.world.until = s.day + 16; s.nextAsk = s.day + 4; S = now; }
    for (const l of s.leads) { l.sec ??= 20; l.soft ??= false; }
  }
  function newGame(o = {}) {
    S = {
      v: 1, rng: o.seed ?? (Math.random() * 1e9) | 0, nextId: 1, site: o.site || 'Harbor One', director: o.director || 'Director',
      day: 1, hour: 7, cash: 60000, loan: 0, rep: 18, staff: {}, contracts: [], teams: [], leads: [], upgrades: {}, soms: [],
      ...PEOPLE_DEFAULTS(), ...MIND_DEFAULTS(), mode: o.mode || 'free', policy: { nd: 1, bonus: 0, src: 0, trn: 1, share: 1, auto: true },
      floors: [{ n: 1, kind: 'support', wear: 0, build: 0, pods: [] },
        { n: 2, kind: 'ops', wear: 5, build: 0, pods: [{ fit: true, day: null, night: null }, { fit: false, day: null, night: null }, { fit: false, day: null, night: null }] }],
      cands: {}, log: [], history: [], books: {}, last: {}, goals: [], eff: {}, pipe: 0, hired: 0, leftTotal: 0, attr: 0.006, passed: 0,
      mood: 0, absent: 0, outage: 0, event: null, lastEvent: null, nextEvent: 7, red: 0, over: false, muted: false,
    };
    S.world = AI.fresh();
    add(person('staff', { dept: 'rec', skill: 58, trait: 'people' }));
    add(person('staff', { dept: 'rec', skill: 52, trait: 'steady' }));
    add(person('staff', { dept: 'trn', skill: 60, trait: 'coach' }));
    add(person('staff', { dept: 'hr', skill: 55, trait: 'calm' }));
    add(person('staff', { dept: 'fac', skill: 55, trait: 'steady' }));
    S.leads.push(makeLead(true));
    refreshEff();
    log('Welcome. Head office has given you two floors and 60,000 dollars.', '', 'clients');
    return S;
  }
  /* a site that is already running, for the story and the missions */
  function stage(o) {
    newGame({ ...o, mode: o.mode || 'story' });
    const day = o.day || 1, range = ([a, b]) => Math.round(rr(a, b)), S0 = S;
    Object.assign(S, { day, cash: o.cash ?? 60000, loan: o.loan || 0, leads: [], staff: {}, log: [], nextEvent: day + 6, nextAsk: day + 4, know: o.know ?? 50, ontime: o.ontime ?? 91, payBase: { day: 0, felt: {} } });
    Object.assign(S.procs, o.procs);
    if (o.pay) for (const k in S.pay) S.pay[k] = +(o.pay * S.mkt.wage).toFixed(2);
    S.world.until = day + 15;
    const bays = o.accounts.reduce((a, x) => a + Math.max(x.day || 0, x.night || 0), 0) + (o.spare ?? 1), floors = Math.max(1, Math.ceil(bays / D.PODS_PER_FLOOR)) + (o.floorsExtra || 0);
    S.floors = [S.floors[0]];
    for (let f = 0; f < floors; f++) S.floors.push({ n: f + 2, kind: 'ops', wear: o.wear ?? 10, build: 0, pods: [0, 1, 2].map((k) => ({ fit: f * 3 + k < bays, day: null, night: null })) });
    S.rep = 40; /* a fair spread of targets, whatever the site's own name is worth */
    const born = (role, x = {}) => add(person(role, { skill: range(o.skill || [45, 70]), morale: clamp(range([-7, 7]) + (o.morale ?? 62), 5, 98), eng: clamp(range([-7, 7]) + (o.eng ?? 54), 5, 98), trust: clamp(range([-8, 8]) + (o.trust ?? 55), 5, 98), since: day - range(o.tenure || [5, 90]), ...x }));
    let chairs = 0, filled = 0;
    for (const x of o.accounts) {
      const l = makeLead(false, x); l.bid = { b: 1 }; l.ramp = x.ramp ?? l.ramp; if (x.mind) l.mind = x.mind;
      sign(l);
      const c = contract(l.id);
      for (const k of ['sl', 'csat', 'qa', 'rel']) if (x[k] != null) c[k] = x[k];
      if (!x.live) continue;
      c.isLive = true; c.start = day - 60; c.live = day - 45; c.wkStart = day; c.end = day + (x.left || ri(80, 130));
      if (o.mgrs !== false) seat({ role: 'mgr', c: c.id }, born('mgr'));
      for (const t of teamsOf(c.id)) {
        t.from = day - 45; chairs++;
        if (filled < chairs * (o.sups ?? 1)) { filled++; seat({ role: 'sup', t: t.id, c: c.id }, born('sup')); if (rnd() < (o.sups ?? 1)) seat({ role: 'sme', t: t.id, c: c.id }, born('sme')); }
        for (let i = Math.round(D.TEAM_SIZE * (o.fill ?? 1)); i > 0; i--) born('agent', { team: t.id, c: c.id });
      }
      c.fill = (o.fill ?? 1) * 100;
    }
    for (const [d, n] of Object.entries(o.depts || { rec: 2, trn: 1, hr: 1, fac: 1 })) for (let i = 0; i < n; i++) born('staff', { dept: d, trait: pick(Object.keys(D.TRAITS)) });
    S.rep = o.rep ?? 30;
    for (let i = 0; i < (o.leads || 0); i++) { const l = makeLead(); if (l) S.leads.push(l); }
    S.log = []; refreshEff();
    return S0;
  }
  function visit(s, fn) { const now = S; S = s; quiet++; try { return fn(); } finally { S = now; quiet--; } }
  function use(s) { S = s; refreshEff(); return S; }
  /* long decimals double the size of a save and change nothing */
  const round = (k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1e4) / 1e4 : v);

  function load(json) {
    const s = JSON.parse(json);
    if (!s || s.v !== 1 || !s.staff || !Array.isArray(s.floors)) throw new Error('Unreadable save');
    upgradeSave(s); for (const x of s.career?.sites || []) upgradeSave(x.S);
    S = s; refreshEff();
    return S;
  }

  return {
    get S() { return S; }, on: (f) => listeners.push(f), newGame, load, save: () => JSON.stringify(S, round), tick,
    stage, visit, use, end, emit, rnd, money, log, quit, startFix, fixBlock, procIndex, costHour, profit7, currentEvent: () => AI.current(), addLead: () => { const l = makeLead(); if (l) S.leads.push(l); return l; },
    staff, byRole, headcount, deptStaff, contract, team, teamsOf, agentsOf, opsFloors, policy, has, payOf, shiftOf, inShift, onSite,
    slots, vacantLeads, candidates, promotable, hireLead, promote, fillAllLeads, hireDept, dismiss, deptEff, deptNeed,
    buildFloor, floorCost, fitPod, podCost, freeSlots, placeTeams, BIDS, winChance, bid, LAUNCH_FEE, answerOffer, release, openReqs,
    answerEvent, fxCash, loanCap, borrow, repay, upgradeBlock, buyUpgrade, nextGoal, title, moraleTarget, engTarget, moraleFactors, engFactors, clamp,
    clauses, soften, setPay, compa, comfort, livingCost, acceptance, leadAccept, forecast, retention, average, quitParts, quitRisk, stays, runActivity, activityWait,
  };
})();
if (typeof globalThis !== 'undefined') globalThis.Sim = Sim;
