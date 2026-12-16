// Still Life (Nutzer-Bilder): so gross wie ein Mensch, gebaut wie die normalen Figuren (player.js). Offene dunkle Jacke, helles Hemd,
// schwarze Hose, lange fahle Haende; statt Kopf ein haengender heller Sack mit schwarzem Loch, das nach vorn wie ein Schnabel absackt.
// Steht reglos in einem Zufalls-Teil. Sieht er jemanden, kreischt er und rennt tief vorgebeugt hinterher: ruckartig, in Schueben,
// die Arme schlackern. Erwischt er jemanden: sofort tot. Verliert er ihn aus den Augen, sucht er dort weiter (hunt.js), sonst schleicht er herum.
import { fillConvex, S } from './iso.js';
import { Player } from './player.js';
import { walkable } from './path.js';
import { company } from './company.js';
import { sfx } from './sound.js';
import { fear } from './bacteria.js';
import { LOSE, spot, tracks, steer, idle, follow, startSearch } from './hunt.js';

const HIT = 0.6, REST = 8, TALL = 1, FPS = 12;   // Kacheln, s Pause nach einem Opfer, Hoehe (normaler Mensch), Bilder/s
const tile = p => ({ x: Math.floor(p.x), y: Math.floor(p.y) });
export const stills = [];
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const rnd = (a, b) => a + Math.random() * (b - a);
const SACK = '#d6d2c0', SACK_D = '#a8a492', HOLE = '#060506';

export class StillLife extends Player {
  constructor(room, x, y) {
    super(x, y, room);
    Object.assign(this, { outfit: 'stilllife', tall: TALL, hunch: 1, collide: false, state: 'idle', t: 0, path: [], repath: 0, lost: 0, burst: 0, sprint: true, twitch: 1, shriek: 2, painted: -1 });
    this.ay = Math.round((54 * TALL + 14) * S);   // Fusspunkt im hoeheren Sprite, oben Platz fuer den Sack-Kopf
    this.sprite.height = this.ay + Math.round(6 * S);
    this.angle = this.target = Math.random() * Math.PI * 2;
  }
  paintLook() {   // Stop-Motion wie die anderen Wesen
    if (this.time - this.painted < 1 / FPS && this.painted >= 0) return;
    this.painted = this.time;
    super.paintLook();
  }
  // Arme: im Stehen haengen sie leicht vorn, beim Rennen schlackern sie lang und ungleich vor dem Koerper
  flail(side, T, g) {
    if (this.state !== 'chase') return [0.35 + 0.05 * Math.sin(T + side), 0.05];
    return [1 + 0.7 * Math.sin(T * (side > 0 ? 13 : 9) + side), 0.15 + 0.15 * Math.sin(T * 7 + side)];
  }
  // Kopf: langer heller Sack, oben rund, unten zur Blickseite haengend und spitz; vorn ein schwarzes Loch
  paintBare(s, head, f) {
    const side = (f.x - f.y) / Math.SQRT2, toward = (f.x + f.y) / Math.SQRT2, Z = S;
    const cx = Math.round(head.x), cy = Math.round(head.y - 2 * Z), lx = side * 4 * Z;   // Spitze haengt zur Blickseite
    const sack = [{ x: cx - 3.8 * Z, y: cy - 3 * Z }, { x: cx - 2.4 * Z, y: cy - 6 * Z }, { x: cx + 2.4 * Z, y: cy - 6 * Z }, { x: cx + 3.8 * Z, y: cy - 3 * Z },
      { x: cx + 3.2 * Z + lx * 0.4, y: cy + 4 * Z }, { x: cx + lx, y: cy + 9 * Z }, { x: cx - 3.2 * Z + lx * 0.4, y: cy + 4 * Z }];
    fillConvex(s, sack, SACK);
    fillConvex(s, [sack[3], sack[4], sack[5], { x: cx + lx * 0.5, y: cy }], SACK_D);   // Schattenseite
    if (toward > -0.5) {   // Loch: schmal, lang, wandert mit der Blickrichtung
      const hx = cx + side * 1.6 * Z, w = (1.2 + Math.max(0, toward)) * Z;
      fillConvex(s, [{ x: hx - w, y: cy - 4 * Z }, { x: hx + w, y: cy - 4 * Z }, { x: hx + w * 0.8 + lx * 0.5, y: cy + 6 * Z }, { x: hx - w * 0.8 + lx * 0.5, y: cy + 6 * Z }], HOLE);
    }
  }
}
// A-Sync Still Life (Nutzer-Bild): gelber Schutzanzug, aber verformt. Kapuze samt Buckel ist seitlich auf die Schulter gesackt
// (kein Gesicht), Beine breit und krumm gespreizt, Oberkoerper seitlich verbogen; ein Arm steif zur Seite, der andere haengt hinten.
// Beim Jagen verrutschen einzelne Bildstreifen kurz (laeuft "nicht synchron"). Verhalten wie das normale Still Life.
export class AsyncLife extends StillLife {
  constructor(room, x, y) {
    super(room, x, y);
    Object.assign(this, { suited: true, suit: 'async', splay: 4.5, droop: true, bend: rnd(2, 4) * (Math.random() < 0.5 ? -1 : 1) }); this.tilt = Math.sign(this.bend) * rnd(0.35, 0.5);   // Kopf zur Seite der Kruemmung geneigt   // droop: leeres schwarzes Visier (player.js)
  }
  headAt(P, lean, shoulderZ) { return P(0, lean + 2.5, shoulderZ + 2.5); }   // Kapuze haengt mittig nach vorn, schraeg (tilt)
  flail(side, T) {   // ein Arm steif weg vom Koerper, der andere haengt schlaff nach hinten
    const j = this.state === 'chase' ? 0.4 * Math.sin(T * (side > 0 ? 11 : 7)) : 0.03 * Math.sin(T + side);
    return side > 0 ? [0.6 + j, 0.55] : [-0.35 + j, 0.05];
  }
  paintSprite() {
    super.paintSprite();
    const s = this.sctx, W = this.sprite.width, H = this.sprite.height, hip = this.ay - Math.round(19 * S * this.tall);
    const src = s.getImageData(0, 0, W, H), out = s.createImageData(W, H);
    const glitch = this.state === 'chase' && Math.random() < 0.35 ? [Math.floor(rnd(0, hip)), Math.round(rnd(3, 7)), Math.round(rnd(-4, 4))] : null;
    for (let y = 0; y < H; y++) {
      const t = Math.max(0, (hip - y) / hip);   // 0 an der Huefte, 1 oben
      let dx = Math.round(this.bend * t * t);   // Wirbelsaeule seitlich gekrummt
      if (glitch && y >= glitch[0] && y < glitch[0] + glitch[1]) dx += glitch[2];
      for (let x = 0; x < W; x++) {
        const tx = x + dx;
        if (tx >= 0 && tx < W) out.data.set(src.data.subarray((y * W + x) * 4, (y * W + x) * 4 + 4), (y * W + tx) * 4);
      }
    }
    s.putImageData(out, 0, 0);
  }
}
export const makeStill = (room, x, y, kind) => kind?.startsWith('async') ? Object.assign(new AsyncLife(room, x, y), { suit: kind }) : new StillLife(room, x, y);   // kind = Anzugfarbe: 'async' (gelb) oder 'asyncgruen'
export const drawStill = (ctx, c) => {
  if (company.inBackrooms && c.room && !c.room.explored?.has(`${Math.floor(c.x)},${Math.floor(c.y)}`)) return;   // Unerkundetes nicht verraten
  c.draw(ctx);
};

// beim ersten Betreten eines Zufalls-Teils (main.js openPart), hoechstens ein Wesen je Teil
export function maybeStill(room, kind = ['', '', 'async', 'asyncgruen'][Math.floor(Math.random() * 4)]) {   // kind: halb normal, je ein Viertel A-Sync gelb/gruen
  for (let i = 0; i < 40; i++) {
    const x = Math.floor(Math.random() * room.W), y = Math.floor(Math.random() * room.H);
    if (walkable(room, x, y) && room.at(x, y) === '.' && dist({ x, y }, room.spawn ?? { x: -99, y: -99 }) > 12) return void stills.push(makeStill(room, x + 0.5, y + 0.5, kind));
  }
}

const near = c => Math.min(...company.staff.filter(e => e.room === c.room).map(e => dist(e, c)), 99);
// Geraeusche nur, wenn du diesen Teil ansiehst; leiser mit Abstand
const say = (c, name, v, ...rest) => { v *= company.view?.() === c.room ? Math.max(0, 1 - near(c) / 18) : 0; if (v > 0.005) sfx[name](v, ...rest); };

export function updateStills(dt) {
  const hunted = [];   // fuer Adrenalin (bacteria.js updateMonsters)
  for (const c of stills) {
    let dir = null, hurry = false;
    const e = c.victim;
    if (c.state === 'chase') {
      if (!e || !company.staff.includes(e) || e.held) { Object.assign(c, { state: 'idle', victim: null, t: REST }); continue; }
      if (e.room !== c.room) { Object.assign(c, { state: 'idle', victim: null }); follow(c, e) || startSearch(c, c.last ?? c); continue; }   // durch einen Ausgang entkommen: hinterher
      c.lost = tracks(c, e) ? 0 : c.lost + dt;   // sieht oder hoert es noch
      if (!c.lost) c.last = { x: e.x, y: e.y };
      if (c.lost > LOSE) { Object.assign(c, { state: 'idle', victim: null }); startSearch(c, c.last); continue; }   // aus den Augen: sucht dort weiter
      hunted.push(e);
      if ((c.burst -= dt) <= 0) { c.sprint = !c.sprint; c.burst = c.sprint ? rnd(0.8, 1.8) : rnd(0.15, 0.4); c.painted = -1; }   // rennt in Schueben, dazwischen stockt und zuckt er
      dir = steer(c, dt, tile(c.last), 0.4) ?? (c.lost ? null : { x: e.x - c.x, y: e.y - c.y }); hurry = true;
      c.speedMul = c.sprint ? 1.05 : 0.2;   // Sprint etwa so schnell wie ein rennender Erkunder, dann stockt er
      c.hunch = 5 + 1.5 * Math.sin(c.time * 17);   // tief vorgebeugt, der Oberkoerper ruckt
      if ((c.shriek -= dt) <= 0) { c.shriek = rnd(1.5, 3); say(c, c.droop ? 'yell' : 'wail', 0.22); }
      if (dist(c, e) < 6) fear.shake = Math.max(fear.shake, 0.35 * (1 - dist(c, e) / 6));
      if (dist(c, e) < HIT) kill(c, e);
    } else {
      c.hunch = c.seek ? 3 : 1;   // sucht: vorgebeugt
      const p = (c.t -= dt) <= 0 && spot(c);
      if (p) {   // sieht jemanden: kreischt und rennt los
        Object.assign(c, { state: 'chase', victim: p, repath: 0, lost: 0, last: { x: p.x, y: p.y }, sprint: true, burst: rnd(0.8, 1.4), shriek: rnd(1.5, 2.5), seek: null, travel: null });
        c.angle = Math.atan2(p.y - c.y, p.x - c.x); c.painted = -1;
        say(c, c.droop ? 'yell' : 'wail', 0.35);
        if (company.view?.() === c.room) fear.shake = 1;
        company.notify(`Etwas mit Kapuze rennt auf ${p.name} zu – lauf!`, 'bad');
      } else dir = idle(c, dt, 0.45);   // schleicht herum oder sucht, wo er jemanden zuletzt sah
    }
    if ((c.twitch -= dt) <= 0) {   // Zucken: Koerper reisst kurz herum
      c.twitch = c.state === 'chase' ? rnd(0.3, 0.9) : rnd(4, 9);
      c.angle += rnd(-0.9, 0.9); c.painted = -1;
    }
    const before = Math.floor(c.phase / Math.PI);
    c.update(dt, dir, hurry);
    if (dir && Math.floor(c.phase / Math.PI) !== before) say(c, 'patter', hurry ? 0.14 : 0.07);
  }
  return hunted;
}
function kill(c, e) {
  if (company.view?.() === c.room) { fear.shake = 1.4; sfx.splat(0.3); }
  say(c, c.droop ? 'yell' : 'wail', 0.4);
  company.die(e, 'von der Gestalt mit der Kapuze getötet worden');
  Object.assign(c, { state: 'idle', t: REST, victim: null, path: [] });
}
