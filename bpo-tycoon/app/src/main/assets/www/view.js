/* Animated building on one canvas. People, furniture, floors and the city are pre-rendered 3D sprites from art/. */
const View = (() => {
  const HW = 24, HH = 12, GX = 14, GY = 13, WALL = 64, FH = 418, SLAB = 13;
  const cv = document.getElementById('stage'), g = cv.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let dpr = 1, W = 0, H = 0, now = 0, speed = 1, onPick = () => {}, onFloor = () => {};
  const cam = { x: 0, y: 0, z: 0.6, ty: null, vy: 0, vx: 0 };
  const actors = new Map();
  const iso = (x, y) => [(x - y) * HW, (x + y) * HH];
  const floorY = (i) => -i * FH;
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const css = (c) => `rgb(${c})`;
  const shade = (h, k) => css(mix(hex(h), k < 0 ? [18, 24, 38] : [255, 255, 255], Math.abs(k)));

  /* ---------- drawing primitives ---------- */
  function poly(c, pts, fill, stroke) {
    c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.stroke(); }
  }
  const pt = (x, y, z = 0) => { const p = iso(x, y); return [p[0], p[1] - z]; };
  const rrect = (c, x, y, w, h, r, f) => { c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = f; c.fill(); };
  const dot = (c, x, y, r, f) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = f; c.fill(); };

  /* ---------- pre-rendered art ---------- */
  const pics = new Map();
  /* returns null until the file has loaded, so callers simply skip a frame */
  function pic(name) {
    let i = pics.get(name);
    if (!i) { i = new Image(); i.decoding = 'async'; i.src = `art/${name}.webp`; pics.set(name, i); }
    return i.complete && i.naturalWidth ? i : null;
  }
  function blit(c, name, [sx, sy, w, h, ox, oy], q, x, y, flip) {
    const i = pic(name); if (!i) return;
    if (flip) { c.scale(-1, 1); c.drawImage(i, sx, sy, w, h, -x - ox / q, y - oy / q, w / q, h / q); c.scale(-1, 1); }
    else c.drawImage(i, sx, sy, w, h, x - ox / q, y - oy / q, w / q, h / q);
  }
  const prop = (k, x, y) => { const p = ART.props[k]; if (p) blit(g, p[0] ? 'big' : 'props', p.slice(2), p[1], x, y); };
  const MARK = { sup: '#ff5a43', sme: '#ffc93c', am: '#28c2c9', mgr: '#5b9bff', som: '#b98cff' };
  /* which model plays this person: fixed by their job, name and look, so they never change */
  function model(p, kind) {
    const pool = ART.cast[kind] || ART.cast.agent;
    const f = kind === 'you' ? Sim.S?.me !== 'm' : p.name ? D.FEMALE.has(p.name.split(' ')[0]) : p.look % 2;
    const list = pool[f ? 'f' : 'm'];
    return list[(p.look ?? 0) % list.length];
  }
  const jobKind = (p) => (p.role === 'staff' || p.role === 'head' ? { sec: 'guard', trn: 'trn', fac: 'fac' }[p.dept] || 'staff' : p.role);

  const sorted = (a) => a.sort((p, q) => p.d - q.d);
  const item = (k, x, y, o) => ({ d: x + y, k, x, y, o });

  /* ---------- floor plans ---------- */
  const SROOMS = {
    dir: { x: 0, y: 0, w: 4, h: 4, name: 'Your office' }, hr: { x: 5, y: 0, w: 3, h: 4 }, fin: { x: 8, y: 0, w: 3, h: 4 }, cs: { x: 11, y: 0, w: 3, h: 4 },
    qa: { x: 0, y: 5, w: 4, h: 3 }, wfm: { x: 5, y: 5, w: 3, h: 3 }, it: { x: 8, y: 5, w: 3, h: 3 }, fac: { x: 11, y: 5, w: 3, h: 3 },
    sec: { x: 0, y: 9, w: 4, h: 4 }, rec: { x: 5, y: 9, w: 3, h: 4 }, trn: { x: 8, y: 9, w: 6, h: 4 },
  };
  const chairRow = (r) => (r.y === 5 ? 5 : r.y + 1);
  /* desks leave the door column free so every chair can be walked to */
  const deskXs = (r) => (r.x === 0 ? [0, 1, 2] : [r.x + 1, r.x + 2]);
  const plan = {
    support: (() => {
      const block = new Set(), edges = new Set(), items = [];
      const add = (k, x, y, o) => { items.push(item(k, x, y, o)); block.add(x + ',' + y); };
      for (const [id, r] of Object.entries(SROOMS)) {
        const cy = chairRow(r);
        for (let x = r.x; x < r.x + r.w; x++) {
          const doorX = r.x === 0 ? 3 : r.x;
          /* front and back room walls; each room opens onto its corridor through one door */
          if (r.y === 0) { if (x !== doorX) edges.add(`${x},3|${x},4`); }
          if (r.y === 5) { edges.add(`${x},4|${x},5`); if (x !== doorX) edges.add(`${x},7|${x},8`); }
          if (r.y === 9 && x !== doorX) edges.add(`${x},8|${x},9`);
        }
        for (let y = r.y; y < r.y + r.h; y++) {
          edges.add(`${r.x + r.w - 1},${y}|${r.x + r.w},${y}`);
          if (r.x === 5) edges.add(`4,${y}|5,${y}`);
        }
        if (id === 'trn' || id === 'sec') continue;
        for (const x of id === 'dir' ? [1] : deskXs(r)) { items.push(item('desk1', x, cy + 1, { v: id === 'dir' ? 'd' : '' })); block.add(x + ',' + (cy + 1)); }
      }
      add('plant', 0, 0); add('cabw', 3, 0); add('cabp', 7, 0); add('cab', 10, 0); add('plant', 13, 0);
      add('rack', 10, 7); add('crate', 13, 7);
      add('recep', 1, 10); block.add('0,10'); add('plant', 0, 12); add('vend1', 3, 12); add('cab', 7, 12);
      add('board', 11, 9); add('plant', 13, 12);
      return { block, edges, items: sorted(items) };
    })(),
    ops: (() => {
      const block = new Set(), edges = new Set(), items = [];
      const add = (k, x, y, o) => { items.push(item(k, x, y, o)); block.add(x + ',' + y); };
      for (let y = 0; y < GY; y++) if (y !== 3 && y !== 5 && y !== 10) edges.add(`3,${y}|4,${y}`);
      for (let x = 0; x < 4; x++) { edges.add(`${x},3|${x},4`); edges.add(`${x},7|${x},8`); }
      for (let x = 0; x < 3; x++) add('desk1', x, 2, { v: x === 1 ? 'd' : '' });
      add('meet', 1.5, 6); for (const k of ['1,6', '2,6', '1,5', '2,5']) block.add(k);
      add('vend0', 0, 8); add('vend1', 0, 9); add('counter0', 1, 8); add('counter1', 2, 8);
      add('table', 1, 11); add('table', 3, 12); add('plant', 0, 12); add('plant2', 13, 0); add('plant2', 13, 12);
      return { block, edges, items: sorted(items) };
    })(),
  };
  const PANTRY = [[2, 10], [2, 11], [1, 10], [0, 11], [1, 12], [2, 12], [3, 11], [1, 9], [2, 9]];
  const LIFT = [4, 0];

  function isBlocked(f, x, y) {
    if (x < 0 || y < 0 || x >= GX || y >= GY) return true;
    if (plan[f.kind].block.has(x + ',' + y)) return true;
    if (f.kind === 'ops' && x >= 5) {
      const k = (y - 3) / 4;
      if (Number.isInteger(k) && f.pods[k]?.fit && (x <= 10 || x === 12)) return true;
    }
    return false;
  }
  function edgeCut(e, ax, ay, bx, by) {
    return e.has(ax < bx || ay < by ? `${ax},${ay}|${bx},${by}` : `${bx},${by}|${ax},${ay}`);
  }
  /* breadth-first search: desks and walls block; nobody walks along a seat row, except the last one, which has no aisle */
  function path(fi, sx, sy, tx, ty) {
    const f = Sim.S.floors[fi]; if (!f) return null;
    const { edges } = plan[f.kind];
    sx = Math.round(sx); sy = Math.round(sy);
    const prev = new Int16Array(GX * GY).fill(-1), q = [sx + sy * GX], goal = tx + ty * GX;
    prev[q[0]] = q[0];
    const seatRow = (x, y) => f.kind === 'ops' && x >= 5 && x <= 10 && y >= 2 && y % 2 === 0;
    for (let i = 0; i < q.length; i++) {
      const n = q[i]; if (n === goal) break;
      const x = n % GX, y = (n / GX) | 0;
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const a = x + dx, b = y + dy, m = a + b * GX;
        if (a < 0 || b < 0 || a >= GX || b >= GY || prev[m] >= 0) continue;
        if (m !== goal && (isBlocked(f, a, b) || (seatRow(a, b) && dx && b < GY - 1))) continue;
        if (edgeCut(edges, x, y, a, b)) continue;
        prev[m] = n; q.push(m);
      }
    }
    if (prev[goal] < 0) return null;
    const out = []; for (let n = goal; n !== prev[n]; n = prev[n]) out.push([n % GX, (n / GX) | 0]);
    return out.reverse();
  }

  /* ---------- actors ---------- */
  const seatMemo = new Map();
  function seatIndex(id, key, cap, taken) {
    const m = seatMemo.get(id);
    if (m && m.key === key && !taken.has(m.i)) { taken.add(m.i); return m.i; }
    for (let i = 0; i < cap; i++) if (!taken.has(i)) { taken.add(i); seatMemo.set(id, { key, i }); return i; }
    return -1;
  }
  function placements() {
    const S = Sim.S, out = new Map(), used = {}, next = (S.hour + 1) % 24;
    const slot = (id, key, cap) => seatIndex(id, key, cap, (used[key] ||= new Set()));
    const here = (p) => Sim.onSite(p, S.hour) || Sim.onSite(p, next);
    const list = Sim.staff().filter(here).sort((a, b) => (seatMemo.has(b.id) ? 1 : 0) - (seatMemo.has(a.id) ? 1 : 0));
    for (const p of list) {
      const base = { id: p.id, look: p.look, name: p.name, role: p.role };
      if (p.st === 'training') {
        const i = slot(p.id, 'trn', 10);
        if (i >= 0) out.set(p.id, { ...base, kind: 'agent', f: 0, x: 8 + (i % 5), y: i < 5 ? 10 : 12, sit: 1, back: 1 });
        continue;
      }
      if (p.dept) {
        const r = SROOMS[p.dept];
        if (p.dept === 'trn') { const i = slot(p.id, 'trnr', 3); if (i >= 0) out.set(p.id, { ...base, kind: 'trn', f: 0, x: 9 + i * 1 + (i > 1 ? 1 : 0), y: 9, roam: 'room' }); continue; }
        if (p.dept === 'sec') { const i = slot(p.id, 'sec', 4); if (i >= 0) out.set(p.id, { ...base, kind: 'guard', f: 0, x: [1, 3, 2, 0][i], y: [9, 9, 11, 11][i], roam: i > 1 ? 'room' : null }); continue; }
        const i = slot(p.id, p.dept, 6);
        if (i < 0) continue;
        if (p.dept === 'fac' && i > 0) {
          const fl = S.floors.map((f, k) => k).filter((k) => k && !S.floors[k].build);
          if (fl.length) { out.set(p.id, { ...base, kind: 'fac', f: fl[i % fl.length], x: 4, y: 5, roam: 'floor' }); continue; }
        }
        const desks = deskXs(r);
        out.set(p.id, i < desks.length ? { ...base, kind: p.dept === 'fac' ? 'fac' : 'staff', f: 0, x: desks[i], y: chairRow(r), sit: 1, breaks: 1 }
          : { ...base, kind: p.dept === 'fac' ? 'fac' : 'staff', f: 0, x: r.x + (i % 3), y: r.y === 5 ? 7 : r.y + 3, roam: 'room' });
        continue;
      }
      if (p.role === 'som') { const i = slot(p.id, 'som', 3); if (i >= 0) out.set(p.id, { ...base, kind: 'som', f: 0, x: [2, 3, 0][i], y: [1, 2, 3][i], roam: 'room' }); continue; }
      const t = p.team && Sim.team(p.team);
      if (t && t.fi != null) {
        const y0 = 2 + t.pi * 4, home = { f: t.fi, pod: t.pi, team: t.id };
        if (p.role === 'agent') {
          const i = slot(p.id, 't' + t.id, 12);
          if (i >= 0) out.set(p.id, { ...base, ...home, kind: 'agent', x: 5 + (i % 6), y: i < 6 ? y0 : y0 + 2, sit: 1, back: i >= 6, breaks: 1 });
        } else if (p.role === 'sup') out.set(p.id, { ...base, ...home, kind: 'sup', x: 12, y: y0, sit: 1, roam: 'pod' });
        else if (p.role === 'sme') out.set(p.id, { ...base, ...home, kind: 'sme', x: 11, y: y0 + 1, roam: 'pod' });
        continue;
      }
      if (p.c && (p.role === 'mgr' || p.role === 'am')) {
        const ft = Sim.teamsOf(p.c).find((x) => x.fi != null);
        if (!ft) continue;
        const i = slot(p.id, 'mg' + ft.fi, 4);
        if (i >= 0) out.set(p.id, { ...base, kind: p.role, f: ft.fi, x: [1, 2, 0, 3][i], y: 1, sit: i < 3 ? 1 : 0, roam: 'lead' });
      }
    }
    const day = S.hour >= 7 && S.hour < 18;
    if (day) {
      const n = Math.min(5, Math.ceil(Sim.openReqs().length / 3));
      for (let i = 0; i < n && S.hour >= 9; i++) out.set('a' + i, { id: 'a' + i, look: (S.day * 7 + i * 5) % 24, role: 'applicant', kind: 'visitor', f: 0, x: [5, 6, 7, 6, 2][i], y: [12, 12, 9, 9, 11][i] });
    }
    out.set('you', { id: 'you', look: 7, role: 'you', kind: 'you', f: 0, x: 1, y: 1, sit: 1, roam: 'tour' });
    S.floors.forEach((f, i) => { if (f.build > 0 && day) for (let k = 0; k < 4; k++) out.set('w' + i + k, { id: 'w' + i + k, look: k * 5 + 2, role: 'builder', kind: 'hat', f: i, x: 3 + k * 2, y: 4 + (k % 2) * 4, roam: 'floor' }); });
    return out;
  }
  const rand = (a, b) => a + Math.random() * (b - a);
  function sync(teleport) {
    const want = placements();
    for (const [id, h] of want) {
      let a = actors.get(id);
      if (!a) {
        const jump = teleport || speed >= 8 || id === 'you';
        a = { id, f: h.f, x: jump ? h.x : LIFT[0], y: jump ? h.y : LIFT[1], path: null, st: 'idle', t: rand(1, 9), wait: jump ? 0 : rand(0, 2.6), ph: rand(0, 9), dir: 1, bub: null, bt: 0 };
        a.h = h; actors.set(id, a);
        if (jump) a.st = 'home'; else goHome(a);
      } else {
        const moved = a.h.f !== h.f || a.h.x !== h.x || a.h.y !== h.y;
        const wasLeaving = a.st === 'exit';
        a.h = h;
        if (moved || wasLeaving) goHome(a);
      }
    }
    for (const [id, a] of actors) {
      if (want.has(id) || a.st === 'exit') continue;
      if (speed >= 8 || !Sim.S.floors[a.f]) actors.delete(id);
      else { a.st = 'exit'; a.wait = rand(0, 2.2); route(a, ...LIFT); }
    }
  }
  function route(a, x, y) {
    a.path = path(a.f, a.x, a.y, x, y);
    if (!a.path) { a.path = []; a.x = x; a.y = y; }
  }
  /* the seat may be on another floor, so the lift always comes first in that case */
  function goHome(a) {
    if (a.f === a.h.f) { a.st = 'gohome'; route(a, a.h.x, a.h.y); }
    else if (speed >= 8) { a.f = a.h.f; a.x = a.h.x; a.y = a.h.y; a.st = 'home'; a.path = null; }
    else { a.st = 'lift'; route(a, ...LIFT); }
  }
  function bubble(a, kind, t = 2.2) { a.bub = kind; a.bt = t; }
  function wander(a) {
    const f = Sim.S.floors[a.f], h = a.h;
    let x, y;
    if (h.roam === 'pod') { x = 5 + ((Math.random() * 7) | 0); y = 2 + h.pod * 4 + (Math.random() < 0.5 ? -1 : 3); if (y > 12) y -= 4; if (y < 0) y = 1; }
    else if (h.roam === 'lead') { if (Math.random() < 0.35) { x = [0, 3, 0, 3][(Math.random() * 4) | 0]; y = 5 + ((Math.random() * 3) | 0); } else { x = 4 + ((Math.random() * 8) | 0); y = [1, 5, 9][(Math.random() * 3) | 0]; } }
    else if (h.roam === 'room') { const r = Object.values(SROOMS).find((q) => h.x >= q.x && h.x < q.x + q.w && h.y >= q.y && h.y < q.y + q.h); x = r.x + ((Math.random() * r.w) | 0); y = h.kind === 'trn' ? 9 : r.y + ((Math.random() * r.h) | 0); }
    else { x = 4 + ((Math.random() * 9) | 0); y = f.kind === 'ops' ? [1, 5, 9][(Math.random() * 3) | 0] : [4, 8][(Math.random() * 2) | 0]; }
    if (isBlocked(f, x, y)) { a.t = 1; return; }
    a.st = 'roam'; route(a, x, y);
  }
  function step(a, dt) {
    if (a.bt > 0 && (a.bt -= dt) <= 0) a.bub = null;
    if (a.wait > 0) { a.wait -= dt; return; }
    if (a.path) { /* an empty path means already there, which still counts as arriving */
      let left = dt * 2.9 * (speed >= 3 ? 2.6 : 1); /* a shift is short at 3x, so people hurry */
      while (left > 0 && a.path.length) {
        const [tx, ty] = a.path[0], dx = tx - a.x, dy = ty - a.y, d = Math.hypot(dx, dy);
        if (d > 0.001) { a.vx = dx; a.vy = dy; }
        if (d <= left) { a.x = tx; a.y = ty; a.path.shift(); left -= d; a.gone = (a.gone || 0) + d; } else { a.gone = (a.gone || 0) + left; a.x += (dx / d) * left; a.y += (dy / d) * left; left = 0; }
      }
      if (a.path.length) return;
      a.path = null;
      if (a.st === 'exit') { actors.delete(a.id); return; }
      if (a.st === 'lift') { a.f = a.h.f; goHome(a); return; }
      if (a.st === 'tour') { a.f = a.tf; a.st = 'roam'; a.path = null; wander(a); return; }
      if (a.st === 'gohome') { a.st = 'home'; a.t = rand(4, 22); }
      else if (a.st === 'break') { a.t = rand(3, 7); bubble(a, 'cup', 3); }
      else if (a.st === 'roam') { a.t = rand(1.5, 4); if (a.h.kind === 'sup' || a.h.kind === 'mgr' || a.h.kind === 'you' || a.h.kind === 'sme') bubble(a, 'talk', 1.8); }
      return;
    }
    a.t -= dt;
    if (a.t > 0) return;
    const h = a.h;
    if (a.st === 'home') {
      if (h.roam === 'tour' && Math.random() < 0.6) {
        const open = Sim.S.floors.map((f, i) => i).filter((i) => i && !Sim.S.floors[i].build);
        if (open.length) { a.tf = open[(Math.random() * open.length) | 0]; a.st = 'tour'; a.tours = 3; route(a, ...LIFT); return; }
      }
      if (h.roam && h.roam !== 'tour') { wander(a); return; }
      if (h.breaks && h.f && Math.random() < 0.14) { const s = PANTRY[(Math.random() * PANTRY.length) | 0]; a.st = 'break'; route(a, ...s); return; }
      if (h.kind === 'agent' && h.team) {
        const p = Sim.S.staff[a.id];
        if (Sim.S.outage > 0) bubble(a, 'q'); else if (p) bubble(a, p.morale < 38 ? 'mad' : Math.random() < 0.8 ? 'talk' : p.morale > 74 ? 'joy' : 'talk');
      }
      a.t = rand(5, 16);
    } else if (a.st === 'roam') {
      if (h.roam === 'tour') { if (a.tours-- > 0) wander(a); else goHome(a); }
      else if (Math.random() < (h.sit ? 0.45 : 0.15)) goHome(a); else wander(a);
      if (!a.path) a.t = 1;
    } else goHome(a);
  }

  /* ---------- static floor layer ---------- */
  const layers = new Map();
  const LW = (GX + GY) * HW + 24, LH = (GX + GY) * HH + WALL + SLAB + 22, LX = GY * HW + 12, LY = WALL + 8;
  function wallText(c, text, x, y, size, col, dirY, max) {
    c.save(); c.transform(1, dirY * 0.5, 0, 1, x, y);
    c.font = `600 ${size}px "Barlow Condensed", sans-serif`; c.fillStyle = col; c.textBaseline = 'middle'; c.fillText(text, 0, 0, max); c.restore();
  }
  function layerKey(f, i) {
    const S = Sim.S;
    return [i, f.build > 0 ? 'b' : 'o', fontsReady, !!pic(floorPic(f)), f.pods.map((p) => [p.fit, p.day, p.night].join('/')).join('|'), f.kind === 'support' ? Object.keys(D.DEPTS).map((d) => (Sim.deptStaff(d).length ? 1 : 0)).join('') + Object.keys(S.upgrades).length : ''].join('~');
  }
  let fontsReady = 0;
  const floorPic = (f) => (f.build > 0 ? 'raw' : f.kind);
  function layer(f, i) {
    const key = layerKey(f, i), old = layers.get(i);
    if (old && old.key === key) { return old.c; }
    const c = old ? old.c : document.createElement('canvas'), q = 2;
    c.width = LW * q; c.height = LH * q;
    const x = c.getContext('2d'); x.scale(q, q); x.translate(LX, LY);
    paintFloor(x, f, i);
    layers.set(i, { key, c });
    /* at most D.MAX_OPS_FLOORS + 1 layers of about 4.5 MB; evicting any of them makes the zoomed-out tower repaint every frame */
    return c;
  }
  function paintFloor(c, f, i) {
    const raw = f.build > 0, img = pic(floorPic(f));
    if (img) c.drawImage(img, -LX, -LY, LW, LH);
    else poly(c, [pt(0, 0), pt(GX, 0), pt(GX, GY), pt(0, GY)], '#8f979a');
    const fill = (x, y, w, h, col) => poly(c, [pt(x, y), pt(x + w, y), pt(x + w, y + h), pt(x, y + h)], col);
    if (!raw) {
      const names = new Set();
      if (f.kind === 'ops') {
        f.pods.forEach((p, k) => {
          const y = 2 + k * 4, tm = Sim.team(p.day) || Sim.team(p.night), cn = tm && Sim.contract(tm.c);
          if (p.fit) { c.globalCompositeOperation = 'multiply'; fill(4.9, y - 0.1, 8.2, 3.2, cn ? shade(D.INDUSTRIES[cn.ind].color, 0.5) : '#c9cfcd'); c.globalCompositeOperation = 'source-over'; }
          else { c.setLineDash([6, 5]); c.lineWidth = 1.6; poly(c, [pt(5, y), pt(13, y), pt(13, y + 3), pt(5, y + 3)], 'rgba(255,255,255,.2)', 'rgba(255,255,255,.75)'); c.setLineDash([]); }
          for (const id of [p.day, p.night]) { const t = Sim.team(id), cc = t && Sim.contract(t.c); if (cc) names.add(cc.name); }
        });
      }
      const label = `Floor ${f.n}` + (f.kind === 'support' ? '   Support services' : names.size ? '   ' + [...names].join(', ') : '   Available');
      const [lx, ly] = pt(0, GY, -SLAB / 2); wallText(c, label, lx + 8, ly + 4.4, 10.5, '#eafcff', 1, GX * HW - 20);
    } else { const [lx, ly] = pt(0, GY, -SLAB / 2); wallText(c, `Floor ${f.n}   Under construction`, lx + 8, ly + 4.4, 10.5, '#fff', 1); }
    if (raw) return;
    const E = (t, z) => pt(4 + t, 0, z);
    const [ex, ey] = E(0.3, 56); wallText(c, String(f.n), ex + 2, ey + 1, 9, '#e2553d', 1);
    if (f.kind === 'ops') {
      f.pods.forEach((p, k) => {
        const [px, py] = pt(4.95, 2 + k * 4 + 3.1); wallText(c, `Bay ${k + 1}`, px + 2, py - 5, 9, 'rgba(255,255,255,.85)', 1);
      });
    }
  }
  /* glass partitions are depth-sorted like furniture */
  function partitions(kind) {
    const out = [];
    for (const e of plan[kind].edges) {
      const [a, b] = e.split('|').map((s) => s.split(',').map(Number));
      if (b[0] >= GX || b[1] >= GY) continue;
      if (a[0] !== b[0]) out.push({ d: b[0] + b[1] - 0.52, glass: [pt(b[0], b[1]), pt(b[0], b[1] + 1)] });
      else out.push({ d: b[0] + b[1] - 0.52, glass: [pt(b[0], b[1]), pt(b[0] + 1, b[1])] });
    }
    return out;
  }
  const parts = { support: partitions('support'), ops: partitions('ops') };

  /* ---------- frame ---------- */
  let clock = 8;
  const night = (t) => (t < 5 || t > 20 ? 1 : t < 7 ? (7 - t) / 2 : t > 18 ? (t - 18) / 2 : 0);
  /* x runs along the road in front of the building */
  const cars = [{ x: -40, v: 5, k: 'car0' }, { x: -8, v: 6.4, k: 'car1' }, { x: 34, v: 5.6, k: 'bus' }, { x: 50, v: -6, k: 'car2r' }, { x: 12, v: -5, k: 'busr' }, { x: -26, v: -6.6, k: 'car1r' }, { x: 62, v: 6, k: 'car3' }];
  let rain = 0, party = 0;
  const CONFETTI = ['#e2553d', '#f0c75e', '#0f7c86', '#9cbf7f', '#c9a3cf'];
  const lit = [];

  function cover(name, a) {
    const i = pic(name); if (!i || a <= 0.01) return;
    const k = Math.max(W / i.naturalWidth, H / i.naturalHeight); g.globalAlpha = a;
    g.drawImage(i, (W - i.naturalWidth * k) / 2, 0, i.naturalWidth * k, i.naturalHeight * k); g.globalAlpha = 1;
  }
  const dusk = (t) => Math.max(0, 1 - Math.abs(t - 6.2) / 1.5, 1 - Math.abs(t - 18.3) / 1.6);
  function drawBackdrop() {
    g.fillStyle = '#8fb2cc'; g.fillRect(0, 0, W, H);
    const n = night(clock);
    if (n < 1) cover('sky_day', 1);
    cover('sky_night', n); cover('sky_dusk', dusk(clock));
  }
  function drawGround(dt) {
    const n = night(clock), at = [-1600, -2100, 3200, 3000], day = pic('city_day'), dark = pic('city_night');
    if (day && n < 1) g.drawImage(day, ...at);
    if (dark && n > 0) { g.globalAlpha = n; g.drawImage(dark, ...at); g.globalAlpha = 1; }
    for (const v of cars) {
      if (!calm.matches) v.x += v.v * dt * Math.min(speed, 2);
      if (v.x > 66) v.x = -66; if (v.x < -66) v.x = 66;
      const [x, y] = iso(v.x, v.v > 0 ? 24.5 : 21.5), y1 = y + SLAB, edge = Math.min(1, (66 - Math.abs(v.x)) / 8);
      g.globalAlpha = edge; if (n > 0.3) g.filter = `brightness(${1 - n * 0.55})`;
      prop(v.k, x, y1); g.filter = 'none';
      if (n > 0.3) { const s = Math.sign(v.v); poly(g, [[x + s * 46, y1 + s * 23 - 14], [x + s * 150, y1 + s * 62 - 6], [x + s * 120, y1 + s * 78 + 6]], `rgba(255,236,180,${0.16 * n})`); }
      g.globalAlpha = 1;
    }
    for (const [x, y] of PALMS) { const [a, b] = iso(x, y); if (n > 0.3) g.filter = `brightness(${1 - n * 0.6})`; prop('palm', a, b + SLAB); g.filter = 'none'; }
  }
  const PALMS = [[-3, 3], [-3, 9], [-2, 15.5], [4, 16], [16, 3], [16, 9]];

  function drawBubble(a, x, y) {
    g.fillStyle = a.bub === 'mad' ? '#c4302b' : '#fff'; g.beginPath(); g.roundRect(x - 9, y - 15, 18, 13, 5); g.fill();
    poly(g, [[x - 3, y - 3], [x + 3, y - 3], [x, y + 1.5]], g.fillStyle);
    const c = a.bub;
    if (c === 'talk') for (let i = 0; i < 3; i++) dot(g, x - 4.4 + i * 4.4, y - 8.6 + (calm.matches ? 0 : Math.sin(now * 7 + i) * 0.9), 1.3, '#0f7c86');
    if (c === 'mad') { g.fillStyle = '#fff'; g.fillRect(x - 1, y - 13, 2, 5.6); g.fillRect(x - 1, y - 6, 2, 1.8); }
    if (c === 'cup') { rrect(g, x - 3.4, y - 11.5, 5.6, 6.4, 1.4, '#a8703f'); g.strokeStyle = '#a8703f'; g.lineWidth = 1.2; g.beginPath(); g.arc(x + 3, y - 8.6, 1.9, -1.4, 1.4); g.stroke(); }
    if (c === 'joy') { g.strokeStyle = '#12875a'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y - 9, 3.2, 0.2, 2.9); g.stroke(); dot(g, x - 2.2, y - 11, 0.9, '#12875a'); dot(g, x + 2.2, y - 11, 0.9, '#12875a'); }
    if (c === 'q') { g.fillStyle = '#b86a00'; g.font = '700 10px sans-serif'; g.textAlign = 'center'; g.fillText('?', x, y - 5); g.textAlign = 'left'; }
  }
  function drawActor(a) {
    const [x, y] = iso(a.x, a.y), py = y + HH, h = a.h; /* tile centre */
    const m = (a.m ||= {}), sig = h.kind + h.look + (h.kind === 'you' ? Sim.S.me : '');
    if (m.sig !== sig) { m.sig = sig; m.id = model(h, h.kind); }
    const set = ART.people[m.id]; if (!set) return;
    const moving = a.path && a.path.length && a.wait <= 0;
    let clip = 'idle', flip = false, fr = 0, top = 52;
    if (moving) {
      /* one stride covers about 1.15 tiles, so feet do not slide */
      const vx = a.vx || 0, vy = a.vy || 0;
      clip = vx + vy < 0 ? 'walkB' : 'walkF'; flip = Math.abs(vx) > Math.abs(vy);
      fr = Math.floor(((a.gone || 0) / 1.15 + a.ph) * 12); a.flip = flip;
    } else if (a.st === 'home' && h.sit && set[h.back ? 'sitB' : 'sitF']) { clip = h.back ? 'sitB' : 'sitF'; fr = Math.floor((now + a.ph) * 5.5); top = 44; }
    else { flip = a.flip ?? (a.ph | 0) % 2 === 0; fr = Math.floor((now + a.ph) * 4); }
    const list = set[clip];
    blit(g, m.id, list[calm.matches ? 0 : fr % list.length], 3, x, py, flip);
    if (h.kind === 'you') { g.font = '700 9px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; rrect(g, x - 10, py - top - 13, 20, 11, 4, '#e2553d'); g.fillStyle = '#fff'; g.fillText('You', x, py - top - 4.6); g.textAlign = 'left'; }
    else if (a.bub && (cam.z >= 0.32 || a.bub === 'mad')) drawBubble(a, x + (clip === 'sitF' ? -8 : clip === 'sitB' ? 8 : 0), py - top);
    else if (MARK[h.kind] && cam.z >= 0.32) { dot(g, x + (clip === 'sitF' ? -8 : 0), py - top - 1, 3.1, 'rgba(255,255,255,.95)'); dot(g, x + (clip === 'sitF' ? -8 : 0), py - top - 1, 2.2, MARK[h.kind]); }
    a.sx = x; a.sy = py;
  }
  function drawFloor(f, i, dt) {
    const S = Sim.S;
    g.drawImage(layer(f, i), -LX, -LY, LW, LH);
    if (f.build > 0) {
      const list = [];
      for (const a of actors.values()) if (a.f === i && a.wait <= 0) list.push({ d: a.x + a.y, a });
      for (const [k, x, y] of [['crate', 2, 9], ['crate', 3, 9], ['crate', 10, 3], ['cone', 7, 11], ['cone', 12, 6], ['cone', 1, 2], ['scaffold', 4, 1], ['scaffold', 10, 8]]) list.push(item(k, x, y));
      sorted(list).forEach(drawItem);
      const done = 1 - f.build / 6; rrect(g, -80, 150, 160, 22, 11, '#083f48'); rrect(g, -77, 153, Math.max(16, 154 * done), 16, 8, '#e2553d');
      g.fillStyle = '#fff'; g.font = '600 12px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.fillText(`Ready in about ${Math.ceil(f.build)} days`, 0, 165); g.textAlign = 'left';
      return;
    }
    const list = [], occ = new Set();
    let active = 0;
    for (const a of actors.values()) {
      if (a.f !== i || a.wait > 0) continue;
      active++; list.push({ d: a.x + a.y + (a.st === 'home' && a.h.sit ? (a.h.back ? 0.06 : -0.06) : 0), a });
      if (a.h.sit && a.st === 'home') occ.add(a.x + ',' + a.y);
    }
    list.push(...plan[f.kind].items, ...parts[f.kind]);
    if (f.kind === 'ops') {
      f.pods.forEach((p, k) => {
        if (!p.fit) return;
        const y = 3 + k * 4, tm = Sim.team(p.day) || Sim.team(p.night), cn = tm && Sim.contract(tm.c), tint = cn ? cn.ind : 'none';
        for (let x = 5; x <= 10; x++) {
          const u = occ.has(x + ',' + (y - 1)), v = occ.has(x + ',' + (y + 1));
          list.push(item(`desk2_${tint}_${v && !S.outage ? 1 + ((x + k) % 3) : 0}`, x, y));
          if (!u) list.push(item('chairF', x, y - 1)); if (!v) list.push(item('chairB', x, y + 1));
        }
        list.push(item('desk1', 12, y, { v: 's' })); if (!occ.has('12,' + (y - 1))) list.push(item('chairF', 12, y - 1));
      });
      drawWallboard(f);
    }
    sorted(list).forEach(drawItem);
    if (f.kind === 'ops') f.pods.forEach((p, k) => {
      if (p.fit) return;
      const [x, y] = pt(9, 3.5 + k * 4); rrect(g, x - 62, y - 15, 124, 30, 15, '#fff'); g.fillStyle = '#083f48'; g.font = '600 15px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.fillText(`Fit out bay: $${Sim.podCost().toLocaleString('en-US')}`, x, y + 5); g.textAlign = 'left';
    });
    if (f.kind === 'support' && cam.z > 0.4) for (const [id, r] of Object.entries(SROOMS)) {
      const [px, py] = pt(r.x + 0.1, r.y + r.h - 0.12); name = r.name || D.DEPTS[id].name.replace(' and ', ' & ');
      for (const [o, col] of [[0.9, 'rgba(8,22,30,.85)'], [0, '#fff']]) wallText(g, name, px + 2 + o, py - 6 + o, 9, col, 1, r.w * HW - 6);
    }
    /* lights go off when nobody is in */
    const n = night(clock), want = active > 2 ? 0 : 0.16 + 0.42 * n;
    lit[i] = (lit[i] ?? want) + (want - (lit[i] ?? want)) * Math.min(1, dt * 1.6);
    const dark = Math.max(lit[i], S.outage > 0 ? 0.5 : 0);
    if (dark > 0.02) poly(g, [pt(0, GY, -SLAB), pt(0, GY), pt(0, GY, WALL), pt(0, 0, WALL), pt(GX, 0, WALL), pt(GX, 0), pt(GX, 0, -SLAB), pt(GX, GY, -SLAB)], `rgba(10,22,46,${dark})`);
  }
  function drawWallboard(f) {
    const [bx, by] = pt(6, 0, 50), S = Sim.S;
    const ids = [...new Set(f.pods.flatMap((p) => [p.day, p.night]).filter(Boolean).map((t) => Sim.team(t)?.c))].slice(0, 3);
    g.save(); g.transform(1, 0.5, 0, 1, bx, by); g.textBaseline = 'middle';
    if (S.outage > 0) { g.fillStyle = '#ff7b63'; g.font = '700 14px "Barlow Condensed", sans-serif'; g.fillText('NO SIGNAL', 38, 17); }
    else if (!ids.length) { g.fillStyle = '#7fa6a9'; g.font = '600 12px "Barlow Condensed", sans-serif'; g.fillText('Bays open for a client', 14, 17); }
    ids.forEach((id, k) => {
      const c = Sim.contract(id); if (!c || S.outage > 0) return;
      const y = 6.5 + k * 9.6, v = Math.round(c.sl);
      g.font = '600 9px "Barlow Condensed", sans-serif'; g.fillStyle = '#e8f7f7'; g.fillText(c.name, 5, y, 66);
      g.fillStyle = !c.isLive ? '#7fa6a9' : v >= c.tgt.sl ? '#6fe3a4' : v >= 65 ? '#ffd166' : '#ff7b63';
      g.fillText(c.isLive ? `SL ${v}%` : `Live in ${Math.max(0, c.live - S.day)}d`, 78, y);
      if (c.isLive) { g.fillRect(105, y - 2, 22 * Math.min(1, v / 100), 4); }
    });
    g.restore();
  }
  const seen = { l: 0, r: 0, t: 0, b: 0 }; /* the part of the current floor that is on screen */
  function drawItem(it) {
    if (!it.glass) { const [x, y] = it.a ? iso(it.a.x, it.a.y) : iso(it.x, it.y); if (x < seen.l || x > seen.r || y < seen.t || y > seen.b) return; }
    if (it.a) return drawActor(it.a);
    if (it.glass) {
      if (cam.z < 0.32) return; /* too small to see from this far out */
      const [[ax, ay], [bx, by]] = it.glass, z = 32, gl = g.createLinearGradient(ax, ay - z, bx, by);
      gl.addColorStop(0, 'rgba(214,236,243,.30)'); gl.addColorStop(0.45, 'rgba(214,236,243,.10)'); gl.addColorStop(0.55, 'rgba(255,255,255,.24)'); gl.addColorStop(1, 'rgba(190,220,230,.14)');
      poly(g, [[ax, ay], [bx, by], [bx, by - z], [ax, ay - z]], gl);
      g.lineWidth = 1.5; g.strokeStyle = '#9da5aa'; g.beginPath(); g.moveTo(ax, ay - z); g.lineTo(bx, by - z); g.moveTo(ax, ay - 0.6); g.lineTo(bx, by - 0.6); g.stroke();
      g.lineWidth = 0.9; g.strokeStyle = '#c9cfd2'; g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax, ay - z); g.moveTo(bx, by); g.lineTo(bx, by - z); g.stroke();
      return;
    }
    const [x, y] = iso(it.x, it.y); prop(it.k + (it.o?.v || ''), x, y + HH);
  }
  let liftZ = 0, liftT = 0;
  function drawShaft(n, dt) {
    const [x, y] = pt(4.5, 0), top = floorY(View.playing ? n : n - 1) - 40, col = 'rgba(38,52,62,.62)';
    g.fillStyle = col; g.fillRect(x - 15, y + top, 30, -top - 40);
    g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x - 15, y + top, 2, -top - 40); g.fillRect(x + 13, y + top, 2, -top - 40);
    if ((liftT -= dt) < 0) { liftT = 3 + Math.random() * 3; liftZ = (Math.random() * n) | 0; }
    drawShaft.z = (drawShaft.z ?? 0) + (floorY(liftZ) - (drawShaft.z ?? 0)) * Math.min(1, dt * 1.5);
    rrect(g, x - 12, y + drawShaft.z - 48, 24, 46, 2, '#8d969c'); rrect(g, x - 9.5, y + drawShaft.z - 45, 19, 40, 1, '#fff1cf'); g.fillStyle = '#7b8794'; g.fillRect(x - 0.6, y + drawShaft.z - 45, 1.2, 40);
    /* corner columns tie the floors together */
    for (const [cx, cy] of [pt(0, GY), pt(GX, 0)]) { const cl = g.createLinearGradient(cx - 4, 0, cx + 4, 0); cl.addColorStop(0, '#5a656c'); cl.addColorStop(0.35, '#b9c1c6'); cl.addColorStop(1, '#3f484e'); g.fillStyle = cl; g.fillRect(cx - 4, cy + floorY(n - 1), 8, -floorY(n - 1)); }
  }
  function drawGhost(n) {
    if (!View.playing || n > D.MAX_OPS_FLOORS || Sim.S.floors.some((f) => f.build > 0)) return;
    g.setLineDash([12, 9]); g.lineWidth = 3; poly(g, [pt(0, 0), pt(GX, 0), pt(GX, GY), pt(0, GY)], 'rgba(255,255,255,.16)', 'rgba(255,255,255,.85)'); g.setLineDash([]);
    rrect(g, -108, 136, 216, 48, 24, '#fff'); g.fillStyle = '#083f48'; g.textAlign = 'center'; g.font = '700 22px "Barlow Condensed", sans-serif'; g.fillText(`Build floor ${n + 1}: $${Sim.floorCost().toLocaleString('en-US')}`, 0, 167); g.textAlign = 'left';
  }

  /* ---------- camera ---------- */
  let safe = { top: 96, bottom: 120 };
  const fitZ = () => Math.min(1.1, (W - 12) / ((GX + GY) * HW + 8));
  const minZ = () => Math.max(fitZ() * 0.36, W / 2900); /* the city plate is 3200 wide */
  function limits() {
    const n = Sim.S.floors.length, z = cam.z;
    cam.z = Math.max(minZ(), Math.min(2.2, z));
    const half = (H / 2) / cam.z;
    const top = floorY(n) - 80, bot = (GX + GY) * HH + 190;
    cam.y = bot - top < half * 2 ? (top + bot) / 2 : Math.max(top + half * 0.6, Math.min(bot - half * 0.75, cam.y));
    const wide = Math.max(60, 420 - W / 2 / cam.z + 120); cam.x = Math.max(-wide, Math.min(wide, cam.x));
  }
  const centerY = (i) => floorY(i) + 150 + (safe.bottom - safe.top) / 2 / cam.z;
  function focus(i, z) { if (z) cam.z = z; cam.ty = i; cam.vy = cam.vx = 0; if (calm.matches) { cam.y = centerY(i); cam.x = 0; cam.ty = null; } }
  function currentFloor() { const y = cam.y - (safe.bottom - safe.top) / 2 / cam.z; return Math.max(0, Math.min(Sim.S.floors.length - 1, Math.round((150 - y) / FH))); }

  let last = 0, shown = -1, slow = 0;
  /* a phone that cannot keep up gets fewer pixels rather than fewer frames */
  function pace(ms) {
    if (ms > 200) return;
    slow = ms > 38 ? slow + 1 : Math.max(0, slow - 2);
    if (slow > 45 && dprMax > 1) { dprMax = Math.max(1, dpr * 0.75); slow = 0; resize(); }
  }
  function frame(ts) {
    requestAnimationFrame(frame);
    const real = Math.min(0.5, (ts - last) / 1000 || 0.016), dt = Math.min(0.06, real); pace(ts - last); last = ts;
    if (!Sim.S || document.hidden) return;
    now += dt;
    const S = Sim.S, target = S.hour + Main.progress();
    let diff = target - clock; if (diff < -12) diff += 24; if (diff > 12) diff -= 24;
    clock = (clock + diff * Math.min(1, dt * 5) + 24) % 24;
    if (speed > 0) for (const a of [...actors.values()]) step(a, real); /* people keep real time even when drawing cannot */
    if (cam.ty != null) { const d = centerY(cam.ty) - cam.y; cam.y += d * Math.min(1, dt * 7); cam.x += -cam.x * Math.min(1, dt * 7); if (Math.abs(d) < 1) cam.ty = null; }
    else if (!drag.on) { cam.x -= cam.vx * dt; cam.y -= cam.vy * dt; const k = Math.pow(0.02, dt); cam.vx *= k; cam.vy *= k; }
    limits();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawBackdrop(dt);
    g.translate(W / 2, H / 2); g.scale(cam.z, cam.z); g.translate(-cam.x, -cam.y);
    drawGround(dt); drawShaft(S.floors.length, dt);
    const vt = cam.y - H / 2 / cam.z, vb = cam.y + H / 2 / cam.z;
    for (let i = 0; i <= S.floors.length; i++) {
      const y = floorY(i); if (y - WALL > vb || y + (GX + GY) * HH + SLAB < vt) continue;
      seen.l = cam.x - W / 2 / cam.z - 60; seen.r = cam.x + W / 2 / cam.z + 60; seen.t = vt - y - 40; seen.b = vb - y + 90;
      g.save(); g.translate(0, y);
      if (i < S.floors.length) drawFloor(S.floors[i], i, dt); else drawGhost(S.floors.length);
      g.restore();
    }
    if (rain > 0) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0); rain -= speed ? dt : 0; g.strokeStyle = 'rgba(210,230,245,.45)'; g.lineWidth = 1.2; g.beginPath();
      for (let k = 0; k < 90; k++) { const x = (k * 97 + now * 260) % (W + 60) - 30, y = (k * 53 + now * 900) % (H + 40) - 20; g.moveTo(x, y); g.lineTo(x - 5, y + 16); } g.stroke();
      g.fillStyle = 'rgba(30,45,70,.18)'; g.fillRect(0, 0, W, H);
    }
    if (party > 0) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0); party -= speed ? dt : 0; g.globalAlpha = Math.min(1, party);
      if (!calm.matches) for (let k = 0; k < 70; k++) { const x = (k * 83 + Math.sin(now * 2 + k) * 18) % W, y = (k * 61 + now * (90 + (k % 5) * 22)) % (H + 20) - 10; g.fillStyle = CONFETTI[k % 5]; g.fillRect(x, y, 5 + (k % 3), 3 + Math.abs(Math.sin(now * 5 + k)) * 6); }
      g.globalAlpha = 1;
    }
    const cf = currentFloor(); if (cf !== shown) { shown = cf; onFloor(cf); }
  }

  /* ---------- input ---------- */
  const ptrs = new Map(), drag = { on: false, moved: 0 };
  const toWorld = (px, py) => [(px - W / 2) / cam.z + cam.x, (py - H / 2) / cam.z + cam.y];
  function zoomAt(px, py, k) { const [a, b] = toWorld(px, py); cam.z = Math.max(minZ(), Math.min(2.2, cam.z * k)); const [c, d] = toWorld(px, py); cam.x += a - c; cam.y += b - d; cam.ty = null; }
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); drag.on = true; if (ptrs.size === 1) drag.moved = 0; cam.vx = cam.vy = 0; drag.t = e.timeStamp; });
  cv.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p[0], dy = e.clientY - p[1];
    if (ptrs.size === 1) {
      drag.moved += Math.hypot(dx, dy);
      if (drag.moved > 7) { cam.ty = null; cam.x -= dx / cam.z; cam.y -= dy / cam.z; const s = Math.max(8, e.timeStamp - drag.t) / 1000; cam.vx = cam.vx * 0.5 + (dx / cam.z / s) * 0.5; cam.vy = cam.vy * 0.5 + (dy / cam.z / s) * 0.5; }
    } else if (ptrs.size === 2) {
      const o = [...ptrs.entries()].find(([k]) => k !== e.pointerId)[1];
      const d0 = Math.hypot(p[0] - o[0], p[1] - o[1]), d1 = Math.hypot(e.clientX - o[0], e.clientY - o[1]);
      if (d0 > 5) zoomAt((e.clientX + o[0]) / 2, (e.clientY + o[1]) / 2, d1 / d0); drag.moved = 99; cam.y -= dy / 2 / cam.z; cam.x -= dx / 2 / cam.z;
    }
    drag.t = e.timeStamp; ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  });
  const up = (e) => {
    if (!ptrs.delete(e.pointerId)) return;
    if (!ptrs.size) { drag.on = false; if (e.timeStamp - drag.t > 80) cam.vx = cam.vy = 0; if (drag.moved < 8 && e.type === 'pointerup') tap(e.clientX, e.clientY); }
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', (e) => { e.preventDefault(); if (e.ctrlKey) zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.01)); else { cam.ty = null; cam.y += e.deltaY / cam.z; cam.x += e.deltaX / cam.z; } }, { passive: false });
  function tap(px, py) {
    const [x, y] = toWorld(px, py), S = Sim.S;
    for (let i = 0; i <= S.floors.length; i++) {
      const ly = y - floorY(i), u = (x / HW + ly / HH) / 2, v = (ly / HH - x / HW) / 2;
      if (i === S.floors.length) { if (u > 0 && v > 0 && u < GX && v < GY) onPick({ type: 'build' }); return; }
      let best = null, r = Math.max(15, 15 / cam.z);
      for (const a of actors.values()) if (a.f === i && a.sx != null) { const d = Math.hypot(a.sx - x, (a.sy - 24 - ly) * 0.75); if (d < r) { r = d; best = a; } }
      if (best) { onPick({ type: 'person', id: best.id, role: best.h.role }); return; }
      if (u > 0 && v > 0 && u < GX && v < GY) {
        const f = S.floors[i];
        if (f.kind === 'ops' && !f.build && u >= 4.8) { onPick({ type: 'bay', fi: i, pi: Math.max(0, Math.min(2, Math.floor((v - 1.5) / 4))) }); return; }
        if (f.kind === 'support') { const r2 = Object.entries(SROOMS).find(([, q]) => u >= q.x && u < q.x + q.w && v >= q.y && v < q.y + q.h); if (r2) { onPick({ type: 'dept', id: r2[0] }); return; } }
        onPick({ type: 'floor', fi: i }); return;
      }
    }
  }
  let dprMax = 2.5;
  function resize() { dpr = Math.min(devicePixelRatio || 1, dprMax); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; }
  addEventListener('resize', () => { resize(); if (Sim.S) focus(currentFloor()); });

  const face = (p) => `art/${model(p, jobKind(p))}-face.webp`;

  const propNames = [...new Set([...Object.values(plan).flatMap((p) => p.items.map((i) => i.k + (i.o?.v || ''))), ...cars.map((c) => c.k), 'palm', 'crate', 'cone', 'scaffold', 'chairF', 'chairB', 'desk1s'])];

  return {
    propNames,
    start() { resize(); actors.clear(); seatMemo.clear(); clock = Sim.S.hour; cam.z = fitZ(); focus(Math.min(1, Sim.S.floors.length - 1)); cam.y = centerY(1); sync(true); if (!View.running) { View.running = true; requestAnimationFrame(frame); } document.fonts?.ready.then(() => { fontsReady = 1; }); },
    sync, focus, face, currentFloor, get actors() { return actors; }, cam, bubble: (id, k) => { const a = actors.get(id); if (a) bubble(a, k, 3); },
    storm(t) { rain = t; },
    /* confetti, and most of the floor smiling (or not) */
    party(good) { if (good) party = 6; for (const a of actors.values()) if (Math.random() < 0.6 && a.h.kind !== 'visitor') bubble(a, good ? 'joy' : 'mad', 2 + Math.random() * 4); }, setSpeed(s) { speed = s; }, setSafe(s) { safe = s; }, onPick(f) { onPick = f; }, onFloor(f) { onFloor = f; }, path, isBlocked,
  };
})();
