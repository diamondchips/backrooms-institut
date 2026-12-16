// Forschungsauftraege: der Forscher gibt Feld-Tasks in den Backrooms (wie in den Kane-Pixels-Videos) – ohne Frist, einer nach dem anderen.
// company.order = { step, kind, accepted, x, y, done, desk }: kommt als Blatt auf den Schreibtisch und gilt erst nach dem Annehmen;
// x/y beim Betreten der Backrooms (bzw. beim Annehmen, wenn schon jemand drueben ist).
// Questline (STORY, company.story): Foto und Leiche muessen erst am Schreibtisch ausgewertet werden (fieldpapers.js),
// dann geht die Geschichte weiter – sonst kommt derselbe Schritt noch einmal. Je weiter die Spur, desto weiter weg und mehr XP.
import { company, earn, mkDoc, docKind } from './company.js';
import { walkable, findPath } from './path.js';
import { sfx } from './sound.js';
import { noise } from './bacteria.js';
import { openField } from './fieldgame.js';
import { photoDoc, reportDoc, lampDoc, autopsyDoc, camDoc } from './fieldpapers.js';
import { SIGN, stampWith } from './papers.js';

// pose = Haltung waehrend des Minigames (player.js)
export const FIELD = {
  foto:   { name: 'Gestalt fotografieren', pose: 'work',  xp: 15 },
  decke:  { name: 'Deckenplatte öffnen',   pose: 'work',  xp: 20 },
  leiche: { name: 'Leiche untersuchen',    pose: 'kneel', xp: 25 },
  licht:  { name: 'Deckenleuchte ausbauen', pose: 'work', xp: 25 },   // wie „Light and Tile Survey“: mit Leiter, Leuchte ins Buero tragen
  erkunden: { name: 'Neuen Ort erkunden',  pose: 'work',  xp: 30 },   // durch den markierten Durchgang gehen (main.js checkPassages)
  kamera: { name: 'Überwachungskamera aufstellen', pose: 'work', xp: 30 },   // wie „Motion Detected“: Clips am Schreibtisch einstufen
};
export const LADDER = ['decke', 'licht'];   // an die Decke nur mit Leiter (main.js workJob)
// Geschichte um das verschwundene Expeditionsteam; danach geht es von vorn los (weiter weg, mehr XP)
// shortcut: Platzhalter-Spuren nach der Leuchte, bis der Nutzer die naechsten Auftraege liefert
const STORY = [
  ['licht', 'Wir wollen wissen, woher die Deckenleuchten ihren Strom bekommen. Leiter aus dem Lager mitnehmen, unter der markierten Leuchte aufstellen, die Leuchte ausbauen und ins Büro tragen – sie wird am Schreibtisch untersucht.'],
  ['erkunden', 'Die Messungen zeigen hinter einem Durchgang einen Bereich, den noch niemand betreten hat. Zum markierten Durchgang gehen und hindurch – nur nachsehen, was dort ist.'],
  ['kamera', 'Wir wollen wissen, was sich nachts in den Gängen bewegt. Zur markierten Stelle gehen und dort eine Überwachungskamera aufstellen – sie schaut den Gang hinunter. Die Bewegungsmeldungen kommen als Clips auf den Schreibtisch: wichtig oder unwichtig ankreuzen.'],
  ['foto', 'Ein Erkunder hat eine Gestalt gemeldet. Scharfes Foto machen, am Schreibtisch auswerten.'],
  ['decke', 'Seit dem Foto kommen Geräusche aus der Decke. Leiter aus dem Lager mitnehmen, Platte vorsichtig öffnen – nicht fallen lassen!'],
  ['leiche', 'Ein vermisstes Expeditionsmitglied wurde gefunden. Taschen absuchen, Bericht am Schreibtisch.'],
  ['foto', 'Die Gestalt wurde wieder gesehen – näher am Fundort. Noch ein Foto.'],
  ['decke', 'Das Team hat etwas in der Decke versteckt. Mit der Leiter nachsehen.'],
  ['leiche', 'Ein zweites Teammitglied. Was ist mit ihnen passiert?'],
];

const forscher = () => company.staff.find(e => e.role === 'forscher')?.name ?? 'Die Forschungsabteilung';
// Forschungsauftraege sind das Hauptziel: die groesste Quelle fuer Geld und Forschung (XP), steigt mit jeder Spur
const reward = o => ({ xp: 2 * FIELD[o.kind].xp + 10 * o.step, money: 300 + 100 * o.step });
const DESK = { xp: 25, money: 100 };   // zusaetzlich fuer die richtig ausgewertete Mappe
// Schritt geschafft: Geschichte geht weiter (nur einmal je Schritt)
function advance(o) {
  if ((company.story ?? 0) !== o.step) return;
  company.story = o.step + 1;
  company.notify(`${forscher()}: Gute Arbeit. Der nächste Auftrag kommt auf den Schreibtisch.`, 'good');
}

// Aktueller Auftrag. Ist der alte ganz erledigt (auch die Mappe), kommt der naechste als Blatt auf den Schreibtisch;
// erst angenommen (unterschrieben + gestempelt) wird der Ort in den Backrooms markiert. Keine Frist, kein Verfall.
export function order() {
  let o = company.order;
  if (o) { o.step ??= company.story ?? 0; o.accepted ??= true; }   // alte Spielstaende: Tagesauftrag gilt als angenommen
  if (o && !o.accepted) o.kind = STORY[o.step % STORY.length][0];   // STORY geaendert, Blatt noch nicht angenommen: neuer Inhalt
  if (!o || o.done && !['offen', 'tragen', 'bild'].includes(o.desk)) {   // tragen = Leuchte ist ausgebaut, aber noch nicht im Buero
    company.corpses = company.corpses.filter(c => !c.order);   // Leiche vom alten Auftrag verschwindet
    const step = company.story ?? 0;
    o = company.order = { step, kind: STORY[step % STORY.length][0], done: false, accepted: false };
    company.notify(`${forscher()}: Neuer Forschungsauftrag – liegt auf dem Schreibtisch zum Annehmen.`);
  }
  if (!o.accepted && !company.inbox.some(d => d.keep?.[0] === 'auftrag')) mkDoc('auftrag');
  return o;
}
// Auftragsblatt vom Forscher: lesen, unterschreiben, stempeln = angenommen (nicht wegwerfbar)
docKind('auftrag', () => {
  const o = company.order;
  if (!o || o.accepted) return null;
  const f = FIELD[o.kind], r = reward(o);
  return {
    title: `Forschungsauftrag: ${f.name}`, cls: 'form order',
    render(el) {
      el.innerHTML = `<h3>Forschungsauftrag · Spur ${o.step + 1}</h3><p>Von: <b>${forscher()}</b> (Forschung)</p>
        <p>Aufgabe: <b>${f.name}</b> in den Backrooms</p><p>${STORY[o.step % STORY.length][1]}</p>
        <p class="small">Belohnung bis ${r.money} $ und ${r.xp} XP. Keine Frist. Annehmen: unterschreiben, stempeln – dann ist der Ort auf der Karte markiert.</p>${SIGN}`;
    },
    tool: stampWith('ANGENOMMEN', null, () => true),
    cb(ok) {
      if (!ok || company.order !== o) return;
      o.accepted = true;
      company.notify(`Forschungsauftrag angenommen: ${f.name}. Ort wird in den Backrooms mit einem Auge markiert.`, 'good');
      if (company.inBackrooms) company.placeOrderNow?.();   // schon drueben: gleich markieren
    },
  };
});

// Ort festlegen: begehbar, erreichbar, mindestens min Kacheln vom Eingang (wird mit den Tagen weiter)
export function placeOrder(room) {
  const o = order();
  if (o.kind === 'kamera' && o.desk === 'bild') return shootCam(o);   // Kamera steht, Standbild fehlt noch (z. B. nach dem Laden)
  if (!o.accepted || o.done || o.part) return;
  const s = room.spawn, min = Math.min(10 + 4 * o.step, 40);
  if (o.kind === 'licht') return placeLamp(o, room, s, min);
  if (o.kind === 'erkunden') return placeExit(o, room, s);
  for (let i = 0; i < 300; i++) {
    const x = Math.floor(Math.random() * room.W), y = Math.floor(Math.random() * room.H);
    const d = Math.hypot(x - s.x, y - s.y);
    if (!walkable(room, x, y) || d < min - i / 10 || d > 2 * min + i / 5) continue;   // Ring min..2*min; findet keiner: langsam lockern
    const angle = o.kind === 'kamera' ? farView(room, x, y) : 0;
    if (angle === null) continue;
    if (!findPath(room, { x: s.x + 0.5, y: s.y + 0.5 }, (a, b) => a === x && b === y)) continue;
    Object.assign(o, { part: room.name, x, y, angle });
    if (o.kind === 'leiche') company.corpses.push({ x: x + 0.5, y: y + 0.5, name: 'Unbekannt', outfit: 'anzug', suited: true, suit: 'gelb', flip: Math.random() < 0.5, f: null, part: room.name, order: true });
    return;
  }
}
// Kamera: zufaellige Richtung, in der sie mindestens VIEW Kacheln frei den Gang hinunter sieht; null = keine
const VIEW = 10, CAM_SETUP = 4;   // Kacheln freie Sicht; Sekunden Aufbau
function farView(room, x, y) {
  for (let k = 0; k < 8; k++) {
    const a = Math.random() * 2 * Math.PI;
    let d = 1;
    while (d <= VIEW && walkable(room, Math.floor(x + 0.5 + Math.cos(a) * d), Math.floor(y + 0.5 + Math.sin(a) * d))) d += 0.5;
    if (d > VIEW) return a;
  }
  return null;
}
// Standbild aus der Kamera (main.js camShot, sobald der Teil zu sehen ist), dazu die Bewegungsmeldungen der Nacht → Mappe
const shuffle = a => a.map(v => [Math.random(), v]).sort((p, q) => p[0] - q[0]).map(p => p[1]);
// done(res) bekommt die fertigen Daten der Mappe (camDoc)
function camRes(o, done) {
  company.camShot?.(o, (img, life, R, room) => {
    const cam = { x: o.x + 0.5, y: o.y + 0.5, angle: o.angle };
    const who = shuffle(['team', 'forscher', 'team', 'forscher']).slice(0, 3);
    if (Math.random() < 0.6) who.push('wesen');   // hoechstens ein Clip mit Wesen, manchmal keiner
    let min = 19 * 60 + Math.floor(Math.random() * 40);   // ab 19 Uhr, aufsteigend
    const clips = shuffle(who).map(w => (min += 20 + Math.floor(Math.random() * 70),
      { who: w, at: `${Math.floor(min / 60) % 24}:${String(min % 60).padStart(2, '0')}`, ...crossPath(room, cam) }));
    done({ score: 1, still: img.toDataURL('image/jpeg', 0.75), R, cam, clips });
  });
}
// Weg eines Clips: quer an der Kamera vorbei oder schraeg durch ihr Bild, nie auf sie zu – von Wand/Bildrand zu Wand/Bildrand,
// nur ueber begehbare Kacheln. d = Abstand vor der Kamera, seitlich bis knapp hinter den Bildrand (Kegel ~0.6 rad = 0.7·d).
function crossPath(room, cam) {
  const fx = Math.cos(cam.angle), fy = Math.sin(cam.angle);
  const at = (d, l) => ({ x: cam.x + fx * d - fy * l, y: cam.y + fy * d + fx * l });
  const ok = p => walkable(room, Math.floor(p.x), Math.floor(p.y));
  const reach = (d, side) => { let l = 0; while (l < d * 0.7 + 1.5 && ok(at(d, side * (l + 0.25)))) l += 0.25; return l; };
  const free = (a, b) => { for (let u = 0; u <= 1; u += 0.04) if (!ok({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u })) return false; return true; };
  const dir = Math.random() < 0.5 ? 1 : -1;
  for (let i = 0; i < 20; i++) {   // erst schraeg versuchen, zuletzt gerade quer (geht immer: der Blick ist 10 Kacheln frei)
    const d0 = 3 + Math.random() * 6, d1 = i < 14 ? Math.min(9.5, Math.max(2.5, d0 + (Math.random() - 0.5) * 5)) : d0;
    const a = at(d0, -dir * reach(d0, -dir)), b = at(d1, dir * reach(d1, dir));
    if (Math.hypot(b.x - a.x, b.y - a.y) > 2 && free(a, b)) return { a, b };
  }
  return { a: at(6, -dir), b: at(6, dir) };
}
function shootCam(o) {
  camRes(o, res => {
    if (company.order !== o || o.desk !== 'bild') return;
    o.desk = 'offen';
    mkDoc('field', 'kamera', res);
    company.notify('Die Kamera hat Bewegungen gemeldet – die Clips liegen auf dem Schreibtisch.');
  });
}

// Leuchte: eine der Deckenlampen der Karte (room.lamps, main.js openPart), erreichbar, am liebsten im Ring min..2*min
function placeLamp(o, room, s, min) {
  const ok = (room.lamps ?? []).filter(l => !l.k).map(l => ({ l, x: Math.floor(l.x), y: Math.floor(l.y), d: Math.hypot(l.x - s.x, l.y - s.y) }))
    .filter(c => walkable(room, c.x, c.y) && findPath(room, { x: s.x + 0.5, y: s.y + 0.5 }, (a, b) => a === c.x && b === c.y));
  if (!ok.length) return;
  const ring = ok.filter(c => c.d >= min && c.d <= 2 * min), c = ring.length ? ring[Math.floor(Math.random() * ring.length)] : ok.sort((a, b) => Math.abs(a.d - min) - Math.abs(b.d - min))[0];
  Object.assign(o, { part: room.name, x: c.x, y: c.y, lamp: { x: c.l.x, y: c.l.y } });
}

// Durchgang (A) zu einem Teil, in dem noch niemand war (company.seenParts), erreichbar; sonst irgendeiner
function placeExit(o, room, s) {
  const seen = company.seenParts ?? [];
  const ok = (room.exits ?? []).filter(x => x.to && findPath(room, { x: s.x + 0.5, y: s.y + 0.5 }, (a, b) => a === x.front.x && b === x.front.y));
  const x = ok.find(x => !seen.includes(x.to)) ?? ok[0];
  if (x) Object.assign(o, { part: room.name, x: x.front.x, y: x.front.y, to: x.to });
}
// Erkunder kommt durch einen Durchgang in einen Teil (main.js checkPassages): gemerkt; ist es das Ziel, ist der Auftrag erledigt
export function enterPart(e, name) {
  if (!(company.seenParts ??= []).includes(name)) company.seenParts.push(name);
  const o = company.order;
  if (o?.kind === 'erkunden' && o.accepted && !o.done && o.to === name) finish(o, { score: 1, notes: [`${e.name} meldet sich vom neuen Ort: alles still, nur die Leuchten summen.`] }, e);
}

// liegt der Auftragsort auf dieser Kachel (oder direkt daneben)?
export const orderAt = (room, t) => { const o = company.order; return o && o.accepted && !o.done && o.part === room.name && Math.abs(o.x - t.x) <= 1 && Math.abs(o.y - t.y) <= 1 ? o : null; };

// Erkunder steht am Ort: Minigame (fieldgame.js) im Helmkamera-Sucher; die Aufgabe laeuft, bis es zu ist.
// Abgebrochen = Auftrag bleibt offen. Wird der Erkunder weggerufen oder gepackt, schliesst sich das Minigame.
export function workTask(e, o) {
  const f = FIELD[o.kind];
  let over = false;
  const task = { label: `Auftrag: ${f.name}`, icon: 'eye', pose: f.pose, path: [], i: 0, t: 0, dur: Infinity,
    act: () => {
      e.target = Math.atan2(o.y + 0.5 - e.y, o.x + 0.5 - e.x);
      if (o.kind === 'kamera') { if (task.t >= CAM_SETUP) finish(o, { score: 1 }, e); return o.done; }   // nur aufstellen, kein Minigame
      if (!task.open) { task.open = true; openField(o.kind, () => e.task === task && !e.held, res => { over = true; if (res) finish(o, res, e); }); }
      return over || o.done;
    } };
  return task;
}
// Ergebnis: Belohnung je nach Qualitaet (score), Notizen als Meldung
function finish(o, res, e) {
  if (o.done) return;
  o.done = true;
  const r = reward(o), k = 0.5 + res.score / 2, money = Math.round(r.money * k), xp = Math.round(r.xp * k);
  earn(money, xp);
  company.today.quests++;   // Tagesbericht: Belohnung waehlen
  sfx.radio();
  if (res.scare) e.needs.ruhe = Math.max(0, e.needs.ruhe - 0.35);
  if (res.loud) noise(e.room, e.x, e.y, 20);
  const c = company.corpses.find(c => c.order);
  if (c && res.name) c.name = res.name;
  for (const n of res.notes ?? []) company.notify(n, res.scare ? 'warn' : '');
  company.notify(`Forschungsauftrag erledigt: ${FIELD[o.kind].name} – ${Math.round(res.score * 100)} % (+${money} $, +${xp} XP).`, 'good');
  // Foto und Leiche: Mappe auf den Schreibtisch, erst deren Auswertung bringt die Geschichte weiter; Decke zaehlt sofort.
  if (o.kind === 'decke' || o.kind === 'erkunden') return advance(o);
  if (o.kind === 'kamera') {   // bleibt stehen und ist auch in der Kamera-App am PC
    company.props.push({ kind: 'kamera', at: `br:${o.part}`, x: o.x + 0.5, y: o.y + 0.5, angle: o.angle, up: true });
    o.desk = 'bild';
    return shootCam(o);
  }
  if (o.kind === 'licht') {   // Lampe ist dort jetzt weg (gespeichert), die Leuchte hat er in der Hand oder sie liegt neben der Leiter
    company.lampOut?.(e.room, o.lamp);
    if (company.handsFull(e)) company.props.push({ kind: 'leuchte', at: `br:${e.room.name}`, x: o.x + 0.5, y: o.y + 0.5, angle: 0, up: false });
    else e.prop = 'leuchte';
    o.desk = 'tragen'; o.res = res;
    return company.notify('Leuchte ausgebaut – jetzt ins Büro tragen, dort wird sie am Schreibtisch untersucht.');
  }
  o.desk = 'offen';
  mkDoc('field', o.kind, res);
  company.notify('Eine Mappe zum Auswerten liegt auf dem Schreibtisch.');
}
// Jemand kommt mit der Leuchte in der Hand aus den Backrooms (main.js leaveBackrooms): sie geht ins Labor, Mappe auf den Schreibtisch
// shortcut: nur in der Hand zaehlt, nicht auf dem Golfcart – reicht, solange man sie traegt
export function bringLamp(e) {
  const o = company.order;
  if (e.prop !== 'leuchte' || o?.kind !== 'licht' || o.desk !== 'tragen') return;
  e.prop = null; o.desk = 'offen';
  mkDoc('field', 'licht', o.res ?? { score: 1 });
  company.notify('Die Leuchte ist im Büro – Untersuchung liegt auf dem Schreibtisch.', 'good');
}
// Mappe zum Auftrag (auch nach dem Laden neu gebaut, company.js mkDoc): richtig ausgewertet = Geschichte geht weiter
docKind('field', (kind, res) => {
  const o = company.order;
  if (o?.desk !== 'offen' || o.kind !== kind) return null;
  const evaluated = ok => {
    o.desk = 'fertig';
    if (!ok) return company.notify(`Auswertung falsch – ${forscher()} ist nicht überzeugt. Der Schritt wird wiederholt.`, 'warn');
    earn(DESK.money, DESK.xp);
    company.notify(`Auswertung korrekt (+${DESK.money} $, +${DESK.xp} XP).`, 'good');
    advance(o);
  };
  return kind === 'foto' ? photoDoc(res.score, evaluated) : kind === 'licht' ? lampDoc(res, evaluated) : kind === 'kamera' ? camDoc(res, evaluated) : reportDoc(res, evaluated);
});
// Text fuer die Seitenleiste
export function orderInfo() {
  const o = order(), f = FIELD[o.kind], r = reward(o);
  const status = !o.accepted ? 'Neuer Auftrag liegt auf dem Schreibtisch – unterschreiben und stempeln = annehmen.' : !o.done ? STORY[o.step % STORY.length][1]
    : o.desk === 'tragen' ? 'Leuchte ausgebaut – in der Hand ins Büro tragen (hinlegen und wieder aufheben geht).'
    : o.desk === 'bild' ? 'Kamera steht – sobald du die Stelle in den Backrooms ansiehst, kommt das erste Bild.' : o.desk === 'offen' ? 'Erledigt – jetzt die Mappe am Schreibtisch auswerten.' : 'Erledigt.';
  return { title: f.name, text: status, done: o.done && !['offen', 'tragen', 'bild'].includes(o.desk), open: !o.done, reward: r, by: forscher(), step: o.step + 1 };
}
company.orderInfo = orderInfo;   // Memo der Leitung (papers.js)
// Ueberwachsene Leiche ins Buero geschleppt (main.js leaveBackrooms): Obduktion auf den Schreibtisch, einmal je Leiche
export function bringBody(e) {
  if (e.prop !== 'moosleiche') return;
  e.prop = e.tow = null;
  mkDoc('obduktion');
  company.notify('Die überwachsene Leiche ist im Büro – die Obduktion liegt auf dem Schreibtisch.', 'good');
}
docKind('obduktion', () => autopsyDoc(() => { earn(250, 50); company.notify('Obduktion abgeschlossen (+250 $, +50 XP).', 'good'); }));

// Cheat (cheats.js): Beispiel einer Schreibtisch-Mappe je Forschungsauftrag – ohne Auftrag, ohne Belohnung, nicht gespeichert.
// Kamera braucht ein echtes Standbild: dort, wo gerade ein Erkunder in den Backrooms steht.
export function exampleDoc(kind) {
  const cb = ok => company.notify(`Beispiel-Mappe ${ok ? 'richtig' : 'falsch'} ausgewertet (keine Belohnung).`, ok ? 'good' : 'warn');
  const put = d => { company.inbox.push(d); company.notify('Beispiel-Mappe liegt auf dem Schreibtisch.'); };
  if (kind === 'foto') return put(photoDoc(Math.random(), cb));
  if (kind === 'leiche') return put(reportDoc({ name: 'M. Kessler', team: 'B-7', note: '<b>Notiz</b>„Nicht der Summen folgen.“' }, cb));
  if (kind === 'licht') return put(lampDoc({ score: 1, loud: false }, cb));
  if (kind === 'obduktion') return put(autopsyDoc(() => cb(true)));
  const e = company.inBackrooms && company.staff.find(e => e.exploring && e.room?.name);
  if (!e) return company.notify('Für das Kamera-Beispiel muss ein Erkunder in den Backrooms sein (dort wird das Standbild gemacht).', 'warn');
  const x = Math.floor(e.x), y = Math.floor(e.y);
  camRes({ part: e.room.name, x, y, angle: farView(e.room, x, y) ?? e.angle }, res => put(camDoc(res, cb)));
}
