/* Interface: heads-up display, sheets and dialogs. Reads Sim state, calls Sim actions. */
const UI = (() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const usd = (n) => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US');
  const short = (n) => (Math.abs(n) >= 1e6 ? (n < 0 ? '-$' : '$') + (Math.abs(n) / 1e6).toFixed(2) + 'M' : usd(n));
  const pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const tone = (v) => (v >= 65 ? '#2c9a6c' : v >= 45 ? '#d99a1c' : '#c4402f');
  const ink = (v) => (v >= 65 ? '#0e7a50' : v >= 45 ? '#9a5a00' : '#b8291f'); /* same scale, dark enough for text */
  const hour = (h) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
  const stack = []; /* open sheet pages, last is visible */
  let armed = null, down = false, bankMode = null;

  const ICON = {
    clients: '<path d="M4 13v-1a8 8 0 0 1 16 0v1"/><rect x="2.5" y="13" width="4.5" height="6" rx="2"/><rect x="17" y="13" width="4.5" height="6" rx="2"/><path d="M19.5 19c0 2-2 3-5 3"/>',
    people: '<circle cx="12" cy="5" r="2.6"/><circle cx="5" cy="18" r="2.6"/><circle cx="19" cy="18" r="2.6"/><path d="M12 8v4M5 15v-3h14v3"/>',
    depts: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/>',
    site: '<path d="M5 21V4h9v17M14 9h5v12M3 21h18M8 8h3M8 12h3M8 16h3"/>',
    money: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
  };
  const TABS = [['clients', 'Clients'], ['people', 'People'], ['depts', 'Support'], ['site', 'Site'], ['money', 'Money']];

  /* ---------- small templates ---------- */
  const act = (a, ...args) => `data-act="${a}"` + args.map((v, i) => ` data-${'abc'[i]}="${esc(v)}"`).join('');
  const face = (p) => `<img class="face" src="${View.face(p)}" alt="">`;
  const mark = (c) => `<span class="mark" style="background:${D.INDUSTRIES[c.ind].color}">${esc(c.name[0])}</span>`;
  const seg = (page, cur, opts) => `<div class="seg">${opts.map(([k, t]) => `<button ${act('view', page, k)} aria-pressed="${k === cur}">${t}</button>`).join('')}</div>`;
  const mmss = (v) => `${Math.floor(Math.round(v) / 60)}:${String(Math.round(v) % 60).padStart(2, '0')}`;
  const fm = (k, v) => (k === 'aht' ? mmss(v) : Math.round(v) + '%');
  const clauseName = (k, sec) => D.METRICS[k].name + (k === 'sl' && sec ? `, ${sec}s` : '');
  const clauseTarget = (k, t) => (D.METRICS[k].low ? 'max ' : 'min ') + fm(k, t);
  /* white tick = target. For limits (handle time, abandoned, attrition) staying left of the tick is good */
  const metric = (x, sec) => { const f = x.m.low ? 62 / x.t : 1; return `<div class="m"><span>${clauseName(x.k, sec)}</span><i style="--v:${Math.min(100, x.v * f)}%;--t:${x.t * f}%;--c:${x.ok ? '#4fd092' : '#ff7b63'}"></i><span>${fm(x.k, x.v)}<small> / ${fm(x.k, x.t)}</small></span></div>`; };
  const step = (title, sub, a, key, value, lo, hi) => `<div class="step"><div><b>${title}</b><small>${sub}</small></div><button ${act(a, key, -1)} aria-label="Lower ${title.toLowerCase()}" ${lo ? 'disabled' : ''}>−</button><span class="num">${value}</span><button ${act(a, key, 1)} aria-label="Raise ${title.toLowerCase()}" ${hi ? 'disabled' : ''}>+</button></div>`;
  const pct = (v) => Math.round(v * 100) + '%';
  const bar = (v, c) => `<span class="bar"><i style="--v:${Math.round(v)}%;--c:${c || tone(v)}"></i></span>`;
  const risk = (key, label, sure) => `<button class="btn risk wide" ${act('arm', key)}>${armed === key ? sure : label}</button>`;
  const roleOf = (p) => (p.st === 'training' ? 'Trainee' : p.dept ? (p.role === 'head' ? `Head of ${D.DEPTS[p.dept].name}` : D.DEPTS[p.dept].job) : D.ROLES[p.role].short);
  const wants = (l) => [l.need.day && pl(l.need.day, 'day team'), l.need.night && pl(l.need.night, 'night team')].filter(Boolean).join(' and ');

  /* ---------- pages ---------- */
  const views = { people: 'org' };
  /* strength and weakness, the same two chips wherever a person is shown */
  const chips = (p) => (D.PROS[p.pro] && D.CONS[p.con] ? `<div class="chips"><span class="pro">${D.PROS[p.pro].name}</span><span class="con">${D.CONS[p.con].name}</span></div>` : '');
  const MODE = { free: 'Free play', story: 'Story', mission: 'Missions' };
  const P = {};
  P.clients = () => {
    const S = Sim.S;
    let h = '';
    for (const c of S.contracts) if (c.offer) {
      const o = c.offer, ren = o.type === 'renew';
      h += `<div class="note go"><b>${esc(c.name)}</b> ${ren ? `offers to renew for ${o.weeks} weeks at $${o.rate.toFixed(2)} an hour.` : `wants one more ${o.shift} team. You have ${pl(Sim.freeSlots(o.shift).length, 'free ' + o.shift + ' bay')}.`}
        <div class="pair" style="margin-top:8px"><button class="btn" ${act('offer', c.id, 1)}>${ren ? 'Renew' : 'Add the team'}</button><button class="btn alt" ${act('offer', c.id, 0)}>Decline</button></div></div>`;
    }
    h += `<h3>Your accounts</h3>`;
    if (!S.contracts.length) h += `<p class="mute">No clients yet. Send a proposal below to win the first one.</p>`;
    for (const c of S.contracts) {
      const n = Sim.teamsOf(c.id), have = n.reduce((a, t) => a + Sim.agentsOf(t.id).filter((p) => p.st === 'active').length, 0);
      h += `<div class="card"><button class="node" ${act('page', 'client', c.id)}>${mark(c)}<div><b class="nm">${esc(c.name)}</b><small>${D.INDUSTRIES[c.ind].name}, ${have} of ${n.length * D.TEAM_SIZE} agents ready</small></div></button>
        ${c.isLive ? score(c) : `<p class="warn">Goes live in ${pl(Math.max(0, c.live - S.day), 'day')}.</p>`}</div>`;
    }
    h += `<h3>Requests for proposal</h3>`;
    const open = S.leads;
    if (!open.length) h += `<p class="mute">Nothing on the table. Client services staff and a better reputation bring in more.</p>`;
    for (const l of open) {
      const I = D.INDUSTRIES[l.ind], day = Sim.freeSlots('day').length, nt = Sim.freeSlots('night').length;
      const lacking = l.need.day > day || l.need.night > nt, cert = I.cert && !Sim.has(I.cert);
      h += `<div class="card"><div class="top">${mark(l)}<div><b>${esc(l.name)}</b><div class="mute sm">${I.name}. ${I.work}${D.MINDS[l.mind] ? `. Contact: ${D.MINDS[l.mind].name.toLowerCase()}` : ''}</div></div></div>
        <div class="facts"><div><b>$${l.rate.toFixed(2)}</b>per agent hour</div><div><b>${(l.need.day + l.need.night) * D.TEAM_SIZE}</b>agents, ${wants(l)}</div><div><b>${l.weeks} wk</b>term, live in ${l.ramp} days</div><div><b>${Object.keys(l.tgt).length}</b>SLA clauses</div></div>
        <div class="sla">${Object.entries(l.tgt).map(([k, t]) => `<span>${clauseName(k, l.sec)} <b>${clauseTarget(k, t)}</b></span>`).join('')}</div>
        ${l.bid || cert || l.sure ? '' : `<button class="opt" ${act('soften', l.id)} aria-pressed="${l.soft}"><b>${l.soft ? 'Asking for softer SLAs' : 'Ask for softer SLAs'}</b><span>Easier targets, 12 points less chance to win.</span></button>`}
        ${cert ? `<div class="note bad">Requires ${D.UPGRADES[I.cert].name}. Earn it under Site.</div>` : lacking && !l.bid ? `<div class="note">You have ${day} free day and ${nt} free night bays. You would need to fit out more seats.</div>` : ''}
        ${l.bid ? `<p class="warn">Proposal sent. Decision in ${pl(Math.max(1, l.bid.due - S.day), 'day')}.</p>` : cert ? '' : `<div class="bids">${Sim.BIDS.map((b, i) => `<button ${act('bid', l.id, i)}><b>${b.name}</b>$${(l.rate * b.mult).toFixed(2)} an hour<br><span class="num">${Math.round(Sim.winChance(l, i) * 100)}%</span> to win</button>`).join('')}</div>`}</div>`;
    }
    return ['Clients', h];
  };
  const score = (c, all) => `<div class="board">${Sim.clauses(c).filter((x) => all || x.m.w === 1 || !x.ok).map((x) => metric(x, c.sec)).join('')}</div>`;
  P.client = (id) => {
    const S = Sim.S, c = Sim.contract(+id);
    if (!c) return ['Client', '<p>This contract has ended.</p>'];
    const I = D.INDUSTRIES[c.ind], next = c.isLive ? 7 - ((S.day - c.wkStart) % 7) : null;
    let h = `<p class="mute">${I.name}. ${I.work}. $${c.rate.toFixed(2)} per agent hour.</p>`;
    if (D.MINDS[c.mind]) h += `<div class="note go"><b>Their contact: ${D.MINDS[c.mind].name.toLowerCase()}.</b> ${D.MINDS[c.mind].does}.</div>`;
    h += c.isLive ? score(c, true) : `<div class="note">Goes live in ${pl(Math.max(0, c.live - S.day), 'day')}. Have a supervisor and trained agents ready by then. Head count at go-live sets your launch fee.</div>`;
    h += diagnose(c).map((t) => `<div class="note">${t}</div>`).join('');
    h += `<div class="facts"><div><b class="${c.rel < 35 ? 'bad' : ''}">${Math.round(c.rel)}</b>client relationship</div><div><b>${usd(c.yday || 0)}</b>billed yesterday</div><div><b>${Math.min(100, Math.round(c.occ * 100))}%</b>occupancy</div><div><b>${Math.max(0, c.end - S.day)}</b>days left</div>${next ? `<div><b>${pl(next, 'day')}</b>to next review</div>` : ''}</div>`;
    h += `<h3>Service agreement</h3>` + Object.entries(c.tgt).map(([k, t]) => `<div class="kv"><span>${clauseName(k, c.sec)}, ${clauseTarget(k, t)}</span><span class="mute sm">-${pct(D.METRICS[k].pen)} of the bill if missed</span></div>`).join('');
    const hd = ts1(c);
    h += `<h3>Account premium</h3><p class="mute sm">Extra daily pay for agents on this account only. Helps them accept offers and stay.</p>` + step('Per agent', `Costs ${usd(c.prem * hd)} a day`, 'prem', c.id, '$' + c.prem, c.prem <= 0, c.prem >= 10);
    h += `<h3>Teams</h3><ul class="tree">${orgContract(c)}</ul>`;
    if (c.hist.length) h += `<h3>Weekly business reviews</h3>` + [...c.hist].reverse().slice(0, 6).map((r) => `<div class="kv"><span>Day ${r.d}: ${r.miss ? `<span class="bad">missed ${(r.bad || []).map((k) => D.METRICS[k].name).join(', ') || pl(r.miss, 'target')}</span>` : '<span class="good">all targets met</span>'}</span><span class="num">${usd(r.bill + r.adj)}</span></div>`).join('');
    h += risk('end:' + c.id, 'End this contract', 'Tap again to end it for good');
    return [c.name, h];
  };
  const ts1 = (c) => Sim.byRole('agent').filter((p) => p.c === c.id).length;
  function diagnose(c) {
    const out = [], ts = Sim.teamsOf(c.id), act2 = ts.reduce((a, t) => a + Sim.agentsOf(t.id).filter((p) => p.st === 'active').length, 0);
    const homeless = ts.filter((t) => t.fi == null).length;
    if (homeless) out.push(`${pl(homeless, 'team')} without a bay. Fit out seats under Site.`);
    if (!c.mgr) out.push('No account manager. Client relations will slide.');
    if (ts.some((t) => !t.sup)) out.push('A team has no supervisor. Output and morale drop.');
    if (c.isLive && act2 < ts.length * D.TEAM_SIZE * 0.85) out.push(`Only ${act2} of ${ts.length * D.TEAM_SIZE} seats have a trained agent.`);
    if (c.isLive && c.sl < c.tgt.sl && !out.length) out.push('Agents are stretched. Workforce management, incentives and agent tools raise output.');
    if (c.isLive && c.qa < c.tgt.qa && Sim.S.eff.qa < 0.7) out.push('Quality is under target. Hire more QA analysts.');
    if (c.isLive) {
      const miss = new Set(Sim.clauses(c).filter((x) => !x.ok).map((x) => x.k));
      if (miss.has('attr')) out.push('Too many agents are leaving this account. Raise the account premium, or check pay and culture under People.');
      if (miss.has('fcr') || miss.has('aht')) out.push('Agents need more skill to fix issues faster. QA coaching, longer training and the unified desktop help.');
      if (miss.has('abn') && !miss.has('sl')) out.push('Callers hang up before anyone answers. Fill seats and cut absences.');
    }
    return out;
  }

  /* org chart */
  const node = (p, sub, extra = '') => `<li><button class="node" ${act('page', 'person', p.id)}>${face(p)}<div><b>${esc(p.name)}</b><small>${sub}</small></div>${extra}</button>`;
  const gap = (key, label) => `<li><button class="node open" ${act('page', 'fill', key)}><span class="face">+</span><div><b>${label}</b><small>Vacant. Tap to fill.</small></div></button>`;
  function orgContract(c) {
    const S = Sim.S, slots = Sim.slots(), m = S.staff[c.mgr], ts = Sim.teamsOf(c.id);
    const teams = ts.map((t, i) => {
      const sup = S.staff[t.sup], sme = S.staff[t.sme], ag = Sim.agentsOf(t.id), where = t.fi == null ? 'no bay yet' : `floor ${S.floors[t.fi].n}, bay ${t.pi + 1}`;
      return (sup ? node(sup, `Supervisor, ${t.shift} shift, ${where}`) : gap('sup:' + t.id, `Supervisor, team ${i + 1}`)) + `<ul class="tree">${sme ? node(sme, 'Subject matter expert') : gap('sme:' + t.id, 'Subject matter expert')}</li><li><div class="dots" aria-label="Agents">${ag.map((p) => `<button ${act('page', 'person', p.id)} aria-label="${esc(p.name)}, ${p.st === 'training' ? 'in training' : 'morale ' + Math.round(p.morale)}" style="--c:${p.st === 'training' ? '#9db4b8' : tone(p.morale)};background-image:url(${View.face(p)})"></button>`).join('')}${'<span></span>'.repeat(Math.max(0, D.TEAM_SIZE - ag.length))}</div></li></ul></li>`;
    }).join('');
    const ams = slots.filter((s) => s.role === 'am' && s.c === c.id);
    const mid = ams.map((s) => (s.who ? node(S.staff[s.who], 'Assistant manager') : gap(s.key, 'Assistant manager')) + '</li>').join('');
    return (m ? node(m, `Account manager, ${esc(c.name)}`) : gap('mgr:' + c.id, `Account manager, ${esc(c.name)}`)) + `<ul class="tree">${mid}${teams}</ul></li>`;
  }
  P.people = () => {
    const S = Sim.S, v = views.people, vac = Sim.vacantLeads();
    let h = seg('people', v, [['org', 'Org'], ['crew', 'Roster'], ['pay', 'Pay'], ['culture', 'Culture'], ['rules', 'Rules']]);
    if (v === 'org') {
      const cost = vac.reduce((a, s) => a + D.ROLES[s.role].hire, 0), tr = Sim.staff().filter((p) => p.st === 'training').length, open = Sim.openReqs().length;
      h += `<div class="facts"><div><b>${Sim.byRole('agent').length - tr}</b>agents ready</div><div><b>${tr}</b>in training</div><div><b>${open}</b>open agent seats</div><div><b>${vac.length}</b>leadership gaps</div></div>`;
      if (vac.length) h += `<button class="btn hot wide" ${act('fill')}>Fill ${pl(vac.length, 'vacancy').replace('vacancys', 'vacancies')} for me, up to ${usd(cost)}</button><p class="mute sm" style="margin:6px 0 10px">Promotes your strongest people first, then hires outside.</p>`;
      if (open && !Sim.deptStaff('rec').length) h += `<div class="note bad">Nobody is recruiting. Hire a recruiter under Support.</div>`;
      h += `<ul class="tree"><li><div class="node">${face({ look: 7, role: 'you' })}<div><b>${esc(S.director)}</b><small>${Sim.title()}, ${esc(S.site)}</small></div></div><ul class="tree">`;
      h += Sim.slots().filter((s) => s.role === 'som').map((s) => (s.who ? node(S.staff[s.who], 'Senior operations manager') : gap(s.key, 'Senior operations manager')) + '</li>').join('');
      h += S.contracts.map(S.contracts.length <= 3 ? orgContract : (c) => { /* large sites: one row per account, detail one tap away */
        const ts = Sim.teamsOf(c.id), gaps = Sim.slots().filter((s) => s.c === c.id && !s.who).length, m = S.staff[c.mgr];
        return `<li><button class="node" ${act('page', 'client', c.id)}>${m ? face(m) : mark(c)}<div><b>${esc(c.name)}</b><small>${m ? esc(m.name) + ', account manager' : 'No account manager'}. ${pl(ts.length, 'team')}${gaps ? `, <span class="bad">${pl(gaps, 'gap')}</span>` : ''}</small></div></button></li>`;
      }).join('');
      h += `<li><button class="node" ${act('open', 'depts')}><span class="mark" style="background:var(--deep2)">S</span><div><b>Support departments</b><small>${pl(Sim.staff().filter((p) => p.dept).length, 'person').replace('persons', 'people')} in ${Object.keys(D.DEPTS).filter((d) => Sim.deptStaff(d).length).length} of 10 departments</small></div></button></li></ul></li></ul>`;
    } else if (v === 'crew') {
      const all = Sim.staff(), avg = all.reduce((a, p) => a + p.morale, 0) / (all.length || 1);
      h += `<div class="facts"><div><b style="color:${ink(avg)}">${Math.round(avg)}</b>average morale</div><div><b>${(S.attr * 30 * 100).toFixed(0)}%</b>monthly attrition</div><div><b>${all.filter((p) => p.out).length}</b>absent today</div><div><b>${S.leftTotal}</b>resigned so far</div></div><h3>Most at risk of leaving</h3><p class="mute sm">The number is the chance of staying 30 more days.</p>`;
      h += [...all].filter((p) => p.st === 'active').map((p) => [p, Sim.stays(p, 30)]).sort((a, b) => a[1] - b[1]).slice(0, 40).map(([p, st]) => `<button class="per" ${act('page', 'person', p.id)}>${face(p)}<div><b class="nm">${esc(p.name)}</b><div class="mute sm">${roleOf(p)}. Morale ${Math.round(p.morale)}, engagement ${Math.round(p.eng)}</div></div><span class="num" style="color:${ink(st * 100 - 25)}">${pct(st)}</span></button>`).join('');
    } else if (v === 'pay') h += payPage();
    else if (v === 'culture') h += culturePage();
    else {
      h += `<button class="opt" ${act('auto')} aria-pressed="${S.policy.auto}"><b>Automatic agent hiring: ${S.policy.auto ? 'on' : 'off'}</b><span>Recruiters fill every open agent seat as fast as they can.</span></button>`;
      for (const [k, p] of Object.entries(D.POLICIES)) if (k !== 'nd' && k !== 'bonus') h += `<h3>${p.name}</h3>` + p.opts.map((o, i) => `<button class="opt" ${act('policy', k, i)} aria-pressed="${S.policy[k] === i}"><b>${o.name}</b><span>${o.does}</span></button>`).join('');
    }
    return ['People', h];
  };
  const choice = (k) => `<h3>${D.POLICIES[k].name}</h3>` + D.POLICIES[k].opts.map((o, i) => `<button class="opt" ${act('policy', k, i)} aria-pressed="${Sim.S.policy[k] === i}"><b>${o.name}</b><span>${o.does}</span></button>`).join('');
  const wbar = (n, v, max, c) => `<div class="wb"><span>${n}</span><i style="--v:${(v / max * 100).toFixed(1)}%;--c:${c}"></i><b class="num">$${v.toFixed(2)}</b></div>`;
  function payPage() {
    const S = Sim.S, f = Sim.forecast(), base = D.ROLES.agent.pay, offer = base * S.pay.agent, mk = base * S.mkt.wage, lc = Sim.livingCost(), max = Math.max(offer, mk, lc) * 1.08;
    const old = S.mkt.hist.at(-5) || S.mkt.hist[0], up = (i, now) => { const d = (now / old[i] - 1) * 100; return `${d < 0 ? 'down' : 'up'} ${Math.abs(d).toFixed(1)}%`; };
    let h = `<h3>Labour market today</h3>${wbar('Your agent pay', offer, max, 'var(--deep)')}${wbar('Market pay', mk, max, '#d8432b')}${wbar('Cost of living', lc, max, '#8a6d3b')}
      <p class="mute sm">Per day. ${S.mkt.hist.length > 1 ? `Over the last month market pay is ${up(1, S.mkt.wage)} and living costs are ${up(2, S.mkt.col)}.` : 'Both move every week.'}</p>`;
    h += `<div class="facts"><div><b style="color:${ink(f.accept * 100 - 8)}">${pct(f.accept)}</b>of offers accepted</div><div><b style="color:${ink(f.stay90 * 100)}">${pct(f.stay90)}</b>stay 90 days</div><div><b>${pct(f.attr)}</b>monthly attrition</div><div><b>${f.comfort.toFixed(2)}×</b>pay over living cost</div></div><p class="mute sm">Predicted from the settings on this page. Change something and watch these move.</p>`;
    h += `<h3>Pay scale</h3>` + Object.entries(D.PAY_GROUPS).map(([k, g]) => { const gap = Math.round((S.pay[k] / S.mkt.wage - 1) * 100); return step(g.name, `${gap === 0 ? 'At market' : gap > 0 ? `${gap}% above market` : `<span class="bad">${-gap}% below market</span>`}${k === 'agent' ? '' : `, ${D.ROLES[g.show].short.toLowerCase()} rate`}`, 'pay', k, '$' + (D.ROLES[g.show].pay * S.pay[k]).toFixed(0), k === 'agent' ? offer - base * D.MARKET.step < D.MARKET.minWage - 0.3 : S.pay[k] - D.MARKET.step < 0.8, S.pay[k] + D.MARKET.step > D.MARKET.max); }).join('') + `<p class="mute sm">Applies to everyone in the group at once. Pay cuts hurt morale right away. The minimum wage is $${D.MARKET.minWage}.</p>`;
    const t = { offers: 0, yes: 0, pay: 0, living: 0, night: 0, other: 0 }; S.funnel.forEach((x) => { for (const k in t) t[k] += x[k]; });
    h += `<h3>Offers in the last two weeks</h3>`;
    h += t.offers ? `<p>${t.yes} of ${pl(t.offers, 'offer')} accepted.</p>` + [['pay', 'Better pay elsewhere'], ['living', 'Pay does not cover living costs'], ['night', 'Did not want nights'], ['other', 'Other reasons']].filter(([k]) => t[k]).map(([k, n]) => `<div class="kv"><span>${n}</span><span class="num">${t[k]}</span></div>`).join('') : '<p class="mute">No offers made yet.</p>';
    h += choice('nd') + choice('bonus') + `<h3>Benefits and bonuses</h3>` + Object.entries(D.BENEFITS).map(([k, b]) => { const n = b.who === 'all' ? Sim.headcount() : Sim.byRole('agent').length; return `<button class="opt" ${act('benefit', k)} aria-pressed="${!!S.ben[k]}"><b>${b.name}: ${S.ben[k] ? 'on' : 'off'}</b><span>${b.does}${b.per ? ` ${usd(b.per * n)} a day now.` : ''}</span></button>`; }).join('');
    return h;
  }
  function culturePage() {
    const S = Sim.S, all = Sim.staff().filter((p) => p.st === 'active'), eng = Sim.average('eng'), enps = Math.round((all.filter((p) => p.eng >= 70).length - all.filter((p) => p.eng < 45).length) / (all.length || 1) * 100), keep = Sim.retention();
    let h = `<div class="facts"><div><b style="color:${ink(eng)}">${Math.round(eng)}</b>engagement</div><div><b>${enps > 0 ? '+' : ''}${enps}</b>employee net promoter score</div><div><b style="color:${ink(keep * 100)}">${pct(keep)}</b>expected to stay 90 days</div><div><b>${pct(S.attr * 30)}</b>monthly attrition</div></div>`;
    const drivers = (fn) => { const t = {}; for (const p of all) for (const [n, v] of fn(p)) t[n] = (t[n] || 0) + v; return Object.entries(t).map(([n, v]) => [n, v / all.length]).filter((x) => Math.abs(x[1]) >= 0.5).sort((a, b) => b[1] - a[1]); };
    const list = (d) => d.map(([n, v]) => `<div class="kv"><span>${n}</span><span class="num ${v < 0 ? 'bad' : 'good'}">${v > 0 ? '+' : ''}${v.toFixed(0) === '-0' ? '0' : v.toFixed(0)}</span></div>`).join('') || '<p class="mute">Nothing stands out yet.</p>';
    h += `<h3>Engagement activities</h3><button class="opt" ${act('autoact')} aria-pressed="${S.autoAct}"><b>Let HR run the calendar: ${S.autoAct ? 'on' : 'off'}</b><span>One activity a week, within budget. Needs HR staff.</span></button>`;
    h += Object.entries(D.ACTIVITIES).map(([k, a]) => { const w = Sim.activityWait(k), c = a.per * Sim.headcount(); return `<button class="opt" ${act('activity', k)} ${w || c > S.cash ? 'disabled' : ''}><b>${a.name}</b><span>${a.does}</span><span>${w ? `Fresh again in ${pl(w, 'day')}` : c ? usd(c) : 'Free'}</span></button>`; }).join('');
    h += `<h3>What drives engagement</h3>${list(drivers(Sim.engFactors))}<h3>What drives morale</h3>${list(drivers(Sim.moraleFactors))}`;
    const ex = {}; S.exits.forEach((x) => { ex[x.why] = (ex[x.why] || 0) + 1; }); const top = Object.entries(ex).sort((a, b) => b[1] - a[1]);
    h += `<h3>Exit interviews, last 30 days</h3>` + (top.length ? top.map(([k, n]) => `<div style="margin:9px 0"><div class="kv" style="border:0;padding:0 0 3px"><span>${D.EXITS[k]}</span><span class="num">${n}</span></div>${bar(n / top[0][1] * 100, 'var(--deep2)')}</div>`).join('') : '<p class="mute">Nobody has resigned.</p>');
    return h;
  }
  const statRow = (n, v) => `<div style="margin:8px 0"><div class="kv" style="border:0;padding:0 0 3px"><span>${n}</span><span class="num">${Math.round(v)}</span></div>${bar(v)}</div>`;
  P.person = (id) => {
    const p = Sim.S.staff[id];
    if (!p) return ['Former employee', '<p>They no longer work here.</p>'];
    const c = p.c && Sim.contract(p.c), sh = Sim.shiftOf(p), tr = D.TRAITS[p.trait];
    let h = `<div class="top">${face(p)}<div><b>${roleOf(p)}</b><div class="mute sm">${c ? esc(c.name) + ', ' : ''}${D.SHIFTS[sh].name.toLowerCase()} shift, ${D.SHIFTS[sh].label}</div></div></div>`;
    h += statRow('Skill', p.skill) + statRow('Morale', p.morale) + statRow('Engagement', p.eng) + statRow('Trust in you', p.trust);
    h += `<div class="facts"><div><b>${usd(Sim.payOf(p))}</b>per day</div><div><b>${Math.max(0, Sim.S.day - p.since)}</b>days here</div><div><b>${pct(Sim.stays(p, 30))}</b>likely to stay 30 days</div><div><b>${p.st === 'training' ? 'Training' : p.out ? 'Absent' : p.late ? 'Late today' : Sim.onSite(p) ? 'On shift' : 'Off shift'}</b>right now</div></div>`;
    if (tr && p.role !== 'agent') h += `<div class="note go"><b>${tr.name}.</b> ${tr.does}.</div>`;
    if (D.PROS[p.pro] && D.CONS[p.con]) h += `<h3>Character</h3><div class="kv"><span><b class="good">Strength:</b> ${D.PROS[p.pro].name}</span><span class="mute sm">${D.PROS[p.pro].does}</span></div><div class="kv"><span><b class="bad">Weakness:</b> ${D.CONS[p.con].name}</span><span class="mute sm">${D.CONS[p.con].does}</span></div>`;
    const mind = AI.mind(p);
    if (mind.length) h += `<p class="mute">On their mind: ${mind.join(', and ')}.</p>`;
    const why = Sim.quitParts(p).filter(([k, v]) => k !== 'life' && v > 0.0008).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => D.EXITS[k].toLowerCase());
    if (why.length) h += `<div class="note">Could leave over: ${why.join(' and ')}.</div>`;
    const goal = Sim.moraleTarget(p);
    if (p.st === 'active') h += `<p class="mute">${goal > p.morale + 4 ? 'Morale is improving under current policies.' : goal < p.morale - 4 ? 'Morale is sliding. Check pay, workload and who leads the team.' : 'Morale is steady.'}</p>`;
    h += risk('fire:' + p.id, 'Let this person go', `Tap again. Severance is ${usd(Sim.payOf(p) * 5)}`);
    return [p.name, h];
  };
  const candRow = (p, i, a, args, cost) => { const t = D.TRAITS[p.trait]; return `<div class="card"><div class="top">${face(p)}<div><b>${esc(p.name)}</b><div class="mute sm">${t ? `${t.name}. ${t.does}.` : ''} ${usd(Sim.payOf(p))} a day, ${pct(Sim.leadAccept(p))} likely to accept</div>${chips(p)}</div><span class="num" style="font-size:24px;color:${ink(p.skill)}">${Math.round(p.skill)}</span></div><button class="btn wide ${cost > Sim.S.cash ? '' : 'alt'}" ${act(a, ...args, i)} ${cost > Sim.S.cash ? 'disabled' : ''}>Hire for ${usd(cost)}</button></div>`; };
  const none = '<p class="mute">No more candidates today. New ones arrive tomorrow. Pay closer to market gets more people to say yes.</p>';
  P.fill = (key) => {
    const s = Sim.slots().find((x) => x.key === key);
    if (!s || s.who) return ['Vacancy', '<p>This position has been filled.</p>'];
    const c = s.c && Sim.contract(s.c), up = Sim.promotable(s.role);
    let h = `<p class="mute">${D.ROLES[s.role].name}${c ? ' for ' + esc(c.name) : ''}. The number is skill.</p><h3>Promote from within</h3>`;
    h += up.length ? up.map((p) => `<div class="card"><div class="top">${face(p)}<div><b>${esc(p.name)}</b><div class="mute sm">${roleOf(p)}, ${Sim.S.day - p.since} days here</div></div><span class="num" style="font-size:24px;color:${ink(p.skill)}">${Math.round(p.skill)}</span></div><button class="btn alt wide" ${act('promote', key, p.id)}>Promote, free</button></div>`).join('') : '<p class="mute">Nobody one level down has reached skill 55 yet.</p>';
    h += `<h3>Outside candidates today</h3>` + (Sim.candidates(s.role).length ? '' : none) + Sim.candidates(s.role).map((p, i) => candRow(p, i, 'hire', [key], D.ROLES[s.role].hire)).join('');
    return [D.ROLES[s.role].short, h];
  };

  P.depts = () => {
    let h = `<p class="mute">Coverage shows how well each team keeps up with ${Sim.headcount()} employees.</p>`;
    for (const [d, x] of Object.entries(D.DEPTS)) {
      const n = Sim.deptStaff(d).length, e = Sim.deptEff(d) * 100;
      h += `<div class="card"><button class="node" ${act('page', 'dept', d)}><span class="mark" style="background:${x.color}">${n}</span><div><b class="nm">${x.name}</b><small>${n ? `${Math.round(e)}% coverage` : 'No staff'}${n < Sim.deptNeed(d) ? `, needs ${Sim.deptNeed(d) - n} more` : ''}</small><div style="margin-top:5px">${bar(e)}</div></div></button></div>`;
    }
    return ['Support departments', h];
  };
  P.dept = (d) => {
    if (!D.DEPTS[d]) return ['Your office', `<p>This is where you work. You visit each floor through the day.</p>`];
    const x = D.DEPTS[d], ps = Sim.deptStaff(d), full = ps.length >= D.DEPT_CAP, head = ps.some((p) => p.role === 'head');
    let h = `<p>${x.does}</p><div class="facts"><div><b>${Math.round(Sim.deptEff(d) * 100)}%</b>coverage</div><div><b>${ps.length} of ${Sim.deptNeed(d)}</b>staff needed now</div><div><b>${x.span}</b>employees per ${x.job.toLowerCase().replace(/^(it|qa|wfm|hr)/, (m) => m.toUpperCase())}</div></div>`;
    h += ps.map((p) => `<button class="per" ${act('page', 'person', p.id)}>${face(p)}<div><b class="nm">${esc(p.name)}</b><div class="mute sm">${roleOf(p)}</div></div><span class="num" style="color:${ink(p.skill)}">${Math.round(p.skill)}</span></button>`).join('');
    if (full) h += `<p class="mute">This department is full.</p>`;
    else {
      h += `<h3>Hire a specialist</h3>` + (Sim.candidates('staff', d).length ? '' : none) + Sim.candidates('staff', d).map((p, i) => candRow(p, i, 'hiredept', [d, 'staff'], D.ROLES.staff.hire)).join('');
      if (!head) h += `<h3>Appoint a department head</h3><p class="mute">Lifts the whole department by a quarter.</p>` + Sim.candidates('head', d).map((p, i) => candRow(p, i, 'hiredept', [d, 'head'], D.ROLES.head.hire)).join('');
    }
    return [x.name, h];
  };

  P.site = () => {
    const S = Sim.S, v = views.site || 'floors';
    let h = seg('site', v, [['floors', 'Floors'], ['up', 'Upgrades'], ['proc', 'Process']]);
    if (v === 'floors') {
      const busy = S.floors.some((f) => f.build > 0), max = Sim.opsFloors().length >= D.MAX_OPS_FLOORS, cost = Sim.floorCost();
      h += `<button class="btn hot wide" ${act('build')} ${busy || max || S.cash < cost ? 'disabled' : ''}>${max ? 'The tower is at full height' : busy ? 'A floor is under construction' : `Lease floor ${S.floors.length + 1} for ${usd(cost)}`}</button>`;
      S.floors.map((f, fi) => [f, fi]).reverse().forEach(([f, fi]) => {
        h += `<h3>Floor ${f.n}${f.kind === 'support' ? ', support services' : ''}</h3>`;
        if (f.build > 0) { h += `<p class="mute">Ready in about ${pl(Math.ceil(f.build), 'day')}.</p>`; return; }
        if (f.kind === 'support') { h += `<p class="mute">Lobby, recruitment, training rooms and your office.</p>`; return; }
        h += `<div class="sm ${f.wear > 50 ? 'bad' : 'mute'}">${f.wear < 20 ? 'Clean and well kept' : f.wear < 50 ? 'Showing wear' : 'Shabby. Facilities cannot keep up'}</div><div class="bays">` + f.pods.map((p, pi) => (p.fit
          ? `<button ${act('page', 'bay', fi, pi)}><b>Bay ${pi + 1}</b><br>${['day', 'night'].map((s) => { const t = Sim.team(p[s]); return t ? `${D.SHIFTS[s].name}: ${esc(Sim.contract(t.c).name)}` : `<span class="mute">${D.SHIFTS[s].name}: free</span>`; }).join('<br>')}</button>`
          : `<button class="raw" ${act('fit', fi, pi)} ${S.cash < Sim.podCost() ? 'disabled' : ''}><b>Bay ${pi + 1}</b><br>Fit out 12 seats<br><span class="num">${usd(Sim.podCost())}</span></button>`)).join('') + '</div>';
      });
    } else if (v === 'proc') h += processPage();
    else {
      let grp = '';
      for (const [k, u] of Object.entries(D.UPGRADES)) {
        if (u.group !== grp) { grp = u.group; h += `<h3>${grp}</h3>`; }
        const own = Sim.has(k), no = !own && Sim.upgradeBlock(k);
        h += `<button class="opt" ${act('upgrade', k)} aria-pressed="${own}" ${own || no ? 'disabled' : ''} style="${own ? 'opacity:1' : ''}"><b>${u.name}</b><span>${u.does}</span><span>${own ? 'In place' : `${usd(u.cost)}, then $${u.up} a day${no ? '. ' + no : ''}`}</span></button>`;
      }
    }
    return ['Site', h];
  };
  const LEVEL = ['', 'Broken', 'Patchy', 'Standard', 'Strong', 'Best in class'];
  function processPage() {
    const S = Sim.S, cost = Sim.costHour();
    let h = `<div class="facts"><div><b style="color:${ink(Sim.procIndex() + 10)}">${Math.round(Sim.procIndex())}</b>process score of 100</div><div><b>${cost == null ? 'None yet' : '$' + cost.toFixed(2)}</b>cost per agent hour</div><div><b style="color:${ink(S.know)}">${Math.round(S.know)}</b>site knowledge</div><div><b>${Math.round(S.ontime)}%</b>on time for work</div></div>
      <p class="mute sm">Level 3 is the industry standard. Knowledge grows when people stay, and walks out with them when they leave.</p>`;
    for (const [k, x] of Object.entries(D.PROCESSES)) {
      const lv = S.procs[k], on = S.projects.find((j) => j.k === k);
      h += `<div class="card"><b class="nm">${x.name}</b><p class="mute sm">${x.does} Run by ${D.DEPTS[x.dept].name}.</p><div class="lv"><i class="pips" style="--v:${((lv - 1) / 4 * 100).toFixed(0)}%"></i><span>${LEVEL[Math.max(1, Math.floor(lv + 0.01))]}, <b class="num">${lv.toFixed(1)}</b></span></div>`;
      if (on) h += `<p class="warn">${D.FIXES[on.how].name} under way, about ${pl(Math.max(1, Math.ceil(on.left)), 'day')} left.</p>${bar((1 - on.left / on.days) * 100, 'var(--deep2)')}`;
      else if (lv >= 5) h += `<p class="good">Nothing left to improve.</p>`;
      else {
        const no = Object.keys(D.FIXES).map((f) => Sim.fixBlock(k, f)), all = no[0] && no.every((n) => n === no[0]) ? no[0] : null;
        h += `<div class="bids">${Object.entries(D.FIXES).map(([f, y], i) => `<button ${act('fix', k, f)} ${no[i] ? 'disabled' : ''}><b>${y.name}</b><span class="num">${usd(y.cost)}</span><br>${pl(y.days, 'day')}, +${y.gain}</button>`).join('')}</div>${all ? `<p class="mute sm" style="margin-top:6px">${all}.</p>` : ''}`;
      }
      h += '</div>';
    }
    return h + `<h3>Ways to improve</h3>` + Object.values(D.FIXES).map((y) => `<p style="margin:8px 0"><b>${y.name}.</b> ${y.does}</p>`).join('');
  }

  /* ---------- career, world and saves ---------- */
  const fmtG = (f, v) => (v == null ? 'No data' : f === 'usd' ? (Math.abs(v) < 100 && v % 1 ? '$' + v.toFixed(2) : usd(v)) : Math.round(v) + (f === 'pct' ? '%' : ''));
  const aim = (g) => (g.low && !g.t ? 'Goal: ' : g.low ? 'At most ' : g.fmt === 'num' && g.t === 0 ? '' : 'At least ') + fmtG(g.fmt, g.t);
  const goalRow = (g) => {
    const f = g.v == null ? 0 : g.low ? (g.v <= g.t ? 100 : g.t / g.v * 100) : g.t > 0 ? g.v / g.t * 100 : g.ok ? 100 : 0;
    return `<div style="margin:11px 0"><div class="kv" style="border:0;padding:0 0 3px"><span>${g.name}</span><span class="num ${g.ok ? 'good' : ''}">${fmtG(g.fmt, g.v)}</span></div>${bar(Math.max(0, Math.min(100, f)), g.ok ? '#2c9a6c' : '#d99a1c')}<div class="mute sm">${g.ok ? 'Met. ' : ''}${aim(g)}</div></div>`;
  };
  P.career = () => {
    const C = Sim.S.career; if (!C) return P.goals();
    const H = Campaign.head(), gs = Campaign.goals(), story = C.kind === 'story', x = story ? Campaign.STORY.chapters[C.chap] : Campaign.MISSIONS[C.id];
    let h = x ? `<p>${x.text}</p>` : '';
    if (C.done) h += `<div class="note go"><b>${story ? 'You run the region.' : `Mission complete, ${pl(C.stars, 'star')} of 3.`}</b> You can keep managing this site for as long as you like.</div>`;
    else {
      h += `<div class="facts"><div><b class="${H.days < 7 ? 'bad' : ''}">${pl(Math.max(0, H.days), 'day')}</b>until the deadline</div><div><b>${H.met} of ${H.total}</b>goals met</div></div>`;
      h += `<h3>Goals</h3><p class="mute sm">All of them must be met at the same time.</p>${gs.map(goalRow).join('')}`;
    }
    if (story) {
      h += `<h3>Board confidence: ${Campaign.level(C.stand).toLowerCase()}</h3>${bar(C.stand)}<p class="mute sm">${Math.round(C.stand)} of 100. ${C.done ? '' : `At zero you are fired. Next review in ${pl(Math.max(0, C.next - Sim.S.day), 'day')}.`}</p>`;
      if (Campaign.siteCards().length > 1) h += `<h3>Your sites</h3><p class="mute sm">Site managers run the ones you are not in. You can move between them at any time.</p>` + Campaign.siteCards().map(siteCard).join('');
    }
    if (C.revs.length) h += `<h3>Board reviews</h3>` + [...C.revs].reverse().slice(0, 4).map((r) => `<div class="card"><div class="kv" style="border:0;padding:0"><b>Day ${r.d}</b><span class="num ${r.delta < 0 ? 'bad' : 'good'}">${r.delta > 0 ? '+' : ''}${Math.round(r.delta)} confidence</span></div>${r.rows.map((w) => { const G = Campaign.G[w.g]; return `<div class="kv"><span>${G.name}</span><span class="${w.ok ? 'good' : 'bad'}">${fmtG(G.fmt, w.v)}, target ${fmtG(G.fmt, w.t)}</span></div>`; }).join('')}</div>`).join('');
    return [H.title, h];
  };
  const siteCard = (c) => `<div class="card"><div class="top">${c.i == null ? face({ look: 7, role: 'you' }) : face({ look: c.dep.look, role: 'som', name: c.dep.name })}<div><b>${esc(c.site)}</b><div class="mute sm">${c.i == null ? 'You are here' : `${esc(c.dep.name)}, site manager, skill ${Math.round(c.dep.skill)}`}</div></div></div>
    <div class="facts"><div><b>${c.hc}</b>staff</div><div><b>${c.sla == null ? 'None yet' : Math.round(c.sla) + '%'}</b>SLA clauses met</div><div><b class="${c.profit < 0 ? 'bad' : ''}">${c.profit == null ? 'None yet' : usd(c.profit)}</b>profit a day</div><div><b class="${c.cash < 0 ? 'bad' : ''}">${short(c.cash)}</b>cash</div></div>
    ${c.i == null ? '' : `${chips(c.dep)}<button class="btn alt wide" ${act('site', c.i)}>Run this site yourself</button>`}</div>`;
  P.world = () => {
    const S = Sim.S, w = S.world, c = D.CLIMATE[w.clim], n = D.CLIMATE[w.next], last = { wait: 'Watching you.', undercut: 'Offering clients lower prices.', pay: 'Raised its starting pay.', poach: 'Calling your best people.' }[w.last];
    let h = `<h3>Season now</h3><div class="note ${w.clim === 'steady' ? 'go' : ''}"><b>${c.name}.</b> ${c.does}</div>`;
    h += n ? `<h3>Outlook</h3><div class="note"><b>${n.name}</b> in ${pl(Math.max(1, w.until - S.day), 'day')}. ${n.does}</div>` : `<p class="mute sm">You hear about the next season five days before it starts.</p>`;
    h += `<h3>The competition</h3><div class="kv"><b>${w.rival}</b><span class="mute">${last || ''}</span></div>${w.under > S.day ? `<p class="mute sm">Your bids are 8 points less likely to win for ${pl(w.under - S.day, 'more day')}.</p>` : ''}`;
    h += `<h3>News from the floor</h3>` + (S.feed.length ? S.feed.map((f) => `<${f.id && S.staff[f.id] ? `button ${act('page', 'person', f.id)}` : 'div'} class="feed ${f.tone || ''}"><span>${esc(f.text)}</span><small>Day ${f.d}</small></${f.id && S.staff[f.id] ? 'button' : 'div'}>`).join('') : '<p class="mute">Nothing yet. People start to act on their own once the site is running.</p>');
    return ['Season and news', h];
  };
  const slotText = (m) => m.damaged ? '<b>Damaged save</b><small>It cannot be opened, only deleted.</small>' : `<b>${esc(m.site)}, day ${m.day}</b><small>${m.label ? esc(m.label) + '. ' : ''}${short(m.cash)}, ${m.hc} staff</small>`;
  P.saves = () => {
    const mode = Sim.S.mode || 'free', cur = Main.slot;
    return ['Saved games', `<p class="mute">${MODE[mode]} has 10 slots. This game saves itself to slot ${cur + 1}. Copy it to another slot to keep a point you can return to.</p>` + Saves.list(mode).map((m, i) => `<div class="slot"><span class="num">${i + 1}</span><div>${m ? slotText(m) : '<b class="mute">Empty</b>'}</div>${i === cur ? '<span class="mute sm">Playing now</span>' : m ? `<button class="btn risk" ${act('arm', 'copy:' + i)}>${armed === 'copy:' + i ? 'Tap to replace' : 'Replace'}</button>` : `<button class="btn alt" ${act('copy', i)}>Copy here</button>`}</div>`).join('')];
  };
  P.bay = (fi, pi) => {
    const f = Sim.S.floors[fi], p = f?.pods?.[pi];
    if (!p) return ['Bay', ''];
    if (!p.fit) return [`Floor ${f.n}, bay ${+pi + 1}`, `<p>An empty bay. Fit it out with 12 desks, headsets and PCs. With seat sharing on, a day team and a night team can both use it.</p><button class="btn hot wide" ${act('fit', fi, pi)} ${Sim.S.cash < Sim.podCost() ? 'disabled' : ''}>Fit out for ${usd(Sim.podCost())}</button>`];
    let h = '';
    for (const s of ['day', 'night']) {
      const t = Sim.team(p[s]);
      h += `<h3>${D.SHIFTS[s].name} shift, ${D.SHIFTS[s].label}</h3>`;
      if (!t) { h += `<p class="mute">Free. Win a client that needs a ${s} team.</p>`; continue; }
      const c = Sim.contract(t.c), ag = Sim.agentsOf(t.id), sup = Sim.S.staff[t.sup], mo = ag.reduce((a, x) => a + x.morale, 0) / (ag.length || 1), sk = ag.reduce((a, x) => a + x.skill, 0) / (ag.length || 1);
      h += `<button class="node" ${act('page', 'client', c.id)}>${mark(c)}<div><b>${esc(c.name)}</b><small>${pl(ag.filter((x) => x.st === 'active').length, 'agent')} ready, ${ag.filter((x) => x.st === 'training').length} in training</small></div></button><ul class="tree">${sup ? node(sup, 'Supervisor') : gap('sup:' + t.id, 'Supervisor')}</li></ul>`;
      if (ag.length) h += statRow('Average skill', sk) + statRow('Average morale', mo);
    }
    return [`Floor ${f.n}, bay ${+pi + 1}`, h];
  };

  const BOOK = { revenue: 'Client billing', grants: 'Head office grants', loan: 'Loans', wages: 'Wages', benefits: 'Benefits and bonuses', engage: 'Engagement activities', hiring: 'Hiring and severance', rent: 'Rent and power', upkeep: 'Upgrades running cost', capex: 'Construction and equipment', events: 'Incidents', penalties: 'Client penalties', interest: 'Loan interest' };
  P.money = () => {
    const S = Sim.S, cap = Sim.loanCap(), hist = S.history.slice(-30);
    let h = `<div class="facts"><div><b class="${S.cash < 0 ? 'bad' : ''}">${short(S.cash)}</b>cash</div><div><b>${usd(S.loan)}</b>borrowed</div><div><b>${usd(cap)}</b>credit limit</div></div>`;
    if (S.red) h += `<div class="note bad">In the red for ${pl(S.red, 'day')}. The board steps in after 12.</div>`;
    h += `<div class="pair"><button class="btn alt" ${act('borrow', 10000)} ${S.loan + 10000 > cap ? 'disabled' : ''}>Borrow $10,000</button><button class="btn alt" ${act('repay', 10000)} ${!S.loan || S.cash < Math.min(S.loan, 10000) ? 'disabled' : ''}>Repay ${usd(Math.min(S.loan || 10000, 10000))}</button></div>`;
    h += `<h3>Operating profit by day</h3>` + (hist.length > 1 ? profitChart(hist) : '<p class="mute">The chart starts after two full days.</p>');
    h += `<h3>Yesterday</h3>`;
    const rows = Object.keys(BOOK).filter((k) => Math.round(S.last[k] || 0));
    h += rows.length ? rows.map((k) => `<div class="kv"><span>${BOOK[k]}</span><span class="num ${S.last[k] < 0 ? '' : 'good'}">${usd(S.last[k])}</span></div>`).join('') + `<div class="kv total"><span>Change in cash</span><span class="num">${usd(rows.reduce((a, k) => a + S.last[k], 0))}</span></div>` : '<p class="mute">No entries yet.</p>';
    h += `<h3>Site journal</h3>` + S.log.slice(0, 25).map((l) => `<div class="kv"><span class="${l.tone}">${esc(l.text)}</span><span class="mute sm" style="flex:none;margin-left:12px">Day ${l.d}</span></div>`).join('');
    return ['Money', h];
  };
  function profitChart(hist) {
    const v = hist.map((d) => d.rev - d.cost), hi = Math.max(0, ...v), lo = Math.min(0, ...v), span = hi - lo || 1, W = 360, H = 118, y = (n) => 14 + ((hi - n) / span) * H, bw = (W - 4) / v.length;
    return `<svg class="chart" viewBox="0 0 ${W} 150" role="img" aria-label="Daily operating profit, last ${v.length} days. Latest ${usd(v.at(-1))}, best ${usd(hi)}, worst ${usd(lo)}.">${v.map((n, i) => `<rect x="${(2 + i * bw).toFixed(1)}" y="${Math.min(y(n), y(0)).toFixed(1)}" width="${Math.max(2, bw - 2).toFixed(1)}" height="${Math.max(1, Math.abs(y(n) - y(0))).toFixed(1)}" rx="1.5" fill="${n < 0 ? '#c4402f' : '#0b5560'}" stroke="none"/>`).join('')}<path d="M0 ${y(0)}H${W}" stroke="#54686d" stroke-width="1"/><text x="0" y="11">${hi ? 'Best ' + usd(hi) : ''}</text><text x="0" y="148">Day ${hist[0].d}</text><text x="${W}" y="148" text-anchor="end">Day ${hist.at(-1).d}: ${usd(v.at(-1))}</text></svg>`;
  }
  P.goals = () => {
    const S = Sim.S, nx = Sim.nextGoal();
    return ['Goals from head office', D.GOALS.map((x) => `<div class="card"><div class="top"><div><b class="${S.goals.includes(x.id) ? 'mute' : ''}">${x.t}</b><div class="sm mute">${S.goals.includes(x.id) ? 'Done' : x === nx ? x.how : ''}</div></div><span class="num ${S.goals.includes(x.id) ? 'mute' : 'good'}" style="font-size:19px">${usd(x.r)}</span></div></div>`).join('')];
  };
  P.help = () => ['Help and settings', `<h3>How the business works</h3>
    <p>Clients pay for every hour a trained agent spends on their phones. You pay for people, seats and support. Every client signs its own service agreement and checks it each week. Each missed clause costs you part of the bill. Miss them badly and the client leaves.</p>
    <h3>Keeping people</h3>
    <p>Market pay and living costs rise every week. Fall behind and applicants say no, then your best agents leave. Raise pay, add benefits or run activities under People.</p>
    <h3>People have minds of their own</h3>
    <p>Everyone has a strength, a weakness and some trust in you. They coach, complain, bring friends or ask for a raise depending on how they feel. Tap the clock to see what they did, the season and what the rival site is up to.</p>
    <h3>Your first two weeks</h3>
    <p>1. Win the first request under Clients.<br>2. Fill the leadership gaps under People.<br>3. Let recruiters and trainers bring in 12 agents.<br>4. Add QA, workforce management and IT under Support.<br>5. Bid for the next client only when you have a free bay.</p>
    <h3>Reading the office</h3>
    <p>The dot over a leader shows the job: red for supervisor, yellow for subject matter expert, teal for assistant manager, blue for account manager, purple for senior operations manager. Tap anyone to see how they are doing. A red bubble means someone is close to quitting.</p>
    <h3>Settings</h3>
    <button class="opt" ${act('sound')} aria-pressed="${!Sim.S.muted}"><b>Sound: ${Sim.S.muted ? 'off' : 'on'}</b><span>Ringing phones and alerts</span></button>
    <button class="opt" ${act('me')}><b>Your character: ${Sim.S.me === 'm' ? 'man' : 'woman'}</b><span>Tap to change</span></button>
    <p class="mute sm" style="margin-top:12px">The game saves itself on this device every day.${Main.saveOk === false ? ' <b class="bad">The last save failed. Storage may be full, so delete an old slot.</b>' : ''}</p>
    <button class="btn alt wide" ${act('page', 'saves')}>Saved games</button><button class="btn alt wide" ${act('menu')}>Save and go to the main menu</button>`];

  /* ---------- sheet mechanics ---------- */
  function draw() {
    const top = stack.at(-1), sh = $('sheet');
    for (const b of $('tabs').children) b.setAttribute('aria-current', !!top && b.dataset.a === stack[0].p);
    if (!top) { sh.hidden = true; return; }
    const [t, h] = P[top.p](...top.a), bd = $('body'), f = document.activeElement, fk = bd.contains(f) ? f.outerHTML.match(/data-act="[^>]*?"(?= |>)/)?.[0] && [f.dataset.act, f.dataset.a, f.dataset.b, f.dataset.c].join() : null;
    sh.hidden = false; $('sheet-t').textContent = t; sh.querySelector('.back').hidden = stack.length < 2;
    const y = top.y || 0; bd.innerHTML = h; bd.scrollTop = y;
    if (fk) [...bd.querySelectorAll('[data-act]')].find((e) => [e.dataset.act, e.dataset.a, e.dataset.b, e.dataset.c].join() === fk)?.focus({ preventScroll: true });
  }
  const keep = () => { if (stack.length) stack.at(-1).y = $('body').scrollTop; };
  function open(p, ...a) { stack.length = 0; stack.push({ p, a }); armed = null; draw(); $('sheet-t').focus({ preventScroll: true }); }
  function page(p, ...a) { keep(); stack.push({ p, a }); armed = null; draw(); $('sheet-t').focus({ preventScroll: true }); }
  function close() { stack.length = 0; armed = null; draw(); }
  function back() { if (!$('modal').hidden && bankMode) { home(); return true; } if (!stack.length) return false; stack.pop(); armed = null; draw(); return true; }
  function refresh() { if (stack.length && !down) { keep(); draw(); } }

  const A = {
    open: (a) => (stack.length === 1 && stack[0].p === a ? close() : open(a)), page: (p, a, b) => page(p, a, b), close, back,
    view: (p, v) => { views[p] = v; stack.at(-1).y = 0; $('body').scrollTop = 0; },
    bid: (id, b) => { if (Sim.bid(+id, +b)) Sound.play('tap'); }, offer: (id, y) => Sim.answerOffer(+id, y === '1'),
    fill: () => { const n = Sim.fillAllLeads(); if (!n) toast('Nobody could be hired. Check cash, or try again tomorrow.', 'bad'); },
    promote: (k, id) => { if (Sim.promote(k, +id)) { Sound.play('win'); stack.pop(); } },
    hire: (k, i) => { const s = Sim.slots().find((x) => x.key === k); if (s && Sim.hireLead(k, Sim.candidates(s.role)[+i])) stack.pop(); },
    hiredept: (d, r, i) => Sim.hireDept(d, Sim.candidates(r, d)[+i]),
    policy: (k, i) => { Sim.S.policy[k] = +i; if (k === 'share') Sim.placeTeams(); }, auto: () => { Sim.S.policy.auto = !Sim.S.policy.auto; },
    pay: (g, d) => { Sim.setPay(g, +d); }, prem: (id, d) => { const c = Sim.contract(+id); if (c) c.prem = Sim.clamp(c.prem + +d, 0, 10); },
    benefit: (k) => { Sim.S.ben[k] = !Sim.S.ben[k]; }, autoact: () => { Sim.S.autoAct = !Sim.S.autoAct; }, activity: (k) => { if (Sim.runActivity(k)) Sound.play('win'); }, soften: (id) => Sim.soften(+id),
    me: () => { Sim.S.me = Sim.S.me === 'm' ? 'f' : 'm'; },
    build: () => { if (Sim.buildFloor()) { close(); View.focus(Sim.S.floors.length - 1); Sound.play('win'); } },
    fit: (f, p) => { if (Sim.fitPod(+f, +p)) { Sound.play('win'); View.focus(+f); } },
    upgrade: (u) => { if (Sim.buyUpgrade(u)) Sound.play('win'); },
    borrow: (n) => Sim.borrow(+n), repay: (n) => Sim.repay(+n),
    sound: () => { Sim.S.muted = !Sim.S.muted; },
    arm: (k) => {
      if (armed !== k) { armed = k; if (bankMode) bank(bankMode); return; }
      armed = null; const [w, id] = k.split(':');
      if (w === 'fire') { Sim.dismiss(+id); stack.pop(); } if (w === 'end') { Sim.release(+id); stack.pop(); }
      if (w === 'copy') copy(id);
      if (w === 'del') { Saves.clear(bankMode, +id); bank(bankMode); }
    },
    floor: (i) => { close(); View.focus(+i); }, speed: (s) => Main.setSpeed(+s),
    event: (i) => { Sim.answerEvent(+i); shut(); Sound.play('tap'); next(); },
    ack: () => { Campaign.ack(); shut(); Sound.play('tap'); next(); },
    fix: (k, how) => { if (Sim.startFix(k, how)) Sound.play('win'); },
    site: (i) => { close(); Main.switchSite(+i); },
    copy: (i) => copy(i), menu: () => { close(); Main.title(); },
    home, bank: (m) => { armed = null; bank(m); }, load: (m, i) => { Main.load(m, +i); },
    start: (m, id) => { const site = $('in-site')?.value.trim() || '', name = $('in-name')?.value.trim() || ''; if (Main.begin(m, id || null, site, name) === false) bank(m); },
  };
  function copy(i) { if (Main.copyTo(+i)) toast(`Copied to slot ${+i + 1}.`, 'good'); }
  document.addEventListener('pointerdown', () => { down = true; }, true);
  for (const e of ['pointerup', 'pointercancel']) document.addEventListener(e, () => setTimeout(() => { down = false; }, 60), true);
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    Sound.unlock(); keep();
    A[b.dataset.act](b.dataset.a, b.dataset.b, b.dataset.c);
    if (Sim.S && View.playing) { View.sync(); hud(); if (stack.length) draw(); }
  });
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') { if (e.key === 'Enter') $('modal').querySelector('[data-act=start]')?.click(); return; }
    if (e.key === 'Escape') back(); if (e.key === ' ' && e.target === document.body) Main.toggle();
  });

  /* ---------- heads-up display ---------- */
  function badges() {
    const S = Sim.S;
    return {
      clients: S.contracts.filter((c) => c.offer).length + S.leads.filter((l) => !l.bid && Sim.winChance(l, 1) > 0).length,
      people: Sim.vacantLeads().length + (S.pay.agent < S.mkt.wage * 0.95 ? 1 : 0),
      depts: Object.keys(D.DEPTS).filter((d) => Sim.deptStaff(d).length < Sim.deptNeed(d)).length,
      site: S.teams.filter((t) => t.fi == null).length,
      money: S.red ? 1 : 0,
    };
  }
  let liftKey = '';
  function hud() {
    const S = Sim.S, last = S.history.at(-1);
    $('h-cash').textContent = short(S.cash); $('h-cash').className = S.cash < 0 ? 'neg' : '';
    const net = last ? last.rev - last.cost : 0; $('h-net').textContent = last ? `${net < 0 ? '' : '+'}${usd(net)} yesterday` : S.site; $('h-net').className = net < 0 ? 'neg' : '';
    $('h-hc').textContent = Sim.headcount(); $('h-rep').textContent = Math.round(S.rep);
    $('h-time').textContent = hour(S.hour); $('h-day').innerHTML = `Day ${S.day}<i>${D.CLIMATE[S.world.clim].name}</i>`;
    const b = badges();
    for (const t of $('tabs').children) { const n = b[t.dataset.a], e = t.querySelector('.badge'); e.hidden = !n; e.textContent = n; }
    if (S.career) careerCard(S.career); else {
    const g = Sim.nextGoal(), how = g && (g.id === 'win1' && S.leads.some((l) => l.bid) ? 'Proposal sent. The answer comes tomorrow, so speed time up.' : g.how); $('goal').hidden = !g || !!stack.length; $('goal').dataset.a = 'goals';
    if (g) $('goal').innerHTML = `<b>${g.t}</b><span>${how}</span><i>${usd(g.r)}</i>`;
    }
    const k = S.floors.map((f) => (f.build > 0 ? 'b' : 'o')).join('') + View.currentFloor();
    if (k !== liftKey) { liftKey = k; $('lift').innerHTML = S.floors.map((f, i) => `<button ${act('floor', i)} aria-label="Go to floor ${f.n}" class="${f.build > 0 ? 'busy' : ''}" aria-current="${i === View.currentFloor()}">${f.n}</button>`).join(''); const cur = $('lift').querySelector('[aria-current=true]'); if (cur) $('lift').scrollTop = cur.offsetTop - 100; }
  }
  function careerCard(C) {
    const H = Campaign.head(), b = $('goal'); b.hidden = !!stack.length; b.dataset.a = 'career';
    b.innerHTML = `<b>${H.title}</b><span>${C.done ? 'Complete. Keep going if you like.' : `${H.met} of ${H.total} goals met, ${pl(Math.max(0, H.days), 'day')} left`}</span><i class="${C.kind === 'story' && C.stand < 35 ? 'bad' : ''}">${C.kind === 'story' ? `<small>Board</small>${Math.round(C.stand)}` : ''}</i>`;
  }
  function speedUI(s) {
    $('speed').innerHTML = [[0, '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>', 'Pause'], [1, '1×', 'Normal speed'], [3, '3×', 'Fast'], [8, '8×', 'Fastest']].map(([v, t, l]) => `<button ${act('speed', v)} aria-label="${l}" aria-pressed="${v === s}">${t}</button>`).join('');
  }
  function toast(text, cls = '', go) {
    const b = document.createElement(go ? 'button' : 'div'); b.className = 'toast ' + cls; b.textContent = text;
    if (go) { b.dataset.act = 'open'; b.dataset.a = go; }
    const box = $('toasts'); box.append(b); while (box.children.length > 2) box.firstChild.remove(); setTimeout(() => b.remove(), 4600);
  }

  /* ---------- dialogs ---------- */
  /* everything behind an open dialog is out of reach for keyboard and screen readers */
  const block = (on) => { for (const i of ['hud', 'tabs', 'lift', 'goal', 'sheet', 'stage']) $(i).inert = on; };
  const shut = () => { $('modal').hidden = true; bankMode = null; block(false); };
  function modal(html, cls = '') { const m = $('modal'); m.className = cls; m.innerHTML = `<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-t">${html}</div>`; m.hidden = false; block(true); m.querySelector('h2').focus({ preventScroll: true }); }
  function effects(fx, who) {
    const out = [], c = Sim.fxCash(fx), s = (n) => (n > 0 ? '+' : '') + n;
    if (c) out.push(`Costs ${usd(-c)}`);
    if (fx.eng) out.push(`engagement ${s(fx.eng)}`); if (fx.mkt) out.push(`market pay up ${Math.round(fx.mkt * 100)}%`); if (fx.col) out.push(`cost of living up ${Math.round(fx.col * 100)}%`);
    if (fx.morale) out.push(`morale ${s(fx.morale)}`); if (fx.rel) out.push(`client relations ${s(fx.rel)}`); if (fx.rep) out.push(`reputation ${s(fx.rep)}`);
    if (fx.absent) out.push(`${Math.round(fx.absent * 100)}% more absences tomorrow`); if (fx.outage) out.push(`phones down ${pl(fx.outage, 'hour')}`);
    if (fx.quit) out.push('some agents leave'); if (fx.skill) out.push(who ? `skill +${fx.skill}` : 'agents learn from it'); if (fx.wear) out.push(fx.wear < 0 ? 'cleaner floors' : 'more wear on the floors');
    if (who) {
      const n = who.name.split(' ')[0];
      if (fx.raise) out.push(`${usd(Sim.payOf(who) * fx.raise)} more a day in pay`);
      if (fx.leave) out.push(`${n} leaves`); if (fx.stay) out.push(`${pct(fx.stay)} chance ${n} stays`);
      if (fx.trust) out.push(`trust ${s(fx.trust)}`); if (fx.mor) out.push(`their morale ${s(fx.mor)}`);
      if (fx.other) out.push(`trust of the other person ${s(fx.other)}`); if (fx.team) out.push(`team morale ${s(fx.team)}`);
      if (fx.away) out.push(`away ${pl(fx.away, 'day')}`); if (fx.dev) out.push('on a development plan');
      if (fx.proc) out.push(`weakest process up ${fx.proc} of a level`);
    }
    const t = out.join(', ') || 'No cost, no effect'; return t[0].toUpperCase() + t.slice(1);
  }
  function event(e) {
    const p = e.who, tags = p ? `<div class="top" style="margin-bottom:10px">${face(p)}<div><b>${roleOf(p)}</b><div class="mute sm">Skill ${Math.round(p.skill)}, morale ${Math.round(p.morale)}, trust ${Math.round(p.trust)}</div>${chips(p)}</div></div>` : '';
    modal(`<h2 id="dlg-t" tabindex="-1">${esc(e.title)}</h2>${tags}<p>${esc(e.text)}</p>${e.opts.map((o, i) => `<button class="opt" ${act('event', i)}><b>${esc(o.t)}</b><span>${effects(o.fx, p)}</span></button>`).join('')}`);
  }
  function card(c) { modal(`<h2 id="dlg-t" tabindex="-1" class="${c.tone || ''}">${esc(c.title)}</h2>${String(c.text).split('\n').map((t) => `<p>${esc(t)}</p>`).join('')}<button class="btn hot wide" ${act('ack')}>${esc(c.btn || 'Continue')}</button>`); }
  /* one dialog at a time: incidents first, then letters from the board */
  function next() {
    const S = Sim.S; if (!S || !View.playing || S.over || !$('modal').hidden) return;
    const e = S.event && Sim.currentEvent(), c = S.career?.inbox[0];
    if (e) event(e); else if (c) card(c);
  }
  const ENDS = {
    cash: ['The board has closed the site', 'Twelve days in the red was enough.'],
    fired: ['You have been let go', 'The board lost confidence in you. Security has your badge and a box for your desk.'],
    deadline: ['Time ran out', 'The deadline passed before every goal was met, and head office has ended your contract.'],
    accounts: ['The accounts are gone', 'Too many clients walked away. There is no site left to save.'],
  };
  function over() {
    const S = Sim.S, [t, why] = ENDS[S.ended] || ENDS.cash;
    modal(`<h2 id="dlg-t" tabindex="-1">${t}</h2><p>${why} You ran ${esc(S.site)} for ${pl(S.day, 'day')} and employed ${pl(Sim.headcount(), 'person').replace('persons', 'people')} at the end.</p><p class="mute sm" style="margin-top:8px">The running slot has been cleared. Copies you made in other slots are still there.</p><button class="btn hot wide" ${act('menu0')}>Back to the main menu</button>`);
  }
  A.menu0 = () => Main.title();
  const MODES = [['free', 'Open one floor and build your own tower at your own pace.'], ['story', 'A new director, a new site and two accounts. Rise to regional director or get fired.'], ['mission', 'Save a failing site, fix its processes or stop people from leaving.']];
  function home() {
    $('toasts').innerHTML = '';
    const L = Saves.last();
    modal(`<h2 id="dlg-t" tabindex="-1">Site Director</h2><p>Run a call center. Win clients, hire the people, keep the lines answered.</p>
      ${L ? `<button class="btn hot wide" ${act('load', L.mode, L.i)}>Continue ${esc(L.meta.site)}, day ${L.meta.day}<small>${MODE[L.mode]}${L.meta.label ? ', ' + esc(L.meta.label) : ''}</small></button>` : ''}
      ${MODES.map(([k, d]) => { const n = Saves.list(k).filter(Boolean).length; return `<button class="opt" ${act('bank', k)}><b>${MODE[k]}</b><span>${d}</span>${n ? `<span>${n} of 10 slots used</span>` : ''}</button>`; }).join('')}`, 'intro');
  }
  const stars = (n) => `<span class="stars" role="img" aria-label="${n} of 3 stars">${[0, 1, 2].map((i) => `<svg viewBox="0 0 24 24" class="${i < n ? 'on' : ''}"><path d="M12 3l2.7 5.8 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3.1 1.2-6.2L3 9.6l6.3-.8z"/></svg>`).join('')}</span>`;
  function bank(m) {
    const list = Saves.list(m), full = Saves.free(m) < 0, y = $('modal').querySelector('.dialog')?.scrollTop || 0, same = bankMode === m;
    const names = `<label for="in-site">Site name</label><input id="in-site" maxlength="18" value="${esc($('in-site')?.value ?? 'Harbor One')}" autocomplete="off"><label for="in-name">Your name</label><input id="in-name" maxlength="22" placeholder="Director" value="${esc($('in-name')?.value ?? '')}" autocomplete="off">`;
    let h = `<div class="head"><button class="icon back" ${act('home')} aria-label="Back to the main menu"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><h2 id="dlg-t" tabindex="-1">${MODE[m]}</h2></div>`;
    if (full) h += `<div class="note">All 10 slots are full. Delete one below to start a new game.</div>`;
    if (m === 'mission') h += names + '<div style="height:14px"></div>' + Object.entries(Campaign.MISSIONS).map(([k, x]) => { const best = Saves.record(k); return `<div class="card"><div class="top"><div><b>${x.name}</b><div class="mute sm">${x.text} You have ${x.days} days.</div></div>${stars(best?.stars || 0)}</div>${best ? `<p class="mute sm">Best: finished on day ${best.day}.</p>` : ''}<button class="btn hot wide" ${act('start', 'mission', k)} ${full ? 'disabled' : ''}>Take the job</button></div>`; }).join('');
    else h += (m === 'story' ? `<p>${Campaign.STORY.text}</p>` : '<p>No deadlines and no board reviews. Head office pays a grant for each goal you reach.</p>') + names + `<button class="btn hot wide" ${act('start', m)} ${full ? 'disabled' : ''}>${m === 'story' ? 'Start the story' : 'Open the site'}</button>`;
    h += `<h3>Saved games, ${list.filter(Boolean).length} of 10</h3>` + list.map((s, i) => (s ? `<div class="slot"><span class="num">${i + 1}</span><button class="go" ${s.damaged ? 'disabled' : ''} ${act('load', m, i)} aria-label="Load slot ${i + 1}: ${esc(s.site)}, day ${s.day}">${slotText(s)}</button><button class="btn risk" ${act('arm', 'del:' + i)} aria-label="Delete slot ${i + 1}">${armed === 'del:' + i ? 'Sure?' : 'Delete'}</button></div>` : `<div class="slot"><span class="num">${i + 1}</span><div class="mute">Empty</div></div>`)).join('');
    modal(h, 'intro bank'); bankMode = m; if (same) { $('modal').querySelector('.dialog').scrollTop = y; if (armed) $('modal').querySelector(`[data-a="${armed}"]`)?.focus({ preventScroll: true }); }
  }
  function shell(on) { for (const i of ['hud', 'tabs', 'lift']) $(i).hidden = !on; if (!on) $('goal').hidden = true; }
  $('tabs').innerHTML = TABS.map(([k, t]) => `<button ${act('open', k)}><svg viewBox="0 0 24 24">${ICON[k]}</svg>${t}<span class="badge" hidden></span></button>`).join('');
  return { open, page, close, back, refresh, hud, toast, event, next, over, home, bank, shell, speedUI, get isOpen() { return stack.length > 0; }, closeModal: shut, get modalOpen() { return !$('modal').hidden; } };
})();
