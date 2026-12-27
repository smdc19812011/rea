// Browser smoke test: node tests/ui.cjs  (needs Playwright). Plays the opening through real taps.
const { chromium } = require('playwright'), path = require('path'), assert = require('assert');
const url = process.env.URL || 'file://' + path.join(__dirname, '../app/src/main/assets/www/index.html');
(async () => {
  const b = await chromium.launch(), errors = [];
  const ctx = await b.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true });
  const p = await ctx.newPage(); p.setDefaultTimeout(9000);
  p.on('pageerror', (e) => errors.push(e.message));
  const tab = async (t) => { if (await p.locator('#sheet').isVisible()) await p.tap('[aria-label=Close]'); await p.tap(`#tabs >> text=${t}`); };
  const go = (a, ...v) => p.tap(`[data-act="${a}"]` + v.map((x, i) => `[data-${'abc'[i]}="${x}"]`).join('')); // tap a button by what it does
  const home = () => p.evaluate(() => { UI.close(); UI.closeModal(); Main.title(); });
  const cards = async () => { for (let i = 0; i < 9 && await p.evaluate(() => UI.modalOpen); i++) await p.tap('.dialog .btn, .dialog .opt'); assert(!(await p.evaluate(() => UI.modalOpen)), 'cards can be closed'); };
  const dialogFits = async (n) => { const w = await p.evaluate(() => { const s = document.querySelector('.dialog'); return [s.scrollWidth - s.clientWidth, /undefined|NaN|\[object/.test(s.textContent)]; }); assert(w[0] <= 0 && !w[1], `${n} ${w}`); };
  const oldSave = require('fs').readFileSync(path.join(__dirname, 'save-1.0.json'), 'utf8');
  await p.goto(url);
  // the home screen's demo site touches no save
  assert.deepEqual(await p.evaluate(() => [Sim.S.mode, Main.slot, Object.keys(localStorage).filter((k) => /^s/.test(k)).length, Main.save()]), ['free', -1, 0, false]);
  await dialogFits('home'); await go('bank', 'free'); await dialogFits('free bank');
  await p.fill('#in-site', '<b>X</b>'); await p.tap('text=Open the site');
  assert.deepEqual(await p.evaluate(() => [Main.slot, Saves.list('free')[0].site]), [0, '<b>X</b>']);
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
  // (the clock is held and everyone is at work; each must be seen at the desk once, as they also take breaks)
  await p.evaluate(() => { Sim.S.nextEvent = Sim.S.nextAsk = 9999; Main.setSpeed(0); while (Sim.S.hour !== 10) Sim.tick(); for (const q of Sim.byRole('agent')) Object.assign(q, { st: 'active', out: 0, away: 0, late: 0 }); window.back = new Set(); View.sync(true); UI.close(); Main.setSpeed(3); window.realTick = Sim.tick; Sim.tick = () => {};
    for (const a of View.actors.values()) if (a.h.kind === 'agent' && a.h.f === 1) { a.f = 0; [a.x, a.y] = a.id % 2 ? [4, 0] : [8, 12]; a.st = 'exit'; a.path = []; } View.sync(); });
  await p.waitForFunction(() => { const l = [...View.actors.values()].filter((a) => a.h.kind === 'agent' && a.h.f === 1); for (const a of l) if (a.f === 1 && a.st === 'home' && a.x === a.h.x && a.y === a.h.y) back.add(a.id); return l.length > 5 && l.every((a) => back.has(a.id)); });
  await p.evaluate(() => { Main.setSpeed(0); Sim.tick = window.realTick; });
  // events: dialog blocks the page behind it; back button and save/resume work
  await p.evaluate(() => { Sim.S.event = 'ghost'; UI.next(); });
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
  // a person brings a decision: the dialog names them, holds the clock and closes on an answer
  const who = await p.evaluate(() => { Main.setSpeed(0); const q = Sim.byRole('agent').find((x) => x.st === 'active'); Sim.S.askd = { k: 'raise', id: q.id, q: null }; Sim.S.event = 'ask'; UI.next(); return q.name; });
  assert((await p.locator('.dialog').textContent()).includes(who)); await dialogFits('ask');
  await p.tap('.dialog .opt >> nth=0'); assert(await p.evaluate(() => !Sim.S.event && !Sim.S.askd && !UI.modalOpen));
  await go('open', 'world'); await clean('world');
  // copy to a slot; replacing one takes two taps
  const page = (n) => p.evaluate((x) => { UI.close(); UI.page(x); }, n), slotDay = (i) => p.evaluate((n) => Saves.list('free')[n]?.day, i);
  await page('saves'); await clean('saves'); await go('copy', 3); assert.equal(await slotDay(3), before[0]);
  await p.evaluate(() => { Sim.S.day++; }); await page('saves');
  await go('arm', 'copy:3'); assert.equal(await slotDay(3), before[0], 'one tap replaces nothing');
  await go('arm', 'copy:3'); assert.equal(await slotDay(3), before[0] + 1);
  assert.equal(await p.evaluate(() => Main.slot), 0, 'a copy does not move the running game');
  // full storage: the old content stays and the player hears about it once
  const full = await p.evaluate(() => {
    const k = 'sd-free-0', old = localStorage.getItem(k), real = Storage.prototype.setItem, toast = UI.toast; let n = 0;
    Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; UI.toast = () => { n++; };
    const r = [Main.save(), Main.save(), n, Main.copyTo(3), n, Main.saveOk, localStorage.getItem(k) === old];
    Storage.prototype.setItem = real; UI.toast = toast; return [...r, Main.save(), Main.saveOk];
  });
  assert.deepEqual(full, [false, false, 1, false, 2, false, true, true, true]);
  // losing clears the running slot only
  await p.evaluate(() => { UI.close(); Main.setSpeed(0); Sim.S.cash = -9e5; Sim.S.nextEvent = Sim.S.nextAsk = 9999; for (let i = 0; i < 24 * 13; i++) Sim.tick(); });
  assert.deepEqual(await p.evaluate(() => [Sim.S.ended, Saves.list('free').map((x) => +!!x).join('')]), ['cash', '0001000000']);
  await go('menu0'); await go('bank', 'free'); assert(await p.locator('#in-site').isVisible());
  // a damaged slot is listed, cannot hurt the list, and can be deleted with two taps
  await p.evaluate(() => { localStorage.setItem('sd-free-5', 'x'); localStorage.setItem('sd-free-6', '{"site":"Cut","day":3,"at":1}\n{"v":1,"staff":{'); localStorage.setItem('sd-free-7', '{"site":"Odd","day":3,"cash":1,"hc":1,"at":1}\n{"v":1}'); UI.bank('free'); });
  await dialogFits('damaged'); assert.equal(await p.locator('text=Damaged save').count(), 2);
  assert(await p.locator('[data-act=load][data-b="5"]').isDisabled());
  await go('load', 'free', 7); assert(await p.evaluate(() => UI.modalOpen && !View.playing && Main.slot === -1 && document.body.textContent.includes('This save cannot be read. You can delete it.')), 'a bad save does not start'); await p.evaluate(() => UI.bank('free'));
  await go('arm', 'del:5'); assert(await p.evaluate(() => Saves.list('free')[5])); await go('arm', 'del:5'); assert.equal(await p.evaluate(() => Saves.list('free')[5]), null);
  // ten slots per mode, separate from each other; a full bank refuses a new game
  await p.evaluate(() => { const k = localStorage.getItem('sd-free-3'); for (let i = 0; i < 10; i++) localStorage.setItem('sd-free-' + i, k); UI.bank('free'); });
  assert(await p.locator('[data-act=start]').isDisabled()); assert.equal(await p.evaluate(() => Main.begin('free', null, 'No', 'No')), false);
  assert.deepEqual(await p.evaluate(() => [Main.slot, ...Saves.MODES.map((m) => Saves.list(m).filter(Boolean).length)]), [-1, 10, 0, 0]);
  // the story, through taps
  await p.evaluate(() => onAndroidBack()); await go('bank', 'story'); await dialogFits('story bank'); await go('start', 'story');
  await p.evaluate(() => Main.setSpeed(0)); assert.deepEqual(await p.evaluate(() => [Sim.S.mode, Main.slot, Sim.S.contracts.length, UI.modalOpen, Saves.free('story')]), ['story', 0, 2, true, 1]);
  await dialogFits('brief'); await cards(); await p.tap('#goal'); await clean('career');
  // a letter that arrives during play opens by itself
  await p.evaluate(() => { UI.close(); const c = { id: 't', title: 'Letter', text: 'Hello', tone: '', btn: 'Fine' }; Sim.S.career.inbox.push(c); Sim.emit('brief', c); });
  assert.equal(await p.locator('.dialog h2').textContent(), 'Letter'); await cards();
  // moving between sites keeps both, also after a reload
  await p.evaluate(() => { Sim.visit(Sim.S, () => {}); Sim.S.career.chap = 3; Campaign.STORY.chapters[3].enter(); });
  await page('career'); await clean('sites'); const [siteA, siteB] = await p.evaluate(() => [Sim.S.site, Sim.S.career.sites[0].S.site]);
  await go('site', 0); await cards(); assert.deepEqual(await p.evaluate(() => [Sim.S.site, Sim.S.career.sites[0].S.site, View.actors.size > 0]), [siteB, siteA, true]);
  await p.evaluate(() => { for (let i = 0; i < 30; i++) { if (Sim.S.event) UI.closeModal(), Sim.answerEvent(0); Sim.tick(); } Main.setSpeed(0); Sim.S.event = null; Main.save(); });
  await p.reload(); await p.tap('text=/^Continue/'); await cards(); assert.deepEqual(await p.evaluate(() => [Sim.S.site, Sim.S.career.sites[0].S.site, Main.slot]), [siteB, siteA, 0]);
  // every mission, through taps
  for (const [i, m] of ['savior', 'process', 'retention'].entries()) {
    await home(); await go('bank', 'mission'); await dialogFits('missions'); await go('start', 'mission', m); await p.evaluate(() => Main.setSpeed(0));
    assert.deepEqual(await p.evaluate(() => [Sim.S.mode, Sim.S.career.id, Main.slot]), ['mission', m, i]); await dialogFits(m); await cards(); await page('career'); await clean(m);
  }
  assert.deepEqual(await p.evaluate(() => { Sim.emit('won', { id: 'savior', stars: 2, day: 40 }); Sim.emit('won', { id: 'savior', stars: 1, day: 20 }); return Saves.record('savior'); }), { stars: 2, day: 40 });
  // the single save of older versions moves to free play slot 1 and loads
  await p.evaluate((o) => { UI.close(); Main.title(); localStorage.clear(); localStorage.setItem('site-director-save', o); }, oldSave);
  await p.reload(); assert.deepEqual(await p.evaluate(() => [localStorage.getItem('site-director-save'), Saves.free('free')]), [null, 1]);
  await p.tap('text=/^Continue/'); assert.deepEqual(await p.evaluate(() => [Main.slot, Sim.S.day, Sim.S.mode]), [0, JSON.parse(oldSave).day, 'free']);
  assert.deepEqual(errors, []);
  await b.close(); console.log('ui ok');
})().catch((e) => { console.error(e); process.exit(1); });
