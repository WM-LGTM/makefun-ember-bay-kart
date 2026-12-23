// The eight racers of Ember Bay and how each kart moves: player physics
// with drift-boost, and rival AI that follows the racing line, brakes for
// bends, dodges peel hazards and fights back with items.

import { curvatureAt, racingLineLat, TRACK_LENGTH } from './track.js';

export const RACER_DEFS = [
  { name: 'YOU', body: '#ffcf3f', accent: '#e64533', helmet: '#fff3d6', skill: 1 },
  { name: 'MIRA', body: '#37c8d9', accent: '#14586e', helmet: '#e8fbff', skill: 0.985 },
  { name: 'JUNIPER', body: '#7ed957', accent: '#2e6b34', helmet: '#f2ffe8', skill: 0.975 },
  { name: 'SOL', body: '#ff8a3d', accent: '#8a3b12', helmet: '#fff0e0', skill: 0.99 },
  { name: 'VIOLET', body: '#b388ff', accent: '#4a2a7a', helmet: '#f3eaff', skill: 0.97 },
  { name: 'BRAM', body: '#5b8cff', accent: '#1d3570', helmet: '#e6efff', skill: 0.98 },
  { name: 'POPPY', body: '#ff6fa5', accent: '#8a2450', helmet: '#ffeef5', skill: 0.965 },
  { name: 'OTTO', body: '#e8e3d9', accent: '#5c5546', helmet: '#ffffff', skill: 0.955 },
];

export const TOP_SPEED = 39; // m/s, about 140 km/h on the dash

export function createGrid() {
  // Two staggered columns behind the line; the player starts sixth so the
  // whole field is in view for the launch.
  const order = [1, 3, 2, 5, 4, 0, 6, 7];
  return order.map((defIdx, slot) => {
    const def = RACER_DEFS[defIdx];
    const row = Math.floor(slot / 2);
    return {
      ...def,
      isPlayer: defIdx === 0,
      s: -12 - row * 7,
      lat: slot % 2 === 0 ? -0.45 : 0.45,
      latVel: 0,
      speed: 0,
      steerVis: 0,
      drift: 0, driftCharge: 0,
      boostT: 0, spinT: 0, shieldT: 0, slowT: 0,
      item: null, itemT: 0,
      finished: false, finishTime: 0,
      personality: (defIdx * 37 % 10) / 10 - 0.5,
      wobble: defIdx * 1.7,
    };
  });
}

export function lapOf(kart) {
  return Math.max(1, Math.min(3, Math.floor(kart.s / TRACK_LENGTH) + 1));
}

function applyCommon(kart, dt, raceTime) {
  if (kart.spinT > 0) {
    kart.spinT -= dt;
    kart.speed = Math.max(0, kart.speed - 26 * dt);
  }
  if (kart.boostT > 0) kart.boostT -= dt;
  if (kart.shieldT > 0) kart.shieldT -= dt;
  if (kart.slowT > 0) kart.slowT -= dt;
  const offroad = Math.abs(kart.lat) > 1.02;
  if (offroad && kart.boostT <= 0) kart.speed = Math.max(0, kart.speed - 14 * dt);
  kart.lat = Math.max(-1.45, Math.min(1.45, kart.lat));
  kart.s += kart.speed * dt;
  if (!kart.finished && kart.s >= TRACK_LENGTH * 3) {
    kart.finished = true;
    kart.finishTime = raceTime;
  }
}

export function updatePlayer(kart, input, dt, raceTime, events) {
  const boosting = kart.boostT > 0;
  const top = TOP_SPEED * (boosting ? 1.38 : 1) * (kart.slowT > 0 ? 0.55 : 1);
  if (input.throttle && kart.spinT <= 0) {
    kart.speed += (boosting ? 22 : 15) * dt * (1 - kart.speed / (top * 1.25));
  } else if (input.brake) {
    kart.speed = Math.max(0, kart.speed - 30 * dt);
  } else {
    kart.speed = Math.max(0, kart.speed - 4.5 * dt);
  }
  if (kart.speed > top) kart.speed = Math.max(top, kart.speed - 18 * dt);

  const steer = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  kart.steerVis += (steer - kart.steerVis) * Math.min(1, dt * 10);
  const grip = kart.speed < 2 ? 0 : Math.min(1, kart.speed / 14);
  // Centrifugal push: fast bends throw the kart wide unless you steer in.
  const push = -curvatureAt(kart.s + 6) * kart.speed * kart.speed * 0.011;
  kart.latVel += (steer * 3.4 * grip + push) * dt;
  kart.latVel *= Math.pow(0.0018, dt); // lateral damping
  kart.lat += kart.latVel * dt;

  // Drift: hold Shift while steering at speed to charge a mini-boost.
  const wantDrift = input.drift && steer !== 0 && kart.speed > 17 && kart.spinT <= 0;
  if (wantDrift) {
    if (kart.drift === 0) kart.drift = steer;
    kart.driftCharge = Math.min(1.6, kart.driftCharge + dt);
    kart.latVel += kart.drift * 0.55 * dt;
    if (kart.driftCharge > 0.45 && Math.random() < dt * 22) events.push({ type: 'spark', kart });
  } else {
    if (kart.drift !== 0 && kart.driftCharge >= 0.7) {
      kart.boostT = Math.max(kart.boostT, kart.driftCharge >= 1.3 ? 1.5 : 0.85);
      events.push({ type: 'driftboost', kart });
    }
    kart.drift = 0;
    kart.driftCharge = 0;
  }
  applyCommon(kart, dt, raceTime);
}

export function updateAI(kart, dt, raceTime, playerS, hazards, events) {
  const aheadCurve = Math.abs(curvatureAt(kart.s + 34)) + Math.abs(curvatureAt(kart.s + 16)) * 0.7;
  let target = TOP_SPEED * kart.skill * (1 - Math.min(0.34, aheadCurve * 12));
  // Gentle rubber-banding keeps the pack honest but beatable.
  const gap = kart.s - playerS;
  if (gap < -90) target *= 1.045;
  if (gap > 110) target *= 0.955;
  if (kart.boostT > 0) target *= 1.34;
  if (kart.slowT > 0) target *= 0.55;
  if (kart.spinT > 0) target = 0;
  const accel = kart.speed < target ? 13.5 : 26;
  kart.speed += Math.max(-accel * dt, Math.min(accel * dt, target - kart.speed));

  let wantLat = racingLineLat(kart.s) + kart.personality * 0.35
    + Math.sin(raceTime * 0.35 + kart.wobble) * 0.08;
  for (const h of hazards) {
    const ds = h.s - kart.s;
    if (ds > 4 && ds < 26 && Math.abs(h.lat - kart.lat) < 0.4) {
      wantLat = h.lat + (kart.lat >= h.lat ? 0.75 : -0.75);
    }
  }
  const latRate = Math.max(-1.15, Math.min(1.15, (wantLat - kart.lat) * 1.6));
  kart.steerVis += (latRate - kart.steerVis) * Math.min(1, dt * 6);
  kart.lat += latRate * dt * Math.min(1, kart.speed / 16);
  kart.drift = Math.abs(curvatureAt(kart.s + 10)) > 0.011 && kart.speed > 24
    ? Math.sign(-curvatureAt(kart.s + 10)) : 0;
  if (kart.drift !== 0 && Math.random() < dt * 10) events.push({ type: 'spark', kart });
  applyCommon(kart, dt, raceTime);
}

// Soft kart-to-kart contact: shoulders, not demolition. Speed changes are
// scaled by dt so a long side-by-side rub scrubs pace, never stops a kart.
export function collideKarts(karts, dt = 1 / 60) {
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      const ds = a.s - b.s, dl = a.lat - b.lat;
      if (Math.abs(ds) < 3.1 && Math.abs(dl) < 0.34) {
        const push = (0.34 - Math.abs(dl)) * 0.5 * (dl >= 0 ? 1 : -1);
        a.lat += push; b.lat -= push;
        const slower = a.speed < b.speed ? a : b;
        const faster = slower === a ? b : a;
        if (Math.abs(a.speed - b.speed) > 6) slower.speed += 9 * dt;
        faster.speed = Math.max(0, faster.speed - 5 * dt);
      }
    }
  }
}

export function standings(karts) {
  return [...karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.s - a.s;
  });
}
