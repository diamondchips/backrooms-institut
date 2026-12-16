// Moebel-Krabbe (docs/backrooms-content.md): steht getarnt als Stuhl oder Tisch in einem Backrooms-Teil.
// Schaut keiner hin (niemand blickt in ihre Richtung, keine Taschenlampe trifft sie), laeuft sie auf den eigenen Moebelbeinen los,
// sie dreht sich zum Opfer, rennt klappernd los und wirft sich zuletzt im Sprung darauf: umgehauen (main.js company.knockDown),
// beim zweiten Mal tot. Danach flieht sie und erstarrt wieder als Moebel. Waehrend der Jagd: Angst wie beim Bacteria.
import { toScreen, fillConvex } from './iso.js';
import { walkable, findPath } from './path.js';
import { company } from './company.js';
import { sfx } from './sound.js';
import { fear } from './bacteria.js';

const NEAR = 7, LOOK = 1.1, WAIT = 1.2, RUN = 2.2, LEAP = 1.5, GIVE_UP = 7, HIT = 0.6, REST = 25, KILLS = 2;   // Kacheln, rad, s, Kacheln/s, s bis sie aufgibt, Treffer bis tot
export const crabs = [];
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const turn = a => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
const TOP = '#8a6a48', LEFT = '#6e5238', RIGHT = '#5a422c', LEG = '#3e2c1c';

export const makeCrab = (room, x, y, kind) => ({ room, x, y, kind, ang: Math.floor(Math.random() * 4) * Math.PI / 2, state: 'still', t: 0, path: [], clock: 0, snd: 0, z: 0, tilt: 0 });
// beim ersten Betreten eines Zufalls-Teils (main.js openPart): mit etwas Glueck eine Krabbe auf einer freien Kachel
export function maybeCrab(room) {
  for (let i = 0; i < 40; i++) {
    const x = Math.floor(Math.random() * room.W), y = Math.floor(Math.random() * room.H);
    if (walkable(room, x, y) && room.at(x, y) === '.') return void crabs.push(makeCrab(room, x + 0.5, y + 0.5, Math.random() < 0.5 ? 'stuhl' : 'tisch'));
  }
}

// schaut gerade jemand hin? Blickrichtung (angle) zeigt auf sie, oder sie liegt im Lichtkegel
const looked = c => company.staff.some(e => e.room === c.room && dist(e, c) < 14 && turn(Math.atan2(c.y - e.y, c.x - e.x) - e.angle) < (e.lamp && !e.lampOff ? 0.45 : LOOK));
const prey = c => company.staff.filter(e => e.room === c.room && e.exploring && !e.held && !(e.knocked > 0) && dist(e, c) < NEAR).sort((a, b) => dist(a, c) - dist(b, c))[0];

// ein Stueck in Richtung (dx, dy), dabei dreht sie sich dorthin
function move(c, dx, dy, v, dt) {
  const d = Math.hypot(dx, dy);
  if (d < 0.01) return;
  const k = Math.min(d, v * dt) / d;
  c.x += dx * k; c.y += dy * k;
  const a = Math.atan2(dy, dx), diff = Math.atan2(Math.sin(a - c.ang), Math.cos(a - c.ang));
  c.ang += diff * Math.min(1, dt * 10);
}
function walk(c, dt) {
  const p = c.path[0];
  if (!p) return false;
  const dx = p.x + 0.5 - c.x, dy = p.y + 0.5 - c.y;
  if (Math.hypot(dx, dy) < 0.08) { c.path.shift(); return true; }
  move(c, dx, dy, RUN, dt);
  return true;
}
const goTo = (c, t) => { c.path = findPath(c.room, c, (a, b) => a === Math.floor(t.x) && b === Math.floor(t.y)) ?? []; };

// Rueckgabe fuer bacteria.js updateMonsters: Angst (Brummen, Herzschlag, Wackeln, roter Rand) und wer Adrenalin hat
export function updateCrabs(dt) {
  let lvl = 0, room = null;
  const hunted = [];
  for (const c of crabs) {
    c.clock += dt;
    if (c.state === 'still') {   // Moebel: wartet, bis jemand nah ist und keiner hinsieht
      if ((c.creak = (c.creak ?? Math.random() * 8) - dt) <= 0) {   // knarzt ab und zu leise wie ein Holzboden, auch im Stillstand
        c.creak = 5 + Math.random() * 9;
        const d = Math.min(...company.staff.filter(e => e.room === c.room).map(e => dist(e, c)), 99);
        if (company.view?.() === c.room && d < 12) sfx.creak(0.12 * (1 - d / 12));
      }
      if ((c.t -= dt) > 0) continue;
      c.calm = prey(c) && !looked(c) ? (c.calm ?? 0) + dt : 0;
      if (c.calm > WAIT) {
        Object.assign(c, { state: 'run', target: prey(c), repath: 0, chase: 0 });
        if (company.view?.() === c.room) { fear.shake = 1; sfx.scuttle(0.4); }
        company.notify(`Ein ${c.kind === 'stuhl' ? 'Stuhl' : 'Tisch'} bewegt sich auf ${c.target.name} zu – lauf!`, 'bad');
      }
      continue;
    }
    const e = c.target;
    if (c.state === 'run' || c.state === 'leap') {
      if (!e || e.room !== c.room || !company.staff.includes(e) || e.knocked > 0) { flee(c); continue; }
      hunted.push(e);
      const d = Math.min(...company.staff.filter(o => o.room === c.room).map(o => dist(o, c)));
      if (c.room === company.view?.()) { const l = 0.6 + 0.4 * Math.max(0, 1 - d / 12); if (l > lvl) { lvl = l; room = c.room; } if (d < 5) fear.shake = Math.max(fear.shake, 0.35 * (1 - d / 5)); }
      noise(c, dt);
    }
    if (c.state === 'run') {   // rennt auf das Opfer zu, leicht vorgebeugt; nah dran: Sprung. Zu weit weg oder zu lange: gibt auf
      c.tilt += (4 - c.tilt) * Math.min(1, dt * 6);
      if ((c.chase += dt) > GIVE_UP || dist(c, e) > NEAR * 1.5) { flee(c); continue; }
      if ((c.repath -= dt) <= 0) { c.repath = 0.3; goTo(c, e); }
      walk(c, dt);
      if (dist(c, e) < LEAP) Object.assign(c, { state: 'leap', t: 0, from: { x: c.x, y: c.y }, to: { x: e.x, y: e.y } });
      continue;
    }
    if (c.state === 'leap') {   // wirft sich nach vorn gebeugt auf die Person (bleibt am Boden, Nutzer: nicht gross machen)
      c.t += dt / 0.45;
      move(c, c.to.x - c.x, c.to.y - c.y, 5, dt);
      c.tilt = 4 + Math.sin(Math.min(1, c.t) * Math.PI) * 14;   // wirft sich nach vorn: Platte kippt, Vorderkante zur Person
      if (c.t < 1) continue;
      c.tilt = 4;
      if (dist(c, e) < LEAP * 0.7) hit(c, e); else c.state = 'run';
      continue;
    }
    // flieht ein Stueck und erstarrt dort wieder
    if (!walk(c, dt) || (c.t -= dt) <= 0) Object.assign(c, { state: 'still', t: REST, path: [], x: Math.floor(c.x) + 0.5, y: Math.floor(c.y) + 0.5, ang: Math.round(c.ang / (Math.PI / 2)) * Math.PI / 2 });
    else noise(c, dt);
  }
  return { lvl, room, hunted };
}
function hit(c, e) {
  e.crabHits = (e.crabHits ?? 0) + 1;
  const what = c.kind === 'stuhl' ? 'Stuhl' : 'Tisch';
  if (company.view?.() === c.room) fear.shake = 1.2;
  if (e.crabHits >= KILLS) { if (company.view?.() === c.room) sfx.splat(0.3); company.die(e, `von einem ${what} erschlagen worden`); }
  else company.knockDown?.(e, (e.x - c.x) * 0.8, (e.y - c.y) * 0.8, 'Umgehauen – liegt am Boden', `wurde von einem ${what} umgehauen! Beim nächsten Mal überlebt ${e.name} das nicht.`);
  flee(c);
}
function flee(c) {
  Object.assign(c, { state: 'flee', t: 3, target: null, z: 0, tilt: 0 });
  for (let i = 0; i < 20; i++) {
    const x = Math.floor(c.x + (Math.random() - 0.5) * 16), y = Math.floor(c.y + (Math.random() - 0.5) * 16);
    if (walkable(c.room, x, y) && c.room.at(x, y) === '.') { goTo(c, { x, y }); if (c.path.length) return; }
  }
}
// Klappern nur hoerbar, wenn du diesen Teil ansiehst; leiser mit Abstand zum naechsten Menschen
function noise(c, dt) {
  if ((c.snd -= dt) > 0 || company.view?.() !== c.room) return;
  c.snd = 0.12 + Math.random() * 0.1;
  const d = Math.min(...company.staff.filter(e => e.room === c.room).map(e => dist(e, c)), 30);
  sfx.scuttle(0.35 * Math.max(0.15, 1 - d / 20), 0, false);
}

// ---------- Zeichnen (main.js, mit dem Licht der Kachel abgedunkelt) ----------
// Punkt im Moebel (lx nach vorn = Blickrichtung ang, ly zur Seite) in Welt/Bildschirm
const at = (c, lx, ly, z) => {
  const s = Math.sin(c.ang), k = Math.cos(c.ang);
  return toScreen(c.x + lx * k - ly * s, c.y + lx * s + ly * k, z + c.z - lx * c.tilt);   // tilt: nach vorn gebeugt
};
// gedrehter Quader: sichtbare Seiten (Normale zur Kamera, +x+y) und Deckel
function rbox(ctx, c, x0, y0, w, d, z, h) {
  const loc = [[x0, y0], [x0 + w, y0], [x0 + w, y0 + d], [x0, y0 + d]], s = Math.sin(c.ang), k = Math.cos(c.ang);
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = loc[i], [bx, by] = loc[(i + 1) % 4], nlx = by - ay, nly = -(bx - ax);   // Aussennormale (lokal)
    const nx = nlx * k - nly * s, ny = nlx * s + nly * k;
    if (nx + ny <= 0) continue;
    fillConvex(ctx, [at(c, ax, ay, z), at(c, bx, by, z), at(c, bx, by, z + h), at(c, ax, ay, z + h)], ny > nx ? LEFT : RIGHT);
  }
  fillConvex(ctx, loc.map(([a, b]) => at(c, a, b, z + h)), TOP);
}
function line(ctx, a, b, w) {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)));
  for (let i = 0; i <= n; i++) ctx.fillRect(Math.round(a.x + (b.x - a.x) * i / n) - (w >> 1), Math.round(a.y + (b.y - a.y) * i / n) - (w >> 1), w, w);
}
// eigenes Moebelbein (Nutzer-Video): haengt am Gelenk unter der Platte und schwingt wie eine Stelze vor und zurueck,
// diagonale Paare im Wechsel; das schwingende Bein hebt den Fuss leicht an
function crabLeg(ctx, c, lx, ly, base, i) {
  const ph = c.clock * 14 + ((i === 0 || i === 3) ? 0 : Math.PI), swing = Math.sin(ph) * 0.22, up = Math.max(0, Math.cos(ph)) * 2.5;
  const hip = at(c, lx, ly, base), foot = at(c, lx + swing, ly * 1.15, up - c.z);
  ctx.fillStyle = LEG; line(ctx, hip, foot, 3);
}
export function drawCrab(ctx, c) {
  if (company.inBackrooms && c.room && !c.room.explored.has(`${Math.floor(c.x)},${Math.floor(c.y)}`)) return;   // Unerkundetes nicht verraten
  const chair = c.kind === 'stuhl', moving = c.state !== 'still', lift = moving ? 1 + Math.abs(Math.sin(c.clock * 14)) * 1.5 : 0, base = (chair ? 10 : 14) + lift, r = chair ? 0.27 : 0.36;
  const legs = [[r, r], [r, -r], [-r, r], [-r, -r]];   // nur die eigenen vier Beine
  const behind = ([lx, ly]) => { const s = Math.sin(c.ang), k = Math.cos(c.ang); return lx * k - ly * s + lx * s + ly * k < 0; };   // weiter weg von der Kamera
  const drawLeg = ([lx, ly], i) => moving ? crabLeg(ctx, c, lx, ly, base, i) : rbox(ctx, c, lx - 0.035, ly - 0.035, 0.07, 0.07, 0, base);
  legs.forEach((l, i) => behind(l) && drawLeg(l, i));
  if (chair) {
    rbox(ctx, c, -0.3, -0.3, 0.6, 0.6, base, 2);                                       // Sitz
    rbox(ctx, c, -0.3, -0.3, 0.08, 0.6, base + 2, 13 + (moving ? Math.sin(c.clock * 20) * 1.5 : 0));   // Lehne hinten, wippt beim Rennen
  } else rbox(ctx, c, -0.42, -0.42, 0.84, 0.84, base, 2);                              // Tischplatte
  legs.forEach((l, i) => !behind(l) && drawLeg(l, i));
}
