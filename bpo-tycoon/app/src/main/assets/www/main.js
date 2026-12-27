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
  const HOUR_MS = 2200;
  let speed = 0, prev = 1, acc = 0, last = performance.now(), playing = false, mode = 'free', slot = -1, saveOk = true;
  function setSpeed(s) { if (speed) prev = speed; speed = s; View.setSpeed(s); UI.speedUI(s); }
  const busy = () => Sim.S.event || Sim.S.over || UI.modalOpen;

  /* ---------- saving ---------- */
  const summary = () => { const S = Sim.S; return { mode, site: S.site, director: S.director, day: S.day, cash: Math.round(S.cash), hc: Sim.headcount(), label: S.career ? Campaign.head().title : Sim.title(), at: Date.now() }; };
  function save() {
    if (!playing || Sim.S.over || slot < 0) return false;
    const ok = Saves.write(mode, slot, summary(), Sim.save());
    if (!ok && saveOk) UI.toast('This game could not be saved. Storage is full, so delete an old save.', 'bad');
    return (saveOk = ok);
  }
  function copyTo(i) {
    if (!playing || Sim.S.over) return false;
    if (i === slot) return save();
    const ok = Saves.write(mode, i, summary(), Sim.save());
    if (!ok) UI.toast('The copy was not saved. Storage is full, so delete an old save.', 'bad');
    return ok;
  }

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
    if (type === 'act') { if (x.bub) View.bubble(x.id, x.bub); if (x.text && x.tone === 'warn' && speed === 1) UI.toast(x.text, 'warn', 'world'); }
    if (type === 'climate') { UI.toast(`${x.name}. ${x.does}`, 'warn', 'world'); if (x === D.CLIMATE.storm) View.storm(26); }
    if (type === 'hour') { View.sync(); UI.hud(); if (Sim.S.hour % 3 === 0 || speed === 1) UI.refresh(); if (speed === 1 && Sim.S.contracts.some((c) => c.isLive) && Math.random() < 0.3) Sound.play('ring', 0.012); }
    if (type === 'day') save();
    if (type === 'event') { if (x.id === 'typhoon') View.storm(26); UI.next(); UI.hud(); Sound.play('alert'); }
    if (type === 'brief') {
      UI.next(); Sound.play(x.tone === 'good' ? 'win' : 'alert', 0.07);
    }
    if (type === 'won') Saves.setRecord(x.id, x);
    /* a lost game empties its own slot; copies in other slots stay */
    if (type === 'over') { if (slot >= 0) Saves.clear(mode, slot); slot = -1; UI.close(); UI.over(); Sound.play('bad', 0.08); }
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

  function enter(m, i) {
    mode = m; slot = i; saveOk = true;
    playing = View.playing = true; UI.close(); UI.closeModal(); UI.shell(true); acc = 0;
    View.setSafe({ top: 112, bottom: 150 }); View.start(); setSpeed(1); UI.hud(); UI.next();
  }
  /* every new game takes the first empty slot of its mode; false means the bank is full */
  function begin(m, id, site, name) {
    const i = Saves.free(m), o = { site: site || 'Harbor One', director: name || 'Director', seed: (Math.random() * 1e9) | 0 };
    if (i < 0) return false;
    playing = false; /* setting up a site is not news */
    if (m === 'free') Sim.newGame(o); else Campaign.begin(m, id, o);
    enter(m, i); save();
    if (m === 'free') UI.toast('Your first client is waiting. Open Clients.', 'good', 'clients');
    return true;
  }
  function load(m, i) {
    const was = playing; playing = false;
    try { Sim.load(Saves.read(m, i)); } catch { playing = was; UI.toast('This save cannot be read. You can delete it.', 'bad'); return false; }
    enter(m, i); return true;
  }
  function switchSite(i) {
    const s = speed; Campaign.switchTo(i);
    acc = 0; UI.close(); View.start(); View.setSpeed(s); UI.hud(); save(); UI.next();
  }

  /* the home screen shows a busy demo site behind the menu; the demo never touches a save */
  function title() {
    save(); playing = View.playing = false; slot = -1; UI.close(); UI.shell(false);
    quiet = true; demo(); quiet = false;
    View.setSafe({ top: 10, bottom: Math.min(420, innerHeight * 0.52) }); View.start(); View.setSpeed(1); UI.home();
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
  window.onAndroidBack = () => { const used = UI.back(); if (playing) UI.hud(); return used; };

  return { progress: () => (playing ? acc / HOUR_MS : 0), setSpeed, toggle: () => setSpeed(speed ? 0 : prev), begin, load, copyTo, switchSite, title, save, get slot() { return slot; }, get saveOk() { return saveOk; } };
})();
Main.title();
