/* Animated building. Everything is drawn in code on one canvas; no image files. */
const View = (() => {
  const HW = 24, HH = 12, GX = 14, GY = 13, WALL = 56, FH = 418, SLAB = 13;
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
  function box(c, x, y, w, d, h, col, z = 0) {
    poly(c, [pt(x, y + d, z), pt(x + w, y + d, z), pt(x + w, y + d, z + h), pt(x, y + d, z + h)], shade(col, -0.12));
    poly(c, [pt(x + w, y + d, z), pt(x + w, y, z), pt(x + w, y, z + h), pt(x + w, y + d, z + h)], shade(col, -0.3));
    poly(c, [pt(x, y, z + h), pt(x + w, y, z + h), pt(x + w, y + d, z + h), pt(x, y + d, z + h)], col);
  }
  const rrect = (c, x, y, w, h, r, f) => { c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = f; c.fill(); };
  const dot = (c, x, y, r, f) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = f; c.fill(); };

  /* ---------- sprite cache ---------- */
  const SS = 2.5, sprites = new Map();
  function sprite(key, w, h, ox, oy, paint) {
    let s = sprites.get(key);
    if (!s) {
      const c = document.createElement('canvas'); c.width = w * SS; c.height = h * SS;
      const x = c.getContext('2d'); x.scale(SS, SS); x.translate(ox, oy); paint(x);
      s = { c, w, h, ox, oy }; sprites.set(key, s);
    }
    return s;
  }
  function put(s, x, y, flip) {
    if (flip) { g.save(); g.translate(x, y); g.scale(-1, 1); g.drawImage(s.c, -s.ox, -s.oy, s.w, s.h); g.restore(); }
    else g.drawImage(s.c, x - s.ox, y - s.oy, s.w, s.h);
  }

  const SKIN = ['#f2cda8', '#dba878', '#c48a5c', '#99643f', '#6f452c', '#e8b98f'];
  const HAIR = ['#1d1a1f', '#2d211c', '#4c3122', '#1d1a1f', '#7a4a2b', '#34343c'];
  const SHIRT = ['#f4f1ea', '#e58f7a', '#7fb7be', '#f0c75e', '#9cbf7f', '#c9a3cf', '#5f7fa8', '#d9d3c7'];
  const looks = (l) => ({ skin: SKIN[l % 6], hair: HAIR[(l * 5 + 1) % 6], style: l % 5, shirt: SHIRT[(l * 3) % 8] });
  const OUTFIT = { sup: '#e2553d', sme: '#e0a524', am: '#0f7c86', mgr: '#233f6b', som: '#5b3a86', you: '#20242e', guard: '#2d4a63', fac: '#4d7a55', trn: '#c98a14', hat: '#f08c2e' };

  function paintHead(c, L, back, y, kind) {
    const s = L.style;
    if (s === 2) rrect(c, -6.6, y - 6, 13.2, 14, 5, L.hair);
    if (s === 3) dot(c, 0, y - 1.5, 7.6, L.hair);
    if (s === 1) dot(c, 2, y - 7.4, 3.2, L.hair);
    dot(c, 0, y, 5.8, back ? L.hair : L.skin);
    if (!back) {
      c.beginPath(); c.arc(0, y - 0.6, 6.1, Math.PI * 0.98, Math.PI * 2.06); c.quadraticCurveTo(2, y - 4.6, -6, y - 1.6); c.fillStyle = L.hair; c.fill();
      dot(c, -3.6, y + 0.9, 0.85, '#23202a'); dot(c, 0.6, y + 0.9, 0.85, '#23202a');
      c.beginPath(); c.arc(-1.6, y + 2.3, 1.5, 0.2, 2.7); c.strokeStyle = '#7d3b34'; c.lineWidth = 0.8; c.stroke();
    } else if (s === 0) rrect(c, -3, y + 3.4, 6, 3, 1, L.skin);
    if (kind === 'agent' || kind === 'sme') {
      c.beginPath(); c.arc(0, y - 0.4, 6.7, Math.PI * 1.08, Math.PI * 1.92); c.strokeStyle = '#2a2f3a'; c.lineWidth = 1.5; c.stroke();
      rrect(c, 4.6, y - 1.6, 2.6, 4.4, 1.2, '#2a2f3a');
      if (!back) { c.beginPath(); c.moveTo(5.6, y + 2.4); c.quadraticCurveTo(3, y + 5.4, -1.4, y + 4.2); c.lineWidth = 0.9; c.stroke(); }
    }
    if (kind === 'guard') { rrect(c, -6.4, y - 7, 12.8, 4, 2, '#1c3145'); if (!back) rrect(c, -8.4, y - 3.8, 8, 1.6, 0.8, '#14242f'); }
    if (kind === 'hat') { c.beginPath(); c.arc(0, y - 1, 6.8, Math.PI, 0); c.fillStyle = '#f4b52e'; c.fill(); rrect(c, -8, y - 1.8, 15, 1.7, 0.8, '#d99a1c'); }
  }
  function paintPerson(c, look, kind, pose, back, fr) {
    const L = looks(look), top = OUTFIT[kind] || L.shirt, suit = kind === 'mgr' || kind === 'som' || kind === 'you';
    const leg = suit ? shade(top, -0.35) : ['#394154', '#4b4038', '#2f3a3c', '#5a5f6e'][look % 4];
    if (pose === 'sit') {
      if (!back) { rrect(c, -7, -26, 14, 17, 4, '#333b49'); }
      rrect(c, -5.5, -12, 11, 7, 3, leg);
      const b = fr ? 0.7 : 0;
      rrect(c, -6.4, -23 + b, 12.8, 14 - b, 4.5, top);
      if (!back) {
        rrect(c, -8.3, -20 + b, 3.6, 9.5, 1.8, shade(top.startsWith('#') ? top : '#888888', -0.12)); rrect(c, 4.6, -20 + b, 3.6, 9.5, 1.8, shade(top, -0.12));
        dot(c, -6.2, -10.4 + (fr ? 1 : 0), 1.9, L.skin); dot(c, 5.6, -10.4 - (fr ? 0.6 : 0), 1.9, L.skin);
        if (suit) { poly(c, [[-2.4, -23], [1.4, -23], [-0.5, -16]], '#fff'); rrect(c, -1.1, -22, 1.3, 6, 0.4, '#c5402f'); }
      }
      paintHead(c, L, back, -28.6 + b * 0.6, kind);
      if (back) { rrect(c, -7.2, -20, 14.4, 12.5, 4, '#3d4657'); rrect(c, -7.2, -20, 14.4, 3, 2, '#56607399'); }
      c.fillStyle = '#333b49'; c.fillRect(-1, -8, 2, 6); rrect(c, -5, -3, 10, 2.4, 1.2, '#262c37');
      return;
    }
    const sw = pose === 'walk' ? [3, 0.5, -3, -0.5][fr] : 0;
    c.fillStyle = 'rgba(20,24,40,.2)'; c.beginPath(); c.ellipse(0, 0, 7.5, 3.2, 0, 0, 7); c.fill();
    rrect(c, -4.4 + sw * 0.5, -12, 4, 11.6 - Math.max(0, sw) * 0.5, 1.6, leg); rrect(c, 0.6 - sw * 0.5, -12, 4, 11.6 - Math.max(0, -sw) * 0.5, 1.6, shade(leg.startsWith('#') ? leg : '#333b49', -0.2));
    rrect(c, -5.8, -25, 11.6, 14.5, 4.5, top);
    const arm = shade(top, -0.14);
    rrect(c, -7.8 - sw * 0.35, -23.5, 3.3, 10.5, 1.6, arm); rrect(c, 4.6 + sw * 0.35, -23.5, 3.3, 10.5, 1.6, arm);
    dot(c, -6.2 - sw * 0.35, -12.8, 1.8, L.skin); dot(c, 6.2 + sw * 0.35, -12.8, 1.8, L.skin);
    if (!back) {
      if (suit) { poly(c, [[-3, -25], [1.6, -25], [-0.7, -17]], '#fff'); rrect(c, -1.4, -24, 1.4, 7, 0.4, kind === 'you' ? '#e2553d' : '#c5402f'); }
      else { c.fillStyle = '#2a2f3a55'; c.fillRect(-1.4, -24, 0.8, 7); rrect(c, -3, -17.6, 4, 4.6, 0.8, '#fff'); }
    }
    paintHead(c, L, back, -30.6 + (pose === 'walk' && fr % 2 ? -0.7 : 0), kind);
  }
  const personSprite = (look, kind, pose, back, fr) =>
    sprite(`p${look}|${kind}|${pose}|${back ? 1 : 0}|${fr}`, 24, 46, 12, 42, (c) => paintPerson(c, look, kind, pose, back, fr));

  /* ---------- furniture ---------- */
  const WOOD = '#d9b48a', DESK = '#eee7da';
  function monitor(c, x, y, z, back, on) {
    const [X, Y] = pt(x, y, z);
    const s = 0.5; /* skewed along the x axis */
    c.save(); c.transform(1, s, 0, 1, X, Y);
    c.fillStyle = '#2a2f3a'; c.fillRect(-1.2, -3, 2.4, 4); rrect(c, -7, -13, 14, 10.5, 1.2, '#2a2f3a');
    if (back) { rrect(c, -6, -12, 12, 8.5, 0.6, on ? '#bfeef0' : '#46505f'); if (on) { c.fillStyle = '#1c8a93'; c.fillRect(-5, -11, 6, 1.4); c.fillStyle = '#5aa9ae'; c.fillRect(-5, -8.6, 9, 1); c.fillRect(-5, -6.8, 7, 1); } }
    c.restore();
  }
  const F = {
    /* double-sided desk: front agent (y-1) sees the far face, back agent (y+1) screen faces us */
    desk2: (c, o) => {
      box(c, -0.5, -0.46, 1, 0.92, 2.2, DESK, 9);
      box(c, -0.5, -0.03, 1, 0.06, 9, o.tint, 11);
      monitor(c, 0.02, -0.2, 11.5, false, o.on);
      monitor(c, 0.02, 0.2, 11.5, true, o.on2);
      box(c, -0.46, 0.36, 0.1, 0.1, 9, '#8b919c'); box(c, 0.36, 0.36, 0.1, 0.1, 9, '#8b919c');
    },
    desk1: (c, o) => { box(c, -0.48, -0.3, 0.96, 0.62, 11, o.col || WOOD); monitor(c, 0, -0.05, 11, false, 1); const [x, y] = pt(0.3, 0.12, 11); rrect(c, x - 1.6, y - 3.4, 3.2, 4, 1, '#e2553d'); },
    chair: (c) => { c.fillStyle = '#333b49'; c.fillRect(-1, -8, 2, 6); rrect(c, -5, -3, 10, 2.4, 1.2, '#262c37'); rrect(c, -6, -11, 12, 4, 2, '#49546a'); rrect(c, -6, -23, 12, 11, 3.5, '#5d6a83'); },
    plant: (c) => { rrect(c, -5, -9, 10, 10, 2.5, '#c96f4a'); for (const [x, y, r] of [[-5, -15, 5], [5, -16, 5.5], [0, -21, 6.5], [0, -13, 5]]) dot(c, x, y, r, '#4b9560'); dot(c, -2, -23, 3, '#6bb37b'); },
    table: (c) => { c.fillStyle = '#8b919c'; c.fillRect(-1.5, -9, 3, 10); c.beginPath(); c.ellipse(0, -10, 15, 7.5, 0, 0, 7); c.fillStyle = '#c9a171'; c.fill(); c.beginPath(); c.ellipse(0, -11.5, 15, 7.5, 0, 0, 7); c.fillStyle = '#ecd0a6'; c.fill(); rrect(c, -4, -16, 3.4, 4.4, 1, '#fff'); rrect(c, 3, -14.6, 3.4, 4.4, 1, '#e2553d'); },
    meet: (c) => { box(c, -1, -0.8, 2, 1.6, 2.5, '#c08e5f', 9); box(c, -0.8, -0.1, 1.6, 0.2, 9, '#8a6440'); const [x, y] = pt(-0.2, 0, 12); rrect(c, x - 6, y - 3, 9, 5, 1, '#fff'); rrect(c, x + 6, y - 1, 4, 5, 1, '#0f7c86'); },
    vend: (c, o) => { box(c, -0.4, -0.4, 0.8, 0.8, 34, o.col || '#d2452f'); c.save(); const [x, y] = pt(-0.4, 0.4, 34); c.transform(1, 0.5, 0, 1, x, y); rrect(c, 2.5, 4, 14, 20, 1, '#fbeecb'); for (let i = 0; i < 9; i++) { c.fillStyle = ['#e2553d', '#0f7c86', '#e0a524'][i % 3]; c.fillRect(4.2 + (i % 3) * 4, 6 + Math.floor(i / 3) * 6, 2.8, 4); } c.restore(); },
    counter: (c) => { box(c, -0.5, -0.4, 1, 0.8, 15, '#f2ede2'); box(c, -0.2, -0.2, 0.4, 0.4, 9, '#39424f', 15); },
    cab: (c, o) => { box(c, -0.45, -0.3, 0.9, 0.6, 26, o.col || '#a9b3bd'); const [x, y] = pt(-0.45, 0.3, 26); c.save(); c.transform(1, 0.5, 0, 1, x, y); c.fillStyle = '#ffffff55'; for (let i = 0; i < 3; i++) c.fillRect(2, 3 + i * 8, 17, 5.4); c.restore(); },
    rack: (c) => { box(c, -0.42, -0.4, 0.84, 0.8, 38, '#2b3340'); const [x, y] = pt(-0.42, 0.4, 38); c.save(); c.transform(1, 0.5, 0, 1, x, y); for (let i = 0; i < 6; i++) { c.fillStyle = '#475264'; c.fillRect(2, 3 + i * 5.6, 16, 4); c.fillStyle = i % 2 ? '#5fe0a8' : '#ffd166'; c.fillRect(14, 4 + i * 5.6, 2, 2); } c.restore(); },
    board: (c) => { const [x, y] = pt(-0.6, 0, 0); c.save(); c.transform(1, 0.5, 0, 1, x, y); c.fillStyle = '#8b919c'; c.fillRect(2, -12, 2, 12); c.fillRect(28, -12, 2, 12); rrect(c, 0, -36, 32, 25, 1.5, '#8b919c'); c.fillStyle = '#fff'; c.fillRect(1.6, -34.4, 28.8, 21.8); c.strokeStyle = '#0f7c86'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(5, -19); c.lineTo(11, -25); c.lineTo(17, -22); c.lineTo(26, -30); c.stroke(); c.restore(); },
    recep: (c) => { box(c, -1, -0.35, 2, 0.7, 15, '#c08e5f'); box(c, -1.05, -0.4, 2.1, 0.8, 2, '#f4efe4', 15); },
    crate: (c) => { box(c, -0.35, -0.35, 0.7, 0.7, 14, '#c99a62'); },
    cone: (c) => { poly(c, [[-5, 0], [5, 0], [1.4, -14], [-1.4, -14]], '#f08c2e'); c.fillStyle = '#fff'; c.fillRect(-3.2, -8, 6.4, 2.6); rrect(c, -7, -1.4, 14, 2.6, 1, '#d2701c'); },
  };
  const furn = (k, o = {}) => sprite('f' + k + JSON.stringify(o), 100, 90, 50, 60, (c) => F[k](c, o));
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
        for (const x of id === 'dir' ? [1] : deskXs(r)) { items.push(item('desk1', x, cy + 1, { col: id === 'dir' ? '#a8703f' : WOOD })); block.add(x + ',' + (cy + 1)); }
      }
      add('plant', 0, 0); add('cab', 3, 0, { col: '#8a6440' }); add('cab', 7, 0, { col: '#d59ab7' }); add('cab', 10, 0); add('plant', 13, 0);
      add('rack', 10, 7); add('crate', 13, 7);
      add('recep', 1, 10); block.add('0,10'); add('plant', 0, 12); add('vend', 3, 12, { col: '#0f7c86' }); add('cab', 7, 12);
      add('board', 11, 9); add('plant', 13, 12);
      return { block, edges, items: sorted(items) };
    })(),
    ops: (() => {
      const block = new Set(), edges = new Set(), items = [];
      const add = (k, x, y, o) => { items.push(item(k, x, y, o)); block.add(x + ',' + y); };
      for (let y = 0; y < GY; y++) if (y !== 3 && y !== 5 && y !== 10) edges.add(`3,${y}|4,${y}`);
      for (let x = 0; x < 4; x++) { edges.add(`${x},3|${x},4`); edges.add(`${x},7|${x},8`); }
      for (let x = 0; x < 3; x++) add('desk1', x, 2, { col: x === 1 ? '#a8703f' : WOOD });
      add('meet', 1.5, 6); for (const k of ['1,6', '2,6', '1,5', '2,5']) block.add(k);
      add('vend', 0, 8, {}); add('vend', 0, 9, { col: '#0f7c86' }); add('counter', 1, 8); add('counter', 2, 8);
      add('table', 1, 11); add('table', 3, 12); add('plant', 0, 12); add('plant', 13, 0); add('plant', 13, 12);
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
      const base = { id: p.id, look: p.look, role: p.role };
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
      let left = dt * (a.kindSpeed || 3.4) * (speed >= 3 ? 2.1 : 1);
      while (left > 0 && a.path.length) {
        const [tx, ty] = a.path[0], dx = tx - a.x, dy = ty - a.y, d = Math.hypot(dx, dy);
        if (d > 0.001) { a.vx = dx; a.vy = dy; }
        if (d <= left) { a.x = tx; a.y = ty; a.path.shift(); left -= d; } else { a.x += (dx / d) * left; a.y += (dy / d) * left; left = 0; }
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
  const LW = (GX + GY) * HW + 24, LH = (GX + GY) * HH + WALL + SLAB + 20, LX = GY * HW + 12, LY = WALL + 8;
  function wallText(c, text, x, y, size, col, dirY, max) {
    c.save(); c.transform(1, dirY * 0.5, 0, 1, x, y);
    c.font = `600 ${size}px "Barlow Condensed", sans-serif`; c.fillStyle = col; c.textBaseline = 'middle'; c.fillText(text, 0, 0, max); c.restore();
  }
  function layerKey(f, i) {
    const S = Sim.S;
    return [i, f.build > 0 ? 'b' : 'o', fontsReady, f.pods.map((p) => [p.fit, p.day, p.night].join('/')).join('|'), f.kind === 'support' ? Object.keys(D.DEPTS).map((d) => (Sim.deptStaff(d).length ? 1 : 0)).join('') + Object.keys(S.upgrades).length : ''].join('~');
  }
  let fontsReady = 0;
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
    const raw = f.build > 0, base = raw ? '#b9b2a7' : f.kind === 'support' ? '#ead9bf' : '#dfe3e0';
    /* slab */
    poly(c, [pt(0, GY), pt(GX, GY), pt(GX, GY, -SLAB), pt(0, GY, -SLAB)], raw ? '#8c857a' : '#0b5560');
    poly(c, [pt(GX, GY), pt(GX, 0), pt(GX, 0, -SLAB), pt(GX, GY, -SLAB)], raw ? '#766f65' : '#083f48');
    poly(c, [pt(0, 0), pt(GX, 0), pt(GX, GY), pt(0, GY)], base);
    const fill = (x, y, w, h, col) => poly(c, [pt(x, y), pt(x + w, y), pt(x + w, y + h), pt(x, y + h)], col);
    if (!raw) {
      const names = new Set();
      if (f.kind === 'support') {
        for (const [id, r] of Object.entries(SROOMS)) fill(r.x, r.y, r.w, r.h, shade(D.DEPTS[id]?.color || '#a8703f', id === 'dir' ? 0.6 : 0.72));
      } else {
        fill(0, 0, 4, 4, '#cdb596'); fill(0, 4, 4, 4, '#bcd0d2'); fill(0, 8, 4, 5, '#f0dfb4');
        c.fillStyle = '#e6d09b'; for (let a = 0; a < 4; a++) for (let b = 8; b < 13; b++) if ((a + b) % 2) fill(a, b, 1, 1, '#e8d199');
        f.pods.forEach((p, k) => {
          const y = 2 + k * 4, tm = Sim.team(p.day) || Sim.team(p.night), cn = tm && Sim.contract(tm.c);
          if (p.fit) fill(5 - 0.1, y - 0.1, 8.1, 3.2, cn ? shade(D.INDUSTRIES[cn.ind].color, 0.62) : '#c9cfcd');
          else { c.setLineDash([6, 5]); c.lineWidth = 1.6; poly(c, [pt(5, y), pt(13, y), pt(13, y + 3), pt(5, y + 3)], '#d3d7d3', '#7e8a8a'); c.setLineDash([]); }
          for (const id of [p.day, p.night]) { const t = Sim.team(id), cc = t && Sim.contract(t.c); if (cc) names.add(cc.name); }
        });
      }
      c.strokeStyle = 'rgba(40,50,60,.07)'; c.lineWidth = 0.7;
      for (let a = 1; a < GX; a++) { c.beginPath(); c.moveTo(...pt(a, 0)); c.lineTo(...pt(a, GY)); c.stroke(); }
      for (let b = 1; b < GY; b++) { c.beginPath(); c.moveTo(...pt(0, b)); c.lineTo(...pt(GX, b)); c.stroke(); }
      const label = `Floor ${f.n}` + (f.kind === 'support' ? '   Support services' : names.size ? '   ' + [...names].join(', ') : '   Available');
      const [lx, ly] = pt(0, GY, -SLAB / 2); wallText(c, label, lx + 8, ly + 4.4, 10.5, '#eafcff', 1, GX * HW - 20);
    } else { const [lx, ly] = pt(0, GY, -SLAB / 2); wallText(c, `Floor ${f.n}   Under construction`, lx + 8, ly + 4.4, 10.5, '#fff', 1); }
    if (raw) return;
    /* back walls with see-through windows */
    const wall = f.kind === 'support' ? '#f6ead6' : '#f3f4ef';
    const wallSeg = (a, b, along, col, h0, h1) => { const P = (t, z) => (along === 'x' ? pt(t, 0, z) : pt(0, t, z)); poly(c, [P(a, h0), P(b, h0), P(b, h1), P(a, h1)], col); };
    for (const [along, len, tone] of [['x', GX, 0], ['y', GY, -0.07]]) {
      const w = tone ? shade(wall, tone) : wall;
      wallSeg(0, len, along, w, 0, 14); wallSeg(0, len, along, w, 44, WALL);
      for (let a = 0; a < len; a++) { const lift = along === 'x' && a === 4; wallSeg(a, a + (lift ? 1 : 0.14), along, w, 14, 44); if (!lift) { wallSeg(a + 0.14, a + 1, along, 'rgba(200,235,245,.28)', 14, 44); } }
      wallSeg(0, len, along, shade(w.startsWith('#') ? w : '#dcd9d0', -0.18), WALL - 1.6, WALL);
    }
    /* elevator doors */
    const E = (t, z) => pt(4 + t, 0, z);
    poly(c, [E(0.06, 0), E(0.94, 0), E(0.94, 42), E(0.06, 42)], '#7b8794'); poly(c, [E(0.12, 0), E(0.49, 0), E(0.49, 39), E(0.12, 39)], '#c6d0d8'); poly(c, [E(0.51, 0), E(0.88, 0), E(0.88, 39), E(0.51, 39)], '#b3bfc9');
    const [ex, ey] = E(0.32, 49); wallText(c, String(f.n), ex + 2, ey + 1, 9, '#e2553d', 1);
    if (f.kind === 'ops') {
      /* wallboard on the back wall */
      const [bx, by] = pt(6, 0, 50); c.save(); c.transform(1, 0.5, 0, 1, bx, by); rrect(c, 0, 0, 132, 32, 2, '#12242a'); c.restore();
      f.pods.forEach((p, k) => {
        const [px, py] = pt(4.95, 2 + k * 4 + 3.1); wallText(c, `Bay ${k + 1}`, px + 2, py - 5, 9, p.fit ? '#2a3a4099' : '#4b5a5e', 1);
      });
    } else for (const [id, r] of Object.entries(SROOMS)) {
      const [px, py] = pt(r.x + 0.1, r.y + r.h - 0.12); wallText(c, r.name || D.DEPTS[id].name.replace(' and ', ' & '), px + 2, py - 5, 8.4, '#2a2f3acc', 1, r.w * HW - 6);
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
  const SKY = [[0, '#0c1d3a', '#1f3b5c'], [4.5, '#152a4c', '#3f4f73'], [6, '#5a6f9c', '#f2a07b'], [8, '#7cc0dc', '#f6e3c4'], [12, '#58b4df', '#cdeaf0'], [16, '#6cb3d6', '#f4dfb8'], [18, '#50609a', '#f58a5e'], [19.5, '#232f5c', '#a35a6c'], [21, '#0f2040', '#27466a'], [24, '#0c1d3a', '#1f3b5c']];
  let clock = 8;
  function sky(t) {
    let i = SKY.findIndex((s) => s[0] > t); if (i < 1) i = SKY.length - 1;
    const a = SKY[i - 1], b = SKY[i], k = (t - a[0]) / (b[0] - a[0]);
    return [1, 2].map((j) => mix(hex(a[j]), hex(b[j]), k));
  }
  const night = (t) => (t < 5 || t > 20 ? 1 : t < 7 ? (7 - t) / 2 : t > 18 ? (t - 18) / 2 : 0);
  const stars = Array.from({ length: 60 }, () => [Math.random(), Math.random() * 0.7, Math.random() * 1.2 + 0.4]);
  const towers = Array.from({ length: 16 }, (_, i) => ({ x: i * 78 - 620, w: 44 + ((i * 37) % 40), h: 120 + ((i * 71) % 230), s: i }));
  const cars = [{ x: -500, v: 60, k: 'jeep' }, { x: 100, v: 90, k: 'car', c: '#e2553d' }, { x: 420, v: 74, k: 'car', c: '#f4f1ea' }, { x: 700, v: -82, k: 'car', c: '#0f7c86' }, { x: 200, v: -58, k: 'bus' }];
  let rain = 0, party = 0;
  const CONFETTI = ['#e2553d', '#f0c75e', '#0f7c86', '#9cbf7f', '#c9a3cf'];
  const lit = [];

  function drawBackdrop(dt) {
    const [a, b] = sky(clock), n = night(clock), gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, css(a)); gr.addColorStop(1, css(b)); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    if (n > 0.2) { g.fillStyle = `rgba(255,255,255,${n * 0.8})`; for (const [x, y, r] of stars) g.fillRect(x * W, y * H, r, r); }
    const arc = ((clock + (n > 0.5 ? 6 : 18)) % 24) / 12 % 1;
    dot(g, W * (0.1 + arc * 0.8), H * (0.34 - Math.sin(arc * Math.PI) * 0.2), n > 0.5 ? 15 : 22, n > 0.5 ? '#f4efd8' : '#ffe9a8');
    /* distant skyline, half-speed parallax */
    g.save(); g.translate(W / 2 - cam.x * cam.z * 0.5, H / 2 + (470 - cam.y) * cam.z * 0.72); g.scale(cam.z * 1.25, cam.z * 1.25);
    for (const t of towers) {
      g.fillStyle = css(mix(b, [24, 44, 74], 0.42 + (t.s % 3) * 0.1)); g.fillRect(t.x, -t.h, t.w, t.h + 400);
      g.fillStyle = n > 0.3 ? `rgba(255,220,140,${0.5 * n})` : 'rgba(255,255,255,.13)';
      for (let y = 0; y < t.h / 16 - 1; y++) for (let x = 0; x < t.w / 12 - 1; x++) if ((x * 7 + y * 13 + t.s * 5) % 4 < 2) g.fillRect(t.x + 6 + x * 12, -t.h + 9 + y * 16, 5, 7);
    }
    g.restore();
  }
  function drawGround(dt) {
    const y0 = (GX + GY) * HH + SLAB, n = night(clock), T = (h) => css(mix(hex(h), [14, 26, 48], n * 0.55));
    g.fillStyle = T('#7fae7c'); g.fillRect(-1600, y0 - 150, 3200, 190);
    g.fillStyle = T('#d8d2c4'); g.fillRect(-1600, y0 + 8, 3200, 34);
    g.fillStyle = T('#4a5160'); g.fillRect(-1600, y0 + 42, 3200, 900);
    g.fillStyle = T('#f0e6c0'); for (let x = -1600; x < 1600; x += 70) g.fillRect(x, y0 + 92, 36, 4);
    g.fillStyle = T('#d8d2c4'); g.fillRect(-1600, y0 + 148, 3200, 900);
    for (const x of [-460, -372, 372, 462, 620, -640]) palm(x, y0 + 16, T);
    for (const v of cars) {
      if (!calm.matches) v.x += v.v * dt * Math.min(speed, 3); if (v.x > 1300) v.x = -1300; if (v.x < -1300) v.x = 1300;
      vehicle(v, v.x, y0 + (v.v > 0 ? 134 : 82), n);
    }
  }
  function palm(x, y, T) {
    g.strokeStyle = T('#8b6a48'); g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 6, y - 40, x - 2, y - 74); g.stroke();
    g.strokeStyle = T('#3f8a57'); g.lineWidth = 7; const s = calm.matches ? 0 : Math.sin(now * 1.3 + x) * 2;
    for (const [a, b] of [[-34, -8], [34, -6], [-26, -30], [28, -28], [-30, 10], [30, 12]]) { g.beginPath(); g.moveTo(x - 2, y - 74); g.quadraticCurveTo(x + a * 0.5, y - 84 + b * 0.6, x + a + s, y - 72 + b); g.stroke(); }
  }
  function vehicle(v, x, y, n) {
    g.save(); g.translate(x, y); if (v.v < 0) g.scale(-1, 1);
    const wheels = (a) => a.forEach((q) => { dot(g, q, 0, 6, '#20242e'); dot(g, q, 0, 2.6, '#aab2bc'); });
    if (v.k === 'jeep') {
      rrect(g, -44, -32, 74, 28, 4, '#d23f57'); rrect(g, 24, -20, 22, 16, 4, '#c9d2d9'); rrect(g, -44, -20, 74, 5, 0, '#f0c75e'); rrect(g, -44, -12, 74, 3, 0, '#3f8fc0');
      for (let i = 0; i < 4; i++) rrect(g, -38 + i * 16, -29, 12, 8, 2, n > 0.4 ? '#ffe6a0' : '#cfeaf2'); rrect(g, -46, -36, 80, 5, 2, '#e9e2d0'); wheels([-28, 30]);
    } else if (v.k === 'bus') { rrect(g, -58, -44, 116, 40, 5, '#0f7c86'); rrect(g, -58, -16, 116, 4, 0, '#f4f1ea'); for (let i = 0; i < 6; i++) rrect(g, -52 + i * 18, -38, 14, 14, 2, n > 0.4 ? '#ffe6a0' : '#cfeaf2'); wheels([-36, 36]); }
    else { rrect(g, -26, -16, 54, 13, 5, v.c); rrect(g, -15, -26, 30, 14, 6, v.c); rrect(g, -11, -23, 11, 9, 2, '#cfeaf2'); rrect(g, 2, -23, 10, 9, 2, '#cfeaf2'); wheels([-14, 16]); }
    if (n > 0.4) { g.fillStyle = 'rgba(255,240,180,.25)'; poly(g, [[44, -10], [110, -22], [110, 4]], 'rgba(255,240,180,.22)'); }
    g.restore();
  }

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
    const [x, y] = iso(a.x + 0, a.y + 0), py = y + HH, h = a.h; /* tile centre */
    const moving = a.path && a.path.length && a.wait <= 0;
    let back = false, flip = false, pose = 'stand', fr = 0;
    if (moving) {
      pose = 'walk'; fr = calm.matches ? 0 : ((now * 9 + a.ph) | 0) % 4;
      const vx = a.vx || 0, vy = a.vy || 0; back = vx + vy < 0; flip = vx - vy > 0;
    } else if (a.st === 'home' && h.sit) { pose = 'sit'; back = !!h.back; flip = !!h.back; fr = calm.matches ? 0 : ((now * 3.2 + a.ph) | 0) % 2; }
    else { flip = ((now / 5 + a.ph) | 0) % 2 === 0; }
    put(personSprite(a.h.look, h.kind, pose, back, fr), x, py, flip);
    if (h.kind === 'fac' && pose !== 'sit') { g.strokeStyle = '#a8703f'; g.lineWidth = 1.6; const s = moving ? Math.sin(now * 8) * 3 : 0; g.beginPath(); g.moveTo(x - 6, py - 22); g.lineTo(x - 11 + s, py + 1); g.stroke(); rrect(g, x - 15 + s, py, 8, 3, 1, '#e9e2d0'); }
    if (h.kind === 'you') { g.font = '700 9px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; rrect(g, x - 10, py - 52, 20, 11, 4, '#e2553d'); g.fillStyle = '#fff'; g.fillText('You', x, py - 43.6); g.textAlign = 'left'; }
    else if (a.bub && (cam.z >= 0.32 || a.bub === 'mad')) drawBubble(a, x, py - 36);
    a.sx = x; a.sy = py;
  }
  function drawFloor(f, i, dt) {
    const S = Sim.S;
    g.drawImage(layer(f, i), -LX, -LY, LW, LH);
    if (f.build > 0) {
      const list = [];
      for (const a of actors.values()) if (a.f === i && a.wait <= 0) list.push({ d: a.x + a.y, a });
      for (const [k, x, y] of [['crate', 2, 9], ['crate', 3, 9], ['crate', 10, 3], ['cone', 7, 11], ['cone', 12, 6], ['cone', 1, 2]]) list.push(item(k, x, y));
      sorted(list).forEach(drawItem);
      g.strokeStyle = '#d99a1c'; g.lineWidth = 2.4;
      for (let k = 0; k <= 7; k++) { const p = pt(k * 2, 0), q = pt(k * 2, 0, 60); g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.stroke(); }
      for (const z of [30, 60]) { g.beginPath(); g.moveTo(...pt(0, GY, z)); g.lineTo(...pt(0, 0, z)); g.lineTo(...pt(GX, 0, z)); g.stroke(); }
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
        const y = 3 + k * 4, tm = Sim.team(p.day) || Sim.team(p.night), cn = tm && Sim.contract(tm.c), tint = cn ? D.INDUSTRIES[cn.ind].color : '#9aa5a8';
        for (let x = 5; x <= 10; x++) {
          const u = occ.has(x + ',' + (y - 1)), v = occ.has(x + ',' + (y + 1));
          list.push(item('desk2', x, y, { tint, on: u ? 1 : 0, on2: v && !S.outage ? 1 : 0 }));
          if (!u) list.push(item('chair', x, y - 1)); if (!v) list.push(item('chair', x, y + 1));
        }
        list.push(item('desk1', 12, y, { col: '#e8c39e' })); if (!occ.has('12,' + (y - 1))) list.push(item('chair', 12, y - 1));
      });
      drawWallboard(f);
    }
    sorted(list).forEach(drawItem);
    if (f.kind === 'ops') f.pods.forEach((p, k) => {
      if (p.fit) return;
      const [x, y] = pt(9, 3.5 + k * 4); rrect(g, x - 62, y - 15, 124, 30, 15, '#fff'); g.fillStyle = '#083f48'; g.font = '600 15px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.fillText(`Fit out bay: $${Sim.podCost().toLocaleString('en-US')}`, x, y + 5); g.textAlign = 'left';
    });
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
  function drawItem(it) {
    if (it.a) return drawActor(it.a);
    if (it.glass) {
      if (cam.z < 0.32) return; /* too small to see from this far out */
      const [[ax, ay], [bx, by]] = it.glass, z = 17;
      poly(g, [[ax, ay], [bx, by], [bx, by - z], [ax, ay - z]], 'rgba(190,226,232,.42)');
      g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(ax, ay - z); g.lineTo(bx, by - z); g.stroke();
      return;
    }
    const [x, y] = iso(it.x, it.y); put(furn(it.k, it.o), x, y + HH);
  }
  let liftZ = 0, liftT = 0;
  function drawShaft(n, dt) {
    const [x, y] = pt(4.5, 0), top = floorY(View.playing ? n : n - 1) - 40, col = 'rgba(8,63,72,.55)';
    g.fillStyle = col; g.fillRect(x - 15, y + top, 30, -top - 40);
    g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x - 15, y + top, 2, -top - 40); g.fillRect(x + 13, y + top, 2, -top - 40);
    if ((liftT -= dt) < 0) { liftT = 3 + Math.random() * 3; liftZ = (Math.random() * n) | 0; }
    drawShaft.z = (drawShaft.z ?? 0) + (floorY(liftZ) - (drawShaft.z ?? 0)) * Math.min(1, dt * 1.5);
    rrect(g, x - 12, y + drawShaft.z - 42, 24, 40, 3, '#ffe9b0'); g.fillStyle = '#7b8794'; g.fillRect(x - 0.7, y + drawShaft.z - 42, 1.4, 40);
    /* corner columns tie the floors together */
    for (const [cx, cy] of [pt(0, GY), pt(GX, 0)]) { g.fillStyle = 'rgba(8,63,72,.8)'; g.fillRect(cx - 3, cy + floorY(n - 1), 6, -floorY(n - 1)); }
  }
  function drawGhost(n) {
    if (!View.playing || n > D.MAX_OPS_FLOORS || Sim.S.floors.some((f) => f.build > 0)) return;
    g.setLineDash([12, 9]); g.lineWidth = 3; poly(g, [pt(0, 0), pt(GX, 0), pt(GX, GY), pt(0, GY)], 'rgba(255,255,255,.16)', 'rgba(255,255,255,.85)'); g.setLineDash([]);
    rrect(g, -108, 136, 216, 48, 24, '#fff'); g.fillStyle = '#083f48'; g.textAlign = 'center'; g.font = '700 22px "Barlow Condensed", sans-serif'; g.fillText(`Build floor ${n + 1}: $${Sim.floorCost().toLocaleString('en-US')}`, 0, 167); g.textAlign = 'left';
  }

  /* ---------- camera ---------- */
  let safe = { top: 96, bottom: 120 };
  const fitZ = () => Math.min(1.1, (W - 12) / ((GX + GY) * HW + 8));
  function limits() {
    const n = Sim.S.floors.length, z = cam.z;
    cam.z = Math.max(fitZ() * 0.36, Math.min(3, z));
    const half = (H / 2) / cam.z;
    const top = floorY(n) - 80, bot = (GX + GY) * HH + 190;
    cam.y = bot - top < half * 2 ? (top + bot) / 2 : Math.max(top + half * 0.6, Math.min(bot - half * 0.75, cam.y));
    const wide = Math.max(60, 420 - W / 2 / cam.z + 120); cam.x = Math.max(-wide, Math.min(wide, cam.x));
  }
  const centerY = (i) => floorY(i) + 150 + (safe.bottom - safe.top) / 2 / cam.z;
  function focus(i, z) { if (z) cam.z = z; cam.ty = i; cam.vy = cam.vx = 0; if (calm.matches) { cam.y = centerY(i); cam.x = 0; cam.ty = null; } }
  function currentFloor() { const y = cam.y - (safe.bottom - safe.top) / 2 / cam.z; return Math.max(0, Math.min(Sim.S.floors.length - 1, Math.round((150 - y) / FH))); }

  let last = 0, shown = -1;
  function frame(ts) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.06, (ts - last) / 1000 || 0.016); last = ts;
    if (!Sim.S || document.hidden) return;
    now += dt;
    const S = Sim.S, target = S.hour + Main.progress();
    let diff = target - clock; if (diff < -12) diff += 24; if (diff > 12) diff -= 24;
    clock = (clock + diff * Math.min(1, dt * 5) + 24) % 24;
    if (speed > 0) for (const a of [...actors.values()]) step(a, dt);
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
  function zoomAt(px, py, k) { const [a, b] = toWorld(px, py); cam.z = Math.max(fitZ() * 0.36, Math.min(3, cam.z * k)); const [c, d] = toWorld(px, py); cam.x += a - c; cam.y += b - d; cam.ty = null; }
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
      for (const a of actors.values()) if (a.f === i && a.sx != null) { const d = Math.hypot(a.sx - x, (a.sy - 18 - ly) * 0.75); if (d < r) { r = d; best = a; } }
      if (best) { onPick({ type: 'person', id: best.id, role: best.h.role }); return; }
      if (u > 0 && v > 0 && u < GX && v < GY) {
        const f = S.floors[i];
        if (f.kind === 'ops' && !f.build && u >= 4.8) { onPick({ type: 'bay', fi: i, pi: Math.max(0, Math.min(2, Math.floor((v - 1.5) / 4))) }); return; }
        if (f.kind === 'support') { const r2 = Object.entries(SROOMS).find(([, q]) => u >= q.x && u < q.x + q.w && v >= q.y && v < q.y + q.h); if (r2) { onPick({ type: 'dept', id: r2[0] }); return; } }
        onPick({ type: 'floor', fi: i }); return;
      }
    }
  }
  function resize() { dpr = Math.min(devicePixelRatio || 1, 2.5); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; }
  addEventListener('resize', () => { resize(); if (Sim.S) focus(currentFloor()); });

  /* head-and-shoulders portrait for the interface */
  const faces = new Map();
  function face(p) {
    const kind = p.role === 'staff' || p.role === 'head' ? 'staff' : p.role, k = p.look + kind;
    if (!faces.has(k)) { const c = document.createElement('canvas'); c.width = c.height = 96; const x = c.getContext('2d'); x.scale(4.6, 4.6); x.translate(10.5, 37.5); paintPerson(x, p.look, kind, 'stand', false, 0); faces.set(k, c.toDataURL()); }
    return faces.get(k);
  }

  return {
    start() { resize(); actors.clear(); seatMemo.clear(); clock = Sim.S.hour; cam.z = fitZ(); focus(Math.min(1, Sim.S.floors.length - 1)); cam.y = centerY(1); sync(true); if (!View.running) { View.running = true; requestAnimationFrame(frame); } document.fonts?.ready.then(() => { fontsReady = 1; }); },
    sync, focus, face, currentFloor, get actors() { return actors; }, cam, bubble: (id, k) => { const a = actors.get(id); if (a) bubble(a, k, 3); },
    storm(t) { rain = t; },
    /* confetti, and most of the floor smiling (or not) */
    party(good) { if (good) party = 6; for (const a of actors.values()) if (Math.random() < 0.6 && a.h.kind !== 'visitor') bubble(a, good ? 'joy' : 'mad', 2 + Math.random() * 4); }, setSpeed(s) { speed = s; }, setSafe(s) { safe = s; }, onPick(f) { onPick = f; }, onFloor(f) { onFloor = f; }, path, isBlocked,
  };
})();
