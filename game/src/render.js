// Chase-camera renderer: projects the (s, lat) track into a sunset bay,
// draws karts, item boxes, lanterns and palms far-to-near, then the HUD
// (lap counter, position, item slot, minimap, speedometer) on top.

import { BOOST_PADS, frameAt, TRACK, TRACK_LENGTH, wrapS } from './track.js';
import { ITEM_DEFS } from './items.js';
import { lapOf, standings, TOP_SPEED } from './racers.js';

export const W = 1280, H = 720;
const HORIZON = 300;

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) * f);
  const g = Math.min(255, ((n >> 8) & 255) * f);
  const b = Math.min(255, (n & 255) * f);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function makeCamera(player, shake) {
  const back = frameAt(player.s - 10.5, player.lat * 0.62);
  const look = frameAt(player.s + 26, player.lat * 0.35);
  let fx = look.x - back.x, fy = look.y - back.y;
  const m = Math.hypot(fx, fy) || 1;
  fx /= m; fy /= m;
  return {
    x: back.x, y: back.y, fx, fy, rx: -fy, ry: fx,
    height: 4.6, focal: 620, heading: Math.atan2(fy, fx),
    shakeX: shake ? (Math.random() - 0.5) * shake : 0,
    shakeY: shake ? (Math.random() - 0.5) * shake : 0,
  };
}

function project(cam, wx, wy, wz = 0) {
  const dx = wx - cam.x, dy = wy - cam.y;
  const cz = dx * cam.fx + dy * cam.fy;
  if (cz < 1.2) return null;
  const cx = dx * cam.rx + dy * cam.ry;
  const scale = cam.focal / cz;
  return {
    x: W / 2 + cx * scale + cam.shakeX,
    y: HORIZON + (cam.height - wz) * scale + cam.shakeY,
    scale, cz,
  };
}

function projectSL(cam, s, lat, wz = 0) {
  const f = frameAt(s, lat);
  return project(cam, f.x, f.y, wz);
}

function quad(ctx, a, b, c, d, fill) {
  if (!a || !b || !c || !d) return;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
  ctx.closePath(); ctx.fill();
}

function drawSky(ctx, cam, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, HORIZON + 60);
  grad.addColorStop(0, '#2c1a5e');
  grad.addColorStop(0.45, '#7a2e6d');
  grad.addColorStop(0.75, '#e2603f');
  grad.addColorStop(1, '#ffb35c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, HORIZON + 60);
  // Sun low over the bay, drifting with heading for parallax.
  const sunX = W / 2 - Math.sin(cam.heading) * 260;
  const sun = ctx.createRadialGradient(sunX, HORIZON - 46, 8, sunX, HORIZON - 46, 150);
  sun.addColorStop(0, 'rgba(255,236,170,0.95)');
  sun.addColorStop(0.25, 'rgba(255,190,90,0.75)');
  sun.addColorStop(1, 'rgba(255,150,70,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(sunX - 160, HORIZON - 210, 320, 320);
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath(); ctx.arc(sunX, HORIZON - 46, 40, 0, Math.PI * 2); ctx.fill();
  // Clouds and headland silhouettes.
  ctx.fillStyle = 'rgba(255,190,160,0.35)';
  for (let i = 0; i < 7; i++) {
    const cx = ((i * 263 - cam.heading * 140) % (W + 320) + W + 320) % (W + 320) - 160;
    const cy = 46 + (i % 3) * 44;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 92, 15, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 52, cy + 8, 66, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#43235c';
  ctx.beginPath();
  ctx.moveTo(0, HORIZON + 4);
  for (let x = 0; x <= W; x += 64) {
    const y = HORIZON - 26 - 46 * Math.abs(Math.sin(x * 0.004 + cam.heading * 2.2))
      - 22 * Math.sin(x * 0.011 + cam.heading * 4);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W, HORIZON + 4);
  ctx.closePath(); ctx.fill();
  // Sea glitter at the horizon.
  ctx.fillStyle = '#8a4a72';
  ctx.fillRect(0, HORIZON, W, 10);
  ctx.fillStyle = 'rgba(255,210,140,0.8)';
  for (let i = 0; i < 46; i++) {
    const x = (i * 173 + Math.floor(time * 24) * (i % 5 + 1)) % W;
    ctx.fillRect(x, HORIZON + 2 + (i % 4) * 2, 14 + (i % 3) * 10, 1.6);
  }
}

function drawTrackRibbon(ctx, cam, playerS, time) {
  // Ground wash under everything.
  const ground = ctx.createLinearGradient(0, HORIZON, 0, H);
  ground.addColorStop(0, '#5d7a4a');
  ground.addColorStop(1, '#33512f');
  ctx.fillStyle = ground;
  ctx.fillRect(0, HORIZON + 6, W, H - HORIZON);
  const step = 5;
  const from = Math.floor((playerS - 16) / step) * step;
  for (let s = from + 250; s >= from; s -= step) {
    const band = Math.floor(s / 10) % 2 === 0;
    // Shoulders: sand on the bay side, mown grass on the hill side.
    quad(ctx, projectSL(cam, s, -4.6), projectSL(cam, s, -1.14),
      projectSL(cam, s + step, -1.14), projectSL(cam, s + step, -4.6),
      band ? '#c99a5e' : '#bd8d55');
    quad(ctx, projectSL(cam, s, 1.14), projectSL(cam, s, 4.6),
      projectSL(cam, s + step, 4.6), projectSL(cam, s + step, 1.14),
      band ? '#4d7a3e' : '#446e37');
    // Kerbs.
    quad(ctx, projectSL(cam, s, -1.14), projectSL(cam, s, -1),
      projectSL(cam, s + step, -1), projectSL(cam, s + step, -1.14),
      band ? '#e64533' : '#f6ead8');
    quad(ctx, projectSL(cam, s, 1), projectSL(cam, s, 1.14),
      projectSL(cam, s + step, 1.14), projectSL(cam, s + step, 1),
      band ? '#f6ead8' : '#e64533');
    // Tarmac.
    quad(ctx, projectSL(cam, s, -1), projectSL(cam, s, 1),
      projectSL(cam, s + step, 1), projectSL(cam, s + step, -1),
      band ? '#4a4258' : '#443c52');
    // Centre dashes.
    if (Math.floor(s / 10) % 2 === 0) {
      quad(ctx, projectSL(cam, s, -0.035), projectSL(cam, s, 0.035),
        projectSL(cam, s + step, 0.035), projectSL(cam, s + step, -0.035), '#ffd98a');
    }
    // Start/finish chequer line at s = 0 of every lap.
    const lapS = wrapS(s);
    if (lapS < step) {
      for (let i = 0; i < 8; i++) {
        const lat0 = -1 + i * 0.25;
        quad(ctx, projectSL(cam, s, lat0), projectSL(cam, s, lat0 + 0.25),
          projectSL(cam, s + step * 0.9, lat0 + 0.25), projectSL(cam, s + step * 0.9, lat0),
          i % 2 ? '#17131f' : '#f6ead8');
      }
    }
  }
  // Boost pads: glowing chevrons.
  for (const pad of BOOST_PADS) {
    for (let lap = 0; lap < 3; lap++) {
      const ps = pad.at * TRACK_LENGTH + lap * TRACK_LENGTH;
      if (ps < playerS - 20 || ps > playerS + 240) continue;
      const pulse = 0.65 + 0.35 * Math.sin(time * 7);
      ctx.globalAlpha = pulse;
      for (let i = 0; i < 3; i++) {
        const a = projectSL(cam, ps + i * 2.4, pad.lat - 0.36);
        const b = projectSL(cam, ps + i * 2.4 + 1.7, pad.lat);
        const c = projectSL(cam, ps + i * 2.4, pad.lat + 0.36);
        const d = projectSL(cam, ps + i * 2.4 + 0.55, pad.lat);
        if (a && b && c && d) {
          ctx.fillStyle = '#37e0c8';
          ctx.beginPath();
          ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
          ctx.closePath(); ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }
  }
}

function drawPalm(ctx, p, scale, flip) {
  const h = 5.2 * scale;
  const top = { x: p.x + flip * h * 0.14, y: p.y - h };
  ctx.strokeStyle = '#5a4030';
  ctx.lineWidth = Math.max(1.5, scale * 0.34);
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.quadraticCurveTo(p.x + flip * h * 0.05, p.y - h * 0.6, top.x, top.y);
  ctx.stroke();
  ctx.strokeStyle = '#2e6b34';
  ctx.lineWidth = Math.max(1.2, scale * 0.2);
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI * (0.08 + i * 0.17);
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.quadraticCurveTo(
      top.x + Math.cos(a) * h * 0.42, top.y + Math.sin(a) * h * 0.42 - h * 0.1,
      top.x + Math.cos(a) * h * 0.62, top.y + Math.sin(a) * h * 0.62 + h * 0.16);
    ctx.stroke();
  }
}

function drawLantern(ctx, p, scale, time, seed) {
  const h = 3.4 * scale;
  ctx.strokeStyle = '#3a2c44';
  ctx.lineWidth = Math.max(1.2, scale * 0.16);
  ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - h); ctx.stroke();
  const flicker = 0.85 + 0.15 * Math.sin(time * 9 + seed);
  const glow = ctx.createRadialGradient(p.x, p.y - h, 1, p.x, p.y - h, scale * 1.7);
  glow.addColorStop(0, `rgba(255,205,110,${0.75 * flicker})`);
  glow.addColorStop(1, 'rgba(255,160,60,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(p.x, p.y - h, scale * 1.7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd98a';
  roundRect(ctx, p.x - scale * 0.3, p.y - h - scale * 0.42, scale * 0.6, scale * 0.84, scale * 0.18);
  ctx.fill();
  ctx.fillStyle = '#e64533';
  ctx.fillRect(p.x - scale * 0.36, p.y - h - scale * 0.55, scale * 0.72, scale * 0.16);
}

function drawSceneryItem(ctx, item, p, time) {
  const scale = p.scale * item.scale;
  if (item.kind === 'palm') drawPalm(ctx, p, scale, item.flip);
  else if (item.kind === 'lantern') drawLantern(ctx, p, scale, time, item.s);
  else if (item.kind === 'rock') {
    ctx.fillStyle = '#6b5a72';
    ctx.beginPath();
    ctx.moveTo(p.x - scale * 1.1, p.y);
    ctx.lineTo(p.x - scale * 0.4, p.y - scale * 1.15);
    ctx.lineTo(p.x + scale * 0.55, p.y - scale * 0.8);
    ctx.lineTo(p.x + scale * 1.15, p.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,190,140,0.35)';
    ctx.beginPath();
    ctx.moveTo(p.x - scale * 0.4, p.y - scale * 1.15);
    ctx.lineTo(p.x + scale * 0.55, p.y - scale * 0.8);
    ctx.lineTo(p.x + scale * 0.1, p.y - scale * 0.35);
    ctx.closePath(); ctx.fill();
  } else if (item.kind === 'sign') {
    ctx.strokeStyle = '#4a3626';
    ctx.lineWidth = Math.max(1.4, scale * 0.18);
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - scale * 2.2); ctx.stroke();
    ctx.fillStyle = '#14586e';
    roundRect(ctx, p.x - scale * 1.15, p.y - scale * 3.1, scale * 2.3, scale * 1.05, scale * 0.14);
    ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.font = `700 ${Math.max(6, scale * 0.62)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('EMBER BAY', p.x, p.y - scale * 2.38);
  } else if (item.kind === 'lighthouse') {
    const h = scale * 15;
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? '#e64533' : '#f6ead8';
      const w0 = scale * (2.5 - i * 0.28), w1 = scale * (2.5 - (i + 1) * 0.28);
      ctx.beginPath();
      ctx.moveTo(p.x - w0, p.y - i * h / 5);
      ctx.lineTo(p.x + w0, p.y - i * h / 5);
      ctx.lineTo(p.x + w1, p.y - (i + 1) * h / 5);
      ctx.lineTo(p.x - w1, p.y - (i + 1) * h / 5);
      ctx.closePath(); ctx.fill();
    }
    const beam = ctx.createRadialGradient(p.x, p.y - h - scale, 2, p.x, p.y - h - scale, scale * 6);
    beam.addColorStop(0, 'rgba(255,240,180,0.9)');
    beam.addColorStop(1, 'rgba(255,200,100,0)');
    ctx.fillStyle = beam;
    ctx.beginPath(); ctx.arc(p.x, p.y - h - scale, scale * 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2c1a3e';
    ctx.fillRect(p.x - scale * 1.1, p.y - h - scale * 2.1, scale * 2.2, scale * 1.5);
    ctx.fillStyle = '#ffe9a8';
    ctx.fillRect(p.x - scale * 0.7, p.y - h - scale * 1.8, scale * 1.4, scale * 0.95);
  } else if (item.kind === 'grandstand') {
    const w = scale * 17, h = scale * 6.5;
    ctx.fillStyle = '#3a2c52';
    ctx.fillRect(p.x - w / 2, p.y - h, w, h);
    ctx.fillStyle = '#e2603f';
    ctx.beginPath();
    ctx.moveTo(p.x - w / 2 - scale, p.y - h);
    ctx.lineTo(p.x, p.y - h - scale * 2.4);
    ctx.lineTo(p.x + w / 2 + scale, p.y - h);
    ctx.closePath(); ctx.fill();
    const crowd = ['#ffd98a', '#6fd3ff', '#ff6fa5', '#7ed957', '#f6ead8'];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 26; c++) {
        ctx.fillStyle = crowd[(r * 7 + c * 3) % crowd.length];
        const bob = Math.sin(time * 6 + c * 1.3 + r) * scale * 0.07;
        ctx.beginPath();
        ctx.arc(p.x - w / 2 + (c + 0.5) * w / 26, p.y - h + (r + 0.7) * h / 4.6 + bob, scale * 0.17, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = '#ffe9a8';
    ctx.font = `800 ${Math.max(7, scale * 1.05)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('EMBER BAY GRAND PRIX', p.x, p.y - h - scale * 0.7);
  }
}

export function drawKart(ctx, kart, p, time) {
  const u = p.scale; // pixels per metre at the kart
  const w = 2.25 * u;
  const spin = kart.spinT > 0 ? Math.sin((1.15 - kart.spinT) * 11) * 0.55 : 0;
  const lean = kart.steerVis * 0.14 + (kart.drift || 0) * 0.2 + spin;
  ctx.save();
  ctx.translate(p.x, p.y);
  // Shadow.
  ctx.fillStyle = 'rgba(20,10,30,0.4)';
  ctx.beginPath(); ctx.ellipse(0, 0, w * 0.58, u * 0.34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(lean * 0.45);
  const bounce = Math.abs(kart.lat) > 1.02 && kart.speed > 8 ? Math.sin(time * 46) * u * 0.05 : 0;
  ctx.translate(0, bounce);
  // Boost flames.
  if (kart.boostT > 0) {
    for (const side of [-1, 1]) {
      const fl = u * (1.5 + Math.sin(time * 40 + side) * 0.45);
      const grad = ctx.createLinearGradient(side * w * 0.24, -u * 0.32, side * w * 0.24, -u * 0.32 + fl);
      grad.addColorStop(0, '#fff3b0');
      grad.addColorStop(0.45, '#ff9a3d');
      grad.addColorStop(1, 'rgba(230,69,51,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(side * w * 0.24 - u * 0.17, -u * 0.3);
      ctx.lineTo(side * w * 0.24 + u * 0.17, -u * 0.3);
      ctx.lineTo(side * w * 0.24, -u * 0.3 + fl);
      ctx.closePath(); ctx.fill();
    }
  }
  // Rear wheels.
  ctx.fillStyle = '#17131f';
  for (const side of [-1, 1]) {
    roundRect(ctx, side * w * 0.5 - u * 0.3, -u * 0.78, u * 0.6, u * 0.82, u * 0.18);
    ctx.fill();
    ctx.fillStyle = '#8d84a0';
    ctx.beginPath(); ctx.arc(side * w * 0.5, -u * 0.37, u * 0.16, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#17131f';
  }
  // Body shell.
  ctx.fillStyle = kart.body;
  ctx.beginPath();
  ctx.moveTo(-w * 0.46, -u * 0.28);
  ctx.quadraticCurveTo(-w * 0.5, -u * 1.02, -w * 0.3, -u * 1.14);
  ctx.lineTo(w * 0.3, -u * 1.14);
  ctx.quadraticCurveTo(w * 0.5, -u * 1.02, w * 0.46, -u * 0.28);
  ctx.quadraticCurveTo(0, -u * 0.08, -w * 0.46, -u * 0.28);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = shade(kart.body, 0.72);
  ctx.fillRect(-w * 0.46, -u * 0.46, w * 0.92, u * 0.2);
  // Racing stripe and number roundel.
  ctx.fillStyle = kart.accent;
  ctx.fillRect(-u * 0.16, -u * 1.14, u * 0.32, u * 0.88);
  ctx.fillStyle = '#fff8ea';
  ctx.beginPath(); ctx.arc(0, -u * 0.68, u * 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2c1a3e';
  ctx.font = `800 ${Math.max(6, u * 0.42)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(kart.isPlayer ? '1' : String(kart.name.charCodeAt(0) % 8 + 2), 0, -u * 0.53);
  // Spoiler.
  ctx.fillStyle = kart.accent;
  roundRect(ctx, -w * 0.52, -u * 1.52, w * 1.04, u * 0.2, u * 0.09);
  ctx.fill();
  ctx.fillRect(-w * 0.3, -u * 1.34, u * 0.12, u * 0.24);
  ctx.fillRect(w * 0.3 - u * 0.12, -u * 1.34, u * 0.12, u * 0.24);
  // Driver: suit, arms, helmet with visor stripe.
  ctx.fillStyle = kart.accent;
  roundRect(ctx, -u * 0.42, -u * 1.62, u * 0.84, u * 0.62, u * 0.24);
  ctx.fill();
  ctx.strokeStyle = kart.accent;
  ctx.lineWidth = Math.max(1.4, u * 0.2);
  ctx.beginPath();
  ctx.moveTo(-u * 0.4, -u * 1.42); ctx.lineTo(-u * 0.72, -u * 1.1);
  ctx.moveTo(u * 0.4, -u * 1.42); ctx.lineTo(u * 0.72, -u * 1.1);
  ctx.stroke();
  ctx.fillStyle = kart.helmet;
  ctx.beginPath(); ctx.arc(0, -u * 1.98, u * 0.46, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = kart.body;
  ctx.beginPath(); ctx.arc(0, -u * 1.98, u * 0.46, Math.PI * 1.12, Math.PI * 1.88); ctx.fill();
  ctx.fillRect(-u * 0.11, -u * 2.44, u * 0.22, u * 0.5);
  // Exhausts.
  ctx.fillStyle = '#4a4258';
  ctx.fillRect(-w * 0.24 - u * 0.13, -u * 0.4, u * 0.26, u * 0.2);
  ctx.fillRect(w * 0.24 - u * 0.13, -u * 0.4, u * 0.26, u * 0.2);
  // Bubble shield.
  if (kart.shieldT > 0) {
    ctx.strokeStyle = 'rgba(111,211,255,0.9)';
    ctx.lineWidth = Math.max(1.6, u * 0.07);
    ctx.fillStyle = 'rgba(111,211,255,0.14)';
    ctx.beginPath(); ctx.arc(0, -u * 1.15, u * 1.55, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.arc(-u * 0.6, -u * 1.95, u * 0.3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  // Name tag for rivals.
  if (!kart.isPlayer && u > 9) {
    ctx.font = `700 ${Math.min(15, Math.max(9, u * 0.34))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    const label = kart.name;
    const tw = ctx.measureText(label).width + 12;
    ctx.fillStyle = 'rgba(24,14,40,0.62)';
    roundRect(ctx, p.x - tw / 2, p.y - u * 3.05, tw, 19, 9);
    ctx.fill();
    ctx.fillStyle = '#fff3d6';
    ctx.fillText(label, p.x, p.y - u * 3.05 + 14);
  }
}

function drawItemBox(ctx, box, p, time) {
  const u = p.scale;
  const bob = Math.sin(time * 3.4 + box.s) * u * 0.14;
  const size = u * 1.05;
  const cx = p.x, cy = p.y - u * 1.05 + bob;
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, size * 1.5);
  glow.addColorStop(0, 'rgba(255,220,130,0.55)');
  glow.addColorStop(1, 'rgba(255,180,80,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy, size * 1.5, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.sin(time * 2.2 + box.s) * 0.16);
  const grad = ctx.createLinearGradient(-size / 2, -size / 2, size / 2, size / 2);
  grad.addColorStop(0, '#ffe9a8');
  grad.addColorStop(0.5, '#ffb03a');
  grad.addColorStop(1, '#e2603f');
  ctx.fillStyle = grad;
  roundRect(ctx, -size / 2, -size / 2, size, size, size * 0.2);
  ctx.fill();
  ctx.strokeStyle = '#fff3d6';
  ctx.lineWidth = Math.max(1.4, u * 0.06);
  roundRect(ctx, -size / 2, -size / 2, size, size, size * 0.2);
  ctx.stroke();
  ctx.fillStyle = '#7a2e12';
  ctx.font = `900 ${size * 0.66}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('?', 0, size * 0.24);
  ctx.restore();
}

function drawPeel(ctx, p) {
  const u = p.scale;
  ctx.fillStyle = 'rgba(20,10,30,0.35)';
  ctx.beginPath(); ctx.ellipse(p.x, p.y, u * 0.55, u * 0.18, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffe14d';
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - u * 0.12);
    ctx.quadraticCurveTo(p.x + i * u * 0.55, p.y - u * 0.62, p.x + i * u * 0.72, p.y - u * 0.08);
    ctx.quadraticCurveTo(p.x + i * u * 0.3, p.y - u * 0.3, p.x, p.y - u * 0.12);
    ctx.fill();
  }
}

function drawRocket(ctx, r, p, time) {
  const u = p.scale;
  const cy = p.y - u * 0.95 + Math.sin(time * 16) * u * 0.05;
  const glow = ctx.createRadialGradient(p.x, cy, 1, p.x, cy, u * 1.3);
  glow.addColorStop(0, 'rgba(255,190,110,0.8)');
  glow.addColorStop(1, 'rgba(255,120,60,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(p.x, cy, u * 1.3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff6f61';
  ctx.beginPath(); ctx.ellipse(p.x, cy, u * 0.34, u * 0.62, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  roundRect(ctx, p.x - u * 0.3, cy - u * 0.72, u * 0.6, u * 0.62, u * 0.16);
  ctx.fill();
  ctx.fillStyle = '#ffb03a';
  ctx.beginPath();
  ctx.moveTo(p.x - u * 0.2, cy + u * 0.55);
  ctx.lineTo(p.x + u * 0.2, cy + u * 0.55);
  ctx.lineTo(p.x, cy + u * (1.25 + Math.sin(time * 34) * 0.22));
  ctx.closePath(); ctx.fill();
}

export function drawWorld(ctx, state, cam) {
  const { player, time } = state;
  drawSky(ctx, cam, time);
  drawTrackRibbon(ctx, cam, player.s, time);
  // Start gantry over the line.
  const drawables = [];
  for (const item of state.scenery) {
    for (let lap = -1; lap < 3; lap++) {
      const s = item.s + lap * TRACK_LENGTH;
      if (s < player.s - 24 || s > player.s + 250) continue;
      const p = projectSL(cam, s, item.lat);
      if (p) drawables.push({ cz: p.cz, draw: () => drawSceneryItem(ctx, item, p, time) });
    }
  }
  for (const box of state.boxes) {
    if (box.takenT > 0) continue;
    for (let lap = 0; lap < 3; lap++) {
      const s = box.s + lap * TRACK_LENGTH;
      if (s < player.s - 14 || s > player.s + 240) continue;
      const p = projectSL(cam, s, box.lat);
      if (p) drawables.push({ cz: p.cz, draw: () => drawItemBox(ctx, box, p, time) });
    }
  }
  for (const h of state.hazards) {
    if (h.s < player.s - 14 || h.s > player.s + 240) continue;
    const p = projectSL(cam, h.s, h.lat);
    if (p) drawables.push({ cz: p.cz, draw: () => drawPeel(ctx, p) });
  }
  for (const r of state.rockets) {
    const p = projectSL(cam, r.s, r.lat);
    if (p) drawables.push({ cz: p.cz, draw: () => drawRocket(ctx, r, p, time) });
  }
  for (const kart of state.karts) {
    const p = projectSL(cam, kart.s, kart.lat);
    // Rivals right behind the camera would fill the screen; skip them
    // until they pull alongside.
    if (p && (kart.isPlayer || p.cz > 6.5)) {
      drawables.push({ cz: p.cz, draw: () => drawKart(ctx, kart, p, time) });
    }
  }
  // Gantry posts + banner at each lap line in view.
  for (let lap = 0; lap < 4; lap++) {
    const s = lap * TRACK_LENGTH;
    if (s < player.s - 16 || s > player.s + 250) continue;
    const left = projectSL(cam, s, -1.35);
    const right = projectSL(cam, s, 1.35);
    if (!left || !right) continue;
    drawables.push({
      cz: left.cz,
      draw: () => {
        const u = left.scale;
        ctx.strokeStyle = '#2c1a3e';
        ctx.lineWidth = Math.max(2, u * 0.22);
        ctx.beginPath();
        ctx.moveTo(left.x, left.y); ctx.lineTo(left.x, left.y - u * 6.4);
        ctx.moveTo(right.x, right.y); ctx.lineTo(right.x, right.y - u * 6.4);
        ctx.stroke();
        ctx.fillStyle = '#e64533';
        const bx = Math.min(left.x, right.x), bw = Math.abs(right.x - left.x);
        roundRect(ctx, bx, left.y - u * 7.6, bw, u * 1.5, u * 0.2);
        ctx.fill();
        ctx.fillStyle = '#fff3d6';
        ctx.font = `900 ${Math.max(8, u * 0.95)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('EMBER BAY', bx + bw / 2, left.y - u * 6.55);
        for (let i = 0; i < 10; i++) {
          ctx.fillStyle = i % 2 ? '#17131f' : '#f6ead8';
          ctx.fillRect(bx + i * bw / 10, left.y - u * 6.05, bw / 10, u * 0.34);
        }
      },
    });
  }
  drawables.sort((a, b) => b.cz - a.cz);
  for (const d of drawables) d.draw();
  // Particles (drift sparks, confetti, boost streaks).
  for (const pt of state.particles) {
    const p = projectSL(cam, pt.s, pt.lat, pt.z);
    if (!p) continue;
    ctx.globalAlpha = Math.max(0, Math.min(1, pt.life));
    ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, Math.min(9, Math.max(1, p.scale * pt.size)), 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Speed streaks while boosting.
  if (player.boostT > 0) {
    ctx.strokeStyle = 'rgba(255,240,200,0.5)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 14; i++) {
      const y = 90 + ((i * 97 + Math.floor(time * 900)) % 540);
      const x = i % 2 ? W - 40 - (i * 53) % 180 : 40 + (i * 53) % 180;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (i % 2 ? -70 : 70), y + 6); ctx.stroke();
    }
  }
}

function formatTime(t) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function drawMinimap(ctx, state, x, y, w, h) {
  const pts = TRACK.pts;
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const [px, py] of pts) {
    minX = Math.min(minX, px); maxX = Math.max(maxX, px);
    minY = Math.min(minY, py); maxY = Math.max(maxY, py);
  }
  const sx = w / (maxX - minX), sy = h / (maxY - minY);
  const sc = Math.min(sx, sy) * 0.92;
  const ox = x + w / 2 - (minX + maxX) / 2 * sc;
  const oy = y + h / 2 - (minY + maxY) / 2 * sc;
  ctx.fillStyle = 'rgba(24,14,40,0.55)';
  roundRect(ctx, x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,138,0.35)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, x, y, w, h, 14); ctx.stroke();
  ctx.strokeStyle = '#e8e3d9';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach(([px, py], i) => {
    const X = ox + px * sc, Y = oy + py * sc;
    if (i === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
  });
  ctx.closePath(); ctx.stroke();
  ctx.strokeStyle = '#4a4258';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  for (const kart of state.karts) {
    const f = frameAt(kart.s, kart.lat * 0.4);
    ctx.fillStyle = kart.body;
    ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.4)';
    ctx.lineWidth = kart.isPlayer ? 2.4 : 1;
    ctx.beginPath();
    ctx.arc(ox + f.x * sc, oy + f.y * sc, kart.isPlayer ? 6 : 4.4, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
}

export function drawHUD(ctx, state) {
  const { player } = state;
  const order = standings(state.karts);
  const place = order.indexOf(player) + 1;
  ctx.textAlign = 'left';
  // Lap + time, top left.
  ctx.fillStyle = 'rgba(24,14,40,0.62)';
  roundRect(ctx, 22, 20, 228, 86, 16); ctx.fill();
  ctx.fillStyle = '#ffd98a';
  ctx.font = '800 30px system-ui, sans-serif';
  ctx.fillText(`LAP ${lapOf(player)}/3`, 40, 58);
  ctx.fillStyle = '#fff3d6';
  ctx.font = '600 21px system-ui, sans-serif';
  ctx.fillText(formatTime(state.raceTime), 40, 90);
  if (state.bestLap) {
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillStyle = '#cdbfe8';
    ctx.fillText(`best ${formatTime(state.bestLap)}`, 140, 90);
  }
  // Position, top right.
  ctx.fillStyle = 'rgba(24,14,40,0.62)';
  roundRect(ctx, W - 196, 20, 174, 96, 16); ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = place === 1 ? '#ffe14d' : '#fff3d6';
  ctx.font = '900 56px system-ui, sans-serif';
  const suffix = ['st', 'nd', 'rd'][place - 1] || 'th';
  ctx.fillText(`${place}${suffix}`, W - 109, 80);
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillStyle = '#cdbfe8';
  ctx.fillText(`of ${state.karts.length} racers`, W - 109, 104);
  drawMinimap(ctx, state, W / 2 - 105, 16, 210, 132);
  // Item slot, bottom left.
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(24,14,40,0.66)';
  roundRect(ctx, 22, H - 128, 238, 106, 16); ctx.fill();
  ctx.strokeStyle = player.item ? ITEM_DEFS[player.item].color : 'rgba(255,217,138,0.3)';
  ctx.lineWidth = 2.5;
  roundRect(ctx, 22, H - 128, 238, 106, 16); ctx.stroke();
  ctx.fillStyle = '#cdbfe8';
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillText('ITEM — SPACE / CLICK', 38, H - 100);
  if (player.item) {
    const def = ITEM_DEFS[player.item];
    ctx.fillStyle = def.color;
    ctx.font = '900 40px system-ui, sans-serif';
    ctx.fillText(def.icon, 40, H - 52);
    ctx.fillStyle = '#fff3d6';
    ctx.font = '800 19px system-ui, sans-serif';
    ctx.fillText(def.name, 86, H - 62);
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillStyle = '#cdbfe8';
    ctx.fillText(def.blurb, 86, H - 40);
  } else {
    ctx.fillStyle = 'rgba(255,243,214,0.55)';
    ctx.font = '700 19px system-ui, sans-serif';
    ctx.fillText('drive through a ? box', 38, H - 58);
  }
  // Speedometer, bottom right.
  const kmh = Math.round(player.speed * 3.6);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(24,14,40,0.62)';
  roundRect(ctx, W - 218, H - 128, 196, 106, 16); ctx.fill();
  ctx.fillStyle = player.boostT > 0 ? '#ffe14d' : '#fff3d6';
  ctx.font = '900 52px system-ui, sans-serif';
  ctx.fillText(String(kmh), W - 96, H - 62);
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillStyle = '#cdbfe8';
  ctx.fillText('km/h', W - 40, H - 62);
  const ratio = Math.min(1, player.speed / (TOP_SPEED * 1.38));
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  roundRect(ctx, W - 198, H - 46, 156, 10, 5); ctx.fill();
  ctx.fillStyle = player.boostT > 0 ? '#ffb03a' : '#37e0c8';
  roundRect(ctx, W - 198, H - 46, 156 * ratio, 10, 5); ctx.fill();
  // Drift charge.
  if (player.driftCharge > 0.05) {
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(24,14,40,0.6)';
    roundRect(ctx, W / 2 - 110, H - 74, 220, 30, 15); ctx.fill();
    ctx.fillStyle = player.driftCharge >= 1.3 ? '#ff6f61' : player.driftCharge >= 0.7 ? '#ffb03a' : '#6fd3ff';
    roundRect(ctx, W / 2 - 102, H - 66, 204 * Math.min(1, player.driftCharge / 1.3), 14, 7); ctx.fill();
    ctx.fillStyle = '#fff3d6';
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.fillText(player.driftCharge >= 0.7 ? 'RELEASE FOR BOOST!' : 'DRIFTING…', W / 2, H - 82);
  }
  // Banner announcements.
  if (state.banner && state.time < state.bannerUntil) {
    ctx.textAlign = 'center';
    ctx.font = '900 54px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(24,14,40,0.55)';
    const tw = ctx.measureText(state.banner).width + 56;
    roundRect(ctx, W / 2 - tw / 2, 168, tw, 76, 18); ctx.fill();
    ctx.fillStyle = '#ffe14d';
    ctx.fillText(state.banner, W / 2, 222);
  }
  ctx.textAlign = 'left';
}

export function drawTitle(ctx, state) {
  ctx.fillStyle = 'rgba(20,10,36,0.34)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = '900 92px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(24,14,40,0.75)';
  ctx.fillText('EMBER BAY KART', W / 2 + 4, 138);
  const grad = ctx.createLinearGradient(0, 60, 0, 140);
  grad.addColorStop(0, '#ffe9a8');
  grad.addColorStop(0.55, '#ffb03a');
  grad.addColorStop(1, '#e2603f');
  ctx.fillStyle = grad;
  ctx.fillText('EMBER BAY KART', W / 2, 134);
  ctx.font = '700 25px system-ui, sans-serif';
  ctx.fillStyle = '#fff3d6';
  ctx.fillText('Lantern-lit coastal racing · 8 karts · 3 laps · items, drifts and comebacks', W / 2, 178);
  // Controls card.
  ctx.fillStyle = 'rgba(24,14,40,0.78)';
  roundRect(ctx, W / 2 - 330, H - 238, 660, 150, 20); ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,138,0.5)';
  ctx.lineWidth = 2;
  roundRect(ctx, W / 2 - 330, H - 238, 660, 150, 20); ctx.stroke();
  ctx.fillStyle = '#fff3d6';
  ctx.font = '700 21px system-ui, sans-serif';
  ctx.fillText('↑ / W throttle      ← → steer      ↓ brake', W / 2, H - 192);
  ctx.fillText('SHIFT drift for boost      SPACE use item      P pause · R restart · M mute', W / 2, H - 156);
  ctx.fillStyle = '#ffd98a';
  ctx.font = '800 24px system-ui, sans-serif';
  const pulse = 0.75 + 0.25 * Math.sin(state.time * 4);
  ctx.globalAlpha = pulse;
  ctx.fillText('Press ENTER or click to race', W / 2, H - 112);
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}

export function drawCountdown(ctx, n) {
  ctx.textAlign = 'center';
  ctx.font = '900 150px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(24,14,40,0.6)';
  ctx.fillText(n, W / 2 + 5, 365);
  ctx.fillStyle = n === 'GO!' ? '#7ed957' : '#ffe14d';
  ctx.fillText(n, W / 2, 360);
  ctx.textAlign = 'left';
}

export function drawResults(ctx, state) {
  const order = standings(state.karts);
  const place = order.indexOf(state.player) + 1;
  ctx.fillStyle = 'rgba(20,10,36,0.52)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  const headline = place === 1 ? '🏆 YOU CROSSED FIRST!' : `FINISH — ${place}${['st', 'nd', 'rd'][place - 1] || 'th'} PLACE`;
  ctx.font = '900 58px system-ui, sans-serif';
  ctx.fillStyle = place === 1 ? '#ffe14d' : '#fff3d6';
  ctx.fillText(headline, W / 2, 108);
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillStyle = '#ffd98a';
  ctx.fillText(`Your time ${formatTime(state.player.finishTime || state.raceTime)}`
    + (state.bestLap ? ` · best lap ${formatTime(state.bestLap)}` : ''), W / 2, 144);
  // Results table.
  const tx = W / 2 - 270, ty = 172, tw = 540, rowH = 44;
  ctx.fillStyle = 'rgba(24,14,40,0.85)';
  roundRect(ctx, tx, ty, tw, rowH * 8 + 18, 18); ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,138,0.45)';
  ctx.lineWidth = 2;
  roundRect(ctx, tx, ty, tw, rowH * 8 + 18, 18); ctx.stroke();
  order.forEach((kart, i) => {
    const y = ty + 12 + i * rowH;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,207,63,0.2)';
      roundRect(ctx, tx + 8, y, tw - 16, rowH - 4, 10); ctx.fill();
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = i === 0 ? '#ffe14d' : '#fff3d6';
    ctx.font = '900 24px system-ui, sans-serif';
    ctx.fillText(`${i + 1}`, tx + 26, y + 30);
    ctx.fillStyle = kart.body;
    ctx.beginPath(); ctx.arc(tx + 76, y + 21, 13, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff3d6'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#fff3d6';
    ctx.font = '800 23px system-ui, sans-serif';
    ctx.fillText(kart.name, tx + 102, y + 30);
    ctx.textAlign = 'right';
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.fillStyle = '#cdbfe8';
    const gap = kart.finished
      ? formatTime(kart.finishTime)
      : `+${Math.max(0, (state.player.s - kart.s) / 30).toFixed(1)}s`;
    ctx.fillText(gap, tx + tw - 28, y + 30);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd98a';
  ctx.font = '800 23px system-ui, sans-serif';
  ctx.fillText('Press ENTER or R to race again', W / 2, ty + rowH * 8 + 62);
  ctx.textAlign = 'left';
}

export function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(20,10,36,0.55)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff3d6';
  ctx.font = '900 64px system-ui, sans-serif';
  ctx.fillText('PAUSED', W / 2, 340);
  ctx.font = '700 23px system-ui, sans-serif';
  ctx.fillStyle = '#ffd98a';
  ctx.fillText('P or Esc to resume · R to restart', W / 2, 386);
  ctx.textAlign = 'left';
}
