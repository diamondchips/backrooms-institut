// Geraeusche und Musik ohne Audiodateien: gefiltertes Rauschen und einfache Toene ueber Web Audio.
let ac = null;
const rand = (a, b) => a + Math.random() * (b - a);
const audio = () => (ac ??= new AudioContext());
addEventListener('pointerdown', () => ac?.resume());   // Browser starten Ton erst nach einem Klick
addEventListener('keydown', () => ac?.resume());

function noise(dur, freq, q, vol, dest, delay = 0) {
  const a = audio(), n = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;   // schnell abklingend
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  src.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.value = vol;
  src.connect(f).connect(g).connect(dest ?? a.destination);
  src.start(a.currentTime + delay);
}

function tone(freq, dur, vol, type = 'square', delay = 0, dest) {
  const a = audio(), o = a.createOscillator(), g = a.createGain(), t = a.currentTime + delay;
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(dest ?? a.destination);
  o.start(t); o.stop(t + dur);
}

// Monster-Geraeusche: Lautstaerke, links/rechts (pan), hinter Waenden dumpf (muffle)
// alle Monster-Geraeusche laufen ueber monBus: cutMonster() schneidet sie sofort ab, auch schon geplante
let monBus = null, monMuteUntil = 0, dreadOsc = [];
function mon() {
  const a = audio();
  if (a.currentTime < monMuteUntil) return a.createGain();   // stumm: geht ins Leere
  if (!monBus) { monBus = a.createGain(); monBus.connect(a.destination); }
  return monBus;
}
function chain(vol, pan = 0, muffle = false) {
  const a = audio(), g = a.createGain(), p = a.createStereoPanner(), f = a.createBiquadFilter();
  g.gain.value = vol; p.pan.value = pan; f.type = 'lowpass'; f.frequency.value = muffle ? 650 : 16000;
  g.connect(p).connect(f).connect(mon());
  return g;
}
let curve = null;
function distort() {   // hartes Uebersteuern fuer kaputt klingendes Kreischen
  curve ??= Float32Array.from({ length: 1024 }, (_, i) => Math.tanh((i / 512 - 1) * 6));
  const w = audio().createWaveShaper(); w.curve = curve; return w;
}

// Schreie des Bacteria: D Dauer, base Grundtoene, up/at Anstieg, jit/step Springen, fall Abfall bis zum Ende,
// chop Stottern, lfo Flattern [Hz, Tiefe], form Formanten [Q, Start, Mitte, Ende], noise [Frequenz, Lautstaerke]
const SCREAMS = [
  { D: 1.9, base: [300, 317, 451], up: 2.6, at: 0.25, jit: 0.2, step: 0.06, fall: 0.4, chop: [0.12, 0.37], lfo: [24, 80], form: [[5, 700, 2300, 1000], [7, 3100, 3300, 2600]], noise: [2600, 1.6] },   // Kreischen
  { D: 2.6, base: [180, 191, 270], up: 2.2, at: 0.9, jit: 0.05, step: 0.15, fall: 0.5, smooth: true, lfo: [6, 25], form: [[6, 500, 1400, 600], [8, 2600, 2900, 2200]], noise: [1800, 0.8] },   // Heulen
  { D: 1.2, base: [900, 951, 1340], up: 1.6, at: 0.08, jit: 0.1, step: 0.04, fall: 0.55, lfo: [35, 150], form: [[4, 2500, 3800, 2000], [6, 5000, 5200, 4000]], noise: [4500, 1.4] },   // schrill
  { D: 1.4, base: [110, 117, 165], up: 1.8, at: 0.2, jit: 0.3, step: 0.05, fall: 0.2, chop: [0.05, 0.12], lfo: [38, 40], form: [[3, 400, 900, 300], [5, 1200, 1600, 900]], noise: [700, 2.4] },   // Gurgeln
  { D: 1.6, base: [420, 445, 630], up: 1.9, at: 0.1, jit: 0.35, step: 0.03, fall: 0.3, chop: [0.04, 0.09], lfo: [23, 90], form: [[5, 900, 2600, 1400], [7, 3300, 3500, 2800]], noise: [3000, 1.2] },   // Stottern
];
let lastScream = -1;

// Rover-Motor: Brummen + Servo-Surren, durch Tremolo knatternd wie Ketten; laeuft durch, nur die Lautstaerke folgt on
let motor = null;
function makeMotor() {
  const a = audio(), out = a.createGain(), trem = a.createGain(), lfo = a.createOscillator(), depth = a.createGain();
  out.gain.value = 0; trem.gain.value = 0.6; lfo.frequency.value = 11; depth.gain.value = 0.4;
  lfo.connect(depth).connect(trem.gain); trem.connect(out).connect(a.destination);
  const hum = a.createOscillator(), lp = a.createBiquadFilter();
  hum.type = 'sawtooth'; hum.frequency.value = 62; lp.type = 'lowpass'; lp.frequency.value = 500;
  hum.connect(lp).connect(trem);
  const whine = a.createOscillator(), bp = a.createBiquadFilter(), wg = a.createGain(), wob = a.createOscillator(), wd = a.createGain();
  whine.type = 'square'; whine.frequency.value = 780; bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 4; wg.gain.value = 0.25;
  wob.frequency.value = 1.3; wd.gain.value = 40; wob.connect(wd).connect(whine.frequency);   // Servo-Ton schwankt leicht
  whine.connect(bp).connect(wg).connect(trem);
  for (const o of [lfo, hum, whine, wob]) o.start();
  return out;
}
// Golfcart: rollende Reifen auf Teppich – dumpfes Rauschen mit leichtem Holpern, Helligkeit und Lautstaerke folgen dem Tempo (0..1)
let cartMotor = null;
function makeCartMotor() {
  const a = audio(), out = a.createGain(), n = a.sampleRate * 2, buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) d[i] = last = last * 0.97 + (Math.random() * 2 - 1) * 0.05;   // braunes Rauschen: tief und weich
  const src = a.createBufferSource(), lp = a.createBiquadFilter(), bump = a.createGain(), lfo = a.createOscillator(), depth = a.createGain();
  src.buffer = buf; src.loop = true; lp.type = 'lowpass'; lp.frequency.value = 300;
  out.gain.value = 0; bump.gain.value = 0.8; lfo.frequency.value = 6; depth.gain.value = 0.2;
  lfo.connect(depth).connect(bump.gain);   // leichtes Holpern
  src.connect(lp).connect(bump).connect(out).connect(a.destination);
  src.start(); lfo.start();
  return { out, lp, lfo };
}
let lastStatic = 0, dreadOut = null;
export const sfx = {
  crash(vol = 0.2, pan = 0, muffle = false) {   // Rover wird zerdrueckt: Blech knirscht, Teile springen, Elektronik piepst ab
    if (!vol) return;
    const out = chain(vol, pan, muffle);
    for (let i = 0; i < 7; i++) noise(rand(0.05, 0.16), rand(600, 4500), 1.5, 2.2, out, i * rand(0.04, 0.09));
    tone(70, 0.35, 0.6, 'square', 0, out); tone(1900, 0.12, 0.15, 'square', 0.25, out); tone(950, 0.2, 0.12, 'square', 0.37, out);
  },
  rover(on) {
    if (on === (motor?.on ?? false)) return;   // nur bei Wechsel, nicht jedes Bild
    const a = audio();
    motor ??= makeMotor();
    motor.on = on; motor.gain.setTargetAtTime(on ? 0.05 : 0, a.currentTime, 0.08);
  },
  cart(speed) {   // jedes Bild: 0 = steht (still), 1 = Hoechsttempo
    if (!cartMotor && !speed) return;
    const a = audio(), m = cartMotor ??= makeCartMotor(), t = a.currentTime;
    m.out.gain.setTargetAtTime(speed > 0.02 ? 0.02 + speed * 0.04 : 0, t, 0.15);
    if (speed > 0.2 && Math.random() < 0.012 * speed) noise(rand(0.06, 0.12), rand(90, 180), 1, rand(1, 2.5), m.out);   // ab und zu ein Ruckeln (Fuge, Kante)
    m.lp.frequency.setTargetAtTime(200 + speed * 300, t, 0.15); m.lfo.frequency.setTargetAtTime(3 + speed * 6, t, 0.15);
  },
  stamp: () => { noise(0.1, 160, 0.8, 1.2); tone(60, 0.09, 0.35, 'sine'); },
  paper: () => noise(0.14, 2600, 0.6, 0.35),
  click: () => tone(1100, 0.025, 0.05),
  pen: () => noise(0.05, 4200, 1.2, 0.12),   // Kugelschreiber kratzt
  type: () => { noise(0.025, 2200 + Math.random() * 800, 2, 0.35); tone(140, 0.03, 0.15, 'square'); },   // Schreibmaschinen-Anschlag
  ding: () => tone(2100, 0.5, 0.08, 'sine'),                                                              // Glocke am Zeilenende
  shutter: () => { noise(0.03, 3500, 2, 0.4); noise(0.05, 1800, 1.5, 0.3, undefined, 0.07); },   // Ausloeser: klick-klack
  lamp: () => { noise(0.03, 3000, 2, 0.4); tone(180, 0.04, 0.08, 'square', 0.01); },          // Kippschalter
  sip: () => { for (let i = 0; i < 3; i++) noise(0.12, 500 + i * 120, 1.5, 0.25, undefined, i * 0.13); },   // Schluck Kaffee
  radio: () => { tone(1250, 0.08, 0.05); tone(1250, 0.08, 0.05, 'square', 0.14); },
  ring: () => { for (let i = 0; i < 6; i++) tone(i % 2 ? 1300 : 1000, 0.06, 0.04, 'square', i * 0.07); },
  alarm: () => { tone(520, 0.18, 0.05); tone(390, 0.18, 0.05, 'square', 0.2); },
  bang(vol = 0.15, pan = 0, muffle = false) {   // Wesen schlaegt gegen Bretter: dumpfer Schlag, Holz knackt
    if (!vol) return;
    const out = chain(vol, pan, muffle);
    noise(0.14, 380, 1, 2, out); tone(55, 0.16, 0.6, 'sine', 0, out); noise(0.06, 2200, 2, 0.8, out, 0.05);
  },
  hammer: () => { for (let i = 0; i < 3; i++) { noise(0.04, 1500, 1, 0.5, undefined, i * 0.3); tone(150, 0.05, 0.22, 'square', i * 0.3); } },   // Nagel einschlagen
  knock: () => { for (let i = 0; i < 3; i++) tone(70, 0.09, 0.5, 'sine', i * 0.28); },
  portal: () => { tone(80, 0.7, 0.12, 'sawtooth'); tone(55, 0.7, 0.12, 'square', 0.1); },
  scream(vol = 0.15, pan = 0, muffle = false) {             // Bacteria: jedes Mal einer von mehreren Schreien, nie zweimal derselbe hintereinander
    let i; do i = Math.floor(Math.random() * SCREAMS.length); while (i === lastScream);
    lastScream = i;
    const v = SCREAMS[i], a = audio(), t = a.currentTime, D = v.D, out = chain(vol, pan, muffle);
    const env = a.createGain(), sh = distort(), lfo = a.createOscillator(), lg = a.createGain(), dry = a.createGain();
    env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(1, t + 0.05);
    if (v.chop) for (let s = t + 0.15; s < t + D - 0.3; s += rand(...v.chop)) {   // stottert
      env.gain.setValueAtTime(1, s); env.gain.linearRampToValueAtTime(0.1, s + 0.025); env.gain.linearRampToValueAtTime(1, s + 0.06);
    }
    env.gain.setValueAtTime(1, t + D - 0.25); env.gain.exponentialRampToValueAtTime(0.0001, t + D);
    lfo.frequency.value = v.lfo[0] * rand(0.85, 1.15); lg.gain.value = v.lfo[1]; lfo.connect(lg);
    for (const [q, f0, f1, f2] of v.form) {   // Formanten: klingt fast nach Mund
      const bp = a.createBiquadFilter();
      bp.type = 'bandpass'; bp.Q.value = q;
      bp.frequency.setValueAtTime(f0, t); bp.frequency.exponentialRampToValueAtTime(f1, t + Math.min(0.4, D / 3)); bp.frequency.exponentialRampToValueAtTime(f2, t + D);
      sh.connect(bp).connect(env);
    }
    dry.gain.value = 0.2; sh.connect(dry).connect(env); env.connect(out);
    for (const base of v.base) {
      const o = a.createOscillator(), f0 = base * rand(0.9, 1.1), top = f0 * v.up;
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(top, t + v.at);
      for (let s = t + v.at + 0.05; s < t + D; s += v.step) {   // Tonhoehe springt oder gleitet
        const f = top * rand(1 - v.jit, 1 + v.jit) * (1 - v.fall * (s - t) / D);
        v.smooth ? o.frequency.linearRampToValueAtTime(f, s) : o.frequency.setValueAtTime(f, s);
      }
      lg.connect(o.frequency); o.connect(sh); o.start(t); o.stop(t + D);
    }
    lfo.start(t); lfo.stop(t + D);
    noise(D * 0.9, v.noise[0], 1, v.noise[1], out);
  },
  splat(vol = 0.2, pan = 0) {                                // Tod: nasser Klatsch, brechende Knochen, Spritzer und Tropfen
    const a = audio(), t = a.currentTime, out = chain(vol, pan), o = a.createOscillator(), g = a.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.25);
    g.gain.setValueAtTime(1.6, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g).connect(out); o.start(t); o.stop(t + 0.32);
    noise(0.35, 500, 0.7, 3, out);
    noise(0.12, 1800, 1.2, 2.2, out, 0.02);
    noise(0.03, 4200, 3, 2.5, out, 0.05);
    noise(0.03, 3600, 3, 2, out, 0.11);
    for (let i = 0, d = 0.25; i < 8; i++, d += rand(0.06, 0.25)) noise(0.04, rand(1200, 2600), 4, rand(0.6, 1.4), out, d);
  },
  step(vol = 0.1, pan = 0, muffle = false, heavy = false) {  // schwerer, dumpfer Schritt, Knochen knacken, beim Rennen schleifen Klauen
    const a = audio(), t = a.currentTime, out = chain(vol, pan, muffle), o = a.createOscillator(), g = a.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(heavy ? 110 : 80, t); o.frequency.exponentialRampToValueAtTime(35, t + 0.15);
    g.gain.setValueAtTime(1.3, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g).connect(out); o.start(t); o.stop(t + 0.22);
    noise(0.025, 3800, 2.5, 1.4, out, rand(0.01, 0.05));
    if (heavy) noise(0.18, 700, 0.8, 0.7, out, 0.03);
  },
  breath(vol = 0.08, pan = 0, muffle = false, fast = false) { // rasselndes, nasses Atmen mit tiefem Stoehnen; beim Jagen kurz und hechelnd
    const a = audio(), t = a.currentTime, D = fast ? 0.7 : 1.8, out = chain(vol, pan, muffle);
    const n = Math.floor(a.sampleRate * D), buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0), rate = rand(9, 15);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / n) * (Math.sin(2 * Math.PI * rate * i / a.sampleRate) > 0 ? 1 : 0.3);
    const src = a.createBufferSource(), bp = a.createBiquadFilter();
    src.buffer = buf; bp.type = 'bandpass'; bp.frequency.value = fast ? 900 : 450; bp.Q.value = 1.5;
    src.connect(bp).connect(out); src.start(t);
    const o = a.createOscillator(), lp = a.createBiquadFilter(), g = a.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(rand(38, 46), t); o.frequency.linearRampToValueAtTime(rand(30, 36), t + D);
    lp.type = 'lowpass'; lp.frequency.value = 180;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(fast ? 0.4 : 0.7, t + D * 0.4); g.gain.exponentialRampToValueAtTime(0.0001, t + D);
    o.connect(lp).connect(g).connect(out); o.start(t); o.stop(t + D);
  },
  scuttle(vol = 0.1, pan = 0, muffle = false) {             // Moebel-Krabbe rennt: hastiges Holzklappern der Beine, Kratzen ueber den Boden, dazu ein hohes Quietschen
    const out = chain(vol, pan, muffle);
    for (let i = 0, d = 0; i < 6; i++, d += rand(0.015, 0.04)) { noise(0.015, rand(900, 1700), 4, 2, out, d); tone(rand(160, 260), 0.02, 0.5, 'square', d, out); }
    noise(0.14, 3200, 0.7, 0.6, out, 0.02);
    if (Math.random() < 0.35) { const a = audio(), t = a.currentTime, o = a.createOscillator(), g = a.createGain(), sh = distort();   // Holz quietscht wie eine Stimme
      o.type = 'sawtooth'; o.frequency.setValueAtTime(rand(500, 800), t); o.frequency.linearRampToValueAtTime(rand(900, 1400), t + 0.25);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      o.connect(sh).connect(g).connect(out); o.start(t); o.stop(t + 0.32); }
  },
  growl(vol = 0.15, pan = 0, muffle = false, scream = false) {   // Kapitaen: tiefes, kehliges Grollen; scream = lauter, steigt zu einem heiseren Brüllen an
    const a = audio(), t = a.currentTime, D = scream ? rand(1.6, 2.4) : rand(1.2, 2), out = chain(vol, pan, muffle), sh = distort(), lp = a.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = scream ? 1400 : 700; sh.connect(lp).connect(out);
    const am = a.createOscillator(), ag = a.createGain();   // Rasseln in der Kehle: Lautstaerke flattert
    am.frequency.value = rand(18, 28); ag.gain.value = 0.35; am.connect(ag);
    for (const [f, type, v] of [[rand(48, 62), 'sawtooth', 0.6], [rand(71, 90), 'square', 0.3], [rand(96, 120), 'sawtooth', 0.2]]) {
      const o = a.createOscillator(), g = a.createGain(), up = scream ? rand(2.2, 3) : rand(1.1, 1.4);
      o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * up, t + D * 0.4); o.frequency.linearRampToValueAtTime(f * 0.75, t + D);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.2); g.gain.setValueAtTime(v, t + D * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + D);
      ag.connect(g.gain); o.connect(g).connect(sh); o.start(t); o.stop(t + D);
    }
    am.start(t); am.stop(t + D);
    noise(D, scream ? 900 : 380, 0.7, scream ? 1.6 : 1, out);   // heiserer Atem darueber
  },
  wail(vol = 0.15, pan = 0, muffle = false) {                // Still Life: hohes, fast menschliches Heulen hinter Stoff – zittert, bricht nach oben weg, faellt dann ab
    const a = audio(), t = a.currentTime, D = rand(1.1, 1.8), out = chain(vol, pan, muffle), bp = a.createBiquadFilter(), env = a.createGain();
    bp.type = 'bandpass'; bp.Q.value = 3; bp.frequency.setValueAtTime(1100, t); bp.frequency.linearRampToValueAtTime(1700, t + D * 0.3); bp.frequency.linearRampToValueAtTime(800, t + D);   // gedaempft wie durch den Sack
    env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(1, t + 0.08); env.gain.setValueAtTime(1, t + D * 0.7); env.gain.exponentialRampToValueAtTime(0.0001, t + D);
    bp.connect(env).connect(out);
    const vib = a.createOscillator(), vg = a.createGain();   // schnelles, unregelmaessiges Zittern in der Stimme
    vib.frequency.value = rand(9, 14); vg.gain.value = rand(25, 45); vib.connect(vg);
    const f0 = rand(520, 680);
    for (const [k, type, v] of [[1, 'triangle', 0.9], [2.01, 'sine', 0.35], [1.5, 'sawtooth', 0.12]]) {
      const o = a.createOscillator(), g = a.createGain();
      o.type = type; g.gain.value = v;
      o.frequency.setValueAtTime(f0 * k, t); o.frequency.exponentialRampToValueAtTime(f0 * k * 1.45, t + D * 0.25); o.frequency.exponentialRampToValueAtTime(f0 * k * 0.6, t + D);
      vg.connect(o.frequency); o.connect(g).connect(bp); o.start(t); o.stop(t + D);
    }
    vib.start(t); vib.stop(t + D);
    noise(D * 0.8, 2400, 1.5, 0.5, out);   // heiserer Atem
  },
  yell(vol = 0.15, pan = 0, muffle = false) {                // A-Sync: menschlicher Schrei "Aaah" – zwei leicht verstimmte Stimmbaender durch Vokal-Formanten, gedaempft hinter dem Visier
    const a = audio(), t = a.currentTime, D = rand(1, 1.6), out = chain(vol * 0.45, pan, muffle), env = a.createGain(), lp = a.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 3200;   // kein kratziges Zischen oben
    env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(1, t + 0.12); env.gain.setValueAtTime(0.85, t + D * 0.7); env.gain.exponentialRampToValueAtTime(0.0001, t + D);
    env.connect(lp).connect(out);
    const src = a.createGain(), f0 = rand(300, 400);
    for (const [F, Q, v] of [[750, 5, 1], [1150, 7, 0.55], [2500, 9, 0.2]]) {   // Formanten des Vokals "a"
      const bp = a.createBiquadFilter(), g = a.createGain();
      bp.type = 'bandpass'; bp.frequency.setValueAtTime(F * 0.9, t); bp.frequency.linearRampToValueAtTime(F * rand(1, 1.08), t + 0.25);   // Mund geht auf: "ahh"
      bp.Q.value = Q; g.gain.value = v * 2.5;
      src.connect(bp).connect(g).connect(env);
    }
    const vib = a.createOscillator(), vg = a.createGain(), shake = a.createOscillator(), sg = a.createGain();
    vib.frequency.value = rand(5, 6.5); vg.gain.value = f0 * 0.025;   // natuerliches Vibrato
    shake.type = 'square'; shake.frequency.value = rand(17, 23); sg.gain.value = f0 * 0.012;   // unruhige, zitternde Stimme
    vib.connect(vg); shake.connect(sg);
    for (const d of [1, 1.006]) {
      const o = a.createOscillator(), g = a.createGain();
      o.type = 'sawtooth'; g.gain.value = 0.5;
      o.frequency.setValueAtTime(f0 * 0.85 * d, t); o.frequency.exponentialRampToValueAtTime(f0 * 1.25 * d, t + 0.25); o.frequency.exponentialRampToValueAtTime(f0 * 1.1 * d, t + D * 0.7); o.frequency.exponentialRampToValueAtTime(f0 * 0.7 * d, t + D);
      vg.connect(o.frequency); sg.connect(o.frequency); o.connect(g).connect(src); o.start(t); o.stop(t + D);
    }
    for (const x of [vib, shake]) { x.start(t); x.stop(t + D); }
    noise(D * 0.9, 1500, 0.8, 0.25, out);   // Atem in der Stimme
  },
  // Lebensform imitiert Menschen (Nutzer): gestohlene Geraeusche (Schritte, Klopfen, Husten) und Fast-Woerter aus Vokal-Formanten wie yell().
  // Absichtlich leicht falsch: Tonhoehe springt, eine Silbe zieht sich. Liefert die Dauer in s.
  mimic(kind, vol = 0.12, pan = 0, muffle = false) {
    const a = audio(), t = a.currentTime, out = chain(vol, pan, muffle);
    if (kind === 'schritte') { for (let i = 0; i < 6; i++) { noise(0.05, 900, 1.2, 1.6, out, i * 0.42); noise(0.02, 2600, 2, 0.6, out, i * 0.42 + 0.01); } return 2.6; }
    if (kind === 'klopfen') { for (let i = 0; i < 3; i++) { noise(0.06, 350, 1.5, 3, out, i * 0.2); tone(110, 0.08, 0.5, 'sine', i * 0.2, out); } return 0.7; }
    if (kind === 'husten') { for (const d of [0, 0.32, 0.55]) { noise(0.22, 700, 0.9, 2.2, out, d); noise(0.12, 2200, 1, 0.8, out, d); } return 0.9; }
    const V = { a: [750, 1150, 2500], e: [450, 1900, 2600], i: [300, 2300, 3000], o: [450, 850, 2500], u: [325, 700, 2400] };
    const C = { h: [1500, 0.8, 0.5], f: [4200, 1, 0.9], s: [6000, 2, 0.9], l: null, r: null, d: [300, 1, 1.5] };   // Konsonant: Rauschen [Frequenz, Q, Lautstaerke]
    const WORDS = { hallo: ['ha', 'lo'], hilfe: ['hi', 'lfe'], hierher: ['hi', 'rhe', 'e'], hallo2: ['ha', 'lo', 'o'] };   // Silben, letzte Buchstabe = Vokal
    const syl = WORDS[kind] ?? WORDS.hallo, ask = kind !== 'hilfe', f0 = rand(150, 230), env = a.createGain(), src = a.createGain(), lp = a.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 3400;
    env.gain.setValueAtTime(0.0001, t); env.connect(lp).connect(out);
    const bps = [0, 1, 2].map(k => { const bp = a.createBiquadFilter(), g = a.createGain(); bp.type = 'bandpass'; bp.Q.value = 6 + k * 2; g.gain.value = [2.5, 1.4, 0.5][k]; src.connect(bp).connect(g).connect(env); return bp; });
    const oscs = [1, 1.007].map(d => { const o = a.createOscillator(), g = a.createGain(); o.type = 'sawtooth'; g.gain.value = 0.5; o.connect(g).connect(src); o.start(t); return [o, d]; });
    let at = t;
    syl.forEach((s, i) => {
      const last = i === syl.length - 1, L = (last ? rand(0.35, 0.7) : rand(0.16, 0.24)) * (Math.random() < 0.2 ? 1.8 : 1), vow = V[s.at(-1)] ?? V.a;
      for (const c of s.slice(0, -1)) if (C[c]) noise(0.07, C[c][0], C[c][1], C[c][2], out, at - t);   // Konsonant vor dem Vokal
      const v0 = at + (s.length > 1 ? 0.05 : 0);
      bps.forEach((bp, k) => bp.frequency.linearRampToValueAtTime(vow[k] * rand(0.95, 1.05), v0 + 0.04));
      const p = f0 * (ask && last ? 1.35 : 1 - i * 0.05) * (Math.random() < 0.25 ? rand(0.8, 1.25) : 1);   // Frage geht hoch; manchmal springt die Stimme
      for (const [o, d] of oscs) { if (!i) o.frequency.setValueAtTime(p * d, v0); else o.frequency.exponentialRampToValueAtTime(p * d, v0 + 0.06); if (last) o.frequency.exponentialRampToValueAtTime(p * d * (ask ? 1.15 : 0.75), v0 + L); }
      env.gain.setValueAtTime(0.0001, v0); env.gain.exponentialRampToValueAtTime(1, v0 + 0.03); env.gain.setValueAtTime(0.9, v0 + L * 0.8); env.gain.exponentialRampToValueAtTime(0.0001, v0 + L);
      at = v0 + L + 0.03;
    });
    for (const [o] of oscs) o.stop(at + 0.05);
    noise(at - t, 1500, 0.8, 0.15, out);   // Atem in der Stimme
    return at - t;
  },
  patter(vol = 0.08, pan = 0, muffle = false) {              // Still Life: leichter, schneller Schuhschritt auf Teppich, kein Knochenknacken
    const out = chain(vol, pan, muffle);
    noise(0.05, 900, 1.2, 1.6, out);
    noise(0.02, 2600, 2, 0.6, out, 0.01);
  },
  creak(vol = 0.05) {                                       // Moebel-Krabbe steht still: Holz knarzt wie eine Diele, manchmal mit leisem Knacken
    const a = audio(), t = a.currentTime, D = rand(0.35, 0.8), out = chain(vol);
    const o = a.createOscillator(), am = a.createOscillator(), ag = a.createGain(), g = a.createGain(), bp = a.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(rand(70, 110), t); o.frequency.linearRampToValueAtTime(rand(120, 180), t + D);
    am.frequency.value = rand(18, 32); ag.gain.value = 0.5; am.connect(ag).connect(g.gain);   // ruckelndes Reiben
    bp.type = 'bandpass'; bp.frequency.value = rand(700, 1100); bp.Q.value = 3;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.5, t + D * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + D);
    o.connect(bp).connect(g).connect(out); o.start(t); o.stop(t + D); am.start(t); am.stop(t + D);
    if (Math.random() < 0.5) noise(0.02, 2400, 3, 1.5, out, D * rand(0.2, 0.9));
  },
  clicks(vol = 0.05, pan = 0, muffle = false) {             // Knacken der Glieder, unregelmaessig
    const out = chain(vol, pan, muffle);
    for (let i = 0, d = 0; i < 5 + Math.floor(Math.random() * 5); i++, d += rand(0.03, 0.16)) {
      noise(0.02, rand(2500, 5500), 3, 2.5, out, d);
      if (Math.random() < 0.5) tone(rand(60, 110), 0.03, 0.8, 'square', d, out);
    }
  },
  dread(level) {                                             // Bacteria in der Naehe: tiefes, schwebendes Brummen + hohes Pfeifen, Lautstaerke = Angst (0..1)
    if ((!ac && !level) || (ac && ac.currentTime < monMuteUntil)) return;
    const a = audio();
    if (!dreadOut) {
      dreadOut = a.createGain(); dreadOut.gain.value = 0; dreadOut.connect(mon());
      for (const [f, type, v, cut] of [[41, 'sawtooth', 0.6, 200], [58, 'sawtooth', 0.4, 200], [61.7, 'sine', 0.6, 400], [1864, 'sine', 0.02, 4000], [1977, 'sine', 0.02, 4000]]) {
        const o = a.createOscillator(), lp = a.createBiquadFilter(), g = a.createGain(), lfo = a.createOscillator(), lg = a.createGain();
        o.type = type; o.frequency.value = f; lp.type = 'lowpass'; lp.frequency.value = cut; g.gain.value = v;
        lfo.frequency.value = rand(0.1, 0.4); lg.gain.value = f * 0.02; lfo.connect(lg).connect(o.frequency);   // schwebt
        o.connect(lp).connect(g).connect(dreadOut); o.start(); lfo.start(); dreadOsc.push(o, lfo);
      }
    }
    dreadOut.gain.setTargetAtTime(level * 0.14, a.currentTime, 0.5);
  },
  heart(vol = 0.1) {                                         // Herzschlag: zwei dumpfe Schlaege
    for (const [d, k] of [[0, 1], [0.16, 0.7]]) {
      const a = audio(), t = a.currentTime + d, o = a.createOscillator(), g = a.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.12);
      g.gain.setValueAtTime(vol * k, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.connect(g).connect(mon()); o.start(t); o.stop(t + 0.2);
    }
  },
  cutMonster(sec = 3) {                                      // Tod: alle Monster-Geraeusche sofort aus, fuer sec Sekunden still
    if (!ac) return;
    monBus?.disconnect(); monBus = null;
    dreadOsc.forEach(o => o.stop()); dreadOsc = []; dreadOut = null;
    monMuteUntil = ac.currentTime + sec;
  },
  hiss(dur = 3, vol = 0.03) {                                // leises Fernsehrauschen
    const a = audio(), t = a.currentTime, n = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    src.buffer = buf; f.type = 'highpass'; f.frequency.value = 1200;
    g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + dur - 0.3); g.gain.linearRampToValueAtTime(0, t + dur);
    src.connect(f).connect(g).connect(a.destination); src.start(t);
  },
  street(kind) {                                             // Rotes Draussen (main.js ambience): Geraeusche einer leeren Vorstadt in der Halle, weit weg
    const a = audio(), t = a.currentTime, out = a.createGain(), p = a.createStereoPanner(), side = Math.random() < 0.5 ? -1 : 1;
    p.pan.value = side * rand(0.2, 0.8); out.connect(p).connect(a.destination);
    if (kind === 'car') {   // Auto faehrt durch einen der Tunnel: Rauschen schwillt an und ab, Motor faellt beim Vorbeifahren (Doppler), wandert von Seite zu Seite
      const D = rand(4, 6), n = Math.floor(a.sampleRate * D), buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      const src = a.createBufferSource(), f = a.createBiquadFilter(), o = a.createOscillator(), og = a.createGain(), g = a.createGain(), echo = a.createDelay(), fb = a.createGain();
      src.buffer = buf; f.type = 'lowpass'; f.frequency.setValueAtTime(250, t); f.frequency.linearRampToValueAtTime(900, t + D / 2); f.frequency.linearRampToValueAtTime(220, t + D);
      o.type = 'sawtooth'; o.frequency.setValueAtTime(rand(90, 110), t); o.frequency.linearRampToValueAtTime(o.frequency.value * 0.93, t + D * 0.45); o.frequency.linearRampToValueAtTime(o.frequency.value * 0.72, t + D * 0.6); og.gain.value = 0.12;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + D / 2); g.gain.exponentialRampToValueAtTime(0.0001, t + D);
      p.pan.setValueAtTime(-side * 0.9, t); p.pan.linearRampToValueAtTime(side * 0.9, t + D);
      echo.delayTime.value = 0.09; fb.gain.value = 0.45;   // Tunnelhall
      src.connect(f); o.connect(og).connect(f); f.connect(g).connect(out); g.connect(echo).connect(fb).connect(echo); echo.connect(out);
      src.start(t); o.start(t); o.stop(t + D);
    } else if (kind === 'sprinkler') {   // Rasensprenger in einem Garten: tickt in Schritten herum, dann schnell zurueck
      const k = Math.floor(rand(8, 14));
      for (let i = 0; i < k; i++) noise(0.05, 5200, 0.8, 0.05, out, i * 0.17);
      for (let i = 0; i < 18; i++) noise(0.025, 4600, 0.8, 0.035, out, k * 0.17 + 0.1 + i * 0.035);
    } else if (kind === 'chime') {   // Windspiel an einer Veranda, obwohl hier kein Wind geht
      const N = [84, 86, 88, 91, 93, 96];
      for (let i = 0, d = 0; i < 3 + Math.floor(Math.random() * 4); i++, d += rand(0.15, 0.6)) tone(hz(N[Math.floor(Math.random() * N.length)]), 2.6, 0.018, 'sine', d, out);
    } else if (kind === 'buzz') {   // rote Laterne summt und setzt kurz aus
      const o = a.createOscillator(), o2 = a.createOscillator(), f = a.createBiquadFilter(), g = a.createGain(), D = rand(1.2, 2.4);
      o.type = o2.type = 'sawtooth'; o.frequency.value = 100; o2.frequency.value = 200.6; f.type = 'bandpass'; f.frequency.value = 400; f.Q.value = 1.2;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.02, t + 0.2);
      for (let x = t + 0.3; x < t + D - 0.2; x += rand(0.08, 0.3)) g.gain.setValueAtTime(Math.random() < 0.3 ? 0.002 : 0.02, x);   // Flackern
      g.gain.linearRampToValueAtTime(0.0001, t + D);
      o.connect(f); o2.connect(f); f.connect(g).connect(out); o.start(t); o2.start(t); o.stop(t + D); o2.stop(t + D);
    }
  },
  static(v) {                                                // Funkrauschen beim Drehen, hoechstens alle 60 ms
    const now = performance.now();
    if (v > 0.02 && now - lastStatic > 60) { lastStatic = now; noise(0.09, 1900, 0.3, 0.6 * v); }
  },
};

// ---------- Musik: wird live erzeugt, ein Stueck pro Ort ----------
const hz = m => 440 * 2 ** ((m - 69) / 12);   // MIDI-Notennummer -> Frequenz
// eine Note: weicher Einsatz (attack), dann ausklingen
function note(out, m, t, dur, vol, type = 'sine', attack = 0.01, detune = 0) {
  const a = audio(), o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.value = hz(m); o.detune.value = detune;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t); o.stop(t + dur + 0.05);
}

// leises Ticken (Hi-Hat / Schreibmaschine): kurzes, hoch gefiltertes Rauschen
let hatBuf = null;
function hat(out, t, vol) {
  const a = audio();
  if (!hatBuf) {
    hatBuf = a.createBuffer(1, Math.floor(a.sampleRate * 0.04), a.sampleRate);
    const d = hatBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
  }
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  src.buffer = hatBuf; f.type = 'highpass'; f.frequency.value = 6000; g.gain.value = vol;
  src.connect(f).connect(g).connect(out);
  src.start(t);
}

// Buero: Fahrstuhlmusik – weicher Bossa mit Jazz-Akkorden (Cmaj7 – Am7 – Dm7 – G7), E-Piano-Begleitung,
// Vibraphon-Melodie, leiser Besen auf den Offbeats, geswingt
const OFFICE_CHORDS = [[60, 64, 67, 71], [57, 60, 64, 67], [57, 60, 62, 65], [55, 59, 62, 65]];
const OFFICE_ROOTS = [36, 45, 38, 43];
const BOSSA = { 0: 0, 3: 7, 4: 7, 7: 0 };   // Bass-Schritt -> Intervall (Grundton / Quinte)
const OFFICE_LEAD = [76, null, 74, 76, null, 79, null, null, 76, null, 72, null, 69, null, null, null,
                     72, null, 74, null, 77, 76, 74, null, 74, null, 71, null, 67, null, null, null];
// Backrooms: duester und gruselig – tiefe Halbton-Reibung als Dauerbrummen, langsam anschwellende Tritonus-Flaechen,
// vereinzelte schiefe hohe Toene im Hall und ab und zu ein tiefes Grollen; keine Melodie
const BR_ROOTS = [36, 37, 35, 36];
const BR_HIGH = [80, 81, 85, 86, 91];
// Buero 2: Wartezimmer – langsam absteigende Akkorde (Fmaj7 – Em7 – Dm7 – Cmaj7), Marimba-Arpeggio, weiche Flaeche
const WAIT_CHORDS = [[65, 69, 72, 76], [64, 67, 71, 74], [62, 65, 69, 72], [60, 64, 67, 71]];
const WAIT_ROOTS = [41, 40, 38, 36];
const WAIT_ARP = [0, 1, 2, 3, 2, 1, 0, 1];
const WAIT_LEAD = [81, null, null, 79, 77, null, 76, null, 79, null, null, 77, 76, null, 74, null,
                   77, null, null, 76, 74, null, 72, null, 76, null, 74, null, 72, null, null, null];
// Buero 3: Telefon-Warteschleife – Muzak in B-Dur (Bbmaj7 – Gm7 – Cm7 – F7), laufender Bass, Offbeat-Akkorde, Floete
const HOLD_CHORDS = [[58, 62, 65, 69], [55, 58, 62, 65], [60, 63, 67, 70], [57, 60, 63, 65]];
const HOLD_ROOTS = [34, 43, 36, 41];
const HOLD_BASS = { 0: 0, 2: 7, 4: 12, 6: 7 };
const HOLD_LEAD = [74, null, 77, null, 81, null, 79, 77, 74, null, null, null, 70, null, 74, null,
                   75, null, 79, null, 82, null, 79, 75, 77, null, null, null, null, null, null, null];
// Biome der Zufallsteile (brmap.js): je eigene Tonart und Klangfarbe
const CL_CHORDS = [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]];   // Classic: Am – F – C – G, leiernd
const CL_LOOP = [69, 72, 74, 72, 67];
const HS_BOX = [76, null, 79, 83, null, 81, 79, null, 76, null, 74, 76, null, 71, null, null];   // Haushalt: Spieluhr
const HS_CHORDS = [[60, 64, 67], [65, 69, 72], [67, 71, 74], [60, 64, 67]], HS_ROOTS = [48, 53, 55, 48];
const GE_CHORDS = [[57, 60, 64], [62, 65, 69], [52, 56, 59], [57, 60, 64]];   // Gemaelde-Galerie: Am – Dm – E – Am
const GA_CHORDS = [[62, 66, 69, 73], [67, 71, 74, 78]];   // Galerie: Dmaj7 – Gmaj7
const SC_SCALE = [60, 62, 64, 65, 67, 69, 71, 72];   // Klassenzimmer: C-Dur-Tonleiter zum Ueben
const FL_CHORDS = [[53, 57, 60, 64], [50, 53, 57, 60]];   // Fliesenbad: Fmaj7 – Dm7
const SP_TUNE = [72, 74, 76, 79, 76, 74, 72, -1, 69, 72, 74, 72, 69, 67, -1, -1];   // Spielzimmer: Kinderlied-Melodie (Pentatonik), -1 = Pause
const MZ_TUNE = [60, 64, 67, 72, 71, 67, 64, 62, 60, 62, 64, 65, 67, 65, 64, 62];   // Musik-Zone: Schlager-Melodie, wird falsch nachgespielt

// Pro Ort mehrere Stuecke; len = Laenge in Schritten, danach folgt zufaellig ein anderes Stueck desselben Orts
const TRACKS = {
  office: [
    { // Fahrstuhl-Bossa (~2 min)
      step: 0.24, len: 512, vol: 0.05, cutoff: 2200, echo: [0.36, 0.2],
      play(out, i, t) {
        const bar = Math.floor(i / 8) % 4, ch = OFFICE_CHORDS[bar], s = i % 8;
        if (i % 2) t += 0.06;                                                                              // Swing
        if (s in BOSSA) note(out, OFFICE_ROOTS[bar] + BOSSA[s], t, 0.5, 0.26, 'sine', 0.02);              // Bossa-Bass
        if (s === 0 || s === 3 || s === 6) for (const m of ch) note(out, m, t, s ? 0.4 : 1.6, 0.035, 'sine', 0.03, 4);   // E-Piano
        if (i % 2) hat(out, t, 0.02);                                                                      // Besen
        const m = OFFICE_LEAD[i % 32];
        if (m && Math.floor(i / 32) % 2) { note(out, m, t, 1.2, 0.06, 'sine', 0.01); note(out, m + 12, t, 0.4, 0.012, 'triangle', 0.01); }   // Vibraphon
      },
    },
    { // Wartezimmer (~2 min)
      step: 0.32, len: 384, vol: 0.05, cutoff: 1800, echo: [0.48, 0.25],
      play(out, i, t) {
        const bar = Math.floor(i / 8) % 4, ch = WAIT_CHORDS[bar], s = i % 8;
        if (s === 0) { note(out, WAIT_ROOTS[bar], t, 2, 0.24, 'sine', 0.02); for (const m of ch) note(out, m, t, 2.6, 0.022, 'sine', 0.4, -3); }   // Bass + Flaeche
        if (s === 4) note(out, WAIT_ROOTS[bar] + 7, t, 1.2, 0.18, 'sine', 0.02);
        note(out, ch[WAIT_ARP[s]] + 12, t, 0.5, 0.03, 'triangle', 0.005);                                  // Marimba
        const m = WAIT_LEAD[i % 32];
        if (m && Math.floor(i / 32) % 2) note(out, m, t, 1, 0.05, 'sine', 0.02);                          // Melodie
      },
    },
    { // Telefon-Warteschleife (~1,5 min)
      step: 0.22, len: 384, vol: 0.045, cutoff: 2600, echo: [0.33, 0.18],
      play(out, i, t) {
        const bar = Math.floor(i / 8) % 4, ch = HOLD_CHORDS[bar], s = i % 8;
        if (s in HOLD_BASS) note(out, HOLD_ROOTS[bar] + HOLD_BASS[s], t, 0.4, 0.24, 'triangle', 0.01);   // laufender Bass
        if (s === 2 || s === 6) for (const m of ch) note(out, m, t, 0.25, 0.03, 'square', 0.01);         // Offbeat-Akkorde
        hat(out, t, i % 2 ? 0.012 : 0.022);
        const m = HOLD_LEAD[i % 32];
        if (m && Math.floor(i / 32) % 2) note(out, m, t, 0.6, 0.05, 'sine', 0.03, Math.sin(i) * 6);       // Floete
      },
    },
  ],
  backrooms: [
    { // Brummen und Tritonus (~1,5 min)
      step: 1, len: 96, vol: 0.07, cutoff: 900, echo: [0.9, 0.55],
      play(out, i, t) {
        const r = BR_ROOTS[Math.floor(i / 16) % 4];
        if (i % 16 === 0) {
          note(out, r, t, 17, 0.3, 'triangle', 4);  note(out, r + 1, t, 17, 0.18, 'triangle', 4, 6);   // Halbton-Reibung
        }
        if (i % 8 === 4) for (const m of [r + 12, r + 18]) { note(out, m, t, 9, 0.05, 'sawtooth', 5, -9); note(out, m, t, 9, 0.05, 'sawtooth', 5, 9); }   // Tritonus-Schwellung
        if (Math.random() < 0.12) note(out, BR_HIGH[Math.floor(Math.random() * BR_HIGH.length)], t, 3, 0.04, 'sine', 0.8, (Math.random() - 0.5) * 40);   // schiefer Ton
        if (Math.random() < 0.05) note(out, 26, t, 5, 0.35, 'sine', 1.5);                                // Grollen
      },
    },
    { // Neonroehren: Netzbrummen, Flackern und weit entfernte, verstimmte Fahrstuhlmusik (~1,5 min)
      step: 0.5, len: 192, vol: 0.06, cutoff: 1200, echo: [0.7, 0.5],
      play(out, i, t) {
        if (i % 32 === 0) { note(out, 35, t, 17, 0.22, 'sawtooth', 3); note(out, 47, t, 17, 0.06, 'sawtooth', 3, 8); }   // Brummen
        if (Math.random() < 0.04) for (let k = 0; k < 4; k++) hat(out, t + k * 0.05, 0.06);           // Flackern
        const m = OFFICE_LEAD[(i / 2) % 32];
        if (i % 2 === 0 && m && Math.floor(i / 64) % 2) note(out, m - 12, t, 2.5, 0.025, 'sine', 0.3, -35 + Math.random() * 20);   // ferne Melodie
      },
    },
    { // Leere: tiefer Quint-Bordun, Herzschlag, vereinzelte reibende hohe Toene (~1,5 min)
      step: 1, len: 96, vol: 0.07, cutoff: 700, echo: [1.3, 0.6],
      play(out, i, t) {
        if (i % 24 === 0) { note(out, 31, t, 25, 0.3, 'triangle', 6); note(out, 38, t, 25, 0.12, 'triangle', 6, -7); }   // Bordun
        if (i % 6 === 0) { note(out, 33, t, 0.4, 0.4, 'sine', 0.01); note(out, 33, t + 0.3, 0.4, 0.28, 'sine', 0.01); }   // Herzschlag
        if (Math.random() < 0.08) { const h = 79 + Math.floor(Math.random() * 6); note(out, h, t, 4, 0.03, 'sine', 1.5); note(out, h + 1, t + 0.5, 4, 0.025, 'sine', 1.5); }   // Reibung
      },
    },
  ],
  classic: [
    { // Vergilbte Tapete: Moll-Akkorde, die wie ein altes Band leiern, darunter Neonbrummen (~1,5 min)
      step: 0.5, len: 192, vol: 0.06, cutoff: 1100, echo: [0.6, 0.45],
      play(out, i, t) {
        const ch = CL_CHORDS[Math.floor(i / 16) % 4], wob = Math.sin(i * 0.3) * 18;
        if (i % 16 === 0) { for (const m of ch) note(out, m, t, 9, 0.03, 'triangle', 1.5, wob); note(out, ch[0] - 24, t, 8, 0.2, 'sine', 1); }
        if (i % 32 === 0) note(out, 35, t, 17, 0.12, 'sawtooth', 2);                                     // Brummen
        if (i % 4 === 2 && Math.floor(i / 64) % 2) note(out, ch[(i >> 2) % 3] + 12, t, 1.5, 0.025, 'sine', 0.05, wob);
      },
    },
    { // Muster: fuenf Toene immer wieder, alle 40 Schritte einer daneben, Roehren knacken (~1,5 min)
      step: 0.3, len: 320, vol: 0.05, cutoff: 1600, echo: [0.45, 0.4],
      play(out, i, t) {
        if (i % 2 === 0) note(out, CL_LOOP[(i >> 1) % 5] + (i % 40 >= 36 ? 1 : 0), t, 0.8, 0.04, 'triangle', 0.01);
        if (i % 20 === 0) note(out, 40, t, 7, 0.18, 'sine', 1);
        if (Math.random() < 0.03) for (let k = 0; k < 3; k++) hat(out, t + k * 0.06, 0.05);
      },
    },
  ],
  haus: [
    { // Spieluhr im leeren Zimmer: zieht mit jeder Runde weiter schief (~1,3 min)
      step: 0.42, len: 192, vol: 0.05, cutoff: 3000, echo: [0.5, 0.45],
      play(out, i, t) {
        const m = HS_BOX[i % 16];
        if (m) note(out, m, t, 1.6, 0.05, 'triangle', 0.005, (i % 64) * 0.8);
        if (i % 16 === 0) note(out, 52, t, 6, 0.06, 'sine', 0.5);
      },
    },
    { // Fernseher im Nebenzimmer: froehliche Akkorde, dumpf durch die Wand, setzt immer wieder aus (~1,5 min)
      step: 0.25, len: 384, vol: 0.06, cutoff: 500, echo: [0.3, 0.2],
      play(out, i, t) {
        if (Math.floor(i / 64) % 3 === 2) return;
        const bar = Math.floor(i / 8) % 4, s = i % 8;
        if (s === 0 || s === 4) note(out, HS_ROOTS[bar], t, 0.5, 0.25, 'triangle', 0.01);
        if (s === 2 || s === 6) for (const m of HS_CHORDS[bar]) note(out, m, t, 0.3, 0.04, 'square', 0.01);
      },
    },
  ],
  schule: [
    { // Uebungsstunde: jemand spielt weit weg Tonleitern auf einem verstimmten Klavier, rauf, runter, eine Stufe hoeher (~1,5 min)
      step: 0.45, len: 192, vol: 0.05, cutoff: 1800, echo: [0.6, 0.45],
      play(out, i, t) {
        const k = i % 16, m = SC_SCALE[k < 8 ? k : 15 - k] + (Math.floor(i / 16) % 3) * 2;
        if (Math.floor(i / 32) % 4 !== 3) note(out, m, t, 1.2, 0.05, 'triangle', 0.005, (i * 7) % 30 - 15);
        if (k === 0) note(out, m - 24, t, 4, 0.08, 'sine', 0.02);
      },
    },
    { // Leere Klasse: Neon summt, irgendwann schrillt die Pausenklingel, Kreide quietscht (~1,5 min)
      step: 0.5, len: 192, vol: 0.06, cutoff: 2400, echo: [0.5, 0.35],
      play(out, i, t) {
        if (i % 32 === 0) note(out, 41, t, 17, 0.12, 'sawtooth', 2);
        if (i % 96 === 40) for (let k = 0; k < 40; k++) note(out, 88, t + k * 0.04, 0.04, 0.015, 'square', 0.002);   // Klingel
        if (Math.random() < 0.04) note(out, 100 + Math.floor(Math.random() * 3), t, 0.3, 0.01, 'sawtooth', 0.02);   // Kreide
        if (i % 8 === 4 && Math.random() < 0.5) note(out, SC_SCALE[Math.floor(Math.random() * 8)] + 12, t, 2, 0.02, 'sine', 0.3);
      },
    },
  ],
  buero: [
    { // Warteschleife ohne Anrufer: die Muzak zerfaellt, je laenger sie laeuft (~1,5 min)
      step: 0.3, len: 320, vol: 0.045, cutoff: 1400, echo: [0.4, 0.3],
      play(out, i, t) {
        if (Math.random() < i / 640) return;
        const bar = Math.floor(i / 8) % 4, s = i % 8, m = HOLD_LEAD[i % 32];
        if (s in HOLD_BASS) note(out, HOLD_ROOTS[bar] + HOLD_BASS[s], t, 0.4, 0.2, 'triangle', 0.01, -20);
        if (s === 2 || s === 6) for (const c of HOLD_CHORDS[bar]) note(out, c, t, 0.25, 0.025, 'square', 0.01, -25);
        if (m) note(out, m, t, 0.6, 0.04, 'sine', 0.03, -30);
      },
    },
    { // Grossraum nach Feierabend: Lueftung, irgendwo klingelt ein Telefon, Tastenklappern (~1,5 min)
      step: 0.5, len: 192, vol: 0.06, cutoff: 1800, echo: [0.7, 0.4],
      play(out, i, t) {
        if (i % 32 === 0) { note(out, 38, t, 17, 0.2, 'sawtooth', 3); note(out, 45, t, 17, 0.05, 'sine', 3); }
        if (i % 48 === 10 || i % 48 === 14) for (let k = 0; k < 16; k++) note(out, k % 2 ? 84 : 83, t + k * 0.05, 0.05, 0.02, 'square', 0.002);
        if (Math.random() < 0.06) for (let k = 0; k < 5; k++) hat(out, t + k * 0.09 + Math.random() * 0.04, 0.03);
      },
    },
  ],
  gemaelde: [
    { // Painting Gallery: langsamer Walzer wie aus einer alten Spieluhr, leicht verstimmt (~1,5 min)
      step: 0.45, len: 192, vol: 0.05, cutoff: 2200, echo: [0.6, 0.4],
      play(out, i, t) {
        const ch = GE_CHORDS[Math.floor(i / 12) % 4], b = i % 3;
        if (b === 0) note(out, ch[0] - 12, t, 1.2, 0.08, 'triangle', 0.01);
        else note(out, ch[1 + (b === 2)], t, 0.5, 0.03, 'triangle', 0.01, -12);
        if (i % 6 === 0 && Math.random() < 0.6) note(out, ch[Math.floor(Math.random() * 3)] + 12, t, 1.8, 0.035, 'sine', 0.005, -18 + Math.random() * 10);
      },
    },
  ],
  galerie: [
    { // Leerer Saal: einzelne Klaviertoene in sehr viel Hall (~1,5 min)
      step: 0.6, len: 160, vol: 0.06, cutoff: 2600, echo: [1.1, 0.55],
      play(out, i, t) {
        const ch = GA_CHORDS[Math.floor(i / 16) % 2];
        if (i % 16 === 0) note(out, ch[0] - 12, t, 6, 0.12, 'sine', 0.01);
        if (i % 3 === 0 && Math.random() < 0.7) note(out, ch[Math.floor(Math.random() * ch.length)], t, 3, 0.05, 'sine', 0.005);
      },
    },
    { // Strahler: lange hohe Streicherflaeche, kaum Bewegung, leises Summen (~1,5 min)
      step: 1, len: 96, vol: 0.05, cutoff: 1500, echo: [1.4, 0.5],
      play(out, i, t) {
        if (i % 12 === 0) for (const m of GA_CHORDS[Math.floor(i / 12) % 2]) { note(out, m + 12, t, 13, 0.02, 'sawtooth', 4, -6); note(out, m + 12, t, 13, 0.02, 'sawtooth', 4, 6); }
        if (Math.random() < 0.05) note(out, 98, t, 2, 0.015, 'sine', 0.5);
      },
    },
  ],
  fliesen: [
    { // Becken: warme schwebende Flaeche, Tropfen im Hall (~1,5 min)
      step: 0.5, len: 192, vol: 0.06, cutoff: 2000, echo: [0.9, 0.6],
      play(out, i, t) {
        if (i % 16 === 0) for (const m of FL_CHORDS[Math.floor(i / 16) % 2]) note(out, m, t, 9, 0.03, 'sine', 2.5, Math.sin(i) * 8);
        if (Math.random() < 0.15) note(out, 88 + Math.floor(Math.random() * 10), t, 0.12, 0.05, 'sine', 0.002);   // Tropfen
      },
    },
    { // Hallenbad: Choraltoene, ein fernes Glockenspiel (~1,5 min)
      step: 0.75, len: 128, vol: 0.055, cutoff: 1300, echo: [1.2, 0.6],
      play(out, i, t) {
        const m = FL_CHORDS[Math.floor(i / 8) % 2];
        if (i % 8 === 0) { note(out, m[0] - 12, t, 7, 0.15, 'sine', 2); note(out, m[2], t, 7, 0.03, 'triangle', 2, 10); note(out, m[3], t, 7, 0.03, 'triangle', 2, -10); }
        if (i % 12 === 6) note(out, FL_CHORDS[0][Math.floor(Math.random() * 4)] + 24, t, 3, 0.03, 'triangle', 0.005);
      },
    },
  ],
  spielzimmer: [
    { // Spieluhr: Kinderlied, leicht verstimmt, wird mal langsamer (~1,5 min)
      step: 0.45, len: 200, vol: 0.06, cutoff: 3000, echo: [0.7, 0.45],
      play(out, i, t) {
        const m = SP_TUNE[i % 16], off = Math.floor(i / 32) * 7;   // jede Runde etwas falscher
        if (m > 0 && Math.random() < 0.93) note(out, m, t, 1.2, 0.06, 'triangle', 0.003, off);
        if (i % 8 === 0) note(out, 48 + (i % 16 ? 7 : 0), t, 3, 0.04, 'sine', 0.02);
      },
    },
    { // Leere Halle: Xylophon-Toene weit auseinander, Neonbrummen (~1,5 min)
      step: 0.8, len: 120, vol: 0.05, cutoff: 2200, echo: [1.0, 0.55],
      play(out, i, t) {
        if (i % 5 === 0 && Math.random() < 0.8) note(out, SP_TUNE[Math.floor(Math.random() * 7)] + 12, t, 1.5, 0.04, 'sine', 0.002);
        if (i % 20 === 0) note(out, 31, t, 16, 0.03, 'sawtooth', 1);   // Brummen
      },
    },
  ],
  musik: [
    { // Falsche Kopie: froehliche Melodie, Toene rutschen weg, Tempo stolpert (~1,5 min)
      step: 0.3, len: 300, vol: 0.055, cutoff: 2600, echo: [0.45, 0.35],
      play(out, i, t) {
        if (Math.random() < 0.08) return;   // Ausfaelle wie ein haengendes Band
        const m = MZ_TUNE[i % 16] + (Math.random() < 0.12 ? (Math.random() < 0.5 ? 1 : -1) : 0);   // manchmal ein Halbton daneben
        note(out, m, t, 0.35, 0.05, 'square', 0.005, Math.sin(i * 0.37) * 25);
        if (i % 4 === 0) note(out, MZ_TUNE[(i >> 2) % 16] - 24, t, 0.8, 0.07, 'triangle', 0.01);
      },
    },
    { // Durch die Wand: dumpfe Bassschlaege und Fetzen einer Melodie (~1,5 min)
      step: 0.4, len: 220, vol: 0.06, cutoff: 700, echo: [0.6, 0.4],
      play(out, i, t) {
        if (i % 4 === 0) note(out, 36, t, 0.3, 0.12, 'sine', 0.002);
        if (i % 8 === 6) note(out, 38, t, 0.25, 0.05, 'sawtooth', 0.002);
        if (i % 32 >= 16 && i % 2 === 0) note(out, MZ_TUNE[(i >> 1) % 16] - 12, t, 0.6, 0.04, 'sawtooth', 0.01, -30);
      },
    },
  ],
};
TRACKS.wartung = [   // Wartungs-Zone: Maschinen statt Melodie
  { // Lueftung: tiefes Brummen, langsam schwankend, ab und zu ein Metallschlag weit weg (~1,5 min)
    step: 0.5, len: 180, vol: 0.06, cutoff: 900, echo: [0.8, 0.5],
    play(out, i, t) {
      if (i % 16 === 0) note(out, 28, t, 9, 0.06, 'sawtooth', 1.5, Math.sin(i * 0.1) * 20);
      if (Math.random() < 0.04) note(out, 52 + Math.floor(Math.random() * 6), t, 0.6, 0.05, 'square', 0.001);
    },
  },
  { // Rohre: Tropfen und klopfende Leitungen im Takt, der immer wieder aussetzt (~1,5 min)
    step: 0.35, len: 260, vol: 0.05, cutoff: 1400, echo: [0.55, 0.45],
    play(out, i, t) {
      if (i % 64 >= 48) return;   // Pause, als wuerde etwas abschalten
      if (i % 3 === 0) note(out, 40, t, 0.15, 0.08, 'triangle', 0.001);
      if (Math.random() < 0.1) note(out, 76 + Math.floor(Math.random() * 5), t, 0.2, 0.03, 'sine', 0.001);
    },
  },
];
TRACKS.commercial = [   // Commercial Office: Neon-Summen, irgendwo laeuft ein Kopierer an und stoppt
  { step: 0.25, len: 360, vol: 0.05, cutoff: 1200, echo: [0.6, 0.45],
    play(out, i, t) {
      if (i % 32 === 0) note(out, 47, t, 8.5, 0.04, 'sawtooth', 1);
      if (i % 96 >= 40 && i % 96 < 64 && i % 2 === 0) note(out, 60 + (i % 4 ? 0 : 7), t, 0.12, 0.03, 'square', 0.002);   // Kopierer: gleichmaessiges Klacken
    },
  },
];
TRACKS.kopie = [   // Kopie-Zone (Still Life Area): fast Stille, dunkles Summen, selten ein Knarren weit weg
  { step: 0.5, len: 180, vol: 0.05, cutoff: 600, echo: [0.9, 0.6],
    play(out, i, t) {
      if (i % 24 === 0) note(out, 33, t, 11, 0.05, 'sine', 2);
      if (Math.random() < 0.02) note(out, 45 + Math.floor(Math.random() * 4), t, 1.2, 0.03, 'sawtooth', 0.4, -30);
    },
  },
];
TRACKS.draussen = [   // Rotes Draussen: leere Vorstadt in einer Halle, nachts
  { // Hallenwind: tiefer, schwankender Ton, ganz leise das Summen der Laternen (~1,5 min)
    step: 0.5, len: 180, vol: 0.05, cutoff: 700, echo: [0.9, 0.55],
    play(out, i, t) {
      if (i % 12 === 0) note(out, 31 + (i % 48 < 24 ? 0 : 1), t, 7, 0.06, 'sawtooth', 2, Math.sin(i * 0.07) * 25);
      if (i % 4 === 0) note(out, 67, t, 1.8, 0.01, 'square', 0.3, 8);
    },
  },
  { // Ferne Spieluhr aus einem der Haeuser, bricht immer wieder ab (~1,5 min)
    step: 0.45, len: 200, vol: 0.04, cutoff: 1800, echo: [0.7, 0.5],
    play(out, i, t) {
      const TUNE = [72, 76, 79, 76, 74, 72, -1, -1, 71, 74, 77, 74, 72, -1, -1, -1];
      if (i % 64 >= 40) return;   // Stille, als waere die Feder abgelaufen
      const m = TUNE[i % TUNE.length];
      if (m > 0) note(out, m, t, 0.5, 0.05, 'triangle', 0.005, -15 - (i % 64));
    },
  },
  { // Radio aus einem offenen Fenster: langsame Schnulze in Dur, das Band leiert, ab und zu Rauschen statt Musik (~2 min)
    step: 0.4, len: 300, vol: 0.045, cutoff: 1100, echo: [0.6, 0.45],
    play(out, i, t) {
      const bar = Math.floor(i / 8) % 4, ch = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]][bar], wob = Math.sin(i * 0.23) * 22 - 10;   // C – Am – F – G, leiernd
      if (i % 96 >= 80) { if (i % 2 === 0) hat(out, t, 0.05); return; }   // Senderrauschen
      if (i % 8 === 0) { for (const m of ch) note(out, m, t, 3, 0.03, 'triangle', 0.08, wob); note(out, ch[0] - 24, t, 2.6, 0.08, 'sine', 0.02, wob); }
      if (i % 8 === 4) for (const m of ch) note(out, m, t, 1.2, 0.02, 'triangle', 0.05, wob);
      const m = [76, -1, 74, 72, -1, -1, 72, 69][i % 8];
      if (m > 0 && Math.floor(i / 32) % 2) note(out, m - (bar === 2 ? 5 : 0), t, 0.9, 0.035, 'sine', 0.02, wob);
    },
  },
];
const WN_TUNE = [76, 74, 72, 74, 76, 76, 76, -1, 74, 74, 76, 79, 77, 76, 74, -1];   // Weihnachts-Zone: einfache eigene Glockenmelodie, -1 = Pause
TRACKS.weihnacht = [   // Weihnachts-Zone (Film): festlich, aber leer und dunkel
  { // Glocken im Dunkeln: Melodie zu langsam, Toene verklingen lang, manche fehlen (~1,5 min)
    step: 0.6, len: 150, vol: 0.05, cutoff: 3000, echo: [0.7, 0.5],
    play(out, i, t) {
      const m = WN_TUNE[i % 16];
      if (m > 0 && Math.random() > 0.1) { note(out, m, t, 2.2, 0.05, 'sine', 0.002, -15); note(out, m + 12, t, 0.8, 0.015, 'sine', 0.002, -15); }
      if (i % 8 === 0) note(out, [48, 45, 41, 43][(i >> 3) % 4], t, 4.5, 0.04, 'triangle', 0.6);
    },
  },
  { // Standuhr: Ticken, alle paar Takte ein tiefer Schlag, weit weg ein Rest der Melodie (~1,5 min)
    step: 0.5, len: 180, vol: 0.05, cutoff: 1800, echo: [0.5, 0.35],
    play(out, i, t) {
      note(out, i % 2 ? 84 : 81, t, 0.05, 0.03, 'square', 0.001);
      if (i % 24 === 0) note(out, 43, t, 5, 0.08, 'sine', 0.005);
      if (i % 48 >= 32 && i % 2 === 0 && WN_TUNE[(i >> 1) % 16] > 0) note(out, WN_TUNE[(i >> 1) % 16] - 12, t, 1.2, 0.02, 'sine', 0.01, -40);
    },
  },
];
TRACKS.wald = [   // Huetten-Wald: keine Musik, nur Atmen im Hintergrund und Nachtwald
  { // Atmen: langsames Ein (anschwellend) und Aus, dumpf durch die Wand, setzt manchmal aus (~1,5 min)
    step: 0.5, len: 180, vol: 0.07, cutoff: 450, echo: [0.3, 0.2],
    play(out, i, t) {
      if (i % 48 >= 40) return;   // kurz Luft anhalten
      if (i % 8 === 0) note(out, 38, t, 2.2, 0.1, 'sawtooth', 1.4);
      if (i % 8 === 4) note(out, 33, t, 2.6, 0.08, 'sawtooth', 0.3);
    },
  },
  { // Nachtwald: Grillen in Paaren, ab und zu knarzendes Holz, ganz leise das Atmen (~1,5 min)
    step: 0.25, len: 360, vol: 0.04, cutoff: 3500, echo: [0.4, 0.3],
    play(out, i, t) {
      if (i % 6 < 2 && Math.random() < 0.7) note(out, 100 + (i % 2), t, 0.04, 0.02, 'sine', 0.001);
      if (Math.random() < 0.015) note(out, 45 + Math.floor(Math.random() * 4), t, 0.8, 0.05, 'sawtooth', 0.2, Math.random() * 60);
      if (i % 32 === 0) note(out, 36, t, 3, 0.04, 'sawtooth', 1.5);
    },
  },
];
TRACKS.waesche = [   // Waescheberge (Film): Common-Brummen, darunter Trommeln von Waschmaschinen, die es hier nicht gibt
  { // Trockner: dumpfes Poltern im Dreiertakt, Neon-Summen darueber, setzt manchmal aus (~1,5 min)
    step: 0.3, len: 300, vol: 0.06, cutoff: 700, echo: [0.4, 0.35],
    play(out, i, t) {
      if (i % 40 === 0) note(out, 47, t, 11.5, 0.03, 'sawtooth', 0.5, 8);   // Neonroehre
      if (i % 80 >= 64) return;
      if (i % 3 === 0) note(out, 31, t, 0.25, 0.12, 'sine', 0.005);
      if (i % 6 === 2 && Math.random() < 0.5) note(out, 43, t, 0.12, 0.05, 'triangle', 0.002);   // Knopf am Trommelrand
    },
  },
  { // Schleudergang weit weg: Ton steigt langsam, bricht ab, dazwischen Stille (~1,5 min)
    step: 0.5, len: 180, vol: 0.05, cutoff: 900, echo: [0.6, 0.4],
    play(out, i, t) {
      const k = i % 36;
      if (k < 24 && k % 2 === 0) note(out, 36 + k / 2, t, 1.1, 0.05, 'sawtooth', 0.2);
      if (k === 24) note(out, 30, t, 3, 0.08, 'sine', 0.01);
    },
  },
];
TRACKS.chase = [   // Verfolgung (Bacteria jagt, Moebel-Krabbe rennt): hektisch, dissonant, treibend; main.js spielt sie statt der Biom-Musik
  { // Ostinato in Halbtoenen, Pauken, schrille Streicherstiche, Ticken; die hohe Linie steigt immer weiter
    step: 0.105, len: 256, vol: 0.07, cutoff: 5000, echo: [0.21, 0.25],
    play(out, i, t) {
      const s = i % 16, bar = Math.floor(i / 16) % 4;
      note(out, [36, 36, 37, 36, 36, 37, 39, 37][i % 8] + (bar === 3 ? 1 : 0), t, 0.1, s % 4 ? 0.12 : 0.22, 'sawtooth', 0.003);   // Bass-Ostinato
      if (s % 4 === 0 || s === 14) note(out, 29, t, 0.3, 0.5, 'sine', 0.002);                                                  // Pauke
      if (s === 0 || s === 6 || s === 11) for (const m of [72, 73, 78]) note(out, m + bar, t, 0.16, 0.05, 'sawtooth', 0.004, 9);   // Streicherstiche (Cluster)
      if (i % 2) hat(out, t, 0.08);                                                                                             // Ticken
      note(out, 84 + Math.floor((i % 64) / 4), t, 0.09, 0.018, 'square', 0.002, i % 2 ? 14 : -14);                              // Tremolo steigt
    },
  },
];
// Red City (Blick aus dem Tunnel im Commercial Office): schoen, weit und ruhig, aber unheimlich; main.js spielt sie, solange jemand im Tunnel steht
const RC_CHORDS = [[62, 65, 69, 76], [58, 62, 65, 69], [55, 58, 62, 69], [57, 61, 64, 70]];   // Dm(add9) – Bbmaj7 – Gm9 – A7(b9): Moll, am Ende kippt es
const RC_ROOTS = [38, 34, 31, 33];
TRACKS.redcity = [
  { // Flaechen wie ein alter Synthesizer, tiefer Bass, ferne Glocken; im letzten Takt reibt sich eine kleine Sekunde (~2 min)
    step: 0.5, len: 256, vol: 0.06, cutoff: 1500, echo: [0.75, 0.55],
    play(out, i, t) {
      const bar = Math.floor(i / 16) % 4, s = i % 16, ch = RC_CHORDS[bar];
      if (s === 0) {
        for (const m of ch) for (const d of [-7, 7]) note(out, m, t, 8.6, 0.022, 'sawtooth', 2.5, d);   // Pad, leicht verstimmt doppelt
        note(out, RC_ROOTS[bar] - 12, t, 8.4, 0.16, 'sine', 1.5);                                       // Sub-Bass
      }
      if (s % 2 === 0 && Math.random() < 0.55) note(out, ch[(i / 2) % 4] + 24, t, 2.4, 0.035, 'triangle', 0.005);   // Glocken weit weg
      if (bar === 3 && s === 8) note(out, ch[3] + 12, t, 4, 0.03, 'sine', 1.2, 20);                     // die kleine Sekunde
      const lead = [81, -1, -1, 79, 77, -1, 76, -1, 77, -1, -1, -1, 74, -1, -1, -1][s];
      if (lead > 0 && Math.floor(i / 64) % 2) note(out, lead - (bar === 1 ? 2 : 0), t, 1.8, 0.03, 'sine', 0.3, Math.sin(i * 0.3) * 6);   // langsame Melodie jede zweite Runde
    },
  },
];
TRACKS.generic = TRACKS.backrooms;   // Generic klingt wie die Main Chamber
TRACKS.kelowna = TRACKS.classic;   // Kelowna Branch: wie Classic (gleiche Gegend)
TRACKS.gemaeldesaal = TRACKS.gemaelde;   // Gemaelde-Saal: derselbe Spieluhr-Walzer wie die Painting Gallery

let bus = null, place = null, piece = null, timer = null, nextT = 0, idx = 0, muted = false;
function stop() {   // alter Bus blendet aus
  const a = audio(), old = bus;
  if (old) { old.gain.setTargetAtTime(0, a.currentTime, 0.6); setTimeout(() => old.disconnect(), 4000); }
  clearInterval(timer); bus = null;
}
// zufaelliges Stueck des aktuellen Orts starten, moeglichst nicht dasselbe wie zuletzt
function startPiece() {
  stop();
  const list = TRACKS[place], opts = list.length > 1 ? list.filter(p => p !== piece) : list;
  const tr = piece = opts[Math.floor(Math.random() * opts.length)];
  const a = audio(), f = a.createBiquadFilter(), echo = a.createDelay(), fb = a.createGain();
  bus = a.createGain(); bus.gain.value = 0; bus.gain.setTargetAtTime(tr.vol, a.currentTime, 1.5);
  f.type = 'lowpass'; f.frequency.value = tr.cutoff;
  echo.delayTime.value = tr.echo[0]; fb.gain.value = tr.echo[1];   // einfacher Hall: Echo mit Rueckkopplung
  f.connect(bus); f.connect(echo); echo.connect(fb).connect(echo); echo.connect(bus);
  bus.connect(a.destination);
  nextT = a.currentTime + 0.1; idx = 0;
  timer = setInterval(() => {   // Noten knapp im Voraus planen, damit nichts stockt
    while (nextT < a.currentTime + 0.4) {
      if (idx >= tr.len) return startPiece();
      tr.play(f, idx++, nextT); nextT += tr.step;
    }
  }, 100);
}
// Ort wechseln (null = aus)
function setTrack(name) {
  if (name === place) return;
  place = name; stop();
  if (name && !muted) startPiece();
}
export const music = {
  play: setTrack,
  toggle() { muted = !muted; stop(); if (!muted && place) startPiece(); return !muted; },
};
