// Drawing the map, soldiers, paths and playback. All game rules live in engine.js.
(function () {
  const Hex = window.Hex, R = window.Rules, Clay = window.Clay;
  const ENEMY = '#c4524a';
  const D = {};
  // The map is seen from a little above and in front (55 degrees, like the filmed clay pieces):
  // the ground is squashed to K of its height and things standing up rise by C of theirs.
  const K = Clay.K, CC = Clay.C;
  D.K = K;
  D.C = CC;

  // Size the map to fit the canvas, with room above the top row for soldiers and buildings.
  // Returns a view {size, ox, oy, level}.
  const TOP = 1.55, BOT = K + 0.75;
  D.layout = (level, w, h) => {
    const pad = 8, rows = 1.5 * (level.h - 1) * K + TOP + BOT;
    const size = Math.min((w - 2 * pad) / (Hex.SQRT3 * (level.w + 0.5)), (h - 2 * pad) / rows);
    const mapW = Hex.SQRT3 * size * (level.w + 0.5), mapH = size * rows;
    return { size, level, ox: (w - mapW) / 2 + Hex.SQRT3 * size / 2, oy: (h - mapH) / 2 + TOP * size };
  };

  // Where a hex's centre is on the ground, ignoring how high its ground stands.
  D.groundAt = (view, h) => {
    const p = Hex.toPixel(h, view.size);
    return { x: view.ox + p.x, y: view.oy + p.y * K };
  };
  // Where a soldier standing on a hex has its feet (on a hill or ramp that's higher up).
  D.center = (view, h) => {
    const p = D.groundAt(view, h);
    p.y -= Clay.lift(view.level, h) * CC * view.size;
    return p;
  };
  // Depth for drawing back to front: rows further down the screen are nearer.
  D.depth = (h) => 1.5 * h.r;

  // The hex under a point: the nearest one whose (squashed, raised) outline contains it.
  D.hexAt = (view, level, x, y) => {
    let best = null;
    const half = Hex.SQRT3 / 2 * view.size;
    for (let r = 0; r < level.h; r++) for (let c = 0; c < level.w; c++) {
      const h = { c, r }, p = D.center(view, h);
      const dx = Math.abs(x - p.x), dy = Math.abs(y - p.y) / K;
      if (dx <= half && dy <= view.size - dx / Hex.SQRT3) best = h;
    }
    return best;
  };

  const hexPath = (ctx, x, y, size) => {
    const cs = Hex.corners(size);
    ctx.beginPath();
    cs.forEach((p, i) => (i ? ctx.lineTo(x + p.x, y + p.y * K) : ctx.moveTo(x + p.x, y + p.y * K)));
    ctx.closePath();
  };
  // A circle lying on the ground.
  const ringPath = (ctx, x, y, r) => {
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * K, 0, 0, Math.PI * 2);
  };
  D.ringPath = ringPath;

  // A steady little "random" number per hex, so the ground has some variety.
  const jitter = (h) => {
    const n = Math.sin(h.c * 12.9898 + h.r * 78.233) * 43758.5453;
    return n - Math.floor(n);
  };

  const shade = (hex, amt) => {
    const n = parseInt(hex.slice(1), 16);
    const f = (v) => Math.max(0, Math.min(255, Math.round(v + amt)));
    return 'rgb(' + f(n >> 16) + ',' + f((n >> 8) & 255) + ',' + f(n & 255) + ')';
  };

  // The ground: a pale yard, a little different on every hex, with tufts of grass.
  // High ground, buildings, sandbags and ramps are filmed clay pieces (D.propItems).
  D.ground = (ctx, view, level) => {
    const s = view.size;
    for (let r = 0; r < level.h; r++) for (let c = 0; c < level.w; c++) {
      const h = { c, r }, g = R.ground(level, h), p = D.groundAt(view, h);
      hexPath(ctx, p.x, p.y, s * 0.995);
      ctx.fillStyle = shade(g.deploy ? '#cbd59c' : '#d2d29c', (jitter(h) - 0.5) * 12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(90,75,40,.13)';
      ctx.lineWidth = 1;
      ctx.stroke();
      if (g.kind === 'building' || g.height > 0) continue;
      ctx.strokeStyle = 'rgba(104,116,58,.42)';
      ctx.lineWidth = Math.max(1, s * 0.03);
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const a = Clay.jitter(c, r, i + 1) * Math.PI * 2, d = 0.25 + Clay.jitter(c, r, i + 7) * 0.4;
        const tx = p.x + Math.cos(a) * d * s, ty = p.y + Math.sin(a) * d * s * K, k = s * 0.07;
        ctx.beginPath();
        ctx.moveTo(tx - k, ty); ctx.lineTo(tx - k * 0.3, ty - k * 1.1);
        ctx.moveTo(tx, ty); ctx.lineTo(tx + k * 0.1, ty - k * 1.4);
        ctx.moveTo(tx + k, ty); ctx.lineTo(tx + k * 0.4, ty - k * 1.0);
        ctx.stroke();
      }
    }
    // The foot of every ramp: a worn patch with two arrows pointing up the stairs, the only way on.
    for (let r = 0; r < level.h; r++) for (let c = 0; c < level.w; c++) {
      const h = { c, r };
      if (R.ground(level, h).kind !== 'ramp') continue;
      const e = R.rampEnds(level, h);
      if (!e.foot || !R.ground(level, e.foot)) continue;
      const f = D.groundAt(view, e.foot), to = D.groundAt(view, h);
      const ax = to.x - f.x, ay = (to.y - f.y) / K, l = Math.hypot(ax, ay) || 1, ux = ax / l, uy = ay / l;
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(f.x + ux * s * 0.2, f.y + uy * s * 0.2 * K, s * 0.5, s * 0.5 * K, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(150,118,70,.28)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(110,80,40,.75)';
      ctx.lineWidth = Math.max(1.5, s * 0.07);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      [-0.12, 0.2].forEach((o) => {
        const cx = f.x + ux * o * s, cy = f.y + uy * o * s * K, w = s * 0.17;
        ctx.beginPath();
        ctx.moveTo(cx - ux * w - uy * w, cy + (-uy * w + ux * w) * K);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx - ux * w + uy * w, cy + (-uy * w - ux * w) * K);
        ctx.stroke();
      });
      ctx.restore();
    }
  };

  // The standing pieces (buildings, sandbags, hills, ramps) as things to draw back to front with
  // the soldiers: [{z, x, pri, draw(ctx)}]. Simple shapes stand in until the pictures have loaded.
  D.propItems = (view, level) => {
    const s = view.size, items = [], plan = Clay.plan(level);
    for (let r = 0; r < level.h; r++) for (let c = 0; c < level.w; c++) {
      const h = { c, r }, g = R.ground(level, h), file = plan[Hex.key(h)];
      if (!file) continue;
      const p = D.groundAt(view, h);
      items.push({ z: D.depth(h), x: p.x, pri: 0, draw: (ctx) => {
        if (Clay.drawProp(ctx, file, p.x, p.y, s)) return;
        const lift = g.kind === 'building' ? 1.3 : g.kind === 'cover' ? 0.3 : g.height > 0 ? 0.45 : 0.22;
        hexPath(ctx, p.x, p.y - lift * CC * s, g.kind === 'cover' ? s * 0.6 : s);
        ctx.fillStyle = g.kind === 'building' ? '#a6adbb' : g.kind === 'cover' ? '#b8945c' : '#e3d9a8';
        ctx.fill();
      } });
    }
    return items;
  };
  D.objects = () => {};

  // The start hexes, green: brighter while you are placing soldiers.
  D.deployHexes = (ctx, view, level, bright) => {
    level.deploy.forEach((h) => {
      const p = D.center(view, h);
      hexPath(ctx, p.x, p.y, view.size * 0.9);
      ctx.fillStyle = bright ? 'rgba(92,170,80,.34)' : 'rgba(92,170,80,.14)';
      ctx.fill();
      if (bright) { ctx.strokeStyle = 'rgba(62,125,50,.55)'; ctx.lineWidth = 1.5; ctx.stroke(); }
    });
  };

  // Patrol loops: a dotted ring with arrows showing which way round.
  D.loops = (ctx, view, enemies) => {
    enemies.forEach((e) => {
      if (e.habit !== 'patroller' || !e.loop || e.health <= 0) return;
      const pts = e.loop.map((h) => D.center(view, h));
      ctx.save();
      ctx.strokeStyle = 'rgba(196,82,74,.55)';
      ctx.lineWidth = Math.max(1.5, view.size * 0.07);
      ctx.setLineDash([view.size * 0.12, view.size * 0.16]);
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(196,82,74,.7)';
      pts.forEach((p, i) => {
        if (i % 2) return;
        const q = pts[(i + 1) % pts.length];
        const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2, a = Math.atan2(q.y - p.y, q.x - p.x);
        const k = view.size * 0.2;
        ctx.beginPath();
        ctx.moveTo(mx + Math.cos(a) * k, my + Math.sin(a) * k);
        ctx.lineTo(mx + Math.cos(a + 2.4) * k, my + Math.sin(a + 2.4) * k);
        ctx.lineTo(mx + Math.cos(a - 2.4) * k, my + Math.sin(a - 2.4) * k);
        ctx.fill();
      });
      ctx.restore();
    });
  };

  // Enemy flags: a red pennant on a pole, with a ring round the hex that fills as the enemy scores
  // (score of need) and the count beside it. A full flag glows. A flag one of your soldiers grabbed
  // flies their colour, with no ring or count (it is out of play). takenBy: who holds each flag
  // (defaults to the flags' own state); colorOf: a soldier's id to their colour.
  D.flags = (ctx, view, flags, scores, takenBy, colorOf) => {
    (flags || []).forEach((f, i) => {
      const score = scores ? scores[i] : f.score;
      const who = takenBy ? takenBy[i] : f.taken;
      const p = D.center(view, f), s = view.size, k = Math.min(1, score / f.need);
      ctx.save();
      if (who) {
        const col = (colorOf && colorOf(who)) || '#2f7fd1';
        const px = p.x + s * 0.42, top = p.y - s * 0.72, foot = p.y + s * 0.05;
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#5a4a3a';
        ctx.lineWidth = Math.max(1.5, s * 0.06);
        ctx.beginPath(); ctx.moveTo(px, foot); ctx.lineTo(px, top); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(px, top); ctx.lineTo(px + s * 0.42, top + s * 0.14); ctx.lineTo(px, top + s * 0.3);
        ctx.closePath();
        ctx.fillStyle = col;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(255,255,255,.8)';
        ctx.stroke();
        ctx.restore();
        return;
      }
      ringPath(ctx, p.x, p.y, s * 0.78);
      ctx.fillStyle = k >= 1 ? 'rgba(196,82,74,.35)' : 'rgba(196,82,74,.1)';
      ctx.fill();
      ctx.lineWidth = Math.max(2, s * 0.1);
      ctx.strokeStyle = 'rgba(196,82,74,.22)';
      ctx.stroke();
      if (k > 0) {
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, s * 0.78, s * 0.78 * K, 0, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2);
        ctx.strokeStyle = ENEMY;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
      // the pole and pennant, set to the side so a soldier on the hex doesn't hide it
      const px = p.x + s * 0.42, top = p.y - s * 0.72, foot = p.y + s * 0.05;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#5a4a3a';
      ctx.lineWidth = Math.max(1.5, s * 0.06);
      ctx.beginPath(); ctx.moveTo(px, foot); ctx.lineTo(px, top); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px, top); ctx.lineTo(px + s * 0.42, top + s * 0.14); ctx.lineTo(px, top + s * 0.3);
      ctx.closePath();
      ctx.fillStyle = ENEMY;
      ctx.fill();
      // the count
      ctx.font = '700 ' + Math.round(s * 0.34) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = score + '/' + f.need, tx = p.x, ty = p.y + s * 0.98;
      const tw = ctx.measureText(label).width + s * 0.24;
      ctx.fillStyle = '#fffaf0';
      ctx.strokeStyle = ENEMY;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(tx - tw / 2, ty - s * 0.22, tw, s * 0.44, s * 0.2); else ctx.rect(tx - tw / 2, ty - s * 0.22, tw, s * 0.44);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = ENEMY;
      ctx.fillText(label, tx, ty + 0.5);
      ctx.restore();
    });
  };

  // A Tactician's route to the flag this turn: a dotted line with an arrowhead where it stops.
  D.route = (ctx, view, from, plan) => {
    if (!plan || !plan.length) return;
    const pts = [from].concat(plan).map((h) => D.center(view, h));
    ctx.save();
    ctx.strokeStyle = 'rgba(196,82,74,.6)';
    ctx.lineWidth = Math.max(1.5, view.size * 0.07);
    ctx.setLineDash([view.size * 0.12, view.size * 0.16]);
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
    ctx.setLineDash([]);
    const q = pts[pts.length - 1], p = pts[pts.length - 2], a = Math.atan2(q.y - p.y, q.x - p.x), k = view.size * 0.26;
    ctx.fillStyle = 'rgba(196,82,74,.8)';
    ctx.beginPath();
    ctx.moveTo(q.x + Math.cos(a) * k * 0.3, q.y + Math.sin(a) * k * 0.3);
    ctx.lineTo(q.x + Math.cos(a + 2.5) * k, q.y + Math.sin(a + 2.5) * k);
    ctx.lineTo(q.x + Math.cos(a - 2.5) * k, q.y + Math.sin(a - 2.5) * k);
    ctx.fill();
    ctx.restore();
  };

  // Where each unit went last turn, as faint dashes.
  D.trails = (ctx, view, frames, units) => {
    if (!frames) return;
    ctx.save();
    ctx.setLineDash([view.size * 0.1, view.size * 0.14]);
    ctx.lineWidth = Math.max(1.5, view.size * 0.06);
    units.forEach((u) => {
      const pts = frames.map((f) => f[u.id]).filter(Boolean);
      if (pts.length < 2 || pts.every((p) => Hex.same(p, pts[0]))) return;
      ctx.strokeStyle = u.side === 'enemy' ? 'rgba(196,82,74,.35)' : u.color + '66';
      ctx.beginPath();
      pts.forEach((h, i) => {
        const p = D.center(view, h);
        i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y);
      });
      ctx.stroke();
    });
    ctx.restore();
  };

  // Split a plan into stops: where the soldier arrives (and at which second) and how long it waits there.
  D.stops = (u, plan) => {
    const stops = [{ hex: u.pos, t: 0, waits: 0 }];
    (plan || []).forEach((h, i) => {
      const last = stops[stops.length - 1];
      if (Hex.same(h, last.hex)) last.waits++;
      else stops.push({ hex: h, t: i + 1, waits: 0 });
    });
    return stops;
  };

  // Small nudges so two soldiers' marks on the same hex sit side by side.
  D.offsets = (squad, plans) => {
    const users = {};
    squad.forEach((u) => {
      D.stops(u, plans[u.id]).slice(1).forEach((s) => {
        const k = Hex.key(s.hex);
        users[k] = users[k] || [];
        if (!users[k].includes(u.id)) users[k].push(u.id);
      });
    });
    return (id, h, size) => {
      const list = users[Hex.key(h)];
      if (!list || list.length < 2) return { x: 0, y: 0 };
      const i = list.indexOf(id), a = -Math.PI / 2 + (i / list.length) * Math.PI * 2;
      return { x: Math.cos(a) * size * 0.3, y: Math.sin(a) * size * 0.3 };
    };
  };

  D.paths = (ctx, view, squad, plans, selected, cut) => {
    const s = view.size;
    const off = D.offsets(squad, plans);
    const order = squad.filter((u) => u.id !== selected).concat(squad.filter((u) => u.id === selected));
    order.forEach((u) => {
      const sel = u.id === selected;
      const stops = D.stops(u, plans[u.id]);
      const pts = stops.map((st, i) => {
        const p = D.center(view, st.hex);
        if (i === 0) return p;
        const o = off(u.id, st.hex, s);
        return { x: p.x + o.x, y: p.y + o.y };
      });
      ctx.save();
      ctx.globalAlpha = sel ? 1 : 0.45;
      if (pts.length > 1) {
        ctx.strokeStyle = u.color;
        ctx.lineWidth = sel ? Math.max(3, s * 0.13) : Math.max(2, s * 0.08);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.stroke();
      }
      stops.forEach((st, i) => {
        const p = pts[i];
        if (st.waits > 0) {
          // A wait: a ring with its seconds.
          ctx.strokeStyle = u.color;
          ctx.lineWidth = sel ? Math.max(2.5, s * 0.1) : 2;
          ringPath(ctx, p.x, p.y, s * (i === 0 ? 0.62 : 0.4));
          ctx.stroke();
          const bx = p.x + s * (i === 0 ? 0.5 : 0.36), by = p.y - s * (i === 0 ? 0.5 : 0.36);
          D.badge(ctx, bx, by, s * 0.2, u.color, '+' + st.waits);
        }
        if (i > 0) D.badge(ctx, p.x, p.y, s * (sel ? 0.24 : 0.19), u.color, String(st.t));
      });
      if (cut.has(u.id)) {
        const last = pts[pts.length - 1];
        D.badge(ctx, last.x + s * 0.3, last.y + s * 0.3, s * 0.2, '#c0564c', '!');
      }
      ctx.restore();
    });
  };

  D.badge = (ctx, x, y, r, color, text) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = Math.max(1, r * 0.18);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = '700 ' + Math.round(r * 1.25) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + r * 0.06);
  };

  D.shape = (ctx, shape, x, y, r) => {
    ctx.beginPath();
    if (shape === 'circle') ctx.arc(x, y, r, 0, Math.PI * 2);
    else if (shape === 'triangle') { ctx.moveTo(x, y - r * 1.1); ctx.lineTo(x + r, y + r * 0.75); ctx.lineTo(x - r, y + r * 0.75); ctx.closePath(); }
    else if (shape === 'square') ctx.rect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7);
    else { ctx.moveTo(x, y - r * 1.15); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r * 1.15); ctx.lineTo(x - r, y); ctx.closePath(); }
  };

  // Habit icons for enemies: anchor (sentry), loop (patroller), chevrons (rusher).
  D.habitIcon = (ctx, habit, x, y, r) => {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#fffaf0';
    ctx.fill();
    ctx.strokeStyle = ENEMY;
    ctx.lineWidth = Math.max(1, r * 0.16);
    ctx.stroke();
    ctx.strokeStyle = ENEMY;
    ctx.lineWidth = Math.max(1.2, r * 0.2);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const k = r * 0.55;
    ctx.beginPath();
    if (habit === 'sentry') {
      ctx.moveTo(x, y - k); ctx.lineTo(x, y + k);
      ctx.moveTo(x - k * 0.5, y - k * 0.45); ctx.lineTo(x + k * 0.5, y - k * 0.45);
      ctx.moveTo(x - k, y + k * 0.1); ctx.quadraticCurveTo(x - k * 0.8, y + k, x, y + k);
      ctx.quadraticCurveTo(x + k * 0.8, y + k, x + k, y + k * 0.1);
    } else if (habit === 'tactician') {
      // a little flag on a pole
      ctx.moveTo(x - k * 0.55, y + k); ctx.lineTo(x - k * 0.55, y - k);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - k * 0.55, y - k); ctx.lineTo(x + k * 0.8, y - k * 0.55); ctx.lineTo(x - k * 0.55, y - k * 0.05);
      ctx.closePath();
      ctx.fillStyle = ENEMY;
      ctx.fill();
    } else if (habit === 'patroller') {
      ctx.arc(x, y, k * 0.85, -0.3, Math.PI * 1.55);
      ctx.moveTo(x + k * 0.85 * Math.cos(-0.3) - k * 0.4, y + k * 0.85 * Math.sin(-0.3) - k * 0.1);
      ctx.lineTo(x + k * 0.85 * Math.cos(-0.3), y + k * 0.85 * Math.sin(-0.3));
      ctx.lineTo(x + k * 0.85 * Math.cos(-0.3) + k * 0.1, y + k * 0.85 * Math.sin(-0.3) - k * 0.45);
    } else {
      ctx.moveTo(x - k * 0.6, y - k * 0.8); ctx.lineTo(x, y - k * 0.2); ctx.lineTo(x + k * 0.6, y - k * 0.8);
      ctx.moveTo(x - k * 0.6, y + k * 0.1); ctx.lineTo(x, y + k * 0.7); ctx.lineTo(x + k * 0.6, y + k * 0.1);
    }
    ctx.stroke();
    ctx.restore();
  };

  // One little soldier, seen from above. Ours point up the map, enemies point down.
  // fall (0 to 1) spins the soldier over and lays it flat.
  // In the clay look: the filmed figure, with anim {pose, dir, white} (standing, facing its own way,
  // when not given). The flat token below stands in until the figure's pictures have loaded.
  D.soldier = (ctx, view, u, x, y, alpha, fall, dimIcon, anim) => {
    const a = anim || {};
    const pose = a.pose || (fall >= 1 ? 'down' : 'stand');
    const facing = a.dir !== undefined ? a.dir : D.homeDir(u);
    if (Clay.drawFigure(ctx, u, pose, facing, x, y, view.size, alpha === undefined ? 1 : alpha, a.white || 0)) return;
    const s = view.size, r = s * 0.36;
    const enemy = u.side === 'enemy';
    const body = enemy ? ENEMY : u.color;
    ctx.save();
    ctx.globalAlpha = (alpha === undefined ? 1 : alpha) * (fall ? 1 - fall * 0.35 : 1);
    if (fall) {
      ctx.translate(x, y);
      ctx.rotate(fall * Math.PI * 0.85);
      ctx.scale(1, 1 - fall * 0.55);
      ctx.translate(-x, -y);
    }
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.7, r * 1.05, r * 0.45, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(60,45,20,.22)';
    ctx.fill();
    // weapon
    const dir = enemy ? 1 : -1;
    const len = u.weapon === 'pistol' ? r * 0.75 : u.weapon === 'shotgun' ? r * 1.05 : u.weapon === 'sniper' ? r * 1.75 : r * 1.3;
    ctx.strokeStyle = '#3a3a36';
    ctx.lineWidth = Math.max(u.weapon === 'sniper' ? 1.5 : 2, r * (u.weapon === 'shotgun' ? 0.32 : u.weapon === 'sniper' ? 0.14 : 0.2));
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + r * 0.45, y);
    ctx.lineTo(x + r * 0.45, y + dir * len);
    ctx.stroke();
    // body
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.lineWidth = Math.max(1, r * 0.1);
    ctx.strokeStyle = shade(enemy ? '#c4524a' : u.color, -50);
    ctx.stroke();
    // armor plates
    for (let i = 0; i < (u.armor || 0); i++) {
      ctx.beginPath();
      const a0 = Math.PI * (0.62 + i * 0.28);
      ctx.arc(x, y, r * 0.86, a0, a0 + Math.PI * 0.22);
      ctx.strokeStyle = '#3f4450';
      ctx.lineWidth = Math.max(2, r * 0.26);
      ctx.stroke();
    }
    // helmet
    ctx.beginPath();
    ctx.arc(x, y + dir * r * 0.08, r * 0.55, 0, Math.PI * 2);
    ctx.fillStyle = enemy ? '#4b4744' : '#5f6b3d';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x - r * 0.15, y + dir * r * 0.08 - r * 0.15, r * 0.18, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,.22)';
    ctx.fill();
    if (enemy) {
      if (u.habit) {
        if (dimIcon) ctx.globalAlpha *= 0.4;
        D.habitIcon(ctx, u.habit, x - r * 0.95, y - r * 0.95, r * 0.5);
      }
    } else {
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = u.color;
      ctx.lineWidth = Math.max(1.5, r * 0.14);
      D.shape(ctx, u.shape, x - r * 0.9, y + r * 0.85, r * 0.34);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  };

  // Which way a soldier faces when nothing else says: ours up the map, enemies down it.
  D.homeDir = (u) => (u.side === 'enemy' ? 2 : 5);

  // A clay soldier's labels, drawn above it with the other markings: its shape (yours) or
  // habit (enemies), top left. The flat token carries its own, so nothing is drawn for that.
  D.marker = (ctx, view, u, x, y, dimIcon) => {
    if (!Clay.sheet(u)) return;
    const s = view.size, bx = x - s * 0.44, by = y - s * 0.98;
    ctx.save();
    if (u.side === 'enemy') {
      if (!u.habit) { ctx.restore(); return; }
      if (dimIcon) ctx.globalAlpha *= 0.4;
      D.habitIcon(ctx, u.habit, bx, by, s * 0.18);
    } else {
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = u.color;
      ctx.lineWidth = Math.max(1.5, s * 0.05);
      D.shape(ctx, u.shape, bx, by, s * 0.13);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  };

  // Someone who has fallen: lying where they fell, their helmet beside their head.
  // dir: the way they face lying down (from the turn they fell in), or their usual way.
  D.fallen = (ctx, view, u, x, y, alpha, dir) => {
    const d = dir === undefined ? D.homeDir(u) : dir, s = view.size;
    if (!Clay.drawFigure(ctx, u, 'down', d, x, y, s, alpha, 0)) { D.helmet(ctx, view, x, y, u.side); return; }
    if (Clay.dropsCap && !Clay.dropsCap(u)) return;
    const away = Clay.awayOf(d), cp = Clay.CAP_REST(away);
    const gx = x + (cp.gx - away.x * 0.5) * s, gy = y + (cp.gz - away.z * 0.5) * K * s;
    Clay.drawCap(ctx, gx, gy - cp.h * CC * s, gy, s, Clay.colorOf(u), (u.armor || 0) === 0, cp.spin, alpha, (u.armor || 0) >= 3,
      Clay.capShape && Clay.capShape(u));
  };

  // Shade the hexes a soldier could shoot from a hex: darker at normal range, paler at long range.
  // Uses the real sight and high-ground rules, so walls leave a gap in the shading.
  D.range = (ctx, view, level, u, from) => {
    const w = R.WEAPONS[u.weapon];
    const bonus = R.ground(level, from).height > 0 ? R.HIGH_RANGE : 0;
    for (let r = 0; r < level.h; r++) for (let c = 0; c < level.w; c++) {
      const h = { c, r }, d = Hex.distance(h, from);
      if (d === 0 || d > w.long + bonus || R.ground(level, h).kind === 'building') continue;
      if (!R.canSee(level, from, h)) continue;
      const p = D.center(view, h);
      hexPath(ctx, p.x, p.y, view.size * 0.92);
      ctx.fillStyle = d <= w.range + bonus ? u.color + '2e' : u.color + '14';
      ctx.fill();
    }
  };

  // A small shield, for hexes where cover (sandbags or high ground) protects you.
  const miniShield = (ctx, x, y, r, color) => {
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.quadraticCurveTo(x + r * 0.9, y - r * 0.75, x + r * 0.85, y - r * 0.6);
    ctx.quadraticCurveTo(x + r * 0.8, y + r * 0.55, x, y + r);
    ctx.quadraticCurveTo(x - r * 0.8, y + r * 0.55, x - r * 0.85, y - r * 0.6);
    ctx.quadraticCurveTo(x - r * 0.9, y - r * 0.75, x, y - r);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.2, r * 0.22);
    ctx.stroke();
  };

  // Where an enemy can hit you from where it stands now, if you stood still there: darker red
  // where its chance per bullet is higher; a shield where cover would protect you from it.
  // The real rules decide every shade, so it never shows more than the dice would give.
  D.threat = (ctx, view, level, e, occupied) => {
    const you = { side: 'you', still: 2, pos: e.pos };
    const top = R.topChance(e.weapon);
    for (let r = 0; r < level.h; r++) for (let c = 0; c < level.w; c++) {
      const h = { c, r };
      if (Hex.same(h, e.pos) || !R.standable(level, h)) continue;
      const hc = R.hitChance(level, e, you, e.pos, h);
      if (!hc) continue;
      const p = D.center(view, h);
      hexPath(ctx, p.x, p.y, view.size * 0.92);
      ctx.fillStyle = 'rgba(196,82,74,' + (0.04 + 0.3 * (hc.chance / top)).toFixed(3) + ')';
      ctx.fill();
      if (hc.cover && !occupied.has(Hex.key(h))) miniShield(ctx, p.x + view.size * 0.38, p.y - view.size * 0.34, view.size * 0.2, '#7f6338');
    }
  };

  // A Breacher's reach: the hexes its shotgun can hit from where its orders end, shaded in its
  // colour by the chance per pellet there (darker nearer). The rules decide every shade.
  D.reach = (ctx, view, level, shooter, from, color) => {
    const top = R.topChance(shooter.weapon);
    for (let r = 0; r < level.h; r++) for (let c = 0; c < level.w; c++) {
      const h = { c, r };
      if (Hex.same(h, from) || !R.standable(level, h)) continue;
      const hc = R.hitChance(level, shooter, { side: 'enemy', pos: h }, from, h);
      if (!hc) continue;
      const p = D.center(view, h);
      hexPath(ctx, p.x, p.y, view.size * 0.92);
      ctx.globalAlpha = 0.08 + 0.32 * (hc.chance / top);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  };

  // A small tag beside an enemy: the selected soldier's chance per bullet against it, in that
  // soldier's colour, with a shield when cover protects the enemy and a dashed edge at long range.
  // aimed: the enemy this soldier would actually fire at, drawn filled in its colour.
  D.chanceTag = (ctx, view, x, y, hc, color, aimed) => {
    const s = view.size, h = Math.max(13, s * 0.36);
    const text = Math.round(hc.chance * 100) + '%' + (hc.damage > 1 ? ' \u00d7' + hc.damage : '');
    ctx.save();
    ctx.font = '800 ' + Math.round(h * 0.68) + 'px system-ui, sans-serif';
    const shieldW = hc.cover ? h * 0.75 : 0;
    const w = ctx.measureText(text).width + h * 0.6 + shieldW;
    const left = x + s * 0.42, top = y - s * 0.96;
    ctx.beginPath();
    ctx.roundRect(left, top, w, h, h / 2);
    ctx.fillStyle = aimed ? color : '#fff';
    ctx.fill();
    ctx.strokeStyle = aimed ? shade(color, -35) : color;
    ctx.lineWidth = Math.max(1.5, h * 0.12);
    if (hc.long) ctx.setLineDash([h * 0.22, h * 0.16]);
    ctx.stroke();
    ctx.setLineDash([]);
    if (hc.cover) miniShield(ctx, left + h * 0.5, top + h / 2, h * 0.32, aimed ? '#fff' : '#7f6338');
    ctx.fillStyle = aimed ? '#fff' : shade(color, -40);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, left + h * 0.3 + shieldW, top + h / 2 + 1);
    ctx.restore();
  };

  // A thin line from each awake rusher to the soldier it is locked on. Its path is not drawn.
  D.rushLines = (ctx, view, enemies, squad, targets) => {
    ctx.save();
    ctx.strokeStyle = 'rgba(196,82,74,.75)';
    ctx.lineWidth = Math.max(1.2, view.size * 0.045);
    ctx.setLineDash([view.size * 0.06, view.size * 0.1]);
    Object.keys(targets).forEach((id) => {
      const e = enemies.find((x) => x.id === id), u = squad.find((x) => x.id === targets[id].soldier);
      if (!e || !u) return;
      const a = D.center(view, e.pos), b = D.center(view, u.pos);
      const ang = Math.atan2(b.y - a.y, b.x - a.x), k = view.size * 0.45;
      ctx.beginPath();
      ctx.moveTo(a.x + Math.cos(ang) * k, a.y + Math.sin(ang) * k);
      ctx.lineTo(b.x - Math.cos(ang) * k, b.y - Math.sin(ang) * k);
      ctx.stroke();
    });
    ctx.restore();
  };

  // The aiming cone: wide and pale while moving, medium when steady, a thin line once settled.
  const CONE = [{ spread: 0.62, alpha: 0.16 }, { spread: 0.3, alpha: 0.24 }, { spread: 0.05, alpha: 0.5 }];
  D.cone = (ctx, view, x, y, screenAngle, state, color) => {
    const s = view.size, len = s * 1.7, c = CONE[state];
    const angle = Math.atan2(Math.sin(screenAngle) / K, Math.cos(screenAngle));
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, K);
    x = 0; y = 0;
    const g = ctx.createRadialGradient(x, y, s * 0.3, x, y, len);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = c.alpha;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, len, angle - c.spread, angle + c.spread);
    ctx.closePath();
    ctx.fill();
    if (state === 2) {
      ctx.globalAlpha = 0.7;
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.5, s * 0.06);
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(angle) * s * 0.4, y + Math.sin(angle) * s * 0.4);
      ctx.lineTo(x + Math.cos(angle) * len * 0.9, y + Math.sin(angle) * len * 0.9);
      ctx.stroke();
    }
    ctx.restore();
  };

  // A tracer streak from shooter to target. k runs 0 to 1 over its flight.
  D.tracer = (ctx, view, x1, y1, x2, y2, k, enemy) => {
    if (k <= 0 || k >= 1) return;
    const head = Math.min(1, k * 1.4), tail = Math.max(0, head - 0.45);
    ctx.save();
    ctx.strokeStyle = enemy ? 'rgba(214,92,64,.95)' : 'rgba(255,214,96,.95)';
    ctx.lineWidth = Math.max(1.5, view.size * 0.07);
    ctx.lineCap = 'round';
    ctx.globalAlpha = 1 - Math.max(0, k - 0.7) / 0.3;
    ctx.beginPath();
    ctx.moveTo(x1 + (x2 - x1) * tail, y1 + (y2 - y1) * tail);
    ctx.lineTo(x1 + (x2 - x1) * head, y1 + (y2 - y1) * head);
    ctx.stroke();
    ctx.restore();
  };

  // A hit: a quick white pop and the damage floating up.
  D.pop = (ctx, view, x, y, k, hits) => {
    if (k <= 0 || k >= 1) return;
    const s = view.size;
    ctx.save();
    ctx.globalAlpha *= 1 - k;
    ctx.beginPath();
    ctx.arc(x, y, s * (0.25 + k * 0.45), 0, Math.PI * 2);
    ctx.strokeStyle = '#fff6d8';
    ctx.lineWidth = s * 0.12 * (1 - k) + 1;
    ctx.stroke();
    ctx.fillStyle = '#7a1f17';
    ctx.font = '800 ' + Math.round(s * 0.5) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#fffaf0';
    ctx.strokeText('-' + hits, x + s * 0.35, y - s * (0.5 + k * 0.5));
    ctx.fillText('-' + hits, x + s * 0.35, y - s * (0.5 + k * 0.5));
    ctx.restore();
  };

  // Misses kick up little puffs of dust just past the target. n is how many bullets missed.
  D.dust = (ctx, view, x, y, angle, k, n, salt) => {
    if (k <= 0 || k >= 1 || n <= 0) return;
    const s = view.size;
    ctx.save();
    ctx.globalAlpha *= 0.55 * (1 - k);
    ctx.fillStyle = '#b9a372';
    for (let i = 0; i < n; i++) {
      const j = Math.sin((salt + i) * 91.7) * 0.5;
      const a = angle + j * 0.9, d = s * (0.5 + Math.abs(Math.sin((salt + i) * 13.1)) * 0.5);
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, s * (0.08 + k * 0.12), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  // A health bar under a soldier: one segment per point, armor points in a second colour.
  // lost: just-lost segments, most recent first, each {color, alpha}, drawn in the shooter's colour.
  D.pips = (ctx, view, x, y, hp, max, armorHp, lost) => {
    const s = view.size, w = s * 1.3, h = Math.max(5, s * 0.17);
    const left = x - w / 2, top = y + s * 0.38;
    ctx.save();
    ctx.fillStyle = 'rgba(40,32,20,.6)';
    ctx.fillRect(left - 1, top - 1, w + 2, h + 2);
    const seg = w / max, gap = seg > 3 ? 1 : 0;
    for (let i = 0; i < max; i++) {
      const x0 = left + i * seg + gap / 2, sw = seg - gap;
      const armor = i >= max - armorHp;
      if (i < hp && armor) {
        // Armor: bright silver, so it reads as solid and never as the dark gaps missing health leaves.
        ctx.fillStyle = '#e9eff7';
        ctx.fillRect(x0, top, sw, h);
        continue;
      }
      let fill = null;
      if (i < hp) fill = hp <= 3 ? '#e0863a' : '#7fbf5a';
      else if (lost && lost[i - hp] && lost[i - hp].alpha > 0) {
        ctx.globalAlpha = lost[i - hp].alpha;
        fill = lost[i - hp].color;
      }
      if (!fill) continue;
      ctx.fillStyle = fill;
      ctx.fillRect(x0, top, sw, h);
      ctx.globalAlpha = 1;
    }
    // The armor still left gets one steel frame and a white shine along its top, as one plate.
    const a0 = max - armorHp, a1 = Math.min(hp, max);
    if (armorHp && a1 > a0) {
      const ax = left + a0 * seg, aw = (a1 - a0) * seg;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(ax, top, aw, Math.max(1, h * 0.28));
      ctx.strokeStyle = '#3f5677';
      ctx.lineWidth = Math.max(1, h * 0.2);
      ctx.strokeRect(ax + ctx.lineWidth / 2, top + ctx.lineWidth / 2, aw - ctx.lineWidth, h - ctx.lineWidth);
    }
    ctx.restore();
  };

  // One bullet in flight: a dot in the shooter's colour with a short tail.
  // look (optional): the weapon's dot size and trail length, from SHOT_LOOK in ui.js.
  D.bullet = (ctx, view, x1, y1, x2, y2, k, color, alpha, look) => {
    if (k <= 0 || k >= 1) return;
    const dot = look ? look.dot : 0.085, trail = look ? look.trail : 0.22;
    const s = view.size, tail = Math.max(0, k - trail);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.5, s * 0.06);
    ctx.beginPath();
    ctx.moveTo(x1 + (x2 - x1) * tail, y1 + (y2 - y1) * tail);
    ctx.lineTo(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k, Math.max(1.6, s * dot), 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    ctx.stroke();
    ctx.restore();
  };

  // A sniper's streak: a thin line from the muzzle as far as the bullet has got (reach 0-1),
  // with a pale core, fading out over its life (k 0-1).
  D.streak = (ctx, view, x1, y1, x2, y2, reach, k, color, alpha) => {
    if (k <= 0 || k >= 1) return;
    const s = view.size, xe = x1 + (x2 - x1) * reach, ye = y1 + (y2 - y1) * reach;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.globalAlpha = alpha * (1 - k) * 0.9;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, s * 0.09);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(xe, ye); ctx.stroke();
    ctx.strokeStyle = '#fff6d8';
    ctx.lineWidth = Math.max(1, s * 0.03);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(xe, ye); ctx.stroke();
    ctx.restore();
  };

  // A shotgun's muzzle blast: a short, wide wedge of light in the shooter's colour that widens and fades.
  D.blast = (ctx, view, x, y, ang, spread, k, color, alpha) => {
    if (k <= 0 || k >= 1) return;
    const s = view.size, reach = s * (0.95 + 0.75 * k), half = spread * 0.75, from = s * 0.3;
    ctx.save();
    ctx.globalAlpha = alpha * Math.min(1, (1 - k) * 1.6);
    const g = ctx.createRadialGradient(x, y, from, x, y, reach);
    g.addColorStop(0, '#fff6d8');
    g.addColorStop(0.35, color);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(ang) * from, y + Math.sin(ang) * from);
    ctx.arc(x, y, reach, ang - half, ang + half);
    ctx.closePath();
    ctx.fill();
    // A few short streaks across the wedge so it reads as a spray, not a torch.
    ctx.strokeStyle = '#fff6d8';
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1, s * 0.035);
    for (let i = 0; i < 5; i++) {
      const a = ang + (i / 4 - 0.5) * half * 1.6, r1 = from + (reach - from) * (0.25 + 0.5 * k), r2 = r1 + s * 0.22;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1);
      ctx.lineTo(x + Math.cos(a) * r2, y + Math.sin(a) * r2);
      ctx.stroke();
    }
    ctx.restore();
  };

  // A small flash where a bullet hits a soldier.
  D.spark = (ctx, view, x, y, k, color, alpha) => {
    if (k <= 0 || k >= 1) return;
    const s = view.size;
    ctx.save();
    ctx.globalAlpha = alpha * (1 - k);
    ctx.beginPath();
    ctx.arc(x, y, s * (0.15 + k * 0.3), 0, Math.PI * 2);
    ctx.fillStyle = '#fff6d8';
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, s * 0.06);
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.restore();
  };

  // A bullet stopped by sandbags (or the lip of a hill): a puff of sand.
  D.sand = (ctx, view, x, y, k, alpha, salt) => {
    if (k <= 0 || k >= 1) return;
    const s = view.size;
    ctx.save();
    ctx.globalAlpha = 0.85 * alpha * (1 - k);
    ctx.fillStyle = '#d9bf86';
    for (let i = 0; i < 4; i++) {
      const a = salt * 1.7 + i * 1.6;
      const d = s * (0.06 + k * 0.28);
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d - k * s * 0.2, s * (0.07 + k * 0.08), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  // A shield: shown on a soldier when cover is protecting it from a shot.
  D.shield = (ctx, view, x, y, alpha) => {
    if (alpha <= 0) return;
    const s = view.size, r = s * 0.24;
    const cx = x - s * 0.42, cy = y - s * 0.62;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.quadraticCurveTo(cx + r * 0.95, cy - r * 0.75, cx + r * 0.85, cy - r * 0.55);
    ctx.quadraticCurveTo(cx + r * 0.8, cy + r * 0.55, cx, cy + r);
    ctx.quadraticCurveTo(cx - r * 0.8, cy + r * 0.55, cx - r * 0.85, cy - r * 0.55);
    ctx.quadraticCurveTo(cx - r * 0.95, cy - r * 0.75, cx, cy - r);
    ctx.fillStyle = '#b8945c';
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, s * 0.06);
    ctx.strokeStyle = '#fffaf0';
    ctx.stroke();
    ctx.restore();
  };

  // A ring round the soldier being followed in a replay.
  D.focusRing = (ctx, view, x, y, color) => {
    ctx.save();
    ringPath(ctx, x, y, view.size * 0.62);
    ctx.setLineDash([view.size * 0.14, view.size * 0.1]);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, view.size * 0.08);
    ctx.stroke();
    ctx.restore();
  };

  // What's left where a soldier fell: a helmet on the ground.
  D.helmet = (ctx, view, x, y, side) => {
    const s = view.size;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(x, y + s * 0.12, s * 0.3, s * 0.13, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(60,45,20,.2)';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x, y, s * 0.24, s * 0.17, -0.3, Math.PI, Math.PI * 2);
    ctx.lineTo(x + s * 0.3, y + s * 0.04);
    ctx.lineTo(x - s * 0.3, y + s * 0.04);
    ctx.closePath();
    ctx.fillStyle = side === 'enemy' ? '#4b4744' : '#5f6b3d';
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  };

  // A refused step: the hex blinks red, and the friend in the way lights up at that second.
  D.refusal = (ctx, view, flash, now) => {
    const k = (now - flash.at) / 900;
    if (k > 1) return false;
    const on = Math.sin(k * Math.PI * 5) > -0.2;
    if (flash.hex && on) {
      const p = D.center(view, flash.hex);
      hexPath(ctx, p.x, p.y, view.size * 0.95);
      ctx.fillStyle = 'rgba(205,60,50,.45)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(205,60,50,.9)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    if (flash.friendHex && on) {
      const p = D.center(view, flash.friendHex);
      ringPath(ctx, p.x, p.y, view.size * 0.62);
      ctx.strokeStyle = 'rgba(205,60,50,.95)';
      ctx.lineWidth = 3;
      ctx.stroke();
      D.badge(ctx, p.x + view.size * 0.55, p.y - view.size * 1.0, view.size * 0.24, '#c0564c', String(flash.t));
    }
    return true;
  };

  // The countdown ring during playback: the second's number with a ring that drains clockwise.
  D.countdown = (ctx, x, y, r, second, frac) => {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,253,246,.92)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, r * 0.86, -Math.PI / 2 + frac * Math.PI * 2, Math.PI * 1.5);
    ctx.strokeStyle = '#c4433b';
    ctx.lineWidth = r * 0.16;
    ctx.stroke();
    ctx.fillStyle = '#c4433b';
    ctx.font = '800 ' + Math.round(r * 1.0) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(second), x, y + r * 0.05);
    ctx.restore();
  };

  D.shade = shade;
  window.Draw = D;
})();
