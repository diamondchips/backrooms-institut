// Der Kapitaen (Nutzer-Bilder): eine uebergrosse Piraten-Puppe, gebaut wie die normalen Figuren (player.js), nur in die Hoehe gestreckt:
// Dreispitz, Bart, aufgerissene Augen, gelber Mantel mit Blutfleck, tuerkise Aermel, Schaerpe mit Guertel, rechts ein Holzbein.
// Dreht sich wie alle Figuren, bewegt sich aber falsch: Stop-Motion-Ruckeln, Hinken mit Schueben, ploetzliches Kopf-/Koerperzucken,
// Stehenbleiben und Starren. Steht still in einem Zufalls-Teil; kommt jemand in Sicht, humpelt er hinterher. Erwischt er jemanden: sofort tot.
import { fillConvex, S } from './iso.js';
import { Player } from './player.js';
import { walkable } from './path.js';
import { company } from './company.js';
import { sfx } from './sound.js';
import { fear } from './bacteria.js';
import { LOSE, spot, tracks, steer, idle, follow, startSearch } from './hunt.js';

const HIT = 0.7, REST = 6, TALL = 2, PAD = 3, FPS = 9, HOLD = 1.6, DRAG = 1.3;   // Kacheln, s, Hoehe/Schulterpolster, Bilder/s (Stop-Motion), s Festhalten, Kacheln Leiche hinter ihm
export const captains = [];
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const rnd = (a, b) => a + Math.random() * (b - a);
const tile = p => ({ x: Math.floor(p.x), y: Math.floor(p.y) });
const BEARD = '#140e0a', BEARD_G = '#5e5650', HAT = '#8a6c48', HAT_D = '#64492e', EYE = '#e6dcc2', SKIN = '#5e3a24', SKIN_D = '#432818', SKIN_L = '#7a5034', WRINKLE = '#3a2214', LIP = '#1e0c08';   // brauner Filzhut wie im Bild

export class Captain extends Player {
  constructor(room, x, y) {
    super(x, y, room);
    Object.assign(this, { outfit: 'kapitaen', tall: TALL, pad: PAD, peg: true, limp: 5, collide: false, state: 'idle', t: 0, path: [], repath: 0, moan: 4, twitch: 1, jerk: 0, stall: 0, painted: -1, lastStep: 0 });
    this.ay = Math.round((54 * TALL + 30) * S);   // Fusspunkt im hoeheren Sprite, oben Platz fuer Hut und hochgerissene Arme
    this.sprite.height = this.ay + Math.round(6 * S);
    this.angle = this.target = Math.random() * Math.PI * 2;
  }
  // Stop-Motion: das Bild springt nur ein paar Mal pro Sekunde weiter
  paintLook() {
    if (this.time - this.painted < 1 / FPS && this.painted >= 0) return;
    this.painted = this.time;
    super.paintLook();
  }
  // Arme (player.js: [Winkel nach vorn, wie weit zur Seite]): beim Jagen schlenkern sie steif und ungleich nach vorn, hinten und zur Seite, beim Packen beide nach vorn
  flail(side, T, g) {
    if (this.state === 'grab') return [1.4 + 0.12 * Math.sin(T * 25 + side), 0.1];
    if (this.corpse && side > 0) return [-0.25, 0.2];   // schleppt die Leiche: rechter Arm haengt leicht nach hinten, die Hand umfasst ihren Arm
    if (this.state !== 'hunt') return [g + 0.15 * Math.sin(T * 0.9 + side * 2), 0.15 + 0.1 * Math.sin(T * 0.7 + side)];
    return [0.5 + 0.7 * Math.sin(T * (side > 0 ? 2.3 : 3.4) + side) + 0.25 * Math.sin(T * 9 + side * 3), Math.max(0, 0.35 + 0.65 * Math.sin(T * (side > 0 ? 1.7 : 2.6) + side * 2.5))];   // steif nach vorn/hinten und weit zur Seite, beide Arme verschieden
  }
  // Schaerpe und Guertel um den Bauch, Blutfleck auf der Brust (nur von vorn)
  dress({ parts, P, line, center, hipZ, shoulderZ, lean, f }) {
    const toward = (f.x + f.y) / Math.SQRT2, z = hipZ + 5, fz = (a, zz) => P(a, lean * (zz - hipZ) / 12 + 2.6, zz);
    parts.push({ depth: center - 0.01, draw: () => line(P(0, lean - 0.3, shoulderZ - 1), P(0, lean + 0.3, shoulderZ + 5), Math.round(3.2 * S), () => SKIN_D) });   // Hals ganz hinten: Rumpf und Polster verdecken ihn, nur oben zwischen Kragen und Kopf sichtbar
    for (const sd of [-1, 1]) {   // Schulterpolster: dicke Puffaermel-Wulst vom Hals bis ueber den Armansatz
      const a = P(sd * 2.5, lean, shoulderZ + 1), b = P(sd * (5.2 + this.pad), lean, shoulderZ - 1.5);
      parts.push({ depth: (a.d + b.d) / 2 + 0.002, draw: () => {
        line(a, b, Math.round(5.5 * S), () => '#4e7c66');
        line({ x: a.x, y: a.y - 1 }, { x: b.x, y: b.y - 1 }, Math.round(4 * S), () => '#6fa58c');
        line({ x: a.x - 1, y: a.y - 2 }, { x: b.x - 1, y: b.y - 2 }, Math.round(1.5 * S), () => '#8cbfa6');
      } });
    }
    parts.push({ depth: center + 0.0006, draw: () => {
      line(fz(-4.4, z), fz(4.4, z), Math.round(2.6 * S), () => '#6e5f78');   // Schaerpe
      line(fz(-4.2, z), fz(4.2, z), Math.round(1.4 * S), () => '#151210');   // Guertel
      if (toward > -0.3) {
        line(fz(-0.8, z), fz(0.8, z), Math.round(2 * S), () => '#d8b44a');  // Goldschnalle
        line(fz(-1.2, z - 1), fz(-1.8, z - 9), Math.round(1.6 * S), () => '#6e5f78');   // haengendes Schaerpen-Ende
      }
      if (toward > 0.2) line(fz(-0.6, shoulderZ - 1), fz(-1, shoulderZ - 7), Math.round(1.4 * S), () => '#6a2414');   // Blut
    } });
  }
  // Kopf (Nutzer-Bild): alter, faltiger Puppenkopf mit dunkler Haut, Stirnfalten, hochgezogenen Brauen, starren Augen mit Traenensaecken,
  // breiter Nase, vollem grau meliertem Bart bis unter das Kinn und schief offenem Mund; brauner Dreispitz mit Feder
  paintBare(s, head, f) {
    const Z = S * 1.3;   // Kopf und Hut groesser als beim Menschen: Platz fuer Einzelheiten
    const side = (f.x - f.y) / Math.SQRT2, toward = (f.x + f.y) / Math.SQRT2, sg = Math.sign(side) || 1;
    const cx = Math.round(head.x), cy = Math.round(head.y), RX = 3.2 * Z, RY = 4.6 * Z;
    const fx = Math.round(cx + side * 1.4 * Z), front = toward > -0.3, k = Math.max(0.45, toward);   // Gesichtsmitte wandert mit der Blickrichtung, Gesicht gestaucht von der Seite
    const prof = Math.abs(side) > 0.6 && toward < 0.45;   // von der Seite: nur ein Auge, Hinterkopf ohne Bart
    const px = (x, y, c) => { s.fillStyle = c; s.fillRect(Math.round(x), Math.round(y), 1, 1); };
    const grey = (x, y) => ((x * 7 + y * 13) % 11 === 0 ? BEARD_G : BEARD);  // fast schwarzer Bart, vereinzelt grau
    for (let oy = Math.floor(-RY); oy <= RY; oy++) for (let ox = Math.floor(-RX); ox <= RX; ox++) {
      const v = oy / RY, u = (cx + ox - fx) / Z;   // v: -1 Scheitel .. 1 Kinn, u: Abstand zur Gesichtsmitte in Kopf-Einheiten
      const inHead = Math.abs(ox / RX) ** 3.5 + Math.abs(v) ** 2.5 <= 1;   // kantiger Puppenkopf, nicht rund
      if (!inHead) continue;
      const back = Math.abs(side) > 0.3 && u * sg < -2.2;   // Hinterkopf auf der vom Gesicht abgewandten Seite
      let c = toward < -0.35 || back ? SKIN_D : ox > 0.45 * RX ? SKIN_D : SKIN;
      if (front && !back && ox < -0.3 * RX && v > -0.2 && v < 0.2) c = SKIN_L;              // Wangenknochen im Licht
      if (!front || back) { if (back && u * sg > -3.2 && v > 0.1) c = grey(ox, oy); }     // von hinten kein Bart, von der Seite nur am Kiefer bis zum Ohr
      else if (v > 0.4 || (v > 0.1 && Math.abs(u) > 1.7 * k)) c = grey(ox, oy);             // Vollbart: Wangen, Kiefer, Kinn
      s.fillStyle = c; s.fillRect(cx + ox, cy + oy, 1, 1);
    }
    if (front) {
      const X = u => fx + u * Z * k, Y = v => cy + v * RY;
      for (let u = -1.8; u <= 1.8; u += 1 / Z) px(X(u), Y(-0.68) + (Math.abs(u) > 1 ? 1 : 0), WRINKLE);   // Stirnfalte unter der Hutkrempe
      for (const e of prof ? [-sg] : [-1, 1]) {
        const ex = Math.round(prof ? fx - sg : X(e * 1.6)), ey = Math.round(Y(-0.22));       // weit auseinander; von der Seite ein Auge knapp hinter der Gesichtskante
        const out = e < 0 ? ex - 2 : ex + 1, inn = e < 0 ? ex + 1 : ex - 2;                   // aussen / zur Nase hin
        s.fillStyle = WRINKLE; s.fillRect(ex - 2, ey - 2, 4, 1);                              // tiefe Augenhoehle ueber dem Auge
        px(out, ey - 4, BEARD); px(ex - 1, ey - 3, BEARD); px(ex, ey - 3, BEARD); px(inn, ey - 2, BEARD);   // wuetende Braue: innen tief, aussen hoch
        s.fillStyle = EYE;                                                                    // grosser runder Glasaugapfel
        s.fillRect(ex - 1, ey - 1, 2, 1); s.fillRect(ex - 2, ey, 4, 2); s.fillRect(ex - 1, ey + 2, 2, 1);   // weit aufgerissen
        s.fillStyle = '#2a160c'; s.fillRect(prof ? ex - (sg < 0 ? 2 : 0) : ex - 1, ey, 2, 2);   // grosse dunkle Iris; von der Seite schaut sie nach vorn
        px(prof ? ex - (sg < 0 ? 2 : 0) : ex - 1, ey, '#f4eee0');                            // Glanzpunkt: wie Glas
        px(ex - 1, ey + 3, WRINKLE); px(ex, ey + 3, WRINKLE); px(ex + e, ey + 4, WRINKLE);   // Traenensack
      }
      px(X(0), Y(-0.05), SKIN_L); px(X(0), Y(0.08), SKIN_L);                               // Nasenruecken
      if (!prof) { px(X(-0.5), Y(0.2), WRINKLE); px(X(0.5), Y(0.2), WRINKLE); px(X(-1.3), Y(0.18), WRINKLE); px(X(1.3), Y(0.18), WRINKLE); }   // Nasenloecher, Falten
      const mx = Math.round(prof ? fx + sg : X(0)), my = Math.round(Y(0.42)), hw = prof ? 1 : 2;   // halb offener Mund im Bart
      s.fillStyle = LIP; s.fillRect(mx - hw, my, hw * 2 + 1, 3);
      s.fillStyle = '#d8ccae'; s.fillRect(mx - hw + 1, my, hw * 2 - 1, 1);                    // obere Zaehne
      s.fillStyle = '#140608'; s.fillRect(mx - hw + 1, my + 1, hw * 2 - 1, 1);                // dunkler Spalt
    }
    // Dreispitz: Kopfteil, darunter die Krempe als breites Dreieck; die Spitze zeigt in Blickrichtung
    const top = cy - RY, w = 9.5 * Z, tip = side * 4 * Z;
    fillConvex(s, [{ x: cx - 4.2 * Z, y: top + 1 }, { x: cx + 4.2 * Z, y: top + 1 }, { x: cx + 3 * Z, y: top - 6 * Z }, { x: cx - 3 * Z, y: top - 6 * Z }], HAT_D);
    fillConvex(s, [{ x: cx - w, y: top - 4 * Z }, { x: cx + w, y: top - 4 * Z }, { x: cx + tip, y: top + 0.9 * Z }], HAT);   // Krempe laesst die Stirn frei
    s.fillStyle = EYE; s.fillRect(Math.round(cx - side * 7 * Z), Math.round(top - 4.5 * Z), 2, 4);   // Feder
  }
}
export const makeCaptain = (room, x, y) => new Captain(room, x, y);
export const drawCaptain = (ctx, c) => {
  if (company.inBackrooms && c.room && !c.room.explored?.has(`${Math.floor(c.x)},${Math.floor(c.y)}`)) return;   // Unerkundetes nicht verraten
  c.draw(ctx);
};

// beim ersten Betreten eines Zufalls-Teils (main.js openPart), wie die Moebel-Krabbe
export function maybeCaptain(room) {
  for (let i = 0; i < 40; i++) {
    const x = Math.floor(Math.random() * room.W), y = Math.floor(Math.random() * room.H);
    if (walkable(room, x, y) && room.at(x, y) === '.' && dist({ x, y }, room.spawn ?? { x: -99, y: -99 }) > 10) return void captains.push(makeCaptain(room, x + 0.5, y + 0.5));
  }
}

const near = c => Math.min(...company.staff.filter(e => e.room === c.room).map(e => dist(e, c)), 99);
// Geraeusche nur, wenn du diesen Teil ansiehst; leiser mit Abstand
const say = (c, name, v, ...rest) => { v *= company.view?.() === c.room ? Math.max(0, 1 - near(c) / 16) : 0; if (v > 0.005) sfx[name](v, ...rest); };

export function updateCaptains(dt) {
  const hunted = [];   // fuer Adrenalin (bacteria.js updateMonsters): Gejagte rennen schneller
  for (const c of captains) {
    let dir = null;
    if ((c.moan -= dt) <= 0) {   // stoehnt und knarzt ab und zu, auch im Stehen
      c.moan = c.state === 'hunt' ? rnd(1.8, 3.5) : rnd(5, 11);
      say(c, 'growl', c.state === 'hunt' ? 0.3 : 0.18, 0, false, c.state === 'hunt' && Math.random() < 0.4);   // tiefes Grollen, beim Jagen manchmal Bruellen
      if (Math.random() < 0.6) say(c, 'creak', 0.1);
    }
    if (c.state !== 'grab' && (c.twitch -= dt) <= 0) {   // Zucken: Koerper reisst kurz in eine falsche Richtung, Glieder knacken
      c.twitch = c.state === 'hunt' ? rnd(0.5, 1.6) : rnd(2, 5);
      c.angle += rnd(-1.2, 1.2); c.painted = -1;
      if (Math.random() < 0.5) say(c, 'clicks', 0.1);
    }
    const e = c.victim;
    if (c.state === 'grab') {   // haelt das Opfer vor sich wie die Lebensform, es zappelt; dann tot
      if (!e || !company.staff.includes(e)) { Object.assign(c, { state: 'idle', t: REST, victim: null }); continue; }
      Object.assign(e, { x: c.x + Math.cos(c.angle) * 0.45 + rnd(-0.05, 0.05), y: c.y + Math.sin(c.angle) * 0.45 + rnd(-0.05, 0.05) });
      if (company.view?.() === c.room) fear.shake = Math.max(fear.shake, 0.4);
      if ((c.t -= dt) <= 0) kill(c, e);
    } else if (c.state === 'hunt') {
      if (!e || !company.staff.includes(e) || e.held) Object.assign(c, { state: 'idle', victim: null, path: [] });
      else if (e.room !== c.room) { Object.assign(c, { state: 'idle', victim: null }); follow(c, e) || startSearch(c, c.last ?? c); }   // durch einen Ausgang entkommen: hinterher
      else {
        c.lost = tracks(c, e) ? 0 : c.lost + dt;   // sieht oder hoert es noch
        if (!c.lost) c.last = { x: e.x, y: e.y };
        if (c.lost > LOSE) { Object.assign(c, { state: 'idle', victim: null }); startSearch(c, c.last); }   // aus den Augen: sucht dort weiter
        else if ((c.stall -= dt) > 0) hunted.push(e);   // bleibt stehen und starrt
        else {
          hunted.push(e);
          if (Math.random() < dt * 0.08) c.stall = rnd(0.4, 0.8);   // selten kurz stehen bleiben und starren
          dir = steer(c, dt, tile(c.last)) ?? (c.lost ? null : { x: e.x - c.x, y: e.y - c.y });
          c.speedMul = Math.sin(c.phase) > 0 ? 1 : 1.85;   // Hinken: auf dem Holzbein sackt er weg und wird kurz langsamer, mit dem guten Fuss latscht er normal
          if (dist(c, e) < 6) fear.shake = Math.max(fear.shake, 0.25 * (1 - dist(c, e) / 6));
          if (dist(c, e) < HIT) {   // gepackt: festhalten, nicht mehr steuerbar; die geschleppte Leiche laesst er liegen
            Object.assign(c, { state: 'grab', t: HOLD, path: [], corpse: null }); c.painted = -1; dir = null;
            Object.assign(e, { held: true, next: null, order: null }); e.drop?.();
            say(c, 'clicks', 0.2); say(c, 'growl', 0.4, 0, false, true);
            if (company.view?.() === c.room) fear.shake = 1;
          }
        }
      }
    } else {
      const p = (c.t -= dt) <= 0 && spot(c);
      if (p) {
        Object.assign(c, { state: 'hunt', victim: p, repath: 0, stall: 0.8, lost: 0, last: { x: p.x, y: p.y }, seek: null, travel: null });   // erst kurz starren
        c.angle = Math.atan2(p.y - c.y, p.x - c.x); c.painted = -1;
        if (company.view?.() === c.room) fear.shake = Math.max(fear.shake, 0.6);
        say(c, 'clicks', 0.15); say(c, 'growl', 0.4, 0, false, true); c.moan = rnd(2, 3);   // sieht jemanden: bruellt
        company.notify(`Eine riesige Puppe humpelt auf ${p.name} zu!`, 'bad');
      } else dir = idle(c, dt, 0.5);   // latscht herum oder sucht, wo er jemanden zuletzt sah
    }
    const v = c.state !== 'idle' && c.victim;
    const before = Math.floor(c.phase / Math.PI);
    c.update(dt, dir);
    if (!dir && v && c.state !== 'grab') c.target = Math.atan2(v.y - c.y, v.x - c.x);   // starrt das Opfer an (Player.update dreht weich)
    if (Math.floor(c.phase / Math.PI) !== before) say(c, (c.lastStep ^= 1) ? 'bang' : 'step', 0.12, 0, false, true);   // Holzbein klackt, Fuss stampft
    drag(c);
  }
  return hunted;
}
// geschleppte Leiche (main.js zeichnet sie liegend, ihr Arm in seiner Hand): rutscht DRAG Kacheln hinter ihm her, bremst ihn nicht
function drag(c) {
  const b = c.corpse;
  if (!b || !company.corpses?.includes(b)) return void (c.corpse = null);
  b.part = c.room.name;
  const dx = c.x - b.x, dy = c.y - b.y, d = Math.hypot(dx, dy);
  if (d > DRAG * 2) Object.assign(b, { x: c.x - Math.cos(c.angle) * DRAG, y: c.y - Math.sin(c.angle) * DRAG });   // Teilwechsel: direkt hinter ihn
  else if (d > DRAG) { b.x += dx * (1 - DRAG / d); b.y += dy * (1 - DRAG / d); }
}
function kill(c, e) {
  if (company.view?.() === c.room) { fear.shake = 1.4; sfx.splat(0.3); }
  company.die(e, 'von der riesigen Puppe erschlagen worden');
  const b = company.corpses?.at(-1);
  Object.assign(c, { state: 'idle', t: REST, victim: null, path: [], corpse: b?.name === e.name ? b : null });   // nimmt die Leiche mit
}
