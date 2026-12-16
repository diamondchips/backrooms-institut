// Cheat-Menue zum Testen (F9): loest Ereignisse aus und setzt Werte, ohne darauf warten zu muessen
import { company, DAY_LEN, breakSomething, blackout, earn } from './company.js';
import { SKILLS } from './skills.js';
import { entities } from './entity.js';
import { ROLES } from './staff.js';
import { MAIN_NAME, PARTS, MAPS_KEY, RANDOM, BIOME_LIST, findPart, worldParts } from './brmap.js';
import { PROPS } from './props.js';
import { exampleDoc } from './fieldtasks.js';
import { crabs, makeCrab } from './crab.js';
import { worldMap } from './worldmap.js';

export const cheat = { teleport: false };   // main.js: Lauf-Klick teleportiert statt zu laufen
const pick = a => a[Math.floor(Math.random() * a.length)];
const say = t => company.notify(`Cheat: ${t}`);
const setNeeds = v => company.staff.forEach(e => { for (const k in e.needs) e.needs[k] = v; });

// alle Teile der Backrooms: Hauptkarte, feste Teile, im Editor gespeicherte Karten
function partNames() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(MAPS_KEY)) ?? {}; } catch {}
  return [...new Set([MAIN_NAME, `${RANDOM} 1`, ...Object.keys(PARTS), ...Object.keys(saved)])];
}
// erster Zufallsteil der (begrenzten) Welt mit diesem Biom (Biom haengt nur an der Tiefe, brmap.js)
function biomePart(style) {
  company.brSeed ??= Math.floor(Math.random() * 1e9);
  return [...worldParts(company.brSeed)].sort((a, b) => a.length - b.length).find(n => findPart(n, company.brSeed).style === style) ?? `${RANDOM} 1`;
}
const CHEATS = () => [
  ['Räume (Erkunder hin-teleportieren)', [...BIOME_LIST().map(s => [`Biom: ${s}`, () => company.gotoPart(biomePart(s))]), ...partNames().map(n => [n, () => company.gotoPart(n)])]],
  ['Wesen (Erkunder in einen Teil damit)', [['Lebensform-Nest', 'nest'], ['Freie Lebensform', 'lebensform'], ['Möbel-Krabbe', 'krabbe'], ['Kapitän', 'kapitaen'],
    ['Still Life', 'stilllife'], ['A-Sync Still Life (gelb)', 'async'], ['A-Sync Still Life (grün)', 'asyncgruen'], ['Überwachsene Leiche', 'leiche']]
    .map(([label, kind]) => [label, () => { const n = company.entityPart(kind); n ? company.gotoPart(n) : say(`kein Teil mit ${label} gefunden`); }])],
  ['Geld & Forschung', [
    ['+1000 $', () => { company.money += 1000; }],
    ['+100 XP', () => earn(0, 100)],
    ['Alle Skills', () => { for (const k in SKILLS) company.skills[k] = true; }],
    ['+50 Vorräte', () => { company.supplies += 50; }],
  ]],
  ['Zeit', [
    ['Alles freischalten (Tag 5)', () => { company.day = Math.max(company.day, 5); }],
    ['Feierabend jetzt', () => { company.time = DAY_LEN; }],
    ['+1 Stunde', () => { company.time = Math.min(DAY_LEN - 1, company.time + DAY_LEN / 10); }],
  ]],
  ['Schreibtisch: Beispiel-Mappe (Forschungsaufträge)', [
    ['Foto – Dunkelkammer', () => exampleDoc('foto')],
    ['Leiche – Vermisstenbericht', () => exampleDoc('leiche')],
    ['Deckenleuchte – Untersuchung', () => exampleDoc('licht')],
    ['Überwachungskamera – Clips (Erkunder drüben)', () => exampleDoc('kamera')],
    ['Überwachsene Leiche – Obduktion', () => exampleDoc('obduktion')],
  ]],
  ['Strom & Störungen', [
    ['Stromausfall', () => blackout()],
    ['Computer kaputt', () => breakSomething()],
    ['Alles repariert', () => { company.broken = []; }],
  ]],
  ['Portal & Vorfälle', [
    ['Wesen kommt rein', () => company.incident()],
    ['Wesen weg', () => { entities.length = 0; }],
    ['Inspektion', () => { company.inspection = 60; }],
    ['Fremdes Klopfen', () => { company.knock = 30; company.notify('Es klopft am Portal.', 'warn'); }],
    ['Erkunder sofort zurück', () => company.leaveBackrooms()],
    ['Nacht-Veränderung', () => company.anomaly()],
  ]],
  ['Karten', [
    ['Erkunder in die Backrooms', () => {   // ohne Expedition: ein freier Erkunder geht direkt rueber
      const e = company.staff.find(e => e.role === 'erkunder' && !e.exploring);
      if (e) company.enterBackrooms(e); else company.notify('Kein freier Erkunder.', 'warn');
    }],
    ['Alle zurück ins Büro', () => company.leaveBackrooms()],
    ['Ganze Karte aufdecken', () => company.revealBackrooms()],
    ['Weltkarte (M) ganz enthüllen an/aus', () => { worldMap.all = !worldMap.all; }],
    ['PC-Arbeitsplatz vor mir', () => company.pcSetup()],
    ...[['lampe', 'Taschenlampe'], ['tape', 'Klebeband'], ['rover', 'Rover'], ['kamera', 'Tripod-Kamera'], ['handkamera', 'Handkamera']].map(([k, n]) => [`${n} in die Hand`, () => company.giveGear(k)]),
    ['Ausrüstung +1 von allem (Vorrat)', () => { for (const k of ['lampe', 'tape', 'rover', 'kamera', 'handkamera', 'kabel', 'golfcart']) company.gear[k] = (company.gear[k] ?? 0) + 1; }],
    ['Möbel-Krabbe vor mich', () => {   // 3 Kacheln vor den ersten Erkunder, als Stuhl getarnt
      const e = company.staff.find(e => e.exploring && e.room);
      if (!e) return company.notify('Kein Erkunder in den Backrooms.', 'warn');
      crabs.push(makeCrab(e.room, Math.floor(e.x + Math.cos(e.angle) * 3) + 0.5, Math.floor(e.y + Math.sin(e.angle) * 3) + 0.5, pick(['stuhl', 'tisch'])));
    }],
    ['Teleport-Klick an/aus', () => { cheat.teleport = !cheat.teleport; company.notify(`Teleport-Klick ${cheat.teleport ? 'an' : 'aus'}.`); }],
  ]],
  ['Bausachen neben mich (auch Backrooms)', [
    ...Object.entries(PROPS).filter(([k]) => !['wand', 'paket', 'plan'].includes(k)).map(([k, n]) => [n, () => company.spawnProp(k)]),
    ['Golfcart hierher', () => company.cartHere()],
  ]],
  ['Personal', [
    ['Bedürfnisse voll', () => setNeeds(1)],
    ['Bedürfnisse fast leer', () => setNeeds(0.1)],
    ['Einstellen (gratis)', () => { company.money += 120; company.hire(pick(Object.keys(ROLES))); }],
    ['Alle Stufe 5', () => company.staff.forEach(e => { e.xp = 9999; })],
    ['Verletzte heilen', () => company.staff.forEach(e => { e.hurt = 0; })],
  ]],
];

let box = null, list = [];
export function toggleCheats() {
  if (!box) {
    box = document.createElement('div');
    box.id = 'cheats';
    box.onclick = ev => {
      const b = ev.target.closest('[data-c]');
      if (!b) return;
      const [g, i] = b.dataset.c.split(',').map(Number), [name, run] = list[g][1][i];
      run();
      say(name);
    };
    document.body.append(box);
  } else if (!box.hidden) { box.hidden = true; return; }
  box.hidden = false;
  list = CHEATS();   // bei jedem Oeffnen neu: neue Editor-Karten tauchen auf
  box.innerHTML = `<h4>Cheats <small>F9</small></h4>${list.map(([group, list], g) => `<p class="small">${group}</p><div>${list.map(([name], i) => `<button data-c="${g},${i}">${name}</button>`).join('')}</div>`).join('')}`;
}
