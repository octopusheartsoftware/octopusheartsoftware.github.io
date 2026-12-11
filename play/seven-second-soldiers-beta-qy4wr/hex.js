// Hex maths for 7 Second Soldiers.
// The map uses upright ("pointy-top") hexes in rows; odd rows are shifted half a hex to the right.
// A hex is written {c, r}: column and row, both starting at 0.
(function (root) {
  const Hex = {};
  const SQRT3 = Math.sqrt(3);

  Hex.key = (h) => h.c + ',' + h.r;
  Hex.same = (a, b) => !!a && !!b && a.c === b.c && a.r === b.r;

  // The six neighbours, clockwise from the right.
  Hex.neighbors = (h) => {
    const { c, r } = h;
    if (r % 2 === 0) {
      return [{ c: c + 1, r }, { c, r: r + 1 }, { c: c - 1, r: r + 1 }, { c: c - 1, r }, { c: c - 1, r: r - 1 }, { c, r: r - 1 }];
    }
    return [{ c: c + 1, r }, { c: c + 1, r: r + 1 }, { c, r: r + 1 }, { c: c - 1, r }, { c, r: r - 1 }, { c: c + 1, r: r - 1 }];
  };

  Hex.isNeighbor = (a, b) => Hex.neighbors(a).some((n) => Hex.same(n, b));

  Hex.toCube = (h) => {
    const x = h.c - (h.r - (h.r & 1)) / 2;
    const z = h.r;
    return { x, y: -x - z, z };
  };

  Hex.fromCube = (q) => ({ c: q.x + (q.z - (q.z & 1)) / 2, r: q.z });

  Hex.distance = (a, b) => {
    const p = Hex.toCube(a), q = Hex.toCube(b);
    return Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y), Math.abs(p.z - q.z));
  };

  // Centre of a hex in pixels, for hexes of the given size (centre to corner).
  Hex.toPixel = (h, size) => ({
    x: size * SQRT3 * (h.c + 0.5 * (h.r & 1)),
    y: size * 1.5 * h.r,
  });

  Hex.cubeRound = (fx, fy, fz) => {
    let x = Math.round(fx), y = Math.round(fy), z = Math.round(fz);
    const dx = Math.abs(x - fx), dy = Math.abs(y - fy), dz = Math.abs(z - fz);
    if (dx > dy && dx > dz) x = -y - z;
    else if (dy > dz) y = -x - z;
    else z = -x - y;
    return { x, y, z };
  };

  // The hex under a pixel point (same origin as toPixel).
  Hex.fromPixel = (px, py, size) => {
    const q = (SQRT3 / 3 * px - py / 3) / size;
    const r = (2 / 3 * py) / size;
    return Hex.fromCube(Hex.cubeRound(q, -q - r, r));
  };

  // Corners of a hex around (0,0), for drawing.
  Hex.corners = (size) => {
    const out = [];
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 180 * (60 * i - 30);
      out.push({ x: size * Math.cos(a), y: size * Math.sin(a) });
    }
    return out;
  };

  // The hexes a straight line from a to b passes through, centre to centre, both ends included.
  // A line running exactly along a border could go either way; the nudge (+1 or -1) picks a side.
  // Pass both nudges and compare to treat border cases fairly.
  Hex.line = (a, b, nudge) => {
    const n = Hex.distance(a, b);
    const p = Hex.toCube(a), q = Hex.toCube(b);
    const e = (nudge || 1) * 1e-6;
    const out = [];
    for (let i = 0; i <= n; i++) {
      const t = n === 0 ? 0 : i / n;
      const x = p.x + (q.x - p.x) * t + e, y = p.y + (q.y - p.y) * t + e, z = p.z + (q.z - p.z) * t - 2 * e;
      out.push(Hex.fromCube(Hex.cubeRound(x, y, z)));
    }
    return out;
  };

  Hex.SQRT3 = SQRT3;

  if (typeof module !== 'undefined' && module.exports) module.exports = Hex;
  else root.Hex = Hex;
})(this);
