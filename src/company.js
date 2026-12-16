// Firmenzustand: Geld, XP, Vorraete, Tageslauf (ohne Fristen: Ziele sind die Forschungsauftraege, fieldtasks.js),
// Stoerungen, Krisen, Expeditionen, Posteingang fuer den Schreibtisch.
import { applicationDoc, permitDoc, curveDoc, deathDoc, faxDoc, faxLines } from './papers.js';
import { sfx } from './sound.js';
import { fileShots } from './footage.js';
import { ROLE_JOBS, JOBS, NEEDS } from './staff.js';
import { portal } from './office.js';
import { levelInfo } from './skills.js';

export const DAY_LEN = 900;            // Sekunden pro Arbeitstag (08:00 - 18:00): 1 Spielminute = 1,5 Sekunden
export const EV = 240 / DAY_LEN;              // Ereignis-Uhren laufen langsamer: pro Tag so viele Stoerungen/Krisen wie beim alten 4-Minuten-Tag
export const SALARY = 40, HIRE_COST = 120;
const TAPE_MAX = 50;                     // Felder Klebeband auf einem Abroller
export const tapeMax = () => (company.skills.band ? 80 : TAPE_MAX);
export const SUPPLY_PACK = [20, 50];   // Vorraete kaufen: Menge, Preis

const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];

// Leichter Einstieg: alles andere kommt nach und nach dazu
export const UNLOCK = {
  stoerung:   [2, 'Kaputte Computer und Stromausfälle'],
  krisen:     [2, 'Krisen: Inspektion, Grippe, Lieferausfall …'],
  nacht:      [3, 'Nächtliche Vorfälle, Wesen bei offenem Portal'],
  anomalie:   [4, 'Veränderungen in der Nacht, fremdes Klopfen am Portal'],
  etage:      [5, 'Kauf einer zweiten Etage'],
};
export const unlocked = k => company.day >= UNLOCK[k][0];

const freshDay = () => ({ income: 0, repairs: 0, xp: 0, exps: 0, quests: 0 });

// Ausruestung im Koffer (Expeditionsantrag): begrenzter Vorrat, Nachkauf im Ausruestungsladen (Schreibtisch-PC)
export const START_GEAR = { lampe: 0, tape: 0, rover: 0, kamera: 0, handkamera: 0, kabel: 0, golfcart: 0 };   // nichts geschenkt: selbst kaufen (Expedix) oder per Cheat
export const company = {
  money: 600, xp: 0, supplies: 40, upkeep: 0, skills: {},   // xp: Institut-XP gesamt, skills: freigeschaltete Knoten (skills.js)
  gear: { ...START_GEAR },
  day: 1, time: 0, speed: 1, paused: false,
  staff: [],          // Angestellte (staff.js)
  inbox: [],          // offene Vorgaenge fuer den Schreibtisch (papers.js, desk.js)
  today: freshDay(),
  stats: { income: 0, repairs: 0, xp: 0, exps: 0 },   // seit Spielbeginn (fuer Auftraege)
  over: false,
  broken: [],         // gestoerte Geraete als "etage:x,y"
  tape: {},           // Klebeband je Backrooms-Teil (main.js tapeOf)
  corpses: [],        // Tote { f, x, y, name, outfit }: liegen, bis der Hausmeister sie in den Muellraum zieht
  dirt: [],           // Pfuetzen und Blut { f, x, y, kind }: der Hausmeister wischt sie weg
  sick: 0,            // Krise Grippe: Sekunden
  inspection: 0,      // Krise Inspektion: Sekunden bis zur Pruefung
  nextBreak: 40,      // Sekunden bis zum naechsten kaputten Computer
  nextOutage: 400,    // Sekunden bis zum naechsten Stromausfall (ueberlastete Etage: viermal so schnell)
  breaks: 3,          // feste Pausen pro Tag (Spieler stellt sie im Auftraege-Fenster ein)
  nextCrisis: 150,    // Sekunden bis zur naechsten Krise
  portalOpen: false,  // vom Spieler per Klick aufs Portal gesetzt
  knock: 0,           // Sekunden, die ein falsches Klopfen noch anhaelt
  rooms: [],          // Etagen (main.js setzt sie); Spots tragen ihre Etage als s.f
  notify: () => {},   // Meldung an die Oberflaeche (ui.js setzt das)
  hire: () => {},     // Einstellen (main.js setzt das)
  save: () => {},     // Speichern (main.js setzt das)
  anomaly: () => {},  // naechtliche Veraenderung der Etage (main.js setzt das)
  incident: () => {}, // Wesen kommt durchs Portal (entity.js setzt das)
};
const allSpots = () => company.rooms.flatMap(r => r.spots);

// Einnahmen und XP immer hierueber: zaehlt fuer Tagesbilanz und Auftraege mit. XP nur fuer das, was der Spieler selbst gut macht.
export function earn(money = 0, xp = 0) {
  company.money += money; company.today.income += money; company.stats.income += money;
  if (!xp) return;
  xp = Math.round(xp * (company.skills.beirat ? 1.25 : 1));
  const before = levelInfo().lv;
  company.xp += xp; company.today.xp += xp; company.stats.xp += xp;
  const lv = levelInfo().lv;
  if (lv > before) { sfx.radio(); company.notify(`Institut-Level ${lv}! Neuer Skillpunkt – Skilltree öffnen.`, 'good'); }
}
const count1 = k => { company.today[k] = (company.today[k] ?? 0) + 1; company.stats[k] = (company.stats[k] ?? 0) + 1; };
export const fine = (amount, why) => { company.money -= amount; company.notify(`Verstoß: ${why} (−${amount} $)`, 'bad'); };

// Posteingang speichern: Mappen haben Funktionen, gespeichert wird nur ihr Rezept doc.keep = [art, ...werte] (main.js save),
// nach dem Laden baut MAKE sie neu.
const MAKE = {}, byName = n => company.staff.find(e => e.name === n);
export const docKind = (kind, f) => { MAKE[kind] = f; };
export function mkDoc(kind, ...a) { const d = MAKE[kind](...a); if (d) { d.keep = [kind, ...a]; company.inbox.push(d); } return d; }
export const reopenInbox = (list = []) => list.forEach(([k, ...a]) => MAKE[k] && mkDoc(k, ...a));
docKind('bewerbung', role => applicationDoc(role));
docKind('curve', (name, topic) => curveDoc(byName(name) ?? { name }, topic));
docKind('death', (dead, why, where) => deathDoc(dead, why, where));
docKind('fax', lines => faxDoc(lines));
docKind('permit', (name, job) => {
  if (job === 'expedition') return MAKE.expTeam?.(name);   // alter Spielstand: Expedition jetzt in vier Schritten (expedition.js)
  const e = byName(name);
  if (!e) return null;
  e.request = job;
  return permitDoc(e, job, ok => {
    e.request = null;
    if (!ok) return;
    e.permits = { ...e.permits, [job]: company.day };
    assignJob(e, job);   // genehmigt: gleich loslegen
  });
});

// Bewerbung anfordern: die Mappe kommt auf den Schreibtisch, eingestellt wird per Stempel
export function requestApplicant(role) {
  mkDoc('bewerbung', role);
  company.notify('Eine Bewerbungsmappe liegt auf dem Schreibtisch.');
}

// Feste Pausen: gleichmaessig verteilt (auch ueber die Nacht hinweg gleicher Abstand), alle gehen gleichzeitig
export const breakTimes = () => Array.from({ length: company.breaks }, (_, k) => DAY_LEN * (k + 0.5) / company.breaks);
function startBreak() {
  if (company.inBackrooms) return;
  for (const e of company.staff) {
    if (e.exploring || e.suited) continue;
    e.breakDue = true;
    if (!e.task?.claim && !e.carry && !e.drag && !e.next && !e.order) e.drop();   // normale Arbeit sofort liegen lassen
  }
  company.notify('Pause! Alle gehen essen, trinken und ausruhen.', 'good');
}

export function clock(time = company.time) {
  const m = Math.floor(8 * 60 + time / DAY_LEN * 600);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function buySupplies() {
  const [n, cost] = SUPPLY_PACK;
  if (company.money < cost) return company.notify('Zu wenig Geld für Vorräte.', 'bad');
  company.money -= cost; company.supplies += n;
  company.notify(`+${n} Vorräte geliefert (−${cost} $).`, 'good');
}
// Essen/Trinken verbraucht Vorraete; false = nichts mehr da
export function useSupply() {
  const n = company.skills.kueche ? 0.5 : 1;
  if (company.supplies < n) return false;
  company.supplies -= n;
  return true;
}

// ---------- Expedition: der Erkunder geht durchs Portal, der Spieler steuert ihn drueben (main.js) ----------
export function startExpedition(e) {
  e.portal = null;
  company.autoClose = true;   // Portal schliesst sich gleich wieder (portalTick)
  count1('exps');
  company.notify(`${e.name} ist in den Backrooms. Klick auf den Boden = hingehen, zurück zum Portal-Eingang.`);
  company.enterBackrooms(e);
}
// zurueck im Institut: Handkamera-Aufnahmen auf den Schreibtisch
export function returnFromBackrooms(e) {
  if (e.jobs[0] === 'expedition') e.finishOnce();   // Expedition erledigt: zurueck zum alten Auftrag
  const shots = fileShots(e);   // Handkamera: Fotos und Videos (footage.js)
  e.camBat = e.camMem = null;   // Akku voll, Speicher leer fuer die naechste Expedition
  company.notify(`${e.name} ist zurück. ${shots ? `${shots} Aufnahme${shots > 1 ? 'n' : ''} und ` : ''}Akkus liegen auf dem Schreibtisch.`, 'good');
}

// ---------- Strom: Schaltschraenke (e) liefern, elektrische Geraete verbrauchen – je Etage ----------
export const BOX_POWER = 4;
export const DRAW = { d: 1, b: 1, m: 1, q: 1, a: 1, v: 1, z: 1 };   // Verbrauch je Geraet
export function power(f) {
  const spots = company.rooms[f]?.spots ?? [];
  return { made: spots.filter(s => s.ch === 'e').length * BOX_POWER, used: spots.reduce((n, s) => n + (DRAW[s.ch] ?? 0), 0) };
}
const overloaded = f => { const p = power(f); return p.used > p.made; };
// Stromausfall = ein gestoerter Schaltschrank: die ganze Etage ist dunkel, bis jemand ihn repariert
export const outage = f => company.broken.some(k => k.startsWith(`${f}:`) && spotOf2(k)?.ch === 'e');
export const spotOf2 = k => allSpots().find(s => key(s) === k);
export const isBroken = s => company.broken.includes(key(s));
// Rundgang des Technikers: geprueft = SAFE_T Sekunden sicher vor Stoerungen (company.checked[key] = Zeitpunkt bis)
export const SAFE_T = 45;
export const now = () => company.day * DAY_LEN + company.time;
export const isSafe = s => (company.checked?.[key(s)] ?? -1) > now();

// ---------- Zufriedenheit des Instituts in % ----------
// Versorgung des Personals (Beduerfnisse), minus Stromausfall, Wesen auf der Etage, Verletzte/Kranke, offenes Portal
export function morale() {
  const st = company.staff;
  if (!st.length) return 100;
  const needs = st.reduce((n, e) => n + Object.values(e.needs).reduce((a, b) => a + b, 0) / Object.keys(e.needs).length, 0) / st.length;
  const m = 30 + 80 * needs
    - (company.rooms.some((_, f) => outage(f)) ? 15 : 0)
    - 12 * (company.threats?.() ?? 0)
    - 5 * company.staff.filter(e => e.hurt).length
    - (company.draftWarned ? 10 : 0)
    - 8 * company.corpses.filter(c => c.f != null).length - Math.min(10, company.dirt.filter(d => d.f != null).length);   // Tote und Dreck im Institut druecken die Stimmung (Backrooms nicht)
  return Math.max(0, Math.min(100, Math.round(m)));
}
// Feierabend: ist die Stimmung am Boden, kuendigt jemand
function quitIfUnhappy() {
  if (morale() >= 25 || company.staff.length < 2) return;
  const e = pick(company.staff.filter(o => !o.exploring));   // wer gerade drueben ist, kann nicht kuendigen
  if (!e) return;
  e.drop();
  company.staff.splice(company.staff.indexOf(e), 1);
  company.notify(`${e.name} hat gekündigt – die Stimmung im Institut war zu schlecht.`, 'bad');
}

// ---------- Stoerungen: wer "Reparieren" in seinen Prioritaeten hat, geht von selbst hin ----------
export const key = s => `${s.f}:${s.x},${s.y}`;

function breakOne(chars, msg) {
  const ok = allSpots().filter(s => chars.includes(s.ch) && !isBroken(s) && !isSafe(s));   // vom Techniker geprueft: sicher
  if (!ok.length) return;
  company.broken.push(key(pick(ok)));
  sfx.alarm();
  company.notify(msg, 'warn');
}
export const breakSomething = () => breakOne('dmq', 'Ein Computer ist kaputt – gesperrt, bis jemand ihn repariert.');
// Ausfall trifft lieber eine ueberlastete Etage
export function blackout() {
  const over = company.rooms.map((_, f) => f).filter(overloaded);
  const ok = allSpots().filter(s => s.ch === 'e' && !outage(s.f) && !isSafe(s) && (!over.length || over.includes(s.f)));
  if (!ok.length) return;
  company.broken.push(key(pick(ok)));
  sfx.alarm();
  company.notify('Stromausfall! Jemand muss zum Schaltschrank.', 'bad');
}
export const repaired = k => { company.broken = company.broken.filter(b => b !== k); count1('repairs'); };

// Klick auf ein kaputtes Geraet: die naechste Person mit "Reparieren" laesst alles stehen und geht hin
export function sendRepair(s) {
  const k = key(s);
  if (company.staff.some(e => e.task?.claim === k)) return company.notify('Es ist schon jemand unterwegs.');
  const all = company.staff.filter(e => ROLE_JOBS[e.role].includes('reparieren') && e.room === company.rooms[s.f] && !e.exploring);
  if (!all.length) return company.notify(`Niemand auf Etage ${s.f + 1} kann reparieren (nur Techniker).`, 'warn');
  const e = all.reduce((a, b) => (Math.hypot(a.x - s.x, a.y - s.y) < Math.hypot(b.x - s.x, b.y - s.y) ? a : b));
  e.drop(); e.next = null;
  e.order = () => e.repairTask(s);
  company.notify(`${e.name} geht zur Reparatur.`);
}

// ---------- Krisen: ein "Erzaehler" bringt in Abstaenden etwas, das deinen Plan durcheinanderbringt ----------
const INSPECT_T = 60;
const CRISES = [
  ['kaskade', () => { for (let i = 0; i < 3; i++) breakSomething(); company.notify('Spannungsspitze! Mehrere Geräte sind auf einmal ausgefallen.', 'bad'); }],
  ['grippe', () => {
    const st = company.staff.filter(e => !e.hurt).sort(() => Math.random() - 0.5).slice(0, Math.max(1, Math.floor(company.staff.length / 3)));
    st.forEach(e => { e.hurt = 1; });
    if (st.length) company.notify(`Grippewelle: ${st.map(e => e.name.split(' ')[0]).join(', ')} arbeiten bis morgen nur halb so schnell.`, 'bad');
  }],
  ['lieferung', () => { const n = Math.ceil(company.supplies / 2); company.supplies -= n; company.notify(`Lieferausfall: ${n} Vorräte sind verdorben. Nachkaufen?`, 'bad'); }],
  ['inspektion', () => { company.inspection = INSPECT_T; sfx.knock(); company.notify(`Inspektion der Leitung in ${INSPECT_T} s! Bis dahin: keine Störungen, Zufriedenheit mindestens 50 %.`, 'warn'); }],
];
function crisis() {
  for (const [, run] of [...CRISES].sort(() => Math.random() - 0.5)) if (run() !== false) return;
}
function inspect() {
  const ok = !company.broken.length && morale() >= 50;
  if (ok) { earn(150, 20); company.notify('Inspektion bestanden! Die Leitung ist beeindruckt (+150 $, +20 XP).', 'good'); }
  else { company.money -= 100; company.notify(`Inspektion durchgefallen (${company.broken.length ? 'Störungen offen' : 'Stimmung zu schlecht'}): −100 $.`, 'bad'); }
}

// ---------- Portal: der Spieler oeffnet und schliesst es selbst (Klick aufs Portal) ----------
// Offen = kalter Luftzug macht alle unruhig und lockt ab Tag 3 Wesen an. Ab Tag 4 klopft manchmal etwas.
const KNOCK_WAIT = 30;
function portalTick(dt) {
  const open = portal.open >= 1;
  if (company.knock > 0) {
    company.knock -= dt;
    if (open) {
      company.knock = 0;
      for (const o of company.staff) o.needs.ruhe = Math.max(0, o.needs.ruhe - 0.3);
      company.notify('Draußen war niemand …', 'bad');
      company.incident?.();
    }
  } else if (unlocked('anomalie') && !company.inBackrooms && Math.random() < dt * EV / 300) {
    company.knock = KNOCK_WAIT;
    sfx.knock();
    company.notify('Es klopft am Portal. Nicht öffnen!', 'warn');
  }
  // Rueckkehrer klopft drueben: nach kurzer, zufaelliger Zeit (main.js) geht die Tuer von selbst auf
  if (company.openIn > 0 && (company.openIn -= dt) <= 0) { company.portalOpen = true; company.autoClose = true; sfx.portal(); }
  const busy = company.staff.some(e => e.portal) || company.exitWaiting;
  // nach dem Durchgehen schliesst sich die Tuer ein paar Sekunden spaeter von selbst, solange niemand mehr davor wartet
  if (company.autoClose && company.portalOpen && open) {
    company.closeIn = busy ? 3 : (company.closeIn ?? 3) - dt;
    if (company.closeIn <= 0) { company.portalOpen = false; company.autoClose = false; company.closeIn = 3; sfx.portal(); }
  }
  if (company.portalOpen && open && !busy && !company.autoClose) {
    const f = company.skills.schleuse ? 0.5 : 1;
    for (const o of company.staff) o.needs.ruhe = Math.max(0, o.needs.ruhe - dt / 120 * f);
    if (!company.draftWarned) { company.draftWarned = true; company.notify('Portal offen: kalte Luft macht alle unruhig.', 'warn'); }
    if (unlocked('nacht') && !company.inBackrooms && Math.random() < dt / 60) company.incident?.();   // offen stehen lassen lockt etwas an
  } else company.draftWarned = false;
}

// ---------- Zeit ----------
let hungryWarned = false;
export function tick(dt) {
  portalTick(dt);
  const calm = company.inBackrooms;   // waehrend der Spieler in den Backrooms ist, passiert im Buero nichts Schlimmes
  if (!calm) company.nextBreak -= dt * EV;
  if (company.nextBreak <= 0) { company.nextBreak = rnd(90, 160) * (company.skills.wartung ? 2 : 1); if (unlocked('stoerung')) breakSomething(); }
  if (!calm) company.nextOutage -= dt * EV * (company.rooms.some((_, f) => overloaded(f)) ? 4 : 1);
  if (company.nextOutage <= 0) { company.nextOutage = rnd(350, 550); if (unlocked('stoerung')) blackout(); }
  if (!calm && unlocked('krisen') && (company.nextCrisis -= dt * EV) <= 0) { company.nextCrisis = Math.max(70, rnd(150, 220) - company.day * 10); crisis(); }
  if (company.inspection > 0 && (company.inspection -= dt) <= 0) inspect();
  if (company.supplies < 1 && !hungryWarned) { hungryWarned = true; company.notify('Keine Vorräte mehr! Niemand kann essen oder trinken – oben Vorräte kaufen.', 'bad'); }
  if (company.supplies >= 1) hungryWarned = false;
  for (const b of breakTimes()) if (company.time < b && company.time + dt >= b) startBreak();
  company.time += dt;
  if (company.time >= DAY_LEN && !company.paused) endDay();
}

function endDay() {
  company.paused = true;
  const t = company.today;
  const strom = Math.max(20, Math.round(120 - company.upkeep * 4)) + company.broken.length * 30;
  const gehalt = company.staff.length * SALARY;
  const night = unlocked('nacht') && Math.random() < 0.25 * (company.skills.feld ? 0.5 : 1);
  const rewards = t.quests ? Object.keys(REWARDS).sort(() => Math.random() - 0.5).slice(0, 3) : [];
  // Tagesende-Bildschirm (ui.js zeigt company.dayEnd); "Weiter" ruft finish(Belohnung) auf
  company.dayEnd = {
    day: company.day, quests: t.quests, rewards, t: { ...t },
    rows: [['Einnahmen', t.income], [`Gehälter (${company.staff.length} × ${SALARY})`, -gehalt], [`Strom & Wartung${company.broken.length ? ` (${company.broken.length} Störungen)` : ''}`, -strom]],
    finish,
  };
  company.notify('Feierabend!', 'warn');
  function finish(reward) {
    company.dayEnd = null;
    company.money -= gehalt + strom;
    company.day++; company.time = 0; company.upkeep = 0;
    company.today = freshDay();
    company.binsFull = [];   // Muellcontainer werden ueber Nacht geleert
    for (const e of company.staff) if (e.hurt) e.hurt--;
    quitIfUnhappy();
    REWARDS[reward]?.[2]();
    company.paused = false;
    if (night) {
      if (Math.random() < 0.5) breakSomething();
      if (unlocked('anomalie') && Math.random() < 0.3) company.anomaly();   // die Etage selbst veraendert sich
      company.notify('In der Nacht ist etwas passiert – steht im Fax der Leitung.', 'warn');
    }
    mkDoc('fax', faxLines(night));   // jeden Morgen: Fax der Leitung (papers.js)
    company.notify(`Tag ${company.day} beginnt.`);
    const fresh = Object.values(UNLOCK).filter(([d]) => d === company.day).map(([, t]) => t);
    if (fresh.length) company.notify(`Neu ab heute: ${fresh.join(', ')}. (Mehr dazu: Guide)`, 'warn');
    company.save();                                         // automatisch speichern
  }
}

// Belohnung fuer einen erfuellten Auftrag: 3 zufaellige zur Wahl am Feierabend (Name, Wirkung, anwenden)
export const REWARDS = {
  geld:      ['Zuschuss der Leitung', '+150 $', () => { company.money += 150; }],
  forschung: ['Lob der Leitung', '+25 XP', () => earn(0, 25)],
  erholt:    ['Freier Abend', 'Alle starten ausgeruht (Bedürfnisse voll)', () => company.staff.forEach(e => { for (const k in e.needs) e.needs[k] = 1; })],
  vorrat:    ['Kantinenlieferung', '+40 Vorräte', () => { company.supplies += 40; }],
  wartung:   ['Nachtschicht Technik', 'Alle Störungen behoben', () => { company.broken = []; }],
};

// ---------- Auftrag setzen; Sondereinsaetze (JOBS.special) erst beantragen und am Schreibtisch genehmigen ----------
export function assignJob(e, job) {
  if (!e) return;
  if (e.exploring || e.suited) return company.notify(`${e.name} ist gerade auf Expedition.`, 'warn');
  if (JOBS[job].special && !e.permitted(job)) {
    if (e.request === job) return company.notify(`Der Antrag für ${e.name} liegt schon auf dem Schreibtisch.`, 'warn');
    mkDoc(job === 'expedition' ? 'expTeam' : 'permit', e.name, job);   // Expedition: Antrag in vier Schritten (expedition.js)
    return company.notify(`Antrag „${JOBS[job].name}“ für ${e.name} liegt auf dem Schreibtisch – ausfüllen und stempeln.`);
  }
  if (e.jobs[0] === job) return;
  if (JOBS[e.jobs[0]].once) e.finishOnce();   // Einmal-Auftrag abgebrochen: Genehmigung verfaellt
  if (JOBS[job].once) e.prevJob = e.jobs[0];   // danach wieder dorthin zurueck
  e.jobs = [job];
  if (!e.task?.claim && !e.carry && !e.drag && !e.next && !e.order && !NEEDS[e.task?.icon]) e.drop();   // laufende Arbeit abbrechen, Essen/Tragen nicht
}
