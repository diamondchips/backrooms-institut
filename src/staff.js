// Angestellte: laufen selbst per Wegfindung, haben Rolle und Beduerfnisse, arbeiten ihre Auftragsliste der Reihe nach ab.
// Befehle per Klick (ui/main) gehen vor; ist ein Beduerfnis fast leer, gehen sie in jedem Fall. Bleibt es leer, sterben sie.
import { Player } from './player.js';
import { findPath, walkable } from './path.js';
import { company, earn, DAY_LEN, isSafe, SAFE_T, now, key, outage, isBroken, morale, spotOf2, repaired, useSupply, startExpedition, mkDoc } from './company.js';
import { portal } from './office.js';
import { roomMul } from './build.js';
import { PROPS } from './props.js';

export const ROLES = {
  // room: nur in diesem Raumtyp (build.js) arbeiten sie von selbst; per Klick angewiesen auch woanders
  forscher:   { name: 'Forscher',   suit: 'gruen', outfit: 'kittel',  room: 'labor',    work: 'bm', label: 'Forscht',      yields: { xp: 1 / 30 }, job: ['Forschen', 'An Laborbank und Mikroskop forschen: bringt Institut-XP (1 XP pro 30 s). Dabei wird manchmal etwas verschüttet (Pfütze).'] },   // Forschung bringt Institut-XP: 1 XP pro 30 s Arbeit
  verwaltung: { name: 'Verwaltung', suit: 'blau',  outfit: 'anzug',   room: 'buero',    work: 'd',  label: 'Verwaltet',    yields: { money: 1 }, job: ['Verwalten', 'Am Schreibtisch im Büro arbeiten: 1 $ pro Sekunde, je Raum-Stufe +25 %. Geht der Computer kaputt, sucht sie sich einen anderen.'] },     // 1 $ pro Sekunde (ganze Dollar)
  techniker:  { name: 'Techniker',  suit: 'rot',   outfit: 'overall', room: 'technik',  work: 'eq', label: 'Prüft Arbeitsplatz', yields: { upkeep: 0.15 }, job: ['Rundgang', 'Geht alle Computer und Schaltschränke der Etage ab und prüft jeden ein paar Sekunden. Geprüftes kann 45 Sekunden lang nicht kaputtgehen. Senkt die Stromrechnung.'] },   // workTask -> inspectTask
  erkunder:   { name: 'Erkunder',   suit: 'gelb',  outfit: 'kittel',  room: 'umkleide', work: 's',  label: 'Trainiert mit Ausrüstung', yields: {}, job: ['Training', 'Mit der Ausrüstung im Ausrüstungsraum trainieren: baut Stress ab und macht 5 Minuten lang „Trainiert“ (halber Stress, auch in den Backrooms).'] },
  hausmeister: { name: 'Hausmeister', suit: 'grau', outfit: 'overall', room: 'muell',   work: 'u',  label: 'Sortiert Müll', yields: {} },   // kein Beruf (ROLE_JOBS): putzt, fuellt Vorraete auf, bringt Tote in die Container
};

// Auftraege: jede Person macht genau einen (per Klick im Auftraege-Fenster). special = Sondereinsatz mit Freigabestufe:
// erst Antrag am Schreibtisch genehmigen (papers.js permitDoc), gilt bis Tagesende. once = einmalig, danach zurueck zum alten Auftrag.
export const JOBS = {
  beruf:       { name: 'Beruf',       desc: 'Arbeit der Rolle an ihren Möbeln: Verwalten (1 $/s), Forschen (Institut-XP), Technik warten (weniger Störungen), Training' },
  reparieren:  { name: 'Reparieren',  icon: 'techniker', desc: 'Kaputte Geräte und Schaltschränke reparieren' },
  putzen:      { name: 'Putzen',      icon: 'hausmeister', desc: 'Pfützen und Blut wegwischen (Dreck drückt die Stimmung). Nichts zu putzen: Vorräte auffüllen.' },
  auffuellen:  { name: 'Vorräte auffüllen', icon: 'hunger', desc: 'Automaten und Wasserspender aus den Vorräten auffüllen – leere kann niemand benutzen. Nichts aufzufüllen: putzen.' },
  leichen:     { name: 'Leichen',     icon: 'verletzt', special: 'I',   desc: 'Tote in den Müllraum ziehen (Tote beunruhigen alle in der Nähe)' },
  expedition:  { name: 'Expedition',  icon: 'portal', special: 'III', once: true, desc: 'Anzug an, am Portal warten, dann Portal öffnen – drüben steuerst du selbst' },
  forschung:   { name: 'Forschungsprojekt', icon: 'thermo', special: 'II', once: true, desc: 'An der Laborbank eine Messreihe zum genehmigten Thema aufnehmen – auswerten am Schreibtisch (Forschung)' },
};
// Welche Auftraege eine Rolle ueberhaupt kann, in der Startreihenfolge
export const ROLE_JOBS = {
  forscher:    ['beruf', 'forschung'],
  verwaltung:  ['beruf'],
  techniker:   ['reparieren', 'beruf'],
  erkunder:    ['beruf', 'expedition'],
  hausmeister: ['leichen', 'putzen', 'auffuellen'],   // kein Beruf: putzen, auffuellen, Tote wegbringen
};
// Name und Erklaerung eines Auftrags; "beruf" heisst je Rolle anders (ROLES.job)
export const jobInfo = (role, j) => (j === 'beruf' ? { ...JOBS.beruf, name: ROLES[role].job[0], desc: ROLES[role].job[1] } : JOBS[j]);
// Standard-Auftrag einer Rolle: der erste ohne Antrag (meist Beruf, beim Hausmeister Putzen)
const defJob = role => (ROLE_JOBS[role].includes('beruf') ? 'beruf' : ROLE_JOBS[role].find(j => !JOBS[j].special));
const TOPUP = 0.9, LOW = 0.4;   // in der Pause wird alles unter 90 % aufgefuellt; unter 40 % sinkt die Leistung (moodles)
const SEATED = 'rv';   // an Tisch und Fernseher wird auf einem Stuhl daneben gesessen (sonst saessen sie in der Luft)
// Automat/Wasserspender: Portionen je Geraet (company.portions[key]), aufgefuellt vom Hausmeister aus den Vorraeten
export const PORTIONS = 6;
export const portions = s => company.portions?.[key(s)] ?? PORTIONS;
const takePortion = s => { (company.portions ??= {})[key(s)] = portions(s) - 1; };
const SELF_FILL = 6;   // Sekunden extra, wenn man ohne Hausmeister selbst nachfuellt
const CHECK_T = 7, FIT = 300;   // Rundgang: Sekunden pro Pruefung; Training haelt FIT Sekunden
const DEATH_T = 60;   // so lange darf Hunger, Durst oder Energie leer sein, dann stirbt die Person
const NEAR_DEAD = 6, CORPSE_STRESS = 1 / 150, DRAG_SPEED = 0.45;
const ADRENALIN = 1.1;   // Tempo-Faktor, solange etwas jagt: kleiner Schub; im Sprint knapp schneller als das Wesen im Schnitt

// Eigenschaften: work = Leistungsfaktor, decay = schnellerer Verbrauch eines Beduerfnisses
export const TRAITS = {
  angst:    { name: 'Ängstlich',    desc: 'Schreckhaft, schläft schlecht.', decay: { ruhe: 1.5 } },
  kaffee:   { name: 'Kaffeejunkie', desc: 'Immer eine Tasse in der Hand.', work: 1.2, decay: { energie: 1.4 } },
  nacht:    { name: 'Nachteule',    desc: 'Kommt morgens schwer in Gang.', late: true },               // morgens langsam, nachmittags schnell
  fleiss:   { name: 'Fleißig',      desc: 'Arbeitet gern und viel.', work: 1.15, decay: { hunger: 1.2 } },
  gelassen: { name: 'Gelassen',     desc: 'Bringt so schnell nichts aus der Ruhe.', stress: 0.5 },
  mutig:    { name: 'Mutig',        desc: 'Geht dorthin, wo andere umkehren.', stress: 0.7, decay: { ruhe: 1.2 } },
};
// Auswirkungen in Worten, fuer Bewerbung und Personenfenster
export const traitEffects = t => [t.work && `arbeitet ${Math.round((t.work - 1) * 100)} % schneller`,
  t.stress && 'stresst weniger', t.late && 'morgens langsam, nachmittags schnell',
  ...Object.keys(t.decay ?? {}).map(k => `braucht mehr ${NEEDS[k].name}`)].filter(Boolean).join(', ');
const XP_LEVEL = 300, MAX_LEVEL = 5;   // Sekunden Arbeit pro Erfahrungsstufe

// 1 = gut, 0 = leer. decay pro Sekunde, at = Moebel zum Auffuellen
const SPRINT_DRAIN = 1 / 150;  // zusaetzlicher Energieverbrauch pro Sekunde Sprint (10 s Sprint = ~7 %)
// Automat (a) und Wasserspender (w) geben nur im Institut etwas, in den Backrooms sind sie nur Kulisse (Nutzer-Wunsch)
const inInstitute = r => company.rooms.includes(r);
// room: Raumtyp, in dem das Auffuellen schneller geht und danach "Erholt" gibt; pose: Animation dabei (player.js)
export const NEEDS = {
  energie: { name: 'Energie', decay: 1 / 1200, at: 'yn',  fill: 1 / 16, label: 'Ruht sich aus', room: 'ruhe',  pose: 'sleep' },
  hunger:  { name: 'Hunger',  decay: 1 / 1000, at: 'a',   fill: 1 / 8,  label: 'Isst etwas',    room: 'pause', pose: 'eat' },
  durst:   { name: 'Durst',   decay: 1 / 750,  at: 'w',   fill: 1 / 6,  label: 'Trinkt',        room: 'pause', pose: 'drink' },
  ruhe:    { name: 'Ruhe',    decay: 1 / 1800, at: 'rv',  fill: 1 / 11, label: 'Macht Pause',   room: 'pause', pose: 'sit' },
};
const STRESS = 1 / 600;   // zusaetzlicher Ruhe-Verlust pro Sekunde Arbeit
const AWAY = 0.15;        // in den Backrooms sinken die Beduerfnisse nur sehr langsam
const ROOM_BONUS = 1.6, RESTED = 200;   // schneller auffuellen im passenden Raum; so lange haelt "Erholt" (s)

// Pausen-Tipp: wie lange haelt eine Person nach der Pause (90 %), bis das erste Beduerfnis unter 40 % faellt? Durchschnitt aller
export function breakTip() {
  if (!company.staff.length) return null;
  const last = e => Math.min(...Object.entries(NEEDS).map(([k, n]) => {
    const tr = TRAITS[e.trait];
    let rate = n.decay * (tr.decay?.[k] ?? 1) * (k === 'energie' && company.skills.kaffee ? 0.7 : 1);
    if (k === 'ruhe') rate += STRESS * (e.strange ? 2 : 1) * (tr.stress ?? 1) * (company.skills.laerm ? 0.6 : 1);   // Arbeit stresst
    return (TOPUP - LOW) / rate;
  }));
  const every = company.staff.reduce((s, e) => s + last(e), 0) / company.staff.length;
  return { every, n: Math.ceil(DAY_LEN / every) };
}

// Zustaende wie Moodles: schlechte in Stufe 1-3, gute ohne Stufe. mul = Faktor auf die Arbeitsleistung
const BAD = {
  energie: ['Müde', 'Sehr müde', 'Erschöpft'], hunger: ['Hungrig', 'Sehr hungrig', 'Am Verhungern'],
  durst: ['Durstig', 'Sehr durstig', 'Ausgetrocknet'], ruhe: ['Angespannt', 'Gestresst', 'Am Ende'],
};
const BAD_ICON = { energie: 'energie', hunger: 'hunger', durst: 'durst', ruhe: 'stress' };
const LOSS = [0.9, 0.7, 0.45];
const pct = f => `${f > 1 ? '+' : '−'}${Math.round(Math.abs(f - 1) * 100)} %`;
export function moodles(e) {
  const list = [];
  for (const k of Object.keys(NEEDS)) {
    const v = e.needs[k], lv = v < 0.05 ? 3 : v < 0.2 ? 2 : v < 0.4 ? 1 : 0;
    if (lv) list.push({ icon: BAD_ICON[k], name: BAD[k][lv - 1], lv, mul: LOSS[lv - 1], text: `Arbeit ${pct(LOSS[lv - 1])}${k === 'energie' && lv > 1 ? ', langsamer' : ''}${k === 'ruhe' && lv === 3 ? ', droht Zusammenbruch' : ''}` });
  }
  if (e.dying > 0) list.push({ icon: 'verletzt', name: 'Lebensgefahr', lv: 3, mul: 0.3, text: `stirbt in ${Math.ceil(DEATH_T - e.dying)} s, wenn nichts passiert` });
  if (e.hurt) list.push({ icon: 'verletzt', name: 'Verletzt', lv: 2, mul: 0.5, text: `Arbeit −50 %, hinkt (noch ${e.hurt} T.)` });
  if (!e.hurt && Object.values(e.needs).every(v => v >= 0.7)) list.push({ icon: 'motiviert', name: 'Motiviert', good: true, mul: 1.2, text: 'Gut versorgt: Arbeit +20 %' });
  if (outage(company.rooms.indexOf(e.room))) list.push({ icon: 'strom', name: 'Kein Strom', lv: 2, mul: 0.5, text: 'Arbeit −50 % (Stromausfall auf der Etage)' });
  const mo = morale();   // Stimmung im Institut wirkt auf alle
  if (mo < 40) list.push({ icon: 'stress', name: mo < 20 ? 'Miese Stimmung' : 'Schlechte Stimmung', lv: mo < 20 ? 2 : 1, mul: mo < 20 ? 0.7 : 0.85, text: `Arbeit ${mo < 20 ? '−30' : '−15'} % (Zufriedenheit ${mo} %)` });
  if (mo >= 75) list.push({ icon: 'motiviert', name: 'Gute Stimmung', good: true, mul: 1.1, text: `Arbeit +10 % (Zufriedenheit ${mo} %)` });
  if (e.adrenalin > 0) list.push({ icon: 'stress', name: 'Adrenalin', good: true, mul: 1, text: `Wird verfolgt: ${Math.round((ADRENALIN - 1) * 100)} % schneller, Müdigkeit egal` });
  if (e.rested > 0) list.push({ icon: 'erholt', name: 'Erholt', good: true, mul: 1.15, text: `Arbeit +15 % (${Math.ceil(e.rested)} s)` });
  if (e.fit > 0) list.push({ icon: 'erkunder', name: 'Trainiert', good: true, mul: 1, text: `Stress −50 % (${Math.ceil(e.fit)} s)` });
  return list;
}
export const workMul = e => moodles(e).reduce((f, m) => f * m.mul, 1);
const tag = (t, icon, pose) => t && Object.assign(t, { icon, pose });

// Naechstes begehbares Feld um (x, y), auf dem niemand steht oder hinlaeuft (Wegziel); ignore: diese Personen zaehlen nicht
const goal = o => o.task?.path?.at(-1) ?? { x: Math.floor(o.x), y: Math.floor(o.y) };
export function freeTileNear(room, x, y, ignore = [], ok = () => true) {
  const taken = (a, b) => company.staff.some(o => !ignore.includes(o) && o.room === room && goal(o).x === a && goal(o).y === b);
  for (let r = 0; r <= 4; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const a = x + dx, b = y + dy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) === r && walkable(room, a, b) && ok(a, b) && !taken(a, b)) return { x: a, y: b };
  }
  return null;
}

const FIRST = ['Anna', 'Ben', 'Clara', 'David', 'Eva', 'Felix', 'Greta', 'Hans', 'Ida', 'Jonas', 'Karl', 'Lena', 'Max', 'Nora', 'Otto', 'Paula'];
const LAST = ['Becker', 'Fischer', 'Hoffmann', 'Kaiser', 'Lang', 'Meyer', 'Neumann', 'Richter', 'Schulz', 'Vogel', 'Wolf', 'Zimmer'];
const pick = a => a[Math.floor(Math.random() * a.length)];
// Faehigkeiten 1-5: je eine zaehlt fuer eine Rolle und eine Arbeit (Tempo 90-130 %)
export const randomPerson = () => ({ name: `${pick(FIRST)} ${pick(LAST)}`, pnr: String(1000 + Math.floor(Math.random() * 9000)), trait: pick(Object.keys(TRAITS)) });

export class Employee extends Player {
  constructor(x, y, room, role, person = randomPerson()) {
    super(x, y, room);
    this.collide = false;                         // Weg meidet Waende; so koennen sie sich auf Stuehle setzen
    this.name = person.name;                      // angezeigter Name, ggf. Spitzname
    this.realName = person.realName ?? person.name;
    this.pnr = person.pnr;
    this.strange = !!person.strange;
    this.trait = TRAITS[person.trait] ? person.trait : pick(Object.keys(TRAITS));
    this.xp = person.xp ?? 0;
    this.hurt = person.hurt ?? 0;   // verbleibende Tage mit halber Leistung
    this.needs = Object.fromEntries(Object.keys(NEEDS).map(k => [k, 0.6 + Math.random() * 0.4]));
    this.rested = 0;                 // Sekunden "Erholt" (nach Pause im passenden Raum)
    this.task = null; this.next = null; this.order = null;
    this.jobs = [(person.jobs ?? []).find(j => ROLE_JOBS[role].includes(j) && !JOBS[j].special) ?? defJob(role)];   // genau ein Auftrag, per Klick gesetzt
    this.breakDue = false;           // feste Pause der Firma: beim naechsten Aufgabenwechsel alles auffuellen
    this.dying = 0;                  // Sekunden, die ein lebenswichtiges Beduerfnis schon leer ist
    this.suited = false;             // Schutzanzug an (nur in den Backrooms)
    this.portal = null;              // Portalschwelle, solange die Figur durchs Portal geht/kommt (blendet aus/ein)
    this.setRole(role);
  }

  setRole(role) {
    if (this.role && this.role !== role) this.jobs = [defJob(role)];   // neue Rolle = deren Beruf
    this.role = role; this.suit = ROLES[role].suit; this.outfit = ROLES[role].outfit; this.drop();
  }

  // aktuelle Aufgabe abbrechen und reservierten Platz freigeben
  drop() {
    if (this.task?.spot?.usedBy === this) this.task.spot.usedBy = null;
    this.atPortal = false;           // nicht mehr in der Wartegruppe am Portal
    this.task = null;
    this.drag = null;   // gezogene Leiche bleibt liegen, wo sie ist
  }

  draw(ctx) {
    // an der Portaltuer: verschwindet im Licht bzw. taucht daraus auf (1 Kachel vor der Schwelle bis 1 dahinter)
    const a = this.portal ? Math.max(0, Math.min(1, this.y - this.portal.y + 0.5)) : 1;
    if (a <= 0) return;
    ctx.globalAlpha = a;
    super.draw(ctx);
    ctx.globalAlpha = 1;
  }

  // Bett, auf dem die Figur gerade schlaeft (am Ziel angekommen), sonst null
  get bed() {
    const t = this.task;
    return this.pose === 'sleep' && t?.spot?.bed && t.i >= t.path.length ? t.spot.bed : null;
  }

  get status() { return this.task?.label ?? 'Wartet'; }
  // Symbol der aktuellen Taetigkeit (icons.js); unterwegs zu einem Ziel schon das Ziel-Symbol
  get icon() {
    const t = this.task;
    return t?.icon ?? (t && t.i < t.path.length ? 'walk' : 'wait');
  }
  get level() { return Math.min(MAX_LEVEL, Math.floor(this.xp / XP_LEVEL)); }
  // Tempo fuer eine Arbeit: Faehigkeit, Zustaende, Eigenschaft
  get stressMul() { return this.fit > 0 ? 0.5 : 1; }   // "Trainiert": halber Stress
  jobMul() { return workMul(this) * (TRAITS[this.trait].work ?? 1) * (this.strange ? 0.5 : 1); }
  // Bonus des Raums, in dem die Person gerade arbeitet (zusammengelegt / aufgewertet)
  get roomMul() { const s = this.task?.spot; return s ? roomMul(this.room.zone?.(s.x, s.y)) : 1; }

  // Weg zum naechsten freien Platz (Moebeltypen als String oder Liste von Plaetzen); act(dt) gibt true zurueck, wenn fertig
  use(chars, label, dur, act, then) {
    const list = typeof chars === 'string' ? this.room.spots.filter(s => chars.includes(s.ch)) : chars;
    const free = list.filter(s => !s.usedBy || s.usedBy === this);
    const next = (s, x, y) => Math.abs(s.x - x) + Math.abs(s.y - y) === 1;
    const near = (x, y) => !'+D'.includes(this.room.at(x, y)) && free.find(s => !SEATED.includes(s.ch) && next(s, x, y));   // nicht im Durchgang stehen bleiben
    const front = (x, y) => free.find(s => s.ch === 'd' && s.x === x && s.y === y - 1);   // Schreibtisch: auf den Stuhl davor bzw. davor stehen, Blick zum PC
    const chair = (x, y) => this.room.at(x, y) === 'c' && free.find(s => SEATED.includes(s.ch) && next(s, x, y));   // Tisch/Fernseher: nur auf einem Stuhl daneben sitzen
    const path = !free.length ? null : (free.some(s => s.ch === 'd') && findPath(this.room, this, front))
      || (free.some(s => SEATED.includes(s.ch)) && findPath(this.room, this, chair)) || findPath(this.room, this, near);
    if (!path) return null;
    const end = path.at(-1) ?? { x: Math.floor(this.x), y: Math.floor(this.y) };
    const spot = front(end.x, end.y) || chair(end.x, end.y) || near(end.x, end.y);
    if (!spot) return null;
    spot.usedBy = this;
    return { label, spot, path, i: 0, t: 0, dur, act, then };
  }

  // Steht er in jemandem, der schon dort war (oder an einem Moebel arbeitet)? Dann weicht er aus.
  crowded() {
    const me = company.staff.indexOf(this);
    return company.staff.some((o, i) => o !== this && o.room === this.room && !o.held && Math.hypot(o.x - this.x, o.y - this.y) < 0.4
      && o.task && o.task.i >= o.task.path.length && (o.task.spot || i < me));
  }
  goTo(x, y, label = 'Geht hin') {
    const path = findPath(this.room, this, (a, b) => a === x && b === y);
    return path && { label, path, i: 0, t: 0, dur: 0.5 };
  }

  wander() {
    if (this.exploring) return { label: 'Wartet (Klick auf Boden = hingehen)', path: [], i: 0, t: 0, dur: 1 };   // in den Backrooms steuerst du
    const x = Math.floor(this.x) + Math.round(Math.random() * 6 - 3), y = Math.floor(this.y) + Math.round(Math.random() * 6 - 3);
    if (!walkable(this.room, x, y)) return { label: 'Wartet', path: [], i: 0, t: 0, dur: 1.5 };
    const t = this.goTo(x, y, 'Schlendert herum');
    if (t) t.dur = 2 + Math.random() * 3;
    return t ?? { label: 'Wartet', path: [], i: 0, t: 0, dur: 1.5 };
  }

  // Beduerfnis auffuellen; im passenden Raum (Pausen-/Ruheraum) schneller und danach "Erholt"
  fill(k) {
    return dt => {
      const s = this.task?.spot, good = s && this.room.zone?.(s.x, s.y)?.type === NEEDS[k].room;
      this.needs[k] = Math.min(1, this.needs[k] + NEEDS[k].fill * dt * (good ? ROOM_BONUS * roomMul(this.room.zone(s.x, s.y)) : 1));
      if (this.needs[k] >= 1 && good) this.rested = RESTED;
      if (this.needs[k] >= 1 && k === 'durst' && Math.random() < 0.35) this.mess('pfuetze');   // verschuettet: Arbeit fuer den Hausmeister
      return this.needs[k] >= 1;
    };
  }

  // lieber im passenden Raum (Bonus), sonst das naechste freie Moebel
  // Essen/Trinken nimmt eine Portion aus Automat bzw. Wasserspender; sind alle leer, fuellt man selbst nach (dauert, kostet Vorraete)
  needTask(k) {
    const n = NEEDS[k], food = k === 'hunger' || k === 'durst';
    if (food && !inInstitute(this.room)) return null;
    const all = this.room.spots.filter(s => n.at.includes(s.ch) && (!food || portions(s) > 0));
    const good = all.filter(s => this.room.zone?.(s.x, s.y)?.type === n.room);
    const t = (good.length && this.use(good, n.label, 40, this.fill(k))) || this.use(all, n.label, 40, this.fill(k));
    if (t && food) takePortion(t.spot);
    if (t || !food) return tag(t, k, n.pose);
    if (!useSupply()) return null;   // ohne Vorraete kein Essen und Trinken
    let wait = SELF_FILL;   // kein Hausmeister da: erst selbst aus dem Lager nachfuellen
    const fill = this.fill(k), self = this.use(n.at, `Füllt selbst nach (${n.label.toLowerCase()})`, 40 + SELF_FILL, dt => (wait -= dt) > 0 ? false : fill(dt));
    return tag(self, k, n.pose);
  }
  workTask(spots = this.workSpots(), dur = 25) {
    if (this.role === 'techniker') return this.inspectTask();
    const t = this.use(spots, ROLES[this.role].label, dur, dt => { this.work(dt); }), end = t?.path.at(-1) ?? this;
    if (t) t.work = true;   // wird abgebrochen, wenn der Platz kaputtgeht
    return tag(t, this.role, this.room.at(Math.floor(end.x), Math.floor(end.y)) === 'c' ? 'type' : 'work');   // auf dem Stuhl: sitzt und tippt
  }
  // Techniker-Rundgang: zum am laengsten ungeprueften Computer/Schaltschrank der Etage, ein paar Sekunden pruefen -> SAFE_T s sicher
  inspectTask() {
    const at = s => company.checked?.[key(s)] ?? 0;
    const todo = this.room.spots.filter(s => 'dmqe'.includes(s.ch) && !isBroken(s) && !isSafe(s)).sort((a, b) => at(a) - at(b));
    for (const s of todo.slice(0, 4)) {
      const path = this.pathNear(s);
      if (!path) continue;
      return { label: ROLES.techniker.label, icon: 'techniker', pose: 'work', path, i: 0, t: 0, dur: CHECK_T, look: s,
        act: dt => { this.target = Math.atan2(s.y + 0.5 - this.y, s.x + 0.5 - this.x); this.work(dt); return false; },
        then: () => { (company.checked ??= {})[key(s)] = now() + SAFE_T; company.pop?.(this, '✓ geprüft', '#8fe070'); } };
    }
    return null;   // alles geprueft: herumstehen
  }
  // Hausmeister: Automat/Wasserspender, der am leersten ist, aus den Vorraeten auffuellen
  refillJob() {
    if (!inInstitute(this.room)) return null;
    const low = this.room.spots.filter(s => 'aw'.includes(s.ch) && portions(s) <= PORTIONS / 2 && !s.usedBy).sort((a, b) => portions(a) - portions(b));
    if (!low.length || company.supplies < 1) return null;
    const t = this.use(low.slice(0, 1), 'Füllt Vorräte auf', 4, null, () => {
      const s = t.spot;
      let n = 0;
      while (portions(s) + n < PORTIONS && useSupply()) n++;
      company.portions[key(s)] = portions(s) + n;
      if (n) company.pop?.(this, `+${n} ${s.ch === 'a' ? 'Essen' : 'Wasser'}`, '#f0c43a');
    });
    (company.portions ??= {});
    return tag(t, 'hunger', 'work');
  }

  // Arbeitsplaetze der Rolle, aber nur im passenden Raum (keine Verwaltung am PC im Portalraum)
  workSpots() {
    const r = ROLES[this.role];
    return this.room.spots.filter(s => r.work.includes(s.ch) && !isBroken(s) && this.room.zone?.(s.x, s.y)?.type === r.room);   // kaputte Computer sind gesperrt
  }

  // Auftrag per Klick auf ein bestimmtes Moebel: passendes Beduerfnis auffuellen, Arbeitsplatz der Rolle nutzen, sonst kurz hingehen
  orderSpot(spot) {
    const k = Object.keys(NEEDS).find(n => NEEDS[n].at.includes(spot.ch) && (inInstitute(this.room) || !'aw'.includes(spot.ch)));
    if ((k === 'hunger' || k === 'durst') && portions(spot) < 1) { company.notify(`${spot.ch === 'a' ? 'Der Automat' : 'Der Wasserspender'} ist leer – der Hausmeister muss auffüllen.`, 'warn'); return null; }
    if (k) { const t = this.use([spot], NEEDS[k].label, 40, this.fill(k)); if (t && (k === 'hunger' || k === 'durst')) takePortion(spot); return tag(t, k, NEEDS[k].pose); }
    if (ROLES[this.role].work.includes(spot.ch)) {
      if (isBroken(spot)) { company.notify('Kaputt – erst reparieren lassen.', 'warn'); return null; }
      return this.workTask([spot], 40);
    }
    return tag(this.use([spot], 'Sieht nach', 3), 'eye');
  }

  work(dt) {
    // Zustaende (moodles) bestimmen die Leistung; "seltsame" Leute (gefaelschte Bewerbung) schaffen nur die Haelfte
    const tr = TRAITS[this.trait], late = tr.late ? (company.time > DAY_LEN / 2 ? 1.3 : 0.8) : 1;
    const f = dt * workMul(this) * (this.strange ? 0.5 : 1) * (tr.work ?? 1) * late * (1 + 0.1 * this.level) * this.roomMul;
    const y = ROLES[this.role].yields;
    this.pay = (this.pay ?? 0) + (y.money ?? 0) * f;   // nur ganze Dollar auszahlen, mit "+1 $" ueber dem Kopf
    if (this.pay >= 1) { const n = Math.floor(this.pay); this.pay -= n; earn(n); company.pop?.(this, `+${n} $`); }
    company.upkeep += (y.upkeep ?? 0) * f;
    if (this.role === 'forscher' && Math.random() < dt / 200) this.mess('pfuetze');   // Forschen: mal kippt etwas um – Arbeit fuer den Hausmeister
    if (this.role === 'erkunder') { this.fit = FIT; this.needs.ruhe = Math.min(1, this.needs.ruhe + dt / 90); }   // Training baut Stress ab, danach "Trainiert"
    this.research = (this.research ?? 0) + (y.xp ?? 0) * f;   // Forscher: ganze Institut-XP mit "+1 XP"
    if (this.research >= 1) { this.research--; earn(0, 1); company.pop?.(this, '+1 XP', '#7fb4ff'); }
    this.xp += dt * (company.skills.kurs ? 2 : 1);
    const stress = this.role === 'erkunder' ? 0 : STRESS * dt * (this.strange ? 2 : 1) * (tr.stress ?? 1) * (company.skills.laerm ? 0.6 : 1) * this.stressMul;   // seltsame stressen schneller
    this.needs.ruhe = Math.max(0, this.needs.ruhe - stress);
  }

  hazmat() { return this.lead ? 'gruen' : 'gelb'; }   // Schutzanzug: Leitung der Expedition gruen, alle anderen gelb

  // Expedition: Anzug anziehen, vor dem Portal aufstellen und warten, bis alle mit Auftrag "Expedition" da sind
  // und der Spieler das Portal oeffnet, dann gemeinsam hindurch (drueben steuert der Spieler)
  expeditionTask() {
    const P = this.room.spots.find(s => s.ch === 'P');
    const group = () => company.staff.filter(o => o.jobs[0] === 'expedition' && !o.exploring);
    const ready = () => { const g = group(); return !g.some(o => !o.atPortal) && portal.open >= 1; };
    const wait = () => {
      if (!P) return null;
      // Golfcart im Antrag: im Portalraum einsteigen (main.js cartTick setzt ihn auf den Sitz), dann faehrt das Cart durchs Portal
      const c = this.cartTrip && company.carts.find(c => c.room === this.room && !c.enter && (c.driver === this || c.passenger === this || !c.driver || !c.passenger));
      const ride = c && this.goTo(Math.floor(c.x), Math.floor(c.y), 'Steigt ins Golfcart');
      if (ride) {
        this.boarding = c;
        return tag(Object.assign(ride, { spot: P, dur: Infinity, act: () => { this.atPortal = this.cart === c; return this.atPortal && ready(); },
          then: () => { c.enter = P; this.next = () => ({ label: 'Fährt durchs Portal', icon: 'portal', path: [], i: 0, t: 0, dur: Infinity }); } }), 'portal');
      }
      const lane = this.cartTrip ? [-1, 1, -2, 2, -3] : [0, -1, 1, -2, 2];   // mit Golfcart die Spur vor dem Portal frei lassen (sonst faehrt es sie um)
      const k = Math.max(0, group().indexOf(this)), x = P.x + lane[k % 5], y = P.y + 1 + Math.floor(k / 5);   // nebeneinander, nicht auf einem Platz
      const t = (walkable(this.room, x, y) && this.goTo(x, y, 'Wartet am Portal')) || this.goTo(P.x, P.y + 1, 'Wartet am Portal');
      let told = '';
      return t && tag(Object.assign(t, { spot: P, dur: Infinity, act: () => {
        this.atPortal = true;
        const g = group(), miss = g.filter(o => !o.atPortal);
        const msg = miss.length ? `Am Portal: warten noch auf ${miss.map(o => o.name).join(', ')}.` : `Alle für die Expedition sind am Portal – Portal anklicken zum Öffnen.`;
        if (g.find(o => o.atPortal) === this && !portal.want && msg !== told) { told = msg; company.notify(msg, 'warn'); }   // nur einer meldet
        return !miss.length && portal.open >= 1;
      }, then: () => { this.next = () => this.enterTask(P); } }), 'portal');
    };
    // Ausruestung (kit, aus dem Antrag) steckt im Koffer: nach dem Anzug am Regal abholen
    const kase = () => {
      if (!this.kit?.length || this.hasCase) return wait();   // ohne Ausruestung kein Koffer
      const t = this.use('h', 'Holt Ausrüstungskoffer', 2, null, () => { this.hasCase = true; this.next = wait; });
      if (!t) { this.hasCase = true; return wait(); }   // kein Regal erreichbar: Koffer liegt bereit
      return tag(t, 'erkunder', 'work');
    };
    if (this.cart) return wait();   // sitzt schon im Golfcart (Auftrag unterbrochen, z. B. durch Bauen): weiter warten
    const load = this.loadCart();   // zuerst die Ladung aus dem Antrag (expedition.js) aufs Golfcart, dann umziehen
    if (load) return load;
    if (this.prePause && !this.suited) {   // nach dem Beladen noch einmal essen, trinken, ausruhen – drueben gibt es nichts
      this.prePause = false;
      const t = this.refill();
      if (t) { company.pop?.(this, 'Pause vor der Expedition'); return t; }
    }
    if (this.suited) return kase();
    const suit = this.use('s', 'Zieht Schutzanzug an', 3, null, () => { this.suited = true; this.next = kase; });
    if (!suit) { this.suited = true; return kase(); }   // kein Anzugstaender: Anzug liegt bereit
    return tag(suit, 'erkunder', 'work');
  }

  // this.fetch = Arten, die er aufs Golfcart bringen soll: hingehen, aufheben, zum Cart, aufladen. Nicht (mehr) da = ueberspringen.
  loadCart() {
    const k = this.fetch?.[0], c = company.carts.find(c => c.home);   // das Cart im Portalraum
    if (!k || !c || c.room !== this.room) { if (this.fetch?.length) this.fetch = []; return null; }
    const again = () => { this.next = () => this.expeditionTask(); };
    if (this.prop === k) {
      const t = this.goTo(Math.floor(c.x), Math.floor(c.y), 'Bringt es zum Golfcart');
      if (!t) { this.fetch.shift(); return null; }
      return tag(Object.assign(t, { then: () => { company.propCmd(this, 'aufladen'); if (!this.prop) this.fetch.shift(); else { this.fetch = []; company.propCmd(this, 'hinlegen'); } again(); } }), 'cart', 'work');
    }
    if (this.prop) return null;   // haelt etwas anderes: nicht beladen
    const f = `f${company.rooms.indexOf(this.room)}`, mine = p => company.staff.some(o => o !== this && o.task?.fetching === p);
    const p = (company.props ?? []).filter(p => p.kind === k && !p.up && p.at === f && !mine(p)).sort((a, b) => Math.hypot(a.x - this.x, a.y - this.y) - Math.hypot(b.x - this.x, b.y - this.y))[0];
    const t = p && findPath(this.room, this, (a, b) => Math.abs(a - Math.floor(p.x)) + Math.abs(b - Math.floor(p.y)) <= 1);
    if (!t) { this.fetch.shift(); return this.loadCart(); }
    return tag({ label: `Holt ${PROPS[k]} fürs Golfcart`, path: t, i: 0, t: 0, dur: 0.6, fetching: p,
      then: () => { if (company.props.includes(p)) company.propCmd(this, 'aufheben', p); if (this.prop !== k) this.fetch.shift(); again(); } }, 'cart', 'work');
  }

  // ueber die Schwelle in die Tueroeffnung hinein; dort ist die Figur ganz ausgeblendet
  enterTask(P) {
    this.portal = P;
    return { label: 'Geht durchs Portal', icon: 'portal', spot: P, path: [{ x: P.x, y: P.y }, { x: P.x, y: P.y - 1 }], i: 0, t: 0, dur: 0, then: () => startExpedition(this) };
  }

  // Rueckkehr: aus der Tueroeffnung heraus auf die Schwelle, dann den Anzug ausziehen; danach weiter
  exitTask() {
    const P = this.portal ?? this.room.spots.find(s => s.ch === 'P'), after = this.next;
    this.portal = P;
    return P && { label: 'Kommt aus dem Portal', icon: 'portal', path: [{ x: P.x, y: P.y }], i: 0, t: 0, dur: 0, then: () => {
      this.portal = null;
      this.next = () => this.undressTask(after);
    } };
  }

  undressTask(after) {
    const t = this.use('s', 'Zieht Schutzanzug aus', 3, null, () => { this.suited = this.lead = false; this.next = after; });
    if (!t) { this.suited = this.lead = false; return after?.(); }   // kein Ausruestungsplatz: Anzug gilt als abgelegt
    return tag(t, 'erkunder', 'work');
  }

  // ---------- Arbeiten nach Prioritaet (JOBS) ----------
  // task.claim = woran jemand gerade arbeitet (Geraet, Leiche) – so gehen nicht zwei Leute zum selben
  claimed(c) { return company.staff.some(o => o !== this && o.task?.claim === c); }

  // reparieren: naechstes kaputtes Geraet der Etage, Stromausfall zuerst
  repairJob() {
    const f = company.rooms.indexOf(this.room);
    const todo = company.broken.filter(k => k.startsWith(`${f}:`) && !this.claimed(k)).map(spotOf2).filter(Boolean).sort((a, b) => (b.ch === 'e') - (a.ch === 'e'));
    for (const s of todo) { const t = this.repairTask(s); if (t) return t; }
    return null;
  }
  repairTask(s) {
    const k = key(s);
    if (!isBroken(s)) return null;
    let p = 0;
    const t = this.use([s], 'Repariert', Infinity, dt => (p += dt * this.jobMul('reparieren')) >= 6, () => {
      if (!isBroken(s)) return;
      repaired(k);
      this.xp += 10;
      company.notify(s.ch === 'e' ? `${this.name} hat den Strom wieder angeschaltet.` : `${this.name} hat das Gerät repariert.`, 'good');
    });
    return t && Object.assign(tag(t, 'techniker', 'kneel'), { claim: k });
  }

  // Dreck auf der eigenen Kachel hinterlassen
  mess(kind) {
    company.dirt.push({ f: company.rooms.indexOf(this.room), x: this.x + Math.random() * 0.4 - 0.2, y: this.y + Math.random() * 0.4 - 0.2, kind });
  }
  // naechster Dreck/naechste Leiche auf der Etage, die noch niemand bearbeitet
  nearest(list) {
    const f = company.rooms.indexOf(this.room);
    return list.filter(o => o.f === f && !this.claimed(o)).sort((a, b) => Math.hypot(a.x - this.x, a.y - this.y) - Math.hypot(b.x - this.x, b.y - this.y));
  }
  pathNear(o) { return findPath(this.room, this, (x, y) => Math.abs(x - Math.floor(o.x)) + Math.abs(y - Math.floor(o.y)) <= 1); }

  // putzen: hingehen, knien, wischen
  cleanJob() {
    for (const d of this.nearest(company.dirt).slice(0, 5)) {
      const path = this.pathNear(d);
      if (!path) continue;
      let p = 0;
      return { label: d.kind === 'blut' ? 'Wischt Blut weg' : 'Wischt eine Pfütze auf', icon: 'hausmeister', pose: 'kneel', claim: d, path, i: 0, t: 0, dur: Infinity,
        act: dt => (p += dt * this.jobMul('putzen')) >= 4,
        then: () => { const i = company.dirt.indexOf(d); if (i >= 0) company.dirt.splice(i, 1); this.xp += 3; } };
    }
    return null;
  }
  // leichen: zur Leiche, packen, langsam zu einem freien Muellcontainer im Muellraum ziehen (1 Leiche je Container, nachts geleert)
  // shortcut: nur auf derselben Etage wie der Muellraum; Treppe mit Leiche gibt es nicht
  corpseJob() {
    const full = company.binsFull ??= [];
    const bins = this.room.spots.filter(s => s.ch === 'g' && this.room.zone?.(s.x, s.y)?.type === 'muell' && !full.includes(key(s)));
    if (!bins.length) return null;
    for (const c of this.nearest(company.corpses).slice(0, 3)) {
      const path = this.pathNear(c);
      if (!path) continue;
      return { label: `Packt ${c.name} an`, icon: 'hausmeister', pose: 'kneel', claim: c, path, i: 0, t: 0, dur: 2, then: () => {
        this.drag = c;
        this.next = () => {
          const t = this.use(bins, `Zieht ${c.name} in den Müllraum`, 2, null, () => {
            const i = company.corpses.indexOf(c);
            if (i >= 0) company.corpses.splice(i, 1);
            this.drag = null; this.xp += 10;
            company.binsFull.push(key(t.spot));
            company.notify(`${this.name} hat ${c.name} in einen Müllcontainer geworfen.`);
          });
          if (!t) this.drag = null;
          return t && Object.assign(tag(t, 'hausmeister', 'work'), { claim: c });
        };
      } };
    }
    return null;
  }
  // Notfall: etwas ist fast leer (unter `below`), dann alles auffuellen
  pauseJob(below) {
    if (!Object.values(this.needs).some(v => v < below)) return null;
    return this.refill();
  }
  // knappstes Beduerfnis zuerst, danach das naechste, bis alles ueber TOPUP ist
  refill() {
    const low = Object.keys(this.needs).filter(k => this.needs[k] < TOPUP).sort((a, b) => this.needs[a] - this.needs[b]);
    for (const k of low) {
      const t = this.needTask(k);
      if (t) return Object.assign(t, { then: () => { this.next = () => this.refill(); } });
    }
    return null;
  }

  // Forschungsprojekt: Messreihe an der Laborbank, danach Auswertung als Mappe auf dem Schreibtisch
  researchTask() {
    const t = this.use('b', `Projekt ${this.topic}`, 15, null, () => {
      mkDoc('curve', this.name, this.topic);
      company.notify(`${this.name}: Messreihe ${this.topic} fertig – liegt auf dem Schreibtisch.`, 'good');
      this.finishOnce();
    });
    return tag(t, 'forscher', 'work');
  }
  // Einmal-Sonderauftrag erledigt: Genehmigung verbraucht, zurueck zum Auftrag von vorher
  finishOnce() {
    if (this.permits) delete this.permits[this.jobs[0]];
    // zurueck in den Vorrat, was nicht drueben geblieben ist; Klebeband ist verbraucht
    for (const k of this.kit ?? []) if (k === 'lampe' || k === 'handkamera' || (k === 'rover' && (!this.rover || this.rover === 'hand')) || (k === 'kamera' && !this.camOut) || (k === 'kabel' && !this.kabelOut)) company.gear[k]++;
    this.cartTrip = false; this.fetch = null; this.prePause = false;
    this.lamp = this.steering = false; this.tape = this.tapeEnd = this.tapeLen = this.rover = this.roverBat = this.lampBat = null; this.kit = null; this.hasCase = false; this.camOut = this.kabelOut = this.handcam = false; this.camBat = this.camMem = null;   // Ausruestung wird mit dem Auftrag abgegeben
    this.jobs = [this.prevJob ?? defJob(this.role)];
  }

  jobTask(job) {
    const body = this.role === 'hausmeister' && this.corpseJob();   // Tote gehen beim Hausmeister immer vor
    if (body) return body;
    return job === 'reparieren' ? this.repairJob()
      : job === 'expedition' ? this.expeditionTask() : job === 'forschung' ? this.researchTask()
      : job === 'putzen' ? this.cleanJob() ?? this.refillJob() : job === 'auffuellen' ? this.refillJob() ?? this.cleanJob()
      : job === 'leichen' ? this.corpseJob() : this.workTask();
  }

  // Sondereinsatz genehmigt? Genehmigungen gelten bis Tagesende (permits[job] = Tag)
  permitted(job) { return this.permits?.[job] === company.day; }

  pickTask() {
    for (const k of ['next', 'order']) {
      const f = this[k];
      this[k] = null;
      const t = f?.();
      if (t) return t;
    }
    // seltsame Leute bleiben manchmal einfach stehen und starren
    if (this.strange && Math.random() < 0.15) return { label: 'Starrt die Wand an', icon: 'eye', path: [], i: 0, t: 0, dur: 6 };
    // Ruhe leer: Zusammenbruch – bleibt zitternd stehen, danach etwas gefasster
    if (this.needs.ruhe <= 0.02) {
      company.notify(`${this.name} hat einen Nervenzusammenbruch.`, 'bad');
      return { label: 'Nervenzusammenbruch', icon: 'stress', pose: 'shake', path: [], i: 0, t: 0, dur: 10, then: () => { this.needs.ruhe = 0.3; } };
    }
    if (this.cart && !this.exploring) return this.expeditionTask() ?? this.wander();   // im Golfcart vor dem Portal: kein Essen, keine andere Arbeit
    if (this.prop) return this.pauseJob(0.1) ?? { label: 'Trägt etwas – erst absetzen', icon: 'wait', path: [], i: 0, t: 0, dur: 2 };   // mit Moebel in der Hand: keine Arbeit, keine Pause (nur Notfall)
    if (this.breakDue) { this.breakDue = false; const t = this.refill(); if (t) return t; }   // feste Pause (company.js)
    const urgent = this.pauseJob(0.1);   // Notfall: fast leer, auch ausserhalb der Pausen
    if (urgent) return urgent;
    if (this.exploring) return this.wander();
    if (JOBS[this.jobs[0]].special && !this.permitted(this.jobs[0])) {   // Genehmigung abgelaufen (neuer Tag)
      company.notify(`Genehmigung für „${JOBS[this.jobs[0]].name}“ (${this.name}) ist abgelaufen – zurück zum Beruf.`, 'warn');
      this.jobs = [defJob(this.role)];
    }
    for (const job of this.jobs) { const t = this.jobTask(job); if (t) return t; }   // der eine gewaehlte Auftrag; nichts zu tun = herumstehen
    return this.wander();
  }

  update(dt) {
    if (this.held) return;   // vom Bacteria gepackt: tut nichts mehr
    if (this.wasAway) { this.wasAway = false; this.task = this.exitTask(); }   // gerade zurueck: steht in der Tueroeffnung
    const coffee = company.skills.kaffee ? 0.7 : 1, decay = TRAITS[this.trait].decay ?? {}, away = this.exploring ? AWAY : 1;
    for (const [k, n] of Object.entries(NEEDS)) this.needs[k] = Math.max(0, (this.needs[k] ?? 1) - n.decay * dt * away * (k === 'energie' ? coffee : 1) * (decay[k] ?? 1));
    this.needs.energie = Math.max(0, this.needs.energie - SPRINT_DRAIN * this.run * dt * away);   // run: 0 = gehen, 1 = voller Sprint
    this.rested = Math.max(0, this.rested - dt);
    this.fit = Math.max(0, (this.fit ?? 0) - dt);
    // Tod: Hunger, Durst oder Energie zu lange leer (in den Backrooms nicht: dort steuerst du selbst)
    const empty = ['hunger', 'durst', 'energie'].find(k => this.needs[k] <= 0);
    if (empty && !this.exploring) {
      if (!this.dying) company.notify(`${this.name} ist in Lebensgefahr (${NEEDS[empty].name} leer)!`, 'bad');
      this.dying += dt;
      if (this.dying >= DEATH_T) return company.die(this, { hunger: 'verhungert', durst: 'verdurstet', energie: 'vor Erschöpfung zusammengebrochen und gestorben' }[empty]);
    } else this.dying = 0;
    // Tote in der Naehe beunruhigen (der Hausmeister ist das gewohnt)
    const f = company.rooms.indexOf(this.room);
    if (this.role !== 'hausmeister' && company.corpses.some(c => c.f === f && Math.hypot(c.x - this.x, c.y - this.y) < NEAR_DEAD))
      this.needs.ruhe = Math.max(0, this.needs.ruhe - CORPSE_STRESS * dt * this.stressMul);
    // Leiche ziehen: haengt eine halbe Kachel hinterher, hinterlaesst ab und zu Blut
    if (this.drag) {
      const c = this.drag, dx = this.x - c.x, dy = this.y - c.y, d = Math.hypot(dx, dy);
      if (d > 0.6) { c.x += dx * (1 - 0.6 / d); c.y += dy * (1 - 0.6 / d); if (Math.random() < dt * 0.3) company.dirt.push({ f, x: c.x, y: c.y, kind: 'blut' }); }
    }
    const wet = company.dirt.some(d => d.f === f && d.kind === 'pfuetze' && Math.hypot(d.x - this.x, d.y - this.y) < 0.4);   // durch die Pfuetze: vorsichtig
    this.speedMul = (this.adrenalin > 0 ? ADRENALIN : this.needs.energie < 0.2 ? 0.75 : 1) * (this.hurt ? 0.7 : 1) * (this.drag || this.prop === 'moosleiche' ? DRAG_SPEED : 1) * (wet ? 0.6 : 1);
    this.limp = !!this.hurt;
    if (!this.task) this.task = this.pickTask();
    const t = this.task;
    this.pose = t.i >= t.path.length ? t.pose : null;   // Animation nur am Ziel (player.js)
    let dir = null;
    if (t.i < t.path.length) {                    // laufen: Kachelmitte fuer Kachelmitte
      const p = t.path[t.i], dx = p.x + 0.5 - this.x, dy = p.y + 0.5 - this.y;
      if (Math.hypot(dx, dy) < 0.08) t.i++;
      else dir = { x: dx, y: dy };
    } else if (!t.spot && !this.bed && (t.dodge ?? 0) < 3 && this.crowded()) {   // am Ziel, aber in jemandem: auf ein freies Feld daneben, Aufgabe laeuft dort weiter
      const f = freeTileNear(this.room, Math.floor(this.x), Math.floor(this.y), [this]), path = f && findPath(this.room, this, (a, b) => a === f.x && b === f.y);
      t.dodge = (t.dodge ?? 0) + 1;
      if (path) { t.path = path; t.i = 0; }
    } else {                                      // am Ziel: zum Moebel drehen und arbeiten
      if (t.work && isBroken(t.spot)) {   // Arbeitsplatz ist gerade kaputtgegangen: aufstehen, anderen suchen
        t.spot.usedBy = null; this.task = null;
        company.pop?.(this, 'kaputt!', '#e05a4a');
        return super.update(dt, dir, t.hurry);
      }
      if (t.spot) this.target = Math.atan2(t.spot.y - Math.floor(this.y), t.spot.x - Math.floor(this.x));
      t.t += dt;
      if (t.act?.(dt) || t.t >= t.dur) {          // fertig: Platz freigeben, Getragenes behalten (drop() waere Abbruch)
        if (t.spot?.usedBy === this) t.spot.usedBy = null;
        this.task = null;
        t.then?.();
      }
    }
    super.update(dt, dir, t.hurry);
    if (this.bed) Object.assign(this, { x: this.bed.x, y: this.bed.y });   // liegt auf dem Bett (fuer die Zeichenreihenfolge)
  }
}
