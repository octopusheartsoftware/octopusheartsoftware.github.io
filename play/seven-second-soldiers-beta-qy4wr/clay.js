// The clay look: filmed soldier sheets and terrain props (made in sprite-lab/ by film-sprites.cmd
// --game and film-props.cmd), and the little drawn extras around them (a helmet flying off, dust,
// a ring where someone fell). Drawing only; the rules never look at any of this.
(function () {
  const Hex = window.Hex;
  const R = window.Rules;
  const ELEV = 55 * Math.PI / 180;
  const K = Math.sin(ELEV), C = Math.cos(ELEV);
  // Files are stamped with the release (publish.js adds ?v= to this script), so phones fetch new pictures.
  const me = document.currentScript && document.currentScript.src;
  const stamp = me && me.indexOf('?v=') >= 0 ? '?v=' + me.split('?v=')[1] : '';
  // Pictures live beside this script, whichever page loads it (the game or the style test).
  const base = me ? me.split('?')[0].replace(/[^/]*$/, '') : '';

  const Clay = { K, C, props: null, propImg: {}, spr: null, sheets: {}, whites: new Map(), plans: {} };
  // Test switch: with ?concept in the page address every unit listed in concept/sprites/manifest.json (today the
  // Breacher, the Sniper, the Trooper and the Recruit, both sides) uses its concept body filmed there (film-sprites.cmd
  // --game --concept=breacher,sniper,trooper,recruit), with that folder's own manifest (sheet layout and gun-tip points).
  // Without it nothing changes.
  Clay.concept = /[?&]concept(=|&|$)/.test(location.search) ? { units: {}, spr: null, failed: false } : null;
  const TEAM_OF = { '#2f7fd1': 'blue', '#e07a1f': 'orange', '#8c5bd0': 'purple', '#c99a12': 'yellow' };
  const UNIT_OF = { pistol: 'recruit', rifle: 'trooper', shotgun: 'breacher', sniper: 'sniper' };
  const ENEMY = '#c4524a';

  const getJSON = (url) => fetch(url + stamp).then((r) => (r.ok ? r.json() : Promise.reject(new Error(url))));
  getJSON(base + 'props/manifest.json').then((m) => {
    m.props.forEach((p) => {
      const img = new Image();
      Clay.propImg[p.file] = { img, ok: false };
      img.onload = () => { Clay.propImg[p.file].ok = true; };
      img.src = base + 'props/' + p.file + stamp;
    });
    Clay.props = m;
  }).catch(() => {});
  getJSON(base + 'sprites/manifest.json').then((m) => { Clay.spr = m; }).catch(() => {});
  if (Clay.concept) {
    getJSON(base + 'concept/sprites/manifest.json').then((m) => {
      (m.units || []).forEach((u) => { Clay.concept.units[u] = true; });
      Clay.concept.spr = m;
    })
      .catch(() => { Clay.concept.failed = true; });   // missing: fall back to today's sheets
  }

  // How high a hex's ground stands, in world units (a hex is 1 from centre to corner).
  Clay.plateau = () => (Clay.props && Clay.props.plateau ? Clay.props.plateau.world : 0.45);
  Clay.lift = (level, h) => {
    const g = R.ground(level, h);
    return !g ? 0 : g.height > 0 ? Clay.plateau() : g.kind === 'ramp' ? Clay.plateau() * 0.5 : 0;
  };

  const jitter = (c, r, salt) => {
    const n = Math.sin(c * 12.9898 + r * 78.233 + (salt || 0) * 37.719) * 43758.5453;
    return n - Math.floor(n);
  };
  Clay.jitter = jitter;

  // A ramp climbs toward its top, the one high hex it leads to (the rules' R.rampEnds).
  const rampDir = (level, h) => { const d = R.rampEnds(level, h).dir; return d >= 0 ? d : 4; };

  // Which picture each terrain hex uses, the same every time for a level. Every hex of one joined
  // building shares a style; neighbouring sandbags are never the same shape.
  Clay.plan = (level) => {
    const id = level.id + ':' + level.w + 'x' + level.h;
    if (Clay.plans[id]) return Clay.plans[id];
    const files = {}, seen = {}, used = {}, s = (level.id || 0) * 7.31;
    const styles = ['brick', 'concrete', 'shed'], covers = ['curved', 'straight', 'crate', 'barrel'];
    const pick = (list, c, r, salt) => list[Math.min(list.length - 1, Math.floor(jitter(c, r, salt + s) * list.length))];
    for (let r = 0; r < level.h; r++) for (let c = 0; c < level.w; c++) {
      const h = { c, r }, key = Hex.key(h), g = R.ground(level, h);
      if (!g) continue;
      if (g.kind === 'building') {
        if (seen[key]) continue;
        const comp = [], todo = [h];
        seen[key] = true;
        while (todo.length) {
          const q = todo.pop();
          comp.push(q);
          Hex.neighbors(q).forEach((n) => {
            const gn = R.ground(level, n), k = Hex.key(n);
            if (gn && gn.kind === 'building' && !seen[k]) { seen[k] = true; todo.push(n); }
          });
        }
        const style = pick(styles, c, r, 41);
        comp.forEach((q) => { files[Hex.key(q)] = 'building-' + style + '-' + Math.floor(jitter(q.c, q.r, 53 + s) * 3) % 3 + '.png'; });
      } else if (g.kind === 'cover') {
        // The kind used least so far on this map (so a map shows them all), never the same as a
        // neighbour; ties go by position.
        const near = Hex.neighbors(h).map((n) => files[Hex.key(n)]).filter(Boolean);
        const best = covers.filter((k) => !near.includes('cover-' + k + '.png'))
          .map((k, i) => ({ k, n: used[k] || 0, j: jitter(c, r, 61 + i + s) }))
          .sort((x, y) => x.n - y.n || x.j - y.j)[0];
        const kind = best ? best.k : pick(covers, c, r, 61);
        used[kind] = (used[kind] || 0) + 1;
        files[key] = 'cover-' + kind + '.png';
      } else if (g.height > 0) files[key] = 'high-' + (jitter(c, r, 71 + s) < 0.6 ? 'grass' : 'dry') + '.png';
      else if (g.kind === 'ramp') files[key] = 'ramp-steps-dir' + rampDir(level, h) + '.png';
    }
    Clay.plans[id] = files;
    return files;
  };

  // A prop picture with its hex centre (at ground level) on (x, y). size = hex size in pixels.
  Clay.drawProp = (ctx, file, x, y, size) => {
    const p = Clay.propImg[file];
    if (!Clay.props || !p || !p.ok) return false;
    const m = Clay.props, sc = size / m.ppu;
    ctx.drawImage(p.img, x - m.anchor[0] * sc, y - m.anchor[1] * sc, m.cell[0] * sc, m.cell[1] * sc);
    return true;
  };

  // ---------- soldiers ----------

  // Whether a soldier is drawn with a concept body (only with the ?concept switch).
  const isConcept = (u) => !!(Clay.concept && !Clay.concept.failed && Clay.concept.units[UNIT_OF[u.weapon] || 'trooper']);
  Clay.sheetName = (u) => (isConcept(u) ? 'concept-' : '') + (UNIT_OF[u.weapon] || 'trooper') + '-a' +
    Math.max(0, Math.min(3, u.armor || 0)) + '-' + (u.side === 'enemy' ? 'red' : (TEAM_OF[u.color] || 'blue'));
  // Whether a falling soldier's helmet flies off. The concept Sniper's hood stays on his head (it is in his
  // death pictures), so nothing is thrown for him.
  Clay.dropsCap = (u) => !(isConcept(u) && UNIT_OF[u.weapon] === 'sniper');
  // The shape of the helmet that flies off: 'box' for the concept Trooper (his small flat-topped square helmet
  // on a darker rim, at every armor level), 'big' for the concept Recruit (his oversized round helmet with a darker
  // brim), otherwise null for today's round helmet or soft cap.
  Clay.capShape = (u) => {
    if (!isConcept(u)) return null;
    const k = UNIT_OF[u.weapon] || 'trooper';
    return k === 'trooper' ? 'box' : (k === 'recruit' ? 'big' : null);
  };
  // The manifest (sheet layout, gun tips) a soldier's sheet comes with: the concept folder's or the usual one.
  const manOf = (u) => (isConcept(u) ? Clay.concept.spr : Clay.spr);
  // The sheet for a soldier, starting to load it the first time it's asked for. null until it's there.
  Clay.sheet = (u) => {
    const m = manOf(u);
    if (!m) return null;
    const n = Clay.sheetName(u);
    let s = Clay.sheets[n];
    if (!s) {
      const img = new Image();
      s = Clay.sheets[n] = { name: n, img, ok: false, m };
      img.onload = () => { s.ok = true; };
      img.src = base + (isConcept(u) ? 'concept/sprites/' : 'sprites/') + n + '.png' + stamp;
    }
    return s.ok ? s : null;
  };

  // Facing: a screen-space angle (y down) turned into one of the six filmed directions.
  Clay.dirOfScreen = (dx, dy) => ((Math.round(Math.atan2(dy / K, dx) / (Math.PI / 3)) % 6) + 6) % 6;
  Clay.dirOfAngle = (a) => Clay.dirOfScreen(Math.cos(a), Math.sin(a));
  // The ground direction a facing points along, as {x, z} (z toward the viewer).
  Clay.dirVec = (dir) => ({ x: Math.cos(dir * Math.PI / 3), z: Math.sin(dir * Math.PI / 3) });

  const whiteCell = (sheet, pi, dir) => {
    const key = sheet.name + ':' + pi + ':' + dir;
    let c = Clay.whites.get(key);
    if (c) return c;
    const m = sheet.m, cw = m.cell[0], ch = m.cell[1];
    c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    const o = c.getContext('2d');
    o.drawImage(sheet.img, dir * cw, pi * ch, cw, ch, 0, 0, cw, ch);
    o.globalCompositeOperation = 'source-in';
    o.fillStyle = '#fffdf4';
    o.fillRect(0, 0, cw, ch);
    if (Clay.whites.size > 200) Clay.whites.clear();
    Clay.whites.set(key, c);
    return c;
  };

  // One filmed figure with its foot on (fx, fy). white (0-1) flashes it white (a hit). false if not loaded.
  Clay.drawFigure = (ctx, u, pose, dir, fx, fy, size, alpha, white) => {
    const sheet = Clay.sheet(u);
    if (!sheet) return false;
    const m = sheet.m, cw = m.cell[0], ch = m.cell[1], pi = m.poses.indexOf(pose);
    if (pi < 0) return false;
    const sc = size / m.ppu;
    const dx = fx - m.anchor[0] * sc, dy = fy - m.anchor[1] * sc, dw = cw * sc, dh = ch * sc;
    ctx.save();
    ctx.globalAlpha *= alpha;
    // a soft shadow under the feet
    const low = pose === 'down' || pose === 'dieC' || pose === 'dieB';
    ctx.beginPath();
    ctx.ellipse(fx, fy, size * (low ? 0.5 : 0.34), size * 0.34 * K * (low ? 0.9 : 0.8), 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(55,42,20,.26)';
    ctx.fill();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sheet.img, dir * cw, pi * ch, cw, ch, dx, dy, dw, dh);
    if (white > 0.01) {
      ctx.globalAlpha *= white;
      ctx.drawImage(whiteCell(sheet, pi, dir), dx, dy, dw, dh);
    }
    ctx.restore();
    return true;
  };

  // Where the gun's tip is, for bullets and muzzle flashes. null if the sheet isn't loaded.
  Clay.muzzle = (u, pose, dir, fx, fy, size) => {
    const m = manOf(u);
    if (!m || !m.muzzle) return null;
    const list = m.muzzle[Clay.sheetName(u)];
    const pts = list && list[pose === 'recoil' ? 'recoil' : 'aim'];
    if (!pts || !pts[dir]) return null;
    const sc = size / m.ppu;
    return { x: fx + (pts[dir][0] - m.anchor[0]) * sc, y: fy + (pts[dir][1] - m.anchor[1]) * sc };
  };

  // How high the chest is in each pose (world units), where bullets land.
  const CHEST = { crouch: 0.48, down: 0.1, dieC: 0.14, dieB: 0.4, hitHard: 0.62, hit: 0.68 };
  Clay.chest = (pose, fx, fy, size) => ({ x: fx, y: fy - (CHEST[pose] !== undefined ? CHEST[pose] : 0.7) * C * size });

  Clay.flash = (ctx, x, y, ang, size) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(-size * 0.02, -size * 0.08);
    ctx.lineTo(size * 0.32, 0);
    ctx.lineTo(-size * 0.02, size * 0.08);
    ctx.closePath();
    ctx.fillStyle = '#fff6d8';
    ctx.fill();
    ctx.strokeStyle = '#efb64c';
    ctx.lineWidth = Math.max(1, size * 0.03);
    ctx.stroke();
    ctx.restore();
  };

  // ---------- getting hit and dying ----------
  // Getting shot: turned to the shooter, the hit (or heavy hit) pose for a quarter second, shoved
  // back a little and springing back, and a white flash. d: seconds since the bullet landed;
  // away: the ground direction {x, z} the hit pushes. Returns {pose, dir, white, gx, gz} or null.
  const HIT_POSE = 0.25, HIT_PUSH = 0.4;
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const pushCurve = (k) => {
    if (k <= 0 || k >= 1) return 0;
    if (k < 0.18) return Math.sin(k / 0.18 * Math.PI / 2);
    const q = (k - 0.18) / 0.82;
    return Math.cos(q * Math.PI * 1.25) * Math.exp(-2.5 * q);
  };
  Clay.dirOfGround = (x, z) => ((Math.round(Math.atan2(z, x) / (Math.PI / 3)) % 6) + 6) % 6;
  Clay.hit = (d, away, heavy) => {
    if (d < 0 || d >= HIT_PUSH) return null;
    const p = pushCurve(d / HIT_PUSH) * (heavy ? 0.24 : 0.16);
    return {
      pose: d < HIT_POSE ? (heavy ? 'hitHard' : 'hit') : null,
      dir: Clay.dirOfGround(-away.x, -away.z),
      white: 0.7 * clamp01(1 - d / 0.16),
      gx: away.x * p, gz: away.z * p,
    };
  };

  // Dying: the heavy-hit jolt, then falling over in three steps and lying down over about 0.8 s,
  // sliding back up to half a hex. The helmet flies off, dust puffs up where the body lands and a
  // ring in the team colour spreads over the ground.
  const DIE_STEPS = [[0, 'hitHard'], [0.12, 'dieA'], [0.32, 'dieB'], [0.55, 'dieC'], [0.8, 'down']];
  const DIE_SLIDE = 0.5;
  Clay.DIE_LAND = 0.58;
  Clay.die = (d, away) => {
    let pose = 'hitHard';
    DIE_STEPS.forEach(([t0, p]) => { if (d >= t0) pose = p; });
    const k = clamp01(d / 0.8), e = 1 - (1 - k) * (1 - k) * (1 - k);
    return {
      pose, dir: Clay.dirOfGround(-away.x, -away.z),
      white: 0.85 * clamp01(1 - d / 0.22),
      gx: away.x * DIE_SLIDE * e, gz: away.z * DIE_SLIDE * e,
      bar: clamp01(1 - (d - 0.9) / 0.6),
    };
  };
  // Where a body lying facing dir was pushed from (the way it slid).
  Clay.awayOf = (dir) => { const v = Clay.dirVec(dir); return { x: -v.x, z: -v.z }; };

  // The knocked-off helmet: tumbling up and away, landing and rolling a little, ending beside the
  // head. Relative to where the soldier stood when hit, in world units; null before it leaves the head.
  Clay.capAt = (d, away) => {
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
    return { gx: away.x * s + side.x * lat, gz: away.z * s + side.z * lat, h, spin };
  };
  Clay.CAP_REST = (away) => Clay.capAt(9, away);

  // The helmet itself. (x, y) where it is, gy the ground under it; cap = a soft cap (no armor),
  // band = the heavy helmet's silver band; shape 'box' = the concept Trooper's square helmet, 'big' = the concept
  // Recruit's oversized round one (Clay.capShape).
  Clay.drawCap = (ctx, x, y, gy, size, color, cap, spin, alpha, band, shape) => {
    const lift = y - gy;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.beginPath();
    const sh = clamp01(1 + lift / (size * 0.9));
    ctx.ellipse(x, gy + size * 0.04, size * 0.17 * (0.6 + 0.4 * sh), size * 0.07 * (0.6 + 0.4 * sh), 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(55,42,20,' + (0.12 + 0.18 * sh).toFixed(3) + ')';
    ctx.fill();
    ctx.translate(x, y);
    ctx.rotate(spin);
    if (shape === 'box') { boxCap(ctx, size, color, band); ctx.restore(); return; }
    if (shape === 'big') { bigCap(ctx, size, color, band); ctx.restore(); return; }
    const r = size * (cap ? 0.15 : 0.17);
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * 0.85, 0, Math.PI, Math.PI * 2);
    if (cap) { ctx.lineTo(r * 1.55, r * 0.05); ctx.lineTo(r * 1.4, r * 0.22); }
    else { ctx.lineTo(r * 1.18, r * 0.12); ctx.lineTo(-r * 1.18, r * 0.12); }
    ctx.closePath();
    ctx.fillStyle = window.Draw.shade(color, -26);
    ctx.fill();
    ctx.strokeStyle = '#2a251d';
    ctx.lineWidth = Math.max(1, size * 0.035);
    ctx.lineJoin = 'round';
    ctx.stroke();
    if (band) {
      ctx.beginPath();
      ctx.moveTo(-r * 0.97, -r * 0.2); ctx.lineTo(r * 0.97, -r * 0.2);
      ctx.strokeStyle = '#e9eff7';
      ctx.lineWidth = Math.max(1.2, r * 0.3);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(-r * 0.25, -r * 0.5, r * 0.32, r * 0.14, -0.3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,.28)';
    ctx.fill();
    ctx.restore();
  };

  // The concept Trooper's square helmet seen from the side and a little above: a flat-topped box (team colour,
  // lightly darkened) with its flat top showing as a lighter strip, on a slightly wider darker rim; Heavy adds a
  // silver band round the shell. Drawn round (0, 0), already turned.
  const boxCap = (ctx, size, color, band) => {
    const w = size * 0.3, h = size * 0.15, top = size * 0.07, rimW = size * 0.34, rimH = size * 0.05;
    const rr = (x0, y0, ww, hh, rad) => {
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x0, y0, ww, hh, rad); else ctx.rect(x0, y0, ww, hh);
    };
    const ink = '#2a251d', lw = Math.max(1, size * 0.035);
    ctx.lineJoin = 'round';
    // the shell: its flat top (lighter) and its square front
    rr(-w / 2, -h - top * 0.5, w, h + top * 0.5, size * 0.035);
    ctx.fillStyle = window.Draw.shade(color, -10);
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = lw;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-w / 2 + lw, -h + top * 0.2); ctx.lineTo(w / 2 - lw, -h + top * 0.2);
    ctx.strokeStyle = 'rgba(42,37,29,.45)';
    ctx.lineWidth = Math.max(1, size * 0.02);
    ctx.stroke();
    rr(-w / 2 + lw, -h - top * 0.5 + lw * 0.6, w - lw * 2, top * 0.55, size * 0.02);
    ctx.fillStyle = window.Draw.shade(color, 22);
    ctx.fill();
    if (band) {
      ctx.fillStyle = '#e9eff7';
      ctx.fillRect(-w / 2 + lw * 0.5, -h * 0.55, w - lw, h * 0.32);
    }
    // the darker rim, a little wider than the shell
    rr(-rimW / 2, -rimH * 0.4, rimW, rimH, size * 0.02);
    ctx.fillStyle = window.Draw.shade(color, -38);
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = lw;
    ctx.stroke();
  };

  // The concept Recruit's helmet, far too big for him: a wide, slightly flattened round dome in full team colour
  // with a short darker brim on its front rim; Heavy adds a silver band round it. Drawn round (0, 0), already turned.
  const bigCap = (ctx, size, color, band) => {
    const r = size * 0.25, ink = '#2a251d', lw = Math.max(1, size * 0.035);
    ctx.lineJoin = 'round';
    // the short brim, poking out of the front of the rim
    ctx.beginPath();
    ctx.ellipse(r * 0.95, r * 0.08, r * 0.38, r * 0.14, 0.1, 0, Math.PI * 2);
    ctx.fillStyle = window.Draw.shade(color, -40);
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = lw;
    ctx.stroke();
    // the dome
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * 0.82, 0, Math.PI, Math.PI * 2);
    ctx.ellipse(0, 0, r, r * 0.2, 0, 0, Math.PI);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = lw;
    ctx.stroke();
    if (band) {
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.05, r * 0.97, r * 0.2, 0, 0, Math.PI);
      ctx.strokeStyle = '#e9eff7';
      ctx.lineWidth = Math.max(1.2, r * 0.22);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(-r * 0.3, -r * 0.5, r * 0.34, r * 0.14, -0.3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,.28)';
    ctx.fill();
  };

  // A puff of dust where a falling soldier lands (k 0-1).
  Clay.dust = (ctx, x, y, size, k, salt) => {
    if (k <= 0 || k >= 1) return;
    const e = 1 - (1 - k) * (1 - k);
    ctx.save();
    ctx.globalAlpha *= 0.8 * (1 - k);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2 + salt, rr = size * (0.22 + 0.5 * e) * (0.75 + 0.5 * jitter(i, 3, salt));
      const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr * K * 0.8 - size * 0.16 * e;
      ctx.beginPath();
      ctx.arc(px, py, size * (0.08 + 0.11 * e) * (0.8 + 0.4 * jitter(i, 5, salt)), 0, Math.PI * 2);
      ctx.fillStyle = '#e4d6aa';
      ctx.fill();
      ctx.strokeStyle = 'rgba(160,138,92,.6)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
  };

  // A soft ring in the team colour spreading over the ground where a soldier fell (k 0-1).
  Clay.ring = (ctx, x, y, size, k, color) => {
    if (k <= 0 || k >= 1) return;
    const e = 1 - (1 - k) * (1 - k), rr = size * (0.3 + 0.8 * e);
    ctx.save();
    ctx.globalAlpha = 0.85 * (1 - k);
    ctx.beginPath();
    ctx.ellipse(x, y, rr, rr * K, 0, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, size * 0.1 * (1 - k) + 1);
    ctx.stroke();
    ctx.restore();
  };

  Clay.colorOf = (u) => (u.side === 'enemy' ? ENEMY : u.color);
  window.Clay = Clay;
})();
