// Institut-XP und Skilltree: XP gibt es fuer das, was der Spieler selbst gut macht (company.js earn),
// jedes Institut-Level bringt 1 Skillpunkt, jeder Knoten kostet 1 Punkt. Wirkungen fragen company.skills[id] ab.
import { company } from './company.js';

// Aeste (Spalten der Pinnwand) und Knoten; row = Reihe von oben, needs = erst danach freischaltbar
export const BRANCHES = { forschung: ['Forschung', 'forscher'], technik: ['Technik', 'techniker'], expedition: ['Expedition', 'erkunder'] };
export const SKILLS = {
  kurs:    { branch: 'forschung',  row: 1, name: 'Ausbildungsprogramm', text: 'Erfahrung des Personals wächst doppelt so schnell' },
  beirat:  { branch: 'forschung',  row: 2, name: 'Wissenschaftlicher Beirat', text: '+25 % XP für alles', needs: 'kurs' },
  feld:    { branch: 'forschung',  row: 2, name: 'Eindämmungsfelder', text: 'Nachtereignisse halb so oft', needs: 'kurs' },
  wartung: { branch: 'technik',    row: 1, name: 'Wartungsplan', text: 'Geräte gehen halb so oft kaputt' },
  laerm:   { branch: 'technik',    row: 2, name: 'Lärmschutz', text: 'Arbeit stresst 40 % weniger', needs: 'wartung' },
  schleuse:{ branch: 'technik',    row: 3, name: 'Portalschleuse', text: 'Offenes Portal macht nur halb so unruhig', needs: 'wartung' },
  nerven:  { branch: 'expedition', row: 1, name: 'Nerventraining', text: 'Nerven sinken in den Backrooms 30 % langsamer' },
  band:    { branch: 'expedition', row: 2, name: 'Lange Rollen', text: 'Klebeband reicht 80 statt 50 Felder', needs: 'nerven' },
  kaffee:  { branch: 'expedition', row: 2, name: 'Notration', text: 'Energie sinkt 30 % langsamer', needs: 'nerven' },
  kueche:  { branch: 'expedition', row: 3, name: 'Feldküche', text: 'Essen und Trinken verbrauchen halb so viele Vorräte', needs: 'kaffee' },
};

// Level aus den gesamten XP: Level 1 bei 40 XP, jede Stufe danach 20 XP mehr als die vorige
const step = n => 40 + 20 * n;   // XP von Level n nach n + 1
export function levelInfo(xp = company.xp) {
  let lv = 0, base = 0;
  while (xp >= base + step(lv)) base += step(lv++);
  return { lv, into: xp - base, need: step(lv) };
}
export const points = () => levelInfo().lv - Object.keys(company.skills).filter(k => SKILLS[k]).length;   // entfernte Skills geben ihren Punkt zurueck
export const canLearn = k => !company.skills[k] && points() > 0 && (!SKILLS[k].needs || company.skills[SKILLS[k].needs]);
export function learn(k) {
  if (!canLearn(k)) return;
  company.skills[k] = true;
  company.notify(`Freigeschaltet: ${SKILLS[k].name} – ${SKILLS[k].text}.`, 'good');
}

// Selbsttest der Levelkurve (laeuft einmal beim Laden, kostet nichts)
console.assert(levelInfo(39).lv === 0 && levelInfo(40).lv === 1 && levelInfo(99).lv === 1 && levelInfo(100).lv === 2, 'levelInfo');
