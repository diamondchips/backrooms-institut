// Einstiegspunkt: Institut zeichnen, Angestellte simulieren, Kamera per WASD, Klicks fuer Auswahl/Auftraege/Bauen.
import './disk.js';   // zuerst: save.json in localStorage laden
import { initInput, endFrame, getDirection } from './core/input.js';
import { VIEW_W, VIEW_H, toScreen, toWorld, hash, S, fillConvex, isoBox } from './iso.js';
import { hull, Player, SUITS } from './player.js';
import { makeRover, driveRover, updateRover, drawRover, ROVER_SIGHT } from './rover.js';
import { makeCart, drawCart, cartSeat, updateCart } from './cart.js';
import { playAction } from './actiongames.js';
import { PROPS, WALL_NEED, WALL_TALL, drawProp, drawCarried, HOLD, propImage } from './props.js';
import { openPC, closePC, pcUser } from './pcui.js';
import { createOffice, KEL_COLOR, TESTFLAECHE, BACKROOMS_TEST, backroomsMap, portal, stock, WALL_H, CUT_H, hooks } from './office.js';
import { Employee, randomPerson, moodles, ROLES, freeTileNear, portions, PORTIONS } from './staff.js';
import { company, START_GEAR, tick, HIRE_COST, key, sendRepair, outage, returnFromBackrooms, reopenInbox, mkDoc, tapeMax, startExpedition, DAY_LEN, clock, earn } from './company.js';
import { sfx, music } from './sound.js';
import { ROOMS, M, GW, GH, randomStart, newFloor, compose, plotError, removeError, ownerAt, place, FURN, upgradeError, upgradeCost, upgradeRoom, groupOf, roomMul } from './build.js';
import { walkable, findPath, resetGrid } from './path.js';
import { ui, initUI, updateUI, select, toggleSelect, setBuild, toggleMenu, startGame, furnitureTip } from './ui.js';
import { toggleDesk, deskOpen } from './desk.js';

import { noSignal, signalLost } from './nosignal.js';
import { iconCanvas, icon } from './icons.js';
import { entities, updateEntities } from './entity.js';
import { monsters, roots, spawnBacteria, maybeLifeform, updateMonsters, fear, noise as monsterNoise, los } from './bacteria.js';
import { crabs, maybeCrab, updateCrabs, drawCrab } from './crab.js';
import { captains, maybeCaptain, updateCaptains, drawCaptain } from './captain.js';
import { stills, maybeStill, updateStills, drawStill } from './stilllife.js';
import { toggleCheats, cheat } from './cheats.js';
import { toggleWorldMap, mapOpen } from './worldmap.js';
import { MAIN, MAIN_NAME, RANDOM, findPart } from './brmap.js';
import { placeOrder, orderAt, workTask, FIELD, LADDER, bringLamp, bringBody, enterPart } from './fieldtasks.js';
import './deskgames.js';   // meldet seine Mappen (Funk) bei company.js an
import './expedition.js';   // Expeditionsantrag in vier Mappen (Team, Ausrüstung, Golfcart, Bestätigung)

const view = document.getElementById('game');
const vctx = view.getContext('2d');
const world = document.createElement('canvas');
world.width = VIEW_W; world.height = VIEW_H;
let ctx = world.getContext('2d');   // let: filtered() leitet das Malen kurz ins Zwischenbild um

const ZOOMS = [1, 2, 3, 4];   // nur ganze Stufen, damit alle Pixel gleich gross bleiben
let zoomIndex = 1;
view.addEventListener('wheel', e => {
  e.preventDefault();
  zoomIndex = Math.max(0, Math.min(ZOOMS.length - 1, zoomIndex + (e.deltaY < 0 ? 1 : -1)));
}, { passive: false });

function fit() {
  view.width = Math.round(innerWidth * devicePixelRatio);
  view.height = Math.round(innerHeight * devicePixelRatio);
}
addEventListener('resize', fit);
fit();

// Eine Etage = Liste gebauter Raeume (mods) + daraus zusammengesetztes Raster (?map=test = Asset-Testflaeche, ?map=backrooms = Backrooms-Testraeume)
const TEST_MAPS = { test: TESTFLAECHE, backrooms: BACKROOMS_TEST }, TEST = TEST_MAPS[new URLSearchParams(location.search).get('map')];
const newDef = mods => ({ ...compose(mods), mods: mods.map(m => ({ ...m })) });
const defs = [TEST ? { ...TEST, map: [...TEST.map] } : newDef(randomStart())];   // eine Level-Definition pro Etage
let cur = 0, def = defs[0], room;   // angezeigte Etage
const guests = [];   // Erkunder in den Backrooms: { e, room, x, y, seen } = wo er im Buero war, aufgedeckte Kacheln beim Betreten
const FLOOR_COST = 1000;

// Etage f (neu) aufbauen; wer dort war, bekommt die neue Etage (wer jetzt im Leeren steht, kommt zum Treppenhaus)
function rebuild(f) {
  const old = company.rooms[f], r = createOffice(defs[f]);
  r.spots.forEach(s => { s.f = f; });
  company.rooms[f] = r;
  for (const g of guests) if (g.room === old) g.room = r;   // Erkunder in den Backrooms kehren auf die neue Etage zurueck
  for (const e of company.staff) if (e.room === old) {
    e.room = r; e.drop(); e.next = null;
    if (!walkable(r, Math.floor(e.x), Math.floor(e.y))) Object.assign(e, arrival(r));
  }
  if (f === cur && !company.inBackrooms) room = r;
  company.carts?.forEach(c => { if (c.room === old) c.room = r; });   // Golfcart im Portalraum zieht mit um
  stockProps();
  syncRoom(r, `f${f}`);   // Klappmoebel dieser Etage sind wieder Hindernisse
}
rebuild(0);

function setFloor(f) { cur = f; def = defs[f]; room = company.rooms[f]; company.floor = f; select(null); }
company.floor = 0;
company.switchFloor = () => {
  if (defs.length > 1) return setFloor(cur ^ 1);
  if (company.money < FLOOR_COST) return company.notify(`Zweite Etage kostet ${FLOOR_COST} $.`, 'warn');
  company.money -= FLOOR_COST;
  defs.push(newDef(newFloor(defs[0].mods)));
  rebuild(1);
  setFloor(1);
  company.notify('Zweite Etage gekauft – leer, bereit zum Ausbauen.', 'good');
};

// Backrooms: eigene Karte im selben Spiel, keine Etage (nicht in company.rooms: kein Bauen, kein Strom, nicht gespeichert).
// Erkunder kommen per Expedition durchs Portal hinein (staff.js expeditionTask) und ueber die Schwelle (P) des Portal-Eingangs drueben wieder heraus.
// Teile: Hauptkarte (mit Portal-Eingang) und Editor-Karten hinter Ausgaengen (A). Je Teil ein Raum mit eigenen aufgedeckten Kacheln.
// Erst beim ersten Betreten erzeugt; brSeed wird mitgespeichert (immer anders, aber pro Spiel gleich)
const parts = new Map();   // Kartenname -> Raum
const ENTITY_CHANCE = 0.25;   // Anteil der Zufallsteile mit einem frei laufenden Wesen (dazu Nester, office.js NEST_CHANCE)
const pick = a => a[Math.floor(Math.random() * a.length)];
let backrooms = null;      // Hauptteil
// quiet: nur bauen (loadWorld zeichnet die ganze Welt vor); Wesen, Leichen und Moebel kommen erst, wenn der Teil wirklich gebraucht wird
function openPart(name, quiet = false) {
  if (!parts.has(name)) {
    company.brSeed ??= Math.floor(Math.random() * 1e9);
    const map = name === MAIN_NAME ? MAIN : findPart(name, company.brSeed);
    if (!map) return null;
    const salt = name === MAIN_NAME ? 0 : [...name].reduce((s, c) => (s * 31 + c.charCodeAt(0)) | 0, 7);   // jeder Teil anders gewuerfelt
    const def = backroomsMap(company.brSeed + salt, map);
    parts.set(name, Object.assign(createOffice(litDef(name, def)), { name, def, style: map.style, exits: def.exits, explored: new Set(), mapped: new Set(), night: isNight(), fresh: true }));
  }
  const r = parts.get(name), def = r.def;
  if (r.fresh && !quiet) {
    r.fresh = false;
    for (const m of def.monsters) spawnBacteria(parts.get(name), m.x, m.y);   // Kacheln 'B' aus dem Editor
    if (name !== MAIN_NAME && !company.entityIn(parts.get(name)) && Math.random() < ENTITY_CHANCE) pick([maybeCrab, maybeLifeform, maybeCaptain, maybeStill])(parts.get(name));   // hoechstens ein Wesen je Teil: Moebel-Krabbe, frei laufende Lebensform, Kapitaen oder Still Life
    for (const b of def.bodies) {   // Kacheln 'L': ueberwachsene Leiche, nur einmal je Spielstand (danach ist sie ein Gegenstand wie die anderen)
      const k = `${name}:${b.x},${b.y}`;
      if ((company.bodiesPlaced ??= []).includes(k)) continue;
      company.bodiesPlaced.push(k);
      (company.props ??= []).push({ kind: 'moosleiche', at: `br:${name}`, x: b.x + 0.5, y: b.y + 0.5, angle: b.angle, up: true });
    }
    syncRoom(r, `br:${name}`);   // dort aufgestellte Klappmoebel
    placeBrCarts(r);   // dort stehen gelassene Golfcarts
  }
  return r;
}
// alle Teile der begrenzten Welt (brmap.js worldParts): ueber die Ausgaenge ab der Haupthalle, auch die festen Raeume dahinter
function worldNames() {
  const q = [MAIN_NAME], seen = new Set(q);
  for (const n of q) for (const to of Object.values((n === MAIN_NAME ? MAIN : findPart(n, company.brSeed))?.links ?? {})) if (!seen.has(to)) { seen.add(to); q.push(to); }
  return q;
}
const openBackrooms = () => (backrooms ??= openPart(MAIN_NAME));
// ausgebaute Deckenlampen (Forschungsauftrag Leuchte) bleiben weg: company.lightsOut = ['Teil:x,y'], gespeichert
const lampKey = (name, l) => `${name}:${l.x},${l.y}`;
// Nachtlampen (Spielzimmer-Halle, office.js night) sind ab der Tagesmitte aus, bis zum naechsten Morgen (Nutzer-Fotos)
const isNight = () => company.time >= DAY_LEN / 2;
const nightZones = def => (isNight() && def.lights.some(l => l.night) ? { zones: def.zones.map(z => (z.lamps ? { ...z, ambient: z.ambient * 0.35 } : z)) } : {});   // nachts auch der Grund dunkler
const litDef = (name, def) => ({ ...def, ...nightZones(def), off: [...(company.lightsOut ?? []).filter(k => k.startsWith(`${name}:`)).map(k => k.slice(name.length + 1)), ...(isNight() ? def.lights.filter(l => l.night).map(l => `${l.x},${l.y}`) : [])] });   // neues Objekt = eigener Sprite-Cache (office.js): Waende mit dem neuen Licht
company.lampOut = (r, l) => {
  if (!r?.def || !l) return;
  (company.lightsOut ??= []).push(lampKey(r.name, l));
  repaint(r);
};
function repaint(r) {   // gleicher Raum (Figuren, Wesen, Erkundetes bleiben), nur neu beleuchtet/gefaerbt; neu vorzeichnen
  Object.assign(r, createOffice(litDef(r.name, r.def)), { night: isNight(), warmed: false }); warmQueue.delete(r);
  syncRoom(r, `br:${r.name}`);
}
// Farbwaehler fuer Kelowna (Nutzer, zum Abstimmen): F8 oeffnet ihn, Aenderungen faerben den aktuellen Teil live neu
const kelPick = Object.assign(document.createElement('div'), { hidden: true, innerHTML: 'Kelowna &nbsp;Wand <input type="color" name="wall"> &nbsp;Boden <input type="color" name="floor"> &nbsp;<code></code>' });
kelPick.style.cssText = 'position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:9999;background:#111d;color:#eee;padding:6px 10px;font:14px monospace;border-radius:4px';
document.body.append(kelPick);
const kelText = () => { kelPick.querySelector('code').textContent = `Wand ${KEL_COLOR.wall} · Boden ${KEL_COLOR.floor}`; };
let kelTimer;
for (const inp of kelPick.querySelectorAll('input')) inp.oninput = () => {
  KEL_COLOR[inp.name] = inp.value; kelText(); localStorage.setItem('kelColor', JSON.stringify(KEL_COLOR));   // bleibt nach Neuladen erhalten
  clearTimeout(kelTimer); kelTimer = setTimeout(() => room?.def && repaint(room), 250);   // erst neu malen, wenn der Regler kurz ruht
};
addEventListener('keydown', ev => {
  if (ev.key !== 'F8') return;
  ev.preventDefault(); kelPick.hidden = !kelPick.hidden;
  for (const inp of kelPick.querySelectorAll('input')) inp.value = KEL_COLOR[inp.name];
  kelText();
});
const officeCam = { x: 0, y: 0 };
company.inBackrooms = false;
company.guests = guests;
company.view = () => room;   // Teil, den du gerade ansiehst (bacteria.js: nur von dort hoerst du Monster und siehst NO SIGNAL)
company.part = name => parts.get(name);   // nur schon geoeffnete Teile (hunt.js: Wesen wechseln durch Ausgaenge)
company.entityIn = (r, self) => [...monsters, ...crabs, ...captains, ...stills].some(m => m !== self && m.room === r);
// in den Backrooms bekommt Befehle: der gewaehlte Erkunder, wenn er hier ist, sonst der erste hier (nie einer, den ein Monster festhaelt)
const actor = () => { const here = guests.map(g => g.e).filter(e => e.room === room && !e.held); return here.includes(ui.selected) ? ui.selected : here[0]; };
// ist im angesehenen Teil niemand mehr (tot, hinaus, weitergegangen), springt die Ansicht zum naechsten Erkunder; ohne Erkunder ins Buero
function refocus() {
  if (camView || !company.inBackrooms || guests.some(g => g.e.room === room)) return;   // Kamera-Ansicht bleibt
  if (!guests.length) return company.setBackrooms(false);
  const e = guests[0].e;
  room = e.room; Object.assign(cam, toScreen(e.x, e.y, 20)); select(e);
}
company.focus = e => {   // Klick in der Personenliste: in den Backrooms dorthin schauen, wo er gerade ist
  if (!company.inBackrooms || !guests.some(g => g.e === e)) return;
  room = e.room; Object.assign(cam, toScreen(e.x, e.y, 20));
};
// nur die Ansicht wechseln
company.setBackrooms = on => {
  if (on === company.inBackrooms) return;
  setBuild(null); select(null); setPlan(false);
  company.inBackrooms = on;
  if (on) {
    openBackrooms();
    Object.assign(officeCam, cam);
    const g = guests[0]?.e ?? backrooms.spawn;
    Object.assign(cam, toScreen(g.x, g.y, 20));
    if (guests[0]) select(guests[0].e);
  } else Object.assign(cam, officeCam);
  room = on ? guests[0]?.e.room ?? backrooms : company.rooms[cur];
};
// Erkunder kommt am Portal-Eingang drueben an; der erste nimmt die Ansicht mit
company.placeOrderNow = () => placeOrder(backrooms);   // Forschungsauftrag angenommen, waehrend jemand drueben ist (fieldtasks.js)
company.enterBackrooms = e => {
  if (guests.some(g => g.e === e)) return;   // schon drueben: nicht doppelt eintragen
  placeOrder(openBackrooms());
  firstSite();
  if (!guests.length) { for (const r of parts.values()) { r.explored.forEach(k => r.mapped.add(k)); r.explored.clear(); } fogSize = -1; }   // neue Expedition: alles wieder unerkundet (Klebeband und Klappmoebel bleiben), die Weltkarte (worldmap.js) behaelt es
  const n = guests.length, s = backrooms.spawn;
  guests.push({ e, room: e.room, x: e.x, y: e.y });
  e.drop(); e.next = null; e.order = null; e.portal = null;
  Object.assign(e, { room: backrooms, x: s.x + 0.5 + (n % 3) * 0.6 - 0.6, y: s.y + 0.5 + Math.floor(n / 3) * 0.6, suited: true, exploring: true, cart: null, boarding: null });
  if (!company.inBackrooms) company.setBackrooms(true);
};
// zurueck ins Buero: aus der Tuer des Portals treten, sonst einfach wieder an seinen Platz
function leaveBackrooms(g) {
  guests.splice(guests.indexOf(g), 1);
  const { e } = g, P = g.room.spots.find(s => s.ch === 'P'), c = e.cart;
  leaveCart(e);
  if (c && !c.driver && !c.passenger) cartHome(c);   // mit hinausgefahren: zurueck in den Vorrat; sonst bleibt es drueben stehen
  dropTape(e);
  if (e.prop === 'kamera') { e.prop = null; e.camOut = false; }   // getragene Tripod-Kamera kommt zurueck in den Koffer (und in den Vorrat)
  e.drop(); e.next = null;
  // tritt im Buero aus der Tueroeffnung des Portals (staff.js exitTask), sonst zurueck an seinen Platz
  Object.assign(e, { room: g.room, exploring: false }, P ? { x: P.x + 0.5, y: P.y - 0.5, portal: P, wasAway: true } : { x: g.x, y: g.y });
  if (ui.selected === e) select(null);
  if (!P) e.suited = e.lead = false;   // sonst zieht er den Anzug nach dem Austreten aus
  returnFromBackrooms(e);   // Mappen auf den Schreibtisch
  bringLamp(e);             // ausgebaute Leuchte in der Hand: Untersuchung (fieldtasks.js)
  bringBody(e);             // geschleppte ueberwachsene Leiche: Obduktion
  refocus();
}
company.leaveBackrooms = () => [...guests].forEach(leaveBackrooms);
company.gotoPart = name => {   // Cheat: Erkunder direkt in einen Teil der Backrooms (gewaehlter Erkunder, sonst der erste, sonst ein freier geht rueber)
  let g = guests.find(g => g.e === ui.selected) ?? guests[0];
  if (!g) {
    const e = company.staff.find(e => e.role === 'erkunder' && !e.exploring);
    if (!e) return company.notify('Kein freier Erkunder.', 'warn');
    company.enterBackrooms(e); g = guests.at(-1);
  }
  const to = openPart(name);
  if (!to) return company.notify(`Karte „${name}“ nicht gefunden.`, 'warn');
  const e = g.e;
  e.drop(); Object.assign(g, { via: null, exit: false }); Object.assign(e, { next: null, order: null, room: to, x: to.spawn.x + 0.5, y: to.spawn.y + 0.5 });
  if (!company.inBackrooms) company.setBackrooms(true);
  room = to; Object.assign(cam, toScreen(e.x, e.y, 20)); select(e);
};   // Cheat: alle sofort raus
// Cheat (cheats.js): Name eines Teils mit diesem Wesen. Erst unter den offenen Teilen, sonst Breitensuche ueber die Ausgaenge;
// fuer alles ausser Nestern wird der erste leere Teil damit besetzt (Nester gibt es nur, wo die Karte eins wuerfelt)
const HAS = {
  nest: r => roots.some(o => o.room === r),
  lebensform: r => monsters.some(m => m.room === r && m.state !== 'nest' && !roots.some(o => o.room === r)),
  krabbe: r => crabs.some(c => c.room === r),
  kapitaen: r => captains.some(c => c.room === r),
  stilllife: r => stills.some(c => c.room === r && !c.suited),
  async: r => stills.some(c => c.room === r && c.suit === 'async'),
  asyncgruen: r => stills.some(c => c.room === r && c.suit === 'asyncgruen'),
  leiche: r => r.name !== MAIN_NAME && r.name !== 'missing persons' && (company.props ?? []).some(p => p.kind === 'moosleiche' && p.at === `br:${r.name}`),   // ueberwachsene Leiche in einem Zufallsteil (office.js BODY_CHANCE)
};
const PUT = { lebensform: maybeLifeform, krabbe: maybeCrab, kapitaen: maybeCaptain, stilllife: r => maybeStill(r, ''), async: r => maybeStill(r, 'async'), asyncgruen: r => maybeStill(r, 'asyncgruen') };
company.entityPart = kind => {
  for (const r of parts.values()) if (HAS[kind](r)) return r.name;
  const q = [`${RANDOM} 1`], seen = new Set(q);
  for (let i = 0; i < 80 && q.length; i++) {
    const r = openPart(q.shift());
    if (!r) continue;
    if (!HAS[kind](r) && PUT[kind] && !company.entityIn(r)) PUT[kind](r);
    if (HAS[kind](r)) return r.name;
    for (const x of r.exits ?? []) if (x.to && !seen.has(x.to)) { seen.add(x.to); q.push(x.to); }
  }
  return null;
};
company.revealBackrooms = () => {                                     // Cheat: ganze Karte aufdecken
  const r = company.inBackrooms ? room : openBackrooms();
  for (let y = 0; y < r.H; y++) for (let x = 0; x < r.W; x++) r.explored.add(`${x},${y}`);
};
// ---------- Erkunden: drueben sinken die Nerven (Ruhe) zusaetzlich, nicht ewig bleiben. ----------
const NERVE_DRAIN = 1 / 2000;   // sehr langsam
function exploreTick(dt) {
  for (const { e } of guests) {
    const before = e.needs.ruhe, safe = !!outpostOf(e);
    if (safe && !e.inOutpost) company.notify(`${e.name} ist im Außenposten – im Licht kommen die Nerven zur Ruhe.`, 'good');
    e.inOutpost = safe;
    e.needs.ruhe = safe ? Math.min(1, e.needs.ruhe + dt / 240) : Math.max(0, e.needs.ruhe - NERVE_DRAIN * dt * (company.skills.nerven ? 0.7 : 1) * e.stressMul);   // trainierte Erkunder: halber Stress
    if (before >= 0.3 && e.needs.ruhe < 0.3) company.notify(`${e.name} wird nervös – bald zurück zum Portal-Eingang!`, 'warn');
    tapeTick(e);
  }
  roverTick(dt); powerTick(dt);
  if (guests.length && Math.random() < dt / 150 && !company.inbox.some(d => d.keep?.[0] === 'funk')) {   // Funkspruch (deskgames.js), etwa alle 2–3 Minuten
    mkDoc('funk', guests[0].e.name);
    company.notify('Funkspruch aus den Backrooms – verrauscht, liegt auf dem Schreibtisch.');
  }
}
// ---------- Klebeband ----------
// company.tape[Teilname] = { reels: [{ x, y, len, pts: [[x, y], ...] }], loose: [[ax, ay, bx, by], ...] } – wird gespeichert.
// reel.pts: Kette von Kachelmitten ab dem Abroller (spaeter gelegt = liegt obenauf); len = Band auf der Rolle beim Aufstellen.
// loose: Band eines abgebauten Abrollers. Am Erkunder: e.tape = 'hand' (Abroller in der Hand, e.tapeLen Felder Band),
// e.tapeLen ohne 'hand' = Abroller im Koffer, e.tapeEnd = Abroller, dessen Bandende er gerade haelt.
const tapeOf = r => ((company.tape ??= {})[r.name] ??= { reels: [], loose: [] });
const laid = reel => reel.pts.length - 1;
const holder = reel => guests.find(g => g.e.tapeEnd === reel)?.e;
const nearTo = (e, x, y) => Math.hypot(e.x - x, e.y - y) < 1.3;
const reelAt = e => e.tapeEnd && e.tapeLen == null && nearTo(e, e.tapeEnd.x, e.tapeEnd.y) ? e.tapeEnd : null;   // abbauen nur mit dem eigenen Bandende in der Hand
const endAt = e => tapeOf(e.room).reels.find(r => !holder(r) && nearTo(e, ...r.pts.at(-1)));
// Haende: immer nur ein Gegenstand gleichzeitig (Lampe, Abroller, Bandende, Rover oder Klappmoebel)
const handsFull = company.handsFull = e => !!(e.lamp || e.tape === 'hand' || e.tapeEnd || e.rover === 'hand' || e.prop || e.handcam);
// Knoepfe im Personenfenster (ui.js): [Aktion, Text]
company.tapeActions = e => {
  if (!e.exploring) return [];
  const out = [];
  if (e.tapeEnd) out.push(['loslassen', `Band loslassen (${e.tapeEnd.len - laid(e.tapeEnd)} Felder übrig)`]);
  else if (e.tape === 'hand') out.push(['aufstellen', `Abroller aufstellen (${e.tapeLen} Felder)`], ['ablegen', 'Abroller in den Koffer']);
  else if (e.tapeLen != null && !handsFull(e)) out.push(['ausruesten', `Klebeband ausrüsten (${e.tapeLen} Felder)`]);
  if (!handsFull(e) && endAt(e)) out.push(['anheben', 'Band anheben']);
  const r = reelAt(e);
  if (r) out.push(['abbauen', `Abroller abbauen${laid(r) ? ` (${laid(r)} Felder bleiben liegen)` : ''}`]);
  return out;
};
company.tapeCmd = (e, a) => {
  const t = tapeOf(e.room), c = [Math.floor(e.x) + 0.5, Math.floor(e.y) + 0.5];
  if (a === 'ausruesten') e.tape = 'hand';
  else if (a === 'ablegen') e.tape = null;
  else if (a === 'loslassen') e.tapeEnd = null;          // Ende bleibt liegen, wo er steht
  else if (a === 'anheben') e.tapeEnd = endAt(e) ?? null;
  else if (a === 'aufstellen') {                         // Abroller steht, er haelt gleich das Bandende
    const r = { x: c[0], y: c[1], len: e.tapeLen, pts: [c] };
    t.reels.push(r);
    Object.assign(e, { tape: null, tapeLen: null, tapeEnd: r });
  } else if (a === 'abbauen') {
    const r = reelAt(e);
    if (!r) return;
    for (let i = 1; i < r.pts.length; i++) t.loose.push([...r.pts[i - 1], ...r.pts[i]]);   // ausgerolltes Band bleibt liegen
    t.reels.splice(t.reels.indexOf(r), 1);
    Object.assign(e, { tapeEnd: null, tape: 'hand', tapeLen: r.len - laid(r) });   // Rolle merkt sich, wie viel Band noch drauf ist
  }
};
// Laufen mit dem Bandende: neue Kachel = Band abrollen (max. len Felder), dem eigenen Band zurueck folgen = einrollen.
// Mit dem Abroller in der Hand wird liegengebliebenes Band wieder aufgewickelt.
function tapeTick(e) {
  const t = tapeOf(e.room), r = e.tapeEnd;
  if (r && !t.reels.includes(r)) e.tapeEnd = null;   // Abroller ist in einem anderen Teil
  const c = [Math.floor(e.x) + 0.5, Math.floor(e.y) + 0.5];
  if (Math.hypot(e.x - c[0], e.y - c[1]) > 0.3) return;   // nur nahe der Kachelmitte: Schraegschritte streifen Eckkacheln bloss (8 Richtungen)
  const same = p => p && p[0] === c[0] && p[1] === c[1];
  if (e.tapeEnd) {
    if (same(r.pts.at(-2))) r.pts.pop();
    else if (!same(r.pts.at(-1))) {
      if (laid(r) < r.len) r.pts.push(c);
      else { e.tapeEnd = null; company.notify(`Das Band ist zu Ende (${r.len} Felder) – ${e.name} lässt es los.`, 'warn'); }
    }
  } else if (e.tape === 'hand' && e.tapeLen < tapeMax()) {
    const i = t.loose.findIndex(s => same(s.slice(2)) || same(s));
    if (i >= 0) { t.loose.splice(i, 1); e.tapeLen++; }
  }
}
// ueber eine Durchgangsstelle oder hinaus: das Bandende bleibt im alten Teil liegen, die Rover-Steuerung endet
function dropTape(e) {
  if (ctl?.e === e) endSteer();
  if (!e.tapeEnd) return;
  e.tapeEnd = null;
  company.notify(`${e.name} lässt das Klebeband an der Durchgangsstelle los.`);
}

// ---------- Rover (rover.js): tragen, absetzen, am Klapptisch-PC mit der Rover-App steuern (pcui.js) ----------
// e.rover = 'hand' (getragen) oder der abgesetzte Rover; ctl = gerade gesteuert { e: Besitzer (Akku), rover, keep, user: wer am PC sitzt }.
// Beim Steuern gilt im Teil eine eigene, leere Erkundung nur um den Rover; danach wieder die alte (keep): Gesehenes bleibt nicht.
let ctl = null;
function endSteer() {
  if (!ctl) return;
  const u = ctl.user;
  ctl.rover.room.explored = ctl.keep;
  ctl.rover.path = [];   // App zu: Rover bleibt sofort stehen, Fahrbefehl verworfen
  ctl.e.steering = false;
  ctl = null; fogSize = -1;
  if (company.inBackrooms && u.exploring) { room = u.room; Object.assign(cam, toScreen(u.x, u.y, 20)); }   // Ansicht springt zurueck zum PC
}
// Rover-App: ein abgesetzter Rover im selben Teil der Backrooms mit Akku
const roverFor = u => guests.map(g => g.e).find(o => o.rover?.room === u.room && (o.roverBat ?? 100) > 0);
company.roverState = u => ctl?.user === u ? `Verbunden – Akku ${Math.ceil(ctl.e.roverBat)} %` : ctl ? 'Rover wird schon gesteuert' : roverFor(u) ? `Rover bereit – Akku ${Math.ceil(roverFor(u).roverBat ?? 100)} %` : 'Kein Rover in Reichweite. Erst einen Rover in diesem Teil der Backrooms absetzen.';
company.roverLink = (u, on) => {
  if (!on) return ctl?.user === u && endSteer();
  const o = roverFor(u);
  if (!o || ctl) return;
  endCam();
  o.roverBat ??= 100;
  ctl = { e: o, rover: o.rover, keep: o.rover.room.explored, user: u };
  o.rover.room.explored = new Set(); fogSize = -1; fogAt = null;
  o.steering = true;
  room = o.rover.room; Object.assign(cam, toScreen(o.rover.x, o.rover.y, 10));   // Ansicht springt zum Rover
};
company.roverActions = e => {
  if (!e.exploring) return [];
  const r = e.rover;
  if (r === 'hand') return [['absetzen', 'Rover absetzen'], ['einpacken', 'Rover in den Koffer']];
  if (!r) return e.kit?.includes('rover') && e.hasCase && !handsFull(e) ? [['ausruesten', 'Rover ausrüsten']] : [];
  if (r.room !== e.room) return [];
  return ctl?.e !== e && !handsFull(e) && Math.hypot(e.x - r.x, e.y - r.y) < 1.3 ? [['aufheben', 'Rover aufheben']] : [];
};
// ---------- Tripod-Kameras (props.js 'kamera', aufgestellt): am Klapptisch-PC in der Kamera-App ansehen, egal in welchem Teil ----------
// camView = { p, room, keep, user, office, n }: der Teil zeigt solange nur den Sichtkegel (weit nach vorn, nichts dahinter); danach wieder die alte Erkundung
let camView = null;
const CAM_RANGE = 24, CAM_HALF = 0.6;   // Reichweite in Kacheln, halber Oeffnungswinkel
const camList = () => (company.props ?? []).filter(p => p.kind === 'kamera' && p.up && p.at.startsWith('br:'));
company.camList = () => camList().map((p, i) => ({ name: `CAM ${i + 1}`, part: p.at.slice(3), on: camView?.p === p }));
company.camView = (u, i) => {
  endCam();
  const p = camList()[i], r = p && openPart(p.at.slice(3));
  if (!r) return;
  endSteer();
  const office = !company.inBackrooms;
  if (office) company.setBackrooms(true);   // vom Institut aus: Ansicht kurz in die Backrooms
  camView = { p, room: r, keep: r.explored, user: u, office, n: i + 1, zoom: zoomIndex };
  zoomIndex = 0;   // weiter herausgezoomt: man sieht den ganzen Kegel
  r.explored = new Set([`${Math.floor(p.x)},${Math.floor(p.y)}`]);
  camCone(r, p);
  room = r; Object.assign(cam, toScreen(p.x + Math.cos(p.angle) * 8, p.y + Math.sin(p.angle) * 8, 10));   // Blick auf die Mitte des Kegels
};
function camCone(r, p) {   // Sichtkegel aufdecken: Strahlen bis zur ersten Wand (die eigene Kachel ist durchs Stativ gesperrt)
  fogSize = -1;
  for (let k = 0; k <= 40; k++) {
    const a = p.angle + CAM_HALF * (2 * k / 40 - 1), dx = Math.cos(a), dy = Math.sin(a);
    for (let d = 0.5; d < CAM_RANGE; d += 0.1) {
      const tx = Math.floor(p.x + dx * d), ty = Math.floor(p.y + dy * d);
      r.explored.add(`${tx},${ty}`);
      if (!walkable(r, tx, ty) && (tx !== Math.floor(p.x) || ty !== Math.floor(p.y))) break;
    }
  }
}
// Forschungsauftrag Kamera (fieldtasks.js): Standbild ihres Blickfelds ohne Camcorder-Schrift, sobald der Teil zu sehen ist; done(bild, lebensform, R)
// shortcut: wartet, bis man den Teil ansieht, und eine Handkamera-Aufnahme dazwischen ersetzt es – placeOrder fragt dann erneut
company.camShot = (o, done) => {
  const r = openPart(o.part);
  if (!r) return;
  const p = { x: o.x + 0.5, y: o.y + 0.5, angle: o.angle };
  camCone(r, p);
  snap = { e: { room: r, x: p.x + Math.cos(p.angle) * 5, y: p.y + Math.sin(p.angle) * 5, shotW: 700 }, size: PHOTO, raw: true, done };
};
function endCam() {
  if (!camView) return;
  const { room: r, keep, user: u, office } = camView;
  zoomIndex = camView.zoom;
  r.explored = keep; camView = null; fogSize = -1;
  if (office) company.setBackrooms(false);
  else if (company.inBackrooms && u.exploring) { room = u.room; Object.assign(cam, toScreen(u.x, u.y, 20)); }
}
company.camOff = endCam;
company.camEye = () => camView && { room: camView.room, x: camView.p.x, y: camView.p.y };   // bacteria.js: Tripod-Kamera sieht und hoert mit
company.roverCmd = (e, a) => {
  if (a === 'ausruesten') { e.rover = 'hand'; e.roverBat ??= 100; }   // Akku gilt fuer die ganze Expedition
  else if (a === 'einpacken') e.rover = null;
  else if (a === 'absetzen') e.rover = makeRover(e.room, Math.floor(e.x) + 0.5, Math.floor(e.y) + 0.5, e.angle);
  else if (a === 'aufheben') e.rover = 'hand';
};
function roverTick(dt) {
  for (const { e } of guests) if (e.rover?.room) updateRover(e.rover, dt);
  if (ctl && (!ctl.e.exploring || ctl.e.held || ctl.e.rover !== ctl.rover || pcUser() !== ctl.user || ctl.user.room !== ctl.rover.room)) endSteer();   // PC zu, Besitzer weg oder Rover aufgehoben
  if (!ctl) return;
  ctl.e.roverBat = Math.max(0, ctl.e.roverBat - dt / 4);   // 1 % pro 4 Sekunden Steuerung
  if (ctl.e.roverBat <= 0) { ctl.rover.path = []; company.notify('Rover-Akku leer – Kamera aus.', 'warn'); endSteer(); }
}
// ---------- Golfcart (cart.js): gekauft liegt es im Vorrat (company.gear.golfcart). Mit Haken im Expeditionsantrag kommt eins in den
// Portalraum (company.homeCart, c.home), die Erkunder steigen ein und fahren durchs Portal. Drueben bleibt es stehen, bis jemand damit
// wieder hinausfaehrt (dann zurueck in den Vorrat); solange steht es in company.brCarts [{ part, x, y, angle, load }] (gespeichert, c.rec).
// e.cart = Cart, in dem er sitzt; e.boarding = Cart, zu dem er gerade geht. Drueben: Klick aufs Cart = einsteigen, der Fahrer faehrt, wohin du klickst.
const carts = [];   // alle gerade erzeugten: das im Portalraum und die in geoeffneten Teilen der Backrooms
company.carts = carts;
const freshCart = (c, o) => Object.assign(c, { path: [], v: 0, w: 0, enter: null, phase: null, alpha: 1, driver: null, passenger: null }, o);
function parkCart() {   // auf der markierten Strecke zwischen den Absperrungen, Bug zum Portal; Ladung (company.cartLoad) wird gespeichert
  const r = company.rooms.find(r => r.spots.some(s => s.ch === 'P')), P = r?.spots.find(s => s.ch === 'P');
  if (!P) return;
  carts.push(freshCart(makeCart(r, 0, 0), { home: true, room: r, x: P.x + 0.5, y: P.y + 5, angle: -Math.PI / 2, load: company.cartLoad ??= [] }));
}
function cartHome(c) {   // aus den Backrooms herausgefahren (oder Expedition ohne Abfahrt vorbei): weg aus der Welt, zurueck in den Vorrat, Ladung bleibt fuers naechste Mal
  carts.splice(carts.indexOf(c), 1);
  for (const e of [c.driver, c.passenger]) if (e) e.cart = null;
  if (c.home) company.homeCart = false;
  else { company.brCarts = (company.brCarts ?? []).filter(r => r !== c.rec); (company.cartLoad ??= []).push(...c.load); }
  company.gear.golfcart = (company.gear.golfcart ?? 0) + 1;
}
function placeBrCarts(r) {   // Teil der Backrooms wird geoeffnet: dort stehen gelassene Golfcarts wieder hinstellen
  for (const rec of company.brCarts ?? []) if (rec.part === r.name && !carts.some(c => c.rec === rec)) carts.push(freshCart(makeCart(r, rec.x, rec.y), { room: r, x: rec.x, y: rec.y, angle: rec.angle, load: rec.load, rec }));
}
function cartSpot(s) {   // drueben etwas vor dem Portal-Eingang: erste begehbare Kachel 2-3 Felder entfernt
  for (const [dx, dy] of [[0, 3], [3, 0], [0, -3], [-3, 0], [2, 2], [-2, 2], [2, -2], [-2, -2], [0, 2], [2, 0]])
    if (walkable(backrooms, s.x + dx, s.y + dy)) return { x: s.x + dx + 0.5, y: s.y + dy + 0.5, angle: Math.atan2(dy, dx) };
  return { x: s.x + 0.5, y: s.y + 0.5 };
}
// c.enter = Portalschwelle: vor die Schwelle fahren, dann geradeaus hinein (blendet aus wie die Figuren); drueben steht es vor dem Portal-Eingang
function driveIn(c, dt) {
  const P = c.enter, riders = [c.driver, c.passenger].filter(Boolean);
  riders.forEach(e => { e.portal = { y: P.y - 0.5 }; });   // Sitzende blenden mit aus (staff.js draw); haelt das Portal offen (company.js)
  if (!c.phase) { c.phase = 'vor'; c.path = [{ x: P.x, y: P.y + 2 }, { x: P.x, y: P.y + 1 }]; }
  if (c.phase === 'vor') { updateCart(c, dt); if (!c.path.length) c.phase = 'rein'; return; }
  c.angle += Math.atan2(Math.sin(-Math.PI / 2 - c.angle), Math.cos(-Math.PI / 2 - c.angle)) * Math.min(1, dt * 4);
  c.x += (P.x + 0.5 - c.x) * Math.min(1, dt * 3); c.y -= 1.2 * dt; c.roll += 1.2 * dt / 0.22;
  c.alpha = Math.max(0, Math.min(1, c.y - P.y + 1));
  if (c.alpha > 0) return;
  for (const e of riders) { e.portal = null; startExpedition(e); }   // enterBackrooms: steht drueben, cart = null
  Object.assign(c, cartSpot(backrooms.spawn), { room: backrooms, enter: null, phase: null, alpha: 1, path: [], v: 0, w: 0 });
  for (const e of riders) e.cart = c;
  // jetzt ein Cart der Backrooms: eigene Ladung, gespeichert in brCarts; der Portalraum ist wieder leer
  c.home = false; company.homeCart = false; company.cartLoad = [];
  c.rec = { part: c.room.name, x: c.x, y: c.y, angle: c.angle, load: c.load };
  (company.brCarts ??= []).push(c.rec);
}
// drueben: der Fahrer bringt alle im Cart zum Portal-Eingang, dort klopfen sie (checkExits)
function cartToExit(c) {
  const P = c.room.spots.find(s => s.ch === 'P');
  if (!P) return;
  c.path = [{ x: P.x, y: P.y }];
  for (const g of guests) if (g.e.cart === c) { g.exit = true; g.via = null; }
}
const cartAt = t => carts.find(c => c.room === room && Math.hypot(c.x - t.x - 0.5, c.y - t.y - 0.5) < 1.5);
function leaveCart(e) {   // steigt auf seiner Seite aus (ist dort Wand, direkt am Cart)
  const c = e.cart;
  e.boarding = null;
  if (!c) return;
  const side = c.driver === e ? -1 : 1, p = cartSeat(c, side * 3.5);
  if (side < 0) { c.driver = null; c.path = []; } else c.passenger = null;
  e.cart = null;
  Object.assign(e, walkable(c.room, Math.floor(p.x), Math.floor(p.y)) ? p : { x: c.x, y: c.y });
}
function boardCart(e, c) {
  if (e.cart === c) return;
  leaveCart(e);
  if (c.driver && c.passenger) return company.notify('Im Golfcart ist kein Platz mehr.', 'warn');
  command(e, { x: Math.floor(c.x), y: Math.floor(c.y) });
  e.boarding = c;
}
function cartTick(dt) {
  if (company.homeCart && !carts.some(c => c.home)) parkCart();
  const home = carts.find(c => c.home);   // Expedition vorbei oder abgesagt, ohne dass es losfuhr: zurueck in den Vorrat
  if (home && !home.enter && !home.driver && !home.passenger && !company.staff.some(e => e.cartTrip)) cartHome(home);
  for (const c of carts) {
    if (c.enter) driveIn(c, dt); else updateCart(c, dt);
    for (const k of ['driver', 'passenger']) {   // tot, gepackt, raus, woanders hin oder Expedition abgesagt: sitzt nicht mehr
      const e = c[k];
      if (e && (!company.staff.includes(e) || e.held || e.room !== c.room || !e.exploring && e.jobs[0] !== 'expedition')) { c[k] = null; e.cart = null; if (k === 'driver') c.path = []; }
    }
    if (c.v > 0.6) {   // ueberfahren: wer vorn im Weg steht, faellt hin und ist verletzt
      const fx = Math.cos(c.angle), fy = Math.sin(c.angle);
      for (const o of company.staff) {
        if (o.room !== c.room || o.cart || o.held || o.knocked > 0) continue;
        const dx = o.x - c.x, dy = o.y - c.y, along = dx * fx + dy * fy, side = dy * fx - dx * fy;
        if (along > -0.5 && along < 0.9 && Math.abs(side) < 0.45) { const s = side < 0 ? -1 : 1, a = c.angle ?? 0; knockDown(o, -Math.sin(a) * s * 0.6, Math.cos(a) * s * 0.6); }
      }
    }
  }
  for (const o of company.staff) if (o.knocked > 0) o.knocked -= dt;
  for (const e of company.staff) {
    const b = e.boarding;
    if (b && b.room === e.room && (e.exploring || e.jobs[0] === 'expedition') && Math.hypot(e.x - b.x, e.y - b.y) < 1.6) {   // angekommen: Fahrer, wenn frei, sonst Beifahrer
      e.boarding = null;
      const seat = !b.driver ? 'driver' : !b.passenger ? 'passenger' : null;
      if (!seat) company.notify('Im Golfcart ist kein Platz mehr.', 'warn');
      else {
        b[seat] = e; e.cart = b;
        if (e.exploring) { e.drop(); e.next = e.order = null; } else if (e.task) e.task.i = e.task.path.length;   // im Institut: Warte-Auftrag (staff.js) laeuft im Sitz weiter
        company.notify(`${e.name} sitzt im Golfcart (${seat === 'driver' ? 'Fahrer' : 'Beifahrer'}).`);
      }
    }
    const c = e.cart;
    if (c) Object.assign(e, cartSeat(c, c.driver === e ? -1 : 1), { angle: c.angle, target: c.angle, pose: c.driver === e ? 'drive' : 'sit', steer: c.steer ?? 0 });   // sitzt mit dem Cart mit
  }
}
// umgehauen (Golfcart, Moebel-Krabbe crab.js): um (dx, dy) zur Seite geschleudert, bleibt kurz am Boden, einen Tag mehr verletzt (hinkt, halbe Arbeit)
function knockDown(o, dx, dy, label = 'Umgefahren – liegt am Boden', msg = 'wurde vom Golfcart umgefahren und ist verletzt.') {
  const nx = o.x + dx, ny = o.y + dy;
  if (walkable(o.room, Math.floor(nx), Math.floor(ny))) Object.assign(o, { x: nx, y: ny });
  o.knocked = 4; o.hurt = (o.hurt ?? 0) + 1;
  o.drop(); o.next = null;
  o.task = { label, icon: 'verletzt', pose: 'kneel', path: [], i: 0, t: 0, dur: 3 };
  sfx.bang(0.15); company.pop?.(o, 'autsch!', '#e05a4a');
  company.notify(`${o.name} ${msg}`, 'bad');
}
company.knockDown = knockDown;
const cartDrawable = c =>({ x: c.x, y: c.y, inFrontOf(o) { return this.x >= o.x + o.w || this.y >= o.y + o.d; },
  draw: () => drawCart(ctx, c, () => [c.driver, c.passenger].filter(Boolean).sort((a, b) => a.x + a.y - b.x - b.y).forEach(e => e.draw(ctx))) });   // hinterer zuerst
company.cartActions = e => e.cart ? [['aussteigen', e.cart.driver === e ? 'Aussteigen (Fahrer)' : 'Aussteigen (Beifahrer)']] : [];
company.cartCmd = (e, a) => { if (a === 'aussteigen') leaveCart(e); };

// ---------- Klappmoebel (props.js): tragen (e.prop = Art), aufs Golfcart legen, aufstellen – bleiben, wo man sie laesst ----------
const MAX_LOAD = 5;   // Golfcart: so viele Gegenstaende passen hinten drauf
company.cartRoom = () => MAX_LOAD - (company.cartLoad?.length ?? 0);   // freie Plaetze (Expeditionsantrag, expedition.js)
const placeOf = r => company.rooms.includes(r) ? `f${company.rooms.indexOf(r)}` : `br:${r.name}`;
const propsIn = r => (company.props ?? []).filter(p => p.at === placeOf(r));
// eingesetzte Bodenplatte: liegt buendig im Boden – kein Hindernis, nicht anklickbar, man kann darueber laufen und darauf etwas abstellen
const inFloor = q => q.kind === 'boden' && q.up;
const plateUnder = e => propsIn(e.room).find(q => inFloor(q) && Math.floor(q.x) === Math.floor(e.x) && Math.floor(q.y) === Math.floor(e.y));
function drawFloorPlates() {
  for (const p of propsIn(room)) if (inFloor(p)) filtered(propLight(p), p.x, p.y, () => drawProp(ctx, p));
}
// Moebel unter der Maus: erst auf der Kachel (PC vor Tisch), sonst ein aufgestelltes oder hochkant lehnendes, dessen Koerper getroffen ist (Strahler, Wand, Leiter ragen hoch)
const onScreen = (q, p) => { const s = toScreen(q.x, q.y, q.up && ON_TABLE.includes(q.kind) ? 18 : 0); return Math.hypot(s.x - p.x, s.y - p.y); };   // PC und Radio teilen sich die Tisch-Kachel: das naehere zur Maus
const propHit = (p, t) => propsIn(room).filter(q => q.up && ON_TABLE.includes(q.kind) && onScreen(q, p) < 10).sort((a, b) => onScreen(a, p) - onScreen(b, p))[0]   // auf dem Tisch: nach Bildposition (steht hoeher als seine Kachel)
  ?? propsIn(room).filter(q => !inFloor(q) && Math.floor(q.x) === t.x && Math.floor(q.y) === t.y).sort((a, b) => (ON_TABLE.includes(b.kind) - ON_TABLE.includes(a.kind)) || onScreen(a, p) - onScreen(b, p))[0]
  ?? propsIn(room).find(q => { if (!(q.up || ['wand', 'leiter', 'stuhl', 'tisch', 'kamera'].includes(q.kind)) || ON_TABLE.includes(q.kind) || inFloor(q)) return false; const lo = toScreen(q.x, q.y, 0), hi = toScreen(q.x, q.y, q.kind === 'wand' ? WALL_TALL : q.kind === 'funkturm' && q.up ? 58 : 36); return Math.abs(p.x - lo.x) < 12 && p.y < lo.y + 6 && p.y > hi.y - 4; });   // Saeule vom Boden bis Kopfhoehe
// naechstes Moebel; ein PC auf dem Tisch geht vor (sonst kaeme man nicht an ihn heran)
const propNear = e => propsIn(e.room).filter(p => !inFloor(p) && p.kind !== 'wand' && p.kind !== 'paket' && p.kind !== 'plan' && nearTo(e, p.x, p.y)).sort((a, b) => ON_TABLE.includes(b.kind) - ON_TABLE.includes(a.kind))[0];
const cartNear = e => carts.find(c => c.room === e.room && !c.enter && Math.hypot(c.x - e.x, c.y - e.y) < 1.8);
// Klapptisch (2 Felder lang) traegt PC und Radio: je ein Platz links und rechts der Mitte, beide noch auf der Tisch-Kachel (ein Kabel reicht)
const ON_TABLE = ['pc', 'radio'];
const onTable = t => (company.props ?? []).filter(p => ON_TABLE.includes(p.kind) && p.up && p.at === t.at && Math.hypot(p.x - t.x, p.y - t.y) < 0.6);
function tableSlot(t) {
  const on = onTable(t), at = s => ({ x: t.x + Math.cos(t.angle) * 0.45 * s, y: t.y + Math.sin(t.angle) * 0.45 * s });
  for (const p of on) if (Math.hypot(p.x - t.x, p.y - t.y) < 0.1) Object.assign(p, at(-1));   // alte Spielstaende: PC stand in der Tischmitte
  return [at(-1), at(1)].find(q => !on.some(p => Math.hypot(p.x - q.x, p.y - q.y) < 0.2));
}
const freeTable = e => propsIn(e.room).find(p => p.kind === 'tisch' && p.up && tableSlot(p) && nearTo(e, p.x, p.y));
// PC auf dem Tisch vor einem Klappstuhl (Stuhl blickt zum Tisch)
const pcBefore = ch => { const fx = ch.x + Math.cos(ch.angle) * 0.7, fy = ch.y + Math.sin(ch.angle) * 0.7; return (company.props ?? []).find(p => p.kind === 'pc' && p.up && p.at === ch.at && Math.hypot(p.x - fx, p.y - fy) < 0.9); };
const seatedOn = ch => company.staff.find(o => o.task?.seat === ch);
// Start ohne Moebel und Geraete: alles kommt per Bestellung (Schreibtisch-PC) als Paket ins Lager
function stockProps() { company.props ??= []; }   // als Funktion: laeuft schon beim Modulstart (rebuild)
// je Art ein Stapel an freie Wandplaetze; gibt die neuen Moebel zurueck (oder null)
function stockGroup(want) {
  for (const [f, r] of company.rooms.entries()) {
    const wall = (x, y) => !walkable(r, x, y) && !r.spots.some(s => s.x === x && s.y === y), spots = [];
    const taken = (x, y) => (company.props ?? []).some(p => p.at === `f${f}` && Math.hypot(p.x - x - 0.5, p.y - y - 0.5) < 1.5);
    for (let y = 0; y < r.H; y++) for (let x = 0; x < r.W; x++) {
      if (r.zone?.(x, y)?.type !== 'lager' || !walkable(r, x, y) || r.spots.some(s => s.x === x && s.y === y) || taken(x, y)) continue;
      const d = [[0, -1], [-1, 0], [1, 0], [0, 1]].find(([dx, dy]) => wall(x + dx, y + dy));
      if (d && !spots.some(s => Math.abs(s.x - x) + Math.abs(s.y - y) < 2)) spots.push({ x, y, d });   // nicht direkt nebeneinander
    }
    if (spots.length < want.length) continue;
    const added = want.flatMap(([kind, n], j) => {
      const { x, y, d: [dx, dy] } = spots[j], o = kind === 'pc' ? 0.2 : 0.4, step = kind === 'planke' ? 0.4 : 0.07;   // PC mit dem Bildschirm zum Raum, Planken nebeneinander
      return Array.from({ length: n }, (_, i) => ({ kind, at: `f${f}`, x: x + 0.5 + dx * (o - i * step), y: y + 0.5 + dy * (o - i * step), angle: Math.atan2(kind === 'pc' ? -dy : dy, kind === 'pc' ? -dx : dx), up: false }));
    });
    company.props = [...(company.props ?? []), ...added];
    return added;
  }
  return null;
}
// kein Lager (oder voll): Lieferung vor die Treppenhaustuer im Erdgeschoss (dort kommen auch neue Leute an), je Teil eine freie Kachel,
// die naechsten zuerst; die Kachel direkt vor der Tuer bleibt frei. Gibt die neuen Moebel zurueck (oder null)
function atDoor(want) {
  const r = company.rooms[0], doors = r.spots.filter(s => s.ch === 'E').map(s => ({ x: s.x + 1, y: s.y })).filter(t => walkable(r, t.x, t.y));
  const taken = (x, y) => r.spots.some(s => s.x === x && s.y === y) || (company.props ?? []).some(p => p.at === 'f0' && Math.floor(p.x) === x && Math.floor(p.y) === y);
  const seen = new Set(doors.map(t => `${t.x},${t.y}`)), queue = [...doors], free = [];
  while (queue.length && free.length < want.length) {   // Breitensuche von der Tuer weg
    const t = queue.shift();
    if (!doors.some(d => d.x === t.x && d.y === t.y) && !taken(t.x, t.y)) free.push(t);
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const n = { x: t.x + dx, y: t.y + dy }, k = `${n.x},${n.y}`;
      if (!seen.has(k) && walkable(r, n.x, n.y)) { seen.add(k); queue.push(n); }
    }
  }
  if (free.length < want.length) return null;
  const added = want.flatMap(([kind, n], j) => Array.from({ length: n }, (_, i) => ({ kind, at: 'f0', x: free[j].x + 0.5, y: free[j].y + 0.5 + i * 0.12, angle: 0, up: false })));
  company.props = [...(company.props ?? []), ...added];
  return added;
}
// Paket (Bestellung aus dem LagerKauf): ein Klick oeffnet es, dann liegt der Inhalt an freien Lagerwaenden (ohne Lager vor der Tuer)
function openBox(p) {
  const s = SHOP[p.order];
  company.props = company.props.filter(o => o !== p);
  if (s && !stockGroup(s.want) && !atDoor(s.want)) { company.props.push(p); return company.notify(`Kein Platz zum Auspacken von ${s.text} – Lager aufräumen.`, 'warn'); }
  sfx.paper?.(); syncProps();
  company.notify(`Paket ausgepackt: ${s?.text ?? 'leer'}.`, 'good');
}
// wie viele einer Art es gibt: liegend/stehend, getragen, auf Golfcarts (HUD-Zaehler)
company.countProp = k => (company.props ?? []).filter(p => p.kind === k).length + company.staff.filter(e => e.prop === k).length + [company.cartLoad ?? [], ...(company.brCarts ?? []).map(r => r.load)].reduce((n, l) => n + l.filter(x => x === k).length, 0);   // Cart im Portalraum teilt cartLoad
// Nachkaufen (HUD „+“): kommt wie beim ersten Mal an eine freie Lagerwand, ohne Lager vor die Treppenhaustuer (atDoor)
// desc: Text im Online-Shop (Schreibtisch-PC, pcui.js)
const SHOP = {
  stuhl: { want: [['stuhl', 2]], cost: 30, text: '2 Klappstühle', desc: 'Stapelbar, robust, passt aufs Golfcart.' },
  tisch: { want: [['tisch', 1]], cost: 40, text: 'Klapptisch', desc: 'Für Außenposten – 2 Felder lang, trägt PC und Radio.' },
  pc: { want: [['pc', 1]], cost: 150, text: 'PC', desc: 'Röhrenmonitor mit Tastatur. Braucht Strom.' },
  planke: { want: [['planke', 2], ['planke', 2]], cost: 30, text: '4 Plankenbündel', desc: 'Je 2 Bündel eine Bretterwand.' },
  generator: { want: [['generator', 1]], cost: 200, text: 'Generator', desc: 'Strom für Strahler, PC und Ladestation.' },
  strahler: { want: [['strahler', 1]], cost: 60, text: 'Baustrahler', desc: 'Leuchtet weit in eine Richtung.' },
  lader: { want: [['lader', 1]], cost: 120, text: 'Ladestation', desc: 'Lädt den Rover-Akku wieder auf.' },
  kanister: { want: [['kanister', 2]], cost: 20, text: '2 Benzinkanister', desc: 'Sprit für den Generator.' },
  leiter: { want: [['leiter', 1]], cost: 35, text: 'Leiter', desc: 'Alu-Stehleiter.' },
  boden: { want: [['boden', 4]], cost: 30, text: '4 Bodenplatten', desc: 'Einzeln hintragen und in den Boden einsetzen – auch per Bauplan.' },
  funkturm: { want: [['funkturm', 1]], cost: 150, text: 'Funkturm', desc: 'Eingeklappt tragen, drüben ausklappen. Leitet den Funk 100 Felder weiter – fürs Radio weit weg vom Portal.' },
  radio: { want: [['radio', 1]], cost: 80, text: 'Radio', desc: 'Kommt auf den Klapptisch. Mit Strom macht es den Ort zum Außenposten.' },
};
// Ausruestungsladen: Teile fuer den Expeditionskoffer, landen im Vorrat company.gear (kein Platz im Lager noetig)
const GEAR_SHOP = {
  lampe: { cost: 25, text: 'Taschenlampe', desc: 'Leuchtet in Blickrichtung, deckt weiter auf.' },
  tape: { cost: 15, text: 'Klebeband', desc: 'Markiert den Weg. Wird verbraucht.' },
  rover: { cost: 300, text: 'Rover', desc: 'Ferngesteuert per PC. Bleibt er drüben, ist er weg.' },
  kamera: { cost: 120, text: 'Tripod-Kamera', desc: 'Aufstellen und am PC ansehen. Bleibt drüben stehen.' },
  handkamera: { cost: 90, text: 'Handkamera', desc: 'Fotos und Videos drüben. Liegen danach auf dem Schreibtisch.' },
  kabel: { cost: 50, text: 'Kabelrolle', desc: 'Nur Techniker: Strom vom Generator verlegen.' },
  golfcart: { cost: 450, text: 'Golfcart', desc: 'Fährt 2 Leute und Ladung durchs Portal. Bleibt drüben stehen, wenn keiner damit zurückfährt.' },
};
company.shopList = page => Object.entries(page === 'gear' ? GEAR_SHOP : SHOP).map(([k, s]) => ({ k, ...s, have: page === 'gear' ? company.gear[k] ?? 0 : company.countProp(k) }));
company.buy = k => {
  const s = SHOP[k] ?? GEAR_SHOP[k];
  if (company.money < s.cost) return company.notify(`Zu wenig Geld (${s.cost} $).`, 'warn');
  if (GEAR_SHOP[k]) { company.money -= s.cost; company.gear[k] = (company.gear[k] ?? 0) + 1; return company.notify(`${s.text} geliefert (−${s.cost} $) – liegt bei der Ausrüstung.`, 'good'); }
  const inStock = stockGroup([['paket', 1]]), box = (inStock ?? atDoor([['paket', 1]]))?.[0];
  if (!box) return company.notify(`Vor der Tür ist kein Platz mehr für das Paket (${s.text}).`, 'warn');
  box.order = k; box.up = true;
  company.money -= s.cost; syncProps();
  company.notify(`Paket mit ${s.text} angekommen (−${s.cost} $) – steht ${inStock ? 'im Lager' : 'vor der Treppenhaustür'}, anklicken zum Öffnen.`, 'good');
};
// auf einen aufgestellten Klappstuhl setzen; steht davor ein PC auf dem Tisch, arbeitet er daran (Test-PC-Fenster, pcui.js)
function sitDown(e, ch) {
  if (!company.props.includes(ch) || seatedOn(ch)) return company.notify('Der Klappstuhl ist besetzt.', 'warn');
  const pc = pcBefore(ch);
  if (pc && !powered(pc)) return company.notify('Der PC hat keinen Strom – einen Generator aufstellen und ein Kabel zum PC legen.', 'warn');
  e.next = () => {
    if (pc) openPC(e, e.room.name ? `Backrooms (${e.room.name})` : 'Institut');
    return { label: pc ? 'Arbeitet am PC' : 'Sitzt auf dem Klappstuhl', icon: pc ? 'verwaltung' : 'wait', pose: pc ? 'type' : 'sit', path: [], i: 0, t: 0, dur: pc || e.exploring ? Infinity : 20, dodge: 3, seat: ch, pc,
      act: () => { Object.assign(e, { x: ch.x, y: ch.y, angle: ch.angle, target: ch.angle }); return !company.props.includes(ch) || pc && (pcUser() !== e || !company.props.includes(pc)); } };
  };
}
// Klick auf ein Moebel: Klappstuhl = hinsetzen, PC = an einen Stuhl davor setzen, sonst hingehen und aufheben
function useProp(e, p) {
  if (p.kind === 'pc' && p.up) {
    const ch = propsIn(room).find(c => c.kind === 'stuhl' && c.up && pcBefore(c) === p && !seatedOn(c));
    if (!ch) return company.notify('Kein freier Klappstuhl vor dem PC – einen mit Blick zum Tisch aufstellen.', 'warn');
    p = ch;
  }
  if (p.kind === 'stuhl' && p.up) {
    if (handsFull(e)) return company.notify(`${e.name} hat die Hände voll.`, 'warn');
    return goThen(e, { x: Math.floor(p.x), y: Math.floor(p.y) }, () => sitDown(e, p));
  }
  if (handsFull(e)) return company.notify(`${e.name} hat die Hände voll.`, 'warn');
  goThen(e, { x: Math.floor(p.x), y: Math.floor(p.y) }, () => { if (company.props.includes(p)) company.propCmd(e, 'aufheben', p); });
}
company.propActions = e => {
  const out = [], c = cartNear(e);
  if (e.cart || e.task?.seat) return out;   // erst aussteigen bzw. aufstehen
  if (e.exploring && e.hasCase && e.kit?.includes('kamera') && !e.camOut && !handsFull(e)) out.push(['auspacken', 'Tripod-Kamera auspacken']);   // eine pro Expedition
  if (e.exploring && e.hasCase && e.kit?.includes('kabel') && !e.kabelOut && !handsFull(e)) out.push(['kabelholen', 'Kabelrolle auspacken']);
  if (ON_TABLE.includes(e.prop)) out.push(...freeTable(e) ? [['aufstellen', `${PROPS[e.prop]} auf den Klapptisch stellen`]] : [], ['hinlegen', `${PROPS[e.prop]} auf den Boden stellen`]);
  else if (e.prop === 'boden') out.push(['aufstellen', 'Bodenplatte hier einsetzen'], ['hinlegen', 'Bodenplatte lose ablegen']);
  else if (LAY.includes(e.prop)) out.push(['hinlegen', `${PROPS[e.prop]} ablegen`]);
  else if (STANDS.includes(e.prop)) out.push(['aufstellen', `${PROPS[e.prop]} ${e.prop === 'funkturm' ? 'ausklappen' : 'aufstellen'}`]);
  else if (e.prop) out.push(['aufstellen', `${PROPS[e.prop]} aufstellen`], ['hinlegen', `${PROPS[e.prop]} zusammengeklappt abstellen`]);
  if (!e.prop && !handsFull(e) && plateUnder(e)) out.push(['herausnehmen', 'Bodenplatte herausnehmen']);
  if (e.cable) out.push(['kabelweg', `Kabel fallen lassen (${e.cable.pts.length - 1}/${CABLE_MAX} Felder verlegt)`]);
  if (e.prop) {
    if (c && c.load.length < MAX_LOAD) out.push(['aufladen', `${PROPS[e.prop]} aufs Golfcart legen`]);
  } else if (!handsFull(e)) {
    if (c?.load.length) out.push(['abladen', 'Etwas vom Golfcart nehmen']);
  }
  return out;
};
// Cheat: vor der gewaehlten Person (in Blickrichtung) Klappstuhl, Klapptisch und PC als fertigen Arbeitsplatz aufstellen
company.pcSetup = () => {
  const e = ui.selected?.room === room ? ui.selected : company.staff.find(o => o.room === room);
  if (!e) return company.notify('Niemand hier.', 'warn');
  const q = Math.round(e.angle / (Math.PI / 2)), a = q * Math.PI / 2, dx = Math.round(Math.cos(a)), dy = Math.round(Math.sin(a));
  const x = Math.floor(e.x), y = Math.floor(e.y), ch = { x: x + dx, y: y + dy }, t = { x: x + 2 * dx, y: y + 2 * dy };
  const free = p => walkable(room, p.x, p.y) && !propsIn(room).some(o => Math.floor(o.x) === p.x && Math.floor(o.y) === p.y);
  if (!free(ch) || !free(t)) return company.notify('Vor ihm ist kein Platz – anders hinstellen.', 'warn');
  const at = placeOf(room);
  (company.props ??= []).push({ kind: 'stuhl', at, x: ch.x + 0.5, y: ch.y + 0.5, angle: a, up: true },   // Blick zum Tisch
    { kind: 'tisch', at, x: t.x + 0.5, y: t.y + 0.5, angle: a + Math.PI / 2, up: true },                   // lange Seite zum Stuhl
    { kind: 'pc', at, x: t.x + 0.5, y: t.y + 0.5, angle: a + Math.PI, up: true });                        // Bildschirm zum Stuhl
  syncProps();
};
// Cheat: Gegenstand neben der gewaehlten Person hinstellen (auch in den Backrooms); Geraete stehen gleich, Klappmoebel liegen zusammengeklappt
company.spawnProp = kind => {
  const e = ui.selected?.room === room ? ui.selected : company.staff.find(o => o.room === room);
  if (!e) return company.notify('Niemand hier.', 'warn');
  const ex = Math.floor(e.x), ey = Math.floor(e.y), t = freeTileNear(room, ex, ey, [e], (x, y) => (x !== ex || y !== ey) && !propsIn(room).some(o => Math.floor(o.x) === x && Math.floor(o.y) === y));
  if (!t) return company.notify('Kein freier Platz daneben.', 'warn');
  (company.props ??= []).push({ kind, at: placeOf(room), x: t.x + 0.5, y: t.y + 0.5, angle: 0, up: STANDS.includes(kind) && kind !== 'pc' });
  syncProps();
};
// Cheat: Golfcart neben die gewaehlte Person holen (auch in die Backrooms)
company.cartHere = () => {
  const e = ui.selected?.room === room ? ui.selected : company.staff.find(o => o.room === room), c = carts.find(c => c.room === room) ?? carts[0];
  if (!e || !c) return company.notify('Niemand hier.', 'warn');
  const t = freeTileNear(room, Math.floor(e.x) + 2, Math.floor(e.y), [e]);   // etwas daneben, nicht auf ihm
  for (const o of [c.driver, c.passenger]) if (o) o.cart = null;
  Object.assign(c, { room, x: (t?.x ?? e.x) + 0.5, y: (t?.y ?? e.y) + 0.5, path: [], v: 0, w: 0, enter: null, phase: null, alpha: 1, driver: null, passenger: null });
};
// Cheat: der gewaehlten Person ein Ausruestungsteil in die Hand geben (was sie hielt, ist weg); steht auch im Koffer-Kit
company.giveGear = k => {
  const e = ui.selected?.room === room ? ui.selected : company.staff.find(o => o.room === room);
  if (!e) return company.notify('Niemand hier.', 'warn');
  if (e.tape === 'hand') e.tape = null;
  if (e.rover === 'hand') e.rover = null;
  Object.assign(e, { lamp: false, tapeEnd: null, prop: null, hasCase: true, kit: [...new Set([...(e.kit ?? []), k])] });
  if (k === 'lampe') Object.assign(e, { lamp: true, lampOff: true });
  else if (k === 'tape') Object.assign(e, { tape: 'hand', tapeLen: tapeMax() });
  else if (k === 'rover') Object.assign(e, { rover: 'hand', roverBat: 100 });
  else if (k === 'handkamera') e.handcam = true;
  else e.prop = 'kamera';
};
company.propCmd = (e, a, p, arg) => { propCmd(e, a, p ?? propNear(e), arg); syncProps(); saveNow(); };   // jede Aktion mit Moebeln/Bauplaenen sofort sichern
// Klick aufs Moebel: was man damit tun kann (hingehen, dann tun); drittes Feld true = benutzt das Getragene (Rechtsklick aufs Ziel)
function propOpts(e, p) {
  const go = f => () => goThen(e, { x: Math.floor(p.x), y: Math.floor(p.y) }, () => { if (company.props.includes(p)) f(); });
  const name = PROPS[p.kind], out = [];
  if (p.kind === 'plan') return [   // Bauplan: mit dem passenden Objekt in der Hand dort abstellen
    ...e.prop === p.of ? [[`${PROPS[p.of]} hier aufstellen`, go(() => company.propCmd(e, 'aufstellen', null, { x: Math.floor(p.x), y: Math.floor(p.y) })), true]] : [],
    ['Bauplan drehen', () => { p.angle += Math.PI / 2; saveNow(); }],
    ['Bauplan entfernen', () => { company.props.splice(company.props.indexOf(p), 1); saveNow(); }]];
  if (p.kind === 'wand') return p.up ? [
    ...(p.hp ?? 1) < 1 && e.prop === 'planke' ? [['Bretterwand flicken', go(() => patchWall(e, p)), true]] : [],
    ['Bretterwand abreißen', go(() => tearDown(e, p))]] : [   // Bauplan: Planken einbauen, drehen oder verwerfen
    ...e.prop === 'planke' ? [['Planken einbauen', go(() => buildWall(e, p)), true]] : [],
    ['Bauplan drehen', () => { p.angle += Math.PI / 2; saveNow(); }],
    ['Bauplan entfernen', () => { removeWall(p, p.have ?? 0); saveNow(); }]];
  if (p.kind === 'generator' && p.up && e.prop === 'kanister') out.push(['Generator auftanken', go(() => { p.fuel = 1; e.prop = null; company.notify('Generator aufgetankt.', 'good'); syncProps(); }), true]);
  if (p.kind === 'strahler' && p.up) out.push([p.off ? 'Einschalten' : 'Ausschalten', go(() => { p.off = !p.off; saveNow(); })]);   // aus = kein Licht, aber auch kein Sprit
  if (DEVICES.includes(p.kind) && p.up && p.at.startsWith('br:')) {   // Strom: Kabel verlegen bzw. abziehen
    if (e.prop === 'kabel' && e.role === 'techniker') out.push([e.cable ? `Kabel am ${name} anschließen` : `Kabel vom ${name} verlegen`, go(() => plug(e, p)), true]);
    if (cablesAt(p).length && !handsFull(e)) out.push(['Kabel abziehen', go(() => { company.cables = company.cables.filter(c => !cablesAt(p).includes(c)); })]);
  }
  if (p.kind === 'tisch' && p.up && ON_TABLE.includes(e.prop) && tableSlot(p)) out.push([`${PROPS[e.prop]} draufstellen`, go(() => company.propCmd(e, 'aufstellen', p)), true]);
  if (p.kind === 'radio' && p.up) out.push(['Außenposten prüfen – was fehlt?', () => showCheck(p)]);   // wie die Behausungs-Abfrage in Terraria: sofort, ohne hinzugehen
  if (p.up && !e.prop && (p.kind === 'stuhl' || p.kind === 'pc')) out.push([p.kind === 'pc' ? 'Am PC arbeiten' : 'Hinsetzen', () => useProp(e, p)]);   // mit Moebel in der Hand: erst absetzen
  return out;
}
// ---------- Strom in den Backrooms: Generator, Kabel, Verbraucher (Baustrahler, Ladestation, PC) ----------
// company.cables = [{ at, pts: [[x, y], ...] }]: Kachelmitten von einem Geraet zum anderen, beide Enden auf Geraete-Kacheln (wird gespeichert).
// e.cable = Kabel, das er gerade von der Kabelrolle (e.prop = 'kabel') abwickelt. Im Institut haben Geraete immer Strom (Schaltschraenke).
const DEVICES = ['generator', 'strahler', 'lader', 'pc', 'radio'], STANDS = [...DEVICES, 'kiste', 'funkturm'], LAY = ['planke', 'kabel', 'kanister', 'leuchte', 'moosleiche'], CABLE_MAX = 30;
const FUEL_TIME = 200;   // Tank: 1 % je 2 s, die ein Verbraucher laeuft (Strahler an, PC in Benutzung, Ladestation beim Laden); laeuft nichts, haelt er
const lit = p => p.kind === 'strahler' && p.up && !p.off && powered(p);
const pcBusy = p => company.staff.some(o => o.task?.pc === p && o.task.i >= o.task.path.length);
const running = g => g.kind === 'generator' && g.up && (g.fuel ?? 1) > 0;
const tileOf = p => `${Math.floor(p.x)},${Math.floor(p.y)}`;
const end = pt => `${Math.floor(pt[0])},${Math.floor(pt[1])}`;
const cablesAt = p => (company.cables ?? []).filter(c => c.at === p.at && (end(c.pts[0]) === tileOf(p) || end(c.pts.at(-1)) === tileOf(p)));
// Netz: von jedem laufenden Generator (oder nur von from) ueber Kabel zu Geraeten und von dort weiter
function powerNet(at, from) {
  const devs = new Set((company.props ?? []).filter(p => p.at === at && p.up && DEVICES.includes(p.kind)).map(tileOf));
  const on = new Set((from ? [from] : company.props ?? []).filter(p => p.at === at && running(p)).map(tileOf));
  const cables = (company.cables ?? []).filter(c => c.at === at);
  for (let more = true; more;) {
    more = false;
    for (const c of cables) for (const [a, b] of [[end(c.pts[0]), end(c.pts.at(-1))], [end(c.pts.at(-1)), end(c.pts[0])]])
      if (on.has(a) && devs.has(b) && !on.has(b)) { on.add(b); more = true; }
  }
  return on;
}
const powered = p => p.at[0] === 'f' || (p.up && powerNet(p.at).has(tileOf(p)));
// Klick aufs Geraet mit der Kabelrolle: Kabel hier anfangen bzw. hier anschliessen
function plug(e, p) {
  const k = [Math.floor(p.x) + 0.5, Math.floor(p.y) + 0.5];
  if (!e.cable) { e.cable = { at: p.at, pts: [k] }; return company.notify(`Kabel am ${PROPS[p.kind]} – jetzt zum nächsten Gerät gehen (höchstens ${CABLE_MAX} Felder).`); }
  if (end(e.cable.pts[0]) === tileOf(p)) return company.notify('Das Kabel muss zu einem anderen Gerät.', 'warn');
  (company.cables ??= []).push({ at: e.cable.at, pts: [...e.cable.pts, k] });
  e.cable = null;
  const on = powered(p);
  company.notify(on ? `${PROPS[p.kind]} hat Strom.` : 'Kabel liegt – aber noch kein laufender Generator im Netz.', on ? 'good' : undefined);
}
// Laufen mit dem Kabel: neue Kachel = abwickeln, zurueck = aufwickeln (wie das Klebeband)
function cableTick(e) {
  const c = e.cable;
  if (!c) return;
  if (e.prop !== 'kabel' || c.at !== placeOf(e.room)) { e.cable = null; return; }   // Rolle abgelegt oder durch einen Durchgang: Kabel verworfen
  const m = [Math.floor(e.x) + 0.5, Math.floor(e.y) + 0.5];
  if (Math.hypot(e.x - m[0], e.y - m[1]) > 0.3) return;
  const same = q => q && q[0] === m[0] && q[1] === m[1];
  if (same(c.pts.at(-2))) c.pts.pop();
  else if (!same(c.pts.at(-1))) {
    if (c.pts.length <= CABLE_MAX) c.pts.push(m);
    else { e.cable = null; company.notify(`Das Kabel reicht nur ${CABLE_MAX} Felder – ${e.name} lässt es fallen.`, 'warn'); }
  }
}
// Generator brummt (lockt alle 20 s das Wesen an), Ladestation laedt den Rover-Akku daneben (5 %/s)
let hum = 0;
function powerTick(dt) {
  const list = company.props ?? [];
  if ((hum += dt) > 20) {
    hum = 0;
    for (const g of list) if (running(g) && g.at.startsWith('br:')) { const r = parts.get(g.at.slice(3)); if (r) monsterNoise(r, g.x, g.y, 10); }
  }
  const charging = new Set();
  for (const l of list) if (l.kind === 'lader' && l.up && powered(l)) for (const { e } of guests) {
    const r = e.rover === 'hand' ? e : e.rover, near = q => placeOf(q.room) === l.at && Math.hypot(q.x - l.x, q.y - l.y) < 1.6;
    if (r?.room && near(r) && (e.roverBat ?? 100) < 100) { e.roverBat = Math.min(100, (e.roverBat ?? 100) + dt * 5); charging.add(l); }
    if (e.lamp && near(e) && (e.lampBat ?? 100) < 100) { e.lampBat = Math.min(100, (e.lampBat ?? 100) + dt * 5); charging.add(l); }   // Lampe in der Hand laedt mit
    if (e.handcam && near(e) && (e.camBat ?? 100) < 100) { e.camBat = Math.min(100, (e.camBat ?? 100) + dt * 5); charging.add(l); }   // Handkamera auch (Speicher nicht)
  }
  const busy = d => d.kind === 'strahler' ? !d.off : d.kind === 'pc' ? pcBusy(d) : charging.has(d);
  for (const g of list) if (running(g) && g.at.startsWith('br:')) {   // Tank leert sich je laufendem Verbraucher an diesem Generator; Warnung bei 20 %, leer = Strom weg
    const net = powerNet(g.at, g), n = list.filter(d => d.at === g.at && d.up && d !== g && net.has(tileOf(d)) && busy(d)).length;
    if (!n) continue;
    const was = g.fuel ?? 1;
    g.fuel = Math.max(0, was - n * dt / FUEL_TIME);
    if (was > 0.2 && g.fuel <= 0.2) company.notify('Generator: Tank fast leer – Benzinkanister hinbringen.', 'warn');
    if (!g.fuel) company.notify('Generator aus – kein Benzin mehr. Der Außenposten ist dunkel!', 'bad');
  }
  for (const { e } of guests) if (e.lamp && !e.lampOff) {   // Taschenlampe an: 1 % pro 1,5 s, leer = aus
    e.lampBat = Math.max(0, (e.lampBat ?? 100) - dt / 1.5);
    if (!e.lampBat) { e.lampOff = true; e.beam = null; company.notify(`${e.name}: Taschenlampen-Akku leer – an der Ladestation aufladen.`, 'warn'); }
  }
  for (const { e } of guests) cableTick(e);
  outpostTick(dt);
}
// Baustrahler mit Strom: leuchtet wie die Taschenlampe in seine Richtung (castBeam/drawBeam), Licht-Objekt je Strahler gemerkt
// ---------- Aussenposten (wie die Behausung in Terraria): Radio mit Strom auf einem Klapptisch, dazu PC mit Klappstuhl davor, und ringsum
// geschlossen – Waende oder Bretterwaende, keine Luecke im Umkreis OUTPOST_R. Drinnen erholen sich die Nerven, und das Wesen sieht niemanden (bacteria.js).
// Jede Sekunde neu geprueft (outposts). Ziele: company.sites = [{ part, x, y, done }] – Orte, an denen ein Aussenposten entstehen soll (gespeichert)
const OUTPOST_R = 15, SITE_R = 10, STEPS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
let outposts = [], outpostT = 0, shown = null;   // shown: letzte Pruefung am Radio, ein paar Sekunden eingezeichnet
// Fuellen ab der Radio-Kachel ueber begehbare Kacheln; kommt es weiter als OUTPOST_R, ist es offen: leak = Weg bis dorthin
function enclosure(r, p) {
  const s = { x: Math.floor(p.x), y: Math.floor(p.y) }, prev = new Map([[`${s.x},${s.y}`, null]]), queue = [s];
  for (const c of queue) {
    if (Math.hypot(c.x - s.x, c.y - s.y) > OUTPOST_R) { const leak = []; for (let k = `${c.x},${c.y}`; k; k = prev.get(k)) leak.push(k.split(',').map(Number)); return { leak }; }
    for (const [dx, dy] of STEPS4) {
      const n = { x: c.x + dx, y: c.y + dy }, k = `${n.x},${n.y}`;
      if (!prev.has(k) && walkable(r, n.x, n.y)) { prev.set(k, `${c.x},${c.y}`); queue.push(n); }
    }
  }
  return { area: new Set(prev.keys()) };
}
// Kachel oder Nachbar in der Flaeche: Stuhl, Tisch und Sitzende stehen auf nicht begehbaren Kacheln, eine Wand dazwischen trennt trotzdem
const inArea = (area, x, y) => [[0, 0], ...STEPS4].some(([dx, dy]) => area.has(`${Math.floor(x) + dx},${Math.floor(y) + dy}`));
function checkOutpost(p) {
  const r = p.at.startsWith('br:') && parts.get(p.at.slice(3));
  if (!r) return { p, miss: ['Ein Außenposten geht nur in den Backrooms.'] };
  const enc = enclosure(r, p), miss = [], inside = q => enc.area ? inArea(enc.area, q.x, q.y) : Math.hypot(q.x - p.x, q.y - p.y) < OUTPOST_R;
  if (!powered(p)) miss.push('Das Radio hat keinen Strom – Kabel von einem laufenden Generator anschließen.');
  else if (!linked(p)) miss.push(`Kein Funksignal: Das Radio ist mehr als ${SIGNAL_R} Felder vom Portal weg. Funktürme aufstellen – je höchstens ${SIGNAL_R} Felder auseinander, als Kette bis zum Portal.`);
  if (!propsIn(r).some(c => c.kind === 'stuhl' && c.up && pcBefore(c) && inside(c))) miss.push('Es fehlt ein Klapptisch mit PC und einem Klappstuhl davor.');
  if (!propsIn(r).some(l => lit(l) && inside(l))) miss.push('Es fehlt Licht: ein Baustrahler mit Strom, eingeschaltet.');
  if (!enc.area) miss.push(`Nicht sicher: Es gibt eine Lücke nach draußen (rote Linie). Gänge im Umkreis von ${OUTPOST_R} Feldern mit Bretterwänden schließen.`);
  return { p, r, miss, ...enc };
}
// Funk: Radio oder Funkturm hat Signal, wenn es hoechstens SIGNAL_R vom Portal-Eingang weg ist oder von einem Funkturm, der selbst Signal hat
const SIGNAL_R = 100;
function linked(p) {
  if (p.at[0] === 'f') return true;   // im Institut immer Empfang
  const r = p.at.startsWith('br:') && parts.get(p.at.slice(3));
  if (!r?.spawn) return false;
  const towers = (company.props ?? []).filter(q => q.kind === 'funkturm' && q.up && q.at === p.at), near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) <= SIGNAL_R;
  const src = [{ x: r.spawn.x + 0.5, y: r.spawn.y + 0.5 }];
  for (const s of src) {
    if (s !== p && near(s, p)) return true;
    for (const t of towers) if (!src.includes(t) && near(s, t)) src.push(t);
  }
  return false;
}
const outpostOf = e => e.room?.name && outposts.find(o => o.r === e.room && inArea(o.area, e.x, e.y));
company.safe = e => !!outpostOf(e);
function outpostTick(dt) {
  if ((outpostT += dt) < 1) return;
  outpostT = 0;
  outposts = (company.props ?? []).filter(p => p.kind === 'radio' && p.up && p.at.startsWith('br:')).map(checkOutpost).filter(o => !o.miss.length);
  for (const s of company.sites ?? []) if (!s.done && outposts.some(o => o.r.name === s.part && Math.hypot(o.p.x - s.x, o.p.y - s.y) < SITE_R)) siteDone(s);
}
function siteDone(s) {
  s.done = true;
  const n = company.sites.length;
  earn(150 + 100 * n, 40);
  company.notify(`Außenposten ${n} steht – dort sind alle sicher! Neues Ziel: der nächste Außenposten, weiter draußen.`, 'good');
  nextSite();
}
// naechster Ort: begehbar, erreichbar vom Portal-Eingang, etwa 25 Felder je Aussenposten weiter weg und nicht zu nah an den alten
function nextSite() {
  const r = openBackrooms(), s = r.spawn, far = company.sites.length * 25, from = { x: s.x + 0.5, y: s.y + 0.5 }, c = [];
  for (let y = 0; y < r.H; y++) for (let x = 0; x < r.W; x++)
    if (walkable(r, x, y) && company.sites.every(q => Math.hypot(q.x - x, q.y - y) > 18)) c.push({ x, y, d: Math.abs(Math.hypot(x - s.x, y - s.y) - far) });
  c.sort((a, b) => a.d - b.d);
  const pick = c.slice(0, 40).sort(() => Math.random() - 0.5).find(t => findPath(r, from, (a, b) => a === t.x && b === t.y)) ?? c[0];
  if (pick) company.sites.push({ part: r.name, x: pick.x + 0.5, y: pick.y + 0.5 });
}
// erstes Mal durchs Portal: erster Ort direkt vor dem Portal-Eingang
function firstSite() {
  if (company.sites?.length) return;
  company.sites = [{ part: backrooms.name, x: backrooms.spawn.x + 0.5, y: backrooms.spawn.y + 0.5 }];
  company.notify('Neues Ziel: Außenposten direkt vor dem Portal-Eingang errichten.', 'good');
}
// Am Radio: pruefen und zeigen, was fehlt (gruene Flaeche = sicher, rote Linie = Weg zur Luecke)
function showCheck(p) {
  const c = checkOutpost(p);
  shown = { ...c, until: performance.now() + 8000 };
  if (!c.miss.length) return company.notify('Das ist ein Außenposten: geschlossen, mit Strom, Licht und Funk. Hier sind alle sicher.', 'good');
  [...c.miss].reverse().forEach(m => company.notify(m, 'warn'));   // neueste Meldung steht oben: Ueberschrift zuletzt
  company.notify('Noch kein Außenposten. Es fehlt:', 'warn');
}
// Ziele oben rechts (ui.js): erst erkunden, dann der offene Aussenposten-Ort
company.goals = () => {
  const s = company.sites ?? [], open = s.find(q => !q.done), n = s.filter(q => q.done).length;
  if (!s.length) return [{ head: 'Erkunden', title: 'Zum ersten Mal durchs Portal', text: 'Expedition am Schreibtisch beantragen und drüben erkunden. Danach: dort einen Außenposten sichern.' }];
  return [{ head: `Außenposten · ${n} gesichert`, title: s.indexOf(open) === 0 ? 'Außenposten vor dem Portal' : `Außenposten ${s.indexOf(open) + 1} – weiter draußen`,
    text: `Im gelben Kreis: Klapptisch mit PC und Klappstuhl, Radio mit Strom und Funk (ab ${SIGNAL_R} Feldern vom Portal Funktürme), ein Baustrahler an, ringsum Wände (Lücken mit Bretterwänden schließen). Am Radio prüfen, was fehlt.` }];
};
const lightOf = new WeakMap();
const lights = r => propsIn(r).filter(lit).map(p => {
  const o = lightOf.get(p) ?? {};
  lightOf.set(p, Object.assign(o, { x: p.x, y: p.y, angle: p.angle, room: r, lamp: true, lampAt: { x: Math.cos(p.angle) * 0.1, y: Math.sin(p.angle) * 0.1, z: 35 } }));
  return o;
});
// Bodenmarken: Aussenposten = warm aufgehellte Flaeche, offene Orte = gestrichelter gelber Kreis, Pruefung am Radio = gruen bzw. rote Linie
const tilesPath = keys => { ctx.beginPath(); for (const k of keys) { const [x, y] = k.split(',').map(Number); [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]].forEach(([a, b], i) => { const q = toScreen(a, b); ctx[i ? 'lineTo' : 'moveTo'](q.x, q.y); }); ctx.closePath(); } };
function drawOutposts() {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = LIGHT(0.05);
  for (const o of outposts) if (o.r === room) { tilesPath(o.area); ctx.fill(); }
  ctx.globalCompositeOperation = 'source-over';
  for (const s of company.sites ?? []) if (!s.done && s.part === room.name) {
    const ring = Array.from({ length: 48 }, (_, i) => toScreen(s.x + Math.cos(i / 24 * Math.PI) * SITE_R, s.y + Math.sin(i / 24 * Math.PI) * SITE_R));
    ctx.beginPath(); ring.forEach((q, i) => ctx[i ? 'lineTo' : 'moveTo'](Math.round(q.x), Math.round(q.y))); ctx.closePath();
    ctx.setLineDash([6, 4]); ctx.strokeStyle = 'rgba(255,214,90,0.7)'; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
  }
  if (shown?.r === room && performance.now() < shown.until) {
    if (shown.area) { tilesPath(shown.area); ctx.fillStyle = shown.miss.length ? 'rgba(255,200,80,0.12)' : 'rgba(110,255,140,0.15)'; ctx.fill(); }
    else {
      ctx.beginPath(); shown.leak.forEach(([x, y], i) => { const q = toScreen(x + 0.5, y + 0.5); ctx[i ? 'lineTo' : 'moveTo'](q.x, q.y); });
      ctx.setLineDash([4, 3]); ctx.strokeStyle = 'rgba(255,70,50,0.9)'; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
      const [x, y] = shown.leak[0], q = toScreen(x + 0.5, y + 0.5);   // Ende = draussen
      ctx.fillStyle = '#ff4632'; ctx.beginPath(); ctx.arc(q.x, q.y, 5, 0, 7); ctx.fill();
    }
  }
  ctx.restore();
}
function drawCables() {
  ctx.save(); ctx.strokeStyle = '#1b1b20'; ctx.lineWidth = 2; ctx.lineJoin = 'round';
  const line = (pts, tail) => {
    ctx.beginPath();
    [...pts.map(([x, y]) => toScreen(x, y, 0.5)), ...tail ? [toScreen(tail.x, tail.y, 8)] : []].forEach((q, i) => ctx[i ? 'lineTo' : 'moveTo'](Math.round(q.x), Math.round(q.y)));
    ctx.stroke();
  };
  for (const c of company.cables ?? []) if (c.at === placeOf(room)) line(c.pts);
  for (const { e } of guests) if (e.cable && e.room === room) line(e.cable.pts, e);   // bis in seine Hand
  ctx.restore();
}
// Bauplan: ein Plankenbuendel einhaemmern (laut – lockt das Wesen an); voll = feste Bretterwand, sperrt Wege fuer alle
// Wand oder Bauplan weg; n Plankenbuendel bleiben auf dem Feld liegen (schon eingebaute bzw. die Haelfte beim Abreissen)
function removeWall(p, n) {
  company.props.splice(company.props.indexOf(p), 1);
  for (let i = 0; i < n; i++) company.props.push({ kind: 'planke', at: p.at, x: p.x + (i - (n - 1) / 2) * 0.35 * Math.cos(p.angle), y: p.y + (i - (n - 1) / 2) * 0.35 * Math.sin(p.angle), angle: p.angle, up: false });
  syncProps();
}
function tearDown(e, p) {
  e.next = () => {
    if (e.room === room) sfx.hammer();
    return { label: 'Reißt die Bretterwand ab', icon: 'build', pose: 'work', path: [], i: 0, t: 0, dur: 4,
      act: () => !company.props.includes(p),
      then: () => { if (!company.props.includes(p)) return; if (e.room.name) monsterNoise(e.room, p.x, p.y, 12); removeWall(p, 1); company.notify('Bretterwand abgerissen – ein Plankenbündel ist noch brauchbar.'); } };
  };
}
// Forschungsauftrag erledigen; an die Deckenplatte kommt man nur mit Leiter: in der Hand (wird am Ort aufgestellt) oder schon dort aufgestellt
const ladderAt = o => propsIn(room).some(q => q.kind === 'leiter' && q.up && Math.hypot(q.x - o.x - 0.5, q.y - o.y - 0.5) < 1.6);
function workJob(e, o) {
  if (o.kind === 'erkunden') return sendToPassage(e, room.exits.find(x => x.front.x === o.x && x.front.y === o.y));   // erledigt beim Durchgehen (checkPassages)
  const up = LADDER.includes(o.kind);
  if (up && e.prop !== 'leiter' && !ladderAt(o)) return company.notify('An die Decke kommt man nur mit einer Leiter – sie steht im Lager, mitnehmen und hier aufstellen.', 'warn');
  goThen(e, o, () => {
    if (up && e.prop === 'leiter' && !ladderAt(o)) company.propCmd(e, 'aufstellen');
    e.next = () => workTask(e, o);
  });
}
function patchWall(e, p) {   // vom Wesen beschaedigte Wand mit einem Plankenbuendel wieder dicht machen
  e.next = () => (e.room === room && sfx.hammer(), { label: 'Flickt die Bretterwand', icon: 'build', pose: 'work', path: [], i: 0, t: 0, dur: 2,
    act: () => e.prop !== 'planke' || !company.props.includes(p),
    then: () => {
      if (e.prop !== 'planke' || !company.props.includes(p)) return;
      e.prop = null; p.hp = 1;
      if (e.room.name) monsterNoise(e.room, p.x, p.y, 12);
      company.notify('Bretterwand geflickt.', 'good');
    } });
}
function buildWall(e, p) {
  e.next = () => (e.room === room && sfx.hammer(), { label: 'Hämmert Planken fest', icon: 'build', pose: 'work', path: [], i: 0, t: 0, dur: 3,
    act: () => e.prop !== 'planke' || p.up || !company.props.includes(p),
    then: () => {
      if (e.prop !== 'planke' || p.up || !company.props.includes(p)) return;
      e.prop = null; p.have = (p.have ?? 0) + 1;
      if (e.room.name) monsterNoise(e.room, p.x, p.y, 12);
      if (p.have < WALL_NEED) return company.notify(`Bretterwand: ${p.have}/${WALL_NEED} Planken.`);
      const tx = Math.floor(p.x), ty = Math.floor(p.y);
      p.up = true; syncProps();
      for (const o of company.staff) if (o.room === e.room && Math.floor(o.x) === tx && Math.floor(o.y) === ty) {   // wer auf dem Feld steht, tritt zur Seite
        const f = freeTileNear(e.room, tx, ty, [o]);
        if (f) Object.assign(o, { x: f.x + 0.5, y: f.y + 0.5 });
      }
      company.notify('Bretterwand steht – hier kommt nichts mehr durch.', 'good');
    } });
}
// Kontextmenue am Mauszeiger: eine Moeglichkeit = sofort, mehrere = zur Wahl; jeder andere Klick schliesst es
const ctxMenu = Object.assign(document.createElement('div'), { id: 'ctx', className: 'win', hidden: true });
document.body.append(ctxMenu);
addEventListener('mousedown', ev => { if (!ctxMenu.contains(ev.target)) ctxMenu.hidden = true; }, true);
function choose(ev, opts, menu = false) {   // menu: auch bei nur einer Aktion das Menue zeigen (Gegenstaende)
  if (opts.length < 2 && !menu) return opts[0]?.[1]();
  ctxMenu.replaceChildren(...opts.map(([label, f]) => Object.assign(document.createElement('button'), { textContent: label, onclick: () => { ctxMenu.hidden = true; f(); } })));
  Object.assign(ctxMenu.style, { left: `${ev.clientX + 8}px`, top: `${ev.clientY + 8}px` });
  ctxMenu.hidden = false;
}
// aufgestellte Klappstuehle und -tische sind fest: Hindernis-Kisten (office.js extra), Wege neu berechnen (path.js)
function syncRoom(r, at) {
  r.extra.length = 0;
  for (const p of company.props ?? []) if (p.up && p.at === at && !ON_TABLE.includes(p.kind) && p.kind !== 'leiter' && p.kind !== 'boden') {   // unter der Leiter kann man durch
    const [l, w] = p.kind === 'tisch' ? [1.9, 0.6] : p.kind === 'wand' ? [0.3, 1] : p.kind === 'generator' ? [0.72, 0.5] : p.kind === 'kiste' ? [0.6, 0.42] : [0.4, 0.4], along = Math.abs(Math.cos(p.angle)) > 0.5, W = along ? l : w, D = along ? w : l;
    r.extra.push({ x: p.x - W / 2, y: p.y - D / 2, w: W, d: D });
  }
  resetGrid(r);
}
company.syncProps = () => syncProps();
function syncProps() {
  company.rooms.forEach((r, f) => syncRoom(r, `f${f}`));
  for (const r of parts.values()) syncRoom(r, `br:${r.name}`);
}
function propCmd(e, a, p, arg) {
  const c = cartNear(e);
  if (a === 'herausnehmen') { const q = plateUnder(e); if (q && !handsFull(e)) { company.props.splice(company.props.indexOf(q), 1); e.prop = 'boden'; } }
  else if (a === 'kabelweg') e.cable = null;   // halb verlegtes Kabel verwerfen, Rolle bleibt in der Hand
  else if (a === 'kabelholen') { if (!handsFull(e)) { e.prop = 'kabel'; e.kabelOut = true; } }
  else if (a === 'auspacken') { if (!handsFull(e)) { e.prop = 'kamera'; e.camOut = true; } }
  else if (a === 'drehen') { const d = arg === -1 ? -1 : 1; if (p) { if (p.kind === 'tisch') for (const q of onTable(p)) { const dx = q.x - p.x, dy = q.y - p.y; Object.assign(q, { x: p.x - dy * d, y: p.y + dx * d }); q.angle += d * Math.PI / 2; } p.angle += d * (p.kind === 'kamera' || p.kind === 'strahler' ? Math.PI / 4 : Math.PI / 2); } }   // um 90 Grad (Kamera 45), PC und Radio drehen mit dem Tisch; arg -1 = andersherum
  else if (a === 'aufheben') {
    if (!p || handsFull(e)) return;
    if (p.kind === 'kabel' && e.role !== 'techniker') return company.notify('Mit der Kabelrolle können nur Techniker umgehen.', 'warn');
    if (p.kind === 'tisch' && onTable(p).length) return company.notify('Erst PC und Radio vom Tisch nehmen.', 'warn');
    if (seatedOn(p)) return company.notify('Da sitzt gerade jemand.', 'warn');
    company.props.splice(company.props.indexOf(p), 1); e.prop = p.kind;
    if (p.kind === 'moosleiche') e.tow = { x: p.x, y: p.y };   // wird von dort aus hinterhergezogen (drawFloorMess)
  }
  else if (a === 'abladen') {   // Minigame (actiongames.js): Gurt loesen, das gewuenschte Teil aus dem Stapel ziehen
    if (!c?.load.length || handsFull(e)) return;
    const load = [...c.load];
    let over = false;   // laeuft als Aufgabe (wie fieldtasks.js workTask): solange das Minigame offen ist, bleibt er am Cart; claim = Pause wartet
    const task = { label: 'Nimmt etwas vom Golfcart', icon: 'cart', pose: 'work', path: [], i: 0, t: 0, dur: Infinity, claim: c,
      act: () => {
        e.target = Math.atan2(c.y - e.y, c.x - e.x);   // zum Cart drehen
        if (!task.open) { task.open = true; playAction('cart', { load, can: k => k !== 'kabel' || e.role === 'techniker' }, () => e.task === task && !e.held && cartNear(e) === c, res => { over = true; take(res); },
          () => document.querySelector('#panel:not([hidden])') ?? document.querySelector('#roster')); }   // ueber dem Personal-Fenster
        return over;
      } };
    const take = res => {
      if (!res) return;
      const k = load[res.take], j = c.load[res.take] === k ? res.take : c.load.lastIndexOf(k);   // Ladung kann sich inzwischen geaendert haben
      if (j < 0 || handsFull(e)) return;
      e.prop = c.load.splice(j, 1)[0];
      if (res.loud && e.exploring) monsterNoise(e.room, e.x, e.y, 14);   // Klappern lockt das Wesen
      syncProps(); saveNow();
    };
    e.drop(); e.next = null; e.task = task;
  }
  else if (!e.prop) return;
  else if (e.prop === 'moosleiche' && a !== 'aufladen') {   // geschleppte Leiche bleibt liegen, wo sie gerade hinter ihm liegt
    (company.props ??= []).push({ kind: e.prop, at: placeOf(e.room), x: e.tow?.x ?? e.x, y: e.tow?.y ?? e.y, angle: 0, up: false });
    e.prop = null; e.tow = null;
  }
  else if (a === 'aufladen') { if (c && c.load.length < MAX_LOAD) { c.load.push(e.prop); e.prop = null; } else if (c) company.notify(`Das Golfcart ist voll (${MAX_LOAD} Gegenstände).`, 'warn'); }
  else if (a === 'aufstellen' && ON_TABLE.includes(e.prop)) {   // PC und Radio nur auf einen Klapptisch mit freiem Platz, Vorderseite zu dem, der es hinstellt
    const t = p?.kind === 'tisch' && p.up && tableSlot(p) ? p : freeTable(e);
    if (!t) return company.notify(`${PROPS[e.prop]} nur auf einen aufgestellten Klapptisch mit freiem Platz stellen.`, 'warn');
    company.props.push({ kind: e.prop, at: t.at, ...tableSlot(t), angle: Math.round(Math.atan2(e.y - t.y, e.x - t.x) / (Math.PI / 2)) * Math.PI / 2, up: true });
    e.prop = null;
  } else {   // aufstellen / hinlegen: auf der Kachel arg (Klick) oder seiner eigenen, ausgerichtet von ihm weg bzw. nach seiner Blickrichtung
    const ex = Math.floor(e.x), ey = Math.floor(e.y), t = arg ?? { x: ex, y: ey }, away = t.x !== ex || t.y !== ey;
    const plan = propsIn(e.room).find(q => q.kind === 'plan' && q.of === e.prop && Math.floor(q.x) === t.x && Math.floor(q.y) === t.y);   // Bauplan erfuellen: Lage und Drehung von dort
    if (arg && (!walkable(e.room, t.x, t.y) || propsIn(e.room).some(q => q !== plan && Math.floor(q.x) === t.x && Math.floor(q.y) === t.y && (e.prop === 'boden' || !inFloor(q))))) return company.notify('Dort ist kein Platz.', 'warn');
    if (e.prop === 'boden' && a === 'aufstellen' && propsIn(e.room).some(q => inFloor(q) && Math.floor(q.x) === t.x && Math.floor(q.y) === t.y)) return company.notify('Dort liegt schon eine Bodenplatte.', 'warn');
    const dir = away ? Math.atan2(t.y + 0.5 - e.y, t.x + 0.5 - e.x) : e.angle;
    if (plan) company.props.splice(company.props.indexOf(plan), 1);
    (company.props ??= []).push({ kind: e.prop, at: placeOf(e.room), x: t.x + 0.5, y: t.y + 0.5, angle: plan ? plan.angle : Math.round(dir / (Math.PI / 2)) * Math.PI / 2, up: !!plan || a === 'aufstellen' });
    e.prop = null;
  }
}
// Klick: auf oder neben die Kachel t gehen (aufgestellte Moebel sind fest; nur gerade daneben, damit er nah genug ist), dort f()
function goThen(e, t, f) {
  leaveCart(e);
  e.drop(); e.next = null;
  const g = guests.find(g => g.e === e);
  if (g) { g.exit = false; g.via = null; }
  e.order = () => {
    const path = findPath(e.room, e, (a, b) => Math.abs(a - t.x) + Math.abs(b - t.y) <= 1);
    if (!path) { company.notify('Dort kommt niemand hin.', 'warn'); return null; }
    return { label: 'Auftrag: hingehen', path, i: 0, t: 0, dur: 0.5, marker: { x: t.x + 0.5, y: t.y + 0.5 }, then: f };
  };
}
// Tiefe: PC knapp hinter der Tischmitte gemalt (liegt obenauf), Klappstuhl nach seiner Lehne (Sitzender davor oder dahinter)
const propDrawable = p => {
  const k = ON_TABLE.includes(p.kind) && p.up ? 0.01 : 0, b = p.kind === 'stuhl' && p.up ? -0.16 : 0;
  return { x: p.x + k + Math.cos(p.angle) * b, y: p.y + Math.sin(p.angle) * b, ownLight: true, inFrontOf(o) { return this.x >= o.x + o.w || this.y >= o.y + o.d; },
    draw: () => {
      if (p.kind === 'moosleiche') return drawMossBody(p);
      filtered(propLight(p), p.x, p.y, () => drawProp(ctx, p, p.kind === 'pc' ? pcBusy(p) : DEVICES.includes(p.kind) && powered(p) && !p.off && (p.kind !== 'radio' || linked(p))));
      const l = p.kind === 'strahler' && company.inBackrooms && lit(p) && lightOf.get(p);   // Schein ums Glas wie bei der Taschenlampe
      if (l?.beam) drawLens(l);
    } };
};
// Ueberwachsene Leiche als normale Figur (player.js pose 'dead', mossify): sitzt mit dem Ruecken an der Wand, hingelegt liegt sie wie die Toten
const mossBodies = new WeakMap();
const mossBody = o => { let b = mossBodies.get(o); if (!b) mossBodies.set(o, b = Object.assign(new Player(0, 0, room), { outfit: 'leiche', dead: true, moss: true, headlamp: true })); return b; };
function drawMossBody(p) {
  const b = mossBody(p);
  if (!p.up) return b.drawLying(ctx, p, 2);
  Object.assign(b, { x: p.x - Math.cos(p.angle) * 0.2, y: p.y - Math.sin(p.angle) * 0.2, angle: p.angle, pose: 'dead' });   // Ruecken an die Wand
  b.draw(ctx);
}

// alter Kamera-Look beim Steuern: gelbgruen, unscharf, Rauschen, Zeilen, runde dunkle Linse
const noise = document.createElement('canvas');
noise.width = 160; noise.height = 100;
const nctx = noise.getContext('2d'), nimg = nctx.createImageData(160, 100);
function cameraLook(w, h) {
  const d = nimg.data;
  for (let i = 0; i < d.length; i += 4) { const v = Math.random() * 255; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
  nctx.putImageData(nimg, 0, 0);
  vctx.setTransform(1, 0, 0, 1, 0, 0);
  vctx.globalCompositeOperation = 'multiply'; vctx.fillStyle = '#c4d850'; vctx.fillRect(0, 0, w, h);   // Gelbgruen-Stich
  vctx.globalCompositeOperation = 'overlay'; vctx.globalAlpha = 0.22; vctx.imageSmoothingEnabled = true;
  vctx.drawImage(noise, 0, 0, w, h);                                                                      // Bildrauschen
  vctx.globalCompositeOperation = 'source-over'; vctx.globalAlpha = 0.18; vctx.fillStyle = '#000';
  const step = 3 * devicePixelRatio, off = Math.floor(performance.now() / 40) % step;
  for (let y = off; y < h; y += step) vctx.fillRect(0, y, w, devicePixelRatio);                          // Bildzeilen laufen durch
  vctx.globalAlpha = 1;
  const g = vctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) * 0.52);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.75, 'rgba(0,0,0,0.75)'); g.addColorStop(1, 'rgba(0,0,0,1)');
  vctx.fillStyle = g; vctx.fillRect(0, 0, w, h);                                                          // Fischaugen-Rand
  vctx.fillStyle = '#e8f0a0'; vctx.font = `${14 * devicePixelRatio}px monospace`;
  vctx.fillText(`ROVER-CAM  ${performance.now() % 1000 < 500 ? "●" : " "} REC`, 24 * devicePixelRatio, h - 44 * devicePixelRatio);   // unten links: oben liegt die Personalliste
  const bat = Math.ceil(ctl?.e.roverBat ?? 0);
  if (bat <= 20) vctx.fillStyle = '#ff6040';
  vctx.fillText(`AKKU ${String(bat).padStart(3)} %`, 24 * devicePixelRatio, h - 24 * devicePixelRatio);
}

// Klick auf den Portal-Eingang drueben: der Erkunder geht zur Schwelle und will hinaus (g.exit)
function sendToExit(e) {
  const g = guests.find(g => g.e === e), P = e?.room.spots.find(s => s.ch === 'P');
  if (!g || !P) return;
  e.drop(); e.next = null;
  g.exit = true; g.via = null;
  e.order = () => e.goTo(P.x, P.y, 'Geht zum Portal');
}
// Klick auf einen Ausgang (A): Erkunder geht davor (g.via) und dann hinueber in die Zielkarte
function sendToPassage(e, x) {
  const g = guests.find(g => g.e === e);
  if (!g || e.room !== room) return;
  if (!x.to || !openPart(x.to)) return company.notify(x.to ? `Karte „${x.to}“ gibt es nicht – erst im Kachel-Editor speichern.` : 'Dieser Ausgang führt nirgendwohin.', 'warn');
  e.drop(); e.next = null;
  g.exit = false; g.via = x;
  e.order = () => e.goTo(x.front.x, x.front.y, 'Geht zum Ausgang');
}
// Steht er vor seinem Ausgang, kommt er drueben am Ausgang zurueck heraus (sonst am Start der Karte); die Ansicht geht mit
function checkPassages() {
  for (const g of guests) {
    const x = g.via, e = g.e;
    if (!x || Math.floor(e.x) !== x.front.x || Math.floor(e.y) !== x.front.y) continue;
    const to = openPart(x.to), s = to.exits.find(b => b.to === e.room.name)?.front ?? to.spawn;
    const follow = company.inBackrooms && room === e.room;
    g.via = null;
    dropTape(e);
    e.drop(); e.next = null; e.order = null;
    Object.assign(e, { room: to, x: s.x + 0.5, y: s.y + 0.5 });
    if (follow) { room = to; Object.assign(cam, toScreen(e.x, e.y, 20)); }
    company.notify(`${e.name} geht durch einen Ausgang.`);
    enterPart(e, x.to);
  }
}
// ---------- Feierabend: Erkunder kommen von selbst zurueck, rechtzeitig nach geschaetztem Rueckweg, mit Rover und Golfcart ----------
// Weg nach Hause: Ausgaenge (A) von Teil zu Teil bis zum Teil mit dem Portal-Eingang (Breitensuche)
function routeHome(r) {
  const prev = new Map([[r, null]]), q = [r];
  for (const cur of q) {
    if (cur.spots.some(s => s.ch === 'P')) { const out = []; for (let c = cur; prev.get(c); c = prev.get(c).from) out.unshift(prev.get(c)); return out; }
    // Zufallsteile sind unendlich: tiefere nur, wenn schon betreten; feste Teile und Vorgaenger (kuerzerer Name) duerfen erzeugt werden
    const may = n => parts.get(n) ?? (!n.startsWith(RANDOM) || n.length < cur.name.length ? openPart(n) : null);
    for (const x of cur.exits ?? []) { const to = x.to && may(x.to); if (to && !prev.has(to)) { prev.set(to, { from: cur, x, to }); q.push(to); } }
  }
  return null;
}
// geschaetzte Sekunden bis durchs Portal: Luftlinie x 1.5 (Umwege) bei Gehtempo, je Durchgang 10 s, Rover holen hin und zurueck, 20 s Klopfen/Oeffnen
const WALK = 1.7;   // Kacheln pro Sekunde (player.js SPEED)
function homeEta(e, route) {
  let d = e.rover?.room === e.room ? 2 * Math.hypot(e.rover.x - e.x, e.rover.y - e.y) : 0, at = e;
  for (const { from, x, to } of route) {
    d += Math.hypot(x.front.x + 0.5 - at.x, x.front.y + 0.5 - at.y);
    const s = to.exits.find(b => b.to === from.name)?.front ?? to.spawn;
    at = { x: s.x + 0.5, y: s.y + 0.5 };
  }
  const P = (route.at(-1)?.to ?? e.room).spots.find(s => s.ch === 'P');
  d += Math.hypot(P.x + 0.5 - at.x, P.y + 0.5 - at.y);
  return d * 1.5 / WALK + route.length * 10 + 20;
}
// Backrooms-Auftraege je Erkunder (g.mode, ui.js brWorkTable): warten = nichts von selbst, erkunden = sucht neue Stellen
// und geht durch Ausgaenge weiter, heimweg = sucht den Weg nach Hause (startet auch von selbst zum Feierabend). Eigener Befehl = warten.

const idle = e => !e.order && !e.next && (!e.task || e.task.label.startsWith('Wartet'));
function exploreStep(g, e) {   // naechste unbekannte Stelle im Teil, sonst ein Ausgang in einen Teil, wo er noch nicht war
  if (g.via || !idle(e)) return;
  const r = e.room;
  for (let t = 0; t < 60; t++) {
    const x = Math.floor(Math.random() * r.W), y = Math.floor(Math.random() * r.H);
    if (!walkable(r, x, y) || r.explored.has(`${x},${y}`)) continue;
    const task = e.goTo(x, y, 'Erkundet');
    if (task) { e.drop(); e.order = () => task; return; }
  }
  (g.visited ??= new Set()).add(r.name);
  const all = r.exits.filter(x => x.to && openPart(x.to)), fresh = all.filter(x => !g.visited.has(x.to)), opts = fresh.length ? fresh : all;
  if (!opts.length) return;
  const x = opts[Math.floor(Math.random() * opts.length)];
  e.drop(); e.next = null; g.via = x; e.order = () => e.goTo(x.front.x, x.front.y, 'Erkundet');
}
let homeT = 0;
function autoReturn(dt) {
  if ((homeT -= dt) > 0) return;
  homeT = 1;
  for (const g of guests) {
    const e = g.e;
    if (e.held || e.portal) continue;
    const route = !g.home && routeHome(e.room);   // nur fuer den Zeitpunkt: er selbst kennt den Weg nicht
    if (route) {
      const eta = homeEta(e, route), go = DAY_LEN - eta - 30;   // 30 s Puffer vor Feierabend
      if (!g.warned && company.time >= go - 60) { g.warned = true; company.notify(`${e.name} muss gegen ${clock(go)} zurück (Rückweg ca. ${Math.ceil(eta / DAY_LEN * 600)} min).`, 'warn'); }
      if (company.time >= go) {
        g.home = true; g.mode = 'heimweg';
        company.notify(`Feierabend naht: ${e.name} sucht mit der Ausrüstung den Weg nach Hause (anderer Befehl = abbrechen).`, 'warn');
      }
    }
    if (g.mode === 'erkunden') { exploreStep(g, e); continue; }
    if (g.mode !== 'heimweg' || g.exit || g.via) continue;   // wartet auf Befehle bzw. ist schon unterwegs
    if (ctl && (ctl.e === e || ctl.user === e)) endSteer();
    if (e.task?.seat) e.drop();   // steht vom Klappstuhl / PC auf
    const atHome = e.room.spots.some(s => s.ch === 'P');   // den Portal-Eingang erkennt er, sonst kennt er den Weg nicht
    const r = e.rover, c = e.cart ?? carts.find(c => c.room === e.room && !c.enter && atHome && e.cartTrip && (!c.driver || !c.passenger));
    if (r?.room === e.room && !handsFull(e)) {   // abgesetzten Rover mitnehmen
      if (Math.hypot(r.x - e.x, r.y - e.y) < 1.3) company.roverCmd(e, 'aufheben');
      else if (e.task?.label !== 'Holt den Rover') { e.drop(); e.next = null; e.order = () => e.goTo(Math.floor(r.x), Math.floor(r.y), 'Holt den Rover'); }
    } else if (e.cart?.driver === e) cartToExit(e.cart);   // fahren
    else if (e.cart && c.driver) continue;                 // Beifahrer: der Fahrer bringt ihn hin
    else if (c && !e.cart) { if (!e.boarding) boardCart(e, c); }   // zum Golfcart, einsteigen, dann losfahren
    else if (atHome) { leaveCart(e); sendToExit(e); }
    else {   // sucht: nimmt einen Ausgang in einen Teil, in dem er bei dieser Suche noch nicht war (sonst irgendeinen)
      (g.tried ??= new Set()).add(e.room.name);
      const all = e.room.exits.filter(x => x.to && openPart(x.to)), fresh = all.filter(x => !g.tried.has(x.to)), opts = fresh.length ? fresh : all;
      if (!opts.length) continue;
      const x = opts[Math.floor(Math.random() * opts.length)];
      leaveCart(e); e.drop(); e.next = null; g.via = x; e.order = () => e.goTo(x.front.x, x.front.y, 'Sucht den Heimweg');
    }
  }
}
// eigener Befehl des Spielers: zurueck auf "Auf Befehle warten"
function cancelHome(e) {
  const g = guests.find(g => g.e === e);
  if (!g?.mode || g.mode === 'warten') return;
  company.notify(`${e.name} ${g.mode === 'heimweg' ? 'sucht nicht mehr nach Hause' : 'erkundet nicht mehr von selbst'} – du steuerst.`);
  setBrJob(e, 'warten');
}
// Auftrag aus dem Fenster (ui.js)
function setBrJob(e, mode) {
  const g = guests.find(g => g.e === e);
  if (!g || g.mode === mode) return;
  g.mode = mode; g.tried = null; g.visited = null;
  if (g.via) { g.via = null; e.order = null; e.drop(); }   // war auf dem Weg zu einem Ausgang
}
company.setBrJob = setBrJob;
company.brJob = e => guests.find(g => g.e === e)?.mode ?? 'warten';
// wer drueben auf der Schwelle steht und hinaus will, klopft; nach kurzer Zeit oeffnet das Institut (company.js),
// ist die Tuer ganz offen, geht er hindurch. Danach schliesst sie sich von selbst.
function checkExits() {
  let waiting = false;
  for (const g of [...guests]) {
    const c = g.e.cart, P = c && c.room.spots.find(s => s.ch === 'P');   // im Cart: es steht vor dem Portal-Eingang (faehrt nicht bis auf die Schwelle)
    const there = c ? P && !c.path.length && Math.hypot(c.x - P.x - 0.5, c.y - P.y - 0.5) < 2.2 : g.e.room.at(Math.floor(g.e.x), Math.floor(g.e.y)) === 'P';
    if (!g.exit || !there) { g.knocked = false; continue; }
    waiting = true;
    if (portal.open >= 1) { leaveBackrooms(g); company.autoClose = true; continue; }
    if (g.knocked || company.portalOpen) continue;
    g.knocked = true;
    sfx.knock();
    company.notify(`${g.e.name} klopft am Portal.`);
    if (!(company.openIn > 0)) company.openIn = 2 + Math.random() * 4;
  }
  company.exitWaiting = waiting;
}

// Erkunden in den Backrooms: alles im Kreis um den Erkunder wird aufgedeckt und bleibt aufgedeckt, der Rest ist dunkel
const fog = document.createElement('canvas');
fog.width = VIEW_W; fog.height = VIEW_H;
const fctx = fog.getContext('2d');
const SIGHT = 9;                         // Radius in Kacheln
// je Teil room.explored = "x,y" aufgedeckter Kacheln (nur solange das Spiel offen ist)
const UNKNOWN = '#15130b';
// Dunkel ueber alles; aufgedeckten Boden in einem Pfad ausschneiden (keine Naehte), aufgedeckte Waende ausschneiden.
// Aufdecken nimmt nur weg: neue Kacheln werden einzeln aus der Maske geschnitten, ganz neu nur nach Laden/Cheat.
let fogSize = -1, fogRoom = null, fresh = [];   // fresh: seit dem letzten Bild neu aufgedeckte Kacheln; fogRoom: Teil, fuer den die Maske gilt
// Taschenlampe (e.lamp, Expeditionsantrag): Kegel in Blickrichtung, leuchtet und deckt ueber die normale Sicht hinaus auf
const BEAM = SIGHT + 3, BEAM_HALF = 0.4, RAYS = 32;   // Reichweite in Kacheln, halber Oeffnungswinkel, Strahlen je Kegel
// Strahlen von der Figur ueber den Boden, bis sie an eine Wand stossen (von der Mitte aus: die Lampe ragt sonst durch Waende);
// deckt dabei auf, auch die getroffene Wand. Ergebnis in Bodenkoordinaten relativ zum Fleck unter dem Glas.
function castBeam(e) {
  const l = e.lampAt ?? { x: 0, y: 0, z: 14 }, gx = e.x + l.x, gy = e.y + l.y, ends = [];
  for (let i = 0; i <= RAYS; i++) {
    const a = e.angle + BEAM_HALF * (2 * i / RAYS - 1), dx = Math.cos(a), dy = Math.sin(a);
    let d = 0;
    for (; d < BEAM; d += 0.1) {
      const tx = Math.floor(e.x + dx * d), ty = Math.floor(e.y + dy * d);
      reveal(tx, ty);
      if (!walkable(e.room, tx, ty) && (tx !== Math.floor(e.x) || ty !== Math.floor(e.y))) break;   // eigene Kachel zaehlt nicht: der Baustrahler blockiert sie selbst
    }
    ends.push({ x: e.x + dx * d, y: e.y + dy * d });
  }
  e.beam = { lens: toScreen(gx, gy, l.z), ground: { x: gx, y: gy }, ends };
}
// Auf den Boden gemalt, bevor Waende und Figuren kommen: was davor steht, verdeckt das Licht.
// Drei Kegel uebereinander (breit/mittel/schmal) = weicher Rand und heller Kern; Verlauf als Iso-Ellipse auf dem Boden.
const LIGHT = a => `rgba(255,236,170,${a.toFixed(3)})`;
function drawBeam({ beam: { ground, ends } }, t) {
  const o = toScreen(ground.x, ground.y), flick = 0.94 + 0.06 * Math.sin(t * 31) * Math.sin(t * 7.3);   // Gluehbirne flackert kaum merklich
  const pts = ends.map(p => { const s = toScreen(p.x, p.y); return { x: s.x - o.x, y: (s.y - o.y) * 2 }; });   // y * 2: Boden "aufrichten"
  const r = Math.max(...pts.map(p => Math.hypot(p.x, p.y)), 1);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  ctx.translate(o.x, o.y); ctx.scale(1, 0.5);
  for (const [k, a] of [[1, 0.06], [0.8, 0.07], [0.6, 0.08], [0.4, 0.09], [0.2, 0.1]]) {   // viele duenne Lagen: kein sichtbarer Kegelrand
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, LIGHT(a * flick)); g.addColorStop(0.35, LIGHT(a * 0.9 * flick)); g.addColorStop(1, LIGHT(0));
    const from = Math.round(RAYS / 2 * (1 - k)), to = RAYS - from;
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, 0);
    for (let i = from; i <= to; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath(); ctx.fill();
  }
  // heller Fleck gleich vor der Lampe
  const h = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.25);
  h.addColorStop(0, LIGHT(0.22 * flick)); h.addColorStop(1, LIGHT(0));
  ctx.fillStyle = h; ctx.beginPath(); ctx.arc(0, 0, r * 0.25, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
// Waende, Moebel und Gegenstaende im Kegel (Nutzer: Lampe leuchtete nur den Boden an). beams = Lampen des aktuellen Bilds (drawWorld).
// beamAt: Licht 0..1 an Stelle x, y – im Kegel, nicht hinter der Wand, an der der Strahl endet; weicher Rand, nach hinten schwaecher
let beams = [];
function beamAt(x, y) {
  let s = 0;
  for (const e of beams) {
    const { ground: g, ends } = e.beam, dx = x - g.x, dy = y - g.y, d = Math.hypot(dx, dy);
    if (d > BEAM + 1 || d < 0.3) continue;
    let da = Math.atan2(dy, dx) - e.angle; da = Math.atan2(Math.sin(da), Math.cos(da));
    const u = da / BEAM_HALF, end = ends[Math.max(0, Math.min(RAYS, Math.round((u + 1) * RAYS / 2)))];
    if (Math.abs(u) > 1.2 || d > Math.hypot(end.x - g.x, end.y - g.y) + 0.9) continue;
    s += Math.min(1, (1.2 - Math.abs(u)) * 2) * (1 - d / (BEAM + 1)) ** 0.8;
  }
  return Math.min(1, s);
}
// Objekt nach dem Zeichnen im Kegel aufhellen: eigenes Bild aufgehellt darueber addiert, so stark wie es im Dunkeln liegt (room.lit)
function torchLit(o) {
  if (!beams.length) return;
  const cx = o.x + o.w / 2, cy = o.y + o.d / 2, L = room.lit?.(cx, cy) ?? 1, a = beamAt(cx, cy) * (1 - L);
  if (a < 0.03) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.min(1, a);
  ctx.filter = `brightness(${Math.round(Math.min(7, 1 / Math.max(L, 0.12) - 1) * 2) / 2}) sepia(0.25)`;
  ctx.drawImage(o.canvas, o.ox ?? 0, o.oy ?? 0); ctx.restore();
}
// Gegenstaende (Props) so hell wie ihre Stelle: Lampenlicht der Karte plus Taschenlampe; filter fuer drawProp
const brightAt = p => { const L = room.lit?.(p.x, p.y) ?? 1; return Math.min(room.light?.(p.x, p.y) ?? 1, L + beamAt(p.x, p.y) * (1 - L)); };   // Helligkeit an der Stelle, 1 = hell
const propLight = p => { const v = brightAt(p); return v < 0.99 ? `brightness(${v.toFixed(2)})` : 'none'; };
// ctx.filter wirkt auf jeden einzelnen Strich: ein Bacteria aus Tausenden Pixeln kostete so ~50 ms je Bild.
// Darum ungefiltert ins Zwischenbild malen (alles, was ctx benutzt, landet dort) und nur das gefiltert auf die Welt setzen.
const SW = 512, SH = 640, scratch = Object.assign(document.createElement('canvas'), { width: SW, height: SH }), sctx = scratch.getContext('2d');   // klein halten: der Filter kostet je Pixel
function filtered(f, x, y, paint) {
  if (f === 'none') return paint();
  const p = toScreen(x, y), ox = Math.round(p.x) - SW / 2, oy = Math.round(p.y) - SH + 80, w = ctx;   // Fusspunkt unten in der Mitte: Figuren ragen nach oben
  sctx.setTransform(1, 0, 0, 1, 0, 0); sctx.clearRect(0, 0, SW, SH); sctx.setTransform(1, 0, 0, 1, -ox, -oy); sctx.imageSmoothingEnabled = false;
  ctx = sctx; try { paint(); } finally { ctx = w; }
  ctx.filter = f; ctx.drawImage(scratch, ox, oy); ctx.filter = 'none';
}
// Moebel-Krabbe wie ein Moebel abgedunkelt; Taschenlampe hellt sie auf
const crabDrawable = c => ({ x: c.x, y: c.y, ownLight: true, inFrontOf(o) { return this.x >= o.x + o.w || this.y >= o.y + o.d; }, draw: () => filtered(propLight(c), c.x, c.y, () => drawCrab(ctx, c)) });
const captainDrawable = c => ({ x: c.x, y: c.y, ownLight: true, inFrontOf(o) { return this.x >= o.x + o.w || this.y >= o.y + o.d; }, draw: () => { c.dim = brightAt(c); drawCaptain(ctx, c); } });   // dim: Player.dimmed statt ctx.filter
const stillDrawable = c => ({ x: c.x, y: c.y, ownLight: true, inFrontOf(o) { return this.x >= o.x + o.w || this.y >= o.y + o.d; }, draw: () => { c.dim = brightAt(c); drawStill(ctx, c); } });
// Schein ums Glas, gleich nach der Figur gemalt (gehoert zu ihr, also auch von Waenden davor verdeckt)
function drawLens({ beam: { lens } }) {
  const g = ctx.createRadialGradient(lens.x, lens.y, 0, lens.x, lens.y, 9 * S);
  g.addColorStop(0, LIGHT(0.55)); g.addColorStop(1, LIGHT(0));
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g;
  ctx.fillRect(lens.x - 9 * S, lens.y - 9 * S, 18 * S, 18 * S); ctx.restore();
}
const reveal = (x, y) => { const k = `${x},${y}`; if (!room.explored.has(k)) { room.explored.add(k); fresh.push([x, y]); } };
hooks.near = (x, y, r) => company.staff.some(e => e.room === room && Math.hypot(e.x - x, e.y - y) < r);   // Lampenmann (office.js '°'): Moebel-animate laeuft nur im gezeigten Teil
function drawFog(list, V, sight = SIGHT) {
  for (const e of list) for (let y = Math.floor(e.y - sight); y <= e.y + sight; y++) for (let x = Math.floor(e.x - sight); x <= e.x + sight; x++)
    if (Math.hypot(x + 0.5 - e.x, y + 0.5 - e.y) < sight) reveal(x, y);
  list.forEach(e => e.lamp && !e.lampOff && castBeam(e));   // lampOff: Taste 2 schaltet die Lampe in der Hand aus
  const explored = room.explored;
  if (room !== fogRoom || explored.size !== fogSize + fresh.length) {   // anderer Teil oder von aussen veraendert (Laden, Cheat): alles neu
    fogRoom = room;
    fctx.globalCompositeOperation = 'source-over';
    fctx.fillStyle = UNKNOWN;
    fctx.fillRect(0, 0, VIEW_W, VIEW_H);
    fresh = [...explored].map(k => k.split(',').map(Number));
  }
  if (fresh.length) cutFog(fresh);
  fogSize = explored.size; fresh = [];
  ctx.drawImage(fog, V.x, V.y, V.w, V.h, V.x, V.y, V.w, V.h);
}
// Rover-Cam: nur was er gerade sieht – die Maske wird bei jeder Bewegung leer neu aufgebaut, nichts bleibt gemerkt
let fogAt = null;
function roverFog(V) {
  const r = ctl.rover;
  if (!fogAt || Math.hypot(r.x - fogAt.x, r.y - fogAt.y) > 0.05) { fogAt = { x: r.x, y: r.y }; room.explored = new Set(); fogSize = -1; }
  drawFog([r], V, ROVER_SIGHT);
}
const tileObjects = new WeakMap();   // Raum -> "x,y" -> Objekte auf der Kachel
function cutFog(tiles) {
  const P = toScreen;
  if (!tileObjects.has(room)) {
    const m = new Map();
    for (const o of room.objects) { const k = `${Math.floor(o.x)},${Math.floor(o.y)}`; m.set(k, [...(m.get(k) ?? []), o]); }
    tileObjects.set(room, m);
  }
  const poly = pts => { fctx.moveTo(pts[0].x, pts[0].y); for (const p of pts.slice(1)) fctx.lineTo(p.x, p.y); fctx.closePath(); };
  fctx.globalCompositeOperation = 'destination-out';
  // Boden: alle Rauten gleich gedreht, ein Pfad reicht. Um ~1 Pixel (e) groesser, sonst bleiben zwischen
  // Stuecken aus verschiedenen Bildern feine Naehte von den weichen Pfadkanten stehen.
  const e = 0.05;
  fctx.beginPath();
  for (const [x, y] of tiles) if (!'#GVXKA '.includes(room.at(x, y))) poly([P(x - e, y - e, 0), P(x + 1 + e, y - e, 0), P(x + 1 + e, y + 1 + e, 0), P(x - e, y + 1 + e, 0)]);
  fctx.fill();
  // Objekte einzeln fuellen: ihre Seiten sind andersherum gedreht und wuerden sich mit Nachbarn aufheben.
  // Unbekanntes wird gar nicht gezeichnet (drawWorld), sein Platz bleibt dunkel wie Boden
  for (const [tx, ty] of tiles) for (const o of tileObjects.get(room).get(`${tx},${ty}`) ?? []) {
    const { x, y, w, d } = o, h = o.wall ? (o.rim ? CUT_H : WALL_H) : o.h;
    fctx.beginPath();
    poly([P(x, y, h), P(x + w, y, h), P(x + w, y + d, h), P(x, y + d, h)]);
    poly([P(x, y + d, 0), P(x + w, y + d, 0), P(x + w, y + d, h), P(x, y + d, h)]);
    poly([P(x + w, y, 0), P(x + w, y + d, 0), P(x + w, y + d, h), P(x + w, y, h)]);
    fctx.fill();
  }
}

// Ankunft an der Treppenhaustuer (sonst am Startpunkt des Levels)
function arrival(r = room) {
  const tiles = r.spots.filter(s => s.ch === 'E').map(s => ({ x: s.x + 1, y: s.y })).filter(t => walkable(r, t.x, t.y));
  const t = tiles[Math.floor(Math.random() * tiles.length)];
  return t ? { x: t.x + 0.3 + Math.random() * 0.4, y: t.y + 0.3 + Math.random() * 0.4 } : { ...r.spawn };
}
// Person uebers Treppenhaus auf die andere Etage schicken
company.sendToFloor = e => {
  if (company.rooms.length < 2) return company.notify('Es gibt nur eine Etage.', 'warn');
  const to = company.rooms.indexOf(e.room) ^ 1;
  e.drop(); e.next = null;
  e.order = () => e.use('E', `Nimmt die Treppe zu Etage ${to + 1}`, 1, null, () => {
    const r = company.rooms[to], p = arrival(r);
    e.room = r; e.x = p.x; e.y = p.y;
    if (ui.selected === e) select(null);
  });
};
// person: Name/Personal-Nr. aus der Bewerbung (sonst zufaellig)
function hire(role, { free = false, person } = {}) {
  if (!free && company.money < HIRE_COST) return company.notify('Zu wenig Geld zum Einstellen.', 'bad');
  if (!free) company.money -= HIRE_COST;
  const p = arrival(), e = new Employee(p.x, p.y, room, role, person);
  company.staff.push(e);
  if (!free) company.notify(`${e.name} (${role}) fängt heute an.`, 'good');
  return e;
}
company.hire = (role, person) => hire(role, { person });
// Tod: Person verschwindet aus dem Personal, liegt als Leiche in einer Blutlache, bis der Hausmeister sie wegzieht
company.die = (e, why) => {
  leaveCart(e);   // im Golfcart: faellt daneben heraus
  company.propCmd(e, 'hinlegen');   // getragenes Klappmoebel faellt hin
  e.drop();
  company.staff.splice(company.staff.indexOf(e), 1);
  if (ui.selected === e) select(null);
  const f = company.rooms.indexOf(e.room), g = guests.find(g => g.e === e);
  sfx.knock();
  mkDoc('death', { name: e.name, role: e.role, pnr: e.pnr }, why, g ? 'Backrooms' : 'Institut');   // Todesbericht auf den Schreibtisch
  // Leiche: liegt als Figur in einer Blutlache. Buero: f = Etage. Backrooms: part = Teil, f = null – dort kommt kein Hausmeister hin.
  const body = { x: e.x, y: e.y, name: e.name, outfit: e.outfit, suited: e.suited, suit: e.suited ? e.hazmat() : e.suit, flip: Math.random() < 0.5 };
  const pool = { x: e.x, y: e.y, kind: 'blut', big: true };   // grosse Lache: bleibt, auch wenn die Leiche weggezogen wird
  if (g) {
    guests.splice(guests.indexOf(g), 1);
    company.corpses.push({ ...body, f: null, part: e.room.name });
    company.dirt.push({ ...pool, f: null, part: e.room.name });
    if (!guests.length && company.inBackrooms) noSignal(3000);   // keiner mehr drueben: Bild bricht ab, dann Buero
    refocus();
    return company.notify(`${e.name} ist in den Backrooms ${why}. Die Leiche bleibt dort liegen.`, 'bad');
  }
  company.corpses.push({ ...body, f });
  company.dirt.push({ ...pool, f });
  company.notify(`${e.name} ist ${why}. Ein Hausmeister muss die Leiche in den Müllraum bringen.`, 'bad');
};
for (const r of ['verwaltung', 'techniker', 'hausmeister']) hire(r, { free: true });   // Startbesetzung; Forscher und Erkunder stellt man selbst ein

// ---------- Anomalien: nachts veraendert sich die Firma ----------
company.anomaly = () => {
  const f = Math.floor(Math.random() * defs.length), d = defs[f], cells = [];
  d.map.forEach((r, y) => [...r].forEach((ch, x) => cells.push({ ch, x, y })));
  const pickOf = a => a[Math.floor(Math.random() * a.length)];
  const doors = cells.filter(c => c.ch === 'D'), things = cells.filter(c => FURN[c.ch]);
  const empty = cells.filter(c => c.ch === '.' && c.x > 0 && c.y > 0 && c.x < d.map[0].length - 1 && c.y < d.map.length - 1);
  const kind = pickOf(['door', 'move', 'move', 'double']);
  if (kind === 'door' && doors.length) {
    const c = pickOf(doors);
    place(d, c.x, c.y, '#');
    company.notify(`Auf Etage ${f + 1} ist über Nacht eine Tür verschwunden. Dort ist jetzt Wand.`, 'bad');
  } else if (kind !== 'double' && things.length && empty.length) {
    const a = pickOf(things), b = pickOf(empty);
    place(d, b.x, b.y, a.ch); place(d, a.x, a.y, '.');
    company.notify(`${FURN[a.ch]} auf Etage ${f + 1} steht heute morgen woanders.`, 'warn');
  } else {
    const o = pickOf(company.staff);   // Doppelgaenger: gleicher Name, andere Personal-Nr.
    if (!o) return;
    const e = hire(o.role, { free: true, person: { ...randomPerson(), name: o.name, realName: o.realName, strange: true } });
    company.notify(`Heute morgen sind es ${company.staff.length} Angestellte. Waren es gestern nicht ${company.staff.length - 1}?`, 'warn');
    return e;
  }
  rebuild(f);
};

// ---------- Speichern / Laden (localStorage) ----------
// Wer in den Backrooms ist, steht beim Laden wieder an seinem Platz im Buero.
// Mehrere Speicherplaetze (Slots); company.slot = der Slot des laufenden Spiels (Autosave zum Tagesbeginn landet dort)
export const SLOTS = 3;
const slotKey = n => `backrooms-institut-${n}`;
const readSlot = n => { try { return JSON.parse(localStorage.getItem(slotKey(n)) ?? 'null'); } catch { return null; } };
{ // alter Einzel-Spielstand (vor den Slots) wandert in Slot 1
  const old = localStorage.getItem('backrooms-institut');
  if (old && !localStorage.getItem(slotKey(1))) localStorage.setItem(slotKey(1), old);
  localStorage.removeItem('backrooms-institut');
}
const isOld = s => !s.mods || s.mods.flat().some(m => !ROOMS[m.type]);   // z.B. noch mit Aufzug gebaut
company.slot = 1;
// Kurzinfo fuers Menue; null = leer
company.slotInfo = n => {
  const s = readSlot(n);
  return s && { day: s.company.day, money: Math.round(s.company.money), staff: s.staff.length, rooms: s.mods?.flat().length ?? 0, at: s.savedAt, old: isOld(s) };
};
const KEEP = ['money', 'xp', 'supplies', 'upkeep', 'skills', 'day', 'time', 'today', 'stats', 'broken', 'corpses', 'dirt', 'nextBreak', 'nextOutage', 'breaks', 'nextCrisis', 'brSeed', 'tape', 'props', 'cartLoad', 'pcStocked', 'plankStocked', 'powerStocked', 'outpostStocked', 'fuelStocked', 'ladderStocked', 'cables', 'order', 'story', 'seenParts', 'bodiesPlaced', 'lightsOut', 'gear', 'binsFull', 'checked', 'portions', 'brCarts', 'homeCart', 'sites'];
company.save = (n = company.slot, quiet = false) => {   // quiet: Autosave ohne Meldung
  const staff = company.staff.map(e => {
    const g = guests.find(g => g.e === e);   // in den Backrooms: Platz im Buero speichern
    return { role: e.role, name: e.name, realName: e.realName, pnr: e.pnr, strange: e.strange, needs: e.needs, trait: e.trait, xp: e.xp, hurt: e.hurt, jobs: e.jobs, prop: e.prop,
      ...(g ? { f: company.rooms.indexOf(g.room), x: g.x, y: g.y } : { f: company.rooms.indexOf(e.room), x: e.x, y: e.y }) };
  });
  for (const c of carts) if (c.rec) Object.assign(c.rec, { part: c.room.name, x: c.x, y: c.y, angle: c.angle });   // Golfcarts drueben: wo sie gerade stehen
  localStorage.setItem(slotKey(n), JSON.stringify({ savedAt: Date.now(), maps: defs.map(d => d.map), mods: defs.map(d => d.mods), company: Object.fromEntries(KEEP.map(k => [k, company[k]])), staff, inbox: company.inbox.map(d => d.keep).filter(Boolean) }));
  company.slot = n;
  if (!quiet) company.notify(`Gespeichert in Slot ${n}.`, 'good');
};
if (TEST) company.save = () => company.notify('Testkarte: hier wird nicht gespeichert.', 'warn');   // Spielstaende nicht mit Testkarten ueberschreiben
// Bisher nur zu Tagesbeginn gespeichert: Neuladen/Schliessen verlor alles seit dem Morgen (z. B. Aufwertungen). Jetzt auch beim Verlassen der Seite.
addEventListener('pagehide', () => { if (ui.started && !TEST) company.save(company.slot, true); });
setInterval(() => { if (ui.started && !TEST && !company.over) company.save(company.slot, true); }, 20000);   // zusaetzlich alle 20 s: nichts geht mehr verloren
company.deleteSlot = n => {   // Nachfrage macht das Menue (ui.js)
  localStorage.removeItem(slotKey(n));
};
// Neues Spiel in Slot n: Seite neu laden = frischer Tag 1 (laeuft schon ein Spiel, geht dessen ungespeicherter Fortschritt verloren)
company.newGame = n => { sessionStorage.setItem('newSlot', n); location.reload(); };
company.reset = () => company.newGame(company.slot);
company.load = (n = company.slot) => {
  const s = readSlot(n);
  if (!s) return company.notify(`Slot ${n} ist leer.`, 'warn');
  if (isOld(s)) return company.notify('Alter Spielstand (vor dem Portalraum) – bitte neu anfangen.', 'warn');
  guests.length = 0;
  company.setBackrooms(false);
  defs.length = 0;
  s.mods.forEach((mods, i) => defs.push({ ...newDef(mods), map: s.maps[i] }));   // gespeichertes Raster behaelt naechtliche Veraenderungen
  company.rooms = [];
  company.staff = [];
  defs.forEach((_, i) => rebuild(i));
  setFloor(0);
  Object.assign(company, { xp: 0, skills: {}, corpses: [], dirt: [], brSeed: undefined, tape: {}, props: undefined, cartLoad: [], pcStocked: undefined, plankStocked: undefined, powerStocked: undefined, outpostStocked: undefined, fuelStocked: undefined, ladderStocked: undefined, cables: [], order: undefined, story: 0, seenParts: [], bodiesPlaced: [], lightsOut: [], brCarts: [], homeCart: false, sites: [], gear: { ...START_GEAR } }, s.company, { paused: false, over: false });   // alte Spielstaende ohne Leichen/Dreck/Backrooms
  company.gear.handkamera ??= START_GEAR.handkamera;   // Spielstaende von vor der Handkamera
  company.gear.golfcart ??= 1;   // Spielstaende von vor dem Kaufen: ihr Golfcart steht im Vorrat
  ctl = null; carts.length = 0; parts.clear(); backrooms = null; fogSize = -1; built = null;   // Backrooms dieses Spielstands: loadWorld baut sie neu
  company.staff = s.staff.map(d => { const e = new Employee(d.x, d.y, company.rooms[d.f ?? 0] ?? room, d.role, d); Object.assign(e.needs, d.needs); e.prop = d.prop ?? null; return e; });
  stockProps(); syncProps();
  company.slot = n;
  company.inbox.length = 0; reopenInbox(s.inbox);
  company.notify(`Slot ${n} geladen (Tag ${company.day}).`, 'good');
  return true;
};

const cam = { ...toScreen(room.spawn.x, room.spawn.y, 20) };
initInput();
initUI();
// "Neues Spiel" hat neu geladen: direkt im gewaehlten Slot losspielen statt ins Hauptmenue
const freshSlot = sessionStorage.getItem('newSlot');
if (freshSlot) { sessionStorage.removeItem('newSlot'); company.slot = +freshSlot; startGame(); }

// ---------- Maus: Bildschirm -> Welt ----------
let hover = null, mouseP = null;   // Kachel und Weltpunkt unter der Maus
function toWorldPx(ev) {
  const z = ZOOMS[zoomIndex] * devicePixelRatio;
  return { x: (ev.clientX * devicePixelRatio - Math.round(view.width / 2 - cam.x * z)) / z, y: (ev.clientY * devicePixelRatio - Math.round(view.height / 2 - cam.y * z)) / z };
}
const tileAt = p => { const w = toWorld(p.x, p.y); return { x: Math.floor(w.x), y: Math.floor(w.y) }; };
// Figur unter dem Mauszeiger (Sprite steht ueber den Fuessen); die vorderste gewinnt
function personAt(p) {
  let best = null;
  for (const e of company.staff) {
    if (e.room !== room) continue;
    const f = toScreen(e.x, e.y);
    if (Math.abs(p.x - f.x) < 12 && p.y < f.y + 6 && p.y > f.y - 78 && (!best || e.x + e.y > best.x + best.y)) best = e;
  }
  return best;
}

// Portal-Moebel unter einer Kachel (9 x 3 Kacheln) oder die Schwelle davor
const portalAt = t => room.at(t.x, t.y) === 'P' || room.spots.some(s => s.ch === 'O' && t.x >= s.x && t.x < s.x + 9 && t.y >= s.y && t.y < s.y + 3);
// Backrooms: Pixel p auf der Vorderseite des Portal-Eingangs (3 Kacheln breit, 58 hoch, wie office.js T), nicht die Schwelle davor
// Liegt Pixel p auf der senkrechten Flaeche von Bodenpunkt a bis b, h hoch?
function faceHit(p, ax, ay, bx, by, h) {
  const a = toScreen(ax, ay), b = toScreen(bx, by), u = (p.x - a.x) / (b.x - a.x);
  const base = a.y + u * (b.y - a.y), top = base - (a.y - toScreen(ax, ay, h).y);
  return u >= 0 && u <= 1 && p.y <= base && p.y >= top;
}
const exitAt = p => room.spots.some(s => s.ch === 'T' && faceHit(p, s.x, s.y + 0.35, s.x + 3, s.y + 0.35, 58));
// Ausgang (A) unter Pixel p / Kachel t: die Wandzelle selbst oder ihre bemalte Seite (zur Bodenkachel davor, wie office.js DECO)
const passageAt = (p, t) => room.exits?.find(x => (x.x === t.x && x.y === t.y)
  || (x.front.y === x.y + 1 && faceHit(p, x.x, x.y + 1, x.x + 1, x.y + 1, 46))
  || (x.front.x === x.x + 1 && faceHit(p, x.x + 1, x.y, x.x + 1, x.y + 1, 46)));
const brokenAt = t => room.spots.find(s => s.x === t.x && s.y === t.y && company.broken.includes(key(s)));
const knocking = () => company.knock > 0;
// Hover-Tipp fuers Spielfeld: Person, Portal, Moebel oder Raum unter der Maus (ui.js zeigt view.dataset.tip an)
function worldTip(p, t) {
  if (ui.build || ui.menu) return '';
  const e = personAt(p);
  if (e) return `${e.name} · ${ROLES[e.role].name} · ${e.status}`;
  if (orderArrow && Math.hypot(p.x - orderArrow.x, p.y - orderArrow.y) < 22) return 'Forschungsauftrag – klicken, um hinzuschauen.';
  if (company.inBackrooms && exitAt(p)) return 'Portal-Eingang – Klicken: Erkunder geht hin, klopft und geht zurück ins Institut.';
  const job = jobAt(p, t);
  if (job) return `Forschungsauftrag: ${FIELD[job.kind].name} – Klicken: Erkunder geht hin und erledigt ihn.`;
  const hit = propHit(p, t), plan = hit?.kind === 'wand' && hit;
  if (plan) return plan.up ? ((plan.hp ?? 1) < 1 ? `Bretterwand – beschädigt (${Math.round(plan.hp * 100)} %). Mit Planken in der Hand: Klicken = flicken.` : 'Bretterwand – hier kommt niemand durch. Riecht das Wesen Menschen dahinter, schlägt es sie mit der Zeit kaputt.') : `Bauplan Bretterwand: ${plan.have ?? 0}/${WALL_NEED} Planken. Erkunder mit Planken in der Hand: Klicken = einbauen (Hämmern ist laut!).`;
  if (hit?.kind === 'paket') return `Paket: ${SHOP[hit.order]?.text ?? '?'}. Klicken = auspacken.`;
  const dev = company.inBackrooms && DEVICES.includes(hit?.kind) && hit.up && hit;
  if (dev) return `${PROPS[dev.kind]} – ${powered(dev) ? 'hat Strom' : 'kein Strom'}. ${{ generator: `Tank ${Math.round((dev.fuel ?? 1) * 100)} %. Liefert Strom über Kabel, brummt aber und lockt das Wesen an. Mit einem Benzinkanister in der Hand: Klicken = auftanken.`, strahler: `${dev.off ? 'Ausgeschaltet' : 'Eingeschaltet'} – leuchtet mit Strom weit in seine Richtung, verbraucht dann aber Sprit. Klicken = ein-/ausschalten.`, radio: `Funk: ${linked(dev) ? 'verbunden' : 'kein Signal'}. Macht den Ort zum Außenposten, wenn alles da ist. Klicken = prüfen, was noch fehlt.`, lader: 'Lädt mit Strom den Rover-Akku, wenn der Rover daneben steht.', pc: 'Braucht in den Backrooms Strom.' }[dev.kind]} Mit der Kabelrolle in der Hand: Klicken = Kabel verlegen.`;
  if (company.inBackrooms && hit?.kind === 'funkturm' && hit.up) return `Funkturm – ${linked(hit) ? 'mit dem Portal verbunden' : 'keine Verbindung zum Portal'}. Reicht ${SIGNAL_R} Felder weit: bis zum Portal oder zum nächsten Funkturm, und gibt dem Radio Netz.`;
  const pass = company.inBackrooms && passageAt(p, t);
  if (pass) return 'Ausgang – Klicken: Erkunder geht hindurch in den nächsten Teil der Backrooms.';   // ohne Zielnamen (Nutzer): man weiss nicht, wohin es geht
  if (!company.inBackrooms && portalAt(t)) return `Portal (${company.portalOpen ? 'offen' : 'zu'}) – Klicken: ${company.portalOpen ? 'schließen' : 'öffnen'}. ${knocking() ? 'Es klopft! Nicht öffnen – da draußen ist niemand von uns.' : 'Offen: kalte Luft macht alle unruhig und lockt ab Tag 3 Wesen an.'}`;
  if (brokenAt(t)) return `${brokenAt(t).ch === 'e' ? 'Stromausfall!' : 'Kaputt und gesperrt.'} Wer „Reparieren“ in den Prioritäten hat, kommt von selbst – Klicken schickt sofort den nächsten.`;
  const ch = room.at(t.x, t.y);
  if (ch === 'E') return 'Treppenhaus: Hier kommen neue Leute an, und hier geht es zur zweiten Etage.';
  if (FURN[ch]) {   // Vorraete im Automaten/Spender bzw. vom Techniker geprueft
    const s = room.spots.find(o => o.x === t.x && o.y === t.y), left = s && company.checked?.[key(s)] - (company.day * DAY_LEN + company.time);
    const extra = !s ? '' : 'aw'.includes(ch) ? ` Noch ${portions(s)}/${PORTIONS} Portionen${portions(s) ? '' : ' – leer! Der Hausmeister füllt auf.'}` : 'dmqe'.includes(ch) && left > 0 ? ` Vom Techniker geprüft: ${Math.ceil(left)} s sicher.` : '';
    return furnitureTip(ch) + extra;
  }
  const z = room.zone(t.x, t.y), r = z && ROOMS[z.type];
  const bonus = Math.round((roomMul(z) - 1) * 100);
  return r ? `${r.name}${z.level > 1 ? ` (Stufe ${z.level})` : ''}${z.group > 1 ? ` · ${z.group} Plätze zusammengelegt` : ''}${bonus ? ` · Arbeit +${bonus} %` : ''}${r.desc ? `: ${r.desc}` : ''}` : '';
}
view.addEventListener('mousemove', ev => { const p = mouseP = toWorldPx(ev); hover = tileAt(p); view.dataset.tip = worldTip(p, hover); });
view.addEventListener('click', ev => {
  const p = toWorldPx(ev), t = tileAt(p);
  if (ui.build) return tryBuild(t);
  if (ui.plan) return togglePlan(t);
  if (camView) return;   // Kamera-Ansicht: nur schauen
  if (orderArrow && Math.hypot(p.x - orderArrow.x, p.y - orderArrow.y) < 22) return Object.assign(cam, orderArrow.to);   // Pfeil zum Auftrag: hinschauen
  if (ctl) { if (!driveRover(ctl.rover, t.x, t.y)) company.notify('Dort kommt der Rover nicht hin.', 'warn'); return; }   // Konsole: Klick faehrt den Rover
  const person = personAt(p);
  const rider = person?.cart && ui.selected && ui.selected !== person && !ui.selected.cart;   // Klick auf jemanden im Cart = aufs Cart (einsteigen)
  if (person && !rider) return ev.shiftKey ? toggleSelect(person) : select(person);   // Shift-Klick: zur Auswahl dazu / wieder raus
  if (ui.selected?.held) return;   // vom Bacteria gepackt: nicht mehr steuerbar
  if (!company.inBackrooms && portalAt(t)) { company.portalOpen = !company.portalOpen; sfx.portal(); return; }   // Portal: selbst oeffnen und schliessen
  const box = propHit(p, t);
  if (box?.kind === 'paket') return openBox(box);   // Bestellung: ein Klick packt aus, ohne dass jemand hingehen muss
  const crew = ui.group.filter(o => o.room === room && !o.held && company.staff.includes(o));   // alle Gewaehlten auf dieser Ebene
  const movers = crew.length ? crew : [actor()].filter(Boolean);
  movers.forEach(cancelHome);
  // Golfcart hat kein Klick-Menue mehr: Rechtsklick = auf-/abladen, F = ein-/aussteigen
  if (company.inBackrooms && exitAt(p)) return movers.forEach(o => { if (o.cart?.driver) return cartToExit(o.cart); leaveCart(o); sendToExit(o); });   // im Cart mit Fahrer: alle fahren hin
  const pass = company.inBackrooms && passageAt(p, t);
  if (pass) return movers.forEach(o => { leaveCart(o); sendToPassage(o, pass); });
  const broken = brokenAt(t);
  if (broken) return sendRepair(broken);
  if (!crew.length) return;
  const spot = room.spots.find(s => s.x === t.x && s.y === t.y);
  const job = jobAt(p, t);   // Forschungsauftrag (fieldtasks.js): Ort ist bekannt, auch im Dunst – hingehen und erledigen
  if ((job || spot) && crew[0].prop) return company.notify(`${crew[0].name} trägt ${PROPS[crew[0].prop]} – erst absetzen (Rechtsklick).`, 'warn');   // tragen = keine Arbeit
  if (job) return workJob(crew[0], job);
  if (company.inBackrooms && !room.explored.has(`${t.x},${t.y}`)) return company.notify('Dort wart ihr noch nicht – erst erkunden.', 'warn');
  const prop = propHit(p, t);
  const opts = prop ? propOpts(crew[0], prop) : [];   // Klick aufs Moebel (vor der Begehbar-Pruefung: aufgestellte sind fest)
  if (opts.length) return choose(ev, opts, true);
  if (!spot && !walkable(room, t.x, t.y)) return company.notify('Dort kann niemand hin.', 'warn');
  // Moebel nimmt nur der Erste; alle anderen bekommen je ein eigenes freies Feld daneben, nie dasselbe
  const walk = () => {
    const taken = [t], free = (a, b) => !taken.some(q => q.x === a && q.y === b) && (!company.inBackrooms || room.explored.has(`${a},${b}`));
    crew.forEach((e, i) => {
      const to = i ? freeTileNear(room, t.x, t.y, crew, free) ?? t : t;
      taken.push(to);
      command(e, to, i ? null : spot, ev.shiftKey);   // Shift-Klick auf den Boden: hinsprinten
    });
  };
  walk();   // freier Boden: hinlaufen (Shift = sprinten), auch mit Moebel in der Hand – Absetzen per Rechtsklick
});
// Rechtsklick: Moebel aufheben bzw. das getragene absetzen (aufs Golfcart, auf den Klapptisch oder auf den Boden); sonst wie bisher abbrechen
view.addEventListener('contextmenu', ev => {
  ev.preventDefault();
  if (ui.plan) return void removePlan(tileAt(toWorldPx(ev)));   // Bauplan-Modus: Rechtsklick entfernt einen Bauplan
  if (ui.build || camView || ctl) return setBuild(null);
  const p = toWorldPx(ev), t = tileAt(p), e = ui.group.find(o => o.room === room && !o.held && company.staff.includes(o));
  if (!e || e.task?.seat) { setBuild(null); return select(null); }
  if (company.inBackrooms && !room.explored.has(`${t.x},${t.y}`)) return company.notify('Dort wart ihr noch nicht – erst erkunden.', 'warn');
  const prop = propHit(p, t), cart = cartAt(t), k = e.prop;
  const at = q => ({ x: Math.floor(q.x), y: Math.floor(q.y) });
  if (k) {
    if (cart && !cart.enter) return goThen(e, at(cart), () => company.propCmd(e, 'aufladen'));
    const use = prop && propOpts(e, prop).find(o => o[2]);   // aufs Ziel: Getragenes benutzen (tanken, Kabel, Planken, PC auf den Tisch)
    if (use) return use[1]();
    if (!walkable(room, t.x, t.y) || prop) return company.notify(`Dort kann ${PROPS[k]} nicht hin.`, 'warn');
    return goThen(e, t, () => company.propCmd(e, putMode(k, ev.shiftKey), null, t));
  }
  if (prop && !['wand', 'paket', 'plan'].includes(prop.kind)) {
    if (handsFull(e)) return company.notify(`${e.name} hat die Hände voll.`, 'warn');
    return goThen(e, at(prop), () => { if (company.props.includes(prop)) company.propCmd(e, 'aufheben', prop); });
  }
  if (cart && !cart.enter && cart.load.length && !handsFull(e)) return goThen(e, at(cart), () => company.propCmd(e, 'abladen'));
  setBuild(null); select(null);
});
// Absetzen: Klappmoebel zusammengeklappt, mit Shift aufgestellt; Geraete stehen immer, Planken/Kabel/Kanister/PC liegen
const putMode = (k, up) => k === 'boden' ? 'aufstellen' : LAY.includes(k) || ON_TABLE.includes(k) ? 'hinlegen' : STANDS.includes(k) || up ? 'aufstellen' : 'hinlegen';
// gewaehlte Person (erste der Auswahl auf dieser Ebene)
const chosen = () => ui.group.find(o => o.room === room && !o.held && company.staff.includes(o));
// E: mit dem Gegenstand unter der Maus interagieren (daneben stehen, Haende frei): hinsetzen, am PC arbeiten, Kiste, Kabel abziehen
function useKey() {
  const e = chosen(), p = mouseP && hover && propHit(mouseP, hover);
  if (!e || !p || p.kind === 'wand' || p.kind === 'paket') return;
  if (e.prop) return company.notify(`${e.name} trägt ${PROPS[e.prop]} – erst absetzen.`, 'warn');
  if (!nearTo(e, p.x, p.y)) return company.notify(`${e.name} muss erst neben ${PROPS[p.kind]} stehen.`, 'warn');
  propOpts(e, p).find(o => !o[2])?.[1]();
}
// Q: Getragenes vor die Fuesse fallen lassen (beim Kabelverlegen erst das Kabel)
function dropKey() {
  const e = chosen();
  if (!e) return;
  if (e.cable) { e.cable = null; return company.notify('Kabel fallen gelassen.'); }
  if (e.prop) company.propCmd(e, putMode(e.prop, false));
}
// 1: das eine Koffer-Teil (Antrag) ausruesten bzw. zurueck in den Koffer; 2: es benutzen (Lampe an/aus, Abroller aufstellen/Band, Rover absetzen)
function gearKey(use) {
  const e = chosen(), k = e?.kit?.find(x => x !== 'cart');
  if (!e?.exploring || !e.hasCase || !k) return;
  const busy = () => handsFull(e) && company.notify(`${e.name} hat die Hände voll.`, 'warn');
  if (k === 'lampe') {
    if (use) { if (!e.lamp) return; if (e.lampOff && (e.lampBat ?? 100) <= 0) return company.notify('Taschenlampen-Akku leer – an der Ladestation aufladen.', 'warn'); e.lampOff = !e.lampOff; e.beam = null; return; }
    if (e.lamp) e.lamp = false; else if (!busy()) Object.assign(e, { lamp: true, lampOff: true });   // kommt aus, 2 schaltet ein
  } else if (k === 'tape') {
    if (use) return company.tapeCmd(e, e.tape === 'hand' ? 'aufstellen' : e.tapeEnd ? 'loslassen' : 'anheben');
    if (e.tape === 'hand') company.tapeCmd(e, 'ablegen'); else if (e.tapeLen != null && !busy()) company.tapeCmd(e, 'ausruesten');
  } else if (k === 'rover') {
    if (use) { if (e.rover === 'hand') company.roverCmd(e, 'absetzen'); return; }
    if (e.rover === 'hand') company.roverCmd(e, 'einpacken');
    else if (!e.rover && !busy()) company.roverCmd(e, 'ausruesten');
    else if (e.rover?.room === e.room && nearTo(e, e.rover.x, e.rover.y) && !busy()) company.roverCmd(e, 'aufheben');
  } else if (k === 'handkamera') {   // Aufnehmen ist Taste 3 (camPress/camRelease)
    if (use) return;
    if (e.handcam) { e.handcam = false; if (rec?.e === e) camRelease(); }
    else if (!busy()) { e.handcam = true; company.notify('Handkamera in der Hand: 2 = Foto, 3 = Video starten / stoppen.'); }
  } else if (!use) {   // Tripod-Kamera / Kabelrolle: aus dem Koffer in die Hand und zurueck (Aufstellen/Verlegen wie bei Moebeln)
    const out = k === 'kamera' ? 'camOut' : 'kabelOut';
    if (e.prop === k) { e.prop = null; e.cable = null; e[out] = false; }
    else if (!e[out] && !busy()) { e.prop = k; e[out] = true; }
  }
}
// ---------- Handkamera: 2 = Foto, 3 = Video starten / stoppen. Aufgenommen wird das Spielbild um die Person
// (ohne Marker und Beschriftungen) in e.shots; nach der Expedition liegen die Aufnahmen auf dem Schreibtisch (footage.js).
// Weitwinkel; ist eine Lebensform auf dem Bildschirm oder nah, zoomt der Ausschnitt heraus, bis sie mit drauf ist.
// Gespeichert wird klein und mit Camcorder-Look (camLook) – spart Speicher und passt zur alten Technik. ----------
const BASE_W = 400, BASE_H = 300, MAX_W = 1000, NEAR_PX = 500, PAD = 70;   // Ausschnitt in Welt-Pixeln (4:3)
const PHOTO = [240, 180], FRAME = [160, 120], VID_STEP = 250;   // Video: 4 Bilder/s
// Akku (e.camBat %) und Speicher (e.camMem in Sekunden) gelten fuer eine Expedition; danach neu (staff.js finishOnce). Ladestation laedt den Akku.
const MEM_MAX = 45, MEM_PHOTO = 3, BAT_PHOTO = 3, BAT_SEC = 2;   // Foto belegt 3 s Speicher; Video kostet 2 % Akku pro Sekunde
const camLeft = e => Math.min(MEM_MAX - (e.camMem ?? 0), (e.camBat ?? 100) / BAT_SEC);   // so viele Sekunden Video gehen noch
company.camInfo = e => `Akku ${Math.ceil(e.camBat ?? 100)} % · Speicher ${Math.floor(e.camMem ?? 0)}/${MEM_MAX} s`;
function camEmpty(e, bat, mem) {   // true + Meldung, wenn Akku oder Speicher fuer die naechste Aufnahme nicht reichen
  if ((e.camBat ?? 100) < bat) return company.notify('Handkamera: Akku leer – an einer Ladestation aufladen.', 'warn'), true;
  if ((e.camMem ?? 0) + mem > MEM_MAX) return company.notify('Handkamera: Speicher voll – nach der Expedition wieder leer.', 'warn'), true;
  return false;
}
let snap = null, rec = null, flashT = 0;   // snap = { e, R, size, video, done(bild, lebensform) } fuers naechste Bild; rec = Taste 3 gedrueckt
const inRect = (p, R) => p.x > R.x && p.x < R.x + R.w && p.y > R.y && p.y < R.y + R.h;
// Lebensform zaehlt fuer die Kamera, wenn der Spieler sie gerade auf dem Bildschirm sieht (V) – oder sie nah und in Sichtlinie ist
function lifeSeen(e, m, V) {
  if (m.room !== e.room || !room.explored?.has(`${Math.floor(m.x)},${Math.floor(m.y)}`)) return false;
  const p = toScreen(m.x, m.y, 20), c = toScreen(e.x, e.y, 20);
  return inRect(p, V) || (Math.hypot(p.x - c.x, p.y - c.y) < NEAR_PX && los(m, e));
}
// wichtig fuer die Kamera: alle Entities (Lebensformen, Moebel-Krabbe, Kapitaen, Still Life) und die ueberwachsene Leiche (liegend, sitzend oder geschleppt)
const finds = () => [...monsters, ...crabs, ...captains, ...stills,
  ...(company.props ?? []).filter(p => p.kind === 'moosleiche' && p.at === `br:${room.name}`).map(p => ({ x: p.x, y: p.y, room })),
  ...company.staff.filter(o => o.prop === 'moosleiche').map(o => ({ x: o.x, y: o.y, room: o.room }))];
function shotRect(e, V) {   // V = was der Spieler gerade sieht
  const c = toScreen(e.x, e.y, 20);
  const bw = e.shotW ?? BASE_W, bh = bw * 3 / 4;   // shotW: Ueberwachungskamera (camShot) nimmt mehr auf
  let x0 = c.x - bw / 2, y0 = c.y - bh / 2, x1 = c.x + bw / 2, y1 = c.y + bh / 2;
  for (const m of finds()) {
    if (!lifeSeen(e, m, V)) continue;
    const p = toScreen(m.x, m.y, 20);
    x0 = Math.min(x0, p.x - PAD); x1 = Math.max(x1, p.x + PAD); y0 = Math.min(y0, p.y - PAD * 1.5); y1 = Math.max(y1, p.y + PAD / 2);
  }
  const max = Math.max(MAX_W, V.w, V.h * 4 / 3);   // nie enger als der Bildschirm: was man sieht, passt drauf
  let w = Math.min(max, Math.max(x1 - x0, (y1 - y0) * 4 / 3)), h = w * 3 / 4;   // 4:3
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  return { x: Math.round(mx - w / 2), y: Math.round(my - h / 2), w: Math.round(w), h: Math.round(h) };
}
// Camcorder-Look: blass, weich, Zeilen, Rauschen, dunkle Ecken, eingebrannte Zeit
function camLook(g, w, h, video, at) {
  g.fillStyle = 'rgba(0,0,0,0.16)'; for (let y = 0; y < h; y += 2) g.fillRect(0, y, w, 1);
  for (let i = 0; i < w * h / 60; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.15)'; g.fillRect(Math.random() * w | 0, Math.random() * h | 0, 1, 1); }
  const v = g.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, w * 0.7);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.55)');
  g.fillStyle = v; g.fillRect(0, 0, w, h);
  g.font = `bold ${Math.round(h / 15)}px monospace`; g.fillStyle = video ? '#f0f0e8' : '#ff9a30';
  g.fillText(video ? `● REC  ${at}` : `'96 12 ${company.day}  ${at}`, 6, h - 6);
}
function takeSnap() {   // aus drawWorld: nach den Figuren, vor allem, was zur Oberflaeche gehoert
  const s = snap, { R } = s, [w, h] = s.size, c = document.createElement('canvas');
  snap = null;
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  g.filter = 'saturate(0.6) contrast(1.15) sepia(0.15) brightness(1.05)';
  g.drawImage(world, R.x, R.y, R.w, R.h, 0, 0, w, h);
  g.filter = 'none';
  if (!s.raw) camLook(g, w, h, s.video, clock());
  s.done(c, finds().some(m => lifeSeen(s.e, m, s.V) && inRect(toScreen(m.x, m.y, 20), R)), R, s.e.room);
}
function camPhoto(e) {
  if (e.room !== room) return company.notify(`${e.name} ist nicht im Bild – erst hinschauen.`, 'warn');
  if (camEmpty(e, BAT_PHOTO, MEM_PHOTO)) return;
  snap = { e, size: PHOTO, done: (img, life) => {
    e.camBat = (e.camBat ?? 100) - BAT_PHOTO; e.camMem = (e.camMem ?? 0) + MEM_PHOTO;
    (e.shots ??= []).push({ kind: 'foto', img, life, at: clock() });
    flashT = e.camFlash = performance.now(); sfx.shutter(); company.notify(`Foto aufgenommen (${e.shots.length} Aufnahmen).`);
  } };
}
function camToggle(e) {   // Taste 3: Aufnahme an / aus
  if (rec) return camRelease();
  if (e.room !== room) return company.notify(`${e.name} ist nicht im Bild – erst hinschauen.`, 'warn');
  if (camEmpty(e, BAT_SEC * VID_STEP / 1000, VID_STEP / 1000)) return;
  rec = { e, video: { kind: 'video', frames: [], at: clock(), next: 0 } }; e.camRec = true; sfx.radio();
}
function camRelease() {
  if (!rec) return;
  const { e, video } = rec; rec = null; e.camRec = false;
  sfx.radio();
  if (!video.frames.length) return;
  (e.shots ??= []).push(video);
  company.notify(`Video aufgenommen: ${Math.round(video.frames.length * VID_STEP / 1000)} s (${e.shots.length} Aufnahmen).`);
}
function videoTick() {   // jedes Bild: alle VID_STEP ms ein Videobild anfordern
  const v = rec.video, now = performance.now();
  const e = rec.e;
  if (!e.handcam || e.room !== room) return camRelease();
  if (now < v.next || snap) return;
  if (camEmpty(e, BAT_SEC * VID_STEP / 1000, VID_STEP / 1000)) return camRelease();
  v.next = now + VID_STEP;
  snap = { e, size: FRAME, video: true, done: (img, life) => {
    v.frames.push({ img, life });
    e.camMem = (e.camMem ?? 0) + VID_STEP / 1000; e.camBat = Math.max(0, (e.camBat ?? 100) - BAT_SEC * VID_STEP / 1000);
  } };
}
// F: gewaehlte Leute steigen ins Golfcart daneben ein bzw. aus (nur auf Expedition); true = etwas getan
function cartKey() {
  let did = false;
  for (const e of ui.group.filter(o => o.room === room && !o.held && company.staff.includes(o))) {
    if (e.cart) { leaveCart(e); did = true; continue; }
    const c = cartNear(e);
    if (c && (e.exploring || e.jobs[0] === 'expedition')) { boardCart(e, c); did = true; }
  }
  return did;
}
function command(e, t, spot, hurry) {
  if (e.cart?.driver === e && e.exploring && !spot) { e.cart.path = [{ x: t.x, y: t.y }]; return; }   // Fahrer: Cart faehrt gerade auf den Kreis zu (cart.js haelt an Waenden)
  leaveCart(e);   // Beifahrer (oder Fahrer mit Moebel-Auftrag) steigt aus und geht selbst
  e.drop(); e.next = null;
  const g = guests.find(g => g.e === e);
  if (g) { g.exit = false; g.via = null; }   // anderer Auftrag: will nicht mehr hinaus / nicht mehr durch den Ausgang
  if (cheat.teleport) { Object.assign(e, { x: t.x + 0.5, y: t.y + 0.5 }); e.order = spot ? () => e.orderSpot(spot) : null; return; }
  e.order = () => {
    const task = spot ? e.orderSpot(spot) : e.goTo(t.x, t.y, hurry ? 'Auftrag: hinrennen' : 'Auftrag: hingehen');
    if (task) Object.assign(task, { marker: { x: t.x + 0.5, y: t.y + 0.5 }, hurry });   // Zielkreis gehoert zum Auftrag: neue Aufgabe = Kreis weg
    return task;
  };
}

// Bauplatz unter einer Kachel; ui.build = Raumtyp (build.js) oder 'abriss'
const plotAt = t => ({ gx: Math.floor(t.x / M), gy: Math.floor(t.y / M) });
const buildErr = (gx, gy) => (!def.mods ? 'Auf dieser Karte wird nicht gebaut'
  : ui.build === 'abriss' ? removeError(def.mods, ownerAt(def.mods, gx, gy))
  : ui.build === 'aufwerten' ? upgradeError(def.mods, ownerAt(def.mods, gx, gy), company.money)
  : plotError(def.mods, ui.build, gx, gy, company.money));

// Bauplan-Modus (B in den Backrooms): unten eine Leiste mit allen platzierbaren Objekten. Links-Klick setzt einen blauen Bauplan,
// Rechts-Klick auf einen Bauplan entfernt ihn, R/T drehen. Bretterwand: Planken einbauen; alles andere: das Objekt dorthin tragen und abstellen.
// Bauplan-Leiste: Karte je Objekt (Bild wie im Baumenue), dazu ein Knopf, der alle Bauplaene aus-/einblendet (sie bleiben bestehen)
const PLANNABLE = { wand: 'Hält alles auf. 2 Plankenbündel hinbringen.', generator: 'Strom für Strahler und Ladestation. Braucht Benzin.', strahler: 'Leuchtet den Gang aus. Braucht Strom.',
  lader: 'Lädt Lampen- und Kamera-Akkus. Braucht Strom.', stuhl: 'Sitzplatz zum Ausruhen.', tisch: 'Ablage, auch für einen PC.',
  kamera: 'Beobachtet den Gang.', leiter: 'Erreicht die Decke.', boden: 'Bodenplatte hintragen und einsetzen.', funkturm: 'Leitet den Funk weiter: höchstens 100 Felder zum Portal oder zum nächsten Funkturm.' };
ui.planKind = 'wand'; ui.planAngle = 0; ui.planShow = true;
const saveNow = () => { if (ui.started && !TEST) company.save(company.slot, true); };   // Bauplaene/Moebel sofort sichern
const onTile = (q, t) => Math.floor(q.x) === t.x && Math.floor(q.y) === t.y;
const isPlan = q => q.kind === 'plan' || (q.kind === 'wand' && !q.up);
const planErr = t => !room.explored?.has(`${t.x},${t.y}`) ? 'Dort wart ihr noch nicht.'
  : !walkable(room, t.x, t.y) || propsIn(room).some(q => onTile(q, t) && (ui.planKind === 'boden' || !inFloor(q))) ? 'Dort ist kein Platz.' : '';
// quer zum Gang: Wand verbindet die Seiten, an denen es nicht weitergeht (R/T dreht zusaetzlich)
const wallAngle = t => { const open = (dx, dy) => walkable(room, t.x + dx, t.y + dy); return open(1, 0) && open(-1, 0) && !(open(0, 1) && open(0, -1)) ? 0 : Math.PI / 2; };
const planAt = t => ({ kind: ui.planKind === 'wand' ? 'wand' : 'plan', of: ui.planKind, at: placeOf(room), x: t.x + 0.5, y: t.y + 0.5,
  angle: ui.planAngle + (ui.planKind === 'wand' ? wallAngle(t) : 0), up: false, have: 0 });
function togglePlan(t) {
  const err = planErr(t);
  if (err) return company.notify(err, 'warn');
  (company.props ??= []).push(planAt(t));
  saveNow();
}
function removePlan(t) {
  const old = propsIn(room).find(q => isPlan(q) && onTile(q, t));
  if (!old) return false;
  if (old.kind === 'wand') removeWall(old, old.have ?? 0); else company.props.splice(company.props.indexOf(old), 1);
  saveNow();
  return true;
}
function setPlan(on) {
  ui.plan = on && company.inBackrooms;
  if (ui.plan) select(null);   // schliesst Personal-Fenster und Auftraege, sie laegen sonst ueber der Leiste
  document.body.classList.toggle('plan-mode', ui.plan);
  let bar = document.getElementById('planbar');
  if (!bar) {
    bar = Object.assign(document.createElement('div'), { id: 'planbar', className: 'win' });
    bar.onclick = ev => {
      if (ev.target.closest('[data-planshow]')) ui.planShow = !ui.planShow;
      const b = ev.target.closest('[data-plan]');
      if (b) ui.planKind = b.dataset.plan;
      setPlan(true);
    };
    document.body.append(bar);
  }
  bar.hidden = !ui.plan;
  if (!ui.plan) return;
  bar.innerHTML = `<div class="pb-head"><b>${icon('build')} Bauplan</b>
    <span class="small"><kbd>Links</kbd> setzen · <kbd>Rechts</kbd> entfernen · <kbd>R</kbd>/<kbd>T</kbd> drehen · <kbd>B</kbd>/<kbd>Esc</kbd> fertig</span>
    <button data-planshow class="${ui.planShow ? 'on' : ''}">${icon('eye')} Baupläne ${ui.planShow ? 'sichtbar' : 'ausgeblendet'}</button></div>
    <div class="cards">${Object.entries(PLANNABLE).map(([k, d]) => `<button class="card${k === ui.planKind ? ' on' : ''}" data-plan="${k}">
      <img class="prev" src="${propImage(k)}" alt=""><b>${k === 'wand' ? 'Bretterwand' : PROPS[k]}</b><small>${d}</small></button>`).join('')}</div>
    <p class="small">Bretterwand: Planken hinbringen. Alles andere: das Objekt hintragen und auf dem Bauplan abstellen – dann verschwindet der Bauplan.</p>`;
}

function tryBuild(t) {
  const { gx, gy } = plotAt(t), err = buildErr(gx, gy);
  if (err) return company.notify(err, 'warn');
  if (ui.build === 'aufwerten') {
    const m = ownerAt(def.mods, gx, gy), cost = upgradeCost(def.mods, m);
    company.money -= cost;
    company.notify(`${ROOMS[m.type].name} auf Stufe ${upgradeRoom(def.mods, m)} aufgewertet (−${cost} $).`, 'good');
  } else if (ui.build === 'abriss') {
    const m = ownerAt(def.mods, gx, gy), back = Math.round(ROOMS[m.type].cost / 2);
    def.mods.splice(def.mods.indexOf(m), 1);
    company.money += back;
    company.notify(`${ROOMS[m.type].name} abgerissen (+${back} $ zurück).`);
  } else {
    def.mods.push({ type: ui.build, gx, gy });
    company.money -= ROOMS[ui.build].cost;
    company.notify(`${ROOMS[ui.build].name} gebaut.`, 'good');
  }
  Object.assign(def, compose(def.mods));   // shortcut: nächtliche Veränderungen der Etage gehen beim Umbau verloren – stört bisher nicht
  rebuild(cur);
  company.broken = company.broken.filter(k => room.spots.some(s => `${s.f}:${s.x},${s.y}` === k) || !k.startsWith(`${cur}:`));   // abgerissene Geraete sind nicht mehr gestoert
  if (ui.started && !TEST) company.save(company.slot, true);   // Bauen/Aufwerten sofort sichern
}

addEventListener('keydown', ev => {
  if (ev.target.tagName === 'SELECT' || ev.target.type === 'text') return;
  const k = ev.key.toLowerCase();
  if (ev.key === 'Escape') {   // erst Offenes schliessen, sonst Menue
    if (mapOpen()) toggleWorldMap();
    else if (deskOpen()) toggleDesk(false);
    else if (ui.plan) setPlan(false);
    else if (ui.build || ui.selected || ui.drawer) { setBuild(null); select(null); }
    else toggleMenu();
    return;
  }
  if (ev.key === 'F9') { ev.preventDefault(); return toggleCheats(); }   // Cheat-Menue zum Testen
  if (ui.menu) return;
  if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') { ev.preventDefault(); return cycleStaff(ev.key === 'ArrowRight' ? 1 : -1); }
  if (k === ' ') company.speed = company.speed ? 0 : 1;
  if (k === 'n') company.notify(music.toggle() ? 'Musik an.' : 'Musik aus (N).');
  if (k === 'm' && toggleWorldMap(parts, guests.map(g => g.e), company.brSeed) === false) company.notify('Noch keine Backrooms – die Welt wird erst gebaut.', 'warn');   // Weltkarte
  if (k === 'f') cartKey();   // am Golfcart: ein-/aussteigen
  if (k === 'r' || k === 't') { if (ui.plan) ui.planAngle += (k === 'r' ? 1 : -1) * Math.PI / 2; else turnKey(k === 'r' ? 1 : -1); }   // Bauplan drehen bzw. Gegenstand unter der Maus
  if (k === 'e') useKey();
  if (k === 'q') dropKey();
  if ((k === '1' || k === '2' || k === '3') && !ev.repeat) {
    const e = chosen(), cam = e?.handcam && e.exploring;   // Handkamera in der Hand: 2 = Foto, 3 = Video an/aus
    if (k === '2' && cam) camPhoto(e);
    else if (k === '3') { if (cam) camToggle(e); }
    else gearKey(k === '2');
  }
  if (company.inBackrooms && k === 'b') setPlan(!ui.plan);   // Backrooms: Bauplan setzen (Leisten-Knoepfe haben keine Tasten mehr)
});
// Pfeiltasten: naechste/vorige Person der Personalleiste waehlen und hinschauen
function cycleStaff(dir) {
  const list = company.staff.filter(e => !!e.exploring === company.inBackrooms), n = list.length;
  if (!n) return;
  const i = list.indexOf(ui.selected), e = list[i < 0 ? (dir > 0 ? 0 : n - 1) : (i + dir + n) % n];
  select(e); company.focus(e);
  if (e.room === room) Object.assign(cam, toScreen(e.x, e.y, 20));
}
// R/T: die gewaehlte Person steht am Gegenstand unter der Maus und dreht ihn (R im, T gegen den Uhrzeigersinn)
function turnKey(dir) {
  const e = ui.group.find(o => o.room === room && !o.held && company.staff.includes(o));
  const p = mouseP && hover && propHit(mouseP, hover);
  if (!e || !p || p.kind === 'paket' || (p.kind === 'wand' && p.up)) return;
  if (!nearTo(e, p.x, p.y)) return company.notify(`${e.name} muss erst neben ${PROPS[p.kind]} stehen.`, 'warn');
  company.propCmd(e, 'drehen', p, dir);
}

// ---------- Zeichnen ----------
// Steht die betrachtete Figur hinter einer Wandlinie (o.hides aus office.js), bekommt die Wand einen Kreis ausgeschnitten
const HOLE_R = 92;   // Radius des Sichtkreises in Weltpixeln

const hole = document.createElement('canvas');   // Kreismaske, einmal vorgezeichnet
hole.width = hole.height = HOLE_R * 2 + 1;
{
  const h = hole.getContext('2d');
  for (let dy = -HOLE_R; dy <= HOLE_R; dy++) for (let dx = -HOLE_R; dx <= HOLE_R; dx++) {
    const d = Math.hypot(dx, dy);
    // harte Pixelkante mit kurzem Schachbrett-Uebergang am Rand
    if (d < HOLE_R - 4 || (d < HOLE_R && (dx + dy) % 2 === 0)) h.fillRect(dx + HOLE_R, dy + HOLE_R, 1, 1);
  }
}

// Zeichnet ein Wand-Sprite mit Loch: Kopie je Wand, Kreis raus, dann in die Welt.
// Die Kopie bleibt, bis sich das Loch bewegt (jedes Bild neu ausschneiden kostete ~13 ms)
function drawCut(o, cx, cy) {
  const tmp = o.cutImg ??= document.createElement('canvas'), key = `${cx},${cy}`;
  if (tmp.key !== key || tmp.src !== o.canvas) { cutWall(o, tmp, cx, cy); tmp.key = key; tmp.src = o.canvas; }
  ctx.drawImage(tmp, o.ox, o.oy);
}
function cutWall(o, tmp, cx, cy) {
  const tctx = tmp.getContext('2d');
  if (tmp.width !== o.canvas.width || tmp.height !== o.canvas.height) Object.assign(tmp, { width: o.canvas.width, height: o.canvas.height });
  else tctx.clearRect(0, 0, tmp.width, tmp.height);
  tctx.drawImage(o.canvas, 0, 0);
  tctx.globalCompositeOperation = 'destination-out';
  tctx.drawImage(hole, cx - HOLE_R - o.ox, cy - HOLE_R - o.oy);
  // niedriger Sockel nur dort, wo das Loch die Wand entfernt hat: Grundriss und Tuerluecken bleiben erkennbar
  tctx.globalCompositeOperation = 'destination-over';
  tctx.drawImage(o.cut.canvas, o.cut.ox - o.ox, o.cut.oy - o.oy);
  tctx.globalCompositeOperation = 'source-over';
}

// Bauplatz als Raute (Bauvorschau): Rahmen, optional gefuellt
function outlinePlot(gx, gy, w, h, color, fill) {
  const x0 = gx * M + 0.15, y0 = gy * M + 0.15, x1 = (gx + w) * M + 0.85, y1 = (gy + h) * M + 0.85;
  const p = [toScreen(x0, y0), toScreen(x1, y0), toScreen(x1, y1), toScreen(x0, y1)];
  ctx.beginPath(); p.forEach((q, i) => ctx[i ? 'lineTo' : 'moveTo'](Math.round(q.x) + 0.5, Math.round(q.y) + 0.5)); ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.stroke();
}

// Bauvorschau: alle freien passenden Plaetze gruen umrandet, der Platz unter der Maus gefuellt (rot = geht nicht)
function drawBuildPreview() {
  if (ui.plan && hover) {   // Bauplan-Modus: Kachel unter der Maus blau (rot = geht nicht)
    const bad = planErr(hover);
    const p = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => toScreen(hover.x + a, hover.y + b));
    ctx.beginPath(); p.forEach((q, i) => ctx[i ? 'lineTo' : 'moveTo'](Math.round(q.x) + 0.5, Math.round(q.y) + 0.5)); ctx.closePath();
    ctx.fillStyle = bad ? 'rgba(224,90,74,0.2)' : 'rgba(90,148,240,0.3)'; ctx.fill();
    ctx.strokeStyle = bad ? '#e05a4a' : '#7fb4ff'; ctx.lineWidth = 1; ctx.stroke();
    if (!bad) drawProp(ctx, planAt(hover));   // Vorschau: so wird es stehen
  }
  if (!ui.build || !def.mods) return;
  const r = ROOMS[ui.build], w = r?.w ?? 1, h = r?.h ?? 1;
  const onRoom = ui.build === 'abriss' || ui.build === 'aufwerten';
  if (!onRoom) {
    for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) if (!plotError(def.mods, ui.build, gx, gy, Infinity)) outlinePlot(gx, gy, w, h, '#8fe070', 'rgba(143,224,112,0.1)');
  }
  if (!hover) return;
  const { gx, gy } = plotAt(hover), bad = buildErr(gx, gy);
  const m = onRoom && ownerAt(def.mods, gx, gy);
  const ms = !m ? [] : ui.build === 'aufwerten' ? groupOf(def.mods, m) : [m];   // aufwerten: der ganze zusammengelegte Raum
  for (const o of ms) outlinePlot(o.gx, o.gy, ROOMS[o.type].w ?? 1, ROOMS[o.type].h ?? 1, bad ? '#e05a4a' : '#ff8a40', bad ? 'rgba(224,90,74,0.15)' : 'rgba(255,138,64,0.25)');
  if (!onRoom) outlinePlot(gx, gy, w, h, bad ? '#e05a4a' : '#8fe070', bad ? 'rgba(224,90,74,0.15)' : 'rgba(143,224,112,0.25)');
}

// Ueber jedem Kopf: Vorname, Sprechblase mit Taetigkeit, bei schlechtem Zustand (Stufe 2+) daneben das Zustands-Symbol
const BUBBLE = 12;
function bubble(x, y, name, border) {
  ctx.fillStyle = '#17121d'; ctx.fillRect(x - 1, y - 1, BUBBLE + 2, BUBBLE + 2);
  ctx.fillStyle = border; ctx.fillRect(x, y, BUBBLE, BUBBLE);
  ctx.fillStyle = '#f0ece0'; ctx.fillRect(x + 1, y + 1, BUBBLE - 2, BUBBLE - 2);
  ctx.drawImage(iconCanvas(name), x + 2, y + 2);
}
// kleine aufsteigende Zahlen ueber Arbeitenden (+1 $, +1 Klebeband …): zeigen, was ein Beruf gerade bringt
const pops = [];
company.pop = (e, text, color = '#8fe070') => { if (e.room === room) pops.push({ room: e.room, x: e.x, y: e.y, text, color, born: performance.now() }); };
function drawPops() {
  ctx.font = 'bold 9px ui-monospace, Consolas, monospace'; ctx.textAlign = 'center';
  for (let i = pops.length - 1; i >= 0; i--) {
    const o = pops[i], age = (performance.now() - o.born) / 1000;
    if (age > 1.4 || o.room !== room) { pops.splice(i, 1); continue; }
    const p = toScreen(o.x, o.y, 0), x = Math.round(p.x), y = Math.round(p.y - 100 - age * 18);
    ctx.globalAlpha = Math.min(1, 2 * (1.4 - age));
    ctx.fillStyle = '#17121d'; for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) ctx.fillText(o.text, x + dx, y + dy);
    ctx.fillStyle = o.color; ctx.fillText(o.text, x, y);
    ctx.globalAlpha = 1;
  }
}
function drawLabels(t) {
  ctx.font = 'bold 8px ui-monospace, Consolas, monospace'; ctx.textAlign = 'center';
  for (const e of company.staff) {
    if (e.room !== room) continue;
    const p = toScreen(e.x, e.y), x = Math.round(p.x), y = Math.round(p.y) - 92;
    const name = e.name.split(' ')[0];
    ctx.fillStyle = '#17121d';
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) ctx.fillText(name, x + dx, y + dy);
    ctx.fillStyle = e === ui.selected ? '#f2d860' : '#f0ece0';
    ctx.fillText(name, x, y);
    const worst = moodles(e).filter(m => !m.good).sort((a, b) => b.lv - a.lv)[0];
    const two = worst?.lv >= 2, bx = x - (two ? BUBBLE + 1 : BUBBLE / 2);
    bubble(bx, y - 22, e.icon, '#9a96b0');
    if (two) bubble(x + 1, y - 22, worst.icon, worst.lv === 3 ? '#c84040' : '#e0a030');
    if (e.pose === 'sleep') {                              // Zzz steigen auf
      ctx.fillStyle = '#c8d8f0';
      for (let i = 0; i < 2; i++) {
        const k = (t * 0.6 + i / 2) % 1, zx = x + 8 + k * 8, zy = y - 26 - k * 14;
        ctx.globalAlpha = 1 - k;
        ctx.fillRect(zx, zy, 4, 1); ctx.fillRect(zx + 2, zy + 1, 1, 1); ctx.fillRect(zx + 1, zy + 2, 1, 1); ctx.fillRect(zx, zy + 3, 4, 1);
      }
      ctx.globalAlpha = 1;
    }
  }
}

// Pulsierender Pixel-Kreis am Laufziel der ausgewaehlten Figur, nur solange sie auf dem Weg dorthin ist;
// in der Rover-Cam stattdessen am Fahrziel des Rovers
function drawMarker(t) {
  let m;
  if (ctl) {
    const n = ctl.rover.room === room && ctl.rover.path.at(-1);
    if (!n) return;
    m = { x: n.x + 0.5, y: n.y + 0.5 };
  } else if (ui.selected?.cart) {   // im Golfcart: Ziel des Carts
    const n = ui.selected.cart.room === room && ui.selected.cart.path.at(-1);
    if (!n) return;
    m = { x: n.x + 0.5, y: n.y + 0.5 };
  } else {
    const e = ui.selected, task = e && e.room === room && e.task;
    m = task?.marker;
    if (!m || task.i >= task.path.length) return;
  }
  const c = toScreen(m.x, m.y), r = 13 + Math.sin(t * 6) * 2;
  ctx.fillStyle = '#f2d860';
  for (let i = 0; i < 48; i++) {
    const a = i / 48 * Math.PI * 2;
    ctx.fillRect(Math.round(c.x + Math.cos(a) * r), Math.round(c.y + Math.sin(a) * r / 2), 1, 1);   // 2:1 wie der Boden
  }
}

// Forschungsauftrag: Auge ueber dem Ort, auch im Dunst sichtbar (der Forscher hat ihn markiert)
const openOrder = () => { const o = company.order; return company.inBackrooms && o?.accepted && !o.done && o.part === room.name ? o : null; };
// Klick auf den Ort selbst oder auf das Auge darueber
const jobAt = (p, t) => { const o = openOrder(), c = o && toScreen(o.x + 0.5, o.y + 0.5, 40); return o && (orderAt(room, t) || Math.abs(p.x - c.x) < 12 && Math.abs(p.y - c.y) < 14) ? o : null; };
let orderArrow = null;   // Mitte von Pfeil+Auge am Bildrand (Klick = Kamera zum Auftrag)
function drawOrder(t) {
  orderArrow = null;
  const o = openOrder();
  if (!o) return;
  const p = toScreen(o.x + 0.5, o.y + 0.5, 40);
  // nicht im Bild: Pfeil auf einem Kreis um die Bildmitte zeigt hin (Kreis statt Rand: dort liegen die Fenster)
  const zz = ZOOMS[zoomIndex] * devicePixelRatio, hw = view.width / zz / 2, hh = view.height / zz / 2;
  const dx = p.x - cam.x, dy = p.y - cam.y;
  if (Math.abs(dx) > hw - 30 || Math.abs(dy) > hh - 30) {
    const a = Math.atan2(dy, dx), R = Math.min(hw, hh) * 0.7, cx = cam.x + Math.cos(a) * R, cy = cam.y + Math.sin(a) * R;
    ctx.save(); ctx.translate(Math.round(cx), Math.round(cy)); ctx.rotate(a);
    ctx.fillStyle = '#0e0c14'; ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-6, -9); ctx.lineTo(-6, 9); ctx.fill();
    ctx.fillStyle = '#6ec8f0'; ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-4, -6); ctx.lineTo(-4, 6); ctx.fill();
    ctx.restore();
    bubble(Math.round(cx - Math.cos(a) * 18) - BUBBLE / 2, Math.round(cy - Math.sin(a) * 18) - BUBBLE / 2, 'eye', '#6ec8f0');
    orderArrow = { x: cx - Math.cos(a) * 9, y: cy - Math.sin(a) * 9, to: toScreen(o.x + 0.5, o.y + 0.5, 20) };
    return;
  }
  bubble(Math.round(p.x) - BUBBLE / 2, Math.round(p.y) - Math.round(Math.abs(Math.sin(t * 3)) * 4), 'eye', '#6ec8f0');
}
// Ueber dem Portal: Ausrufezeichen, wenn es klopft
function drawPortalAlert(t) {
  const s = room.spots.find(o => o.ch === 'O');
  if (!s || !knocking() || company.portalOpen || t % 1 > 0.7) return;
  const p = toScreen(s.x + 4.5, s.y + 1.5, 125);
  bubble(Math.round(p.x) - BUBBLE / 2, Math.round(p.y) - Math.round(Math.abs(Math.sin(t * 4)) * 4), 'knock', '#e8c840');
}
// Pfuetzen, Blut und Leichen liegen flach auf dem Boden (vor den Moebeln gezeichnet, die sie verdecken)
// hier sichtbar? Buero: Etage f; Backrooms: Teil part
const hereNow = o => o.part ? company.inBackrooms && room.name === o.part : !company.inBackrooms && o.f === cur;
const bodies = new WeakMap();   // Leiche -> Figur zum Zeichnen (nur Aussehen: Kleidung, Anzug)
// vom Kapitaen geschleppte Leiche (captain.js drag): liegt mit dem Kopf zu ihm, ihr Arm reicht schraeg hoch in seine rechte Hand
function dragged(b, c, k) {
  const f = { x: Math.cos(k.angle), y: Math.sin(k.angle) }, hx = k.x - f.y * 0.35 - f.x * 0.15, hy = k.y + f.x * 0.35 - f.y * 0.15, hand = toScreen(hx, hy, 36);
  const at = toScreen(c.x, c.y, 2), g = toScreen(hx, hy, 2), u = { x: g.x - at.x, y: g.y - at.y }, n = Math.hypot(u.x, u.y) || 1;   // flach am Boden zu ihm hin
  b.drawLying(ctx, c, 2, false, Math.atan2(u.x / n, -u.y / n));
  const sh = { x: at.x + u.x / n * 14 * S, y: at.y + u.y / n * 14 * S };   // Schulter am Kopfende
  ctx.strokeStyle = c.suited ? SUITS[c.suit]?.suit ?? SUITS.gelb.suit : '#4a4c55'; ctx.lineWidth = Math.round(2.5 * S);
  ctx.beginPath(); ctx.moveTo(Math.round(sh.x), Math.round(sh.y)); ctx.lineTo(Math.round(hand.x), Math.round(hand.y)); ctx.stroke();
}
function drawFloorMess() {
  let x = 0, y = 0;
  const px = (col, a, b, w, h) => { ctx.fillStyle = col; ctx.fillRect(x + a * 2, y + b * 2, w * 2, h * 2); };   // 2x2-Pixel wie die Figuren
  for (const d of company.dirt) {
    if (!hereNow(d)) continue;
    const p = toScreen(d.x, d.y); x = Math.round(p.x); y = Math.round(p.y);
    if (d.big) {   // Blutlache unter einem Toten: unregelmaessig, mit dunklem Rand und feuchtem Glanz
      for (const [ox, oy, rx, ry] of [[0, 0, 13, 5], [-9, 2, 7, 3], [8, -2, 6, 3], [3, 4, 5, 2]])
        for (let dy = -ry; dy <= ry; dy++) { const w = Math.round(rx * Math.sqrt(1 - (dy / (ry + 0.5)) ** 2)); px('#4e0e0b', ox - w, oy + dy, w * 2, 1); }
      for (let dy = -3; dy <= 3; dy++) { const w = Math.round(10 * Math.sqrt(1 - (dy / 3.5) ** 2)); px('#7a1812', -w, dy, w * 2, 1); }
      px('#a8291f', -6, -2, 4, 1); px('#a8291f', 4, 1, 3, 1);
      continue;
    }
    const blood = d.kind === 'blut';
    px(blood ? '#6a1612' : 'rgba(140,180,215,0.7)', -7, -2, 14, 4); px(blood ? '#6a1612' : 'rgba(140,180,215,0.7)', -4, -3, 9, 6);
    px(blood ? '#9a2219' : 'rgba(215,235,255,0.85)', -3, -2, 3, 1);
  }
  for (const c of company.corpses) {
    if (!hereNow(c)) continue;
    let b = bodies.get(c);
    if (!b) { b = Object.assign(new Player(c.x, c.y, room), { outfit: c.outfit, suited: c.suited, suit: c.suit }); bodies.set(c, b); }
    const k = captains.find(k => k.corpse === c);
    if (k) dragged(b, c, k); else b.drawLying(ctx, c, 2, c.flip);   // die Figur selbst, flach auf dem Boden
  }
  // geschleppte ueberwachsene Leiche: haengt eine gute halbe Kachel hinterher wie beim Hausmeister (staff.js drag)
  for (const e of company.staff) {
    if (e.prop !== 'moosleiche' || e.room !== room) continue;
    const t = e.tow ??= { x: e.x, y: e.y }, dx = e.x - t.x, dy = e.y - t.y, d = Math.hypot(dx, dy);
    if (d > 1.5) Object.assign(t, { x: e.x - dx / d * 0.6, y: e.y - dy / d * 0.6 });   // anderer Teil / weit weg: direkt hinter ihn
    else if (d > 0.6) { t.x += dx * (1 - 0.6 / d); t.y += dy * (1 - 0.6 / d); }
    mossBody(e).drawLying(ctx, t, 2);
  }
}
// Klebeband flach auf dem Boden (in Weltkoordinaten, also isometrisch verzerrt): gelbes Warnband mit schwarzen Pfeilen in Laufrichtung
const TAPE_W = 0.3;
function tapeSeg(ax, ay, bx, by) {
  const len = Math.hypot(bx - ax, by - ay);
  if (len < 0.05) return;
  const d = { x: (bx - ax) / len, y: (by - ay) / len }, n = { x: -d.y, y: d.x };
  const h = TAPE_W / 2, A = { x: ax - d.x * h, y: ay - d.y * h }, B = { x: bx + d.x * h, y: by + d.y * h };   // Enden ueberlappen: Ecken ohne Luecke
  const pts = [[A, 1], [B, 1], [B, -1], [A, -1]].map(([p, k]) => toScreen(p.x + n.x * h * k, p.y + n.y * h * k));
  fillConvex(ctx, pts, (sx, sy) => {
    const w = toWorld(sx + 0.5, sy + 0.5), rx = w.x - ax, ry = w.y - ay;
    const t = rx * d.x + ry * d.y, q = Math.abs(rx * n.x + ry * n.y) / h;   // laengs, quer (0 Mitte .. 1 Rand)
    if (q > 0.82) return '#9c7a14';                                          // dunkle Kante
    return ((t + q * h * 1.3) * 3 % 1 + 1) % 1 < 0.3 ? '#26200e' : '#ecc22a';   // Pfeil zeigt nach vorn
  });
}
function drawTape() {
  const t = tapeOf(room);
  t.loose.forEach(s => tapeSeg(...s));
  for (const r of t.reels) {
    r.pts.forEach((p, i) => i && tapeSeg(...r.pts[i - 1], ...p));
    const e = holder(r), end = r.pts.at(-1);
    if (e) tapeSeg(...end, e.x, e.y);   // vom letzten Feld bis zu ihm, das Ende haelt er in der Hand
    else if (laid(r)) isoBox(ctx, end[0] - 0.13, end[1] - 0.13, 0.26, 0.26, 0, 2, { top: '#3a3a42', left: '#141418', right: '#1c1c22' });   // losgelassenes Ende: schwarze Klemme
  }
}
// Aufgestellter Abroller: schwarze Bodenplatte, gelbe Rolle hochkant (Achse entlang x), schwarzer Halter davor
const REEL = { rim: '#a8841a', side: '#e2b628', light: '#f4d250', hub: '#7a5e12' };
function reelDrawable(r) {
  return { x: r.x, y: r.y, inFrontOf(o) { return this.x >= o.x + o.w || this.y >= o.y + o.d; }, draw() {
    const RY = 0.42, RZ = 8, Z = RZ + 1.5;
    const ring = (a, k = 1) => Array.from({ length: 20 }, (_, i) => toScreen(r.x + a, r.y + Math.cos(i / 10 * Math.PI) * RY * k, Z + Math.sin(i / 10 * Math.PI) * RZ * k));
    isoBox(ctx, r.x - 0.3, r.y - 0.55, 0.6, 1.1, 0, 1.2, { top: '#2a2a30', left: '#141418', right: '#1c1c22' });   // Bodenplatte
    fillConvex(ctx, hull([...ring(-0.14), ...ring(0.14)]), REEL.rim);                                              // Mantel
    fillConvex(ctx, ring(0.14), (sx, sy) => (sx - toScreen(r.x + 0.14, r.y).x < -2 ? REEL.light : REEL.side));     // Seite vorn
    fillConvex(ctx, ring(0.15, 0.35), REEL.hub);                                                                     // Kern
    isoBox(ctx, r.x + 0.14, r.y - 0.1, 0.12, 0.2, 1.2, Z + 2, { top: '#2a2a30', left: '#141418', right: '#1c1c22' });   // Halter
  } };
}
const roverDrawable = r => ({ x: r.x, y: r.y, inFrontOf(o) { return this.x >= o.x + o.w || this.y >= o.y + o.d; }, draw: () => drawRover(ctx, r) });
// Blinkendes rotes Ausrufezeichen ueber gestoerten Geraeten
function drawBroken(t) {
  if (t % 1 > 0.6) return;
  ctx.fillStyle = '#e04030';
  for (const k of company.broken) {
    const [f, x, y] = k.split(/[:,]/).map(Number);
    if (f !== cur) continue;
    const p = toScreen(x + 0.5, y + 0.5, 58);
    const px = Math.round(p.x) - 1, py = Math.round(p.y);
    ctx.fillRect(px, py - 10, 3, 7);
    ctx.fillRect(px, py - 1, 3, 3);
  }
}

let lastDraw = performance.now() / 1000, viewRect = { x: 0, y: 0, w: VIEW_W, h: VIEW_H };   // zuletzt gezeichneter Ausschnitt
function drawWorld() {
  portal.want = company.portalOpen;   // auch in der Pause: Klick aufs Portal wirkt sofort
  stock.full = (x, y) => company.binsFull?.includes(`${cur}:${x},${y}`);   // Muellcontainer mit Leiche: offen und blutig
  const t = performance.now() / 1000;
  const k = Math.min(1, (t - lastDraw) * 8);   // Ueberblendgeschwindigkeit des Lochs (~0.15 s)
  // Portaltuer gleitet auf/zu – hier statt im Portal-Moebel, damit beide Seiten (Buero/Backrooms) immer denselben Stand zeigen
  portal.open = Math.max(0, Math.min(1, portal.open + (portal.want ? 1 : -1) * Math.min(0.1, t - lastDraw) * 0.7));
  lastDraw = t;
  // Nur der sichtbare Ausschnitt V wird gezeichnet (die Leinwand ist so gross wie die ganzen Backrooms)
  const zz = ZOOMS[zoomIndex] * devicePixelRatio, hw = view.width / zz / 2 + 4, hh = view.height / zz / 2 + 4;
  const x0 = Math.max(0, Math.floor(cam.x - hw)), y0 = Math.max(0, Math.floor(cam.y - hh));
  let V = { x: x0, y: y0, w: Math.min(VIEW_W, Math.ceil(cam.x + hw)) - x0, h: Math.min(VIEW_H, Math.ceil(cam.y + hh)) - y0 };
  if (rec?.video) videoTick();
  const shooting = snap?.e.room === room;
  if (shooting) {   // Handkamera: ihr Ausschnitt muss mitgezeichnet werden, auch wenn er ueber den Bildschirmrand reicht
    snap.V = V;
    const R = snap.R = shotRect(snap.e, V), x1 = Math.max(0, Math.min(V.x, R.x)), y1 = Math.max(0, Math.min(V.y, R.y));
    V = { x: x1, y: y1, w: Math.min(VIEW_W, Math.max(V.x + V.w, R.x + R.w)) - x1, h: Math.min(VIEW_H, Math.max(V.y + V.h, R.y + R.h)) - y1 };
  }
  viewRect = V;
  const visible = o => o.ox < V.x + V.w && o.ox + (o.cw ?? o.canvas.width) > V.x && o.oy < V.y + V.h && o.oy + (o.ch ?? o.canvas.height) > V.y;   // cw/ch: Waende ohne Zeichnen pruefen
  ctx.save();
  ctx.beginPath(); ctx.rect(V.x, V.y, V.w, V.h); ctx.clip();
  ctx.clearRect(V.x, V.y, V.w, V.h);
  room.paintBg?.(V, 10);   // Boden stueckweise: hoechstens 10 ms je Frame
  const bw = Math.min(V.w, room.background.width - V.x), bh = Math.min(V.h, room.background.height - V.y);   // Hintergrund ist nur so gross wie die Karte
  if (bw > 0 && bh > 0) ctx.drawImage(room.background, V.x, V.y, bw, bh, V.x, V.y, bw, bh);
  room.darken?.(ctx);
  // Figuren in der dunklen Portalhalle dunkler zeichnen
  const drawE = e => {
    if (company.inBackrooms && !room.explored.has(`${Math.floor(e.x)},${Math.floor(e.y)}`)) return;   // im Dunst verborgen
    if (shooting && snap.raw && company.staff.includes(e)) return;   // Standbild der Ueberwachungskamera: ohne unsere Leute (ein Bild lang)
    const sp = toScreen(e.x, e.y); if (sp.x < V.x - 80 || sp.x > V.x + V.w + 80 || sp.y < V.y - 20 || sp.y - 280 > V.y + V.h) return;   // ausserhalb des Bildes: nicht malen (Figuren neu malen kostet)
    const own = e instanceof Player || e.ownLight;
    if (e instanceof Player) { e.dim = brightAt(e); e.tint = room.tint?.(e.x, e.y); }   // Figuren: dunkle Kopie statt Filter
    const back = HOLD[e.prop] && Math.cos(e.angle) + Math.sin(e.angle) < 0, carried = () => filtered(propLight(e), e.x, e.y, () => drawCarried(ctx, e, e.prop));   // schweres Teil vor der Brust: von hinten gesehen verdeckt es die Figur
    if (back) carried(); const f = own ? 'none' : propLight(e);
    if (e.oneImage) { ctx.filter = f; e.draw(ctx); ctx.filter = 'none'; } else filtered(f, e.x, e.y, () => e.draw(ctx)); if (e.prop && !back) carried(); if (company.inBackrooms && e.lamp && e.beam) drawLens(e); };
  room.animate?.(ctx, t);
  drawFloorPlates();   // eingesetzte Bodenplatten: buendig im Boden, unter allem anderen
  drawFloorMess();
  if (company.inBackrooms) { drawTape(); drawCables(); }
  if (company.inBackrooms) camView?.room === room ? drawFog([], V) : ctl && ctl.rover.room === room ? roverFog(V)   // Tripod-Kamera: nur ihr Kegel; Rover-Kamera: nur um ihn
    : drawFog([...guests.map(g => g.e).filter(e => e.room === room), ...lights(room)], V);   // vor Waenden und Figuren: die werden nach Tiefe sortiert darueber gemalt
  beams = company.inBackrooms ? [...guests.map(g => g.e), ...lights(room)].filter(e => e.beam && e.lamp && e.room === room) : [];
  beams.forEach(e => drawBeam(e, t));   // Licht auf dem Boden, Waende davor verdecken es; Waende und Moebel hellt torchLit auf
  if (company.inBackrooms) drawOutposts();   // Aussenposten-Flaechen, offene Orte, Pruefung am Radio
  if (!shooting) drawMarker(t);   // Auswahlkreis gehoert nicht aufs Foto
  // shortcut: Auswahlring und Marker fehlen im Aufnahme-Bild auch auf dem Bildschirm (beim Filmen blinken sie), sonst doppelt zeichnen
  const ringed = shooting ? company.staff.filter(o => o.selected) : [];
  ringed.forEach(o => { o.selected = false; });
  const focus = ui.selected;   // Waende immer hoch: um die gewaehlte Person wird ein Sichtloch geschnitten
  const c = focus && toScreen(focus.x, focus.y, 20), cx = Math.round(c?.x), cy = Math.round(c?.y);
  // shortcut: jede Figur wird vor dem ersten Objekt eingereiht, das klar vor ihr steht – reicht fuer wenige, getrennte Moebel.
  // Objekte, deren Grundflaeche sie nur ueberlappt (Sturz ueber ihr im Durchgang), malt sie nicht ueber sich.
  const todo = [...company.staff.filter(e => e.room === room && !e.cart), ...entities.filter(w => w.room === room), ...monsters.filter(m => m.room === room), ...roots.filter(r => r.room === room), ...crabs.filter(c => c.room === room).map(crabDrawable), ...captains.filter(c => c.room === room).map(captainDrawable), ...stills.filter(c => c.room === room).map(stillDrawable),
    ...(company.inBackrooms ? tapeOf(room).reels.map(reelDrawable) : []),
    ...carts.filter(c => c.room === room).map(cartDrawable), ...propsIn(room).filter(p => (ui.planShow || !isPlan(p)) && !inFloor(p)).map(propDrawable),   // Sitzende zeichnet das Cart mit
    ...(company.inBackrooms ? guests.filter(g => g.e.rover?.room === room).map(g => roverDrawable(g.e.rover)) : [])].sort((a, b) => a.x + a.y - b.x - b.y);
  const all = [...todo];   // fuer seeThrough (Portalgehaeuse): steht jemand oder etwas dahinter?
  for (const o of room.objects) {
    for (let i = 0; i < todo.length; i++) {
      const e = todo[i];
      const onChair = e.pose === 'type' && o.spot?.ch === 'c' && o.spot.x === Math.floor(e.x) && o.spot.y === Math.floor(e.y);   // Lehne verdeckt den Sitzenden
      if (onChair || (!o.underPortal && !e.inFrontOf(o) && (o.x >= e.x || o.y >= e.y))) { drawE(e); todo.splice(i--, 1); }
    }
    if (company.inBackrooms && !room.explored.has(`${Math.floor(o.x)},${Math.floor(o.y)}`)) continue;   // Unerkundetes nicht verraten
    if (!visible(o)) { o.animate?.(ctx, t); continue; }
    // fade: 0 = Wand normal, 1 = Loch voll; gleitet weich, wenn die Figur hinter eine Wand tritt oder wieder hervor
    if (o.hides) o.fade = (o.fade ?? 0) + ((focus && o.hides(focus.x, focus.y) ? 1 : 0) - (o.fade ?? 0)) * k;
    // Nur Waende, deren Fuss im Kreis steht: weiter vorn stehende Waende ragen sonst mit ihrer Oberkante hinein und werden kahl geschnitten
    const base = focus && o.wall && toScreen(o.x + o.w / 2, o.y + o.d / 2);
    const inCircle = base && Math.hypot(base.x - cx, base.y - cy) < HOLE_R + 24;
    if (o.seeThrough) {   // grosses Gehaeuse: halb durchsichtig, solange dahinter Leute, Pakete oder Moebel stehen
      const R = { x: o.ox ?? 0, y: o.oy ?? 0, w: o.canvas.width, h: o.canvas.height };
      const behind = all.some(e => !e.inFrontOf(o) && inRect(toScreen(e.x, e.y, 16), R));
      o.see = (o.see ?? 0) + ((behind ? 1 : 0) - (o.see ?? 0)) * k;
      if (o.see > 0.01) ctx.globalAlpha = 1 - 0.6 * o.see;
    }
    if (o.fade > 0.01 && inCircle) {
      drawCut(o, cx, cy);
      if (o.fade < 0.99) { ctx.globalAlpha = 1 - o.fade; ctx.drawImage(o.canvas, o.ox, o.oy); ctx.globalAlpha = 1; }
    } else { ctx.drawImage(o.canvas, o.ox ?? 0, o.oy ?? 0); room.darken?.(ctx, o); torchLit(o); }
    o.animate?.(ctx, t);
    ctx.globalAlpha = 1;
  }
  todo.forEach(drawE);
  if (shooting) { takeSnap(); drawMarker(t); ringed.forEach(o => { o.selected = true; }); }   // Bild ohne Oberflaeche; Marker danach doch noch fuer den Bildschirm
  // Stromausfall: die ganze Etage ist dunkel wie die geschlossene Portalhalle, nur ab und zu zuckt ein Notlicht
  if (!company.inBackrooms && outage(cur)) {
    ctx.fillStyle = `rgba(6,6,14,${hash(Math.floor(t * 9), 3) < 0.08 ? 0.6 : 0.74})`;
    ctx.fillRect(V.x, V.y, V.w, V.h);
  }
  if (!company.inBackrooms) drawBroken(t);
  drawLabels(t);
  drawPops();
  drawPortalAlert(t);
  drawOrder(t);
  drawBuildPreview();
  ctx.restore();
}

function moveCamera(dt) {   // vor drawWorld: der gezeichnete Ausschnitt haengt von der Kamera ab
  const d = getDirection(), z = ZOOMS[zoomIndex];
  if (!deskOpen()) { cam.x += d.x * dt * 500 / z; cam.y += d.y * dt * 500 / z; }   // Kamera schwenken
  if (ctl && ctl.rover.room === room) { const p = toScreen(ctl.rover.x, ctl.rover.y, 10), k = Math.min(1, dt * 4); cam.x += (p.x - cam.x) * k; cam.y += (p.y - cam.y) * k; }   // Rover-Kamera folgt
  const lo = toScreen(0, room.H), hi = toScreen(room.W, 0), bot = toScreen(room.W, room.H);   // Kamera bleibt ueber dem Level
  cam.x = Math.max(lo.x, Math.min(hi.x, cam.x)); cam.y = Math.max(0, Math.min(bot.y, cam.y));
}
function present() {
  const zz = ZOOMS[zoomIndex] * devicePixelRatio;
  vctx.setTransform(1, 0, 0, 1, 0, 0);
  vctx.fillStyle = '#16151f';
  vctx.fillRect(0, 0, view.width, view.height);
  vctx.imageSmoothingEnabled = false;
  const scared = company.inBackrooms && room === fear.room, sh = scared ? fear.shake * 7 * devicePixelRatio : 0;   // Bacteria: Bild wackelt
  vctx.setTransform(zz, 0, 0, zz, Math.round(view.width / 2 - cam.x * zz + (Math.random() - 0.5) * sh), Math.round(view.height / 2 - cam.y * zz + (Math.random() - 0.5) * sh));
  const V = viewRect, cam1 = ctl && company.inBackrooms && ctl.rover.room === room;
  if (cam1) vctx.filter = 'blur(1px) contrast(1.2) saturate(0.5)';   // alte Kamera: weich und blass
  if (V.w > 0 && V.h > 0) vctx.drawImage(world, V.x, V.y, V.w, V.h, V.x, V.y, V.w, V.h);
  vctx.filter = 'none';
  if (cam1) cameraLook(view.width, view.height);
  if (company.inBackrooms && camView?.room === room) {   // Tripod-Kamera: klares Bild, nur die Einblendung
    vctx.setTransform(1, 0, 0, 1, 0, 0); vctx.fillStyle = "#f0ece0"; vctx.font = `${14 * devicePixelRatio}px monospace`;
    vctx.fillText(`CAM ${camView.n} · ${camView.room.name}  ${performance.now() % 1000 < 500 ? "●" : " "} REC`, 24 * devicePixelRatio, view.height - 24 * devicePixelRatio);
  }
  const fl = 1 - (performance.now() - flashT) / 180;   // Foto: kurzer Blitz
  if (fl > 0) { vctx.setTransform(1, 0, 0, 1, 0, 0); vctx.fillStyle = `rgba(255,255,255,${0.7 * fl})`; vctx.fillRect(0, 0, view.width, view.height); }
  if (rec?.video) {   // Handkamera filmt: REC-Einblendung
    vctx.setTransform(1, 0, 0, 1, 0, 0); vctx.fillStyle = '#e04040'; vctx.font = `bold ${16 * devicePixelRatio}px monospace`;
    vctx.fillText(`${performance.now() % 1000 < 500 ? '●' : ' '} REC ${(rec.video.frames.length * VID_STEP / 1000).toFixed(1)} s · noch ${Math.floor(camLeft(rec.e))} s`, 24 * devicePixelRatio, 90 * devicePixelRatio);
  }
  if (scared && fear.level > 0.05) {   // roter, dunkler Rand, je naeher es ist
    const w = view.width, h = view.height;
    if (fearRim?.width !== w || fearRim.height !== h) {   // Verlauf nur einmal je Bildgroesse malen: jedes Bild neu war waehrend der Jagd teuer
      fearRim = Object.assign(document.createElement('canvas'), { width: w, height: h });
      const fc = fearRim.getContext('2d'), g = fc.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.7);
      g.addColorStop(0, 'rgba(0, 0, 0, 0)'); g.addColorStop(1, 'rgba(70, 0, 0, 0.6)'); fc.fillStyle = g; fc.fillRect(0, 0, w, h);
    }
    vctx.setTransform(1, 0, 0, 1, 0, 0); vctx.globalAlpha = fear.level; vctx.drawImage(fearRim, 0, 0); vctx.globalAlpha = 1;
  }
}

let fearRim = null;   // roter Rand bei Angst, fertig gemalt (present)
function simulate(sdt) {
  for (const e of [...company.staff]) e.update(sdt);
  for (const r of company.rooms) r.update(company.staff.filter(e => e.room === r), sdt);
  for (const r of parts.values()) { const here = company.staff.filter(e => e.room === r); if (here.length || r === room) r.update(here, sdt, false); }   // Backrooms: Waende immer hoch; leere Teile ruhen (Lag bei vielen Teilen)
  if (backrooms) { autoReturn(sdt); checkExits(); checkPassages(); exploreTick(sdt); const cr = updateCrabs(sdt); cr.hunted.push(...updateCaptains(sdt), ...updateStills(sdt)); updateMonsters(sdt, cr); }
  cartTick(sdt);   // Golfcart faehrt auch im Institut (durchs Portal)
  if (pcUser() && !pcUser().task?.pc) closePC();   // aufgestanden oder anderer Auftrag: PC-Fenster zu
  if (camView && pcUser() !== camView.user) endCam();
  updateEntities(sdt);
  tick(sdt);
}

// Hauptmenue-Hintergrund: eigene Backrooms-Flaeche (eigener Zufall, nicht gespeichert), die Kamera gleitet schraeg hindurch
// und springt ab und zu mit Bildstoerung an eine andere Stelle
let menuRoom = null, menuPos = null, menuLeft = 0;
const menuCam = { x: 0, y: 0 };
function menuJump() {
  menuRoom ??= createOffice(backroomsMap(Math.floor(Math.random() * 1e9), MAIN));
  for (let i = 0; i < 200; i++) {   // freie Kachel mit Platz nach vorn suchen
    const x = 4 + Math.floor(Math.random() * (menuRoom.W - 40)), y = 4 + Math.floor(Math.random() * (menuRoom.H - 8));
    if (walkable(menuRoom, x, y)) { menuPos = { x, y }; break; }
  }
  menuPos ??= { ...menuRoom.spawn };
  menuLeft = 16;
  const m = document.getElementById('menu');
  m.classList.remove('glitch'); void m.offsetWidth; m.classList.add('glitch');   // Animation neu starten
}
function menuDrift(dt) {
  if (!menuPos || (menuLeft -= dt) <= 0 || menuPos.x > menuRoom.W - 6) menuJump();
  menuPos.x += dt * 1.1; menuPos.y += dt * 0.35;   // schraeg durch die Flaeche
  Object.assign(menuCam, toScreen(menuPos.x, menuPos.y, 20));
}

let last = performance.now();
// Vorzeichnen: Boden-Stuecke und Wand-Sprites erst rund um den Ausschnitt, dann den Rest der Karte nebenbei fertig malen,
// hoechstens ~8 ms pro Bild. Sonst wird beim Scrollen alles Neue auf einmal gezeichnet und es hakt.
const warmQueue = new WeakMap();   // Raum -> noch nicht gemalte Stuecke { x, y, w, h, bg | o }
function prewarm(V, ms = 8, any = false) {   // any: Reihenfolge egal (Ladebildschirm), spart die Suche nach dem Naechsten
  if (!room.paintBg || !V) return;
  let q = warmQueue.get(room);
  if (!q) {
    const CH = room.bgChunk, b = room.background;
    q = [];
    for (let y = 0; y < b.height; y += CH) for (let x = 0; x < b.width; x += CH) q.push({ x, y, w: CH, h: CH, bg: true });
    for (const o of room.objects) q.push({ x: o.ox ?? 0, y: o.oy ?? 0, w: o.cw ?? 1, h: o.ch ?? 1, o });
    q.total = q.length;
    warmQueue.set(room, q);
  }
  const end = performance.now() + ms, M = 600;
  const near = it => it.x < V.x + V.w + M && it.x + it.w > V.x - M && it.y < V.y + V.h + M && it.y + it.h > V.y - M;
  while (q.length && performance.now() < end) {
    let i = any ? q.length - 1 : q.findIndex(near);
    if (i < 0) i = q.length - 1;
    const it = q[i]; q[i] = q[q.length - 1]; q.pop();
    if (it.bg) room.paintBg({ x: it.x, y: it.y, w: 1, h: 1 }); else void it.o.canvas;
  }
}
// Ladebildschirm: ein Teil, der noch nicht ganz gezeichnet ist, wird erst komplett vorgezeichnet (sonst ruckelt das Umschauen).
// Spiel steht so lange still; true, solange noch geladen wird.
const loadScreen = Object.assign(document.createElement('div'), { id: 'loading', hidden: true, innerHTML: '<b>LÄDT …</b><div class="bar"><i></i></div>' });
document.body.append(loadScreen);
// Ganze Welt beim Spielstart (Nutzer): alle Teile erzeugen (schnell, ~20 ms je Teil) – das Vorzeichnen (~2 s je Teil) laeuft danach
// nebenbei im Spiel (warmWorld), sonst dauerte der Start minutenlang. Betritt jemand einen noch nicht fertigen Teil, malt warmUp ihn mit Ladebalken fertig.
let built = null;   // { list, i, open } – open: alle Teile erzeugt, i zaehlt dann die vorgezeichneten
function loadWorld() {
  if (built?.open) return false;
  if (!built) { company.brSeed ??= Math.floor(Math.random() * 1e9); built = { list: worldNames(), i: 0 }; }
  const end = performance.now() + 90;
  while (built.i < built.list.length && performance.now() < end) openPart(built.list[built.i++], true);
  if (built.i >= built.list.length) { Object.assign(built, { open: true, i: 0 }); return false; }
  loadScreen.hidden = false;
  loadScreen.querySelector('b').textContent = `WELT WIRD GEBAUT … ${built.i}/${built.list.length}`;
  loadScreen.querySelector('i').style.width = `${Math.round(100 * built.i / built.list.length)}%`;
  return true;
}
// je Bild ein paar ms an den noch nicht vorgezeichneten Teilen weitermalen, nah an der Haupthalle zuerst (worldNames ist danach sortiert)
function warmWorld(ms) {
  if (!built?.open) return;
  const end = performance.now() + ms, keep = room, none = { x: 0, y: 0, w: 0, h: 0 };
  while (built.i < built.list.length && performance.now() < end) {
    const r = parts.get(built.list[built.i]);
    if (r?.paintBg && !r.warmed) {
      room = r;
      try { prewarm(none, end - performance.now(), true); } finally { room = keep; }
      if (warmQueue.get(r).length) return;
      r.warmed = true;
    }
    built.i++;
  }
}
function warmUp() {
  if (ui.started && loadWorld()) return true;
  loadScreen.querySelector('b').textContent = 'LÄDT …';
  const q = room?.paintBg && !room.warmed && warmQueue.get(room);
  if (ui.started && room?.paintBg && !room.warmed && (!q || q.length)) {
    prewarm(viewRect, 90, true);
    const r = warmQueue.get(room);
    if (r.length) { loadScreen.hidden = false; loadScreen.querySelector('i').style.width = `${Math.round(100 * (1 - r.length / r.total))}%`; return true; }
  }
  if (room) room.warmed ||= !!room.paintBg && !warmQueue.get(room)?.length;
  loadScreen.hidden = true;
  return false;
}
// Rotes Draussen: ab und zu ein Geraeusch der leeren Vorstadt (sound.js sfx.street); Chance je Sekunde
const STREET = { car: 1 / 40, sprinkler: 1 / 30, chime: 1 / 22, buzz: 1 / 16 };
function ambience(dt) {
  if (!dt || !company.inBackrooms || room?.style !== 'draussen' || signalLost()) return;
  for (const k in STREET) if (Math.random() < STREET[k] * dt) sfx.street(k);
}
const inTunnel = () => company.staff.some(e => { const z = e.room === room && room.zone?.(Math.floor(e.x), Math.floor(e.y)); return z?.tunnel || z?.redview; });   // jemand sieht die Rote Stadt: Tunnel (Commercial) oder nahe der Glasfront (Bueros)
function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  const loading = warmUp();
  simulate(company.paused || ui.menu || loading ? 0 : dt * company.speed);   // Spielzeit (Pause / 1x-3x; Menue und Ladebildschirm halten an)
  ambience(company.paused || ui.menu || loading ? 0 : dt);
  if (room?.def?.lights.some(l => l.night) && room.night !== isNight()) { Object.assign(room, createOffice(litDef(room.name, room.def)), { night: isNight(), warmed: false }); warmQueue.delete(room); syncRoom(room, `br:${room.name}`); }   // Licht an/aus beim Ansehen
  music.play(ui.started && !signalLost() ? (company.inBackrooms ? (fear.chase ? 'chase' : inTunnel() ? 'redcity' : room.style ?? 'backrooms') : 'office') : null);   // Musik je nach Ort, in den Backrooms je Biom (erst nach Spielstart, nicht bei NO SIGNAL)
  sfx.cart(!company.paused && !ui.menu ? Math.max(0, ...carts.filter(c => c.room === room).map(c => c.v / 2)) : 0);   // lautestes Cart im Bild
  sfx.rover(!!ctl && !company.paused && !ui.menu && ctl.rover.path.length > 0);   // Motorgeraeusch, solange der gesteuerte Rover faehrt
  if (!ui.started) {   // Titelbild: Raum und Kamera nur fuers Zeichnen tauschen
    menuDrift(dt);
    const keep = { room, cam: { ...cam } };
    room = menuRoom; Object.assign(cam, menuCam);
    drawWorld(); present(); prewarm(viewRect);
    room = keep.room; Object.assign(cam, keep.cam);
  } else if (!loading) {
    moveCamera(dt);
    drawWorld();
    present();
    prewarm(viewRect);
    warmWorld(4);   // restliche Welt nebenbei vorzeichnen
  }
  updateUI();
  endFrame();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// Debug: game.step(sekunden) rechnet die Simulation in 50-ms-Schritten vor (auch wenn der Tab im Hintergrund ist)
window.game = { company, cam, get room() { return room; }, get def() { return def; }, ui, draw: () => { moveCamera(0); drawWorld(); present(); updateUI(); },
  step: s => { for (let i = 0; i < s * 20; i++) simulate(company.paused ? 0 : 0.05); },
  warmLeft: () => warmQueue.get(room)?.length ?? -1,
  build: (type, gx, gy) => { ui.build = type; tryBuild({ x: gx * M + 1, y: gy * M + 1 }); ui.build = null; } };
