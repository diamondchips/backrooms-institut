// Oberflaeche (DOM): obere Leiste, Werkzeugleiste unten, Personalliste, Personen-Panel mit Zustaenden (Moodles),
// Schubladen fuer Auftraege und Pausen, Skilltree, Bauen, Personal, Hauptmenue, Meldungen.
import { company, clock, breakTimes, assignJob, unlocked, REWARDS, power, outage, morale, buySupplies, SUPPLY_PACK, HIRE_COST, SALARY, requestApplicant } from './company.js';
import { toggleDesk, refreshDesk } from './desk.js';
import { ROLES, NEEDS, TRAITS, JOBS, ROLE_JOBS, breakTip, traitEffects, moodles, workMul, jobInfo } from './staff.js';
import { ROOMS, FURN, compose } from './build.js';
import { snapshot } from './office.js';
import { icon } from './icons.js';
import { SKILLS, BRANCHES, levelInfo, points, canLearn, learn } from './skills.js';
import { openEditor } from './editor.js';
import { guideHTML } from './guide.js';
import { orderInfo } from './fieldtasks.js';

export const ui = { selected: null, group: [], build: null, drawer: null, menu: true, started: false, sk: { x: 10, y: 0, s: 0.8 } };
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

// ui.selected = zuletzt gewaehlte Person (Infofenster), ui.group = alle gewaehlten (Shift-Klick)
export function select(e) {
  for (const o of ui.group) o.selected = false;
  ui.selected = e;
  ui.group = e ? [e] : [];
  if (e) { e.selected = true; setBuild(null); }   // Personenfenster und grosse Fenster schliessen sich gegenseitig
}
export function toggleSelect(e) {
  if (!ui.group.includes(e)) { ui.group.push(e); e.selected = true; ui.selected = e; setBuild(null); return; }
  ui.group.splice(ui.group.indexOf(e), 1); e.selected = false;
  if (ui.selected === e) ui.selected = ui.group.at(-1) ?? null;
}

// Schublade ueber der Werkzeugleiste: 'work' (Prioritaeten), 'research' (Verbesserungen), 'build' (Raeume), 'hire' (Einstellen)
const DRAWERS = { work: () => (company.inBackrooms ? brWorkTable() : workTable()), research: () => skillBoard(), build: () => buildCards(), hire: () => hireCards(), guide: () => guideHTML(ui.guideCat) };
function openDrawer(kind) {
  ui.drawer = ui.drawer === kind ? null : kind;
  ui.build = null;
  if (ui.drawer) select(null);   // Personenfenster zu
  $('#drawer').hidden = !ui.drawer;
  $('#drawer').classList.toggle('dock', ui.drawer === 'work');   // Auftraege: klein ueber der Personalleiste statt gross in der Mitte
  renderDrawer();
  markTools();
}
// ein Fenster: oben Titel, rechts schliessen (kein Umschalten zwischen den Fenstern)
const TITLES = { work: ['wait', 'Aufträge'], research: ['forscher', 'Skilltree'], build: ['build', 'Bauen'], hire: ['hire', 'Personal'], guide: ['buch', 'Guide – so funktioniert das Spiel'] };
const drawerHTML = () => !ui.drawer ? '' : `<div class="dw-box"><div class="dw-tabs"><b class="dw-title">${icon(TITLES[ui.drawer][0])} ${TITLES[ui.drawer][1]}</b><button data-close class="dw-x" ${tipAttr('Schließen (Esc)')}>✕</button></div>
  <div class="dw-body">${DRAWERS[ui.drawer]()}</div></div>`;
const renderDrawer = () => { $('#drawer').innerHTML = drawerHTML(); };
// null = Bauen beenden (Rechtsklick/Esc) und Schublade zu
export function setBuild(type) {
  ui.build = type;
  if (!type && ui.drawer) { ui.drawer = null; $('#drawer').hidden = true; }
  document.querySelectorAll('#drawer [data-room]').forEach(b => b.classList.toggle('on', b.dataset.room === type));
  markTools();
}
function markTools() {
  for (const k of Object.keys(DRAWERS)) $(`#b-${k}`).classList.toggle('on', ui.drawer === k);
}

// Hauptmenue: vor Spielbeginn nur Slots (Neues Spiel / Laden), im Spiel zusaetzlich Weiterspielen und Speichern
export function toggleMenu(open = !ui.menu) {
  if (!ui.started && !open) return;   // ohne gewaehlten Slot bleibt das Hauptmenue offen
  ui.menu = open;
  ui.menuView = null;
  $('#menu').hidden = !open;
  document.body.classList.toggle('title', !ui.started);   // Titelbild: Spiel-Oberflaeche ausblenden
  if (open) renderMenu();
}
// Eigene Ja/Nein-Abfrage statt confirm() (die Vorschau im Editor lehnt Browser-Dialoge sofort ab)
function ask(title, text, yes) {
  return new Promise(done => {
    const d = document.createElement('div');
    d.id = 'ask';
    d.innerHTML = `<div class="menu-box"><h4>${esc(title)}</h4><p>${esc(text)}</p>
      <div class="ask-b"><button data-a="1" class="danger">${esc(yes)}</button><button data-a="0">Abbrechen</button></div></div>`;
    d.onclick = ev => {
      const a = ev.target.closest('[data-a]')?.dataset.a ?? (ev.target === d ? '0' : null);   // Klick daneben = abbrechen
      if (a !== null) { d.remove(); done(a === '1'); }
    };
    document.body.append(d);
    d.querySelector('[data-a="0"]').focus();
  });
}

// Tagesende: grosses Fenster mit Auftrag, Bilanz und (bei erfuelltem Auftrag) einer Belohnung zur Wahl
const REWARD_ICON = { geld: 'geld', forschung: 'forscher', erholt: 'erholt', vorrat: 'hunger', wartung: 'techniker' };
function showDayEnd() {
  const d = company.dayEnd, money = v => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(Math.round(v))} $`;
  const sum = d.rows.reduce((s, [, v]) => s + v, 0);
  const el = document.createElement('div');
  el.id = 'dayend';
  el.innerHTML = `<div class="day-box">
    <div class="day-stamp">TAG ${d.day}<br>ABGESCHLOSSEN</div>
    <p class="day-head">INSTITUT · TAGESBERICHT</p><h1>Tag ${d.day}</h1>
    <p class="small">${d.quests ? `${d.quests} Forschungsauftrag erledigt – die Forschung ist zufrieden.` : 'Kein Forschungsauftrag erledigt – keine Eile, es gibt keine Frist.'}</p>
    <h4>Bilanz</h4>
    <table class="day-sum">${d.rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="${v < 0 ? 'neg' : 'pos'}">${money(v)}</td></tr>`).join('')}
      <tr class="sum"><td>Gesamt</td><td class="${sum < 0 ? 'neg' : 'pos'}">${money(sum)}</td></tr></table>
    <p class="small">${d.t.exps} Expeditionen · ${d.t.repairs} Reparaturen · <b>+${d.t.xp ?? 0} XP</b></p>
    ${d.rewards.length ? `<h4>Belohnung wählen</h4><div class="rewards">${d.rewards.map(k => `<button class="reward" data-r="${k}">${icon(REWARD_ICON[k], 'big')}<b>${REWARDS[k][0]}</b><small>${REWARDS[k][1]}</small></button>`).join('')}</div>` : ''}
    <button class="primary day-next" ${d.rewards.length ? 'disabled' : ''}>${icon('play', 'big')}<span>Weiter zu Tag ${d.day + 1}</span></button></div>`;
  let pick = null;
  el.onclick = ev => {
    const r = ev.target.closest('[data-r]');
    if (r) { pick = r.dataset.r; el.querySelectorAll('.reward').forEach(b => b.classList.toggle('on', b === r)); el.querySelector('.day-next').disabled = false; }
    if (ev.target.closest('.day-next:not([disabled])')) { el.remove(); d.finish(pick); }
  };
  document.body.append(el);
}
export function startGame() { ui.started = true; toggleMenu(false); }

const KEYS = `<kbd>WASD</kbd> Kamera · <kbd>Mausrad</kbd> Zoom · <kbd>Leertaste</kbd> Pause<br>
  <kbd>Klick</kbd> Person wählen · Boden = hinlaufen (<kbd>Shift</kbd> sprinten) · Möbel/Geräte = Aktionen<br>
  <kbd>Rechtsklick</kbd> aufheben / zusammengeklappt absetzen (<kbd>Shift</kbd> aufgestellt) / Getragenes am Ziel benutzen · <kbd>Q</kbd> fallen lassen<br>
  Am Gegenstand stehen + draufzeigen: <kbd>E</kbd> benutzen · <kbd>R</kbd> / <kbd>T</kbd> drehen · <kbd>F</kbd> Golfcart ein-/aussteigen<br>
  Koffer-Ausrüstung: <kbd>1</kbd> aus-/einpacken · <kbd>2</kbd> benutzen (Lampe an/aus, Abroller, Rover absetzen) · Backrooms: <kbd>B</kbd> Bauplan · <kbd>Rechtsklick</kbd> ins Leere/<kbd>Esc</kbd> abbrechen`;
const when = t => (t ? new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'früher');
// juengster ladbarer Spielstand: in der Auswahl als "zuletzt gespielt" markiert
const newestSlot = () => [1, 2, 3].map(n => ({ n, s: company.slotInfo(n) })).filter(o => o.s && !o.s.old).sort((a, b) => (b.s.at ?? 0) - (a.s.at ?? 0))[0]?.n;
// Hauptmenue: links Titel und Punkte, rechts die gewaehlte Seite (Spielstaende / Steuerung); im Titelbild laufen die Backrooms dahinter (main.js)
function renderMenu() {
  const v = ui.menuView, save = ui.started && v === 'load';
  const slots = [1, 2, 3].map(n => {
    const s = company.slotInfo(n), cur = ui.started && n === company.slot;
    const btn = (m, t, cls = '') => `<button data-m="${m}" data-n="${n}" class="${cls}">${t}</button>`;
    const info = !s ? '<span class="small">— leer —</span>'
      : s.old ? '<span class="small">Alter Spielstand, passt nicht mehr</span>'
      : `<b>Tag ${s.day}</b> · ${s.money} $ · ${s.staff} Personen${!ui.started && n === newestSlot() ? ' <span class="tag">zuletzt gespielt</span>' : ''}<br><span class="small">${s.rooms} Räume · ${when(s.at)}</span>`;
    const main = v === 'new' ? btn('new', s ? 'Überschreiben' : 'Hier starten', s ? 'danger' : 'primary')
      : save ? btn('save', 'Speichern', 'primary') + (s && !s.old && !cur ? btn('load', 'Laden') : '')
      : s && !s.old ? btn('load', 'Laden', 'primary') : '';
    return `<div class="slot${cur ? ' cur' : ''}${s ? '' : ' empty'}"><div class="slot-n">${n}</div><div class="slot-i">${info}</div><div class="slot-b">${main}${s && v !== 'new' ? btn('del', '✕', 'danger') : ''}</div></div>`;
  }).join('');
  const side = !v ? '' : `<div class="tm-page"><h2>${{ new: 'Neues Spiel', load: ui.started ? 'Speichern / Laden' : 'Weiterspielen', keys: 'Steuerung' }[v]}</h2>
    ${v === 'keys' ? `<p class="tm-keys">${KEYS}</p>` : `<p class="small">${v === 'new' ? 'Wähle einen Platz für dein Institut.' : ui.started ? `Aktuell Slot ${company.slot} · speichert automatisch (alle 20 s und bei jeder Änderung)` : 'Welchen Spielstand willst du weiterspielen?'}</p><div class="slots">${slots}</div>`}</div>`;
  const resume = ui.started ? 'data-m="play"' : newestSlot() ? 'data-v="load"' : 'disabled';   // vor Spielbeginn: Spielstand auswaehlen
  const item = (attr, t, on) => `<button class="tm-item${on ? ' on' : ''}" ${attr}>${t}</button>`;
  $('#menu').innerHTML = `<div class="tm">
    <div class="tm-logo"><small>EIN INSTITUT · EIN PORTAL</small><h1>BACKROOMS<span>INSTITUT</span></h1></div>
    <nav>${item(resume, 'Weiterspielen', !ui.started && v === 'load')}${item('data-v="new"', 'Neues Spiel', v === 'new')}${ui.started ? item('data-v="load"', 'Speichern / Laden', v === 'load') : ''}
      ${item('data-v="keys"', 'Steuerung', v === 'keys')}${item('data-m="editor"', 'Kachel-Editor')}</nav>
    <p class="tm-ver">INSTITUT-OS v0.9 · NUR FÜR BEFUGTE</p></div>
    ${side}<div class="osd-rec">● REC</div><div class="osd-cam">CAM 01 · LEVEL 0</div>`;
}

// Bild des echten Raums fuer die Baukarte (einmal gezeichnet, dann gemerkt)
const previews = new Map();
const roomPreview = type => previews.get(type) ?? previews.set(type, snapshot(compose([{ type, gx: 0, gy: 0 }]))).get(type);

function buildCards() {
  const cards = Object.entries(ROOMS).filter(([, r]) => !r.fixed).map(([k, r]) => `<button class="card" data-room="${k}">
      <img class="prev" src="${roomPreview(k)}" alt=""><b>${icon(r.icon)} ${r.name}</b><span class="cost">${r.cost} $${r.w ? ' · 2 Plätze' : ''}</span><small>${esc(r.desc)}</small></button>`);
  cards.push(`<button class="card" data-room="aufwerten"><span class="prev big">${icon('build', 'huge')}</span><b>Aufwerten</b><span class="cost">Baupreis × Stufe</span><small>Raum anklicken: bessere Einrichtung (Stufe 1 alt, 2 normal, 3 modern). Je Stufe +25 % Arbeit bzw. schnellere Erholung, Lagerregale +1 Platz. Mehr Arbeitsplätze gibt es nur durch weitere Räume. Gleiche Räume nebeneinander werden ein großer Raum (nur mehr Platz, kein Bonus).</small></button>`);
  cards.push(`<button class="card" data-room="abriss"><span class="prev big">${icon('abriss', 'huge')}</span><b>Abreißen</b><span class="cost">+50 % zurück</span><small>Raum anklicken. Portalraum und Treppenhaus bleiben, nichts darf abgeschnitten werden.</small></button>`);
  return `<h4>Bauen <small>Raum wählen, dann einen grün umrandeten Platz anklicken · Rechtsklick/Esc beendet</small></h4><div class="cards">${cards.join('')}</div>`;
}
const ROLE_DESC = { forscher: 'Forschen: Institut-XP, Forschungsprojekte', verwaltung: 'Verwalten: 1 $ pro Sekunde im Büro', techniker: 'Rundgang: prüft Geräte (45 s sicher), repariert', erkunder: 'Training: weniger Stress, Expeditionen', hausmeister: 'Kein Beruf: putzt, füllt Automaten auf, wirft Tote in Container' };
function hireCards() {
  return `<h4>Personal <small>Stelle ausschreiben: die Bewerbung landet auf dem Schreibtisch – prüfen und stempeln. ${HIRE_COST} $ beim Einstellen, danach ${SALARY} $ Gehalt pro Tag</small></h4><div class="cards">${Object.entries(ROLES).map(([k, r]) => `
    <button class="card role" data-role="${k}"><span class="prev big" style="background:var(--${r.suit})">${icon(k, 'huge')}</span><b>${r.name}</b><span class="cost">${HIRE_COST} $</span><small>${ROLE_DESC[k]}</small></button>`).join('')}</div>`;
}
// Auftrag je Person: genau einer, per Klick gesetzt; nur Auftraege, die ihre Rolle kann
const jobIcon = (e, j) => JOBS[j].icon ?? e.role;   // Beruf = Icon der Rolle
const dur = s => { const m = Math.round(s); return `${Math.floor(m / 60)} Std.${m % 60 ? ` ${m % 60} Min.` : ''}`; };   // 1 s = 1 Spielminute
// Feste Pausen: Anzahl einstellen, Uhrzeiten sehen, Tipp aus dem Durchschnitt des Personals
function breakBar() {
  const tip = breakTip(), n = company.breaks;
  const times = breakTimes().map(t => clock(t)).join(', ') || 'keine';
  const hint = tip ? `<span class="wtip${n < tip.n ? ' bad' : ''}" ${tipAttr('Durchschnitt deines Personals: so lange nach einer Pause, bis das erste Bedürfnis unter 40 % fällt und die Arbeit leidet. Mehr Pausen als nötig kosten nur Arbeitszeit.')}>Tipp: Ø alle ${dur(tip.every)} wird es knapp → <b>${tip.n} Pause${tip.n > 1 ? 'n' : ''}</b> am Tag${n < tip.n ? ' (zu wenig!)' : n > tip.n ? ' (mehr kostet Arbeitszeit)' : ' ✓'}</span>` : '';
  return `<div class="wbreak">${icon('erholt', 'big')}<b>Pausen pro Tag</b><span class="wnum"><button data-brk="-1" ${n ? '' : 'disabled'}>−</button><em>${n}</em><button data-brk="1" ${n < 6 ? '' : 'disabled'}>+</button></span>
    <span class="small">um ${times} – dann gehen alle in den Pausenraum und füllen alles auf.</span>${hint}</div>`;
}
// Auftraege-Fenster: links Person waehlen, rechts ihren einen Auftrag anklicken; darunter die festen Pausen
function workTable() {
  const i = Math.min(ui.workSel ?? Math.max(0, company.staff.indexOf(ui.selected)), company.staff.length - 1), e = company.staff[i];
  const staff = company.staff.map((o, n) => `<button class="wpick${n === i ? ' on' : ''}" data-wsel="${n}">${icon(o.role)}<span><b>${esc(o.name)}</b><small>${ROLES[o.role].name} · ${jobInfo(o.role, o.jobs[0]).name}</small></span></button>`).join('');
  const jobs = e ? ROLE_JOBS[e.role].map(j => {
    const on = e.jobs[0] === j, sp = JOBS[j].special;
    const state = on ? '● Macht das' : !sp ? 'Klick = das machen' : e.request === j ? '✎ Antrag liegt auf dem Schreibtisch' : e.permitted(j) ? `✓ Genehmigt – Klick = ${j === 'expedition' ? 'losschicken' : 'das machen'}` : `Sondereinsatz (Stufe ${sp}) – Klick = beantragen`;
    return `<button class="wjob${on ? ' on' : ''}${sp ? ' special' : ''}" data-job="${i},${j}" ${tipAttr(jobInfo(e.role, j).desc)}><b>${icon(jobIcon(e, j), 'big')} ${jobInfo(e.role, j).name}</b><small>${jobInfo(e.role, j).desc}</small><span class="wstate">${state}</span></button>`;
  }).join('') : '<small>Noch kein Personal.</small>';
  return `<h4>Aufträge <small>Klick auf einen Auftrag = die Person macht nur noch das. Gibt es dafür nichts zu tun, steht sie herum. Helle Karten = Sondereinsatz: erst beantragen, am Schreibtisch genehmigen. Gegessen wird nur in den Pausen (unter 10 % gehen sie trotzdem).</small></h4>
    <div class="work"><div class="wstaff">${staff}</div><div class="wjobs">${jobs}</div></div>${breakBar()}`;
}
// In den Backrooms: nur die Erkunder dort, je einer von drei Auftraegen (main.js setBrJob / autoReturn)
const BR_JOBS = {
  warten: ['wait', 'Auf Befehle warten', 'Macht von selbst nichts – du steuerst ihn per Klick.'],
  erkunden: ['walk', 'Erkunden', 'Geht von selbst zu Stellen, wo noch keiner war, und durch Ausgänge weiter.'],
  heimweg: ['portal', 'Nach Hause finden', 'Sucht grob den Weg zum Portal-Eingang – den Weg kennt er nicht, er probiert Ausgänge aus. Startet zum Feierabend von selbst.'],
};
function brWorkTable() {
  const here = company.staff.filter(o => o.exploring), i = Math.min(ui.workSel ?? Math.max(0, here.indexOf(ui.selected)), here.length - 1), e = here[i];
  const staff = here.map((o, n) => `<button class="wpick${n === i ? ' on' : ''}" data-wsel="${n}">${icon(o.role)}<span><b>${esc(o.name)}</b><small>${BR_JOBS[company.brJob(o)][1]}</small></span></button>`).join('');
  const jobs = e ? Object.entries(BR_JOBS).map(([j, [ic, name, desc]]) => {
    const on = company.brJob(e) === j;
    return `<button class="wjob${on ? ' on' : ''}" data-brjob="${i},${j}"><b>${icon(ic, 'big')} ${name}</b><small>${desc}</small><span class="wstate">${on ? '● Macht das' : 'Klick = das machen'}</span></button>`;
  }).join('') : '<small>Keiner in den Backrooms.</small>';
  return `<h4>Aufträge in den Backrooms <small>Klick auf einen Auftrag = der Erkunder macht das. Ein eigener Befehl von dir (Klick auf die Karte) stellt ihn auf „Auf Befehle warten“.</small></h4>
    <div class="work"><div class="wstaff">${staff}</div><div class="wjobs">${jobs}</div></div>`;
}
// Skilltree als Pinnwand: je Ast eine Spalte Karteikarten, rote Faeden von der Voraussetzung zur naechsten Karte
const BOARD = { colW: 430, rowH: 160, top: 60, cw: 190, ch: 118 };
function cardPos(k) {
  const s = SKILLS[k], col = Object.keys(BRANCHES).indexOf(s.branch);
  const same = Object.keys(SKILLS).filter(o => SKILLS[o].branch === s.branch && SKILLS[o].row === s.row), i = same.indexOf(k);
  return { x: col * BOARD.colW + BOARD.colW / 2 + (i - (same.length - 1) / 2) * (BOARD.cw + 16), y: BOARD.top + (s.row - 1) * BOARD.rowH + BOARD.ch / 2 };
}
const tilt = k => ([...k].reduce((a, c) => a + c.charCodeAt(0), 0) % 7) - 3;   // jede Karte haengt etwas schief, immer gleich
function skillBoard() {
  const { lv, into, need } = levelInfo(), pts = points(), W = 3 * BOARD.colW, H = BOARD.top + 3 * BOARD.rowH;
  const threads = Object.entries(SKILLS).filter(([, s]) => s.needs).map(([k, s]) => {
    const a = cardPos(s.needs), b = cardPos(k);
    return `<line x1="${a.x}" y1="${a.y - BOARD.ch / 2 + 8}" x2="${b.x}" y2="${b.y - BOARD.ch / 2 + 8}" class="${company.skills[k] ? 'on' : ''}"/>`;
  }).join('');
  const heads = Object.entries(BRANCHES).map(([, [name, ic]], c) => `<div class="pin-head" style="left:${c * BOARD.colW + BOARD.colW / 2}px">${icon(ic)} ${name}</div>`).join('');
  const cards = Object.entries(SKILLS).map(([k, s]) => {
    const p = cardPos(k), has = company.skills[k], ok = canLearn(k), locked = s.needs && !company.skills[s.needs];
    const state = has ? '✓ FREIGESCHALTET' : locked ? `<span class="fx-bad">Erst: ${SKILLS[s.needs].name}</span>` : ok ? '▶ Klick = freischalten (1 Punkt)' : 'Kein Skillpunkt frei';
    return `<button class="pin-card${has ? ' has' : ok ? ' ok' : ''}${locked ? ' locked' : ''}" data-skill="${k}" ${ok ? '' : 'disabled'}
      style="left:${p.x - BOARD.cw / 2}px;top:${p.y - BOARD.ch / 2}px;width:${BOARD.cw}px;height:${BOARD.ch}px;--r:${tilt(k)}deg"><b>${s.name}</b><small class="fx-good">▲ ${s.text}</small><span class="pin-state">${state}</span></button>`;
  }).join('');
  const { x, y, s } = ui.sk;
  return `<h4>Institut-Level ${lv} · <b class="pts">${pts} Skillpunkt${pts === 1 ? '' : 'e'} frei</b> · ${into} / ${need} XP bis Level ${lv + 1}<small>XP gibt es für gute Arbeit: Bänder und Protokolle auswerten, Feld-Tasks, erfüllte Aufträge. Jedes Level = 1 Skillpunkt.</small></h4>
    <p class="sk-legend"><span class="fx-good">▲ grün</span> = Wirkung · <span class="lg-ok">gold umrandet</span> = jetzt freischaltbar · <span class="lg-has">dunkel</span> = schon freigeschaltet · grau = erst die Karte darüber · <kbd>Mausrad</kbd> zoomen · <kbd>Ziehen</kbd> verschieben</p>
    <div class="sk-view"><div class="board" style="width:${W}px;height:${H}px;transform:translate(${x}px,${y}px) scale(${s})"><svg width="${W}" height="${H}">${threads}</svg>${heads}${cards}</div></div>`;
}
// Skilltree bewegen: Mausrad zoomt um den Mauszeiger, Ziehen verschiebt
let skDrag = null;
const skApply = () => { const b = $('.sk-view .board'); if (b) b.style.transform = `translate(${ui.sk.x}px,${ui.sk.y}px) scale(${ui.sk.s})`; };
function initSkillView() {
  const d = $('#drawer');
  d.addEventListener('wheel', ev => {
    const v = ev.target.closest('.sk-view');
    if (!v) return;
    ev.preventDefault();
    const r = v.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top, sk = ui.sk;
    const ns = Math.min(2.5, Math.max(0.35, sk.s * (ev.deltaY < 0 ? 1.15 : 1 / 1.15)));
    Object.assign(sk, { x: mx - (mx - sk.x) * ns / sk.s, y: my - (my - sk.y) * ns / sk.s, s: ns });
    skApply();
  }, { passive: false });
  d.addEventListener('mousedown', ev => { if (ev.button === 0 && ev.target.closest('.sk-view')) skDrag = { cx: ev.clientX, cy: ev.clientY, x: ui.sk.x, y: ui.sk.y, moved: false }; });
  addEventListener('mousemove', ev => {
    if (!skDrag) return;
    const dx = ev.clientX - skDrag.cx, dy = ev.clientY - skDrag.cy;
    if (Math.abs(dx) + Math.abs(dy) > 4) skDrag.moved = true;
    if (skDrag.moved) { ui.sk.x = skDrag.x + dx; ui.sk.y = skDrag.y + dy; skApply(); }
  });
  addEventListener('mouseup', () => setTimeout(() => { skDrag = null; }));   // nach dem click-Ereignis loeschen, damit Ziehen keine Karte kauft
}

// ---------- Erklaerungen ----------
// Hover-Tipp: jedes Element mit data-tip (auch die Spielfeld-Leinwand, main.js setzt dort den Text) zeigt ihn am Mauszeiger
function initTips() {
  const tip = document.createElement('div');
  tip.id = 'tip'; tip.className = 'win'; tip.hidden = true;
  document.body.append(tip);
  addEventListener('mousemove', ev => {
    const text = ev.target.closest?.('[data-tip]')?.dataset.tip;
    tip.hidden = !text;
    if (!text) return;
    if (tip.textContent !== text) tip.textContent = text;
    const x = Math.min(ev.clientX + 14, innerWidth - tip.offsetWidth - 6), y = ev.clientY + 18 + tip.offsetHeight > innerHeight ? ev.clientY - tip.offsetHeight - 8 : ev.clientY + 18;
    tip.style.left = `${x}px`; tip.style.top = `${y}px`;
  });
}
const tipAttr = t => `data-tip="${esc(t)}"`;
// Moebel -> wofuer es da ist (aus Beduerfnissen und Rollen abgeleitet)
export function furnitureTip(ch) {
  const uses = [...Object.values(NEEDS).filter(n => n.at.includes(ch)).map(n => `füllt ${n.name}`),
    ...Object.values(ROLES).filter(r => r.work.includes(ch)).map(r => `Arbeitsplatz ${r.name}`)];
  return `${FURN[ch]}${uses.length ? `: ${uses.join(', ')}` : ''}`;
}
const NEED_TIP = k => { const n = NEEDS[k]; return `${n.name}: sinkt mit der Zeit. Auffüllen an ${[...n.at].map(c => FURN[c]).join(', ')}. Im ${ROOMS[n.room].name} schneller, danach „Erholt“ (+15 % Arbeit).`; };

export function initUI() {
  initTips();
  initSkillView();
  // links Zeitstempel wie ein Camcorder, Mitte Geld + Institut-Level gross, daneben kleine Werte (leuchten rot, wenn knapp)
  $('#hud').innerHTML = `<span class="stat h-time" ${tipAttr('Arbeitstag 08:00–18:00 (4 Minuten). Danach kommt die Tagesbilanz: Gehälter und Strom werden bezahlt, das Spiel speichert automatisch.')}><i class="rec">●</i><b id="h-day"></b></span>
    <span class="h-main"><span class="stat big" ${tipAttr('Geld. Einnahmen: Verwaltung im Büro, Feld-Tasks, erfüllte Aufträge. Ausgaben: 40 $ Gehalt pro Person und Tag, Strom (Techniker senken ihn), Vorräte, Bauen, Einstellen.')}>${icon('geld', 'big')}<b id="h-money"></b></span>
    <span class="stat big" ${tipAttr('Institut-Level und XP. XP gibt es für gute Arbeit: Bänder und Protokolle auswerten, Feld-Tasks, erfüllte Aufträge. Jedes Level bringt 1 Skillpunkt für den Skilltree.')}><b id="h-res"></b></span></span>
    <span class="h-mini"><span class="stat" ${tipAttr(`Vorräte: Jedes Essen und Trinken verbraucht 1. Leer = niemand kann essen oder trinken. Klick auf „+“: ${SUPPLY_PACK[0]} Vorräte für ${SUPPLY_PACK[1]} $.`)}>${icon('hunger')}<b id="h-sup"></b><button id="b-sup" class="mini">+</button></span>
    <span class="stat" ${tipAttr('Plankenbündel (liegend und getragen). Damit baut ein Erkunder in den Backrooms Bretterwände: dort B drücken, Bauplan setzen, Planken hinbringen. Nachkaufen: Schreibtisch-PC, LagerKauf.')}>${icon('lager')}<b id="h-plank"></b></span>
    <span class="stat" ${tipAttr('Benzinkanister. Ein Generator in den Backrooms läuft mit vollem Tank etwa 3 Minuten, dann geht das Licht aus. Kanister hintragen, Klick auf den Generator = auftanken. Nachkaufen: Schreibtisch-PC, LagerKauf.')}>${icon('strom')}<b id="h-fuel"></b></span>
    <span class="stat" ${tipAttr('Zufriedenheit des Instituts: wie gut das Personal versorgt ist. Stromausfälle, Wesen, Verletzte, Vermisste und ein offenes Portal drücken sie. Ab 75 % arbeiten alle 10 % schneller, unter 40 % langsamer, unter 25 % kündigt am Feierabend jemand.')}>${icon('motiviert')}<b id="h-mood"></b></span>
    <span class="stat" ${tipAttr('Strom dieser Etage: Verbrauch / Leistung. Schaltschränke liefern je 4, Computer, Laborbänke, Automaten usw. verbrauchen je 1. Überlastet = Stromausfälle viel häufiger – Technikraum bauen.')}>${icon('strom')}<b id="h-power"></b></span></span>
    <span class="grp speed">${['pause', 'play', 'fast', 'faster'].map((n, i) => `<button data-speed="${i}" ${tipAttr(['Pause (Leertaste)', 'Normale Geschwindigkeit', 'Schnell (2×)', 'Sehr schnell'][i])}>${icon(n)}</button>`).join('')}</span>
    <button id="b-menu" class="sys" ${tipAttr('Hauptmenü: Speichern, Laden, Steuerung')}>${icon('menu')} Menü <kbd>Esc</kbd></button>`;
  $('#toolbar').innerHTML = `
    <button id="b-desk" class="tool" ${tipAttr('Schreibtisch: Bewerbungen, Anträge, Kamera-Aufnahmen, Fax der Leitung.')}>${icon('verwaltung', 'big')}<span>Schreibtisch</span><b id="h-inbox" class="badge"></b></button>
    <button id="b-work" class="tool" ${tipAttr('Aufträge: wer macht was in welcher Reihenfolge.')}>${icon('wait', 'big')}<span>Aufträge</span></button>
    <button id="b-research" class="tool" ${tipAttr('Skilltree: Skillpunkte (1 pro Institut-Level) für neue Fähigkeiten ausgeben.')}>${icon('forscher', 'big')}<span>Skilltree</span><b id="h-pts" class="badge"></b></button>
    <button id="b-build" class="tool" ${tipAttr('Räume anbauen. Jeder Raum braucht einen Flur daneben.')}>${icon('build', 'big')}<span>Bauen</span></button>
    <button id="b-guide" class="tool" ${tipAttr('Guide: alle Features und das ganze Spiel erklärt, mit Bildern.')}>${icon('buch', 'big')}<span>Guide</span></button>
    <button id="b-hire" class="tool" ${tipAttr(`Leute einstellen (${HIRE_COST} $, danach ${SALARY} $ pro Tag).`)}>${icon('hire', 'big')}<span>Personal</span></button>
    <button id="b-floor" class="tool" ${tipAttr('Zweite Etage über dem Treppenhaus: mehr Platz zum Bauen.')}>${icon('floor', 'big')}<span id="floor-l"></span></button>`;
  document.body.classList.add('title');
  renderMenu();

  document.querySelectorAll('[data-speed]').forEach(b => b.onclick = () => { company.speed = +b.dataset.speed; });
  $('#b-menu').onclick = () => toggleMenu(true);
  $('#menu').onclick = async ev => {
    const b = ev.target.closest('[data-m], [data-v]');
    if (!b) return;
    const m = b.dataset.m, n = +b.dataset.n, lose = `Ungespeicherter Fortschritt in Slot ${company.slot} geht verloren.`;
    if (m === 'play') toggleMenu(false);
    if (m === 'load' && (!ui.started || await ask(`Slot ${n} laden?`, lose, 'Laden')) && company.load(n)) startGame();
    if (b.dataset.v) { ui.menuView = ui.menuView === b.dataset.v ? null : b.dataset.v; renderMenu(); }
    if (m === 'new') {
      const old = company.slotInfo(n) && `Der Spielstand in Slot ${n} wird überschrieben.`;
      if (!ui.started) { if (!old || await ask(`Neues Spiel in Slot ${n}?`, old, 'Überschreiben')) { company.slot = n; startGame(); } }
      else if (await ask(`Neues Spiel in Slot ${n}?`, old || lose, 'Neu starten')) company.newGame(n);
    }
    if (m === 'save' && (n === company.slot || !company.slotInfo(n) || await ask(`Slot ${n} überschreiben?`, 'Der alte Spielstand dort ist dann weg.', 'Überschreiben'))) { company.save(n); renderMenu(); }
    if (m === 'del' && await ask(`Slot ${n} löschen?`, 'Das kann man nicht rückgängig machen.', 'Löschen')) { company.deleteSlot(n); renderMenu(); }
    if (m === 'keys') $('#m-keys').hidden = !$('#m-keys').hidden;
    if (m === 'editor') openEditor();
  };
  $('#b-sup').onclick = buySupplies;
  $('#b-desk').onclick = () => toggleDesk();
  $('#b-work').onclick = () => openDrawer('work');
  $('#b-research').onclick = () => openDrawer('research');
  $('#b-build').onclick = () => { select(null); openDrawer('build'); };
  $('#b-hire').onclick = () => openDrawer('hire');
  $('#b-guide').onclick = () => openDrawer('guide');
  $('#b-floor').onclick = () => company.switchFloor();
  $('#drawer').onclick = ev => {
    if (ev.target.id === 'drawer') return openDrawer(ui.drawer);   // Klick auf den dunklen Hintergrund = schliessen
    const b = ev.target.closest('button');
    if (skDrag?.moved) return;   // Skilltree verschoben, kein Klick auf eine Karte
    if (b?.dataset.close !== undefined) return openDrawer(ui.drawer);
    if (b?.dataset.room) { select(null); const r = b.dataset.room; openDrawer(ui.drawer); setBuild(r); }   // Fenster zu, damit man auf die Karte klicken kann
    if (b?.dataset.role) requestApplicant(b.dataset.role);
    if (b?.dataset.job) jobCmd(b.dataset.job);
    if (b?.dataset.brjob) { const [n, j] = b.dataset.brjob.split(','); company.setBrJob(company.staff.filter(o => o.exploring)[+n], j); }
    if (b?.dataset.wsel) ui.workSel = +b.dataset.wsel;
    if (b?.dataset.gcat) { ui.guideCat = b.dataset.gcat; renderDrawer(); $('#drawer .g-list').scrollTop = 0; }
    if (b?.dataset.brk) company.breaks = Math.max(0, Math.min(6, company.breaks + +b.dataset.brk));
    if (b?.dataset.skill) learn(b.dataset.skill);
    if (b?.dataset.job || b?.dataset.brjob || b?.dataset.skill || b?.dataset.role || b?.dataset.wsel || b?.dataset.brk) renderDrawer();
  };
  // mousedown: Liste und Panel werden laufend neu gebaut, ein click ginge dabei verloren
  $('#roster').onmousedown = ev => { const b = ev.target.closest('[data-i]'); if (b) { const e = company.staff[+b.dataset.i]; ev.shiftKey ? toggleSelect(e) : select(e); company.focus?.(e); } };
  $('#panel').onmousedown = ev => {
    if (ev.target.closest('#b-lift') && ui.selected) company.sendToFloor(ui.selected);
    if (ev.target.closest('#b-lamp') && ui.selected) Object.assign(ui.selected, { lamp: !ui.selected.lamp, lampOff: true });
    if (ev.target.closest('#b-handcam') && ui.selected) ui.selected.handcam = !ui.selected.handcam;
    const tb = ev.target.closest('[data-tape]');
    if (tb && ui.selected) company.tapeCmd(ui.selected, tb.dataset.tape);
    const rb = ev.target.closest('[data-rover]');
    if (rb && ui.selected) company.roverCmd(ui.selected, rb.dataset.rover);
    const cb = ev.target.closest('[data-cart]');
    if (cb && ui.selected) company.cartCmd(ui.selected, cb.dataset.cart);
    const pb = ev.target.closest('[data-prop]');
    if (pb && ui.selected) company.propCmd(ui.selected, pb.dataset.prop);
    if (ev.target.closest('#b-realname') && ui.selected) ui.selected.name = ui.selected.realName;
    if (ev.target.closest('#b-details')) ui.details = !ui.details;
    if (ev.target.closest('#b-close')) select(null);
  };
  $('#panel').onchange = ev => {
    if (ev.target.name === 'nick' && ui.selected) ui.selected.name = ev.target.value.trim() || ui.selected.realName;   // leer = echter Name
  };
  $('#panel').onkeydown = ev => { if (ev.target.name === 'nick' && ev.key === 'Enter') ev.target.blur(); };
  // Personalliste, Seitenleiste und Schreibtisch beginnen unter der oberen Leiste
  new ResizeObserver(() => document.body.style.setProperty('--hud-h', `${$('#hud').offsetHeight}px`)).observe($('#hud'));
  company.notify = (msg, kind = '') => {
    const d = document.createElement('div');
    d.className = `toast ${kind}`; d.textContent = msg;
    $('#toasts').prepend(d);
    setTimeout(() => d.remove(), 6000);
  };
}

// "i,job": Person i bekommt diesen Auftrag (Sondereinsatz: erst Antrag, company.js assignJob)
const jobCmd = code => { const [i, job] = code.split(','); assignJob(company.staff[+i], job); };
const bar = v => `<span class="bar"><i style="width:${Math.round(v * 100)}%;background:${v < 0.2 ? '#c65a4b' : v < 0.4 ? '#d8b84a' : '#7fae5a'}"></i></span>`;
// Portrait = die Figur selbst von vorn, Kopf und Oberkoerper (Kleidung je Rolle, auf Expedition der Schutzanzug); je Aussehen einmal gezeichnet
const faces = new Map();
function portrait(e) {
  const k = `${e.outfit}|${e.suited ? e.hazmat?.() ?? e.suit : ''}`;
  if (!faces.has(k)) {
    const keep = { pose: e.pose, angle: e.angle, walk: e.walk, phase: e.phase };
    Object.assign(e, { pose: null, angle: Math.PI / 4, walk: 0, phase: 0 });
    e.paintLook();
    Object.assign(e, keep);
    const { width: w, height: h } = e.sprite, px = e.sctx.getImageData(0, 0, w, h).data;
    let x0 = w, x1 = 0, y0 = h, y1 = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const ch = Math.round((y1 - y0) * 0.55), cw = Math.max(x1 - x0 + 1, ch), c = document.createElement('canvas');   // oberer Teil: Kopf bis Bauch
    c.width = cw; c.height = ch;
    c.getContext('2d').drawImage(e.sprite, Math.round((x0 + x1 - cw) / 2), y0, cw, ch, 0, 0, cw, ch);
    faces.set(k, c.toDataURL());
  }
  return faces.get(k);
}
const worstOf = e => moodles(e).filter(m => !m.good).sort((a, b) => b.lv - a.lv)[0];
let last = {};
// nur schreiben, wenn sich der Inhalt geaendert hat (sonst flackern Auswahlfelder)
const put = (id, html) => { if (last[id] !== html) { last[id] = html; $(id).innerHTML = html; } };

export function updateUI() {
  put('#h-day', `Tag ${company.day} · ${clock()}${company.dayEnd ? ' · Feierabend' : company.paused ? ' · Pause' : ''}`);
  if (company.dayEnd && !$('#dayend')) showDayEnd();
  if (ui.drawer === 'work' || ui.drawer === 'research') put('#drawer', drawerHTML());   // Antraege, Genehmigungen und Auftraege live zeigen
  put('#h-money', `${Math.round(company.money)} $`);
  const L = levelInfo(), pts = points();
  put('#h-res', `<span class="lvl">LV ${L.lv}</span><span class="xpbar"><i style="width:${Math.round(L.into / L.need * 100)}%"></i></span><small>${L.into}/${L.need} XP</small>`);
  put('#h-pts', pts > 0 ? `${pts}` : '');
  put('#h-plank', String(company.countProp?.('planke') ?? 0));
  put('#h-fuel', String(company.countProp?.('kanister') ?? 0));
  put('#h-sup',`<span class="${company.supplies < 10 ? 'bad' : ''}">${Math.floor(company.supplies)}</span>`);
  const mo = morale();
  put('#h-mood', `<span class="${mo < 40 ? 'bad' : ''}">${mo} %</span>`);
  const pw = power(company.floor);
  put('#h-power', `<span class="${pw.used > pw.made || outage(company.floor) ? 'bad' : ''}">${outage(company.floor) ? 'AUSFALL' : `${pw.used}/${pw.made}`}</span>`);
  put('#floor-l', company.rooms.length > 1 ? `Etage ${company.floor + 1} ⇄` : 'Etage 2 (1000 $)');
  $('#b-floor').hidden = company.rooms.length < 2 && !unlocked('etage');
  $('#toolbar').querySelectorAll('button').forEach(b => { b.style.display = company.inBackrooms && b.id !== 'b-work' ? 'none' : ''; });   // in den Backrooms nur Auftraege (zurueck geht es nur durchs Portal)
  document.querySelectorAll('[data-speed]').forEach(b => b.classList.toggle('on', +b.dataset.speed === company.speed));
  // Forschungsauftrag immer sichtbar (keine Frist); dazu laufende Krisen
  const fo = ui.started && orderInfo();   // erst nach Spielstart: sonst entsteht der Auftrag schon hinter dem Menue
  put('#goals', `${fo ? `<h4 ${tipAttr(`Forschungsauftrag von ${fo.by}: kommt als Blatt auf den Schreibtisch – unterschreiben und stempeln = annehmen. Keine Frist. Erkunder hinschicken, auf das Auge klicken. Fotos und Berichte am Schreibtisch auswerten – erst dann geht die Geschichte weiter.`)}>${icon('eye')} Forschung · Spur ${fo.step}</h4>
    <p class="${fo.done ? 'done' : ''}">${fo.done ? '✓ ' : ''}${fo.title}</p>
    <p class="small">${fo.text}${!fo.open ? '' : ` Belohnung bis ${fo.reward.money} $ + ${fo.reward.xp} XP`}</p>` : ''}
    ${ui.started ? (company.goals?.() ?? []).map(g => `<h4>${icon('build')} ${g.head}</h4><p>${g.title}</p><p class="small">${g.text}</p>`).join('') : ''}
    ${company.inspection > 0 ? `<p class="bad">Inspektion in ${Math.ceil(company.inspection)} s!</p>` : ''}`);
  put('#roster', company.staff.map((e, i) => {
    if (!!e.exploring !== company.inBackrooms) return '';   // nur wer gerade dort ist, wo du hinschaust
    // Portrait: Rollenbild auf Anzugfarbe, Rand = schlimmster Zustand, kleines Bild unten = was er gerade tut
    const w = worstOf(e);
    return `<button data-i="${i}" class="por mood${w?.lv ?? 0}${e === ui.selected || ui.group.includes(e) ? ' on' : ''}" ${tipAttr(`${e.name} – ${ROLES[e.role].name}${e.exploring && e.room?.name ? ` · ${e.room.name}` : ''}\n${e.status}${w ? `\n${w.name}: ${w.text}` : ''}`)}>
      <img class="por-face" src="${portrait(e)}" alt=""><span class="por-do">${icon(w?.icon ?? e.icon)}</span><small>${esc(e.name.split(' ')[0])}</small></button>`;
  }).join(''));
  const e = ui.selected;
  if (e && !company.staff.includes(e)) select(null);
  // Aktionskarte unten: Personalakte (Foto, Name, Rolle), grosse Auftrags-Knoepfe, Beduerfnisse, Aktionen; der Rest unter "Details"
  put('#panel-head', !e ? '' : `<div class="ph"><img class="photo-id" src="${portrait(e)}" alt="">
    <div class="ph-i"><input type="text" name="nick" class="nick" maxlength="24" value="${esc(e.name)}" ${tipAttr('Spitzname: hier umbenennen, Enter zum Übernehmen.')}>
    <p class="small">${ROLES[e.role].name} · ${TRAITS[e.trait].name} · <span ${tipAttr('Erfahrungsstufe: steigt beim Arbeiten. Höher = schneller im Beruf.')}>Stufe ${e.level}</span> · Nr. ${e.pnr}</p>
    ${e.name !== e.realName ? `<p class="small">Echter Name: ${esc(e.realName)} <button id="b-realname" ${tipAttr('Spitzname entfernen, wieder den echten Namen zeigen.')}>↺</button></p>` : ''}</div>
    <button id="b-details" class="${ui.details ? 'on' : ''}" ${tipAttr('Auftrag, Eigenschaft, Leistung')}>Details</button><button id="b-close" ${tipAttr('Schließen (Rechtsklick)')}>✕</button></div>`);
  const ms = e ? moodles(e) : [];
  put('#panel-live', !e ? '' : `<div class="p-row"><p class="doing">${icon(e.icon, 'big')}<b>${esc(e.status)}</b></p>
    <span class="moodles">${ms.map(m => `<span class="moodle ${m.good ? 'good' : `lv${m.lv}`}" ${tipAttr(`${m.name}: ${m.text}`)}>${icon(m.icon)}</span>`).join('')}</span></div>
    <div class="p-needs">${Object.entries(NEEDS).map(([k, n]) => `<span class="need" ${tipAttr(NEED_TIP(k))}>${icon(k)}${bar(e.needs[k])}</span>`).join('')}</div>
    ${ui.details ? `<div class="p-details"><table class="p-facts">
      <tr><th>Auftrag</th><td>${icon(jobIcon(e, e.jobs[0]))} <b>${jobInfo(e.role, e.jobs[0]).name}</b> <span class="small">– ${jobInfo(e.role, e.jobs[0]).desc}</span></td></tr>
      <tr><th>Eigenschaft</th><td><b>${TRAITS[e.trait].name}</b> <span class="small">${TRAITS[e.trait].desc}</span><br>${traitEffects(TRAITS[e.trait]).split(', ').filter(Boolean).map(t => `<span class="${t.startsWith('braucht') ? 'fx-bad' : 'fx-good'}">${t.startsWith('braucht') ? '▼' : '▲'} ${t}</span>`).join(' ')}</td></tr>
      <tr ${tipAttr('Wie schnell die Person arbeitet. Schlechte Zustände senken sie; Motiviert, Erholt und Erfahrung heben sie.')}><th>Leistung</th><td><b class="${workMul(e) >= 1 ? 'fx-good' : 'fx-bad'}">${Math.round(workMul(e) * 100)} %</b></td></tr>
      </table>
      ${ms.map(m => `<p class="mtext ${m.good ? 'good' : `lv${m.lv}`}"><b>${m.name}</b> ${m.text}</p>`).join('')}</div>` : ''}
    <div class="p-acts">
    ${e.exploring && e.hasCase && e.kit?.includes('lampe') && (e.lamp || !company.handsFull(e)) ? `<button id="b-lamp" ${tipAttr('Taschenlampe aus dem Koffer: leuchtet in Blickrichtung und deckt dort weiter auf.')}>${icon('lampe')} Taschenlampe ${e.lamp ? 'ablegen' : 'ausrüsten'} (Akku ${Math.ceil(e.lampBat ?? 100)} %)</button>` : ''}
    ${e.exploring && e.hasCase && e.kit?.includes('handkamera') && (e.handcam || !company.handsFull(e)) ? `<button id="b-handcam" ${tipAttr('Handkamera (Taste 1): in der Hand ist Taste 2 = Foto, Taste 3 = Video starten / stoppen. Akku und Speicher reichen für eine Expedition – sparsam filmen! Die Aufnahmen liegen danach auf dem Schreibtisch.')}>${icon('handkamera')} Handkamera ${e.handcam ? 'ablegen' : 'ausrüsten'} (${e.shots?.length ?? 0} Aufn. · ${company.camInfo?.(e) ?? ''})</button>` : ''}
    ${(company.tapeActions?.(e) ?? []).map(([a, txt]) => `<button data-tape="${a}" ${tipAttr('Klebeband: aufgestellt hält er das Bandende und legt es beim Laufen aus (max. 50 Felder). Dem Band zurück folgen = einrollen. Loslassen/Anheben geht überall, Abbauen nur am Abroller mit dem Band in der Hand.')}>${icon('tape')} ${txt}</button>`).join('')}
    ${(company.roverActions?.(e) ?? []).map(([a, txt]) => `<button data-rover="${a}" ${tipAttr('Rover: absetzen, dann am Klapptisch-PC (Rover-App) steuern – Klick auf den Boden fährt ihn (langsam). Du siehst nur, was seine Kamera sieht; danach ist es wieder dunkel.')}>${icon('rover')} ${txt}</button>`).join('')}
    ${(company.cartActions?.(e) ?? []).map(([a, txt]) => `<button data-cart="${a}" ${tipAttr('Golfcart: Klick aufs Cart = einsteigen (erst Fahrer, dann Beifahrer). Der Fahrer fährt, wohin du klickst.')}>${icon('cart')} ${txt}</button>`).join('')}
    ${(company.propActions?.(e) ?? []).map(([a, txt]) => `<button data-prop="${a}" ${tipAttr('Klappmöbel und PC: Klick drauf = hingehen und aufheben, Klick auf einen aufgestellten Klappstuhl = hinsetzen. Den PC nur auf einen Klapptisch stellen; arbeiten geht nur auf einem Klappstuhl davor (Klick auf den PC). Mit Möbel in der Hand Klick aufs Golfcart = aufladen. Aufgestellt bleibt alles stehen – auch in den Backrooms.')}>${icon('lager')} ${txt}</button>`).join('')}
    ${company.rooms.length > 1 ? `<button id="b-lift" ${tipAttr('Person geht übers Treppenhaus auf die andere Etage.')}>${icon('floor')} Treppe: Etage ${company.rooms.indexOf(e.room) === 0 ? 2 : 1}</button>` : ''}
    </div>`);
  $('#panel').hidden = !e || !!ui.drawer;   // offene Schublade liegt an derselben Stelle
  const open = company.inbox.filter(d => !d.ref).length;   // ref = schon auf dem Tisch
  put('#h-inbox', open ? `${open}` : '');
  $('#b-desk').classList.toggle('alert', open > 0);
  refreshDesk();
}
