// The rules of 7 Second Soldiers. No drawing code lives here, so a script can play the game
// without a screen (tools/test.js now, the simulator later).
//
// A plan is a list of up to 7 hexes: where the soldier stands at the end of seconds 1, 2, 3...
// A second where the hex doesn't change is a wait. Seconds after the plan ends are waits too.
(function (root) {
  const Hex = (typeof module !== 'undefined' && module.exports) ? require('./hex.js') : root.Hex;
  const R = {};
  const SECONDS = 7;
  R.SECONDS = SECONDS;

  // ---------- Kit ----------

  // Chance per bullet is for a target in the open at normal range: moving / steady / settled.
  R.WEAPONS = {
    pistol: { name: 'Pistol', noun: 'Recruit', bullets: 2, chance: [0.40, 0.45, 0.50], range: 3, long: 4 },
    rifle: { name: 'Assault rifle', noun: 'Trooper', bullets: 3, chance: [0.25, 0.50, 0.75], range: 5, long: 7 },
    // The shotgun (Breacher, Dec 11, 2026; review in docs/weapons-and-objectives-review.md): four
    // pellets whose chance falls with distance instead of a range band, and no extra reach from a hill.
    shotgun: {
      name: 'Shotgun', noun: 'Breacher', bullets: 4, range: 3, long: 3, noHigh: true,
      byDistance: [null, [0.60, 0.70, 0.80], [0.40, 0.45, 0.50], [0.15, 0.20, 0.25]],
    },
    // The sniper rifle (Sniper, Dec 11, 2026; review section 2): one 4-damage bullet, fired only on
    // every second second of standing still (2, 4, 6... seconds still, counted across turns), more
    // accurate the longer it has been still; reach 7 with no half-chance band (9 from a hill).
    sniper: {
      name: 'Sniper rifle', noun: 'Sniper', bullets: 1, damage: 4, range: 7, long: 7,
      byStill: [[2, 0.5], [4, 0.8], [6, 0.9]], everyOther: true,
    },
  };
  R.WEAPON_ORDER = ['pistol', 'rifle', 'shotgun', 'sniper'];
  // The chance of a sniper's shot after `still` seconds still (its next shot if it can't fire now).
  const stillChance = (w, still) => {
    const due = Math.max(2, still % 2 ? still + 1 : still);
    let c = 0;
    w.byStill.forEach(([s, ch]) => { if (due >= s) c = ch; });
    return c;
  };
  // Does this weapon fire with the shooter this many seconds still?
  R.firesAt = (weapon, still) => { const w = R.WEAPONS[weapon]; return !w.everyOther || (still >= 2 && still % 2 === 0); };
  // A weapon's best chance per bullet (settled, next hex for the shotgun), for scaling shading.
  R.topChance = (weapon) => { const w = R.WEAPONS[weapon]; return w.byDistance ? w.byDistance[1][2] : w.byStill ? w.byStill[w.byStill.length - 1][1] : w.chance[2]; };
  R.COVER = 0.4;          // target in cover: chance x 0.4
  R.LONG = 0.5;           // long range: chance x 0.5
  R.HIGH_RANGE = 2;       // high ground adds 2 hexes to both range bands
  R.SIGHT = 7;            // everyone sees 7 hexes...
  R.HIGH_SIGHT = 9;       // ...or 9 from high ground

  // Moving (changed hex this second), steady (first second standing), settled (second second onward).
  R.STATES = ['moving', 'steady', 'settled'];
  R.stateOf = (u) => (u.still <= 0 ? 0 : u.still === 1 ? 1 : 2);
  R.ARMOR_NAMES = ['', 'Light', 'Medium', 'Heavy'];

  R.unitName = (u) => {
    const noun = R.WEAPONS[u.weapon].noun;
    return u.armor ? R.ARMOR_NAMES[u.armor] + ' ' + noun : noun;
  };
  // Until buying comes in (step 5), each test level hands you the squad the money walk-through
  // in DESIGN.md section 7 says you could afford there; the simulator tunes against the same.
  // Each soldier is [weapon, armor pieces].
  R.TEST_KITS = {
    1: [['rifle', 0], ['rifle', 0], ['rifle', 0], ['pistol', 0]],
    2: [['rifle', 0], ['rifle', 0], ['rifle', 0], ['rifle', 1]],
    3: [['rifle', 1], ['rifle', 1], ['rifle', 1], ['rifle', 2]],
    4: [['rifle', 1], ['rifle', 1], ['rifle', 2], ['rifle', 2]],
    5: [['rifle', 3], ['rifle', 3], ['rifle', 3], ['rifle', 2]],
    6: [['rifle', 3], ['rifle', 3], ['rifle', 3], ['rifle', 3]],
    7: [['rifle', 3], ['rifle', 3], ['rifle', 3], ['sniper', 2]],
  };
  R.maxHealth = (u) => 10 + 3 * (u.armor || 0);
  R.maxMoves = (u) => SECONDS - (u.armor || 0);

  // ---------- Levels ----------
  // A level file writes its ground as rows of letters:
  //   .  open    #  building    c  low cover    ^  high ground    /  ramp    _  open, a start hex

  const LETTERS = {
    '.': { kind: 'open', height: 0 },
    '_': { kind: 'open', height: 0, deploy: true },
    '#': { kind: 'building', height: 0 },
    'c': { kind: 'cover', height: 0 },
    '^': { kind: 'open', height: 1 },
    '/': { kind: 'ramp', height: 0 },
  };

  R.loadLevel = (data) => {
    const h = data.rows.length, w = data.rows[0].length;
    const hexes = {};
    const deploy = [];
    data.rows.forEach((row, r) => {
      if (row.length !== w) throw new Error('Level ' + data.id + ': row ' + r + ' is ' + row.length + ' long, expected ' + w);
      [...row].forEach((ch, c) => {
        const t = LETTERS[ch];
        if (!t) throw new Error('Level ' + data.id + ': unknown letter "' + ch + '" at ' + c + ',' + r);
        hexes[c + ',' + r] = { kind: t.kind, height: t.height, deploy: !!t.deploy };
        if (t.deploy) deploy.push({ c, r });
      });
    });
    return {
      id: data.id, name: data.name, biome: data.biome || 'yard', w, h, hexes, deploy,
      enemies: data.enemies || [], objectives: data.objectives || [], showsOff: data.showsOff || null,
      squadStart: data.squadStart || null, rampTops: data.rampTops || {},
    };
  };

  R.ground = (level, h) => level.hexes[h.c + ',' + h.r] || null;

  // ---------- Enemy flags (Dec 11, 2026; review section 5) ----------
  // A level may have an enemy flag: {"type": "enemyFlag", "at": [c, r], "need": 14}. Every second
  // an enemy stands on it at the end of the second, the flag fills by one; when it is full the
  // level is lost that second. Each game keeps its own copy of the flags' scores.
  // Grabbing (Michael, Dec 11, 2026): one of your soldiers standing on a flag at the end of a second
  // takes it. It is out of play for the rest of the level (it can no longer fill, and the Tactician
  // goes back to rushing), and it pays "pay" credits however the level ends.
  R.flagsFor = (level) => level.objectives.filter((o) => o.type === 'enemyFlag')
    .map((o) => ({ c: o.at[0], r: o.at[1], need: o.need || 14, score: 0, pay: o.pay || 0, taken: null }));
  R.flagFull = (flags) => (flags || []).some((f) => f.score >= f.need);
  // Flags still in play: neither full nor taken.
  R.openFlags = (flags) => (flags || []).filter((f) => f.score < f.need && !f.taken);

  // Can anyone stand here at all? (Not off the map, not inside a building or a cover object.)
  R.standable = (level, h) => {
    const g = R.ground(level, h);
    return !!g && (g.kind === 'open' || g.kind === 'ramp');
  };

  // Ramps are one-way staircases (Michael, Dec 11, 2026): each climbs from its foot (a low hex) to
  // its top (one high hex), and those are the only two ways on or off it. A level names each ramp's
  // top in "rampTops": {"c,r": [c, r]}; without one, the first high neighbour up-left, up-right,
  // left, right, down-right or down-left is taken. The foot is the hex straight opposite the top.
  // dir: the top's direction from the ramp (0..5 = right, down-right, down-left, left, up-left, up-right).
  R.rampEnds = (level, h) => {
    level._ramps = level._ramps || {};
    const k = Hex.key(h);
    if (level._ramps[k]) return level._ramps[k];
    const ns = Hex.neighbors(h);
    const set = level.rampTops && level.rampTops[k];
    let dir = set ? ns.findIndex((n) => n.c === set[0] && n.r === set[1]) : -1;
    if (dir < 0) dir = [4, 5, 3, 0, 1, 2].find((i) => { const g = R.ground(level, ns[i]); return g && g.height > 0; });
    if (dir === undefined || dir < 0) return (level._ramps[k] = { top: null, foot: null, dir: -1 });
    return (level._ramps[k] = { top: ns[dir], foot: ns[(dir + 3) % 6], dir });
  };

  // One step from a to b, ignoring other soldiers. Between two ramps, or onto or off a ramp, only
  // its foot and top connect; otherwise only hexes of the same height do (so high ground is
  // reached only by a ramp's top or other high ground).
  R.canStep = (level, a, b) => {
    if (!Hex.isNeighbor(a, b) || !R.standable(level, b)) return false;
    const ga = R.ground(level, a), gb = R.ground(level, b);
    const end = (ramp, other) => { const e = R.rampEnds(level, ramp); return Hex.same(other, e.top) || Hex.same(other, e.foot); };
    if (ga.kind === 'ramp') return end(a, b);
    if (gb.kind === 'ramp') return end(b, a);
    return ga.height === gb.height;
  };

  // ---------- Units ----------

  let nextId = 1;
  R.makeUnit = (o) => {
    const u = {
      id: o.id || ('u' + nextId++), side: o.side, pos: { c: o.pos.c, r: o.pos.r },
      weapon: o.weapon || 'pistol', armor: o.armor || 0, habit: o.habit || null,
      loop: o.loop ? o.loop.map((p) => ({ c: p[0] !== undefined ? p[0] : p.c, r: p[1] !== undefined ? p[1] : p.r })) : null,
      color: o.color || null, shape: o.shape || null, aim: R.AIMS.includes(o.aim) ? o.aim : 'easy',
      still: 2, // everyone starts a level settled
    };
    u.health = R.maxHealth(u);
    return u;
  };

  // ---------- Sight, cover and hit chances ----------

  const high = (level, h) => { const g = R.ground(level, h); return !!g && g.height > 0; };
  const isBuilding = (level, h) => { const g = R.ground(level, h); return !!g && g.kind === 'building'; };
  const isCover = (level, h) => { const g = R.ground(level, h); return !!g && g.kind === 'cover'; };

  // Can a and b see each other? Building hexes block a straight line between centres. A line running
  // exactly along a border is blocked only when both hexes beside it are buildings. Always mutual.
  R.canSee = (level, a, b) => {
    const d = Hex.distance(a, b);
    const limit = (high(level, a) || high(level, b)) ? R.HIGH_SIGHT : R.SIGHT;
    if (d > limit) return false;
    if (d <= 1) return true;
    // Same answer both ways round: always draw the line from the "smaller" end.
    const [p, q] = Hex.key(a) < Hex.key(b) ? [a, b] : [b, a];
    const l1 = Hex.line(p, q, 1), l2 = Hex.line(p, q, -1);
    for (let i = 1; i < d; i++) {
      const b1 = isBuilding(level, l1[i]), b2 = isBuilding(level, l2[i]);
      if (b1 && b2) return false;
    }
    return true;
  };

  // Is the target in cover against this shooter? Yes if the line of fire crosses a cover object
  // touching the target's hex (not one touching the shooter's), or if the target is on high ground
  // and the shooter is below. Ties go to the target. Cover never stacks.
  R.inCover = (level, shooter, target) => {
    if (high(level, target) && !high(level, shooter)) return true;
    const lines = [Hex.line(shooter, target, 1), Hex.line(shooter, target, -1)];
    return lines.some((line) => line.slice(1, -1).some((h) =>
      isCover(level, h) && Hex.isNeighbor(h, target) && !Hex.isNeighbor(h, shooter)));
  };

  // The real chance per bullet that shooter s hits target t right now, or null if it can't shoot at t.
  // Uses s.still for the shooter's state; the target's movement doesn't matter.
  R.hitChance = (level, s, t, sPos, tPos) => {
    const a = sPos || s.pos, b = tPos || t.pos;
    const w = R.WEAPONS[s.weapon];
    const bonus = high(level, a) && !w.noHigh ? R.HIGH_RANGE : 0;
    const d = Hex.distance(a, b);
    if (d > w.long + bonus || !R.canSee(level, a, b)) return null;
    const state = R.stateOf(s);
    let chance = w.byDistance ? w.byDistance[Math.max(1, d)][state] : w.byStill ? stillChance(w, s.still || 0) : w.chance[state];
    const cover = R.inCover(level, a, b);
    const long = d > w.range + bonus;
    if (cover) chance *= R.COVER;
    if (long) chance *= R.LONG;
    // ready: fires this second (a sniper only on its firing seconds); damage per bullet that lands.
    return { chance, bullets: w.bullets, cover, long, state, distance: d, damage: w.damage || 1, ready: R.firesAt(s.weapon, s.still || 0) };
  };

  // Who a unit shoots: best chance; then the most wounded; then the nearest; then the leftmost.
  // A soldier's target choice (Michael's idea, #478): 'easy' fires at the best hit chance,
  // 'wounded' at the enemy with the least health left, 'near' at the closest. Only enemies it can
  // see and reach count, so a choice never stops it firing; ties fall back to the easiest shot.
  R.AIMS = ['easy', 'wounded', 'near'];
  R.pickTarget = (level, s, foes) => {
    let best = null;
    foes.forEach((t) => {
      if (t.health <= 0) return;
      const hc = R.hitChance(level, s, t);
      if (!hc) return;
      const c = { t, hc };
      if (!best) { best = c; return; }
      // A big single bullet goes to the healthiest of equal targets, so it isn't wasted on the nearly dead.
      const big = R.WEAPONS[s.weapon].damage > 1 ? -1 : 1;
      const easy = (x) => [-x.hc.chance, big * x.t.health, x.hc.distance, x.t.pos.c, x.t.pos.r];
      const k = (x) => (s.aim === 'wounded' ? [x.t.health].concat(easy(x))
        : s.aim === 'near' ? [x.hc.distance].concat(easy(x)) : easy(x));
      const ka = k(c), kb = k(best);
      for (let i = 0; i < ka.length; i++) {
        if (Math.abs(ka[i] - kb[i]) > 1e-9) { if (ka[i] < kb[i]) best = c; return; }
      }
    });
    return best;
  };

  // Seeded dice, so a turn can be replayed exactly.
  R.dice = (seed) => {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  R.enemiesFor = (level) => level.enemies.map((e, i) => R.makeUnit({
    id: 'e' + (i + 1), side: 'enemy', pos: { c: e.at[0], r: e.at[1] },
    weapon: e.weapon, armor: e.armor, habit: e.habit, loop: e.loop, aim: e.aim,
  }));

  // ---------- Plans ----------

  // Where a unit stands at second t (0 = start of the turn).
  R.posAt = (unit, plan, t) => {
    if (t <= 0 || !plan || plan.length === 0) return unit.pos;
    return plan[Math.min(t, plan.length) - 1];
  };

  R.movesUsed = (unit, plan) => {
    let n = 0;
    for (let t = 1; t <= plan.length; t++) if (!Hex.same(R.posAt(unit, plan, t), R.posAt(unit, plan, t - 1))) n++;
    return n;
  };

  // Every clash between friendly plans: two on one hex in the same second, two swapping,
  // or three or more stepping round in a ring. Returns a list of {t, ids, kind}.
  R.clashes = (units, plans) => {
    const out = [];
    for (let t = 1; t <= SECONDS; t++) {
      const where = {};
      units.forEach((u) => {
        const k = Hex.key(R.posAt(u, plans[u.id], t));
        (where[k] = where[k] || []).push(u.id);
      });
      Object.values(where).forEach((ids) => { if (ids.length > 1) out.push({ t, ids, kind: 'same' }); });

      // Rings (a swap is a ring of two): each mover steps onto the hex another mover is leaving.
      const prevOwner = {};
      units.forEach((u) => { prevOwner[Hex.key(R.posAt(u, plans[u.id], t - 1))] = u.id; });
      const moving = {};
      units.forEach((u) => {
        const a = R.posAt(u, plans[u.id], t - 1), b = R.posAt(u, plans[u.id], t);
        if (!Hex.same(a, b)) moving[u.id] = Hex.key(b);
      });
      const seen = new Set();
      Object.keys(moving).forEach((start) => {
        if (seen.has(start)) return;
        const path = [];
        let cur = start;
        while (cur && moving[cur] !== undefined && !path.includes(cur) && !seen.has(cur)) {
          path.push(cur);
          cur = prevOwner[moving[cur]];
        }
        path.forEach((id) => seen.add(id));
        if (cur && path.includes(cur)) {
          const ring = path.slice(path.indexOf(cur));
          out.push({ t, ids: ring, kind: ring.length === 2 ? 'swap' : 'ring' });
        }
      });
    }
    return out;
  };

  // Hexes nobody on your side may plan onto (enemies' starting hexes).
  const blockedByEnemy = (enemies) => {
    const s = new Set();
    (enemies || []).forEach((e) => { if (e.health > 0) s.add(Hex.key(e.pos)); });
    return s;
  };

  // Try to add one second to a soldier's plan: a wait (hex = where it already ends) or a step to a neighbour.
  // Returns {ok:true, plan} or {ok:false, reason, t, ids}.
  R.addStep = (level, units, plans, id, hex, enemies) => {
    const u = units.find((x) => x.id === id);
    const plan = plans[id] || [];
    if (plan.length >= SECONDS) return { ok: false, reason: 'full' };
    const end = R.posAt(u, plan, plan.length);
    const isWait = Hex.same(end, hex);
    if (!isWait) {
      if (!Hex.isNeighbor(end, hex)) return { ok: false, reason: 'far' };
      if (blockedByEnemy(enemies).has(Hex.key(hex))) return { ok: false, reason: 'enemy' };
      if (!R.canStep(level, end, hex)) return { ok: false, reason: 'ground' };
      if (R.movesUsed(u, plan) >= R.maxMoves(u)) return { ok: false, reason: 'moves' };
    }
    const next = plan.concat([{ c: hex.c, r: hex.r }]);
    const trial = Object.assign({}, plans, { [id]: next });
    const bad = R.clashes(units, trial).find((k) => k.ids.includes(id));
    if (bad) return { ok: false, reason: bad.kind, t: bad.t, ids: bad.ids.filter((x) => x !== id) };
    return { ok: true, plan: next };
  };

  // Find the quickest way from the end of a soldier's plan to a far hex, stepping round friends
  // second by second. Returns the new whole plan, or null if it can't be done this turn.
  R.route = (level, units, plans, id, target, enemies) => {
    const u = units.find((x) => x.id === id);
    const base = plans[id] || [];
    const start = R.posAt(u, base, base.length);
    if (!R.standable(level, target) || blockedByEnemy(enemies).has(Hex.key(target))) return null;
    const maxMoves = R.maxMoves(u);
    let frontier = [{ plan: base.slice(), moves: R.movesUsed(u, base) }];
    const seen = new Set([Hex.key(start) + '@' + base.length + 'm' + R.movesUsed(u, base)]);
    for (let len = base.length; len < SECONDS; len++) {
      const next = [];
      for (const node of frontier) {
        const here = R.posAt(u, node.plan, node.plan.length);
        const options = Hex.neighbors(here).map((n) => ({ hex: n, move: true }));
        options.push({ hex: here, move: false });
        for (const o of options) {
          if (o.move && node.moves >= maxMoves) continue;
          const tried = R.addStep(level, units, Object.assign({}, plans, { [id]: node.plan }), id, o.hex, enemies);
          if (!tried.ok) continue;
          const moves = node.moves + (o.move ? 1 : 0);
          if (Hex.same(o.hex, target)) return tried.plan;
          const key = Hex.key(o.hex) + '@' + tried.plan.length + 'm' + moves;
          if (seen.has(key)) continue;
          seen.add(key);
          next.push({ plan: tried.plan, moves });
        }
      }
      frontier = next;
    }
    return null;
  };

  // After an Undo or Clear, a friend's plan might now walk into someone. Cut such plans
  // short at the clash. The soldier just edited (keepId) keeps its plan. Returns the ids that were cut.
  R.repair = (units, plans, keepId) => {
    const cut = [];
    for (let guard = 0; guard < 50; guard++) {
      const k = R.clashes(units, plans)[0];
      if (!k) break;
      const victim = k.ids.find((x) => x !== keepId) || k.ids[0];
      plans[victim] = (plans[victim] || []).slice(0, Math.max(0, k.t - 1));
      if (!cut.includes(victim)) cut.push(victim);
    }
    return cut;
  };

  // ---------- Enemy habits ----------
  // Sentries never move. Patrollers walk their loop one hex a second, even under fire.
  // Rushers, at the start of the turn, pick the nearest soldier they can see and run for a free
  // hex beside where that soldier is standing; a rusher that sees nobody holds still.
  // Plans are built one at a time through the same clash check, so enemies never jam each other.
  // Enemies only know where your soldiers stand now, never your orders.

  // Which soldier each rusher is locked on, and the hex beside it that it runs for.
  // Returns {rusherId: {soldier, goal}} (goal null if it is already beside the soldier).
  R.rusherTargets = (level, enemies, squad) => {
    const out = {};
    const alive = enemies.filter((e) => e.health > 0);
    const you = (squad || []).filter((u) => u.health > 0);
    const taken = new Set();
    alive.forEach((e) => taken.add(Hex.key(e.pos)));
    you.forEach((u) => taken.add(Hex.key(u.pos)));
    const claimed = new Set();
    alive.filter((e) => e.habit === 'rusher').forEach((e) => {
      const seen = you.filter((u) => R.canSee(level, e.pos, u.pos));
      if (!seen.length) return;
      seen.sort((a, b) => Hex.distance(e.pos, a.pos) - Hex.distance(e.pos, b.pos) || a.health - b.health || a.pos.c - b.pos.c || a.pos.r - b.pos.r);
      const soldier = seen[0];
      if (Hex.isNeighbor(e.pos, soldier.pos)) { out[e.id] = { soldier: soldier.id, goal: null }; return; }
      const spots = Hex.neighbors(soldier.pos)
        .filter((h) => R.standable(level, h) && !taken.has(Hex.key(h)) && !claimed.has(Hex.key(h)))
        .sort((a, b) => Hex.distance(e.pos, a) - Hex.distance(e.pos, b) || a.c - b.c || a.r - b.r);
      const goal = spots[0] || soldier.pos;
      if (spots[0]) claimed.add(Hex.key(goal));
      out[e.id] = { soldier: soldier.id, goal };
    });
    return out;
  };

  // The best run toward a goal in one turn, moving every second it can: ends on the goal if it can
  // be reached, otherwise as close to it as possible. Never waits on purpose.
  const runToward = (level, units, plans, id, goal, blockers) => {
    const u = units.find((x) => x.id === id);
    let best = { plan: [], d: Hex.distance(u.pos, goal) };
    let frontier = [[]];
    const seen = new Set([Hex.key(u.pos) + '@0']);
    for (let len = 0; len < Math.min(SECONDS, R.maxMoves(u)); len++) {
      const next = [];
      for (const plan of frontier) {
        const here = R.posAt(u, plan, plan.length);
        const options = Hex.neighbors(here).sort((a, b) => Hex.distance(a, goal) - Hex.distance(b, goal) || a.c - b.c || a.r - b.r);
        for (const h of options) {
          const tried = R.addStep(level, units, Object.assign({}, plans, { [id]: plan }), id, h, blockers);
          if (!tried.ok) continue;
          const key = Hex.key(h) + '@' + tried.plan.length;
          if (seen.has(key)) continue;
          seen.add(key);
          const d = Hex.distance(h, goal);
          if (d < best.d) best = { plan: tried.plan, d };
          if (d === 0) return tried.plan;
          next.push(tried.plan);
        }
      }
      frontier = next;
    }
    return best.plan;
  };

  // Can someone walk from a to b at all (ground only, ignoring everyone)?
  R.canReach = (level, a, b) => {
    const seen = new Set([Hex.key(a)]);
    let front = [a];
    while (front.length) {
      if (front.some((h) => Hex.same(h, b))) return true;
      const next = [];
      front.forEach((h) => Hex.neighbors(h).forEach((n) => {
        if (seen.has(Hex.key(n)) || !R.canStep(level, h, n)) return;
        seen.add(Hex.key(n));
        next.push(n);
      }));
      front = next;
    }
    return false;
  };

  // If the level's Tactician has fallen and a flag is still open, the living enemy nearest the flag
  // takes over (marked as promoted so its icon can say so). Without this one kill turns a flag
  // level back into a level about waiting. An enemy that cannot walk to the flag (stuck on a hill
  // with no ramp) is never picked. Without a level, everyone counts as able to get there.
  R.promoteTactician = (enemies, flags, level) => {
    const open = R.openFlags(flags);
    const alive = enemies.filter((e) => e.health > 0);
    if (!open.length || !alive.length || alive.some((e) => e.habit === 'tactician')) return null;
    const able = level ? alive.filter((e) => open.some((f) => R.canReach(level, e.pos, f))) : alive;
    if (!able.length) return null;
    const near = (e) => Math.min(...open.map((f) => Hex.distance(e.pos, f)));
    const pick = able.slice().sort((a, b) => near(a) - near(b) || a.id.localeCompare(b.id))[0];
    pick.habit = 'tactician';
    pick.promoted = true;
    return pick;
  };

  // A Tactician heads, flat out, for the nearest flag not yet full and stops on it. If one of your
  // soldiers stands on the flag it stops beside them instead and fights. With no flag left it is a
  // rusher. Returns {id: goal hex or null if it should stay where it is}.
  R.tacticianGoals = (level, enemies, squad, flags) => {
    const out = {};
    const open = R.openFlags(flags);
    const you = (squad || []).filter((u) => u.health > 0);
    const alive = enemies.filter((e) => e.health > 0);
    const taken = new Set(alive.concat(you).map((u) => Hex.key(u.pos)));
    alive.filter((e) => e.habit === 'tactician').forEach((e) => {
      if (!open.length) return;
      const f = open.slice().sort((a, b) => Hex.distance(e.pos, a) - Hex.distance(e.pos, b))[0];
      const flag = { c: f.c, r: f.r };
      if (Hex.same(e.pos, flag)) { out[e.id] = null; return; }
      const holder = you.find((u) => Hex.same(u.pos, flag)) || alive.find((x) => x !== e && Hex.same(x.pos, flag));
      if (!holder) { out[e.id] = flag; return; }
      if (Hex.isNeighbor(e.pos, flag)) { out[e.id] = null; return; }
      const spot = Hex.neighbors(flag).filter((h) => R.standable(level, h) && !taken.has(Hex.key(h)))
        .sort((a, b) => Hex.distance(e.pos, a) - Hex.distance(e.pos, b) || a.c - b.c || a.r - b.r)[0];
      out[e.id] = spot || flag;
    });
    return out;
  };

  R.enemyPlans = (level, enemies, squad, flags) => {
    const plans = {};
    R.promoteTactician(enemies, flags, level);
    const open = R.openFlags(flags).length > 0;
    const alive = enemies.filter((e) => e.health > 0);
    alive.forEach((e) => { plans[e.id] = []; });
    alive.forEach((e) => {
      if (e.habit !== 'patroller' || !e.loop) return;
      let i = e.loop.findIndex((p) => Hex.same(p, e.pos));
      if (i < 0) return;
      for (let t = 1; t <= SECONDS; t++) {
        const step = e.loop[(i + t) % e.loop.length];
        const tried = R.addStep(level, alive, plans, e.id, step, []); // walks on regardless; bumps into anyone in the way
        if (!tried.ok) break;
        plans[e.id] = tried.plan;
      }
    });
    const goals = R.tacticianGoals(level, alive, squad, flags);
    alive.forEach((e) => {
      if (!goals[e.id]) return;
      plans[e.id] = runToward(level, alive, plans, e.id, goals[e.id], squad || []);
    });
    // A Tactician with no flag left to take behaves like a rusher.
    const asRushers = alive.map((e) => (e.habit === 'tactician' && !open ? Object.assign({}, e, { habit: 'rusher' }) : e));
    const targets = R.rusherTargets(level, asRushers, squad);
    alive.forEach((e) => {
      const tg = targets[e.id];
      if (!tg || !tg.goal) return;
      plans[e.id] = runToward(level, alive, plans, e.id, tg.goal, squad || []);
    });
    return plans;
  };

  // ---------- Playing out a turn (movement only, for now) ----------
  // Every second, everyone tries their step at once:
  //  - two or more reaching for the same hex: none enter
  //  - two swapping, or a ring stepping round: nobody moves
  //  - stepping into a hex whose occupant stays (or fails to leave): fails
  //  - stepping into a hex its occupant is leaving this second: allowed (single file)
  // A unit whose step fails stops for the rest of the turn.

  R.resolveSecond = (units, wants) => {
    const alive = units.filter((u) => u.health > 0);
    const failed = new Set();
    const movers = alive.filter((u) => !u.stopped && wants[u.id] && !Hex.same(wants[u.id], u.pos));
    const target = {};
    movers.forEach((u) => { target[u.id] = Hex.key(wants[u.id]); });

    const count = {};
    movers.forEach((u) => { count[target[u.id]] = (count[target[u.id]] || 0) + 1; });
    movers.forEach((u) => { if (count[target[u.id]] > 1) failed.add(u.id); });

    const owner = {};
    alive.forEach((u) => { owner[Hex.key(u.pos)] = u.id; });
    const isMover = (id) => target[id] !== undefined;

    // Rings: follow "steps onto the hex of" links among movers.
    const seen = new Set();
    movers.forEach((u) => {
      if (seen.has(u.id) || failed.has(u.id)) return;
      const path = [];
      let cur = u.id;
      while (cur && isMover(cur) && !failed.has(cur) && !path.includes(cur) && !seen.has(cur)) {
        path.push(cur);
        cur = owner[target[cur]];
      }
      path.forEach((id) => seen.add(id));
      if (cur && path.includes(cur)) path.slice(path.indexOf(cur)).forEach((id) => failed.add(id));
    });

    // Queues: stepping into a hex whose occupant is not successfully leaving fails.
    let changed = true;
    while (changed) {
      changed = false;
      movers.forEach((u) => {
        if (failed.has(u.id)) return;
        const occ = owner[target[u.id]];
        if (occ && occ !== u.id && (!isMover(occ) || failed.has(occ))) { failed.add(u.id); changed = true; }
      });
    }

    const result = { moved: [], blocked: [] };
    movers.forEach((u) => {
      if (failed.has(u.id)) { u.stopped = true; result.blocked.push(u.id); }
      else { u.pos = { c: wants[u.id].c, r: wants[u.id].r }; result.moved.push(u.id); }
    });
    return result;
  };

  // Play a whole turn. Each second, in order: everyone moves, then sees, then shoots, then all the
  // damage lands together, then anyone at 0 health falls (their hex is free from the next second).
  //
  // Returns:
  //   frames[0..7]: for every unit alive at the start, {c, r, hp, st} at the end of that second
  //                 (st: 0 moving, 1 steady, 2 settled; hp 0 = fell that second or earlier)
  //   shots[1..7]:  [{from, to, bullets, hits, chance, cover, long}]
  //   events:       [{t, id, kind: 'blocked' | 'fell', toward}]
  //   stats:        {id: {fired, hit}}
  // Units are changed in place to where (and how) they end up.
  //   flagAt:       the second a flag filled (the level is lost then; later seconds are empty)
  //   flagScores[0..7]: each flag's score at the end of that second (only with flags)
  //   flagTaken[0..7]:  for each flag, the id of the soldier who took it by the end of that second, or null
  R.playTurn = (level, units, plans, seed, flags) => {
    const roll = R.dice(seed === undefined ? 1 : seed);
    const cast = units.filter((u) => u.health > 0);
    cast.forEach((u) => { u.stopped = false; if (u.still === undefined) u.still = 2; });
    const snap = () => {
      const f = {};
      cast.forEach((u) => { f[u.id] = { c: u.pos.c, r: u.pos.r, hp: Math.max(0, u.health), st: R.stateOf(u) }; });
      return f;
    };
    const frames = [snap()];
    const shots = [[]];
    const events = [];
    const stats = {};
    cast.forEach((u) => { stats[u.id] = { fired: 0, hit: 0 }; });
    const startPos = {};
    cast.forEach((u) => { startPos[u.id] = u.pos; });
    const flagScores = flags && flags.length ? [flags.map((f) => f.score)] : null;
    const flagTaken = flagScores ? [flags.map((f) => f.taken)] : null;
    let flagAt = null;

    for (let t = 1; t <= SECONDS; t++) {
      if (flagAt) { shots.push([]); frames.push(snap()); flagScores.push(flags.map((f) => f.score)); flagTaken.push(flags.map((f) => f.taken)); continue; }
      // 1. Move.
      const wants = {};
      cast.forEach((u) => {
        const plan = plans[u.id];
        if (u.health <= 0 || !plan || u.stopped) return;
        wants[u.id] = R.posAt({ pos: startPos[u.id] }, plan, t);
      });
      const res = R.resolveSecond(cast, wants);
      res.blocked.forEach((id) => events.push({ t, id, kind: 'blocked', toward: wants[id] }));
      const moved = new Set(res.moved), blocked = new Set(res.blocked);
      cast.forEach((u) => {
        if (u.health <= 0) return;
        if (moved.has(u.id)) u.still = 0;
        else if (blocked.has(u.id)) u.still = 1; // a blocked soldier counts as steady this second
        else u.still++;
      });

      // 2-3. See and shoot. Everyone picks from where things stand now.
      const alive = cast.filter((u) => u.health > 0);
      const damage = {};
      const these = [];
      alive.forEach((s) => {
        const foes = alive.filter((x) => x.side !== s.side);
        const pick = R.pickTarget(level, s, foes);
        if (!pick || !pick.hc.ready) return;
        let hits = 0;
        for (let b = 0; b < pick.hc.bullets; b++) if (roll() < pick.hc.chance) hits++;
        damage[pick.t.id] = (damage[pick.t.id] || 0) + hits * pick.hc.damage;
        stats[s.id].fired += pick.hc.bullets;
        stats[s.id].hit += hits;
        these.push({ from: s.id, to: pick.t.id, bullets: pick.hc.bullets, hits, damage: pick.hc.damage, chance: pick.hc.chance, cover: pick.hc.cover, long: pick.hc.long });
      });

      // 4. Damage lands together.
      Object.keys(damage).forEach((id) => { const u = cast.find((x) => x.id === id); u.health -= damage[id]; });

      // 5. Fall.
      alive.forEach((u) => {
        if (u.health <= 0) { u.health = 0; events.push({ t, id: u.id, kind: 'fell' }); }
      });
      shots.push(these);
      frames.push(snap());

      // 6. Flags: one of yours still standing on a flag takes it; an enemy still standing on one
      // scores it a second.
      if (flagScores) {
        flags.forEach((f, i) => {
          if (f.score >= f.need || f.taken) return;
          const on = cast.find((u) => u.health > 0 && u.pos.c === f.c && u.pos.r === f.r);
          if (!on) return;
          if (on.side === 'you') { f.taken = on.id; events.push({ t, id: on.id, kind: 'grab', flag: i }); return; }
          f.score++;
          if (f.score >= f.need) { flagAt = t; events.push({ t, id: on.id, kind: 'flag', flag: i }); }
        });
        flagScores.push(flags.map((f) => f.score));
        flagTaken.push(flags.map((f) => f.taken));
      }
    }
    cast.forEach((u) => { u.stopped = false; });
    return { frames, shots, events, stats, flagAt, flagScores, flagTaken };
  };

  // Is the level over? 'won' when every enemy is down (even if your last soldiers fell in the same
  // second: the enemy is gone, so it counts as cleared; Michael, Dec 11, 2026), 'lost' when every
  // soldier is down and an enemy still stands, else null.
  // With flags, a full flag loses the level: 'flag' (your survivors walk off with their gear).
  R.outcome = (units, flags) => {
    if (R.flagFull(flags)) return 'flag';
    const you = units.some((u) => u.side === 'you' && u.health > 0);
    const them = units.some((u) => u.side === 'enemy' && u.health > 0);
    if (!them) return 'won';
    if (!you) return 'lost';
    return null;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = R;
  else root.Rules = R;
})(this);
