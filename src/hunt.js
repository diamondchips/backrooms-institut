// Gemeinsames Verhalten der Backrooms-Wesen (Kapitaen, Still Life, Lebensform): rumlaufen, mit freier Sicht entdecken,
// nach Sichtverlust an der letzten Stelle suchen und durch die Ausgaenge (A) in andere, schon geoeffnete Teile wechseln.
// Teile kennt nur main.js: company.part(name) gibt einen geoeffneten Teil (sonst undefined), company.entityIn(room) sagt, ob dort schon ein Wesen ist.
import { walkable, findPath } from './path.js';
import { company } from './company.js';
import { los, far, hears } from './bacteria.js';

export const SEE = 12, LOSE = 3, SEARCH = 15;   // Kacheln Sicht, s ohne Sicht bis zur Suche, s Suche
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const rnd = (a, b) => a + Math.random() * (b - a);

// naechster Erkunder in freier Sicht (Aussenposten-Licht schuetzt)
export const spot = (c, see = SEE) => company.staff.filter(e => e.room === c.room && e.exploring && !e.held && !company.safe?.(e) && dist(e, c) < see * far(c.room, e) && los(c, e))
  .sort((a, b) => dist(a, c) - dist(b, c))[0];

// naechster Erkunder, dessen Schritte es hoert (auch durch Waende)
export const heard = c => company.staff.filter(e => e.exploring && !company.safe?.(e) && hears(c, e, 6, 11)).sort((a, b) => dist(a, c) - dist(b, c))[0];
// Verfolgung: Opfer gilt als verfolgt, wenn es zu sehen (weiter auf Erkundetem) oder zu hoeren ist
export const tracks = (c, e) => los(c, e) && dist(c, e) < SEE * 1.5 * far(c.room, e) || hears(c, e, 6, 11);

// Pfad zur Kachel g (alle every s neu); liefert die Laufrichtung oder null (angekommen / kein Weg)
export function steer(c, dt, g, every = 0.5) {
  if ((c.repath -= dt) <= 0 || !c.path.length && c.goalKey !== `${g.x},${g.y}`) {
    c.repath = every; c.goalKey = `${g.x},${g.y}`;
    c.path = walkable(c.room, g.x, g.y) ? findPath(c.room, c, (a, b) => a === g.x && b === g.y) ?? [] : [];
  }
  while (c.path[0] && dist(c, { x: c.path[0].x + 0.5, y: c.path[0].y + 0.5 }) < 0.15) c.path.shift();
  const p = c.path[0];
  return p ? { x: p.x + 0.5 - c.x, y: p.y + 0.5 - c.y } : null;
}

// Ausgang in den Teil `to` (nur schon geoeffnete Teile); null, wenn es keinen gibt
export const exitTo = (c, to) => c.room.exits?.find(x => x.to === to && company.part?.(x.to));
// steht es vor dem Ausgang: wechselt hinueber, vor den Gegen-Ausgang drueben
export function cross(c, x) {
  const to = company.part(x.to), back = to.exits?.find(b => b.to === c.room.name)?.front ?? to.spawn;
  Object.assign(c, { room: to, x: back.x + 0.5, y: back.y + 0.5, path: [], repath: 0, travel: null, roamTo: null });
  if (c.chased) { c.chased = false; startSearch(c, back); }   // jemandem hinterher: drueben gleich suchen
}

// Verfolgte Person hat den Teil gewechselt: hinterher durch denselben Ausgang
export function follow(c, e) {
  const x = exitTo(c, e.room.name);
  if (!x) return false;
  Object.assign(c, { travel: x.to, path: [], repath: 0, seek: null, chased: true });
  return true;
}

// ohne Opfer: suchen (c.seek = letzte Sichtung, c.seekT laeuft ab), sonst rumlaufen mit Pausen; ab und zu in einen Nachbarteil.
// speed: Faktor fuers Gehen (c.speedMul); liefert die Laufrichtung oder null
export function idle(c, dt, speed = 0.55) {
  if (c.travel) {   // unterwegs zu einem Ausgang
    const x = exitTo(c, c.travel);
    if (!x) { c.travel = null; return null; }
    if (Math.floor(c.x) === x.front.x && Math.floor(c.y) === x.front.y) { cross(c, x); return null; }
    c.speedMul = c.chased ? 1.4 : speed;   // jemandem hinterher: zuegig
    return steer(c, dt, x.front, 1);
  }
  if (c.seek && (c.seekT -= dt) <= 0) c.seek = null;   // Suche vorbei: wieder rumlaufen
  if ((c.listen = (c.listen ?? 0) - dt) <= 0) { c.listen = 0.5; const h = heard(c); if (h) startSearch(c, h); }   // Schritte gehoert: dort suchen
  if ((c.pause -= dt) > 0) return null;
  if (!c.roamTo || Math.floor(c.x) === c.roamTo.x && Math.floor(c.y) === c.roamTo.y || (c.go -= dt) <= 0) {
    if (c.roamTo) { c.pause = c.seek ? rnd(0.3, 1) : rnd(0.8, 3); c.roamTo = null; return null; }   // kurz stehen und horchen
    const ctr = c.seek ?? c, r = c.seek ? 4 : 8;
    // selten: in einen Nachbarteil, in dem noch kein anderes Wesen ist
    const out = !c.seek && Math.random() < 0.12 && c.room.exits?.filter(x => company.part?.(x.to) && !company.entityIn?.(company.part(x.to), c));
    if (out?.length) { c.travel = out[Math.floor(Math.random() * out.length)].to; return null; }
    if (c.seek && !c.seek.done) { c.roamTo = { x: Math.floor(c.seek.x), y: Math.floor(c.seek.y) }; c.seek.done = true; }   // erst zur letzten Sichtung
    for (let i = 0; i < 10 && !c.roamTo; i++) {
      const g = { x: Math.floor(ctr.x + rnd(-r, r)), y: Math.floor(ctr.y + rnd(-r, r)) };
      if (walkable(c.room, g.x, g.y)) c.roamTo = g;
    }
    c.go = 12;   // haengt es fest, nach 12 s ein neues Ziel
    if (!c.roamTo) return null;
  }
  c.speedMul = c.seek ? speed * 1.6 : speed;
  return steer(c, dt, c.roamTo, 1);
}
// Sicht verloren: an der letzten Stelle suchen
export const startSearch = (c, last) => Object.assign(c, { seek: { x: last.x, y: last.y }, seekT: SEARCH, roamTo: null, pause: 0, path: [], travel: null });
