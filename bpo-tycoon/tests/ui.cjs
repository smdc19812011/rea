// Browser smoke test: node tests/ui.cjs  (needs Playwright). Plays the opening through real taps.
const { chromium } = require('playwright'), path = require('path'), assert = require('assert');
const url = process.env.URL || 'file://' + path.join(__dirname, '../app/src/main/assets/www/index.html');
(async () => {
  const b = await chromium.launch(), errors = [];
  const ctx = await b.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true });
  const p = await ctx.newPage(); p.setDefaultTimeout(9000);
  p.on('pageerror', (e) => errors.push(e.message));
  const tab = async (t) => { if (await p.locator('#sheet').isVisible()) await p.tap('[aria-label=Close]'); await p.tap(`#tabs >> text=${t}`); };
  await p.goto(url);
  await p.fill('#in-site', '<b>X</b>'); await p.tap('text=Open the site');
  await tab('Clients'); await p.tap('.bids button >> nth=1');
  await p.tap('[aria-label="Fastest"]');
  await p.waitForFunction(() => Sim.S.contracts.length === 1);
  await p.tap('[aria-label="Pause"]');
  await tab('People'); await p.tap('#body .node.open >> nth=0'); await p.tap('#body >> text=/^Hire for/ >> nth=0');
  await tab('People'); for (let i = 0; i < 6 && await p.locator('text=/^Fill .* for me/').count(); i++) { await p.tap('text=/^Fill .* for me/'); await p.evaluate(() => { Sim.S.cands = {}; }); }
  assert.equal(await p.evaluate(() => Sim.vacantLeads().length), 0);
  assert(await p.evaluate(() => document.getElementById('body').textContent.includes('<b>X</b>')), 'site name is shown as text');
  await tab('Support'); await p.tap('#body .node >> nth=3'); for (let i = 0; i < 3 && !(await p.evaluate(() => Sim.deptStaff('qa').length)); i++) await p.tap('#body >> text=/^Hire for/ >> nth=0'); // candidates may decline
  assert(await p.evaluate(() => Sim.deptStaff('qa').length === 1));
  await p.evaluate(() => { for (let i = 0; i < 24 * 14; i++) { if (Sim.S.event) UI.closeModal(), Sim.answerEvent(0); Sim.tick(); } if (Sim.S.event) UI.closeModal(), Sim.answerEvent(0); });
  const live = await p.evaluate(() => ({ live: Sim.S.contracts[0]?.isLive, agents: Sim.byRole('agent').length, goals: Sim.S.goals }));
  assert(live.live && live.agents >= 10, JSON.stringify(live));
  // every page renders and nothing overflows sideways
  for (const t of ['Clients', 'People', 'Support', 'Site', 'Money']) {
    await tab(t);
    const w = await p.evaluate(() => { const s = document.getElementById('body'); return [s.scrollWidth - s.clientWidth, /undefined|NaN|\[object/.test(s.textContent)]; });
    assert(w[0] <= 0 && !w[1], `${t} ${w}`);
  }
  await tab('People');
  const clean = async (n) => { const w = await p.evaluate(() => { const s = document.getElementById('body'); return [s.scrollWidth - s.clientWidth, /undefined|NaN|\[object/.test(s.textContent)]; }); assert(w[0] <= 0 && !w[1], `${n} ${w}`); };
  for (const v of ['Roster', 'Culture', 'Rules', 'Pay']) { await p.tap(`.seg >> text=${v}`); await clean(v); }
  const f0 = await p.evaluate(() => Sim.forecast()); await p.tap('[aria-label="Raise agents"]'); await p.tap('[aria-label="Raise agents"]');
  const f1 = await p.evaluate(() => Sim.forecast()); assert(f1.accept > f0.accept && f1.stay90 > f0.stay90, 'higher pay predicts better hiring and retention');
  await p.tap('#body >> text=/^Health insurance/'); assert(await p.evaluate(() => Sim.S.ben.hmo === true));
  await p.tap('.seg >> text=Culture'); await p.tap('#body >> text=Pizza on the floor'); assert(await p.evaluate(() => Sim.activityWait('pizza') === 6 && Sim.S.fun > 0));
  await tab('Clients'); await p.tap('#body .node >> nth=0'); await clean('client'); await p.tap('[aria-label="Raise per agent"]'); assert(await p.evaluate(() => Sim.S.contracts[0].prem === 1));
  // a version 1.0 save still loads and plays on
  const oldSave = require('fs').readFileSync(path.join(__dirname, 'save-1.0.json'), 'utf8');
  await p.evaluate((o) => { const now = Sim.save(); Sim.load(o); for (let i = 0; i < 24 * 20; i++) { if (Sim.S.event) Sim.answerEvent(0); Sim.tick(); } if (!Number.isFinite(Sim.S.cash) || Sim.S.policy.pay !== undefined || !Sim.staff().every((q) => q.eng >= 0)) throw new Error('old save broke'); Sim.load(now); UI.closeModal(); }, oldSave);
  // every seat on every floor is reachable from the elevator
  const stuck = await p.evaluate(() => {
    const bad = []; Sim.S.floors[1].pods.forEach((x) => { x.fit = true; });
    for (let k = 0; k < 3; k++) for (const y of [2 + k * 4, 4 + k * 4]) for (let x = 5; x <= 10; x++) if (!View.path(1, 4, 0, x, y)) bad.push([1, x, y]);
    for (const [x, y] of [[1, 1], [6, 1], [9, 1], [12, 1], [1, 5], [6, 5], [10, 5], [13, 5], [2, 11], [6, 10], [8, 10], [12, 12], [5, 3], [9, 7], [6, 12]]) if (!View.path(0, 4, 0, x, y)) bad.push([0, x, y]);
    for (const [x, y] of [[1, 1], [0, 5], [2, 11], [12, 2], [12, 6], [12, 10]]) if (!View.path(1, 4, 0, x, y)) bad.push([1, x, y]);
    return bad;
  });
  assert.deepEqual(stuck, []);
  // someone called back while leaving returns to their own seat, even from another floor
  // (the clock is held, otherwise the shift can end before the last of them has walked back)
  await p.evaluate(() => { Sim.S.nextEvent = 9999; Main.setSpeed(0); while (Sim.S.hour !== 10) Sim.tick(); View.sync(true); UI.close(); Main.setSpeed(3); window.realTick = Sim.tick; Sim.tick = () => {};
    for (const a of View.actors.values()) if (a.h.kind === 'agent' && a.h.f === 1) { a.f = 0; [a.x, a.y] = a.id % 2 ? [4, 0] : [8, 12]; a.st = 'exit'; a.path = []; } View.sync(); });
  await p.waitForFunction(() => { const l = [...View.actors.values()].filter((a) => a.h.kind === 'agent' && a.h.f === 1); return l.length > 5 && l.filter((a) => a.f === 1 && a.st === 'home' && a.x === a.h.x && a.y === a.h.y).length > l.length * 0.8; });
  await p.evaluate(() => { Main.setSpeed(0); Sim.tick = window.realTick; });
  // events: dialog blocks the page behind it; back button and save/resume work
  await p.evaluate(() => { Sim.S.event = 'ghost'; UI.event(D.EVENTS.find((e) => e.id === 'ghost')); });
  assert(await p.evaluate(() => document.getElementById('tabs').inert)); await p.tap('.dialog .opt >> nth=0');
  assert(await p.evaluate(() => !document.getElementById('tabs').inert && !Sim.S.event));
  // every sprite the game can ask for was rendered, and every file loads
  const gone = await p.evaluate(async () => {
    const bad = [], files = new Set(['props', 'big', 'ops', 'support', 'raw', 'city_day', 'city_night', 'sky_day', 'sky_dusk', 'sky_night']);
    for (const [job, v] of Object.entries(ART.cast)) for (const id of [...v.f, ...v.m]) {
      files.add(id); files.add(id + '-face');
      const need = ['walkF', 'walkB', 'idle', ...(['trn', 'som', 'guard', 'hat', 'sme'].includes(job) ? [] : ['sitF']), ...(job === 'agent' ? ['sitB'] : [])];
      for (const n of need) if (!ART.people[id]?.[n]?.length) bad.push(job + ' ' + id + ' ' + n);
    }
    for (const t of ['none', ...Object.keys(D.INDUSTRIES)]) for (let i = 0; i < 4; i++) if (!ART.props[`desk2_${t}_${i}`]) bad.push('desk2_' + t + i);
    for (const k of View.propNames) if (!ART.props[k]) bad.push(k);
    for (const n of D.FEMALE) if (!D.NAMES.first.includes(n)) bad.push(n);
    await Promise.all([...files].map((f) => { const i = new Image(); i.src = `art/${f}.webp`; return i.decode().catch(() => bad.push(f)); }));
    return bad;
  });
  assert.deepEqual(gone, []);
  await tab('Site'); assert.equal(await p.evaluate(() => onAndroidBack()), true); assert.equal(await p.evaluate(() => onAndroidBack()), false);
  const before = await p.evaluate(() => { Main.setSpeed(0); Main.save(); return [Sim.S.day, Math.round(Sim.S.cash)]; });
  await p.reload(); await p.tap('text=/^Continue/');
  assert.deepEqual(await p.evaluate(() => [Sim.S.day, Math.round(Sim.S.cash)]), before);
  await p.evaluate(() => { Main.setSpeed(0); Sim.S.cash = -9e5; Sim.S.nextEvent = 9999; for (let i = 0; i < 24 * 13; i++) Sim.tick(); });
  await p.tap('text=Start a new site'); assert(await p.locator('#in-site').isVisible());
  assert.deepEqual(errors, []);
  await b.close(); console.log('ui ok');
})().catch((e) => { console.error(e); process.exit(1); });
