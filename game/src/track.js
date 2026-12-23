// Ember Bay circuit: a closed coastal loop built from a Catmull-Rom spline.
// Karts race in (s, lat) space — s is metres along the centreline, lat is
// -1..1 across the tarmac — and the renderer projects that back to the world.

export const HALF_WIDTH = 7.5; // metres from centreline to kerb
export const TOTAL_LAPS = 3;

// Control points of the bay loop: a fast harbour straight, a lantern
// hairpin, a cliff S-bend and a sweeping beach curve back to the line.
const CONTROL = [
  [0, -190], [95, -185], [165, -140], [185, -70], [150, -5],
  [175, 60], [140, 125], [70, 150], [15, 110], [-35, 140],
  [-105, 155], [-165, 110], [-150, 40], [-185, -25], [-160, -105],
  [-95, -150], [-45, -175],
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function buildTrack() {
  const pts = [];
  const n = CONTROL.length;
  const per = 48;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < per; j++) pts.push(catmull(p0, p1, p2, p3, j / per));
  }
  const cum = [0];
  for (let i = 1; i <= pts.length; i++) {
    const a = pts[i - 1], b = pts[i % pts.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = cum[cum.length - 1];
  // Signed curvature per sample, smoothed, for centrifugal push and AI pace.
  const curve = pts.map((_, i) => {
    const a = pts[(i - 6 + pts.length) % pts.length];
    const b = pts[i];
    const c = pts[(i + 6) % pts.length];
    const v1 = [b[0] - a[0], b[1] - a[1]], v2 = [c[0] - b[0], c[1] - b[1]];
    const cross = v1[0] * v2[1] - v1[1] * v2[0];
    const dot = v1[0] * v2[0] + v1[1] * v2[1];
    return Math.atan2(cross, dot) / Math.max(1, Math.hypot(...v1));
  });
  return { pts, cum, length, curve };
}

export const TRACK = buildTrack();
export const TRACK_LENGTH = TRACK.length;

export function wrapS(s) {
  const L = TRACK_LENGTH;
  return ((s % L) + L) % L;
}

function sampleAt(s) {
  const { pts, cum } = TRACK;
  const w = wrapS(s);
  let lo = 0, hi = cum.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= w) lo = mid; else hi = mid;
  }
  const segLen = Math.max(0.0001, cum[lo + 1] - cum[lo]);
  const t = (w - cum[lo]) / segLen;
  const a = pts[lo % pts.length], b = pts[(lo + 1) % pts.length];
  return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, idx: lo % pts.length };
}

// World position + heading frame at distance s, offset lat (-1..1 on tarmac).
export function frameAt(s, lat = 0) {
  const p = sampleAt(s);
  const ahead = sampleAt(s + 4);
  const behind = sampleAt(s - 4);
  let fx = ahead.x - behind.x, fy = ahead.y - behind.y;
  const m = Math.hypot(fx, fy) || 1;
  fx /= m; fy /= m;
  const rx = -fy, ry = fx; // right-hand normal
  return {
    x: p.x + rx * lat * HALF_WIDTH,
    y: p.y + ry * lat * HALF_WIDTH,
    fx, fy, rx, ry,
    heading: Math.atan2(fy, fx),
  };
}

export function curvatureAt(s) {
  const { curve, cum } = TRACK;
  const idx = sampleAt(s).idx;
  return curve[idx % curve.length];
}

// The fast line: swing wide before a bend, clip the inside at the apex.
export function racingLineLat(s) {
  const c = curvatureAt(s + 26) * 900 + curvatureAt(s + 8) * 500;
  return Math.max(-0.72, Math.min(0.72, -c));
}

// Item-box rows and boost pads, placed by fraction of a lap.
export const ITEM_ROWS = [0.10, 0.27, 0.44, 0.61, 0.78, 0.93];
export const BOOST_PADS = [
  { at: 0.185, lat: 0.45 }, { at: 0.52, lat: -0.45 },
  { at: 0.70, lat: 0.4 }, { at: 0.985, lat: 0 },
];

// Deterministic scenery so every render of the bay agrees with itself.
export function scenery() {
  const out = [];
  let seed = 1234567;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let s = 6; s < TRACK_LENGTH; s += 11 + rnd() * 9) {
    const side = rnd() < 0.5 ? -1 : 1;
    const roll = rnd();
    out.push({
      s, lat: side * (1.55 + rnd() * 1.5),
      kind: roll < 0.42 ? 'palm' : roll < 0.72 ? 'lantern' : roll < 0.9 ? 'rock' : 'sign',
      scale: 0.85 + rnd() * 0.6, flip: rnd() < 0.5 ? -1 : 1,
    });
    if (rnd() < 0.55) {
      out.push({ s: s + 5, lat: -side * (1.5 + rnd() * 1.2), kind: 'lantern', scale: 1, flip: side });
    }
  }
  out.push({ s: TRACK_LENGTH * 0.335, lat: 3.4, kind: 'lighthouse', scale: 1, flip: 1 });
  out.push({ s: TRACK_LENGTH * 0.02, lat: -2.6, kind: 'grandstand', scale: 1, flip: 1 });
  return out;
}
