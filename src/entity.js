// Vorfaelle durchs Portal: ein Wesen aus den Backrooms wandert ueber die Etage.
// Leute in der Naehe fliehen und werden unruhig, Geraete in seiner Naehe gehen kaputt (Schaltschrank = Stromausfall).
// Der naechste Erkunder rennt von selbst hin und vertreibt es; ohne Erkunder geht es nach einer Weile zurueck.
import { Player } from './player.js';
import { findPath, walkable } from './path.js';
import { company, key, isBroken } from './company.js';
import { sfx } from './sound.js';

const FEAR_R = 3.5, BREAK_R = 1.6, BANISH_R = 1.3, BANISH_T = 2.5, STAY = 90, MAX = 2;
export const entities = [];

class Entity extends Player {
  constructor(x, y, room) {
    super(x, y, room);
    Object.assign(this, { collide: false, suited: true, suit: 'schatten', speedMul: 0.6, path: [], age: 0, banish: 0, hunter: null });
  }
  draw(ctx) {   // flackert leicht
    ctx.globalAlpha = 0.8 + 0.2 * Math.sin(this.age * 7);
    super.draw(ctx);
    ctx.globalAlpha = 1;
  }
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const portalSpot = r => r.spots.find(s => s.ch === 'P');
// zufaellige begehbare Kachel; far = moeglichst weit weg von diesem Punkt
function randomTile(r, far) {
  let best = null;
  for (let i = 0; i < 20; i++) {
    const x = Math.floor(Math.random() * r.W), y = Math.floor(Math.random() * r.H);
    if (!walkable(r, x, y)) continue;
    if (!far) return { x, y };
    if (!best || dist({ x, y }, far) > dist(best, far)) best = { x, y };
  }
  return best;
}

export function spawnEntity() {
  const r = company.rooms.find(o => portalSpot(o)), P = r && portalSpot(r);
  if (!P || entities.length >= MAX) return;
  entities.push(new Entity(P.x + 0.5, P.y + 0.5, r));
  sfx.alarm();
  company.notify('Etwas ist durchs Portal gekommen! Ein Erkunder muss es vertreiben.', 'bad');
}
company.incident = spawnEntity;   // company.js loest Vorfaelle aus (falsches Klopfen, Portal offen)
company.threats = () => entities.length;   // fuer die Zufriedenheit

function remove(w, msg, kind) {
  entities.splice(entities.indexOf(w), 1);
  if (w.hunter?.task?.hunt) w.hunter.drop();
  company.notify(msg, kind);
}

function walk(w, dt) {
  if (!w.path.length) {
    const P = portalSpot(w.room), goal = w.age > STAY && P ? P : randomTile(w.room);
    w.path = (goal && findPath(w.room, w, (x, y) => x === goal.x && y === goal.y)) ?? [];
    if (w.age > STAY && P && Math.floor(w.x) === P.x && Math.floor(w.y) === P.y) return remove(w, 'Das Wesen ist zurück durchs Portal verschwunden.', 'warn');
  }
  const p = w.path[0], dx = p ? p.x + 0.5 - w.x : 0, dy = p ? p.y + 0.5 - w.y : 0;
  if (p && Math.hypot(dx, dy) < 0.08) w.path.shift();
  w.update(dt, p ? { x: dx, y: dy } : null);
}

// Leute in der Naehe: unruhig, rennen weg (nicht der Erkunder, der es jagt)
function scare(w, dt) {
  for (const e of company.staff) {
    if (e.room !== w.room || e === w.hunter || dist(e, w) > FEAR_R) continue;
    e.needs.ruhe = Math.max(0, e.needs.ruhe - dt / 25);
    if (e.task?.flee) continue;
    const to = randomTile(w.room, w), t = to && e.goTo(to.x, to.y, 'Flieht vor dem Wesen');
    if (!t) continue;
    e.drop(); e.next = null;
    e.task = Object.assign(t, { flee: true, hurry: true, icon: 'stress' });
  }
}

// Geraete in Reichweite gehen ab und zu kaputt
function wreck(w, dt) {
  for (const s of w.room.spots) {
    if (!'dmqe'.includes(s.ch) || isBroken(s) || dist({ x: s.x + 0.5, y: s.y + 0.5 }, w) > BREAK_R || Math.random() > dt * 0.15) continue;
    company.broken.push(key(s));
    sfx.alarm();
    company.notify(s.ch === 'e' ? 'Das Wesen hat den Strom lahmgelegt!' : 'Das Wesen hat einen Computer zerstört.', 'bad');
  }
}

// naechster freier Erkunder der Etage rennt hin; steht er lange genug daneben, ist das Wesen weg
function hunt(w, dt) {
  const free = e => e.role === 'erkunder' && !e.exploring && e.room === w.room;
  if (!w.hunter || !free(w.hunter)) {
    const all = company.staff.filter(free);
    w.hunter = all.sort((a, b) => dist(a, w) - dist(b, w))[0] ?? null;
  }
  const e = w.hunter;
  if (!e) return;
  if (dist(e, w) < BANISH_R) {
    w.banish += dt;
    if (w.banish >= BANISH_T) {
      e.needs.ruhe = Math.max(0, e.needs.ruhe - 0.2); e.xp += 20;
      return remove(w, `${e.name} hat das Wesen zurück in die Backrooms getrieben.`, 'good');
    }
  }
  if ((w.repath = (w.repath ?? 0) - dt) > 0 && e.task?.hunt) return;
  w.repath = 1;
  const t = e.goTo(Math.floor(w.x), Math.floor(w.y), 'Vertreibt das Wesen') ?? { label: 'Vertreibt das Wesen', path: [], i: 0, t: 0, dur: 1 };
  e.drop(); e.next = null;
  e.task = Object.assign(t, { hunt: true, hurry: true, icon: 'erkunder', dur: 1 });
}

export function updateEntities(dt) {
  for (const w of [...entities]) {
    if (!company.rooms.includes(w.room)) { entities.splice(entities.indexOf(w), 1); continue; }   // Etage neu gebaut/geladen
    w.age += dt;
    walk(w, dt);
    if (!entities.includes(w)) continue;
    scare(w, dt);
    wreck(w, dt);
    hunt(w, dt);
  }
}
