// Bacteria: riesiges Gestell aus verdrillten Kabeln in den Backrooms (Kachel 'B' im Kachel-Editor).
// Steht frontal auf vier Stelzen: Arme haengen bis zum Boden, Beine weit gespreizt, duenner Kabel-Rumpf,
// Schulterbalken, kleiner Klumpenkopf mit Ring-Krempe. Bewegt sich ruckelig wie Stop-Motion, Kabel winden sich.
// Zustaende: wander (lauscht), search (geht Geraeuschen / letzter Sichtung nach), stare (schreit dich an, bebt),
// chase (rennt kreischend hinterher), feed (steht ueber dem Opfer).
// Startet eingeklappt zwischen Wurzelsaeulen im Nest (nest) und richtet sich auf (wake), sobald jemand nah kommt.
import { toScreen, S } from './iso.js';
import { findPath, walkable, seeable } from './path.js';
import { company } from './company.js';
import { sfx } from './sound.js';
import { noSignal } from './nosignal.js';
import { exitTo, cross } from './hunt.js';

const SEE = 9, HEAR = 5, HEAR_RUN = 10, KILL_R = 0.8, AUDIBLE = 24;   // Kacheln
const SIZE = 0.72, Z = S * SIZE;                                        // Groesse der Figur
const WALK = 0.65, SPRINT = 2.6, STUMBLE = 1, GIVE_UP = 2.5;          // Kacheln/s, Sekunden ohne Sicht
let COL = '#0b0906', BACK = '#19150d';                                   // vordere / hintere Kabel (Tiefe), je Art gesetzt (paint)
const WAKE = 7, WAKE_T = 2.4;                                           // Kacheln bis es aufwacht (knapp unter SEE), Sekunden zum Aufrichten
// Arten nach Nutzer-Bildern: Farbe, Groesse, Breite (w), Kopf und steif gehaltene Arme (arm[sx]: Hand h, Ellbogen el, Unterarm fa; up = Finger nach oben)
export const KINDS = {
  ff1: { col: '#0b0906', back: '#19150d', size: 0.72, w: 1, head: 'ring' },                                    // Kabelgestell, weit gespreizt
  ff2: { col: '#3e0c0a', back: '#5a1a12', size: 0.62, w: 0.72, head: 'ring' },                                  // kleiner, rot, schmal
  motion: { col: '#0b0906', back: '#19150d', size: 0.8, w: 0.55, head: 'spiky',                                // gross, Zackenkopf, ein Arm hochgereckt
    arm: { 1: { h: { x: 56, y: 92 }, el: [36, 76], fa: [48, 84], up: true } } },
  pitfall: { col: '#4a1210', back: '#6e2a1e', size: 0.78, w: 0.6, head: 'round',                               // fleischig dunkelrot, ein Arm vorgestreckt
    arm: { [-1]: { h: { x: -78, y: 48 }, el: [-34, 74], fa: [-58, 60] } } },
};
export const KIND_LIST = Object.keys(KINDS);
const JOINTS = ['head', 'chest', 'pelvis', 'kneeL', 'kneeR', 'elbowL', 'elbowR', 'handL', 'handR'];
export const monsters = [];
export const fear = { level: 0, shake: 0, room: null, beat: 0 };   // fuer main.js: Wackeln, roter Rand; Brummen + Herzschlag

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const rnd = (a, b) => a + Math.random() * (b - a);
const tile = p => ({ x: Math.floor(p.x), y: Math.floor(p.y) });

// freie Linie: Waende, Leerraum und hohe Moebel blockieren, ueber kleine Dinge wie Stuehle sieht es hinweg (path.js seeable)
export function los(m, e) {
  const n = Math.ceil(dist(m, e) / 0.25);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (!seeable(m.room, Math.floor(m.x + (e.x - m.x) * t), Math.floor(m.y + (e.y - m.y) * t))) return false;
  }
  return true;
}
// auf schon erkundeten Kacheln sieht man weiter (Nutzer): dort ist es fuer die Wesen offen und bekannt
export const far = (room, e) => (room.explored?.has(`${Math.floor(e.x)},${Math.floor(e.y)}`) ? 1.5 : 1);
const sees = (m, e) => e.room === m.room && dist(m, e) <= SEE * far(m.room, e) && los(m, e);
// hoert Schritte auch durch Waende (Nutzer): gehen HEAR, rennen weiter
export const hears = (m, e, hear = HEAR, run = HEAR_RUN) => e.room === m.room && !e.held && (e.walk ?? 0) > 0.4 && dist(m, e) < ((e.run ?? 0) > 0.4 ? run : hear);
// naechster Mensch, den es sehen kann (bei mehreren Erkundern)
const spot = m => company.staff.filter(e => !e.held && !company.safe?.(e) && sees(m, e)).sort((a, b) => dist(m, a) - dist(m, b))[0] ?? null;   // im Licht eines Aussenpostens (main.js company.safe) sieht es niemanden
const watched = m => company.inBackrooms && company.view?.() === m.room;   // siehst du gerade diesen Teil an?
// Rover (rover.js) liegen als e.rover bei ihrem Erkunder; der gerade gesteuerte ist Auge und Ohr der Kamera
const rovers = () => company.staff.map(e => e.rover).filter(r => r?.room);
const camRover = () => company.staff.find(e => e.steering)?.rover;

export class Bacteria {   // exportiert fuer die Kamera-Clips (fieldpapers.js camDoc)
  get oneImage() { return true; }   // draw setzt genau ein Bild: main.js drawE filtert direkt, ohne Zwischenbild
  constructor(room, x, y, nest = false, kind = 'ff1') {
    Object.assign(this, { room, kind, x: x + 0.5, y: y + 0.5, state: nest ? 'nest' : 'wander', rise: nest ? 0 : 1, t: 0, path: [], prey: null, lost: 0, repath: 0, pause: 1, go: 1,
      moving: false, face: 1, clock: 0, anim: 0, wig: 0, sway: 0, ring: 0, twitch: {}, tw: 0, breath: rnd(1, 3), shriek: 0, sprint: true, burst: 0,
      free: !nest, call: rnd(15, 30) });   // free: ohne Nest geboren – nur die rufen (mimic)
  }
  inFrontOf(o) { return this.x >= o.x + o.w || this.y >= o.y + o.d; }   // wie Player: Zeichenreihenfolge

  // sichtbar auf aufgedeckten Kacheln, wie die anderen Wesen (nicht mehr nur in Sichtlinie)
  draw(ctx) {
    if (this.room?.explored && !this.room.explored.has(`${Math.floor(this.x)},${Math.floor(this.y)}`)) return;
    if (this.state === 'nest') return sprited(this, ctx, `${Math.floor(performance.now() / 250)}|${Math.round((this.rise ?? 0) * 20)}`, 220, 340, 300, g => this.paint(g));   // schlaeft im Nest: 4 Bilder je Sekunde reichen
    sprited(this, ctx, this._frame = (this._frame ?? 0) + 1, 220, 340, 300, g => this.paint(g));   // wach: jedes Bild neu, aber ins eigene kleine Bild (Helligkeitsfilter wirkt dann nur einmal)
  }
  paint(ctx) {
    const f = toScreen(this.x, this.y), fx = Math.round(f.x), fy = Math.round(f.y);
    const grab = this.state === 'grab', stare = this.state === 'stare' || grab, run = this.state === 'chase' && this.moving, t = this.anim, wig = this.wig;
    const K = KINDS[this.kind] ?? KINDS.ff1, Z = S * K.size;
    COL = K.col; BACK = K.back;
    const fold = (0.15 + 0.85 * (this.rise ?? 1)) * K.w;   // im Nest eingeklappt: alles eng zusammen, steht schmal wie eine Wurzelsaeule
    ctx.fillStyle = 'rgba(10, 8, 0, 0.4)';   // breiter Bodenschatten unter den vier Stelzen
    for (let dy = -4; dy <= 4; dy++) { const w = Math.round(58 * fold * Math.sqrt(1 - (dy / 4.5) ** 2)); ctx.fillRect(fx - (w >> 1), fy + dy, w, 1); }
    const shake = stare ? 2.5 : run ? 0.8 : 0;   // beim Anschreien bebt alles
    // Punkt in S-Einheiten (x = nach rechts auf dem Bildschirm, y = Hoehe); oben schwankt es mehr
    const P = (ux, uy, k) => {
      const j = (k && this.twitch[k]) || [0, 0], sw = this.sway * uy / 100;
      return { x: fx + Math.round((ux + j[0] + sw + rnd(-shake, shake)) * fold * Z), y: fy - Math.round((uy + j[1]) * Z) };
    };
    const W = n => Math.max(1, Math.round(n * Z));
    // Stelze i setzt nacheinander auf (eine nach der anderen, wie ein Insekt)
    const foot = (i, x) => {
      if (!this.moving) return { x, y: 0 };
      const a = t * (run ? 10 : 4) + i * Math.PI / 2;
      return { x: x + Math.cos(a) * (run ? 6 : 3) * this.face, y: Math.max(0, Math.sin(a)) * (run ? 9 : 5) };
    };
    const claws = (h, sx, k, spread) => {   // drei duenne Krallen bis auf den Boden
      const w = P(h.x, h.y + 8, k);
      for (const d of [-1, 0, 1]) cable(ctx, [w, P(h.x + d * spread * 0.6 + sx, h.y + 4, k), P(h.x + d * spread + sx, h.y, k)], 1, 0, 1, 0);
      return w;
    };

    // Arme: hinten (helle Kabel), vom Schulterbalken senkrecht zum Boden; beim Anschreien hochgerissen und gespreizt
    for (const [sx, i, ke, kh] of [[-1, 1, 'elbowL', 'handL'], [1, 3, 'elbowR', 'handR']]) {
      const stiff = !stare && K.arm?.[sx];   // diese Art haelt den Arm steif so, auch beim Laufen
      const h = grab ? { x: sx * 9, y: 22 } : stare ? { x: sx * 44, y: 46 } : stiff ? stiff.h : foot(i, sx * 31);
      const w = stare || stiff?.up ? P(h.x, h.y - (stiff ? 0 : -8), kh) : claws(h, sx, kh, 4);
      if (stiff?.up) for (const d of [-1, 0, 1]) cable(ctx, [w, P(h.x + d * 5, h.y + 7, kh), P(h.x + d * 9 + 3, h.y + 13, kh)], 1, 0, 1, 0);   // gespreizte Finger nach oben
      if (grab) for (const d of [-1, 0, 1]) cable(ctx, [w, P(h.x - sx * 3, h.y + 2 + d * 4, kh), P(h.x - sx * 7, h.y - 2 + d * 5, kh)], 1, 0, 1, 0);   // Krallen umschliessen
      else if (stare) for (const d of [-1, 0, 1]) cable(ctx, [w, P(h.x + sx * 5 + d * 4, h.y + 2, kh), P(h.x + sx * 6 + d * 7, h.y - 6, kh)], 1, 0, 1, 0);
      const el = grab ? [sx * 30, 62] : stare ? [sx * 36, 80] : stiff ? stiff.el : [sx * 28, 66], fa = grab ? [sx * 20, 40] : stare ? [sx * 41, 64] : stiff ? stiff.fa : [sx * 29, 38];
      cable(ctx, [P(sx * 25, 92, 'chest'), P(el[0], el[1], ke), P(fa[0], fa[1], ke), w], 2, W(0.7), W(1.5), wig, sx);
      knot(ctx, P(el[0], el[1], ke), W(1.5));
    }
    // Sehne: ein Kabel spannt sich durchhaengend vom linken Arm zum Rumpf
    if (!stare) cable(ctx, [P(-29, 50, 'elbowL'), P(-15, 45), P(-2, 57, 'pelvis')], 1, 0, 1, 0);
    // Beine: weit gespreizt, mehrfach geknickt und knotig
    for (const [sx, i, k] of [[-1, 0, 'kneeL'], [1, 2, 'kneeR']]) {
      const ft = foot(i, sx * 18);
      const knee = P(sx * 15, 29, k), shin = P(sx * 12 + (ft.x - sx * 18) * 0.3, 17 + ft.y * 0.5, k);
      cable(ctx, [P(sx * 3, 46, 'pelvis'), P(sx * 9, 41, k), knee, shin, P(ft.x - sx, ft.y + 6), P(ft.x + sx * 2, ft.y)], 2, W(0.8), W(2), wig, 3 + sx);
      knot(ctx, knee, W(2)); knot(ctx, shin, W(1.5));
    }
    // Rumpf: drei verdrillte Kabel, die sich umeinander winden; Becken-Knoten
    const pel = P(0, 46, 'pelvis'), chest = P(0, 90, 'chest');
    cable(ctx, [pel, P(-4, 56, 'pelvis'), P(3, 64, 'chest'), P(-3, 72, 'chest'), P(2, 82, 'chest'), chest], 3, W(1.3), W(1.5), wig * 1.3, 7);
    knot(ctx, pel, W(3)); knot(ctx, P(-1, 69, 'chest'), W(1.5));
    // Schulterbalken mit ueberstehenden Enden
    cable(ctx, [P(-31, 93, 'chest'), P(-14, 91, 'chest'), chest, P(14, 91, 'chest'), P(31, 94, 'chest')], 2, W(0.7), W(1.5), wig, 9);
    knot(ctx, chest, W(2.5));
    // lose Geisseln haengen herab und winden sich wie bei einer Bakterie
    for (const [ux, uy, len, s] of [[-30, 92, 18, 1], [29, 93, 24, 2], [-6, 44, 13, 3], [5, 88, 10, 4], [31, 66, 12, 5]]) {
      const a = P(ux, uy), pts = [];
      for (let d = 0; d <= len; d += 2) pts.push({ x: a.x + Math.round(Math.sin(wig * 2.5 + d * 0.35 + s) * d * 0.25 * Z), y: a.y + Math.round(d * Z) });
      cable(ctx, pts, 1, 0, 1, 0);
    }
    // Hals, Klumpenkopf, schiefe Ring-Krempe mit Luecken
    cable(ctx, [chest, P(1, 96, 'head')], 2, W(0.8), W(1.5), wig, 11);
    const h = P(0, 104, 'head');
    ctx.fillStyle = COL;
    if (K.head === 'round') {   // schiefer Fleischklumpen, nach vorn gesackt, Straenge haengen herab
      lump(ctx, h.x + W(2), h.y - W(1), W(8), W(6), 1);
      lump(ctx, h.x - W(5), h.y - W(5), W(5), W(5), 4);
      lump(ctx, h.x + W(8), h.y + W(3), W(4), W(4), 7);
      for (const [dx, len] of [[-6, 9], [-1, 13], [4, 7], [9, 11]]) cable(ctx, [P(dx, 102, 'head'), P(dx + 1, 102 - len * 0.5, 'head'), P(dx - 1, 102 - len, 'head')], 1, 0, 1, 0);
      ctx.fillStyle = BACK;
      for (let a = 0; a < 5; a++) blob(ctx, h.x + W(-6 + a * 3.5), h.y - W(3 + (a % 3 - 1) * 3), W(1.5), W(1));
      return;
    }
    if (K.head === 'spiky') {   // Hufeisenkopf: dicker, leicht schiefer U-Bogen, nach oben offen, Enden etwas nach aussen
      knot(ctx, h, W(2.5));
      const u = [];
      for (let a = 0; a <= 12; a++) { const t = Math.PI * a / 12; u.push(P(1 - Math.cos(t) * 11, 113 - Math.sin(t) * 8 + (1 - Math.cos(t)) * 1.5, 'head')); }
      u.unshift(P(-12, 124, 'head')); u.push(P(14, 126, 'head'));
      cable(ctx, u, 2, W(0.6), W(1.8), wig, 5);
      return;
    }
    lump(ctx, h.x, h.y, W(8), W(6), 2);
    lump(ctx, h.x - W(5), h.y - W(4), W(5), W(4), 5);
    lump(ctx, h.x + W(5), h.y + W(1), W(5), W(4), 8);
    const rx = W(17 * fold), ry = W(3), tilt = this.ring, rw = W(1);
    for (let a = 0; a < 6.28; a += 0.03) {
      if ((a > 1.2 && a < 1.5) || (a > 4.3 && a < 4.5)) continue;   // Luecken
      ctx.fillRect(h.x + Math.round(Math.cos(a) * rx), h.y + W(3) + Math.round(Math.sin(a) * ry + Math.cos(a) * tilt * Z), rw, rw);
    }
  }
}

// Kabelbuendel entlang pts: n Straenge winden sich mit Ausschlag amp umeinander (der hinterste heller)
function cable(ctx, pts, n, amp, w, wig, seed = 0) {
  for (let j = 0; j < n; j++) {
    ctx.fillStyle = n > 1 && j === 0 ? BACK : COL;
    let d = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
      for (let s = 0; s <= L; s++) {
        const o = n > 1 ? Math.sin((d + s) * 0.22 + wig + seed + j * 6.28 / n) * amp : 0;
        ctx.fillRect(Math.round(a.x + dx * s / L + nx * o) - (w >> 1), Math.round(a.y + dy * s / L + ny * o) - (w >> 1), w, w);
      }
      d += L;
    }
  }
}
// unrunder Klumpen: Zeilenbreite und -versatz schwanken, damit kein glatter Kreis entsteht
function lump(ctx, cx, cy, rx, ry, seed) {
  for (let dy = -ry; dy <= ry; dy++) {
    const w = Math.round(2 * rx * Math.sqrt(1 - (dy / (ry + 0.5)) ** 2) * (0.75 + 0.25 * Math.sin(dy * 1.9 + seed)));
    ctx.fillRect(cx - (w >> 1) + Math.round(Math.sin(dy * 0.8 + seed * 2) * rx * 0.25), cy + dy, w, 1);
  }
}
function knot(ctx, p, r) { ctx.fillStyle = COL; blob(ctx, p.x, p.y, r, r); }
function blob(ctx, cx, cy, rx, ry) {
  for (let dy = -ry; dy <= ry; dy++) { const w = Math.round(2 * rx * Math.sqrt(1 - (dy / (ry + 0.5)) ** 2)); ctx.fillRect(cx - (w >> 1), cy + dy, w, 1); }
}

// Wurzelsaeulen im Nest (Nutzer-Bilder): verdrehte Kabelstraenge vom Boden bis unter die Decke, oben verzweigt, unten Wurzeln.
// Das eingeklappte Bacteria steht dazwischen und sieht fast genauso aus.
// shortcut: Saeulen blockieren nicht, man laeuft durch sie hindurch; als Hindernis brauchten sie Kacheln in path.js
export const roots = [];
// Kabel bestehen aus tausenden 1-Pixel-Rechtecken; direkt auf die grosse Weltleinwand (5340x2770) gemalt war das sehr langsam (Nest ~250 ms je Bild).
// Darum einmal in ein kleines Bild malen und nur neu, wenn sich key aendert. w/h/ay in S-Einheiten, Fusspunkt mittig unten bei ay.
function sprited(o, ctx, key, w, h, ay, paint) {
  const f = toScreen(o.x, o.y), fx = Math.round(f.x), fy = Math.round(f.y), W = Math.ceil(w * S), H = Math.ceil(h * S), ax = W >> 1, AY = Math.ceil(ay * S);
  const c = o._spr ??= document.createElement('canvas');
  if (c.key !== key) {
    if (c.width !== W || c.height !== H) Object.assign(c, { width: W, height: H });
    c.key = key;
    const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.translate(ax - fx, AY - fy); paint(g);
  }
  ctx.drawImage(c, fx - ax, fy - AY);
}
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
class Root {
  get oneImage() { return true; }
  constructor(room, x, y, s) { Object.assign(this, { room, x, y, s }); }
  inFrontOf(o) { return this.x >= o.x + o.w || this.y >= o.y + o.d; }
  draw(ctx) { sprited(this, ctx, 'root', 120, 220, 190, g => this.paint(g)); }   // steht still: einmal malen
  paint(ctx) {
    COL = KINDS.ff1.col; BACK = KINDS.ff1.back;
    const f = toScreen(this.x, this.y), s = this.s, h = 96 + s * 20, W = n => Math.max(1, Math.round(n * Z));
    const P = (ux, uy) => ({ x: Math.round(f.x + ux * Z), y: Math.round(f.y - uy * Z) });
    cable(ctx, [P(0, 0), P(-3 + s * 6, h * 0.3), P(2, h * 0.55), P(-2 - s * 3, h * 0.8), P(s * 4 - 2, h)], 4, W(2.2), W(2.2), s * 6, s * 9);
    for (let i = 0; i < 4; i++) {   // Aeste oben, Wurzeln unten
      const d = (i % 2 ? 1 : -1) * (8 + hash(s, i) * 14), y = h * (0.65 + hash(i, s) * 0.3);
      cable(ctx, [P(0, y), P(d * 0.5, y + 6), P(d, y + 4 + hash(s, i + 9) * 12)], 1, 0, W(1), 0);
      cable(ctx, [P(0, 5), P(d * 0.4, 1), P(d * 0.9, 0)], 1, 0, W(1), 0);
    }
  }
}
export function spawnBacteria(room, x, y) {   // waechst im Nest heran (Art fest je Nest-Kachel), ringsum Wurzelsaeulen
  monsters.push(new Bacteria(room, x, y, true, KIND_LIST[Math.floor(hash(x * 3, y * 7) * KIND_LIST.length)]));
  for (let i = 0; i < 7; i++) {
    const a = hash(x + i, y) * 6.28, d = 1.5 + hash(y, x + i) * 3.5, tx = Math.floor(x + 0.5 + Math.cos(a) * d), ty = Math.floor(y + 0.5 + Math.sin(a) * d);
    if (walkable(room, tx, ty)) roots.push(new Root(room, tx + 0.5, ty + 0.5, hash(tx, ty)));
  }
}
// frei herumlaufende Lebensform in einem Zufallsteil (ohne Nest), weit weg vom Eingang des Teils
const FREE_AWAY = 12;
export function maybeLifeform(room) {
  for (let i = 0; i < 40; i++) {
    const x = Math.floor(Math.random() * room.W), y = Math.floor(Math.random() * room.H);
    if (walkable(room, x, y) && dist({ x, y }, room.spawn ?? { x: -99, y: -99 }) > FREE_AWAY) return void monsters.push(new Bacteria(room, x, y, false, KIND_LIST[Math.floor(Math.random() * KIND_LIST.length)]));
  }
}
// lautes Geraeusch (z.B. herabgefallene Deckenplatte): Bacteria in Hoerweite r kommt nachsehen
export function noise(room, x, y, r) {
  for (const m of monsters) if (m.room === room && (m.state === 'wander' || m.state === 'search') && dist(m, { x, y }) < r) {
    m.center = m.goal = tile({ x, y }); setState(m, 'search', 9);
  }
}

// wie laut und von wo man es hoert: vom naechsten Menschen in diesem Teil aus, hinter Waenden dumpf
function hearing(m) {
  if (!company.inBackrooms || m.room !== company.view?.()) return { v: 0, d: Infinity };   // nur aus dem Teil, den du ansiehst
  let best = null, d = Infinity;
  for (const e of [...company.staff, camRover(), company.camEye?.()]) if (e?.room === m.room && dist(e, m) < d) { d = dist(e, m); best = e; }   // auch ueber das Rover- und Tripod-Mikro
  if (!best || d > AUDIBLE) return { v: 0, d };
  return { d, v: 0.2 * (1 - d / AUDIBLE) ** 1.5, pan: Math.max(-0.8, Math.min(0.8, ((m.x - m.y) - (best.x - best.y)) / 10)), muffle: !los(m, best) };
}

function setState(m, state, t = 0) { Object.assign(m, { state, t, path: [], pause: 0, moving: false }); }
function goTo(m, x, y) { m.path = walkable(m.room, x, y) ? findPath(m.room, m, (a, b) => a === x && b === y) ?? [] : []; }
function roam(m, c, r) {   // zufaelliges erreichbares Ziel im Umkreis r um c
  for (let i = 0; i < 10 && !m.path.length; i++) goTo(m, Math.floor(c.x + rnd(-r, r)), Math.floor(c.y + rnd(-r, r)));
}

function step(m, dt, v) {
  const p = m.path[0];
  m.moving = !!p;
  if (!p) return;
  const dx = p.x + 0.5 - m.x, dy = p.y + 0.5 - m.y, d = Math.hypot(dx, dy);
  if (d < 0.05) { m.path.shift(); return; }
  const k = Math.min(d, v * dt) / d;
  m.x += dx * k; m.y += dy * k;
  if (Math.abs(dx - dy) > 0.01) m.face = dx - dy > 0 ? 1 : -1;   // Bildschirm-x laeuft mit x - y
}

function wander(m, dt, moved, snd) {
  // lauscht: Schritte in der Naehe hoert es auch durch Waende
  const e = company.staff.find(e => e.room === m.room && dist(m, e) < (moved.has(e) ? HEAR_RUN : HEAR));
  if (e) { m.center = m.goal = tile(e); setState(m, 'search', 9); m.pause = 0.9; sfx.clicks(snd.v, snd.pan, snd.muffle); return; }
  if (m.travel) {   // unterwegs durch einen Ausgang in einen Nachbarteil (hunt.js); followed = jemandem hinterher
    const x = exitTo(m, m.travel), at = x && Math.floor(m.x) === x.front.x && Math.floor(m.y) === x.front.y;
    if (at) {
      const after = m.followed;
      m.followed = false; cross(m, x);
      if (after) { m.center = tile(m); setState(m, 'search', 12); m.hunt = true; } else setState(m, 'wander');
      return;
    }
    if (x && !m.path.length) goTo(m, x.front.x, x.front.y);
    if (!x || !m.path.length) { m.travel = null; m.followed = false; return; }   // kein Weg dorthin
    return step(m, dt, WALK * (m.followed ? 2.4 : 1.2));
  }
  if (m.pause > 0) { m.pause -= dt; m.moving = false; return; }   // erstarrt
  if (!m.path.length) {
    const out = Math.random() < 0.1 && m.room.exits?.filter(x => company.part?.(x.to) && !company.entityIn?.(company.part(x.to), m));   // selten in einen Nachbarteil ohne anderes Wesen
    if (out?.length) { m.travel = out[Math.floor(Math.random() * out.length)].to; return; }
    roam(m, m, 6);
  }
  step(m, dt, WALK * (0.5 + Math.abs(Math.sin(m.clock * 0.7))));
  if ((m.go -= dt) <= 0) { m.pause = rnd(0.2, 0.9); m.go = rnd(1.5, 4); }   // ruckartig: laufen, kurz stehen bleiben
}

// Freie Lebensform, die gerade nicht jagt (Nutzer): ahmt Menschen nach, um sie anzulocken – Schritte, Klopfen, Husten oder Fast-Woerter
// mit dem Namen eines Kollegen. Erkunder, die nur warten/erkunden, gehen dem Ruf nach; eigene Befehle bleiben.
const CALLS = [['hallo', n => `„Hallo? … ${n}?“`], ['hallo2', () => '„Hallo-o?“'], ['hilfe', () => '„Hilfe!“'], ['hierher', n => `„${n}! Hierher!“`],
  ['schritte', () => 'Schritte'], ['klopfen', () => 'ein Klopfen'], ['husten', () => 'ein Husten']];
const LURE = 22;   // Kacheln: so weit hoert man den Ruf
const lurable = e => !e.held && e.exploring && (e.task ? /^(Wartet|Erkundet|Schlendert)/.test(e.task.label) : !e.order && !e.next);
function mimic(m, dt, snd) {
  if ((m.call -= dt) > 0) return;
  m.call = rnd(25, 50);
  const near = company.staff.filter(e => e.room === m.room && e.exploring && dist(e, m) < LURE);
  if (!near.length) { m.call = rnd(5, 10); return; }
  const [kind, text] = CALLS[Math.floor(Math.random() * CALLS.length)], others = company.staff.filter(e => !near.includes(e));
  const name = (others.length ? others : near)[Math.floor(Math.random() * (others.length || near.length))].name;   // meist jemand, der gar nicht hier ist
  if (snd.v) sfx.mimic(kind, Math.max(snd.v, 0.06) * 1.2, snd.pan, snd.muffle);
  const t = tile(m), go = near.filter(lurable);
  for (const e of go) { e.drop(); e.next = null; e.order = () => e.goTo(t.x, t.y, 'Folgt einem Ruf'); }
  company.notify(`${near[0].name} hört ${text(name)}${watched(m) ? '' : ` (in „${m.room.name}“)`}${go.length ? ` – ${go.map(e => e.name).join(', ')} ${go.length > 1 ? 'gehen' : 'geht'} nachsehen.` : '.'}`, 'bad');
}

function search(m, dt, moved) {
  if ((m.t -= dt) <= 0) { m.hunt = false; return setState(m, 'wander'); }
  if (m.hunt) {   // nach einer Jagd: horcht auf Schritte und geht ihnen sofort nach
    const e = company.staff.find(e => e.room === m.room && moved.has(e) && dist(m, e) < HEAR_RUN * 1.5);
    if (e) { m.center = m.goal = tile(e); m.path = []; m.pause = 0; m.t = Math.max(m.t, 10); }
  }
  if (m.pause > 0) { m.pause -= dt; m.moving = false; return; }   // horcht
  if (!m.path.length) {
    if (m.goal) { goTo(m, m.goal.x, m.goal.y); m.goal = null; }
    else { m.pause = m.hunt ? rnd(0.3, 0.8) : rnd(0.6, 1.8); roam(m, m.center, m.hunt ? 6 : 3); return; }
  }
  step(m, dt, WALK * (m.hunt ? 2.6 : 1.7));
}
// wo die Beute jetzt sein koennte: letzte Sichtung, ein Stueck in ihre Laufrichtung weiter (erste begehbare Kachel)
function guess(m) {
  const d = m.dir ?? { x: 0, y: 0 }, n = Math.hypot(d.x, d.y) || 1;
  for (let k = 6; k > 0; k--) { const t = tile({ x: m.last.x + d.x / n * k, y: m.last.y + d.y / n * k }); if (walkable(m.room, t.x, t.y)) return t; }
  return tile(m.last);
}

function chase(m, dt, snd) {
  const e = m.prey;
  if (!e || company.safe?.(e)) { m.prey = null; m.center = tile(m); return setState(m, 'search', 5); }   // ins Licht gerettet: gibt auf und lauert
  if (sees(m, e) || hears(m, e)) {   // gehoerte Schritte halten die Spur genauso wie Sicht
    if (m.last && dt) { const vx = (e.x - m.last.x) / dt, vy = (e.y - m.last.y) / dt; m.dir = { x: (m.dir?.x ?? 0) * 0.8 + vx * 0.2, y: (m.dir?.y ?? 0) * 0.8 + vy * 0.2 }; }   // Laufrichtung merken
    m.lost = 0; m.last = { x: e.x, y: e.y };
  } else m.lost += dt;
  if (m.lost > GIVE_UP || (m.lost && !m.path.length && m.repath > 0)) {   // aus den Augen: jagt weiter, wo es ihn vermutet
    m.prey = null; m.center = m.goal = guess(m); setState(m, 'search', 16); m.hunt = true; return;
  }
  if ((m.repath -= dt) <= 0) {
    const n = spot(m);   // wer naeher und sichtbar ist, wird zum neuen Opfer
    if (n && n !== e && dist(m, n) < dist(m, e) - 0.5) { m.prey = n; m.lost = 0; m.last = { x: n.x, y: n.y }; }
    m.repath = 0.3; const g = tile(m.lost ? m.last : m.prey); goTo(m, g.x, g.y);
  }
  if ((m.burst -= dt) <= 0) {   // sprintet in Schueben, dazwischen stolpert und zuckt es
    m.sprint = !m.sprint; m.burst = m.sprint ? rnd(0.7, 1.6) : rnd(0.15, 0.45);
    if (!m.sprint) for (const k of JOINTS) m.twitch[k] = [rnd(-5, 5), rnd(-3, 3)];
  }
  step(m, dt, m.sprint ? SPRINT : STUMBLE);
  if (m.sprint && Math.random() < dt * 0.7) step(m, 1, 0.45);   // ruckt ploetzlich ein Stueck vor, als fehlten Bilder
  if ((m.shriek -= dt) <= 0) {   // kreischt die ganze Jagd ueber
    m.shriek = rnd(1.1, 1.9);
    sfx.scream(Math.max(snd.v, 0.06) * 1.2, snd.pan, snd.muffle);
    fear.shake = Math.max(fear.shake, 0.5);
  }
}

// Rover gesehen: geht (ohne Schrei, ohne Sprint) hin, verliert es ihn aus den Augen, sucht es dort
function seekRover(m, dt) {
  const r = m.bot;
  if (!rovers().includes(r)) { m.bot = null; m.center = tile(m); return setState(m, 'search', 5); }   // aufgehoben oder weg
  if (sees(m, r)) { m.lost = 0; m.last = { x: r.x, y: r.y }; } else m.lost += dt;
  if (m.lost > GIVE_UP) { m.bot = null; m.center = m.goal = tile(m.last); return setState(m, 'search', 6); }
  if ((m.repath -= dt) <= 0) { m.repath = 0.5; const g = tile(m.last); goTo(m, g.x, g.y); }
  step(m, dt, WALK * 1.4);
  if (dist(m, r) < KILL_R) { setState(m, 'grab', GRAB); m.splat = false; }
}
// haelt den Rover vor sich und zerdrueckt ihn; die Kamera bricht ab
function smash(m, dt) {
  const r = m.bot, owner = company.staff.find(e => e.rover === r);
  if (!owner) { m.bot = null; return setState(m, 'wander'); }
  m.moving = false; r.path = [];
  Object.assign(r, { x: m.x + 0.3 + rnd(-0.05, 0.05), y: m.y + 0.3 + rnd(-0.05, 0.05), angle: r.angle + rnd(-0.3, 0.3) });   // ruettelt ihn
  m.clock += dt; m.anim = m.clock; m.wig += dt * 9; m.sway = rnd(-3, 3);
  if ((m.t -= dt) > 0) return;
  const snd = hearing(m);
  sfx.crash(Math.max(snd.v, owner.steering ? 0.15 : 0), snd.pan, snd.muffle);
  if (owner.steering) noSignal(1500);
  owner.rover = null; owner.kit = owner.kit?.filter(k => k !== 'rover');   // kaputt: auch nicht mehr im Koffer
  company.notify(`Der Rover von ${owner.name} wurde zerstört.`, 'bad');
  m.bot = null; setState(m, 'feed', 2);
}

// haelt das Opfer vor sich, es zappelt; dann Blut-Splash und kurz danach bricht das Bild ab ("NO SIGNAL")
const GRAB = 1.5, SPLAT_AT = 0.4;   // Sekunden: Haltedauer, Splash so lange vor dem Ende
function grab(m, dt) {
  const e = m.prey;
  if (!e || !company.staff.includes(e)) { m.prey = null; return setState(m, 'wander'); }
  m.moving = false;
  Object.assign(e, { x: m.x + 0.3 + rnd(-0.05, 0.05), y: m.y + 0.3 + rnd(-0.05, 0.05) });   // zappelt in den Krallen
  m.clock += dt; m.anim = m.clock; m.wig += dt * 9; m.sway = rnd(-3, 3);
  fear.shake = Math.max(fear.shake, 0.4);
  m.t -= dt;
  if (!m.splat && m.t <= SPLAT_AT) { m.splat = true; if (watched(m)) { sfx.splat(0.3); fear.shake = 1.2; } }
  if (m.t > 0) return;
  m.prey = null; setState(m, 'feed', 4);
  const last = !company.staff.some(o => o !== e && o.exploring);   // lebt drueben noch jemand, schaut die Kamera bei ihm weiter
  if (watched(m) && last) {   // Bild bricht ab (nur wenn du hinsiehst und keiner mehr lebt): alle Monster-Geraeusche aus, 3 s "NO SIGNAL", dann Buero
    sfx.cutMonster(3);   // NO SIGNAL zeigt company.die
    fear.level = fear.shake = 0; fear.beat = 3;
  }
  company.die(e, 'vom Bacteria zerrissen worden');
}

const prev = new WeakMap();   // letzte Position je Person: wer sich bewegt, ist lauter
// Bretterwand (main.js Props) im Weg und jemand riecht nah dahinter: es bleibt stehen und schlaegt drauf, bis sie bricht (~10 s)
const BASH = 0.1, SMELL = 7;
function bash(m, dt, snd) {
  const w = (company.props ?? []).find(p => p.kind === 'wand' && p.up && p.at === `br:${m.room.name}` && dist(m, p) < 1.4);
  if (!w || !company.staff.some(e => e.room === m.room && !e.held && dist(m, e) < SMELL)) return;
  m.path = []; m.pause = 0.3; m.moving = false;
  m.face = w.x - w.y > m.x - m.y ? 1 : -1;
  if ((m.thump = (m.thump ?? 0) - dt) <= 0) {
    m.thump = rnd(0.5, 0.9);
    sfx.bang(Math.max(snd.v, 0.05), snd.pan, snd.muffle);
    for (const k of JOINTS) m.twitch[k] = [rnd(-6, 6), rnd(-4, 4)];
    if (watched(m)) fear.shake = Math.max(fear.shake, 0.4);
  }
  w.hp = (w.hp ?? 1) - BASH * dt;
  if (w.hp > 0) return;
  company.props.splice(company.props.indexOf(w), 1);
  company.syncProps?.();
  fear.shake = 1;
  company.notify(`Das Wesen hat eine Bretterwand durchbrochen${watched(m) ? '' : ` (in „${m.room.name}“)`}!`, 'bad');
}
export function updateMonsters(dt, extra = { lvl: 0, room: null, hunted: [] }) {   // extra: Angst und Gejagte der Moebel-Krabbe (crab.js)
  if (!monsters.length && !extra.lvl && fear.level < 0.01 && !fear.shake) { fear.chase = false; return; }
  for (const e of company.staff)   // Adrenalin: solange es dich anstarrt oder jagt, und noch 4 s danach (staff.js: schneller)
    e.adrenalin = extra.hunted.includes(e) || monsters.some(m => m.prey === e && (m.state === 'stare' || m.state === 'chase')) ? 4 : Math.max(0, (e.adrenalin ?? 0) - dt);
  const moved = new Set();
  for (const e of company.staff) { const p = prev.get(e); if (p && dist(p, e) > 0.3 * dt) moved.add(e); prev.set(e, { x: e.x, y: e.y }); }
  fear.chase = extra.lvl > 0 || monsters.some(m => (m.state === 'chase' || m.state === 'stare' || m.state === 'grab') && m.room === company.view?.());   // main.js: Verfolgungsmusik
  let lvl = extra.lvl, near = extra.room;
  for (const m of monsters) {
    const snd = hearing(m);
    if (m.prey && (m.prey.room !== m.room || !company.staff.includes(m.prey))) {
      const x = company.staff.includes(m.prey) && exitTo(m, m.prey.room.name);   // durch einen Ausgang entkommen: hinterher
      m.prey = null;
      if (x) { setState(m, 'wander'); Object.assign(m, { travel: x.to, followed: true }); } else { m.center = tile(m); setState(m, 'search', 6); }
    }
    // jemand in Sicht: bleibt stehen, bebt und schreit ihn an, dann rennt es los
    if (m.state === 'wander' || m.state === 'search' || m.state === 'fetch') {
      const e = spot(m);
      const r = !e && m.state !== 'fetch' && rovers().find(r => r.room === m.room && sees(m, r));
      if (r) { m.bot = r; m.last = { x: r.x, y: r.y }; setState(m, 'fetch'); m.repath = 0; m.lost = 0; sfx.clicks(snd.v, snd.pan, snd.muffle); }   // Rover: kein Schrei
      if (e) {
        m.bot = null;
        m.prey = e; m.last = { x: e.x, y: e.y }; m.dir = null; m.hunt = false; setState(m, 'stare', m.state === 'search' ? 0.6 : rnd(0.9, 1.2));
        sfx.scream(Math.max(snd.v, 0.08) * 1.5, snd.pan, false);
        fear.shake = 1;
        company.notify(`Etwas Großes hat ${e.name} gesehen${watched(m) ? '' : ` (in „${m.room.name}“)`} – lauf!`, 'bad');
      }
    }
    if (m.prey && m.state !== 'grab' && dist(m, m.prey) < KILL_R) {   // gepackt: festhalten, nicht mehr steuerbar
      const e = m.prey;
      setState(m, 'grab', GRAB); m.splat = false;
      Object.assign(e, { held: true, next: null, order: null }); e.drop();
      sfx.scream(Math.max(snd.v, 0.08) * 1.3, snd.pan, false);
      fear.shake = 1;
    }
    if (m.state === 'grab') { m.bot ? smash(m, dt) : grab(m, dt); continue; }
    // Zucken: einzelne Gelenke springen kurz an eine andere Stelle, beim Starren und Jagen heftiger
    const wild = m.state === 'stare' || m.state === 'chase' || m.state === 'feed' || m.state === 'wake';
    if ((m.tw -= dt) <= 0) {
      m.tw = rnd(0.04, wild ? 0.12 : 0.5);
      if (Math.random() < 0.35) m.twitch = {};
      const a = wild ? 5 : 3;
      m.twitch[JOINTS[Math.floor(Math.random() * JOINTS.length)]] = [rnd(-a, a), rnd(-a * 0.7, a * 0.7)];
      if (Math.random() < 0.3) m.ring = rnd(-3, 3);   // Krempe kippt ruckartig
    }
    if (m.state === 'nest') {   // schlaeft: wacht auf, wenn jemand nah kommt
      const e = company.staff.find(e => e.room === m.room && !e.held && dist(m, e) < WAKE);
      if (e) {
        setState(m, 'wake', WAKE_T); m.center = tile(e);
        sfx.clicks(Math.max(snd.v, 0.08), snd.pan, snd.muffle); fear.shake = Math.max(fear.shake, 0.6);
        company.notify(`Im Nest bei ${e.name} regt sich etwas${watched(m) ? '' : ` (in „${m.room.name}“)`}!`, 'bad');
      }
    } else if (m.state === 'wake') {   // richtet sich ruckartig auf, dann sucht es (sieht es jemanden: Schrei + Jagd)
      m.rise = Math.floor((1 - m.t / WAKE_T) * 6) / 6;
      if ((m.t -= dt) <= 0) { m.rise = 1; setState(m, 'search', 9); }
    }
    if (m.state === 'search' || m.state === 'chase') bash(m, dt, snd);
    if (m.state === 'wander' && m.free) mimic(m, dt, snd);
    if (m.state === 'wander') wander(m, dt, moved, snd);
    else if (m.state === 'search') search(m, dt, moved);
    else if (m.state === 'fetch') seekRover(m, dt);
    else if (m.state === 'stare') {
      if (!m.prey) { setState(m, 'wander'); continue; }
      if ((m.t -= dt) <= 0) { setState(m, 'chase'); m.sprint = true; m.burst = rnd(0.8, 1.5); m.repath = 0; m.lost = 0; m.shriek = rnd(0.5, 0.9); }
    } else if (m.state === 'chase') chase(m, dt, snd);
    else if (m.state === 'feed') { if (Math.random() < dt * 2) sfx.clicks(snd.v * 0.8, snd.pan, snd.muffle); if ((m.t -= dt) <= 0) setState(m, 'wander'); }

    // Stop-Motion: die Pose springt nur ein paar Mal pro Sekunde weiter; Kabel winden sich dagegen fliessend
    m.clock += dt;
    const fps = m.state === 'chase' ? 14 : m.state === 'stare' ? 20 : 7;
    m.anim = Math.floor(m.clock * fps) / fps;
    const st = Math.floor(m.anim * (m.state === 'chase' ? 6 : 2.5));   // Stelze setzt auf
    m.stepped = m.moving && st !== m.lastStep; m.lastStep = st;
    m.wig += dt * (wild ? 7 : 1.6);
    m.sway = m.state === 'chase' ? m.sway + (rnd(-6, 6) - m.sway) * Math.min(1, dt * 8) : Math.sin(m.anim * 1.3) * 4;

    // Angst: je naeher und je wilder, desto staerker (Brummen, Herzschlag, Wackeln, roter Rand)
    if (snd.d < Infinity) {
      const l = wild ? 0.6 + 0.4 * Math.max(0, 1 - snd.d / 12) : Math.max(0, 1 - snd.d / 14) * 0.45;
      if (l > lvl) { lvl = l; near = m.room; }
      if (m.state === 'chase' && snd.d < 5) fear.shake = Math.max(fear.shake, 0.35 * (1 - snd.d / 5));
    }
    if (!snd.v) continue;
    const hunting = m.state === 'chase';
    if (m.stepped) sfx.step(snd.v * (hunting && m.sprint ? 1.4 : 0.6), snd.pan, snd.muffle, hunting && m.sprint);
    if ((m.breath -= dt) <= 0) { m.breath = hunting ? rnd(0.6, 1.1) : rnd(2.5, 5); sfx.breath(snd.v * (hunting ? 1 : 0.6), snd.pan, snd.muffle, hunting); }
    if (m.state === 'wander' && Math.random() < dt * 0.08) sfx.clicks(snd.v, snd.pan, snd.muffle);   // Knacken in der Ferne
  }
  fear.level += (lvl - fear.level) * Math.min(1, dt * 2);
  if (near) fear.room = near;
  fear.shake = Math.max(0, fear.shake - dt * 1.2);
  sfx.dread(fear.level);
  if (fear.level > 0.3 && (fear.beat -= dt) <= 0) { fear.beat = 1.1 - fear.level * 0.65; sfx.heart(0.18 * fear.level); }
}
