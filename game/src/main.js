// Ember Bay Kart — race director. Owns the state machine (title, countdown,
// racing, finished), the fixed-step simulation, item events, particles and
// the deterministic ?shot= scenes used for the entry screenshots.

import { BOOST_PADS, scenery, TRACK_LENGTH, wrapS } from './track.js';
import { collideKarts, createGrid, lapOf, standings, updateAI, updatePlayer } from './racers.js';
import { createItemBoxes, updateItems, useItem } from './items.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import {
  drawCountdown, drawHUD, drawPaused, drawResults, drawTitle, drawWorld,
  H, makeCamera, W,
} from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const audio = createAudio();
const params = new URLSearchParams(location.search);
const shot = params.get('shot');

const state = {
  mode: 'title', // title | countdown | racing | finished
  paused: false,
  time: 0,
  raceTime: 0,
  countdownT: 0,
  karts: [],
  player: null,
  boxes: [],
  hazards: [],
  rockets: [],
  particles: [],
  scenery: scenery(),
  banner: '',
  bannerUntil: 0,
  bestLap: 0,
  lapStart: 0,
  lastLap: 1,
  lastPlace: 6,
};

function banner(text, seconds = 2.2) {
  state.banner = text;
  state.bannerUntil = state.time + seconds;
}

function resetRace() {
  state.karts = createGrid();
  state.player = state.karts.find((k) => k.isPlayer);
  state.boxes = createItemBoxes();
  state.hazards = [];
  state.rockets = [];
  state.particles = [];
  state.raceTime = 0;
  state.bestLap = 0;
  state.lapStart = 0;
  state.lastLap = 1;
  state.lastPlace = 6;
  state.banner = '';
}

function startCountdown() {
  resetRace();
  state.mode = 'countdown';
  state.countdownT = 3.6;
  state.paused = false;
  audio.unlock();
}

const input = createInput(canvas, {
  isRacing: () => state.mode === 'racing',
  onItem() {
    if (state.mode === 'racing' && !state.paused) {
      const events = [];
      useItem(state.player, state, events);
      handleEvents(events);
    }
  },
  onConfirm() {
    audio.unlock();
    if (state.mode === 'title' || state.mode === 'finished') startCountdown();
  },
  onPause() {
    if (state.mode === 'racing') state.paused = !state.paused;
  },
  onRestart() {
    if (state.mode !== 'title') startCountdown();
  },
  onMute() { audio.toggleMute(); },
});

function spawnParticles(kart, color, count, spread = 0.3, size = 0.09) {
  for (let i = 0; i < count; i++) {
    state.particles.push({
      s: kart.s - 1.4 + (Math.random() - 0.5) * 1.6,
      lat: kart.lat + (Math.random() - 0.5) * spread,
      z: 0.25 + Math.random() * 0.8,
      vz: 1 + Math.random() * 2.4,
      vs: -3 - Math.random() * 5,
      life: 0.55 + Math.random() * 0.5,
      color, size,
    });
  }
}

function handleEvents(events) {
  for (const e of events) {
    const kart = e.kart;
    if (e.type === 'spark') {
      spawnParticles(kart, kart.isPlayer && kart.driftCharge >= 0.7 ? '#ffb03a' : '#6fd3ff', 2, 0.5, 0.07);
    } else if (e.type === 'pickup' && kart.isPlayer) {
      audio.pickup();
      spawnParticles(kart, '#ffe14d', 12, 0.7, 0.1);
    } else if (e.type === 'boost' || e.type === 'driftboost') {
      if (kart.isPlayer) audio.boost();
      spawnParticles(kart, '#ff9a3d', 14, 0.45, 0.12);
    } else if (e.type === 'shield' && kart.isPlayer) {
      audio.shield();
    } else if (e.type === 'peelhit' || e.type === 'rockethit') {
      spawnParticles(kart, '#ffe14d', 18, 0.8, 0.11);
      if (kart.isPlayer) { audio.spin(); banner('SPUN OUT!', 1.4); }
      else if (Math.abs(kart.s - state.player.s) < 60) audio.thud();
    } else if (e.type === 'blocked') {
      spawnParticles(kart, '#6fd3ff', 14, 0.8, 0.1);
      if (kart.isPlayer) banner('SHIELD BLOCKED IT!', 1.5);
    } else if (e.type === 'rocket' && kart.isPlayer) {
      audio.boost();
    }
  }
}

function checkBoostPads(kart, events) {
  const lapS = wrapS(kart.s);
  for (const pad of BOOST_PADS) {
    const ps = pad.at * TRACK_LENGTH;
    const ds = Math.abs(lapS - ps);
    if (Math.min(ds, TRACK_LENGTH - ds) < 3 && Math.abs(kart.lat - pad.lat) < 0.42
      && kart.boostT < 0.4 && kart.speed > 8) {
      kart.boostT = 1.15;
      events.push({ type: 'boost', kart });
    }
  }
}

function step(dt) {
  state.time += dt;
  const events = [];
  if (state.mode === 'countdown') {
    const before = Math.ceil(state.countdownT - 0.6);
    state.countdownT -= dt;
    const after = Math.ceil(state.countdownT - 0.6);
    if (after !== before && after >= 0) audio.beep(after === 0);
    if (state.countdownT <= 0) {
      state.mode = 'racing';
      banner('GO!', 1.1);
    }
    return;
  }
  if (state.mode !== 'racing' && state.mode !== 'finished') return;
  if (state.paused) return;
  state.raceTime += dt;

  const steer = input.mouseSteer();
  const playerInput = {
    ...input,
    left: input.left || steer < -0.25,
    right: input.right || steer > 0.25,
  };
  if (!state.player.finished) updatePlayer(state.player, playerInput, dt, state.raceTime, events);
  else updateAI(state.player, dt, state.raceTime, state.player.s, state.hazards, events);
  for (const kart of state.karts) {
    if (!kart.isPlayer) updateAI(kart, dt, state.raceTime, state.player.s, state.hazards, events);
    checkBoostPads(kart, events);
  }
  collideKarts(state.karts, dt);
  updateItems(state, dt, events);
  handleEvents(events);

  // Lap and position announcements for the player.
  const lap = lapOf(state.player);
  if (lap !== state.lastLap) {
    const lapTime = state.raceTime - state.lapStart;
    if (!state.bestLap || lapTime < state.bestLap) state.bestLap = lapTime;
    state.lapStart = state.raceTime;
    state.lastLap = lap;
    audio.lap();
    banner(lap === 3 ? 'FINAL LAP!' : `LAP ${lap}`, 2.2);
  }
  const place = standings(state.karts).indexOf(state.player) + 1;
  if (place === 1 && state.lastPlace !== 1 && state.raceTime > 4 && !state.player.finished) {
    banner('YOU LEAD THE RACE!', 1.8);
  }
  state.lastPlace = place;

  if (state.player.finished && state.mode === 'racing') {
    state.mode = 'finished';
    audio.fanfare();
    for (let i = 0; i < 90; i++) {
      state.particles.push({
        s: state.player.s + Math.random() * 26 - 4,
        lat: (Math.random() - 0.5) * 2.4,
        z: 2 + Math.random() * 5,
        vz: -0.6 - Math.random(),
        vs: (Math.random() - 0.5) * 4,
        life: 1.6 + Math.random() * 1.6,
        color: ['#ffe14d', '#ff6fa5', '#6fd3ff', '#7ed957', '#ffb03a'][i % 5],
        size: 0.13,
      });
    }
  }
  // Particles drift and fade.
  for (const pt of state.particles) {
    pt.life -= dt;
    pt.s += (pt.vs || 0) * dt;
    pt.z = Math.max(0.05, pt.z + (pt.vz || 0) * dt);
    if (pt.vz) pt.vz -= 3.2 * dt;
  }
  state.particles = state.particles.filter((pt) => pt.life > 0);
  audio.engine(
    Math.min(1, state.player.speed / 52),
    state.player.boostT > 0,
    state.mode === 'racing',
  );
}

function render() {
  const offroadShake = state.player && Math.abs(state.player.lat) > 1.02
    && state.player.speed > 10 && state.mode === 'racing' ? 5 : 0;
  const cam = makeCamera(state.player, offroadShake);
  drawWorld(ctx, state, cam);
  if (state.mode === 'title') {
    drawTitle(ctx, state);
  } else {
    drawHUD(ctx, state);
    if (state.mode === 'countdown') {
      const n = Math.ceil(state.countdownT - 0.6);
      drawCountdown(ctx, n > 0 ? String(n) : 'GO!');
    }
    if (state.mode === 'finished') drawResults(ctx, state);
    if (state.paused) drawPaused(ctx);
  }
}

// Deterministic scenes for the entry screenshots: real game state, posed
// at the moments that show the grid, items, drift boost and the finish.
function setupShot(name) {
  resetRace();
  state.time = 42;
  const p = state.player;
  const place = (kart, s, lat, speed) => { kart.s = s; kart.lat = lat; kart.speed = speed; };
  if (name === 'grid') {
    state.mode = 'countdown';
    state.countdownT = 2.6;
    state.raceTime = 0;
  } else if (name === 'race') {
    state.mode = 'racing';
    state.raceTime = 74.4;
    state.bestLap = 36.8;
    const base = TRACK_LENGTH * 1.10 - 15; // item-box row just ahead
    place(p, base, -0.18, 34);
    p.item = 'rocket';
    const spots = [[26, 0.4], [15, -0.5], [7, 0.55], [-6, -0.62], [-14, 0.3], [-24, -0.3], [-36, 0.5]];
    state.karts.filter((k) => !k.isPlayer).forEach((k, i) => place(k, base + spots[i][0], spots[i][1], 33));
    state.karts[1].shieldT = 5;
    state.hazards.push({ s: base + 34, lat: 0.1, born: 40 });
    banner('LAP 2', 99);
  } else if (name === 'boost') {
    state.mode = 'racing';
    state.raceTime = 118.2;
    state.bestLap = 35.9;
    const base = TRACK_LENGTH * 2.52;
    place(p, base, 0.32, 47);
    p.boostT = 1.6;
    p.drift = 1;
    p.driftCharge = 1.05;
    p.steerVis = 0.8;
    p.item = 'tailwind';
    const spots = [[12, -0.45], [4, 0.62], [-8, -0.35], [-17, 0.45], [-28, -0.55], [-40, 0.2], [-55, -0.2]];
    state.karts.filter((k) => !k.isPlayer).forEach((k, i) => place(k, base + spots[i][0], spots[i][1], 36));
    state.rockets.push({ s: base + 9, lat: -0.2, speed: 52, target: state.karts[1], owner: p, life: 5 });
    for (let i = 0; i < 26; i++) {
      state.particles.push({
        s: base - 1 - Math.random() * 3, lat: p.lat + (Math.random() - 0.5) * 0.7,
        z: 0.2 + Math.random() * 0.9, vz: 0, vs: 0, life: 1,
        color: i % 2 ? '#ffb03a' : '#6fd3ff', size: 0.09,
      });
    }
    banner('FINAL LAP!', 99);
  } else if (name === 'finish') {
    state.mode = 'finished';
    state.raceTime = 109.6;
    state.bestLap = 35.4;
    const line = TRACK_LENGTH * 3;
    place(p, line + 16, 0, 30);
    p.finished = true;
    p.finishTime = 109.6;
    const gaps = [-9, -18, -27, -39, -52, -68, -84];
    state.karts.filter((k) => !k.isPlayer).forEach((k, i) => {
      place(k, line + gaps[i], [-0.4, 0.45, -0.55, 0.3, -0.3, 0.55, -0.45][i], 31);
      if (i < 2) { k.finished = true; k.finishTime = 110.4 + i * 0.9; }
    });
    for (let i = 0; i < 70; i++) {
      state.particles.push({
        s: line + Math.random() * 30 - 2, lat: (Math.random() - 0.5) * 2.6,
        z: 1.5 + Math.random() * 5, vz: 0, vs: 0, life: 2,
        color: ['#ffe14d', '#ff6fa5', '#6fd3ff', '#7ed957', '#ffb03a'][i % 5], size: 0.13,
      });
    }
  } else {
    state.mode = 'title';
  }
}

resetRace();
if (shot) setupShot(shot);

let last = performance.now();
let acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (shot) {
    render();
    return; // posed scene: one still frame, exactly as screenshotted
  }
  if (state.mode === 'title') state.time += dt;
  acc += dt;
  const stepDt = 1 / 120;
  while (acc >= stepDt) {
    step(stepDt);
    acc -= stepDt;
  }
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
