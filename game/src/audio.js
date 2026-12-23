// All sound is synthesised with WebAudio: engine hum, countdown beeps,
// pickup chimes, boost whoosh and a little finish fanfare. No audio files.

export function createAudio() {
  let ctx = null, engine = null, engineGain = null, muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch { return false; }
    engine = ctx.createOscillator();
    engine.type = 'sawtooth';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engine.connect(filter).connect(engineGain).connect(ctx.destination);
    engine.start();
    return true;
  }

  function tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
    if (!ensure() || muted) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  return {
    unlock: ensure,
    toggleMute() { muted = !muted; if (engineGain) engineGain.gain.value = 0; return muted; },
    engine(speedRatio, boosting, racing) {
      if (!ctx || !engineGain) return;
      const target = muted || !racing ? 0 : 0.028 + speedRatio * 0.035;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
      engine.frequency.setTargetAtTime(52 + speedRatio * 150 + (boosting ? 42 : 0), ctx.currentTime, 0.06);
    },
    beep(final) { tone(final ? 880 : 440, final ? 0.5 : 0.22, 'square', 0.12); },
    pickup() { tone(740, 0.12, 'sine', 0.16); tone(1108, 0.18, 'sine', 0.16, null, 0.08); },
    boost() { tone(300, 0.55, 'sawtooth', 0.1, 980); },
    shield() { tone(520, 0.3, 'sine', 0.14, 780); },
    spin() { tone(700, 0.5, 'triangle', 0.16, 140); },
    thud() { tone(110, 0.18, 'sine', 0.22, 55); },
    lap() { tone(660, 0.16, 'square', 0.1); tone(990, 0.28, 'square', 0.1, null, 0.13); },
    fanfare() {
      [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone(f, 0.34, 'triangle', 0.18, null, i * 0.16));
    },
  };
}
