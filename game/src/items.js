// Item boxes, the four Ember Bay items and the hazards they leave behind.
// Trailing racers draw stronger items, so a race is never settled early.

import { ITEM_ROWS, TRACK_LENGTH, wrapS } from './track.js';

export const ITEM_DEFS = {
  tailwind: { name: 'Comet Tailwind', icon: '☄', color: '#ffb03a', blurb: 'A long comet boost' },
  shield: { name: 'Bubble Shield', icon: '◎', color: '#6fd3ff', blurb: 'Blocks one hit' },
  peel: { name: 'Starfruit Peel', icon: '✦', color: '#ffe14d', blurb: 'Dropped behind you' },
  rocket: { name: 'Lantern Rocket', icon: '➤', color: '#ff6f61', blurb: 'Homes on the kart ahead' },
};

export function createItemBoxes() {
  const boxes = [];
  for (const frac of ITEM_ROWS) {
    for (const lat of [-0.55, 0, 0.55]) {
      boxes.push({ s: frac * TRACK_LENGTH, lat, takenT: 0 });
    }
  }
  return boxes;
}

// place is 1..8; the further back you are, the better the draw.
export function rollItem(place) {
  const r = Math.random();
  if (place <= 2) return r < 0.42 ? 'peel' : r < 0.78 ? 'shield' : 'tailwind';
  if (place <= 5) return r < 0.34 ? 'tailwind' : r < 0.58 ? 'rocket' : r < 0.82 ? 'shield' : 'peel';
  return r < 0.48 ? 'tailwind' : r < 0.82 ? 'rocket' : 'shield';
}

export function useItem(kart, state, events) {
  const item = kart.item;
  if (!item || kart.spinT > 0) return;
  kart.item = null;
  if (item === 'tailwind') {
    kart.boostT = Math.max(kart.boostT, kart.isPlayer ? 2.4 : 1.9);
    events.push({ type: 'boost', kart });
  } else if (item === 'shield') {
    kart.shieldT = 9;
    events.push({ type: 'shield', kart });
  } else if (item === 'peel') {
    state.hazards.push({ s: kart.s - 4, lat: kart.lat, born: state.time });
    events.push({ type: 'peel', kart });
  } else if (item === 'rocket') {
    const ahead = state.karts
      .filter((k) => k !== kart && !k.finished && k.s > kart.s + 2)
      .sort((a, b) => a.s - b.s)[0];
    state.rockets.push({
      s: kart.s + 3, lat: kart.lat, speed: kart.speed + 26,
      target: ahead || null, owner: kart, life: 6,
    });
    events.push({ type: 'rocket', kart });
  }
}

function hitKart(victim, events, kind) {
  if (victim.shieldT > 0) {
    victim.shieldT = 0;
    events.push({ type: 'blocked', kart: victim });
    return;
  }
  if (victim.spinT > 0) return;
  victim.spinT = 1.15; // spin exactly once, then drive on
  victim.boostT = 0;
  events.push({ type: kind, kart: victim });
}

export function updateItems(state, dt, events) {
  for (const box of state.boxes) {
    if (box.takenT > 0) box.takenT -= dt;
  }
  for (const kart of state.karts) {
    if (kart.item || kart.finished) continue;
    for (const box of state.boxes) {
      if (box.takenT > 0) continue;
      const ds = Math.abs(wrapS(kart.s) - box.s);
      const wrapped = Math.min(ds, TRACK_LENGTH - ds);
      if (wrapped < 2.6 && Math.abs(kart.lat - box.lat) < 0.34) {
        box.takenT = 6;
        const place = state.karts.filter((k) => k.s > kart.s).length + 1;
        kart.item = rollItem(place);
        kart.itemT = state.time;
        events.push({ type: 'pickup', kart });
        break;
      }
    }
  }
  // Rival item brains: boost on straights, shield when threatened, drop
  // peels in the racing line, fire rockets at whoever is just ahead.
  for (const kart of state.karts) {
    if (kart.isPlayer || !kart.item || kart.finished) continue;
    if (state.time - kart.itemT < 0.8 + (kart.wobble % 1)) continue;
    const gapAhead = Math.min(...state.karts.filter((k) => k !== kart && k.s > kart.s).map((k) => k.s - kart.s), 999);
    if (kart.item === 'rocket' && gapAhead > 70) continue;
    if (Math.random() < dt * 0.55) useItem(kart, state, events);
  }
  // Peel hazards.
  state.hazards = state.hazards.filter((h) => state.time - h.born < 40);
  for (const h of [...state.hazards]) {
    for (const kart of state.karts) {
      if (Math.abs(kart.s - h.s) < 2.2 && Math.abs(kart.lat - h.lat) < 0.3 && kart.speed > 6) {
        hitKart(kart, events, 'peelhit');
        state.hazards.splice(state.hazards.indexOf(h), 1);
        break;
      }
    }
  }
  // Lantern rockets chase their target's lane.
  for (const r of [...state.rockets]) {
    r.life -= dt;
    if (r.target && !r.target.finished) {
      r.lat += Math.max(-2.4 * dt, Math.min(2.4 * dt, (r.target.lat - r.lat) * 3 * dt));
      r.speed = Math.max(r.speed, r.target.speed + 17);
    }
    r.s += r.speed * dt;
    let dead = r.life <= 0;
    for (const kart of state.karts) {
      if (kart === r.owner || kart.finished) continue;
      if (Math.abs(kart.s - r.s) < 2.6 && Math.abs(kart.lat - r.lat) < 0.36) {
        hitKart(kart, events, 'rockethit');
        dead = true;
        break;
      }
    }
    if (dead) state.rockets.splice(state.rockets.indexOf(r), 1);
  }
}
