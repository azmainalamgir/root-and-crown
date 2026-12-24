"use strict";
// Sound. Every effect and every note is made here in code when the game is opened, so there are no sound files and
// nothing is borrowed from anyone. The game calls sound.play(name, spot) and otherwise knows nothing about how it is made.
//
// Phones start sound only after a tap, so nothing plays before the first one. Each effect is written once into a short
// buffer, in a few slightly different versions, and playing it costs a phone next to nothing.
const sound = (() => {
  const RATE = 32000, SETTINGS_KEY = "root-and-crown-sound";
  const settings = { on: true, style: "natural", music: "woodland" };
  try { Object.assign(settings, JSON.parse(localStorage.getItem(SETTINGS_KEY))); } catch { /* storage is blocked: the usual settings */ }
  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* it holds until the page closes */ }
  }

  // Making sounds. Each helper adds to `out`, an array of samples. `at`, `decay` and `attack` are seconds.
  const between = (low, high) => low + Math.random() * (high - low);
  // A tone that dies away, gliding from `f` to `to`.
  function tone(out, f, decay, gain, { at = 0, to = f, attack = .0015, glide = decay } = {}) {
    const start = Math.floor(at * RATE), rise = Math.ceil(attack * RATE), end = Math.min(out.length, start + rise + Math.ceil(decay * 7 * RATE));
    const fade = Math.exp(-1 / (decay * RATE)), slide = Math.exp(-3 / (glide * RATE)), turn = 2 * Math.PI / RATE;
    let phase = 0, above = f - to, loud = gain;
    for (let i = start; i < end; i++) {
      phase += (to + above) * turn; above *= slide;
      if (i - start < rise) out[i] += Math.sin(phase) * gain * (i - start) / rise;
      else { out[i] += Math.sin(phase) * loud; loud *= fade; }
    }
  }
  // Noise between two pitches, dying away. A long attack makes it a whoosh.
  function noise(out, low, high, decay, gain, { at = 0, attack = .001 } = {}) {
    const start = Math.floor(at * RATE), end = Math.min(out.length, start + Math.ceil((attack + decay * 7) * RATE));
    const a = 1 - Math.exp(-2 * Math.PI * high / RATE), b = 1 - Math.exp(-2 * Math.PI * low / RATE);
    let one = 0, two = 0, under = 0;
    for (let i = start; i < end; i++) {
      const t = (i - start) / RATE;
      one += (Math.random() * 2 - 1 - one) * a; two += (one - two) * a; under += (two - under) * b;
      out[i] += (two - under) * 2.4 * gain * Math.min(1, t / attack) * Math.exp(-Math.max(0, t - attack) / decay);
    }
  }
  // Something struck: several tones at once, each [pitch, decay, gain].
  const struck = (out, parts, { at = 0, pitch = 1, gain = 1 } = {}) => {
    for (const [f, decay, part] of parts) tone(out, f * pitch, decay, part * gain, { at });
  };
  // A plucked string.
  function pluck(out, f, seconds, gain, { at = 0, soft = .5 } = {}) {
    const length = RATE / f, line = new Float32Array(Math.ceil(length) + 1), start = Math.floor(at * RATE);
    let last = 0;
    for (let i = 0; i < line.length; i++) line[i] = last += (Math.random() * 2 - 1 - last) * (1 - soft * .85);
    const keep = Math.pow(.001, 1 / (f * seconds)), end = Math.min(out.length, start + Math.ceil(seconds * RATE));
    let read = 0, before = 0;
    const size = line.length, lag = length - .5; // the averaging below adds half a sample
    for (let i = start; i < end; i++) {
      const from = (read - lag + size * 2) % size, whole = Math.floor(from), part = from - whole;
      const now = line[whole] * (1 - part) + line[(whole + 1) % size] * part;
      line[read] = (now + before) * .5 * keep; before = now;
      out[i] += now * gain * Math.min(1, (end - i) / 400);
      read = (read + 1) % size;
    }
  }
  // Held notes. The horn opens up as it is blown; the flute has breath and a slow waver.
  const CYCLE = 1024;
  const cycle = brightness => Float32Array.from({ length: CYCLE + 1 }, (_, i) => {
    let sum = 0;
    for (let n = 1; n <= 7; n++) sum += Math.sin(2 * Math.PI * n * i / CYCLE) / n * Math.pow(brightness, n - 1);
    return sum;
  });
  const dull = cycle(.62), bright = cycle(.92);
  function horn(out, f, seconds, gain, at = 0) {
    const start = Math.floor(at * RATE), end = Math.min(out.length, start + Math.ceil((seconds + .25) * RATE));
    for (let i = start; i < end; i++) {
      const t = (i - start) / RATE, blown = Math.min(1, t / .05) * (t > seconds ? Math.exp(-(t - seconds) / .06) : 1 - .25 * t / seconds);
      const place = Math.floor(f * t % 1 * CYCLE);
      out[i] += (dull[place] * (1 - blown) + bright[place] * blown) * gain * blown;
    }
  }
  function flute(out, f, seconds, gain, at = 0) {
    const start = Math.floor(at * RATE), end = Math.min(out.length, start + Math.ceil((seconds + .2) * RATE));
    let phase = 0, breath = 0;
    for (let i = start; i < end; i++) {
      const t = (i - start) / RATE, blown = Math.min(1, t / .07) * (t > seconds ? Math.exp(-(t - seconds) / .05) : 1);
      phase += f * (1 + .005 * Math.min(1, t / .5) * Math.sin(2 * Math.PI * 5 * t)) / RATE;
      breath += (Math.random() * 2 - 1 - breath) * .3;
      out[i] += (Math.sin(2 * Math.PI * phase) + .22 * Math.sin(4 * Math.PI * phase) + .07 * Math.sin(6 * Math.PI * phase) + breath * .05) * gain * blown;
    }
  }
  const bar = (out, f, gain, at = 0, length = 1) => struck(out, [[f, .22 * length, 1], [f * 3.93, .05 * length, .28], [f * 9.2, .015, .1]], { at, gain }); // a wooden bar, as on a marimba
  const drum = (out, f, gain, at = 0) => { tone(out, f * 1.7, .13, gain, { at, to: f }); tone(out, f * 2.6, .05, gain * .4, { at }); noise(out, 200, 1500, .025, gain * .5, { at }); };
  const note = steps => 440 * Math.pow(2, steps / 12); // steps from the A above middle C
  const wood = (out, pitch, gain, at = 0) => {
    noise(out, 700, 3800, .012, gain * .8, { at });
    struck(out, [[215, .05, 1], [430, .038, .7], [790, .024, .5], [1370, .012, .25]], { at, pitch, gain });
  };

  // The effects: seconds, loudness, and how to make one in each style. `p` is a small change of pitch between versions.
  // Phone speakers carry nothing below about 200 Hz, so every low thump has something higher in it.
  // `gap` is the least time between two of the same kind, and `crowd` names the group that quietens itself when busy.
  const EFFECTS = {
    chop: { seconds: .4, level: .5, gap: .16, crowd: "work",
      natural: (o, p) => wood(o, p, 1),
      playful: (o, p) => { bar(o, 523 * p, .8, 0, .35); noise(o, 900, 3000, .01, .5); } },
    mine: { seconds: .5, level: .4, gap: .16, crowd: "work",
      natural: (o, p) => { noise(o, 1500, 6000, .008, .8); struck(o, [[1480, .07, .5], [2390, .05, .4], [3620, .03, .2], [310, .04, .8]], { pitch: p }); },
      playful: (o, p) => { struck(o, [[1175, .09, .7], [2350, .04, .3], [392, .05, .7]], { pitch: p }); noise(o, 2000, 5000, .006, .5); } },
    tree: { seconds: 1.3, level: .6, gap: .3, crowd: "work",
      natural: (o, p) => {
        for (let i = 0, at = 0; i < 9; i++) { noise(o, 500 * p, 2200, .006, .25 + i * .05, { at }); tone(o, 340 * p, .015, .2, { at }); at += .075 * Math.pow(.84, i); }
        noise(o, 350, 2600, .16, .6, { at: .28, attack: .22 }); wood(o, .62 * p, 1.1, .56); noise(o, 100, 900, .12, .9, { at: .56 });
      },
      playful: (o, p) => { tone(o, 700 * p, .16, .5, { to: 260, attack: .02 }); bar(o, 262 * p, 1, .3); bar(o, 196 * p, .8, .42); noise(o, 200, 1200, .06, .6, { at: .3 }); } },
    crate: { seconds: .8, level: .9, gap: .1, crowd: "smash",
      natural: (o, p) => {
        noise(o, 400, 5000, .035, 1.2); wood(o, .7 * p, 1.2);
        for (let i = 0; i < 6; i++) wood(o, between(.9, 2.1) * p, between(.25, .6), between(.03, .24));
        noise(o, 150, 900, .07, .9);
      },
      playful: (o, p) => { noise(o, 500, 4000, .03, .9); [659, 523, 784, 392].forEach((f, i) => bar(o, f * p, .7 - i * .1, i * .045, .5)); } },
    drop: { seconds: .35, level: .35, gap: .05, crowd: "smash",
      natural: (o, p) => { tone(o, 260 * p, .05, 1, { to: 420, attack: .004 }); noise(o, 300, 1500, .02, .4); },
      playful: (o, p) => tone(o, 420 * p, .06, 1, { to: 900, attack: .004 }) },
    pickup: { seconds: .6, level: .45, gap: .045, crowd: "loot", rises: true,
      natural: o => { pluck(o, 587, .5, 1.1, { soft: .35 }); noise(o, 900, 3500, .012, .35); tone(o, 1174, .05, .25); },
      playful: o => struck(o, [[784, .11, 1], [1568, .07, .4], [2352, .04, .2]]) },
    sword: { seconds: .4, level: .5, gap: .075, crowd: "fight",
      natural: (o, p) => { noise(o, 900, 4200, .018, .9); struck(o, [[1130, .035, .5], [1870, .055, .34], [2790, .045, .22], [3960, .03, .1], [240, .045, .9]], { pitch: p }); },
      playful: (o, p) => { bar(o, 330 * p, .9, 0, .4); struck(o, [[1319, .06, .4], [1976, .04, .2]], { pitch: p }); noise(o, 800, 3000, .012, .5); } },
    bow: { seconds: .4, level: .3, gap: .09, crowd: "fight",
      natural: (o, p) => { pluck(o, 196 * p, .16, 1.4, { soft: .4 }); noise(o, 900, 3400, .05, .4, { at: .01, attack: .03 }); },
      playful: (o, p) => tone(o, 392 * p, .07, 1, { to: 784, attack: .003 }) },
    arrow: { seconds: .25, level: .38, gap: .08, crowd: "fight",
      natural: (o, p) => { noise(o, 300, 1900, .02, 1); struck(o, [[290, .035, .9], [560, .02, .4]], { pitch: p }); },
      playful: (o, p) => bar(o, 440 * p, 1, 0, .25) },
    hurt: { seconds: .4, level: .5, gap: .11, crowd: "fight",
      natural: (o, p) => { tone(o, 330 * p, .07, 1, { to: 150 }); noise(o, 180, 1100, .035, 1); },
      playful: (o, p) => { tone(o, 300 * p, .08, 1, { to: 170 }); noise(o, 200, 900, .02, .4); } },
    fall: { seconds: .6, level: .55, gap: .12, crowd: "fallen",
      natural: (o, p) => { tone(o, 420 * p, .12, .7, { to: 130, attack: .01 }); noise(o, 200, 1300, .09, .9, { at: .07 }); tone(o, 210, .07, .9, { at: .08, to: 120 }); },
      playful: (o, p) => { tone(o, 620 * p, .16, .9, { to: 190, attack: .005 }); bar(o, 220 * p, .7, .14, .5); } },
    warn: { seconds: 1, level: .7, gap: 1, crowd: null,
      natural: o => { for (let i = 0; i < 4; i++) drum(o, 185, .5 + i * .17, i * .17); horn(o, note(-14), .55, .3); },
      playful: o => { for (let i = 0; i < 4; i++) bar(o, note(-12 + i), .6 + i * .13, i * .15, .5); } },
    slam: { seconds: 1, level: 1, gap: .3, crowd: null,
      natural: o => { tone(o, 190, .22, 1.2, { to: 62 }); tone(o, 430, .13, 1, { to: 210 }); noise(o, 120, 1300, .13, 1.4); noise(o, 700, 3000, .1, .35, { at: .1, attack: .04 }); },
      playful: o => { tone(o, 420, .22, 1.2, { to: 130 }); drum(o, 190, .9); noise(o, 200, 1400, .08, .8); } },
    hammer: { seconds: .3, level: .4, gap: .16, crowd: "work",
      natural: (o, p) => wood(o, 1.65 * p, 1),
      playful: (o, p) => bar(o, 659 * p, 1, 0, .3) },
    built: { seconds: 1.2, level: .55, gap: .3, crowd: null,
      natural: o => { wood(o, 1.5, .8); wood(o, 1.7, .9, .13); [-9, -5, -2].forEach((n, i) => pluck(o, note(n), .9, .9, { at: .28 + i * .06 })); },
      playful: o => [-9, -5, -2, 3].forEach((n, i) => bar(o, note(n), .8, i * .09)) },
    villager: { seconds: .8, level: .4, gap: .3, crowd: null,
      natural: o => { flute(o, note(-2), .12, .5); flute(o, note(3), .24, .5, .15); },
      playful: o => { bar(o, note(3), .8); bar(o, note(7), .8, .11); } },
    trained: { seconds: 1, level: .5, gap: .3, crowd: null,
      natural: o => { drum(o, 185, .8); drum(o, 185, .7, .13); horn(o, note(-9), .3, .42, .24); },
      playful: o => { drum(o, 190, .5); [-9, -2, 3].forEach((n, i) => bar(o, note(n), .8, .08 + i * .1)); } },
    upgrade: { seconds: 1.4, level: .5, gap: .2, crowd: null,
      natural: o => { for (const [at, gain] of [[0, .7], [.24, 1]]) { noise(o, 1800, 6000, .01, .6 * gain, { at }); struck(o, [[880, .26, .5], [1423, .3, .4], [2310, .2, .22], [3480, .1, .1], [330, .05, .7]], { at, gain }); } },
      playful: o => [3, 7, 10, 15].forEach((n, i) => struck(o, [[note(n), .2, .8], [note(n + 12), .12, .25]], { at: i * .075 })) },
    event: { seconds: 1.5, level: .5, gap: 1, crowd: null,
      natural: o => { horn(o, note(-14), .2, .4); horn(o, note(-7), .7, .42, .25); },
      playful: o => [-2, 3, 7].forEach((n, i) => bar(o, note(n), .8, i * .13, 1.4)) },
    camp: { seconds: 2.8, level: .8, gap: 1, crowd: null,
      natural: o => {
        [[-14, -17, 0, .16], [-9, -14, .2, .16], [-5, -9, .4, .16], [-2, -5, .6, 1.1]].forEach(([n, under, at, long]) => { horn(o, note(n), long, .34, at); horn(o, note(under), long, .18, at); });
        for (const at of [0, .2, .4, .6, .74, .88, 1.02]) drum(o, 180, at === .6 ? 1 : .55, at);
      },
      playful: o => {
        [-9, -5, -2, 3, -2, 3, 7].forEach((n, i) => { bar(o, note(n), .8, i * .11, 1.3); bar(o, note(n - 12), .4, i * .11, 1.3); });
        for (const n of [3, 7, 10]) bar(o, note(n), .6, .85, 2.4); drum(o, 160, .7, .85);
      } },
    victory: { seconds: 5, level: .8, gap: 3, crowd: null,
      natural: o => {
        [[-14, -17, 0, .3], [-9, -14, .36, .3], [-5, -9, .72, .3], [-2, -5, 1.08, .75], [-4, -7, 1.95, .2], [-2, -5, 2.19, .2], [3, -2, 2.43, 1.9]].forEach(([n, under, at, long]) => { horn(o, note(n), long, .3, at); horn(o, note(under), long, .18, at); horn(o, note(n - 12), long, .12, at); });
        for (let i = 0; i < 12; i++) drum(o, 180, i % 3 ? .4 : .9, i * .243);
        for (const n of [-9, -2, 3, 7]) pluck(o, note(n), 2.2, .5, { at: 2.45 });
      },
      playful: o => {
        [-9, -5, -2, 3, 7, 3, 7, 10, 15, 10, 15].forEach((n, i) => { bar(o, note(n), .8, i * .16, 1.5); if (i % 2 === 0) bar(o, note(n - 12), .5, i * .16, 1.5); });
        for (const n of [-9, 3, 7, 10, 15]) bar(o, note(n), .6, 1.95, 3.5);
        for (let i = 0; i < 7; i++) drum(o, 170, .5, i * .32);
      } },
    tap: { seconds: .12, level: .16, gap: .05, crowd: null,
      natural: o => wood(o, 2.3, .7),
      playful: o => bar(o, 784, .8, 0, .2) },
    refuse: { seconds: .4, level: .3, gap: .25, crowd: null,
      natural: o => { wood(o, .95, .8); wood(o, .75, .8, .11); },
      playful: o => { bar(o, 294, .8, 0, .4); bar(o, 247, .8, .11, .4); } },
  };
  // Every effect is brought to the same loudness, judged by its loudest twentieth of a second, and then to its own level.
  function settle(out, level) {
    const span = Math.floor(RATE * .05);
    let loudest = 1e-6, peak = 1e-6, sum = 0;
    for (let i = 0; i < out.length; i++) {
      sum += out[i] * out[i] - (i >= span ? out[i - span] * out[i - span] : 0);
      loudest = Math.max(loudest, sum / span); peak = Math.max(peak, Math.abs(out[i]));
    }
    const scale = Math.min(.26 / Math.sqrt(loudest), 1 / peak) * level;
    for (let i = 0; i < out.length; i++) out[i] *= scale * Math.min(1, (out.length - i) / 320);
    return out;
  }
  function render(name, style, pitch = 1) {
    const effect = EFFECTS[name], out = new Float32Array(Math.ceil(effect.seconds * RATE));
    effect[style](out, pitch);
    return settle(out, effect.level);
  }

  // Playing.
  let context = null, effectsOut, musicOut, master;
  const versions = new Map();
  function buffer(samples) {
    const made = context.createBuffer(1, samples.length, RATE);
    made.getChannelData(0).set(samples);
    return made;
  }
  function versionsOf(name) {
    const key = settings.style + name;
    if (!versions.has(key)) {
      const varied = EFFECTS[name].crowd && !EFFECTS[name].rises;
      versions.set(key, (varied ? [.93, 1, 1.06, 1.12] : [1]).map(pitch => buffer(render(name, settings.style, pitch))));
    }
    return versions.get(key);
  }
  // Made a few at a time while nothing else is going on, so that the first blow of a fight doesn't stutter.
  let preparing = 0;
  function prepare() {
    clearTimeout(preparing);
    const missing = Object.keys(EFFECTS).find(name => !versions.has(settings.style + name));
    if (!missing || !context) return;
    versionsOf(missing);
    preparing = setTimeout(prepare, 60);
  }
  // Called on every tap until sound runs. Safari also stops it after a call or a lock screen, and only a tap brings it back.
  function wake() {
    if (!settings.on || document.hidden) return;
    if (!context) {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      // Plays alongside the player's own music instead of stopping it, and follows the phone's silent switch.
      try { if (navigator.audioSession) navigator.audioSession.type = "ambient"; } catch { /* an older Safari */ }
      try { context = new Context({ latencyHint: "interactive" }); } catch { return; }
      master = context.createDynamicsCompressor(); // the last guard against a wall of noise
      Object.entries({ threshold: -16, knee: 10, ratio: 6, attack: .004, release: .16 }).forEach(([name, value]) => { master[name].value = value; });
      master.connect(context.destination);
      effectsOut = context.createGain(); effectsOut.connect(master);
      musicOut = context.createGain(); musicOut.gain.value = MUSIC_LEVEL; musicOut.connect(master);
      prepare();
    }
    if (context.state !== "running") context.resume().then(startMusic, () => {});
    else startMusic();
  }
  for (const type of ["pointerup", "touchend", "click", "keydown"]) document.addEventListener(type, wake, { capture: true, passive: true });
  document.addEventListener("visibilitychange", () => {
    if (!context) return;
    if (document.hidden) { stopMusic(); context.suspend().catch(() => {}); }
    else wake();
  });

  // However many warriors fight, a crowd plays at most a few blows at once, each quieter the busier it gets.
  const CROWD_MOST = 5, CROWD_SPAN = .4;
  const crowds = {}, lastPlayed = {};
  let climb = 0, climbedAt = -9;
  const LADDER = [0, 2, 4, 7, 9, 12, 14, 16]; // drops picked up in a row climb this scale
  let played = 0, held = 0;
  // `spot` is where it happens. The game's `hear` says how near that is, or null when it is out of view.
  function play(name, spot) {
    if (!settings.on || !context || context.state !== "running") return false;
    const effect = EFFECTS[name], now = context.currentTime;
    if (now - (lastPlayed[name] ?? -9) < effect.gap) { held++; return false; }
    const heard = spot ? api.hear(spot) : { gain: 1, pan: 0 };
    if (!heard) return false;
    let gain = heard.gain;
    if (effect.crowd) {
      const recent = crowds[effect.crowd] = (crowds[effect.crowd] ?? []).filter(at => now - at < CROWD_SPAN);
      if (recent.length >= CROWD_MOST) { held++; return false; }
      gain /= Math.sqrt(1 + recent.length * .6);
      recent.push(now);
    }
    lastPlayed[name] = now;
    const source = context.createBufferSource(), volume = context.createGain(), choice = versionsOf(name);
    source.buffer = choice[Math.floor(Math.random() * choice.length)];
    if (effect.rises) {
      climb = now - climbedAt < .7 ? Math.min(climb + 1, LADDER.length - 1) : 0;
      climbedAt = now;
      source.playbackRate.value = Math.pow(2, LADDER[climb] / 12);
    }
    volume.gain.value = gain;
    source.connect(volume);
    if (heard.pan && context.createStereoPanner) {
      const side = context.createStereoPanner();
      side.pan.value = heard.pan;
      volume.connect(side).connect(effectsOut);
    } else volume.connect(effectsOut);
    source.start();
    played++;
    return true;
  }

  // Music. Two quiet tunes, played note by note a moment ahead, each with a rest between its rounds.
  // Notes are steps from A; `.` is a rest and each entry is one beat of the bar's pattern.
  const MUSIC_LEVEL = .5, MUSIC_IN_FIGHT = .22;
  const TUNES = {
    // Slow lute and flute, in D.
    woodland: { beat: .36, rest: 7, perBar: 6, instrument: "lute", lead: "flute",
      chords: [[-19, -12, -7, -3], [-14, -10, -7, -2], [-17, -10, -5, -2], [-24, -12, -8, -5], [-19, -12, -7, -3], [-22, -10, -7, -2], [-14, -10, -5, -2], [-24, -12, -8, -5]],
      pattern: [0, 2, 3, 1, 3, 2],
      melodies: [
        [[0, 5, 2], [2, 9, 1], [3, 7, 3], [6, 5, 3], [9, 2, 3], [12, 5, 2], [14, 2, 1], [15, 0, 3], [18, 4, 5]],
        [[24, 9, 3], [27, 12, 3], [30, 10, 2], [32, 9, 1], [33, 7, 3], [36, 5, 2], [38, 7, 1], [39, 9, 3], [42, 7, 5]],
        [[0, 0, 3], [3, 5, 3], [6, 7, 4], [11, 5, 1], [12, 9, 3], [15, 7, 3], [18, 4, 5]],
      ] },
    // A light, bouncing tune on wooden bars, in G.
    village: { beat: .2, rest: 5, perBar: 6, instrument: "bars", lead: "lute",
      chords: [[-14, -10, -7, -2], [-9, -5, -2, 3], [-14, -10, -7, -2], [-7, -3, 0, 5], [-17, -14, -10, -5], [-9, -5, -2, 3], [-7, -3, 0, 5], [-14, -10, -7, -2]],
      pattern: [0, null, 2, 1, null, 2],
      melodies: [
        [[0, 5, 2], [2, 7, 1], [3, 10, 3], [6, 7, 2], [8, 5, 1], [9, 3, 3], [12, 5, 2], [14, 2, 1], [15, -2, 3], [18, 0, 5]],
        [[24, 2, 2], [26, 5, 1], [27, 7, 3], [30, 10, 2], [32, 7, 1], [33, 3, 3], [36, 5, 2], [38, 3, 1], [39, 0, 3], [42, -2, 5]],
        [[0, -2, 2], [2, 2, 1], [3, 5, 3], [6, 3, 3], [9, 7, 3], [12, 5, 3], [15, 2, 3], [18, 0, 2], [20, 3, 1], [21, 0, 3]],
      ] },
  };
  const INSTRUMENTS = {
    lute: (o, f) => pluck(o, f, 2.2, .8, { soft: .72 }), bars: (o, f) => bar(o, f, .8, 0, 1.6),
    flute: (o, f) => flute(o, f, 1.9, .5),
  };
  const notes = new Map();
  let ticking = 0, tune = null, due = 0, step = 0, melody = [], airing = new Set();
  function sing(instrument, steps, at, gain, seconds) {
    const near = Math.round(steps / 5) * 5, key = instrument + near; // one recording serves the few notes around it
    if (!notes.has(key)) {
      const out = new Float32Array(Math.ceil(2.2 * RATE));
      INSTRUMENTS[instrument](out, note(near));
      notes.set(key, buffer(settle(out, .5)));
    }
    const source = context.createBufferSource(), volume = context.createGain();
    source.buffer = notes.get(key);
    source.playbackRate.value = Math.pow(2, (steps - near) / 12);
    volume.gain.setValueAtTime(gain, at);
    volume.gain.setValueAtTime(gain, at + seconds);
    volume.gain.linearRampToValueAtTime(0, at + seconds + .22);
    source.connect(volume).connect(musicOut);
    source.start(at); source.stop(at + seconds + .25);
    airing.add(source); source.onended = () => airing.delete(source);
  }
  function tick() {
    if (!tune || context.state !== "running") return;
    if (due < context.currentTime) due = context.currentTime + .05; // after a pause, carry on from now
    while (due < context.currentTime + .5) {
      const { beat, perBar, chords, pattern, instrument, lead, rest, melodies } = TUNES[tune], length = chords.length * perBar;
      const place = step % length;
      if (place === 0) { // each round pairs an opening with an answer, and now and then leaves the lead out
        const openings = melodies.filter(line => line[0][0] < length / 2), answers = melodies.filter(line => line[0][0] >= length / 2);
        const any = list => list[Math.floor(Math.random() * list.length)];
        melody = step && Math.random() < .25 ? any(answers) : [...any(openings), ...any(answers)];
      }
      const chord = chords[Math.floor(place / perBar)], voice = pattern[place % perBar];
      if (voice !== null) sing(instrument, chord[voice], due, place % perBar === 0 ? .62 : between(.34, .46), instrument === "lute" ? 1.6 : .6);
      for (const [when, steps, beats] of melody) if (when === place) sing(lead, steps, due + between(0, .012), lead === "flute" ? .34 : .6, Math.min(1.9, beats * beat * .92));
      due += beat; step++;
      if (step % (length * 2) === 0) due += rest;
    }
  }
  function startMusic() {
    if (!settings.on || !TUNES[settings.music] || !context || tune === settings.music) return;
    stopMusic();
    tune = settings.music; step = 0; due = context.currentTime + .15;
    ticking = setInterval(tick, 120);
    tick();
  }
  function stopMusic() {
    clearInterval(ticking); tune = null;
    for (const source of airing) try { source.stop(); } catch { /* it had not begun */ }
    airing.clear();
  }

  const api = {
    play,
    hear: () => ({ gain: 1, pan: 0 }),
    effects: Object.keys(EFFECTS), settings, render, RATE,
    get counts() { return { played, held }; },
    get running() { return context?.state === "running"; },
    // The music steps back while warriors fight.
    fighting(now) {
      if (!context || api.wasFighting === now) return;
      api.wasFighting = now;
      musicOut.gain.setTargetAtTime(now ? MUSIC_IN_FIGHT : MUSIC_LEVEL, context.currentTime, .5);
    },
    set(changes) {
      Object.assign(settings, changes);
      saveSettings();
      if (!settings.on) { stopMusic(); context?.suspend().catch(() => {}); return; }
      if (tune && tune !== settings.music) stopMusic();
      wake(); prepare();
    },
  };
  return api;
})();
