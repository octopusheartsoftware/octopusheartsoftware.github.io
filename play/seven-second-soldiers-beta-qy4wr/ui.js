// The screen: tapping out orders, the seconds slider, the squad cards, playback, replay and the result.
(function () {
  const Hex = window.Hex, R = window.Rules, D = window.Draw, C = window.Campaign;

  // The four soldiers' looks. Their kit comes from the run (bought on the gear screen).
  const SQUAD = [
    { id: 'blue', color: '#2f7fd1', shape: 'circle' },
    { id: 'orange', color: '#e07a1f', shape: 'triangle' },
    { id: 'purple', color: '#8c5bd0', shape: 'square' },
    { id: 'yellow', color: '#c99a12', shape: 'diamond' },
  ];
  const START = [[1, 9], [3, 9], [5, 9], [3, 10]];

  const Clay = window.Clay;
  const S = {
    downDir: {},  // the way each fallen soldier lies, kept from the turn it fell
    levelData: [], index: 0, level: null, squad: [], enemies: [], plans: {},
    phase: 'equip', run: null, unlockAll: false, result: null,
    selected: 'blue', scrub: 0, play: null, last: null, stats: null, trails: null,
    flash: null, cut: new Set(), enemyCard: null, view: null, turn: 0, over: null,
  };

  const $ = (id) => document.getElementById(id);
  const canvas = $('map'), ctx = canvas.getContext('2d');
  // ?debug lets a test freeze playback at any moment (window.__S.play.paused, .elapsed).
  if (/[?&]debug\b/.test(location.search)) window.__S = S;
  const up = (u) => u.health > 0;
  const liveSquad = () => S.squad.filter(up);
  const liveEnemies = () => S.enemies.filter(up);

  // ---------- Setting up a level ----------

  const startLevel = (i) => {
    S.index = i;
    S.level = R.loadLevel(S.levelData[i]);
    S.enemies = R.enemiesFor(S.level);
    S.flags = R.flagsFor(S.level);
    S.squad = SQUAD.map((k, n) => R.makeUnit(Object.assign({ side: 'you', pos: { c: START[n][0], r: START[n][1] } }, kitOf(n), k)));
    S.phase = 'equip';
    S.picking = null;
    S.result = null;
    S.run.level = S.level.id;
    saveRun();
    S.plans = {};
    S.squad.forEach((u) => { S.plans[u.id] = []; });
    S.selected = 'blue';
    S.scrub = 0;
    S.trails = null;
    S.play = null;
    S.last = null;
    S.stats = null;
    S.turn = 0;
    S.over = null;
    S.focus = null;
    S.taken = null;
    S.cut.clear();
    hideEnemy();
    $('result').hidden = true;
    $('level-name').innerHTML = (i + 1) + ' &middot; ' + S.level.name + '<small id="flag-line"></small>';
    setFlagLine();
    resize();
    refreshPanels();
  };

  const kitOf = (n) => ({ weapon: S.run.roster[n].weapon, armor: S.run.roster[n].armor, aim: S.run.roster[n].aim || 'easy' });
  // After buying or selling, the soldiers on the map wear their new kit.
  const refitSquad = () => S.squad.forEach((u, n) => { Object.assign(u, kitOf(n)); u.health = R.maxHealth(u); });
  const saveRun = () => { if (!S.unlockAll) C.save(localStorage, S.run); };
  const maxIndex = () => (S.unlockAll ? S.levelData.length - 1 : C.unlocked(S.run) - 1);
  // "Flag 4/14" under the level's name, on levels with an enemy flag.
  const setFlagLine = (scores) => {
    const el = $('flag-line');
    if (!el) return;
    if (!S.flags || !S.flags.length) { el.textContent = ''; return; }
    el.textContent = S.flags.map((f, i) => (f.taken ? 'Flag grabbed' : 'Flag ' + (scores ? scores[i] : f.score) + '/' + f.need)).join(' · ');
  };
  const isDeploy = (h) => S.level.deploy.some((d) => Hex.same(d, h));

  // The level as it stands, kept on the device after every turn so closing the page loses nothing.
  const snapshot = () => ({
    id: S.level.id, turn: S.turn,
    squad: S.squad.map((u) => ({ pos: u.pos, health: u.health, still: u.still })),
    enemies: S.enemies.map((u) => ({ pos: u.pos, health: u.health, still: u.still, habit: u.habit, promoted: !!u.promoted })),
    flags: S.flags.map((f) => (f.taken ? { score: f.score, taken: f.taken } : f.score)),
  });
  const resumeLevel = () => {
    const L = S.run.inLevel;
    const i = S.levelData.findIndex((d) => d.id === L.id);
    if (i < 0) { S.run.inLevel = null; return false; }
    startLevel(i);
    L.squad.forEach((x, n) => Object.assign(S.squad[n], { pos: x.pos, health: x.health, still: x.still }));
    L.enemies.forEach((x, n) => {
      Object.assign(S.enemies[n], { pos: x.pos, health: x.health, still: x.still });
      if (x.habit) { S.enemies[n].habit = x.habit; S.enemies[n].promoted = !!x.promoted; }
    });
    (L.flags || []).forEach((x, n) => {
      if (!S.flags[n]) return;
      S.flags[n].score = typeof x === 'number' ? x : x.score;
      S.flags[n].taken = typeof x === 'number' ? null : x.taken || null;
    });
    S.turn = L.turn;
    S.phase = 'battle';
    const first = liveSquad()[0];
    if (first) S.selected = first.id;
    refreshPanels();
    return true;
  };

  const toDeploy = () => { if (S.phase !== 'equip') return; S.picking = null; S.phase = 'deploy'; hideEnemy(); refreshPanels(); };
  const toEquip = () => { if (S.phase !== 'deploy') return; S.phase = 'equip'; refreshPanels(); };
  const beginBattle = () => {
    if (S.phase !== 'deploy') return;
    S.phase = 'battle';
    S.run.inLevel = snapshot();
    saveRun();
    refreshPanels();
  };
  // The level is over: settle the run (rewards, lost gear) and show what happened.
  const endLevel = (how) => {
    S.over = how;
    Snd.play(how === 'won' ? 'won' : 'lost');
    S.result = C.finish(S.run, S.levelData[S.index], how, S.squad, S.level.deploy, S.enemies, S.flags);
    saveRun();
    showResult();
    refreshPanels();
  };
  let retreatArmed = -1e9; // far in the past, so a freshly opened page is never already armed
  const retreat = () => {
    if (S.phase !== 'battle' || S.play || S.over) return;
    if (performance.now() - retreatArmed > 3000) { retreatArmed = performance.now(); refreshPanels(); setTimeout(refreshPanels, 3100); return; }
    retreatArmed = -1e9;
    endLevel('retreat');
  };

  const unitById = (id) => S.squad.find((u) => u.id === id) || S.enemies.find((u) => u.id === id);

  // ---------- Orders ----------

  const refuse = (hex, result) => {
    const f = { at: performance.now(), hex };
    if (result && result.ids && result.ids.length) {
      const friend = unitById(result.ids[0]);
      if (friend && friend.side === 'you') {
        f.friendHex = R.posAt(friend, S.plans[friend.id], result.t);
        f.t = result.t;
      }
    }
    if (result && (result.reason === 'moves' || result.reason === 'full')) {
      const card = document.querySelector('.card[data-id="' + S.selected + '"]');
      if (card) { card.classList.remove('flash'); void card.offsetWidth; card.classList.add('flash'); }
    }
    S.flash = f;
  };

  const tapHex = (h) => {
    if (S.play || S.over) return;
    const enemy = liveEnemies().find((e) => Hex.same(e.pos, h));
    if (enemy) { showEnemy(enemy); return; }
    hideEnemy();
    if (S.phase === 'equip') return;
    if (S.phase === 'deploy') {
      // Tap a soldier to pick it, then a green start hex to put it there.
      const who = S.squad.find((u) => Hex.same(u.pos, h));
      if (who) { select(who.id); return; }
      if (isDeploy(h)) { unitById(S.selected).pos = { c: h.c, r: h.r }; refreshPanels(); }
      return;
    }

    const friend = liveSquad().find((u) => Hex.same(u.pos, h));
    if (friend && friend.id !== S.selected) { select(friend.id); return; }

    const u = unitById(S.selected);
    if (!u || !up(u)) return;
    const plan = S.plans[u.id];
    const end = R.posAt(u, plan, plan.length);
    let result;
    if (Hex.same(end, h) || Hex.isNeighbor(end, h)) {
      result = R.addStep(S.level, liveSquad(), S.plans, u.id, h, liveEnemies());
    } else {
      const route = R.route(S.level, liveSquad(), S.plans, u.id, h, liveEnemies());
      result = route ? { ok: true, plan: route } : { ok: false, reason: 'far' };
    }
    if (result.ok) {
      S.plans[u.id] = result.plan;
      S.cut.delete(u.id);
    } else {
      refuse(h, result);
    }
    refreshPanels();
  };

  const select = (id) => {
    const u = unitById(id);
    if (!u || !up(u)) return;
    S.selected = id;
    refreshPanels();
  };

  const undo = () => {
    if (S.play || S.over) return;
    const plan = S.plans[S.selected];
    if (!plan || !plan.length) return;
    S.plans[S.selected] = plan.slice(0, -1);
    afterEdit();
  };

  const clear = () => {
    if (S.play || S.over) return;
    S.plans[S.selected] = [];
    afterEdit();
  };

  // After an Undo or Clear, a friend's plan may now walk into someone: cut it there and mark it "!".
  const afterEdit = () => {
    S.cut.delete(S.selected);
    R.repair(liveSquad(), S.plans, S.selected).forEach((id) => S.cut.add(id));
    refreshPanels();
  };

  // ---------- Playback ----------

  // Everything playback draws comes from the stored result, so a replay looks exactly the same.
  // A steady "random" number from a few integers, so a replay draws the same bullets the same way.
  const rnd = (a, b, c) => { const n = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453; return n - Math.floor(n); };

  // The sandbag hex that protects the target from this shooter (null for cover from a hill).
  const coverHex = (from, to) => {
    for (const nudge of [1, -1]) {
      const line = Hex.line(from, to, nudge).slice(1, -1);
      const h = line.find((x) => { const g = R.ground(S.level, x); return g && g.kind === 'cover' && Hex.isNeighbor(x, to) && !Hex.isNeighbor(x, from); });
      if (h) return h;
    }
    return null;
  };

  // Turn the turn's shots into a timetable of single bullets. The rules are unchanged: this only
  // spreads the drawing out so the eye can follow it. Each game second gets a moment for movement,
  // then half a real second per shot (alternating sides), so busy seconds simply take longer.
  // All times here are real seconds from the start of playback.
  const MOVE = 0.45, SHOT_GAP = 0.5, END = 0.35, TAIL = 0.5;
  // How each weapon looks when it fires (drawing only; the rules are the same). Every new weapon
  // gets its own entry so its shots can be told apart at a glance.
  //   gap: time between bullets; flight: time in the air; spread: fan of the pellets (radians);
  //   dot / trail: size of each bullet and its streak; blast: a wide muzzle flash; sound: launch sound.
  const SHOT_LOOK = {
    pistol: { gap: 0.13, flight: 0.16, spread: 0, dot: 0.075, trail: 0.2, sound: 'pop' },
    rifle: { gap: 0.06, flight: 0.14, spread: 0, dot: 0.085, trail: 0.22, sound: 'shot' },
    shotgun: { gap: 0, flight: 0.11, spread: 0.5, dot: 0.055, trail: 0.12, blast: true, sound: 'blast' },
    sniper: { gap: 0, flight: 0.09, spread: 0, dot: 0.12, trail: 0.6, line: true, sound: 'crack' },
  };
  const lookOf = (id) => SHOT_LOOK[(unitById(id) || {}).weapon] || SHOT_LOOK.rifle;
  const buildTimeline = (res) => {
    const list = [], sched = [null];
    let clock = 0;
    for (let t = 1; t <= R.SECONDS; t++) {
      const shots = res.shots[t] || [];
      const mine = shots.filter((s) => unitById(s.from).side === 'you'), theirs = shots.filter((s) => unitById(s.from).side !== 'you');
      const merged = [];
      for (let i = 0; i < Math.max(mine.length, theirs.length); i++) {
        if (mine[i]) merged.push(mine[i]);
        if (theirs[i]) merged.push(theirs[i]);
      }
      const dur = res.flagAt && t > res.flagAt ? 0.05 : MOVE + merged.length * SHOT_GAP + END;
      sched.push({ start: clock, dur });
      merged.forEach((s, i) => {
        const fire = clock + MOVE + i * SHOT_GAP;
        const fromHex = res.frames[t][s.from], toHex = res.frames[t][s.to];
        const order = Array.from({ length: s.bullets }, (_, j) => j).sort((a, b) => rnd(t, i, a) - rnd(t, i, b));
        const hits = new Set(order.slice(0, s.hits));
        // Of the misses, the share that cover caused hits the sandbags; the rest fly past.
        const base = s.cover ? s.chance / R.COVER : s.chance;
        const pBag = s.cover ? (base - s.chance) / (1 - s.chance) : 0;
        const bag = s.cover ? coverHex(fromHex, toHex) : null;
        const look = lookOf(s.from);
        for (let j = 0; j < s.bullets; j++) {
          const launch = fire + j * look.gap;
          const kind = hits.has(j) ? 'hit' : (s.cover && rnd(t, i, j + 9) < pBag ? 'bag' : 'past');
          // fan: where this pellet sits across the spread, -0.5 (one edge) to 0.5 (the other).
          const fan = s.bullets > 1 ? j / (s.bullets - 1) - 0.5 : 0;
          list.push({ t, from: s.from, to: s.to, fromHex, toHex, bag, launch, arrive: launch + look.flight, kind, cover: s.cover, salt: t * 31 + i * 7 + j, j, fan, look, dmg: s.damage || 1 });
        }
      });
      clock += dur;
    }
    return { bullets: list, sched, total: clock };
  };

  const startPlayback = (res, live) => {
    S.play = Object.assign({ res, live, elapsed: 0, paused: false, prev: performance.now(), pos: {} }, buildTimeline(res));
    S.scrub = 0;
    hideEnemy();
    refreshPanels();
  };

  const go = () => {
    if (S.phase === 'deploy') { beginBattle(); return; }
    if (S.phase !== 'battle') return;
    if (S.play) { togglePause(); return; }
    if (S.over) return;
    const enemyPlans = R.enemyPlans(S.level, liveEnemies(), liveSquad(), S.flags);
    const cast = liveSquad().concat(liveEnemies());
    const seed = Math.floor(Math.random() * 1e9);
    const res = R.playTurn(S.level, cast, Object.assign({}, enemyPlans, S.plans), seed, S.flags);
    res.seed = seed;
    S.turn++;
    Snd.play('go');
    startPlayback(res, true);
  };

  const replay = () => {
    if (S.play || !S.last) return;
    $('result').hidden = true;
    startPlayback(S.last, false);
  };

  const togglePause = () => {
    if (!S.play) return;
    S.play.paused = !S.play.paused;
    S.play.prev = performance.now();
    refreshPanels();
  };

  const finishPlay = () => {
    const p = S.play;
    S.play = null;
    if (p.live) {
      S.last = p.res;
      S.stats = p.res.stats;
      S.taken = {};
      p.res.shots.flat().forEach((s) => { S.taken[s.to] = (S.taken[s.to] || 0) + s.hits * (s.damage || 1); });
      S.trails = p.res.frames;
      S.squad.forEach((u) => { S.plans[u.id] = []; });
      S.cut.clear();
      if (!up(unitById(S.selected))) {
        const next = liveSquad()[0];
        if (next) S.selected = next.id;
      }
      R.promoteTactician(S.enemies, S.flags, S.level); // so the new Tactician wears its flag while you plan
      const out = R.outcome(S.squad.concat(S.enemies), S.flags);
      if (out) { endLevel(out); return; }
      S.run.inLevel = snapshot();
      saveRun();
    }
    if (S.over) showResult();
    refreshPanels();
  };

  const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
  const clamp01 = (k) => Math.max(0, Math.min(1, k));

  // Where a unit is drawn during playback, between whole seconds.
  const playPos = (res, id, tau) => {
    const f = res.frames;
    const k = Math.min(6, Math.floor(tau)), frac = Math.min(1, tau - k);
    const a = f[k][id], b = f[k + 1][id];
    const pa = D.center(S.view, a), pb = D.center(S.view, b);
    const e = ease(Math.min(1, frac / 0.5));
    let x = pa.x + (pb.x - pa.x) * e, y = pa.y + (pb.y - pa.y) * e;
    let moving = !Hex.same(a, b) && frac < 0.5, moveDir = moving ? Clay.dirOfScreen(pb.x - pa.x, pb.y - pa.y) : null;
    const ev = res.events.find((v) => v.kind === 'blocked' && v.id === id && v.t === k + 1);
    if (ev && ev.toward) {
      const pt = D.center(S.view, ev.toward), bump = Math.sin(Math.min(1, frac / 0.4) * Math.PI) * 0.28;
      x += (pt.x - x) * bump;
      y += (pt.y - y) * bump;
      if (frac < 0.4) { moving = true; moveDir = Clay.dirOfScreen(pt.x - pa.x, pt.y - pa.y); }
    }
    const stopped = res.events.some((v) => v.kind === 'blocked' && v.id === id && v.t <= k + 1);
    const z = D.depth(a) + (D.depth(b) - D.depth(a)) * e;
    return { x, y, z, stopped, moving, moveDir };
  };

  const defaultFacing = (u) => (u.side === 'enemy' ? Math.PI / 2 : -Math.PI / 2);
  const angle = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);

  // Things that stand up (buildings, sandbags, hills, ramps, soldiers) are drawn back to front;
  // then everyone standing is drawn once more, faintly, so nobody vanishes behind a building.
  const drawStanding = (items, see) => {
    items.sort((a, b) => a.z - b.z || a.pri - b.pri || a.x - b.x).forEach((it) => it.draw(ctx));
    ctx.save();
    ctx.globalAlpha = 0.28;
    see.forEach((f) => f());
    ctx.restore();
  };

  const drawPlayback = (w, now) => {
    const p = S.play, res = p.res;
    if (!p.paused) p.elapsed += Math.max(0, now - p.prev) * (S.fast ? 3 : 1); // the first frame can be stamped a moment before Go
    p.prev = now;
    const r = Math.min(p.total + TAIL, p.elapsed / 1000);   // real seconds into playback
    let sec = 7;
    for (let t = 1; t <= 7; t++) if (r < p.sched[t].start + p.sched[t].dur) { sec = t; break; }
    const slot = p.sched[sec];
    const frac = clamp01((r - slot.start) / slot.dur);
    // Movement takes the first moment of each second; playPos works in game time, moving by its 0.5 mark.
    const tau = (sec - 1) + 0.5 * clamp01((r - slot.start) / MOVE) + (r >= slot.start + slot.dur ? 0.5 : 0);
    const castIds = Object.keys(res.frames[0]);
    const s = S.view.size;

    D.trails(ctx, S.view, res.frames.slice(0, Math.min(8, sec + 1)), S.squad.concat(S.enemies));

    const pos = {};
    castIds.forEach((id) => { pos[id] = playPos(res, id, Math.min(7, tau)); });
    const fellAt = {};
    res.events.forEach((e) => { if (e.kind === 'fell') fellAt[e.id] = e.t; });
    const shotsNow = res.shots[sec] || [];

    const bullets = p.bullets;
    const colorOf = (id) => { const u = unitById(id); return u.side === 'enemy' ? '#c4524a' : u.color; };
    const focus = S.focus && castIds.includes(S.focus) ? S.focus : null;
    const lit = (b) => (!focus || b.from === focus || b.to === focus ? 1 : 0.12);
    // The ground direction a bullet pushes whoever it hits: from the shooter toward them.
    const awayOf = (b) => {
      const a = pos[b.from] || D.center(S.view, b.fromHex), t = pos[b.to] || D.center(S.view, b.toHex);
      const gx = (t.x - a.x) / s, gz = (t.y - a.y) / (D.K * s), l = Math.hypot(gx, gz) || 1;
      return { x: gx / l, z: gz / l };
    };
    // A soldier dies the moment the bullet that drops them lands.
    const killer = {}, deathAt = {};
    Object.keys(fellAt).forEach((id) => {
      const got = bullets.filter((b) => b.to === id && b.kind === 'hit' && b.t === fellAt[id]).sort((a, b) => a.arrive - b.arrive);
      killer[id] = got[got.length - 1] || null;
      const t = fellAt[id];
      deathAt[id] = killer[id] ? killer[id].arrive : p.sched[t].start + p.sched[t].dur - END * 0.6;
    });
    // Sounds for whatever happened since the last frame.
    const was = p.heard === undefined ? -1 : p.heard;
    if (r > was) {
      const inside = (x) => x > was && x <= r;
      bullets.forEach((b) => {
        if (inside(b.launch) && (b.j === 0 || !b.look.blast)) Snd.play(b.look.sound);
        if (inside(b.arrive)) { if (b.kind !== 'past') Snd.play(b.kind); }
      });
      Object.keys(deathAt).forEach((id) => { if (inside(deathAt[id] + Clay.DIE_LAND)) Snd.play('fall'); });
      res.events.forEach((e) => { if (e.kind === 'grab' && inside(p.sched[e.t].start + p.sched[e.t].dur)) Snd.play('grab'); });
      p.heard = r;
    }
    p.pos = pos;

    // What each one is doing right now: walking, aiming, firing, ducking behind cover as bullets
    // come in, flinching from a hit, or falling.
    const face = p.face || (p.face = {});
    const anim = {};
    castIds.forEach((id) => {
      const u = unitById(id), at = pos[id];
      const a = { pose: 'stand', dir: face[id] !== undefined ? face[id] : D.homeDir(u), white: 0, gx: 0, gz: 0, bar: 1, alpha: 1 };
      const toward = (tid) => { const q = pos[tid]; if (q) a.dir = Clay.dirOfScreen(q.x - at.x, q.y - at.y); };
      const mine = shotsNow.find((x) => x.from === id);
      if (mine && r >= slot.start + MOVE) { a.pose = 'aim'; toward(mine.to); }
      if (at.moving) { a.pose = Math.floor(r / 0.18) % 2 ? 'walkB' : 'walkA'; a.dir = at.moveDir; }
      if (bullets.some((b) => b.to === id && b.cover && r >= b.launch - 0.05 && r < b.arrive + 0.3)) a.pose = 'crouch';
      const fired = bullets.find((b) => b.from === id && r >= b.launch && r < b.launch + 0.1);
      if (fired) { a.pose = 'recoil'; a.flash = r < fired.launch + 0.07; toward(fired.to); }
      const hits = bullets.filter((b) => b.to === id && b.kind === 'hit' && r >= b.arrive && r < b.arrive + 0.4);
      if (hits.length) {
        const b = hits.reduce((x, y) => (y.arrive > x.arrive ? y : x));
        const h = Clay.hit(r - b.arrive, awayOf(b), b.dmg > 1 || !!b.look.spread);
        if (h) { if (h.pose) a.pose = h.pose; a.dir = h.dir; a.white = h.white; a.gx = h.gx; a.gz = h.gz; }
      }
      if (deathAt[id] !== undefined && r >= deathAt[id]) {
        const d = r - deathAt[id], away = killer[id] ? awayOf(killer[id]) : Clay.awayOf(a.dir);
        Object.assign(a, Clay.die(d, away));
        a.flash = false;
        a.dying = { d, away };
        a.alpha = 1 - 0.2 * clamp01((d - 1.2) / 0.5);
        S.downDir[id] = a.dir;
      } else face[id] = a.dir;
      a.x = at.x + a.gx * s;
      a.y = at.y + a.gz * D.K * s;
      anim[id] = a;
    });

    // On the ground: the ring where someone fell, the aiming cones, the followed soldier's ring.
    castIds.forEach((id) => {
      const a = anim[id];
      if (a.dying) {
        Clay.ring(ctx, a.x, a.y, s, (a.dying.d - Clay.DIE_LAND) / 0.8, colorOf(id));
        Clay.ring(ctx, a.x, a.y, s, (a.dying.d - Clay.DIE_LAND - 0.2) / 0.8, colorOf(id));
        return;
      }
      const shot = shotsNow.find((x) => x.from === id);
      const ang = shot && pos[shot.to] ? angle(pos[id], pos[shot.to]) : Math.atan2(Math.sin(a.dir * Math.PI / 3) * D.K, Math.cos(a.dir * Math.PI / 3));
      D.cone(ctx, S.view, a.x, a.y, ang, res.frames[sec][id].st, colorOf(id));
      if (focus === id) D.focusRing(ctx, S.view, a.x, a.y, colorOf(id));
    });

    // Standing things back to front, with the soldiers among them.
    const items = D.propItems(S.view, S.level), see = [];
    S.squad.concat(S.enemies).forEach((u) => {
      if (castIds.includes(u.id)) return;
      const c = D.center(S.view, u.pos);
      items.push({ z: D.depth(u.pos), pri: 1, x: c.x, draw: () => D.fallen(ctx, S.view, u, c.x, c.y, 0.8, S.downDir[u.id]) });
    });
    castIds.forEach((id) => {
      const u = unitById(id), a = anim[id], at = pos[id];
      const draw = () => D.soldier(ctx, S.view, u, a.x, a.y, a.alpha, 0, false, a);
      items.push({ z: at.z, pri: 2, x: a.x, draw: () => {
        draw();
        if (a.dying) Clay.dust(ctx, a.x, a.y - s * 0.06, s, (a.dying.d - Clay.DIE_LAND) / 0.75, at.x * 0.1);
      } });
      if (a.dying) {
        const cp = Clay.dropsCap && !Clay.dropsCap(u) ? null : Clay.capAt(a.dying.d, a.dying.away);
        if (cp) {
          const gx = at.x + cp.gx * s, gy = at.y + cp.gz * D.K * s;
          items.push({ z: at.z + cp.gz, pri: 3, x: gx, draw: () => Clay.drawCap(ctx, gx, gy - cp.h * D.C * s, gy, s, colorOf(id),
            (u.armor || 0) === 0, cp.spin, Math.max(0.8, a.alpha), (u.armor || 0) >= 3, Clay.capShape && Clay.capShape(u)) });
        }
      } else see.push(draw);
    });
    drawStanding(items, see);

    // Flags as they stand at this moment: the last whole second played (scores and who grabbed them).
    if (res.flagScores) {
      const k = r >= slot.start + slot.dur ? sec : sec - 1;
      D.flags(ctx, S.view, S.flags, res.flagScores[k], res.flagTaken && res.flagTaken[k], (id) => (unitById(id) || {}).color);
      res.events.filter((e) => e.kind === 'grab').forEach((e) => {
        const at = p.sched[e.t].start + p.sched[e.t].dur, age = r - at;
        if (age < 0 || age > 1.4) return;
        const f = S.flags[e.flag], c = D.center(S.view, f);
        ctx.save();
        ctx.globalAlpha = Math.min(1, (1.4 - age) / 0.4);
        ctx.font = '800 ' + Math.round(s * 0.42) + 'px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#fffaf0';
        ctx.fillStyle = (unitById(e.id) || {}).color || '#2f7fd1';
        const y = c.y - s * (1.1 + age * 0.5);
        ctx.strokeText('Flag grabbed!', c.x, y);
        ctx.fillText('Flag grabbed!', c.x, y);
        ctx.restore();
      });
    }

    // Muzzle flashes, then bullets in flight and what each one does when it arrives.
    const muzzleOf = (id, pose) => {
      const u = unitById(id), a = anim[id];
      if (!a) { const c = D.center(S.view, u.pos); return { x: c.x, y: c.y - 0.6 * D.C * s }; }
      return Clay.muzzle(u, pose || 'aim', a.dir, a.x, a.y, s) || { x: a.x, y: a.y - 0.6 * D.C * s };
    };
    castIds.forEach((id) => {
      const a = anim[id];
      if (!a.flash) return;
      const m = muzzleOf(id, 'recoil'), th = a.dir * Math.PI / 3;
      Clay.flash(ctx, m.x, m.y, Math.atan2(Math.sin(th) * D.K, Math.cos(th)), s);
    });
    bullets.forEach((b) => {
      if (r < b.launch || r > b.arrive + 0.5) return;
      const a = muzzleOf(b.from);
      const ta = anim[b.to];
      const tc = ta ? Clay.chest(ta.pose, ta.x, ta.y, s) : (() => { const c = D.center(S.view, b.toHex); return { x: c.x, y: c.y - 0.7 * D.C * s }; })();
      const ang = angle(a, tc), alpha = lit(b), look = b.look;
      // A spread weapon fans its pellets out: each misses along its own line, and hits land across the target.
      const side = look.spread ? b.fan * s * 0.7 + (rnd(b.salt, 3, 5) - 0.5) * s * 0.12 : (rnd(b.salt, 3, 5) - 0.5) * s * 0.36;
      let end;
      if (b.kind === 'hit') { const k = look.spread ? 0.6 : 0.3; end = { x: tc.x + Math.cos(ang + 1.57) * side * k, y: tc.y + Math.sin(ang + 1.57) * side * k }; }
      else if (b.kind === 'bag') {
        const g = b.bag ? D.groundAt(S.view, b.bag) : null;
        const c = g ? { x: g.x, y: g.y - 0.3 * D.C * s } : { x: tc.x - Math.cos(ang) * s * 0.5, y: tc.y - Math.sin(ang) * s * 0.5 };
        end = { x: c.x + Math.cos(ang + 1.57) * side * 0.6, y: c.y + Math.sin(ang + 1.57) * side * 0.6 };
      } else if (look.spread) {
        const fa = ang + b.fan * look.spread + (rnd(b.salt, 7, 2) - 0.5) * 0.1, len = Math.hypot(tc.x - a.x, tc.y - a.y) + s * 0.9;
        end = { x: a.x + Math.cos(fa) * len, y: a.y + Math.sin(fa) * len };
      } else end = { x: tc.x + Math.cos(ang) * s * 0.75 + Math.cos(ang + 1.57) * side * 1.6, y: tc.y + Math.sin(ang) * s * 0.75 + Math.sin(ang + 1.57) * side * 1.6 };
      // A sniper's shot leaves a thin straight streak along its line that fades.
      if (look.line && r >= b.launch && r < b.launch + 0.45) D.streak(ctx, S.view, a.x, a.y, end.x, end.y, Math.min(1, (r - b.launch) / b.look.flight), (r - b.launch) / 0.45, colorOf(b.from), alpha);
      if (look.blast && b.j === 0 && r >= b.launch && r < b.launch + 0.3) D.blast(ctx, S.view, a.x, a.y, ang, look.spread, (r - b.launch) / 0.3, colorOf(b.from), alpha);
      const k = (r - b.launch) / (b.arrive - b.launch);
      if (k < 1) { D.bullet(ctx, S.view, a.x, a.y, end.x, end.y, k, colorOf(b.from), alpha, look); return; }
      const after = (r - b.arrive) / 0.5;
      if (b.kind === 'hit') D.spark(ctx, S.view, end.x, end.y, after, colorOf(b.from), alpha);
      else if (b.kind === 'bag') D.sand(ctx, S.view, end.x, end.y, after, alpha, b.salt);
      else { ctx.save(); ctx.globalAlpha = alpha; D.dust(ctx, S.view, end.x, end.y, ang, after, 1, b.salt); ctx.restore(); }
    });

    // Health bars (each bullet that lands takes its damage in segments that flash in the shooter's
    // colour and fade slowly), labels, a shield on anyone cover is protecting, and the "-N" for hits.
    castIds.forEach((id) => {
      const u = unitById(id), a = anim[id], at = pos[id];
      if (a.bar <= 0.02) return;
      ctx.save();
      ctx.globalAlpha = a.bar;
      const landed = bullets.filter((b) => b.to === id && b.kind === 'hit' && b.arrive <= r).sort((x, y) => y.arrive - x.arrive);
      const hp = Math.max(0, res.frames[0][id].hp - landed.reduce((n, b) => n + b.dmg, 0));
      const lost = landed.flatMap((b) => Array(b.dmg).fill({ color: colorOf(b.from), alpha: clamp01(1 - (r - b.arrive) / 2.2) }));
      D.pips(ctx, S.view, a.x, a.y, hp, R.maxHealth(u), u.armor * 3, lost);
      if (!a.dying) D.marker(ctx, S.view, u, a.x, a.y);
      ctx.restore();
      if (at.stopped && !a.dying) D.badge(ctx, a.x + s * 0.42, a.y - s * 0.9, s * 0.2, '#c0564c', '!');
      if (a.dying) return;
      let shieldA = 0;
      bullets.forEach((b) => {
        if (b.to !== id || !b.cover || r < b.launch) return;
        const k = r < b.arrive ? 1 : 1 - (r - b.arrive) / 0.5;
        shieldA = Math.max(shieldA, Math.min(1, k) * lit(b));
      });
      D.shield(ctx, S.view, a.x, a.y, shieldA);
    });
    [sec - 1, sec].forEach((t) => {
      castIds.forEach((id) => {
        const got = bullets.filter((b) => b.t === t && b.to === id && b.kind === 'hit' && b.arrive <= r);
        if (!got.length || !anim[id]) return;
        const last = Math.max(...got.map((b) => b.arrive));
        const k = (r - last) / 0.8;
        if (k >= 1) return;
        ctx.save();
        ctx.globalAlpha = focus && focus !== id && !got.some((b) => b.from === focus) ? 0.15 : 1;
        D.pop(ctx, S.view, anim[id].x, anim[id].y - s * 0.45, Math.max(0.01, k), got.reduce((n, b) => n + b.dmg, 0));
        ctx.restore();
      });
    });

    if (r < p.total) D.countdown(ctx, w / 2, S.view.size * 1.1, S.view.size * 0.75, sec, frac);
    if (p.paused) drawPaused(w);
    if (r >= p.total + TAIL) finishPlay();
  };

  const drawPaused = (w) => {
    const s = S.view.size;
    ctx.save();
    ctx.fillStyle = 'rgba(78,71,56,.85)';
    const x = w / 2 + s * 1.2, y = S.view.size * 1.1;
    ctx.fillRect(x, y - s * 0.35, s * 0.22, s * 0.7);
    ctx.fillRect(x + s * 0.36, y - s * 0.35, s * 0.22, s * 0.7);
    ctx.restore();
  };

  // ---------- Drawing ----------

  const resize = () => {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (S.level) S.view = D.layout(S.level, w, h);
  };

  const frame = (now) => {
    requestAnimationFrame(frame);
    if (!S.level || !S.view) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    ctx.clearRect(0, 0, w, h);
    D.ground(ctx, S.view, S.level);
    if (S.phase !== 'battle') D.deployHexes(ctx, S.view, S.level, S.phase === 'deploy');

    if (S.play) { drawPlayback(w, now); return; }
    const s = S.view.size;

    // On the ground: last turn's trails, shading for reach and danger, rings, aiming cones.
    D.trails(ctx, S.view, S.trails, S.squad.concat(S.enemies));
    const sel = unitById(S.selected);
    if (S.scrub > 0 && sel && up(sel)) D.range(ctx, S.view, S.level, sel, R.posAt(sel, S.plans[sel.id], S.scrub));
    const card = S.enemyCard && unitById(S.enemyCard);
    if (card && up(card) && S.scrub === 0) {
      const occupied = new Set(liveSquad().concat(liveEnemies()).map((u) => Hex.key(u.pos)));
      D.threat(ctx, S.view, S.level, card, occupied);
    }
    // The selected Breacher's reach, from where its orders end (or the second on the slider).
    const selU = unitById(S.selected);
    if (selU && up(selU) && selU.weapon === 'shotgun' && S.phase !== 'equip') {
      const plan = S.plans[selU.id] || [];
      const t = S.scrub > 0 ? S.scrub : R.SECONDS;
      const from = R.posAt(selU, plan, t);
      let still = 0, k = t;
      while (k > 0 && Hex.same(R.posAt(selU, plan, k), R.posAt(selU, plan, k - 1))) { still++; k--; }
      if (k === 0) still += selU.still;
      D.reach(ctx, S.view, S.level, Object.assign({}, selU, { still }), from, selU.color);
    }
    liveEnemies().forEach((e) => {
      if (S.enemyCard !== e.id) return;
      const p = D.center(S.view, e.pos);
      D.ringPath(ctx, p.x, p.y, s * 0.6);
      ctx.strokeStyle = '#c4524a';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    });
    liveSquad().forEach((u) => {
      if (u.id !== S.selected || S.scrub !== 0) return;
      const p = D.center(S.view, u.pos);
      D.ringPath(ctx, p.x, p.y, s * 0.55);
      ctx.fillStyle = u.color + '33';
      ctx.fill();
    });
    // Everyone faces whoever they would shoot; cones show how well they'd shoot right now.
    const face = {};
    const everyone = liveSquad().concat(liveEnemies());
    everyone.forEach((u) => {
      const foes = everyone.filter((x) => x.side !== u.side);
      const pick = R.pickTarget(S.level, u, foes);
      const a = D.center(S.view, u.pos);
      const ang = pick ? angle(a, D.center(S.view, pick.t.pos)) : defaultFacing(u);
      face[u.id] = pick ? Clay.dirOfAngle(ang) : D.homeDir(u);
      if (S.scrub === 0) D.cone(ctx, S.view, a.x, a.y, ang, R.stateOf(u), u.side === 'enemy' ? '#c4524a' : u.color);
    });

    // Standing things back to front, with the soldiers among them.
    const rushing = R.rusherTargets(S.level, liveEnemies(), liveSquad());
    const items = D.propItems(S.view, S.level), see = [];
    const stand = (u, p, alpha, anim, dim) => {
      const draw = () => D.soldier(ctx, S.view, u, p.x, p.y, alpha, 0, dim, anim);
      items.push({ z: p.z, pri: 2, x: p.x, draw });
      see.push(draw);
    };
    S.squad.concat(S.enemies).forEach((u) => {
      if (up(u)) return;
      const p = D.center(S.view, u.pos);
      items.push({ z: D.depth(u.pos), pri: 1, x: p.x, draw: () => D.fallen(ctx, S.view, u, p.x, p.y, 0.8, S.downDir[u.id]) });
    });
    liveEnemies().forEach((e) => {
      const p = D.center(S.view, e.pos);
      stand(e, { x: p.x, y: p.y, z: D.depth(e.pos) }, 1, { dir: face[e.id] }, e.habit === 'rusher' && !rushing[e.id]);
    });
    liveSquad().forEach((u) => {
      const p = D.center(S.view, u.pos);
      stand(u, { x: p.x, y: p.y, z: D.depth(u.pos) }, S.scrub > 0 ? 0.3 : 1, { dir: face[u.id] });
    });
    // Ghosts: where everyone on your side will be at the second picked on the slider, walking
    // if they are on the move then.
    if (S.scrub > 0) {
      liveSquad().forEach((u) => {
        const at = R.posAt(u, S.plans[u.id], S.scrub), was = R.posAt(u, S.plans[u.id], S.scrub - 1);
        const p = D.center(S.view, at), q = D.center(S.view, was);
        const moving = !Hex.same(at, was);
        stand(u, { x: p.x, y: p.y, z: D.depth(at) }, u.id === S.selected ? 0.95 : 0.75,
          moving ? { pose: 'walkA', dir: Clay.dirOfScreen(p.x - q.x, p.y - q.y) } : { dir: face[u.id] });
      });
    }
    drawStanding(items, see);

    // On top: patrol loops, flags, routes, orders, health bars, labels and chances.
    D.loops(ctx, S.view, S.enemies);
    D.flags(ctx, S.view, S.flags, null, null, (id) => (unitById(id) || {}).color);
    // The Tactician's route to the flag this turn (like a patrol loop: where it heads, not when).
    if (S.flags.length && !S.over && S.scrub === 0) {
      const ep = R.enemyPlans(S.level, liveEnemies(), liveSquad(), S.flags);
      liveEnemies().filter((e) => e.habit === 'tactician').forEach((e) => D.route(ctx, S.view, e.pos, ep[e.id]));
    }
    D.paths(ctx, S.view, liveSquad(), S.plans, S.selected, S.cut);
    if (S.scrub === 0) D.rushLines(ctx, S.view, liveEnemies(), liveSquad(), rushing);
    liveEnemies().forEach((e) => {
      const p = D.center(S.view, e.pos);
      D.pips(ctx, S.view, p.x, p.y, e.health, R.maxHealth(e), e.armor * 3);
      D.marker(ctx, S.view, e, p.x, p.y, e.habit === 'rusher' && !rushing[e.id]);
    });
    liveSquad().forEach((u) => {
      const p = D.center(S.view, u.pos);
      if (S.scrub === 0) D.pips(ctx, S.view, p.x, p.y, u.health, R.maxHealth(u), u.armor * 3);
      if (S.scrub === 0) D.marker(ctx, S.view, u, p.x, p.y);
    });
    // What the selected soldier could shoot: a chance tag on each enemy in reach, from where its
    // orders end (or from the second picked on the slider), at how still it will be by then.
    // Enemies are taken where they stand now; the game never guesses where they will be.
    if (sel && up(sel) && S.phase !== 'equip') {
      const plan = S.plans[sel.id] || [];
      const t = S.scrub > 0 ? S.scrub : R.SECONDS;
      const from = R.posAt(sel, plan, t);
      let still = 0, k = t;
      while (k > 0 && Hex.same(R.posAt(sel, plan, k), R.posAt(sel, plan, k - 1))) { still++; k--; }
      if (k === 0) still += sel.still;
      const shooter = Object.assign({}, sel, { still });
      const pick = R.pickTarget(S.level, Object.assign({}, shooter, { pos: from }), liveEnemies());
      liveEnemies().forEach((e) => {
        const hc = R.hitChance(S.level, shooter, e, from, e.pos);
        if (!hc) return;
        const p = D.center(S.view, e.pos);
        D.chanceTag(ctx, S.view, p.x, p.y, hc, sel.color, pick && pick.t.id === e.id);
      });
    }
    if (S.flash && !D.refusal(ctx, S.view, S.flash, now)) S.flash = null;
  };

  // ---------- Panels ----------

  const SHAPES = {
    circle: '<circle cx="8" cy="8" r="6"/>',
    triangle: '<path d="M8 1.5 14.5 13.5h-13z"/>',
    square: '<rect x="2.2" y="2.2" width="11.6" height="11.6"/>',
    diamond: '<path d="M8 1 15 8 8 15 1 8z"/>',
  };
  const BOOT = '<svg viewBox="0 0 16 16"><path d="M5 2h4v7l4 2v3H3V9z" fill="currentColor"/></svg>';
  const TARGET = '<svg viewBox="0 0 16 16" width="11" height="11"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="8" cy="8" r="2.2" fill="currentColor"/></svg>';
  // The target choice on each card: tap to cycle Easiest, Wounded, Nearest.
  const AIM_LOOK = {
    easy: ['Easiest', 'Fires at the enemy it is most likely to hit', '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="8" cy="8" r="1.8" fill="currentColor"/></svg>'],
    wounded: ['Wounded', 'Fires at the enemy with the least health left', '<svg viewBox="0 0 16 16"><path d="M8 14s-5.5-3.4-5.5-7.2A3 3 0 0 1 8 5a3 3 0 0 1 5.5 1.8C13.5 10.6 8 14 8 14z" fill="currentColor"/><path d="M8.6 5.3 7 8.4l2 1-1.4 3" fill="none" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>'],
    near: ['Nearest', 'Fires at the closest enemy', '<svg viewBox="0 0 16 16"><circle cx="4" cy="11" r="2.4" fill="currentColor"/><circle cx="12" cy="5" r="2.4" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M6 9l3.5-2.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>'],
  };
  const cycleAim = (u) => {
    if (S.play || S.over || S.phase === 'equip' || !up(u)) return;
    u.aim = R.AIMS[(R.AIMS.indexOf(u.aim) + 1) % R.AIMS.length];
    const n = S.squad.indexOf(u);
    if (n >= 0) S.run.roster[n].aim = u.aim;
    saveRun();
    Snd.play('tap');
    refreshPanels();
  };
  const HURT = '<svg viewBox="0 0 16 16" width="11" height="11"><path d="M8 14s-5.5-3.4-5.5-7.2A3 3 0 0 1 8 5a3 3 0 0 1 5.5 1.8C13.5 10.6 8 14 8 14z" fill="currentColor"/></svg>';
  const hitLine = (id) => {
    const st = S.stats && S.stats[id];
    if (!st) return '';
    let out = '';
    if (st.fired) out += '<span class="score" title="Bullets that hit, out of bullets fired, last turn">' + TARGET + '<b>' + st.hit + '</b>/' + st.fired + '</span>';
    const took = S.taken && S.taken[id];
    if (took) out += '<span class="score hurt" title="Damage taken last turn">' + HURT + '-' + took + '</span>';
    return out;
  };

  const refreshPanels = () => {
    if (!S.play) setFlagLine();
    const squad = $('squad');
    squad.innerHTML = '';
    S.squad.forEach((u) => {
      const plan = S.plans[u.id] || [];
      const card = document.createElement('button');
      card.className = 'card' + (u.id === S.selected && up(u) ? ' sel' : '') + (up(u) ? '' : ' down');
      card.dataset.id = u.id;
      card.style.setProperty('--c', u.color);
      const used = R.movesUsed(u, plan), left = R.maxMoves(u) - used;
      let cells = '';
      // A sniper's card marks the seconds it will fire (every second second of standing still).
      const slow = R.WEAPONS[u.weapon].everyOther && up(u);
      let still = u.still || 0;
      for (let t = 1; t <= R.SECONDS; t++) {
        let k = '';
        const moved = t <= plan.length && !Hex.same(R.posAt(u, plan, t), R.posAt(u, plan, t - 1));
        if (t <= plan.length) k = moved ? 'move' : 'wait';
        still = moved ? 0 : still + 1;
        if (slow && R.firesAt(u.weapon, still)) k += ' fire';
        cells += '<span class="cell ' + k + '"></span>';
      }
      card.innerHTML =
        '<span class="row"><svg class="badge" viewBox="0 0 16 16" fill="#fff" stroke="' + u.color + '" stroke-width="2.4">' + SHAPES[u.shape] + '</svg>' +
        '<span class="nm">' + R.unitName(u) + '</span></span>' +
        '<span class="strip">' + cells + '</span>' +
        (up(u) ? '<span class="moves' + (left <= 0 ? ' none' : '') + '">' + BOOT + left + hitLine(u.id) + '</span>' : '<span class="moves">Down</span>') +
        (up(u) ? '<span class="aim" role="button" title="' + AIM_LOOK[u.aim][1] + ' (tap to change)">' + AIM_LOOK[u.aim][2] + AIM_LOOK[u.aim][0] + '</span>' : '');
      card.addEventListener('click', (ev) => {
        select(u.id);
        if (ev.target.closest('.aim')) cycleAim(u);
      });
      squad.appendChild(card);
    });

    const track = $('scrub-track');
    if (!track.dataset.built) {
      track.innerHTML = '<div class="line"></div><div class="fill"></div>' +
        Array.from({ length: 8 }, (_, i) => '<div class="stop" data-i="' + i + '">' + i + '</div>').join('');
      track.dataset.built = '1';
    }
    track.querySelectorAll('.stop').forEach((el) => {
      const i = +el.dataset.i;
      el.style.left = (i / 7 * 100) + '%';
      el.classList.toggle('on', i === S.scrub);
      el.classList.toggle('past', i < S.scrub);
    });
    track.querySelector('.fill').style.width = (S.scrub / 7 * 100) + '%';

    const busy = !!S.play;
    const goBtn = $('go');
    goBtn.textContent = busy ? (S.play.paused ? 'Resume' : 'Pause') : 'Go!';
    goBtn.classList.toggle('pause', busy);
    goBtn.disabled = !busy && !!S.over;
    const has = (S.plans[S.selected] || []).length > 0;
    $('undo').disabled = busy || !!S.over || !has;
    $('clear').disabled = busy || !!S.over || !has;
    $('replay').disabled = busy || !S.last;
    // While a turn plays, the small buttons give way to fast forward.
    ['undo', 'clear', 'replay'].forEach((id) => { $(id).hidden = busy; });
    $('fast').hidden = !busy;
    $('fast').classList.toggle('on', !!S.fast);
    $('fast').setAttribute('aria-pressed', S.fast ? 'true' : 'false');

    // Which panels each stage shows: gear (equip), start spots (deploy), or the fight (battle).
    const ph = S.phase;
    $('bank').querySelector('b').textContent = S.run.bank;
    $('equip').hidden = ph !== 'equip';
    $('scrub').hidden = ph !== 'battle';
    $('squad').hidden = ph === 'equip';
    $('actions').hidden = ph === 'equip';
    $('prev-level').disabled = ph !== 'equip' || S.index <= 0;
    $('next-level').disabled = ph !== 'equip' || S.index >= maxIndex();
    if (ph === 'deploy') {
      ['undo', 'clear', 'replay', 'fast', 'retreat'].forEach((id) => { $(id).hidden = true; });
      $('back').hidden = false;
      goBtn.textContent = 'Start';
      goBtn.disabled = false;
    } else if (ph === 'battle') {
      $('back').hidden = true;
      $('retreat').hidden = busy || !!S.over;
      const armed = performance.now() - retreatArmed < 3000;
      $('retreat').classList.toggle('armed', armed);
      $('retreat').textContent = armed ? 'Sure?' : 'Retreat';
    }
    if (ph === 'equip') renderEquip();
  };

  // ---------- The gear screen ----------
  const COIN = '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.5" fill="#e3b341" stroke="#a87b16" stroke-width="1.5"/></svg>';
  const FLAG_ICON = '<svg viewBox="0 0 16 16"><path d="M4 15V1.5" stroke="#5a4a3a" stroke-width="1.8" stroke-linecap="round"/><path d="M4.6 2 13.5 5 4.6 8z" fill="#c4524a"/></svg>';
  const AIM = '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 1v4M8 11v4M1 8h4M11 8h4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  const RISK = '<svg viewBox="0 0 16 16"><path d="M8 1.8 15 14H1z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8 6v3.6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="8" cy="11.8" r="1" fill="currentColor"/></svg>';
  const GAIN = '<svg viewBox="0 0 16 16"><path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const GUNS = {
    pistol: '<svg viewBox="0 0 60 22"><path d="M22 7h16v5H31l-1 6h-5l1-6h-4z" fill="#3a3a36"/></svg>',
    rifle: '<svg viewBox="0 0 60 22"><path d="M4 9h40v4H30l-2 6h-5l1-6h-8l-4 5H5l3-5H4z" fill="#3a3a36"/><path d="M44 10h12v2H44z" fill="#3a3a36"/></svg>',
    shotgun: '<svg viewBox="0 0 60 22"><path d="M5 11l9-3v8l-9 2z" fill="#6b4a2a"/><path d="M14 8h11v6H14z" fill="#3a3a36"/><path d="M25 8.5h26v3.5H25z" fill="#3a3a36"/><path d="M29 12h11v3.5H29z" fill="#6b4a2a"/></svg>',
    sniper: '<svg viewBox="0 0 60 22"><path d="M2 11l10-3v7l-10 3z" fill="#6b4a2a"/><path d="M12 9h14v4h-6l-1 5h-4l1-5h-4z" fill="#3a3a36"/><path d="M26 10h32v2H26z" fill="#3a3a36"/><rect x="16" y="4" width="12" height="3.5" rx="1.7" fill="#3a3a36"/><path d="M20 7.5v1.5M24 7.5v1.5" stroke="#3a3a36" stroke-width="1.4"/></svg>',
  };
  // What each weapon does, in numbers the rules use: bullets x best chance, and reach in hexes.
  const GUN_LINE = {
    pistol: ['Pistol', '2 &times; 50%', 'reach 3'],
    rifle: ['Rifle', '3 &times; 75% still', 'reach 5'],
    shotgun: ['Shotgun', '4 &times; 80% close', 'reach 3'],
    sniper: ['Sniper rifle', '1 &times; 4 dmg, up to 90%', 'reach 7'],
  };
  const PLATE = (on) => '<svg viewBox="0 0 16 16"><path d="M8 1.5 14 4v4.5c0 3-2.6 5.2-6 6-3.4-.8-6-3-6-6V4z" fill="' + (on ? '#6f8bb0' : 'none') + '" stroke="' + (on ? '#3f5677' : '#cfc5a6') + '" stroke-width="1.6"/></svg>';
  const shake = (el) => { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); };

  const renderEquip = () => {
    const run = S.run, data = S.levelData[S.index];
    const rw = C.rewardFor(run, data);
    $('money').innerHTML =
      '<span class="chip bank" title="Credits in the bank">' + COIN + run.bank + '</span>' +
      '<span class="chip risk" title="Gear going in: lost if the soldier carrying it falls">' + RISK + 'At risk ' + C.atRisk(run) + '</span>' +
      '<span class="chip gain" title="Pay for taking down every enemy here (paid however the level ends)">' + AIM + '+' + S.enemies.reduce((s, e) => s + C.killPay(e), 0) + '</span>' +
      S.flags.filter((f) => f.pay).map((f) => '<span class="chip gain" title="Pay for grabbing the enemy flag: stand a soldier on it (paid however the level ends)">' + FLAG_ICON + '+' + f.pay + '</span>').join('') +
      '<span class="chip gain" title="' + (rw.first ? 'First clear' : 'Replay') + ' pays ' + rw.base + (rw.bonus ? '; ' + rw.bonus + ' more if nobody is lost (once)' : '') + '">' + GAIN + '+' + rw.base + (rw.bonus ? ' +' + rw.bonus : '') + '</span>';
    const kits = $('kits');
    kits.innerHTML = '';
    run.roster.forEach((k, n) => {
      const look = SQUAD[n];
      const card = document.createElement('div');
      card.className = 'kit';
      card.style.setProperty('--c', look.color);
      const bought = k.weapon !== 'pistol';
      let html = '<span class="nm"><svg class="badge" viewBox="0 0 16 16" width="13" height="13" fill="#fff" stroke="' + look.color + '" stroke-width="2.4">' + SHAPES[look.shape] + '</svg>&nbsp;' + R.unitName(k) + '</span>';
      html += '<button class="slot weapon' + (bought ? ' full' : '') + (S.picking === n ? ' open' : '') + '" data-n="' + n + '" data-kind="weapon" title="Choose a weapon">' +
        GUNS[k.weapon] + (bought ? '<span class="price">+' + C.PRICE[k.weapon] + '</span>' : '<span class="price more">&#9662;</span>') + '</button>';
      html += '<span class="armors">';
      for (let j = 0; j < C.MAX_ARMOR; j++) {
        const on = j < k.armor, next = j === k.armor;
        html += '<button class="slot armor' + (on ? ' full' : '') + (next && run.bank < C.PRICE.armor ? ' cant' : '') + '" data-n="' + n + '" data-kind="armor" data-j="' + j + '" title="' + (on ? 'Sell armor (+' + C.PRICE.armor + ')' : 'Buy armor (' + C.PRICE.armor + '): +3 health, one fewer move') + '">' +
          PLATE(on) + (on && j === k.armor - 1 ? '<span class="price">+' + C.PRICE.armor + '</span>' : next ? '<span class="price">' + C.PRICE.armor + '</span>' : '') + '</button>';
      }
      html += '</span>';
      card.innerHTML = html;
      kits.appendChild(card);
    });
    // The weapon picker: one row per weapon, its numbers and its price, for the soldier tapped.
    const pick = $('picker');
    if (S.picking !== null && S.picking !== undefined) {
      const n = S.picking, k = run.roster[n];
      pick.innerHTML = R.WEAPON_ORDER.map((w) => {
        const have = k.weapon === w, can = have || C.canSet(run, n, w);
        const cost = C.PRICE[w] - C.PRICE[k.weapon];
        const money = have ? '<span class="have">Carrying</span>' : cost > 0 ? '<span class="cost">&minus;' + cost + '</span>' : cost < 0 ? '<span class="back">+' + (-cost) + '</span>' : '<span class="even">swap</span>';
        return '<button class="pk' + (have ? ' have' : '') + (can ? '' : ' cant') + '" data-w="' + w + '">' + GUNS[w] +
          '<span class="pk-t"><span><b>' + GUN_LINE[w][0] + '</b> &rarr; ' + R.WEAPONS[w].noun + '</span><small>' + GUN_LINE[w][1] + ' &middot; ' + GUN_LINE[w][2] + '</small></span>' + money + '</button>';
      }).join('');
      pick.style.setProperty('--c', SQUAD[n].color);
      pick.hidden = false;
      pick.querySelectorAll('.pk').forEach((el) => el.addEventListener('click', () => {
        const w = el.dataset.w;
        if (w === k.weapon) { S.picking = null; refreshPanels(); return; }
        const sells = C.PRICE[w] < C.PRICE[k.weapon];
        if (!C.setWeapon(run, n, w)) { shake(el); Snd.play('no'); return; }
        Snd.play(sells ? 'sell' : 'buy');
        S.picking = null;
        refitSquad();
        saveRun();
        refreshPanels();
      }));
    } else pick.hidden = true;

    kits.querySelectorAll('.slot').forEach((el) => el.addEventListener('click', () => {
      const n = +el.dataset.n, k = run.roster[n];
      if (el.dataset.kind === 'weapon') { S.picking = S.picking === n ? null : n; Snd.play('tap'); refreshPanels(); return; }
      S.picking = null;
      let ok;
      ok = +el.dataset.j < k.armor ? C.sellArmor(run, n) : C.buyArmor(run, n);
      if (!ok) { shake(el); Snd.play('no'); return; }
      Snd.play(el.classList.contains('full') ? 'sell' : 'buy');
      refitSquad();
      saveRun();
      refreshPanels();
    }));
  };

  const HABITS = {
    sentry: { name: 'Sentry', path: '<path d="M12 4v16M8 8h8M5 13c0 4 3 7 7 7s7-3 7-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>' },
    patroller: { name: 'Patroller', path: '<path d="M18 9a7 7 0 1 0 1 6M19 4v5h-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>' },
    tactician: { name: 'Tactician', path: '<path d="M7 21V3" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M7 3l11 4-11 4z" fill="currentColor"/>' },
    rusher: { name: 'Rusher', path: '<path d="M7 5l5 5 5-5M7 12l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' },
  };

  const showEnemy = (e) => {
    S.enemyCard = e.id;
    const hb = HABITS[e.habit] || HABITS.sentry;
    const max = R.maxHealth(e), armorHp = e.armor * 3;
    let pips = '';
    for (let i = 0; i < max; i++) pips += '<span class="pip' + (i >= e.health ? ' gone' : i >= max - armorHp ? ' armor' : '') + '"></span>';
    const el = $('enemy-card');
    el.innerHTML = '<span class="name">' + R.unitName(e) + '</span>' +
      '<span class="habit"><svg viewBox="0 0 24 24">' + hb.path + '</svg>' + hb.name + (e.promoted ? ' (took over)' : '') + '</span>' +
      '<span class="pips">' + pips + '</span>' + hitLine(e.id) +
      '<span class="worth" title="Pay for taking it down">+' + C.killPay(e) + '</span>';
    el.hidden = false;
  };
  const hideEnemy = () => { S.enemyCard = null; $('enemy-card').hidden = true; };

  const showResult = () => {
    const box = $('result'), res = S.result, how = S.over;
    box.className = how;
    const flagTaken = how === 'flag';
    const fell = how === 'won' && !liveSquad().length;
    $('result-title').textContent = how === 'won' ? (fell ? 'Cleared, but the squad fell' : 'Level cleared') : how === 'retreat' ? 'Retreated' : flagTaken ? 'Flag taken' : 'Squad lost';
    $('result-line').textContent = S.turn + (S.turn === 1 ? ' turn' : ' turns');
    let rows = '';
    if (res) {
      res.rows.forEach((x) => {
        const look = SQUAD[x.i];
        rows += '<div class="r"><svg viewBox="0 0 16 16" fill="#fff" stroke="' + look.color + '" stroke-width="2.4">' + SHAPES[look.shape] + '</svg>' +
          '<span class="what">' + R.unitName(x.kit) + '</span>' +
          (x.home ? '<span class="home">Home</span>' : '<span class="gone">' + (x.lost ? 'Lost &minus;' + x.lost : 'Lost') + '</span>') + '</div>';
      });
      if (res.kills) rows += '<div class="r earn" title="Pay for enemies taken down">' + AIM + res.kills + ' down +' + res.killPay + '</div>';
      if (res.grabs) rows += '<div class="r earn" title="Pay for grabbing the enemy flag">' + FLAG_ICON + 'Flag grabbed +' + res.grabPay + '</div>';
      if (res.base) rows += '<div class="r earn" title="Pay for clearing the level">' + COIN + 'Cleared +' + res.base + (res.bonus ? ', nobody lost +' + res.bonus : '') + '</div>';
    }
    $('result-rows').innerHTML = rows;
    $('watch').hidden = !S.last;
    $('onward').hidden = how !== 'won' || S.index >= S.levelData.length - 1;
    box.hidden = false;
  };

  // ---------- Input ----------

  let down = null;
  canvas.addEventListener('pointerdown', (ev) => { down = { x: ev.offsetX, y: ev.offsetY }; });
  canvas.addEventListener('pointerup', (ev) => {
    if (!down) return;
    const moved = Math.hypot(ev.offsetX - down.x, ev.offsetY - down.y);
    down = null;
    if (moved > 14) return;
    if (S.play) {
      const near = Object.keys(S.play.pos).find((id) => Math.hypot(S.play.pos[id].x - ev.offsetX, S.play.pos[id].y - S.view.size * 0.35 - ev.offsetY) < S.view.size * 0.6);
      if (near) S.focus = S.focus === near ? null : near;
      else togglePause();
      return;
    }
    // Tapping a soldier's body counts as tapping the hex it stands on (the nearest one wins).
    const sz = S.view.size;
    const body = S.level && liveSquad().concat(liveEnemies()).map((u) => ({ u, p: D.center(S.view, u.pos) }))
      .filter((o) => Math.abs(ev.offsetX - o.p.x) < sz * 0.32 && ev.offsetY < o.p.y + sz * 0.1 && ev.offsetY > o.p.y - sz * 1.05)
      .sort((a, b) => b.p.y - a.p.y)[0];
    const h = body ? body.u.pos : D.hexAt(S.view, S.level, ev.offsetX, ev.offsetY);
    if (h) tapHex(h);
    else hideEnemy();
  });

  const track = $('scrub-track');
  let scrubbing = false;
  const scrubTo = (ev) => {
    const r = track.getBoundingClientRect();
    const k = Math.round(Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * 7);
    if (k !== S.scrub) { S.scrub = k; refreshPanels(); }
  };
  track.addEventListener('pointerdown', (ev) => {
    if (S.play) return;
    scrubbing = true;
    track.setPointerCapture(ev.pointerId);
    scrubTo(ev);
  });
  track.addEventListener('pointermove', (ev) => { if (scrubbing) scrubTo(ev); });
  track.addEventListener('pointerup', () => { scrubbing = false; });

  $('undo').addEventListener('click', undo);
  $('clear').addEventListener('click', clear);
  $('replay').addEventListener('click', replay);
  // Fast forward plays three times as fast; it stays on for later turns until switched off.
  S.fast = localStorage.getItem('sss-fast') === '1';
  $('fast').addEventListener('click', () => {
    S.fast = !S.fast;
    localStorage.setItem('sss-fast', S.fast ? '1' : '0');
    refreshPanels();
  });
  $('go').addEventListener('click', go);
  $('watch').addEventListener('click', replay);
  $('again').addEventListener('click', () => startLevel(S.index));
  $('onward').addEventListener('click', () => startLevel(Math.min(S.index + 1, maxIndex())));
  $('prev-level').addEventListener('click', () => { if (S.phase === 'equip' && S.index > 0) startLevel(S.index - 1); });
  $('next-level').addEventListener('click', () => { if (S.phase === 'equip' && S.index < maxIndex()) startLevel(S.index + 1); });
  // The menu: sound on or off, Send feedback, Privacy. Opening it pauses a playing turn.
  const SPEAKER = (on) => '<svg viewBox="0 0 20 20"><path d="M3 8h3l4-3v10l-4-3H3z" fill="currentColor"/>' + (on ? '<path d="M13 7.5a4 4 0 0 1 0 5M15.5 5.5a7 7 0 0 1 0 9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' : '<path d="M13 8l4 4M17 8l-4 4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>') + '</svg>';
  const menu = $('menu');
  const drawMenu = () => { $('m-sound').innerHTML = SPEAKER(Snd.on) + (Snd.on ? 'Sound on' : 'Sound off'); $('m-sound').setAttribute('aria-checked', Snd.on); };
  const openMenu = (open) => {
    menu.hidden = !open;
    $('menu-btn').setAttribute('aria-expanded', open);
    if (open) { drawMenu(); if (S.play && !S.play.paused) togglePause(); }
  };
  $('menu-btn').addEventListener('click', (ev) => { ev.stopPropagation(); openMenu(menu.hidden); });
  document.addEventListener('pointerdown', (ev) => { if (!menu.hidden && !menu.contains(ev.target) && ev.target !== $('menu-btn') && !$('menu-btn').contains(ev.target)) openMenu(false); });
  $('m-sound').addEventListener('click', () => { Snd.set(!Snd.on); drawMenu(); Snd.play('tap'); });
  $('m-feedback').addEventListener('click', () => {
    openMenu(false);
    const where = 'Level ' + (S.index + 1) + ', ' + S.phase + (S.phase === 'battle' ? ' turn ' + S.turn : '') + ', bank ' + S.run.bank;
    OHFeedback.open({ app: '7 Second Soldiers', version: $('version').textContent.slice(1), where });
  });
  $('to-deploy').addEventListener('click', toDeploy);
  $('back').addEventListener('click', toEquip);
  $('retreat').addEventListener('click', retreat);
  let restartArmed = -1e9;
  $('restart').addEventListener('click', () => {
    if (performance.now() - restartArmed > 3000) {
      restartArmed = performance.now();
      $('restart').textContent = 'Lose everything?';
      setTimeout(() => { $('restart').textContent = 'Start over'; }, 3000);
      return;
    }
    $('restart').textContent = 'Start over';
    C.forget(localStorage);
    S.run = C.newRun();
    startLevel(0);
  });
  // Re-measure whenever the map's box changes size (window resized, or the panels below grew).
  new ResizeObserver(resize).observe(canvas);

  // Test hook for automated checks in the browser.
  window.SSS = { S, C, tapHex, go, undo, clear, select, replay, togglePause, toDeploy, toEquip, beginBattle, retreat, startLevel };

  Promise.all([1, 2, 3, 4, 5, 6, 7].map((n) => fetch('levels/level-0' + n + '.json', { cache: 'no-cache' }).then((r) => r.json())))
    .then((data) => {
      S.levelData = data;
      const q = new URLSearchParams(location.search);
      // ?unlock=all opens every level for testing and saves nothing.
      S.unlockAll = q.get('unlock') === 'all';
      S.run = (!S.unlockAll && C.load(localStorage)) || C.newRun();
      if (S.unlockAll) S.run.bank = 1000;
      if (!(S.run.inLevel && resumeLevel())) {
        const want = parseInt(q.get('level'), 10);
        const i = want >= 1 && want <= data.length ? want - 1 : (S.run.level || 1) - 1;
        startLevel(Math.min(i, maxIndex()));
      }
      requestAnimationFrame(frame);
    });
})();
