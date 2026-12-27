/* Sound, clock, saving and start-up. */
if (!CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) { /* older WebViews */
    r = Math.min(r, w / 2, h / 2); this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath();
  };
}
const Sound = (() => {
  let ac = null;
  const NOTES = { tap: [[660, 0, 0.05]], win: [[523, 0, 0.09], [659, 0.09, 0.09], [784, 0.18, 0.16]], bad: [[220, 0, 0.16], [165, 0.15, 0.22]], alert: [[880, 0, 0.08], [880, 0.14, 0.08]], ring: [[1320, 0, 0.035], [1100, 0.05, 0.035], [1320, 0.1, 0.035], [1100, 0.15, 0.035]] };
  return {
    unlock() { try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch { ac = null; } },
    suspend() { ac?.suspend(); },
    play(k, vol = 0.05) {
      if (!ac || !Sim.S || Sim.S.muted) return;
      for (const [f, t, d] of NOTES[k]) { const o = ac.createOscillator(), g = ac.createGain(), s = ac.currentTime + t; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(vol, s); g.gain.exponentialRampToValueAtTime(0.0001, s + d); o.connect(g).connect(ac.destination); o.start(s); o.stop(s + d + 0.02); }
    },
  };
})();

const Main = (() => {
  const KEY = 'site-director-save', HOUR_MS = 2200;
  let speed = 0, prev = 1, acc = 0, last = performance.now(), playing = false;
  const store = {
    get() { try { return localStorage.getItem(KEY); } catch { return null; } },
    set(v) { try { localStorage.setItem(KEY, v); return true; } catch { return false; } },
    clear() { try { localStorage.removeItem(KEY); } catch { /* storage unavailable */ } },
  };
  function setSpeed(s) { if (speed) prev = speed; speed = s; View.setSpeed(s); UI.speedUI(s); }
  const busy = () => Sim.S.event || Sim.S.over;
  function save() { if (playing && !Sim.S.over) store.set(Sim.save()); }

  function loop() {
    const t = performance.now(), dt = Math.min(250, t - last); last = t;
    if (!playing || !speed || document.hidden || busy()) return;
    acc += dt * speed;
    while (acc >= HOUR_MS && !busy()) { acc -= HOUR_MS; Sim.tick(); }
  }
  setInterval(loop, 40);

  let quiet = false;
  Sim.on((type, x) => {
    if (!playing || quiet) return;
    if (type === 'log') { UI.toast(x.text, x.tone, x.go); if (x.tone === 'bad') Sound.play('bad'); }
    if (type === 'party') View.party(x.gain > 0);
    if (type === 'goal') Sound.play('win', 0.07);
    if (type === 'hour') { View.sync(); UI.hud(); if (Sim.S.hour % 3 === 0 || speed === 1) UI.refresh(); if (speed === 1 && Sim.S.contracts.some((c) => c.isLive) && Math.random() < 0.3) Sound.play('ring', 0.012); }
    if (type === 'day') save();
    if (type === 'event') { if (x.id === 'typhoon') View.storm(26); UI.event(x); UI.hud(); Sound.play('alert'); }
    if (type === 'over') { store.clear(); UI.close(); UI.over(); Sound.play('bad', 0.08); }
  });
  View.onPick((p) => {
    if (!playing) return;
    if (UI.isOpen) { UI.close(); UI.hud(); return; }
    if (p.type === 'person') { if (p.role === 'applicant') UI.toast('An applicant, waiting for an interview.'); else if (p.role === 'you') UI.toast('That is you, walking the floor.'); else if (p.role === 'builder') UI.toast('Builders are fitting out this floor.'); else UI.page('person', p.id); }
    if (p.type === 'bay') UI.page('bay', p.fi, p.pi);
    if (p.type === 'dept') UI.page('dept', p.id);
    if (p.type === 'floor' || p.type === 'build') UI.open('site');
    UI.hud();
  });
  View.onFloor(() => { if (playing) UI.hud(); });

  function enter() {
    playing = View.playing = true; UI.closeModal(); UI.shell(true); acc = 0;
    View.setSafe({ top: 112, bottom: 150 }); View.start(); setSpeed(1); UI.hud();
    if (Sim.S.event) UI.event(D.EVENTS.find((e) => e.id === Sim.S.event));
  }
  function begin(site, name) { Sim.newGame({ site: site || 'Harbor One', director: name || 'Director' }); enter(); save(); UI.toast('Your first client is waiting. Open Clients.', 'good', 'clients'); }
  function resume() { try { Sim.load(store.get()); enter(); } catch { store.clear(); title(); } }

  /* the title screen shows a busy demo site behind the form */
  function title() {
    playing = View.playing = false; UI.close(); UI.shell(false);
    let saved = null; try { saved = JSON.parse(store.get()); } catch { store.clear(); }
    quiet = true; demo(); quiet = false;
    View.setSafe({ top: 10, bottom: Math.min(420, innerHeight * 0.52) }); View.start(); View.setSpeed(1); UI.intro(saved && saved.v === 1 ? saved : null);
  }
  function demo() {
    const S = Sim.newGame({ seed: 4242 }); S.cash = 1e6; S.policy.src = 3; S.policy.trn = 0;
    [1, 2].forEach((p) => Sim.fitPod(1, p)); Sim.bid(S.leads[0].id, 1);
    for (const d in D.DEPTS) for (let i = 0; i < 3; i++) Sim.hireDept(d, Sim.candidates('staff', d)[0]);
    for (let i = 0; i < 24 * 40; i++) {
      Sim.tick(); if (S.event) Sim.answerEvent(0); S.cash = 1e6;
      if (S.hour === 8) { Sim.fillAllLeads(); for (const l of S.leads) if (!l.bid && !S.teams.some((t) => t.fi == null)) Sim.bid(l.id, 0); }
    }
    while (S.hour !== 10) { Sim.tick(); if (S.event) Sim.answerEvent(0); }
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); Sound.suspend(); } last = performance.now(); });
  addEventListener('pagehide', save);
  /* called by the Android back button; true means the game used it */
  window.onAndroidBack = () => { const used = UI.back(); if (Sim.S) UI.hud(); return used; };

  return { progress: () => (playing ? acc / HOUR_MS : 0), setSpeed, toggle: () => setSpeed(speed ? 0 : prev), begin, resume, restart: () => { store.clear(); title(); }, title, save };
})();
Main.title();
