// Style test for 7 Second Soldiers: today's flat tokens against a slightly tilted view with
// real little characters, drawn in code (A) or filmed from clay models (B, Michael's pick).
// Test page only: nothing here is used by the game. Facing is for looks only (the rules have none).
//
// The tilted view follows the sprite contract: orthographic camera 55 degrees above the horizon,
// hex circumradius 1 world unit, ground +X right and +Z toward the viewer. A point (x, y, z) in
// world units lands on screen at (x * S, (z * sin55 - y * cos55) * S), S = hex size in pixels.
(function () {
  'use strict';
  const Hex = window.Hex, R = window.Rules, D = window.Draw;
  const SQ3 = Math.sqrt(3);
  const ELEV = 55 * Math.PI / 180, K = Math.sin(ELEV), C = Math.cos(ELEV);
  const TEAM = { blue: '#2f7fd1', red: '#c4524a' };
  const GUN = '#3a3a36', GUN_EDGE = '#e6dfca', SILVER = '#e9eff7', STEEL = '#3f5677';
  const INK = '#2a251d', SKIN = '#e8c29a', BOOT = '#3b3328';
  const UNITS = {
    recruit: { weapon: 'pistol', armor: 0, label: 'Recruit' },
    trooper: { weapon: 'rifle', armor: 1, label: 'Trooper' },
    breacher: { weapon: 'shotgun', armor: 2, label: 'Breacher' },
    sniper: { weapon: 'sniper', armor: 3, label: 'Sniper' },
  };
  const UNIT_ORDER = ['recruit', 'trooper', 'breacher', 'sniper'];
  const TEAMS = ['blue', 'red'];
  const SHOT_LOOK = {
    pistol: { dot: 0.075, trail: 0.2 }, rifle: { dot: 0.085, trail: 0.22 },
    shotgun: { dot: 0.055, trail: 0.12 }, sniper: { dot: 0.12, trail: 0.6 },
  };
  const HILL_DRAWN = 0.34, BLD = 1.25;
  const DIR_ARROWS = ['→', '↘', '↙', '←', '↖', '↗'];

  const ui = { look: 'clay', pose: 'stand', dir: 1, overlays: true, S: 28, fitted: true, playing: false, playT0: 0, dieT0: -99, seed: 0 };
  let dirty = true;
  const dpr = () => Math.min(3, window.devicePixelRatio || 1);

  // The filmed clay terrain (B): buildings, sandbags, high ground and ramps.
  const PROPS = { manifest: null, imgs: {}, loading: false };
  const hillH = () => (ui.look === 'clay' ? (PROPS.manifest && PROPS.manifest.plateau ? PROPS.manifest.plateau.world : 0.45) : HILL_DRAWN);

  // A small field in level 7's yard look: a hill with a ramp, a two-hex building, a sandbag wall.
  const ROWS = [
    '.....^^',
    '.#..../',
    '.#..cc.',
    '.......',
    '.......',
    '.......',
  ];
  const level = R.loadLevel({ id: 0, name: 'Style test', rows: ROWS });
  const groundAt = (h) => R.ground(level, h);
  const heightAt = (h) => {
    const g = groundAt(h);
    return !g ? 0 : g.height > 0 ? hillH() : g.kind === 'ramp' ? hillH() * 0.5 : 0;
  };
  const wpos = (h) => ({ x: SQ3 * (h.c + 0.5 * (h.r & 1)), z: 1.5 * h.r, y: heightAt(h) });
  const dirOfVec = (x, z) => ((Math.round(Math.atan2(z, x) / (Math.PI / 3)) % 6) + 6) % 6;
  const dirTo = (a, b) => {
    const p = wpos(a), q = wpos(b);
    return dirOfVec(q.x - p.x, q.z - p.z);
  };
  // Unit vector on the ground pointing from the shooter's hex to the target, i.e. the way a hit pushes.
  const awayFrom = (shooterHex, targetHex) => {
    const p = wpos(shooterHex), q = wpos(targetHex);
    const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1;
    return { x: dx / l, z: dz / l };
  };
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const jitter = (c, r, salt) => {
    const n = Math.sin(c * 12.9898 + r * 78.233 + (salt || 0) * 37.719) * 43758.5453;
    return n - Math.floor(n);
  };
  const shade = D.shade;

  // The cast, where they stand when nothing is playing.
  const CAST = [
    { id: 'tr', unit: 'trooper', team: 'blue', shape: 'circle', hex: { c: 1, r: 5 } },
    { id: 'rc', unit: 'recruit', team: 'blue', shape: 'triangle', hex: { c: 0, r: 3 } },
    { id: 'br', unit: 'breacher', team: 'red', habit: 'rusher', hex: { c: 4, r: 1 } },
    { id: 'sn', unit: 'sniper', team: 'red', habit: 'sentry', hex: { c: 6, r: 0 } },
  ];

  // ---------------------------------------------------------------- sprites (B)

  const SPR = { manifest: null, sheets: {}, loading: false };
  const whiteCache = new Map();
  const sheetKey = (unit, team) => unit + '-' + team;

  const loadSheet = (unit, team) => {
    const key = sheetKey(unit, team);
    const cur = SPR.sheets[key];
    if (cur && (cur.ok || cur.loading)) return;
    const img = new Image();
    SPR.sheets[key] = { img, ok: false, loading: true };
    img.onload = () => { SPR.sheets[key] = { img, ok: true, loading: false }; whiteCache.clear(); dirty = true; updateNote(); };
    img.onerror = () => { SPR.sheets[key] = { img: null, ok: false, loading: false }; };
    img.src = 'sprites/' + key + '.png?t=' + Date.now();
  };

  const loadSprites = () => {
    if (!SPR.manifest) {
      if (SPR.loading) return;
      SPR.loading = true;
      fetch('sprites/manifest.json?t=' + Date.now(), { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error('missing'))))
        .then((m) => { SPR.manifest = m; SPR.loading = false; loadSprites(); dirty = true; updateNote(); })
        .catch(() => { SPR.loading = false; });
      return;
    }
    UNIT_ORDER.forEach((u) => TEAMS.forEach((t) => loadSheet(u, t)));
  };
  const allSheetsReady = () => !!SPR.manifest && UNIT_ORDER.every((u) => TEAMS.every((t) => {
    const s = SPR.sheets[sheetKey(u, t)];
    return s && s.ok;
  }));
  const sheetReady = (unit, team) => {
    const s = SPR.sheets[sheetKey(unit, team)];
    return !!SPR.manifest && !!s && s.ok;
  };
  // Keep looking until every sheet is there, so a freshly filmed set shows up by itself.
  setInterval(() => { if (!allSheetsReady()) loadSprites(); }, 8000);

  // One cell of a sheet turned into a flat white silhouette, for the hit flash.
  const whiteCell = (unit, team, pi, dir) => {
    const key = sheetKey(unit, team) + ':' + pi + ':' + dir;
    let c = whiteCache.get(key);
    if (c) return c;
    const m = SPR.manifest, img = SPR.sheets[sheetKey(unit, team)].img, cw = m.cell[0], ch = m.cell[1];
    c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    const o = c.getContext('2d');
    o.drawImage(img, dir * cw, pi * ch, cw, ch, 0, 0, cw, ch);
    o.globalCompositeOperation = 'source-in';
    o.fillStyle = '#fffdf4';
    o.fillRect(0, 0, cw, ch);
    if (whiteCache.size > 200) whiteCache.clear();
    whiteCache.set(key, c);
    return c;
  };

  // Draws one cell of a filmed sheet with its foot point at (fx, fy). Returns false if not filmed.
  // white (0..1): how strongly to flash the figure white (a hit).
  const drawSprite = (ctx, unit, team, pose, dir, fx, fy, S, alpha, white) => {
    if (!sheetReady(unit, team)) return false;
    const m = SPR.manifest, img = SPR.sheets[sheetKey(unit, team)].img;
    const cw = m.cell[0], ch = m.cell[1], pi = m.poses.indexOf(pose);
    if (pi < 0) return false;
    const sc = S / m.ppu;
    const dx = fx - m.anchor[0] * sc, dy = fy - m.anchor[1] * sc, dw = cw * sc, dh = ch * sc;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, dir * cw, pi * ch, cw, ch, dx, dy, dw, dh);
    if (white > 0.01) {
      ctx.globalAlpha *= white;
      ctx.drawImage(whiteCell(unit, team, pi, dir), dx, dy, dw, dh);
    }
    ctx.restore();
    return true;
  };

  const spriteMuzzle = (unit, pose, dir, fx, fy, S) => {
    const m = SPR.manifest;
    if (!m || !m.muzzle || !m.muzzle[unit]) return null;
    const list = m.muzzle[unit][pose === 'recoil' ? 'recoil' : 'aim'];
    if (!list || !list[dir]) return null;
    const sc = S / m.ppu;
    return [fx + (list[dir][0] - m.anchor[0]) * sc, fy + (list[dir][1] - m.anchor[1]) * sc];
  };

  // ---------------------------------------------------------------- props (B)

  const loadProps = () => {
    if (PROPS.manifest || PROPS.loading) return;
    PROPS.loading = true;
    fetch('../props/manifest.json?t=' + Date.now(), { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('missing'))))
      .then((m) => {
        PROPS.manifest = m;
        PROPS.loading = false;
        m.props.forEach((p) => {
          const img = new Image();
          PROPS.imgs[p.file] = { img, ok: false };
          img.onload = () => { PROPS.imgs[p.file].ok = true; dirty = true; };
          img.src = '../props/' + p.file + '?t=' + Date.now();
        });
        dirty = true;
      })
      .catch(() => { PROPS.loading = false; });
  };
  setInterval(() => { if (!PROPS.manifest) loadProps(); }, 8000);

  const propReady = (file) => !!PROPS.manifest && !!PROPS.imgs[file] && PROPS.imgs[file].ok;
  const drawProp = (ctx, file, x, y, S) => {
    const m = PROPS.manifest, sc = S / m.ppu;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(PROPS.imgs[file].img, x - m.anchor[0] * sc, y - m.anchor[1] * sc, m.cell[0] * sc, m.cell[1] * sc);
    ctx.restore();
  };

  // A ramp rises toward its neighbouring high ground (0..5 = right, down-right, ... up-right).
  // With several, the views where the steps read best (behind, then in front) win.
  const rampDir = (h) => {
    const ns = Hex.neighbors(h);
    for (const i of [4, 5, 1, 2, 0, 3]) {
      const g = groundAt(ns[i]);
      if (g && g.height > 0) return i;
    }
    return 4;
  };

  // Which picture each terrain hex uses. Seeded by position (and the Shuffle button), so it never
  // flickers; every hex of one joined building shares a style, each picking its own version.
  const plan = { seed: null, files: null };
  const terrainPlan = () => {
    if (plan.seed === ui.seed && plan.files) return plan.files;
    const files = {}, seen = {}, s = ui.seed * 7.31;
    const styles = ['brick', 'concrete', 'shed'], covers = ['curved', 'straight', 'crate', 'barrel'];
    const pick = (list, c, r, salt) => list[Math.min(list.length - 1, Math.floor(jitter(c, r, salt + s) * list.length))];
    for (let r = 0; r < level.h; r++) for (let c = 0; c < level.w; c++) {
      const h = { c, r }, key = Hex.key(h), g = groundAt(h);
      if (!g) continue;
      if (g.kind === 'building') {
        if (seen[key]) continue;
        const comp = [], todo = [h];
        seen[key] = true;
        while (todo.length) {
          const q = todo.pop();
          comp.push(q);
          Hex.neighbors(q).forEach((n) => {
            const gn = groundAt(n), k = Hex.key(n);
            if (gn && gn.kind === 'building' && !seen[k]) { seen[k] = true; todo.push(n); }
          });
        }
        const style = pick(styles, c, r, 41);
        comp.forEach((q) => { files[Hex.key(q)] = 'building-' + style + '-' + Math.floor(jitter(q.c, q.r, 53 + s) * 3) % 3 + '.png'; });
      } else if (g.kind === 'cover') {
        // Never the same sandbag shape as a neighbour already chosen (two alike in a row looks goofy).
        const near = Hex.neighbors(h).map((n) => files[Hex.key(n)]).filter(Boolean);
        let i = covers.indexOf(pick(covers, c, r, 61));
        while (near.includes('cover-' + covers[i] + '.png')) i = (i + 1) % covers.length;
        files[key] = 'cover-' + covers[i] + '.png';
      }
      else if (g.height > 0) files[key] = 'high-' + (jitter(c, r, 71 + s) < 0.6 ? 'grass' : 'dry') + '.png';
      else if (g.kind === 'ramp') files[key] = 'ramp-steps-dir' + rampDir(h) + '.png';
    }
    plan.seed = ui.seed;
    plan.files = files;
    return files;
  };

  // ---------------------------------------------------------------- look A: drawn figures
  // A tiny puppet in world units (forward, up, side-to-its-right), turned to face dir and
  // projected like the camera, drawn as chunky flat shapes with dark outlines.

  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  const GUNS = {
    pistol: { L: 0.2, th: 0.075, hr: 0.03, hl: 0.06 },
    rifle: { L: 0.68, th: 0.055, hr: 0.16, hl: 0.42 },
    shotgun: { L: 0.5, th: 0.105, hr: 0.12, hl: 0.3 },
    sniper: { L: 1.0, th: 0.038, hr: 0.18, hl: 0.46 },
  };
  const LYING = { down: 1, dieC: 1 };
  const BAREHEAD = { dieA: 1, dieB: 1, dieC: 1, down: 1 };

  const joints = (pose, weapon) => {
    const pistol = weapon === 'pistol';
    const j = {
      hip: [0, 0.5, 0], neck: [0, 0.86, 0], head: [0, 1.0, 0], shL: [0, 0.84, -0.16], shR: [0, 0.84, 0.16],
      kneeL: [0.03, 0.27, -0.09], footL: [0, 0.03, -0.1], kneeR: [0.03, 0.27, 0.09], footR: [0, 0.03, 0.1],
    };
    const lowGun = () => {
      if (pistol) { j.gunB = [0.18, 0.6, 0.12]; j.gunD = norm([0.6, -0.8, 0]); }
      else { j.gunB = [-0.04, 0.74, 0.12]; j.gunD = norm([0.87, -0.5, 0]); }
    };
    const aimGun = () => {
      j.neck = [0.04, 0.85, 0]; j.head = [0.06, 1.0, 0]; j.shL = [0.04, 0.83, -0.16]; j.shR = [0.03, 0.83, 0.16];
      j.kneeL = [0.1, 0.27, -0.1]; j.footL = [0.13, 0.03, -0.11]; j.kneeR = [-0.04, 0.26, 0.1]; j.footR = [-0.1, 0.03, 0.11];
      if (pistol) { j.gunB = [0.36, 0.83, 0.03]; j.gunD = [1, 0, 0]; }
      else { j.gunB = [0, 0.84, 0.12]; j.gunD = [1, 0, 0]; }
    };
    if (pose === 'stand') lowGun();
    else if (pose === 'walkA' || pose === 'walkB') {
      lowGun();
      j.hip = [0, 0.52, 0];
      const front = [[0.12, 0.28], [0.2, 0.03]], back = [[-0.05, 0.27], [-0.2, 0.09]];
      const l = pose === 'walkA' ? front : back, r = pose === 'walkA' ? back : front;
      j.kneeL = [l[0][0], l[0][1], -0.09]; j.footL = [l[1][0], l[1][1], -0.1];
      j.kneeR = [r[0][0], r[0][1], 0.09]; j.footR = [r[1][0], r[1][1], 0.1];
    } else if (pose === 'aim') aimGun();
    else if (pose === 'recoil') {
      aimGun();
      j.neck = [-0.01, 0.85, 0]; j.head = [-0.03, 1.0, 0]; j.shL = [-0.02, 0.83, -0.16]; j.shR = [-0.03, 0.83, 0.16];
      j.gunB = add(j.gunB, [pistol ? -0.1 : -0.08, pistol ? 0.03 : 0.01, 0]);
      j.gunD = pistol ? norm([0.9, 0.42, 0]) : norm([0.97, 0.24, 0]);
    } else if (pose === 'crouch') {
      j.hip = [-0.05, 0.3, 0]; j.neck = [0.07, 0.62, 0]; j.head = [0.11, 0.76, 0];
      j.shL = [0.06, 0.6, -0.16]; j.shR = [0.06, 0.6, 0.16];
      j.kneeL = [0.2, 0.32, -0.1]; j.footL = [0.21, 0.03, -0.1]; j.kneeR = [0.02, 0.05, 0.1]; j.footR = [-0.26, 0.04, 0.1];
      if (pistol) { j.gunB = [0.17, 0.44, 0.09]; j.gunD = norm([0.45, 0.9, 0]); }
      else { j.gunB = [0.08, 0.34, 0.13]; j.gunD = norm([0.32, 0.95, 0]); }
    } else if (pose === 'hit' || pose === 'hitHard' || pose === 'dieA') {
      // Snapped back away from the shooter (who is in front), the gun knocked up out of line.
      const b = pose === 'hit' ? 1 : 1.6;
      j.hip = [-0.03 * b, 0.5, 0]; j.neck = [-0.12 * b, 0.84, 0]; j.head = [-0.18 * b, 0.97, 0];
      j.shL = [-0.11 * b, 0.82, -0.17]; j.shR = [-0.12 * b, 0.82, 0.17];
      j.kneeL = [0.06, 0.27, -0.1]; j.footL = [0.1, 0.03, -0.11]; j.kneeR = [-0.12, 0.28, 0.1]; j.footR = [-0.2, 0.04, 0.12];
      if (pose === 'dieA') {
        j.handL = [-0.15, 1.12, -0.42]; j.handR = [-0.15, 1.12, 0.42];
        j.gunB = [-0.12, 1.3, 0.3]; j.gunD = norm([0.3, 0.6, 0.7]);
      } else if (pistol) { j.gunB = [0.1, 0.95, 0.22]; j.gunD = norm([0.5, 0.85, 0.1]); }
      else { j.gunB = [-0.08, 0.85, 0.18]; j.gunD = norm([0.55, 0.83, 0.1]); }
      if (pose === 'hitHard') { j.handL = [-0.22, 0.76, -0.42]; j.kneeL = [0.18, 0.32, -0.1]; j.footL = [0.32, 0.2, -0.11]; }
    } else if (pose === 'dieB') {
      j.hip = [-0.12, 0.32, 0]; j.neck = [-0.45, 0.55, 0]; j.head = [-0.56, 0.66, 0];
      j.shL = [-0.43, 0.53, -0.17]; j.shR = [-0.43, 0.53, 0.17];
      j.kneeL = [0.1, 0.22, -0.1]; j.footL = [0.05, 0.03, -0.12]; j.kneeR = [0.08, 0.24, 0.1]; j.footR = [0.02, 0.03, 0.12];
      j.handL = [-0.6, 0.8, -0.36]; j.handR = [-0.55, 0.75, 0.4];
      j.gunB = [-0.3, 0.9, 0.45]; j.gunD = norm([0.4, -0.6, 0.2]);
    } else if (LYING[pose]) {
      j.hip = [0.1, 0.1, 0]; j.neck = [-0.3, 0.11, 0]; j.head = [-0.47, 0.12, 0];
      j.shL = [-0.28, 0.11, -0.17]; j.shR = [-0.28, 0.11, 0.17];
      j.kneeL = [0.3, 0.11, -0.12]; j.footL = [0.5, 0.07, -0.17]; j.kneeR = [0.29, 0.11, 0.12]; j.footR = [0.49, 0.07, 0.18];
      j.handL = [-0.15, 0.05, -0.4]; j.handR = [-0.05, 0.05, 0.4];
      j.gunB = [-0.1, 0.04, 0.5]; j.gunD = norm([1, 0, 0.12]);
    } else lowGun();
    return j;
  };

  // Turn a puppet point to face dir and give its world offset from the foot point.
  const toWorld = (p, th) => ({
    x: p[0] * Math.cos(th) - p[2] * Math.sin(th),
    y: p[1],
    z: p[0] * Math.sin(th) + p[2] * Math.cos(th),
  });

  // Builds (and optionally draws) a figure. Returns the gun tip on screen.
  const figure = (ctx, fx, fy, S, unit, team, pose, dir, alpha) => {
    const spec = UNITS[unit], g = GUNS[spec.weapon], A = spec.armor;
    const j = joints(pose, spec.weapon);
    const th = dir * Math.PI / 3;
    const P = (p) => { const w = toWorld(p, th); return [fx + w.x * S, fy + (w.z * K - w.y * C) * S]; };
    const depth = (p) => { const w = toWorld(p, th); return w.y * K + w.z * C; };
    const tipLocal = add(j.gunB, mul(j.gunD, g.L));
    const tip = P(tipLocal);
    if (!ctx) return tip;

    const team0 = TEAM[team];
    const cloth = team0, sleeve = shade(team0, -14), trousers = shade(team0, -58), helmet = shade(team0, -30);
    const torsoW = 0.27 + A * 0.025, legW = A >= 3 ? 0.125 : 0.11;
    const handR = j.handR || add(j.gunB, mul(j.gunD, g.hr));
    const handL = j.handL || add(j.gunB, mul(j.gunD, g.hl));
    const hipL = add(j.hip, [0, 0, -0.08]), hipR = add(j.hip, [0, 0, 0.08]);
    const groups = [];
    const line = (pts, w, color, edge, ew) => ({ t: 'l', pts, w, color, edge, ew });
    const dot = (c, r, color, edge) => ({ t: 'c', c, r, color, edge });

    const leg = (hp, knee, foot) => {
      const parts = [line([hp, knee, foot], legW, trousers), dot(foot, 0.065, BOOT)];
      if (A >= 3) parts.push(line([lerp3(hp, knee, 0.15), lerp3(hp, knee, 0.85)], legW + 0.04, SILVER, STEEL));
      return parts;
    };
    groups.push({ d: depth(j.kneeL), parts: leg(hipL, j.kneeL, j.footL) });
    groups.push({ d: depth(j.kneeR), parts: leg(hipR, j.kneeR, j.footR) });

    // Torso, with a silver vest front and back for any armor, so it shows from every side.
    const tdir = norm([j.neck[0] - j.hip[0], j.neck[1] - j.hip[1], 0]);
    const n = [tdir[1], -tdir[0], 0];
    const torso = [line([j.hip, j.neck], torsoW, cloth)];
    if (A >= 1) {
      const plate = (sg) => line([add(lerp3(j.hip, j.neck, 0.3), mul(n, 0.085 * sg)), add(lerp3(j.hip, j.neck, 0.86), mul(n, 0.085 * sg))],
        torsoW * 0.86, SILVER, STEEL);
      const frontNear = depth(n) - depth([0, 0, 0]) >= 0;
      torso.unshift(plate(frontNear ? -1 : 1));
      torso.push(plate(frontNear ? 1 : -1));
    }
    groups.push({ d: depth(lerp3(j.hip, j.neck, 0.5)), parts: torso });

    const arm = (sh, hand) => {
      const parts = [line([sh, hand], 0.085, sleeve), dot(hand, 0.048, SKIN)];
      if (A >= 2) parts.splice(1, 0, dot(sh, A >= 3 ? 0.115 : 0.095, SILVER, STEEL));
      return parts;
    };
    groups.push({ d: depth(lerp3(j.shL, handL, 0.5)) + 0.005, parts: arm(j.shL, handL) });
    groups.push({ d: depth(lerp3(j.shR, handR, 0.5)) + 0.005, parts: arm(j.shR, handR) });

    const helmOff = LYING[pose] ? [-0.05, 0.02, 0] : [-0.015, 0.045, 0];
    groups.push({
      d: depth(j.head) + 0.02,
      parts: BAREHEAD[pose] ? [dot(j.head, 0.115, SKIN)] : [
        dot(j.head, 0.115, SKIN),
        dot(add(j.head, helmOff), 0.138, helmet),
        line([add(j.head, [0.02, 0.015, -0.13]), add(j.head, [0.02, 0.015, 0.13])], 0.04, shade(team0, -55), INK),
      ],
    });

    // The gun: each one its own outline (stub, long with a magazine, short and fat with a flared
    // mouth, long needle with a scope), dark with a light edge.
    const up = norm(add([0, 1, 0], mul(j.gunD, -j.gunD[1])));
    const dn = mul(up, -1);
    const B = j.gunB, Dd = j.gunD, at = (t) => add(B, mul(Dd, g.L * t));
    const gun = [line([B, tipLocal], g.th, GUN, GUN_EDGE, 0.6)];
    if (spec.weapon === 'pistol') gun.push(line([B, add(B, mul(dn, 0.1))], 0.06, GUN, GUN_EDGE, 0.6));
    if (spec.weapon === 'rifle') {
      gun.push(line([at(0.42), add(at(0.42), mul(dn, 0.12))], 0.055, GUN, GUN_EDGE, 0.6));
      gun.push(line([at(0), at(0.22)], 0.085, '#4a4640', GUN_EDGE, 0.6));
    }
    if (spec.weapon === 'shotgun') {
      gun.push(line([at(0.45), at(0.65)], 0.14, '#55504a', GUN_EDGE, 0.6));
      gun.push(line([add(at(1), mul(up, 0.075)), add(at(1), mul(dn, 0.075))], 0.06, GUN, GUN_EDGE, 0.6));
    }
    if (spec.weapon === 'sniper') {
      gun.push(line([add(at(0.2), mul(up, 0.07)), add(at(0.45), mul(up, 0.07))], 0.065, GUN, GUN_EDGE, 0.6));
      gun.push(line([at(0), at(0.18)], 0.075, '#4a4640', GUN_EDGE, 0.6));
    }
    groups.push({ d: depth(lerp3(B, tipLocal, 0.5)) + 0.01, parts: gun });

    groups.sort((a, b) => a.d - b.d);
    const ol = Math.max(1, S * 0.024);
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    groups.forEach((gr) => gr.parts.forEach((p) => {
      if (p.t === 'l') {
        const pts = p.pts.map(P);
        ctx.beginPath();
        pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])));
        const w = Math.max(1.4, p.w * S);
        ctx.strokeStyle = p.edge || INK;
        ctx.lineWidth = w + 2 * ol * (p.ew || 1);
        ctx.stroke();
        ctx.strokeStyle = p.color;
        ctx.lineWidth = w;
        ctx.stroke();
      } else {
        const q = P(p.c);
        ctx.beginPath();
        ctx.arc(q[0], q[1], Math.max(1, p.r * S), 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.strokeStyle = p.edge || INK;
        ctx.lineWidth = ol;
        ctx.stroke();
      }
    }));
    ctx.restore();
    return tip;
  };

  // ---------------------------------------------------------------- the tilted field

  const hexT = (ctx, x, y, S, scale) => {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (60 * i - 30) * Math.PI / 180;
      const px = x + Math.cos(a) * S * scale, py = y + Math.sin(a) * S * scale * K;
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.closePath();
  };

  // A hex block. hs: height of each corner (corner i at 60i-30 degrees). Only the two faces
  // turned toward the camera show: down-right (corners 1-2) and down-left (corners 2-3).
  const prism = (ctx, x, y, S, hs, cols, windows) => {
    const cor = (i, h) => {
      const a = (60 * (i % 6) - 30) * Math.PI / 180;
      return [x + Math.cos(a) * S, y + Math.sin(a) * S * K - h * C * S];
    };
    const poly = (pts, fill) => {
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    };
    [[1, cols.right], [2, cols.left]].forEach(([i, col]) => {
      poly([cor(i, 0), cor(i + 1, 0), cor(i + 1, hs[(i + 1) % 6]), cor(i, hs[i])], col);
      if (windows) {
        const fp = (u, v) => {
          const a = cor(i, v * hs[i]), b = cor(i + 1, v * hs[(i + 1) % 6]);
          return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
        };
        [[0.18, 0.42], [0.58, 0.82]].forEach(([u0, u1]) => {
          poly([fp(u0, 0.46), fp(u1, 0.46), fp(u1, 0.78), fp(u0, 0.78)], '#4f586c');
          poly([fp(u0, 0.72), fp(u1, 0.72), fp(u1, 0.78), fp(u0, 0.78)], 'rgba(255,255,255,.18)');
        });
      }
    });
    const top = [0, 1, 2, 3, 4, 5].map((i) => cor(i, hs[i]));
    poly(top, cols.top);
    ctx.strokeStyle = 'rgba(60,50,30,.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    top.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    ctx.stroke();
    return top;
  };

  // Look A's ramp: a slope that climbs toward the high ground (dir), with step edges across it,
  // lighter toward the top so the climb reads even at phone size.
  const drawnRamp = (ctx, x, y, S, dir) => {
    const H = hillH(), d = dir * Math.PI / 3, cd = Math.cos(d), sd = Math.sin(d);
    const hAt = (lx, lz) => H * clamp01(0.5 + 0.5 * (lx * cd + lz * sd) / 0.866);
    const P = (t, w) => { // t along the climb, w across it, both in world units from the hex centre
      const lx = cd * t - sd * w, lz = sd * t + cd * w;
      return [x + lx * S, y + (lz * K - hAt(lx, lz) * C) * S];
    };
    const hs = [0, 1, 2, 3, 4, 5].map((i) => {
      const a = (60 * i - 30) * Math.PI / 180;
      return hAt(Math.cos(a), Math.sin(a));
    });
    const lo = P(-0.866, 0), hi = P(0.866, 0);
    const grad = ctx.createLinearGradient(lo[0], lo[1], hi[0], hi[1]);
    grad.addColorStop(0, '#c9ba84');
    grad.addColorStop(1, '#ece3b8');
    const top = prism(ctx, x, y, S, hs, { top: grad, right: '#a8995f', left: '#bcac72' });
    ctx.save();
    ctx.beginPath();
    top.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    ctx.clip();
    ctx.lineCap = 'round';
    // Side rails, then four step edges (dark riser with a light tread nosing above it).
    ctx.strokeStyle = 'rgba(110,82,44,.55)';
    ctx.lineWidth = Math.max(1, S * 0.06);
    [-0.5, 0.5].forEach((w) => {
      const a = P(-0.8, w), b = P(0.8, w);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    });
    [-0.5, -0.17, 0.16, 0.49].forEach((t) => {
      const a = P(t, -0.5), b = P(t, 0.5), a2 = P(t + 0.07, -0.5), b2 = P(t + 0.07, 0.5);
      ctx.strokeStyle = 'rgba(96,70,36,.6)';
      ctx.lineWidth = Math.max(1.2, S * 0.07);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,250,226,.7)';
      ctx.lineWidth = Math.max(1, S * 0.035);
      ctx.beginPath(); ctx.moveTo(a2[0], a2[1]); ctx.lineTo(b2[0], b2[1]); ctx.stroke();
    });
    ctx.restore();
  };

  const sandbags = (ctx, x, y, S) => {
    ctx.beginPath();
    ctx.ellipse(x, y + S * 0.04, S * 0.86, S * 0.5 * K, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(60,45,20,.16)';
    ctx.fill();
    const bag = (wx, wz, wy) => {
      const px = x + wx * S, py = y + (wz * K - wy * C) * S;
      ctx.beginPath();
      ctx.ellipse(px, py, S * 0.27, S * 0.16, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#b8945c';
      ctx.fill();
      ctx.strokeStyle = '#7f6338';
      ctx.lineWidth = Math.max(1, S * 0.045);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(px - S * 0.04, py - S * 0.06, S * 0.14, S * 0.05, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(236,214,160,.55)';
      ctx.fill();
    };
    [-0.52, 0, 0.52].forEach((wx) => bag(wx, -0.22, 0.1));
    [-0.52, 0, 0.52].forEach((wx) => bag(wx, 0.2, 0.1));
    [-0.26, 0.26].forEach((wx) => bag(wx, 0, 0.29));
  };

  const YARD = '#d2d29c';
  const drawTiltedGround = (ctx, V) => {
    const S = V.size;
    for (let r = 0; r < level.h; r++) for (let c = 0; c < level.w; c++) {
      const w = wpos({ c, r }), x = V.ox + w.x * S, y = V.oy + w.z * K * S;
      hexT(ctx, x, y, S, 0.995);
      ctx.fillStyle = shade(YARD, (jitter(c, r) - 0.5) * 12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(90,75,40,.13)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(104,116,58,.42)';
      ctx.lineWidth = Math.max(1, S * 0.03);
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const a = jitter(c, r, i + 1) * Math.PI * 2, d = 0.25 + jitter(c, r, i + 7) * 0.4;
        const tx = x + Math.cos(a) * d * S, ty = y + Math.sin(a) * d * S * K, k = S * 0.07;
        ctx.beginPath();
        ctx.moveTo(tx - k, ty); ctx.lineTo(tx - k * 0.3, ty - k * 1.1);
        ctx.moveTo(tx, ty); ctx.lineTo(tx + k * 0.1, ty - k * 1.4);
        ctx.moveTo(tx + k, ty); ctx.lineTo(tx + k * 0.4, ty - k * 1.0);
        ctx.stroke();
      }
    }
  };

  const terrainItems = (V) => {
    const S = V.size, items = [], H = hillH();
    const files = ui.look === 'clay' && PROPS.manifest ? terrainPlan() : null;
    for (let r = 0; r < level.h; r++) for (let c = 0; c < level.w; c++) {
      const h = { c, r }, g = groundAt(h), w = { x: SQ3 * (c + 0.5 * (r & 1)), z: 1.5 * r };
      const x = V.ox + w.x * S, y = V.oy + w.z * K * S;
      const file = files && files[Hex.key(h)];
      if (file && propReady(file)) {
        items.push({ z: w.z, pri: 0, x: w.x, draw: (ctx) => drawProp(ctx, file, x, y, S) });
        continue;
      }
      if (g.kind === 'building') {
        items.push({ z: w.z, pri: 0, x: w.x, draw: (ctx) => {
          prism(ctx, x, y, S, [BLD, BLD, BLD, BLD, BLD, BLD], { top: '#b6bcc8', right: '#7c8292', left: '#959bab' }, true);
          hexT(ctx, x, y - BLD * C * S, S, 0.74);
          ctx.fillStyle = '#a6adbb';
          ctx.fill();
        } });
      } else if (g.height > 0) {
        items.push({ z: w.z, pri: 0, x: w.x, draw: (ctx) => prism(ctx, x, y, S, [H, H, H, H, H, H],
          { top: shade('#e3d9a8', (jitter(c, r) - 0.5) * 8), right: '#a8995f', left: '#bcac72' }) });
      } else if (g.kind === 'ramp') {
        const dir = rampDir(h);
        items.push({ z: w.z, pri: 0, x: w.x, draw: (ctx) => drawnRamp(ctx, x, y, S, dir) });
      } else if (g.kind === 'cover') {
        items.push({ z: w.z, pri: 0, x: w.x, draw: (ctx) => sandbags(ctx, x, y, S) });
      }
    }
    return items;
  };

  // ---------------------------------------------------------------- units: what each is doing

  const unitBase = (cu) => {
    const spec = UNITS[cu.unit];
    const max = R.maxHealth({ armor: spec.armor });
    return {
      id: cu.id, cu, unit: cu.unit, team: cu.team, weapon: spec.weapon, armor: spec.armor,
      hp: max, max, armorHp: 3 * spec.armor, lost: null, alpha: 1, fall: 0, helmet: 0,
      flash: false, shield: 0, cone: null, hex: cu.hex, white: 0, barAlpha: 1, dying: null,
    };
  };
  const tokenOf = (u) => ({
    side: u.team === 'red' ? 'enemy' : 'you', color: TEAM[u.team], weapon: u.weapon, armor: u.armor,
    habit: u.cu.habit || null, shape: u.cu.shape || null,
  });

  // Getting shot. d: seconds since the bullet landed; away: ground direction the hit pushes.
  // The soldier turns to face the shooter, plays hit (or hitHard) for a quarter second, is
  // shoved back a little and springs back, and flashes white for an instant.
  const HIT_POSE = 0.25, HIT_PUSH = 0.4;
  const pushCurve = (k) => {
    if (k <= 0 || k >= 1) return 0;
    if (k < 0.18) return Math.sin(k / 0.18 * Math.PI / 2);
    const q = (k - 0.18) / 0.82;
    return Math.cos(q * Math.PI * 1.25) * Math.exp(-2.5 * q);
  };
  const applyHit = (u, d, away, heavy) => {
    if (d < 0 || d >= HIT_PUSH) return;
    u.dir = dirOfVec(-away.x, -away.z);
    if (d < HIT_POSE) u.pose = heavy ? 'hitHard' : 'hit';
    const p = pushCurve(d / HIT_PUSH) * (heavy ? 0.24 : 0.16);
    u.x += away.x * p;
    u.z += away.z * p;
    u.white = Math.max(u.white, 0.7 * clamp01(1 - d / 0.16));
  };

  // Dying: the hitHard jolt, then dieA, dieB, dieC and down over about 0.8 s, sliding back up to
  // a third of a hex; the rest (cap flying off, dust, ring, the bar fading) is drawn from u.dying.
  const DIE_STEPS = [[0, 'hitHard'], [0.12, 'dieA'], [0.32, 'dieB'], [0.55, 'dieC'], [0.8, 'down']];
  const DIE_LAND = 0.58, DIE_SLIDE = 0.5;
  const applyDeath = (u, d, away) => {
    if (d < 0) return;
    let pose = 'hitHard';
    DIE_STEPS.forEach(([t0, p]) => { if (d >= t0) pose = p; });
    u.pose = pose;
    u.dir = dirOfVec(-away.x, -away.z);
    u.cone = null;
    u.still = 2;
    u.dying = { d, away, x0: u.x, z0: u.z, y0: u.y };
    const k = clamp01(d / 0.8), e = 1 - (1 - k) * (1 - k) * (1 - k);
    u.x += away.x * DIE_SLIDE * e;
    u.z += away.z * DIE_SLIDE * e;
    u.white = Math.max(u.white, 0.85 * clamp01(1 - d / 0.22));
    u.fall = k;
    u.barAlpha = clamp01(1 - (d - 0.9) / 0.6);
  };

  // Where the knocked-off helmet or cap is: tumbling up and away, landing, rolling a little.
  // far scales how far it travels (the line-up strip keeps it inside its little cell).
  // It leaves the head as dieA begins: the filmed dieA, dieB, dieC and down frames are bareheaded.
  // It ends up beside the fallen soldier's head (the body lies back along the push), not under it.
  const capAt = (dy, far) => {
    const { d, away, x0, z0, y0 } = dy, f = far || 1;
    const t0 = DIE_STEPS[1][0], t1 = 0.55, t2 = 0.95;
    if (d < t0) return null;
    const side = { x: -away.z, z: away.x };
    let s, h, lat, spin;
    if (d < t1) {
      const k = (d - t0) / (t1 - t0);
      s = 0.15 + 0.85 * k; h = 0.95 * (1 - k) + 1.5 * k * (1 - k) + 0.07 * k; lat = 0.3 * k; spin = k * Math.PI * 2;
    } else {
      const k = clamp01((d - t1) / (t2 - t1)), e = 1 - (1 - k) * (1 - k);
      s = 1.0 + 0.2 * e; h = 0.07 + 0.12 * Math.sin(Math.min(1, k * 2) * Math.PI) * (1 - k); lat = 0.3 + 0.2 * e;
      spin = Math.PI * 2 + 0.35 * e + Math.sin(e * Math.PI * 3) * 0.35 * (1 - e);
    }
    s *= f; lat *= f;
    return { x: x0 + away.x * s + side.x * lat, z: z0 + away.z * s + side.z * lat, y: y0 + h, y0, spin };
  };

  const drawCap = (ctx, x, y, gy, S, team, cap, spin, alpha, band) => {
    const lift = y - gy; // screen pixels above its ground point (negative = higher)
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.beginPath();
    const sh = clamp01(1 + lift / (S * 0.9));
    ctx.ellipse(x, gy + S * 0.04, S * 0.17 * (0.6 + 0.4 * sh), S * 0.07 * (0.6 + 0.4 * sh), 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(55,42,20,' + (0.12 + 0.18 * sh).toFixed(3) + ')';
    ctx.fill();
    ctx.translate(x, y);
    ctx.rotate(spin);
    const r = S * (cap ? 0.15 : 0.17);
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * 0.85, 0, Math.PI, Math.PI * 2);
    if (cap) { ctx.lineTo(r * 1.55, r * 0.05); ctx.lineTo(r * 1.4, r * 0.22); } // the peak
    else { ctx.lineTo(r * 1.18, r * 0.12); ctx.lineTo(-r * 1.18, r * 0.12); } // the brim
    ctx.closePath();
    ctx.fillStyle = shade(TEAM[team], -26);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1, S * 0.035);
    ctx.lineJoin = 'round';
    ctx.stroke();
    if (band) { // the Heavy's helmet: a silver band round it
      ctx.beginPath();
      ctx.moveTo(-r * 0.97, -r * 0.2); ctx.lineTo(r * 0.97, -r * 0.2);
      ctx.strokeStyle = SILVER;
      ctx.lineWidth = Math.max(1.2, r * 0.3);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(-r * 0.25, -r * 0.5, r * 0.32, r * 0.14, -0.3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,.28)';
    ctx.fill();
    ctx.restore();
  };

  // A puff of dust where a falling soldier lands.
  const drawDust = (ctx, x, y, S, k, salt) => {
    if (k <= 0 || k >= 1) return;
    const e = 1 - (1 - k) * (1 - k);
    ctx.save();
    ctx.globalAlpha *= 0.8 * (1 - k);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2 + salt, rr = S * (0.22 + 0.5 * e) * (0.75 + 0.5 * jitter(i, 3, salt));
      const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr * K * 0.8 - S * 0.16 * e;
      ctx.beginPath();
      ctx.arc(px, py, S * (0.08 + 0.11 * e) * (0.8 + 0.4 * jitter(i, 5, salt)), 0, Math.PI * 2);
      ctx.fillStyle = '#e4d6aa';
      ctx.fill();
      ctx.strokeStyle = 'rgba(160,138,92,.6)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
  };

  // A soft ring in the team colour spreading over the ground where a soldier fell.
  const drawRing = (ctx, x, y, S, k, color) => {
    if (k <= 0 || k >= 1) return;
    const e = 1 - (1 - k) * (1 - k), rr = S * (0.3 + 0.8 * e);
    ctx.save();
    ctx.globalAlpha = 0.85 * (1 - k);
    ctx.beginPath();
    ctx.ellipse(x, y, rr, rr * K, 0, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, S * 0.1 * (1 - k) + 1);
    ctx.stroke();
    ctx.restore();
  };

  const CONE_FOR = { stand: 1, walk: 0, aim: 2, fire: 2, crouch: 1, down: null, hit: 1, die: 1 };
  const poseNow = (base, ts, phase) => {
    if (base === 'walk') return Math.floor(ts / 0.25 + phase) % 2 ? 'walkB' : 'walkA';
    if (base === 'fire') {
      const ph = ((ts + phase * 0.2) % 0.6) / 0.6;
      return ph < 0.17 ? 'recoil' : 'aim';
    }
    if (base === 'hit' || base === 'die') return 'stand';
    return base;
  };
  const firingNow = (base, ts, phase) => base === 'fire' && ((ts + phase * 0.2) % 0.6) / 0.6 < 0.1;

  // A soldier shown already fallen (the "down" button): its helmet lies where it rolled.
  const restCap = (u) => {
    const th = u.dir * Math.PI / 3, away = { x: -Math.cos(th), z: -Math.sin(th) };
    u.dying = { d: 9, away, x0: u.x - away.x * DIE_SLIDE, z0: u.z - away.z * DIE_SLIDE, y0: u.y };
  };

  // The "hit" and "die" pose buttons: shots come from the way the soldiers face.
  // Returns a spark to draw on the chest, if any.
  const HIT_CYCLE = 1.4;
  const demoReaction = (u, ts, i) => {
    const th = u.dir * Math.PI / 3, away = { x: -Math.cos(th), z: -Math.sin(th) };
    const color = TEAM[u.team === 'blue' ? 'red' : 'blue'];
    let d = -1;
    if (ui.pose === 'hit') {
      const ph = ts + i * 0.35, n = Math.floor(ph / HIT_CYCLE);
      d = (ph - n * HIT_CYCLE) - 0.55;
      applyHit(u, d, away, n % 2 === 1);
    } else if (ui.pose === 'die') {
      d = ts - ui.dieT0 - i * 0.15;
      applyDeath(u, d, away);
    }
    return d >= 0 && d < 0.3 ? { id: u.id, k: d / 0.3, color } : null;
  };

  const staticState = (ts) => {
    const fx = [];
    const units = CAST.map((cu, i) => {
      const u = unitBase(cu), w = wpos(cu.hex);
      Object.assign(u, w);
      u.dir = ui.dir;
      u.pose = poseNow(ui.pose, ts, i * 0.5);
      u.flash = firingNow(ui.pose, ts, i * 0.5);
      u.cone = CONE_FOR[ui.pose];
      u.still = u.cone === null ? 2 : u.cone;
      if (ui.pose === 'down') { u.fall = 1; restCap(u); }
      const spark = demoReaction(u, ts, i);
      if (spark) fx.push(spark);
      return u;
    });
    return { units, shots: [], fx };
  };

  // The scene: a blue Trooper walks two hexes, turns and fires three times at a red Breacher
  // crouched behind the sandbags: two bullets hit the bags (no flinch), the third gets through
  // (flinch, a point lost). Then the red Sniper on the hill fires once at the blue Recruit, who is
  // knocked off his feet and dies, with a beat of slow motion.
  const P0 = { c: 1, r: 5 }, P1 = { c: 2, r: 5 }, P2 = { c: 3, r: 4 };
  const BR = { c: 4, r: 1 }, SN = { c: 6, r: 0 }, RC = { c: 0, r: 3 }, BAG = { c: 4, r: 2 };
  const LOOP = 7.2, S0 = 0.3, STEP = 0.9, S2 = S0 + 2 * STEP;
  const TR_SHOTS = [2.65, 2.9, 3.15], FLIGHT = 0.2, SN_SHOT = 4.05, SN_HIT = SN_SHOT + 0.09;
  const BR_HIT = TR_SHOTS[2] + FLIGHT;
  // Slow motion: the first 0.12 s after the killing shot plays at quarter speed.
  const SLOW_SCENE = 0.12, SLOW_REAL = 0.48, LOOP_REAL = LOOP + SLOW_REAL - SLOW_SCENE;
  const sceneTime = (tau) => {
    if (tau < SN_HIT) return tau;
    if (tau < SN_HIT + SLOW_REAL) return SN_HIT + (tau - SN_HIT) * SLOW_SCENE / SLOW_REAL;
    return tau - SLOW_REAL + SLOW_SCENE;
  };

  const sceneState = (t) => {
    const by = {};
    CAST.forEach((cu) => { by[cu.id] = unitBase(cu); Object.assign(by[cu.id], wpos(cu.hex)); });

    // Trooper
    const tr = by.tr;
    if (t < S0) {
      Object.assign(tr, wpos(P0)); tr.dir = dirTo(P0, P1); tr.pose = 'stand'; tr.cone = 2; tr.hex = P0;
    } else if (t < S2) {
      const seg = t < S0 + STEP ? 0 : 1, a = seg ? P1 : P0, b = seg ? P2 : P1;
      const k = (t - S0 - seg * STEP) / STEP, e = k * k * (3 - 2 * k), pa = wpos(a), pb = wpos(b);
      tr.x = pa.x + (pb.x - pa.x) * e; tr.z = pa.z + (pb.z - pa.z) * e; tr.y = pa.y + (pb.y - pa.y) * e;
      tr.dir = dirTo(a, b);
      tr.pose = Math.floor((t - S0) / 0.225) % 2 ? 'walkB' : 'walkA';
      tr.cone = 0; tr.hex = k < 0.5 ? a : b;
    } else {
      Object.assign(tr, wpos(P2)); tr.hex = P2;
      if (t < 2.35) { tr.dir = dirTo(P1, P2); tr.pose = 'stand'; tr.cone = 1; }
      else { tr.dir = dirTo(P2, BR); tr.pose = 'aim'; tr.cone = t < TR_SHOTS[1] + FLIGHT ? 1 : 2; }
      if (TR_SHOTS.some((s) => t >= s && t < s + 0.1)) tr.pose = 'recoil';
      tr.flash = TR_SHOTS.some((s) => t >= s && t < s + 0.07);
    }
    tr.still = tr.cone;

    // Breacher: crouched behind the bags; the two bullets that hit the bags don't move him.
    const br = by.br;
    br.dir = dirTo(BR, tr.hex);
    // he stays up after the bullet that got through (no bob back down for a fraction of a second)
    br.pose = t >= 2.5 && t < BR_HIT ? 'crouch' : 'stand';
    br.cone = 2;
    if (t >= BR_HIT) { br.hp = br.max - 1; br.lost = [{ color: TEAM.blue, alpha: clamp01(1 - (t - BR_HIT) / 1.2) }]; }
    br.shield = [TR_SHOTS[0], TR_SHOTS[1]].some((s) => t >= s && t < s + FLIGHT + 0.3) ? 1 : 0;
    applyHit(br, t - BR_HIT, awayFrom(P2, BR), false);

    // Sniper
    const sn = by.sn;
    sn.dir = dirTo(SN, RC);
    sn.pose = t >= SN_SHOT && t < SN_SHOT + 0.12 ? 'recoil' : 'aim';
    sn.flash = t >= SN_SHOT && t < SN_SHOT + 0.07;
    sn.cone = 2;

    // Recruit (already wounded: 4 left, the sniper's bullet does 4)
    const rc = by.rc;
    rc.dir = dirTo(RC, P0);
    rc.hp = 4;
    rc.cone = 1;
    rc.pose = 'stand';
    if (t >= SN_HIT) {
      rc.hp = 0;
      const a = clamp01(1 - (t - SN_HIT) / 1.2);
      rc.lost = [0, 1, 2, 3].map(() => ({ color: TEAM.red, alpha: a }));
      applyDeath(rc, t - SN_HIT, awayFrom(SN, RC));
      // Afterwards the body stays, faint, so the field stays readable.
      if (t > 5.6) rc.alpha = 1 - 0.55 * clamp01((t - 5.6) / 0.5);
    }

    const shots = TR_SHOTS.map((s, i) => ({ from: 'tr', at: s, flight: FLIGHT, weapon: 'rifle', color: TEAM.blue, to: i === 2 ? { unit: 'br' } : { bag: BAG } }));
    shots.push({ from: 'sn', at: SN_SHOT, streak: true, color: TEAM.red, to: { unit: 'rc' } });
    return { units: CAST.map((cu) => by[cu.id]), shots, fx: [] };
  };

  // ---------------------------------------------------------------- drawing the map

  const mapCanvas = document.getElementById('map');
  const lineupCanvas = document.getElementById('lineup');
  let view = null;

  const footOf = (V, u) => V.tilted
    ? { x: V.ox + u.x * V.size, y: V.oy + (u.z * K - u.y * C) * V.size }
    : { x: V.ox + u.x * V.size, y: V.oy + u.z * V.size };

  const TODAY_GUN = { pistol: 0.75, shotgun: 1.05, sniper: 1.75, rifle: 1.3 };
  const muzzleOf = (V, u, foot) => {
    const S = V.size;
    if (!V.tilted) {
      const r = S * 0.36, sg = u.team === 'red' ? 1 : -1;
      return [foot.x + r * 0.45, foot.y + sg * r * TODAY_GUN[u.weapon]];
    }
    if (ui.look !== 'drawn') {
      const m = spriteMuzzle(u.unit, u.pose, u.dir, foot.x, foot.y, S);
      if (m) return m;
    }
    return figure(null, foot.x, foot.y, S, u.unit, u.team, u.pose, u.dir, 1);
  };
  const CHEST = { crouch: 0.48, down: 0.1, dieC: 0.14, dieB: 0.4, hitHard: 0.62, hit: 0.68 };
  const chestOf = (V, u, foot) => {
    if (!V.tilted) return [foot.x, foot.y];
    const h = CHEST[u.pose] !== undefined ? CHEST[u.pose] : 0.7;
    return [foot.x, foot.y - h * C * V.size];
  };
  const flashAngle = (V, u) => {
    if (!V.tilted) return u.team === 'red' ? Math.PI / 2 : -Math.PI / 2;
    const th = u.dir * Math.PI / 3;
    return Math.atan2(Math.sin(th) * K, Math.cos(th));
  };

  const muzzleFlash = (ctx, x, y, ang, S) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(-S * 0.02, -S * 0.08);
    ctx.lineTo(S * 0.32, 0);
    ctx.lineTo(-S * 0.02, S * 0.08);
    ctx.closePath();
    ctx.fillStyle = '#fff6d8';
    ctx.fill();
    ctx.strokeStyle = '#efb64c';
    ctx.lineWidth = Math.max(1, S * 0.03);
    ctx.stroke();
    ctx.restore();
  };

  const shadow = (ctx, x, y, S, down) => {
    ctx.beginPath();
    ctx.ellipse(x, y, S * (down ? 0.52 : 0.34), S * 0.34 * K * (down ? 0.9 : 0.8), 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(55,42,20,.26)';
    ctx.fill();
  };
  const isLow = (pose) => pose === 'down' || pose === 'dieC' || pose === 'dieB';

  // Draws one figure in the chosen tilted look. Returns false if it isn't filmed yet.
  const drawLookFigure = (ctx, u, x, y, S) => {
    if (u.alpha <= 0.01) return true;
    if (ui.look === 'drawn') {
      figure(ctx, x, y, S, u.unit, u.team, u.pose, u.dir, u.alpha);
      if (u.white > 0.01) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        figure(ctx, x, y, S, u.unit, u.team, u.pose, u.dir, u.alpha * u.white);
        ctx.restore();
      }
      return true;
    }
    return drawSprite(ctx, u.unit, u.team, u.pose, u.dir, x, y, S, u.alpha, u.white);
  };

  const drawMap = (ts, t) => {
    const ctx = mapCanvas.getContext('2d'), V = view, S = V.size;
    ctx.setTransform(dpr(), 0, 0, dpr(), 0, 0);
    ctx.clearRect(0, 0, V.w, V.h);
    const state = ui.playing ? sceneState(t) : staticState(ts);
    const units = state.units;
    const info = {};
    units.forEach((u) => {
      const foot = footOf(V, u);
      info[u.id] = { foot, muzzle: muzzleOf(V, u, foot), chest: chestOf(V, u, foot) };
    });

    if (!V.tilted) {
      D.ground(ctx, V, level);
      if (ui.overlays) units.forEach((u) => {
        if (u.cone === null || u.alpha < 0.5) return;
        D.cone(ctx, V, info[u.id].foot.x, info[u.id].foot.y, u.dir * Math.PI / 3, u.cone, TEAM[u.team]);
      });
      D.objects(ctx, V, level);
      units.slice().sort((a, b) => a.z - b.z).forEach((u) => {
        const f = info[u.id].foot;
        if (u.fall >= 1 && (ui.playing || ui.pose === 'down' || ui.pose === 'die')) {
          ctx.save(); ctx.globalAlpha = ui.playing ? Math.max(0.45, u.alpha) : 1; D.helmet(ctx, V, f.x, f.y, u.team === 'red' ? 'enemy' : 'you'); ctx.restore();
          return;
        }
        D.soldier(ctx, V, tokenOf(u), f.x, f.y, u.alpha, u.fall);
      });
    } else {
      drawTiltedGround(ctx, V);
      // Where a soldier falls, a soft ring in its team colour spreads over the ground.
      units.forEach((u) => {
        if (!u.dying) return;
        const f = info[u.id].foot, d = u.dying.d;
        drawRing(ctx, f.x, f.y, S, (d - DIE_LAND) / 0.8, TEAM[u.team]);
        drawRing(ctx, f.x, f.y, S, (d - DIE_LAND - 0.2) / 0.8, TEAM[u.team]);
      });
      if (ui.overlays) units.forEach((u) => {
        if (u.cone === null || u.alpha < 0.5) return;
        const f = info[u.id].foot;
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.scale(1, K);
        D.cone(ctx, V, 0, 0, u.dir * Math.PI / 3, u.cone, TEAM[u.team]);
        ctx.restore();
      });
      const items = terrainItems(V);
      units.forEach((u) => {
        const f = info[u.id].foot;
        if (u.dying) {
          const cp = capAt(u.dying);
          if (cp) items.push({ z: cp.z, pri: 1, x: cp.x, draw: (c) => {
            const cx = V.ox + cp.x * S;
            drawCap(c, cx, V.oy + (cp.z * K - cp.y * C) * S, V.oy + (cp.z * K - cp.y0 * C) * S, S, u.team,
              u.armor === 0, cp.spin, Math.max(0.75, u.alpha), u.armor >= 3);
          } });
        }
        items.push({ z: u.z, pri: 2, x: u.x, draw: (c) => {
          if (u.alpha > 0.01) { c.save(); c.globalAlpha = u.alpha; shadow(c, f.x, f.y, S, isLow(u.pose)); c.restore(); }
          drawLookFigure(c, u, f.x, f.y, S);
          if (u.dying) drawDust(c, f.x, f.y - S * 0.06, S, (u.dying.d - DIE_LAND) / 0.75, u.x * 3.1);
        } });
      });
      items.sort((a, b) => a.z - b.z || a.pri - b.pri || a.x - b.x).forEach((it) => it.draw(ctx));
    }

    // Shots, flashes, hits.
    units.forEach((u) => { if (u.flash) muzzleFlash(ctx, info[u.id].muzzle[0], info[u.id].muzzle[1], flashAngle(V, u), S); });
    (state.fx || []).forEach((e) => D.spark(ctx, V, info[e.id].chest[0], info[e.id].chest[1], e.k, e.color, 1));
    if (ui.playing) state.shots.forEach((s) => {
      const dt = t - s.at;
      if (dt < 0) return;
      const from = info[s.from].muzzle;
      let to;
      if (s.to.unit) to = info[s.to.unit].chest;
      else {
        const w = wpos(s.to.bag);
        to = V.tilted ? [V.ox + w.x * S, V.oy + (w.z * K - 0.3 * C) * S] : [V.ox + w.x * S, V.oy + w.z * S - S * 0.05];
      }
      if (s.streak) {
        if (dt < 0.6) D.streak(ctx, V, from[0], from[1], to[0], to[1], Math.min(1, dt / 0.09), dt / 0.6, s.color, 1);
        if (dt >= 0.09) D.spark(ctx, V, to[0], to[1], (dt - 0.09) / 0.32, s.color, 1);
        return;
      }
      const k = dt / s.flight;
      if (k < 1) D.bullet(ctx, V, from[0], from[1], to[0], to[1], k, s.color, 1, SHOT_LOOK[s.weapon]);
      else if (s.to.bag) D.sand(ctx, V, to[0], to[1], (dt - s.flight) / 0.5, 1, s.at * 7);
      else D.spark(ctx, V, to[0], to[1], (dt - s.flight) / 0.3, s.color, 1);
    });

    // Overlays, kept where they are in the game: bar under the feet, shape or habit top-left,
    // chance tag top-right. A fallen soldier's bar empties and fades away.
    if (ui.overlays) {
      const tr = units.find((u) => u.id === 'tr');
      units.forEach((u) => {
        const f = info[u.id].foot, oa = u.alpha * u.barAlpha;
        if (oa < 0.05) return;
        ctx.save();
        ctx.globalAlpha = oa;
        if (V.tilted) {
          D.pips(ctx, V, f.x, f.y - S * 0.12, u.hp, u.max, u.armorHp, u.lost);
          const bx = f.x - S * 0.44, by = f.y - S * 0.98;
          if (u.team === 'red') D.habitIcon(ctx, u.cu.habit, bx, by, S * 0.18);
          else {
            ctx.fillStyle = '#fff';
            ctx.strokeStyle = TEAM[u.team];
            ctx.lineWidth = Math.max(1.5, S * 0.05);
            D.shape(ctx, u.cu.shape, bx, by, S * 0.13);
            ctx.fill();
            ctx.stroke();
          }
          if (u.shield) D.shield(ctx, V, f.x, f.y - S * 0.2, u.shield);
        } else {
          D.pips(ctx, V, f.x, f.y, u.hp, u.max, u.armorHp, u.lost);
          if (u.shield) D.shield(ctx, V, f.x, f.y, u.shield);
        }
        if (u.team === 'red' && u.hp > 0 && tr) {
          let hc = null;
          try { hc = R.hitChance(level, { weapon: tr.weapon, still: tr.still }, { side: 'enemy' }, tr.hex, u.hex); } catch (e) { hc = null; }
          if (hc) D.chanceTag(ctx, V, f.x, V.tilted ? f.y - S * 0.34 : f.y, hc, TEAM.blue, u.id === 'br');
        }
        ctx.restore();
      });
    }
  };

  // ---------------------------------------------------------------- the line-up strip

  const lineupLayout = () => {
    const S = ui.S, tilted = ui.look !== 'today';
    const cw = Math.max(SQ3 * S + 6, 74);
    const rowH = tilted ? S * (1.15 + K) + 16 : S * 2 + 10;
    const head = tilted ? S * 1.15 : S;
    return { S, tilted, cw, rowH, head, w: Math.ceil(cw * 4 + 12), h: Math.ceil(rowH * 2 + 26) };
  };

  const drawLineup = (ts) => {
    const L = lineupLayout(), ctx = lineupCanvas.getContext('2d'), S = L.S;
    ctx.setTransform(dpr(), 0, 0, dpr(), 0, 0);
    ctx.clearRect(0, 0, L.w, L.h);
    const V = { size: S, ox: 0, oy: 0, tilted: L.tilted };
    let missing = false;
    TEAMS.forEach((team, row) => UNIT_ORDER.forEach((unit, col) => {
      const x0 = 6 + L.cw * (col + 0.5), y0 = 6 + row * L.rowH + L.head;
      const cu = { id: unit + team, unit, team, shape: ['diamond', 'circle', 'square', 'triangle'][col], habit: 'sentry', hex: { c: 0, r: 0 } };
      const u = unitBase(cu);
      u.x = 0; u.z = 0; u.y = 0;
      u.dir = ui.dir;
      u.pose = poseNow(ui.pose, ts, col * 0.5 + row * 0.25);
      if (ui.pose === 'down') restCap(u);
      const spark = demoReaction(u, ts, col + row * 4);
      if (L.tilted) {
        // The push and the fall's slide move the figure a little inside its cell.
        const x = x0 + u.x * S, y = y0 + u.z * K * S;
        hexT(ctx, x0, y0, S, 0.97);
        ctx.fillStyle = YARD;
        ctx.fill();
        ctx.strokeStyle = 'rgba(90,75,40,.15)';
        ctx.lineWidth = 1;
        ctx.stroke();
        shadow(ctx, x, y, S, isLow(u.pose));
        const cp = u.dying ? capAt(u.dying, 0.8) : null;
        const capDraw = () => drawCap(ctx, x0 + cp.x * S, y0 + (cp.z * K - cp.y * C) * S, y0 + (cp.z * K - cp.y0 * C) * S, S,
          u.team, u.armor === 0, cp.spin, 1, u.armor >= 3);
        if (cp && cp.z < u.z) capDraw();
        if (!drawLookFigure(ctx, u, x, y, S)) missing = true;
        if (cp && cp.z >= u.z) capDraw();
        if (firingNow(ui.pose, ts, col * 0.5 + row * 0.25)) {
          const m = muzzleOf({ size: S, tilted: true }, u, { x, y });
          muzzleFlash(ctx, m[0], m[1], flashAngle({ tilted: true }, u), S);
        }
        if (spark) { const ch = chestOf(V, u, { x, y }); D.spark(ctx, V, ch[0], ch[1], spark.k, spark.color, 1); }
      } else {
        const cs = Hex.corners(S * 0.97);
        ctx.beginPath();
        cs.forEach((p, i) => (i ? ctx.lineTo(x0 + p.x, y0 + p.y) : ctx.moveTo(x0 + p.x, y0 + p.y)));
        ctx.closePath();
        ctx.fillStyle = '#ddd2a4';
        ctx.fill();
        if (ui.pose === 'down' || u.fall >= 1) D.helmet(ctx, V, x0, y0, team === 'red' ? 'enemy' : 'you');
        else D.soldier(ctx, V, tokenOf(u), x0, y0, 1, u.fall);
      }
    }));
    ctx.fillStyle = '#6b634f';
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    UNIT_ORDER.forEach((unit, col) => ctx.fillText(UNITS[unit].label, 6 + L.cw * (col + 0.5), L.h - 6));
    if (missing) {
      ctx.fillStyle = 'rgba(107,99,79,.85)';
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillText('not filmed yet', L.w / 2, 6 + L.rowH);
    }
  };

  // ---------------------------------------------------------------- layout and controls

  const fitSize = () => {
    const wrap = document.getElementById('map-wrap');
    const avail = Math.min(wrap.clientWidth || 360, 720) - 16;
    return Math.max(16, Math.min(56, Math.floor(avail / (SQ3 * 7.5 + 0.9))));
  };

  const sizeCanvas = (cv, w, h) => {
    const r = dpr();
    cv.style.width = w + 'px';
    cv.style.height = h + 'px';
    cv.width = Math.round(w * r);
    cv.height = Math.round(h * r);
  };

  const layout = () => {
    if (ui.fitted) ui.S = fitSize();
    const S = ui.S, pad = 8, tilted = ui.look !== 'today';
    const w = Math.ceil(SQ3 * S * 7.5 + 2 * pad + 0.9 * S); // room on the right for chance tags
    const ox = pad + SQ3 * S / 2;
    let oy, h;
    if (tilted) {
      oy = pad + 1.45 * S; // room above the top row for a soldier standing on the hill
      h = Math.ceil(oy + 1.5 * (level.h - 1) * K * S + K * S + 0.55 * S + pad);
    } else {
      oy = pad + S;
      h = Math.ceil(S * (1.5 * (level.h - 1) + 2) + 2 * pad);
    }
    view = { size: S, ox, oy, w, h, tilted };
    sizeCanvas(mapCanvas, w, h);
    const L = lineupLayout();
    sizeCanvas(lineupCanvas, L.w, L.h);
    const slider = document.getElementById('size');
    slider.value = S;
    document.getElementById('size-val').textContent = S + ' px' + (ui.fitted ? ' (fit)' : '');
    dirty = true;
  };

  const updateNote = () => {
    const note = document.getElementById('note');
    note.hidden = !(ui.look === 'clay' && !allSheetsReady());
    if (note.hidden) return;
    const have = UNIT_ORDER.reduce((n, u) => n + TEAMS.filter((t) => sheetReady(u, t)).length, 0);
    note.textContent = 'B: clay — ' + (have ? have + ' of 8 filmed so far' : 'not filmed yet');
  };

  const refreshButtons = () => {
    document.querySelectorAll('.looks button').forEach((b) => b.classList.toggle('on', b.dataset.look === ui.look));
    document.querySelectorAll('.poses button[data-pose]').forEach((b) => b.classList.toggle('on', !ui.playing && b.dataset.pose === ui.pose));
    document.getElementById('dir-arrow').textContent = DIR_ARROWS[ui.dir];
    const play = document.getElementById('play');
    play.classList.toggle('on', ui.playing);
    play.innerHTML = ui.playing ? '&#9632; Stop' : '&#9654; Play scene';
    const ov = document.getElementById('overlays');
    ov.classList.toggle('on', ui.overlays);
    ov.textContent = ui.overlays ? 'Overlays on' : 'Overlays off';
    document.getElementById('shuffle').disabled = ui.look !== 'clay';
    updateNote();
    dirty = true;
  };

  document.querySelectorAll('.looks button').forEach((b) => b.addEventListener('click', () => {
    ui.look = b.dataset.look;
    layout();
    refreshButtons();
  }));
  document.querySelectorAll('.poses button[data-pose]').forEach((b) => b.addEventListener('click', () => {
    ui.pose = b.dataset.pose;
    if (ui.pose === 'die') ui.dieT0 = performance.now() / 1000 + 0.15;
    ui.playing = false;
    refreshButtons();
  }));
  document.getElementById('turn').addEventListener('click', () => {
    ui.dir = (ui.dir + 1) % 6;
    ui.playing = false;
    if (ui.pose === 'die') ui.dieT0 = performance.now() / 1000 + 0.15;
    refreshButtons();
  });
  document.getElementById('play').addEventListener('click', () => {
    ui.playing = !ui.playing;
    ui.playT0 = performance.now();
    refreshButtons();
  });
  document.getElementById('overlays').addEventListener('click', () => {
    ui.overlays = !ui.overlays;
    refreshButtons();
  });
  document.getElementById('shuffle').addEventListener('click', () => {
    ui.seed += 1;
    dirty = true;
  });
  document.getElementById('size').addEventListener('input', (e) => {
    ui.S = Number(e.target.value);
    ui.fitted = false;
    layout();
  });
  window.addEventListener('resize', () => layout());

  const loop = (now) => {
    const anim = ui.playing || ['walk', 'fire', 'hit', 'die'].includes(ui.pose);
    if (anim || dirty) {
      const ts = now / 1000;
      const t = FREEZE !== null && ui.playing ? FREEZE : sceneTime(((now - ui.playT0) / 1000) % LOOP_REAL);
      drawMap(ts, t);
      drawLineup(ts);
      dirty = false;
    }
    requestAnimationFrame(loop);
  };

  // ?t=4.3 holds the scene at that second of scene time (for screenshots); ?look=drawn picks a look;
  // ?seed=2 picks another set of prop versions.
  const params = new URLSearchParams(location.search);
  const FREEZE = params.has('t') ? Number(params.get('t')) : null;
  if (FREEZE !== null) ui.playing = true;
  if (['today', 'drawn', 'clay'].includes(params.get('look'))) ui.look = params.get('look');
  if (params.has('seed')) ui.seed = Number(params.get('seed')) || 0;

  loadSprites();
  loadProps();
  layout();
  refreshButtons();
  requestAnimationFrame(loop);
})();
