// Expeditionsantrag in vier Mappen hintereinander (Schreibtisch, Aufbau wie papers.js); jede neue kommt erst, wenn die vorige gestempelt ist:
// 1 Team aussuchen → 2 Ausruestung je Person (ein Teil aus dem Vorrat) → 3 Golfcart ja/nein und was aus dem Lager drauf soll → 4 Bestaetigung (unterschreiben, stempeln, Durchschlag).
// Wegwerfen in einem Schritt = ganzer Antrag abgelehnt. Rezepte (keep) nur aus Namen und Arten, damit der Posteingang gespeichert werden kann.
// Nach der Genehmigung (approve): Leute laden das Golfcart (staff.js fetch), ziehen sich an, holen den Koffer (nur mit Ausruestung), die ersten zwei steigen ins Cart.
import { company, docKind, mkDoc, assignJob, tapeMax } from './company.js';
import { SIGN, stampWith } from './papers.js';
import { tearOff } from './desk.js';
import { ROLES } from './staff.js';
import { PROPS } from './props.js';
import { icon } from './icons.js';
import { sfx } from './sound.js';

// Ausruestung fuer den Koffer: [Vorrat company.gear, Icon, Name, Erklaerung, wer darf]
export const ITEMS = [
  ['lampe', 'lampe', 'Taschenlampe', 'leuchtet in Blickrichtung und deckt dort weiter auf', 'erkunder'],
  ['tape', 'tape', 'Klebeband', 'Abroller aufstellen, dann markiert ein Band den Weg', 'erkunder'],
  ['rover', 'rover', 'Rover', 'absetzen und am Klapptisch-PC mit der Rover-App fernsteuern', 'erkunder'],
  ['kamera', 'kamera', 'Tripod-Kamera', 'aufstellen und drehen, am Klapptisch-PC in der Kamera-App ansehen', 'erkunder'],
  ['handkamera', 'handkamera', 'Handkamera', '2 = Foto, 3 = Video an/aus; Aufnahmen liegen danach auf dem Schreibtisch', 'erkunder'],
  ['kabel', 'strom', 'Kabelrolle', 'Strom vom Generator zu Geräten verlegen', 'techniker'],
];
const ITEM = Object.fromEntries(ITEMS.map(it => [it[0], it]));
const mayTake = (o, k) => !ITEM[k][4] || ITEM[k][4] === o.role;
// was aufs Golfcart darf: liegende Moebel/Geraete im Stockwerk des Portals (dorthin kommen die Leute)
const LOADABLE = Object.keys(PROPS).filter(k => !['wand', 'paket', 'plan'].includes(k));
const PROP_ICON = { kamera: 'kamera', generator: 'strom', lader: 'strom', kabel: 'strom', strahler: 'lampe', radio: 'funk', funkturm: 'funk', boden: 'build', planke: 'build', leiter: 'build', kanister: 'strom', pc: 'computer' };
const portalFloor = () => company.rooms.findIndex(r => r.spots.some(s => s.ch === 'P'));
const inStock = k => (company.props ?? []).filter(p => p.kind === k && !p.up && p.at === `f${portalFloor()}`).length;
// Golfcart nur, wenn eins im Vorrat ist (gekauft, main.js GEAR_SHOP) oder schon eins im Portalraum wartet
const carts = () => (company.gear.golfcart ?? 0) + (company.homeCart ? 1 : 0);

const byName = n => company.staff.find(e => e.name === n);
const people = names => names.map(byName).filter(Boolean);
const no = () => `${company.day}-${100 + Math.floor(Math.random() * 900)}`;
const head = (step, title, nr) => `<h3>Expedition ${step}/4 · ${title} <span class="small">Nr. ${nr}</span></h3>`;
// alle Mappen: Wegwerfen = Antrag zurueckgezogen
const reject = lead => { const e = byName(lead); if (e) e.request = null; company.notify('Expeditionsantrag abgelehnt.', 'warn'); };
const step = (lead, next) => res => (res === undefined ? reject(lead) : next(res));
const cardHTML = (k, sub, on, off) => { const [, ic, n, tip] = ITEM[k]; return `<div class="gcard${on ? ' on' : ''}${off ? ' empty' : ''}" data-k="${k}" data-tip="${n}: ${tip}">${icon(ic)}<b>${n}</b><span>${sub}</span></div>`; };

// ---------- 1 Team: wer kommt mit (alle ausser Verwaltung, die frei sind) ----------
function teamDoc(lead) {
  const e = byName(lead);
  if (!e) return null;
  e.request = 'expedition';
  const all = [e, ...company.staff.filter(o => o !== e && o.role !== 'verwaltung' && !o.exploring && !o.suited && !o.request && o.jobs[0] !== 'expedition')];
  const team = new Set([e]), nr = no();
  return {
    title: 'Expedition 1/4: Team', cls: 'form permit exp', ref: true,
    render(el) {
      el.innerHTML = `${head(1, 'Team', nr)}<p>Leitung: <b>${e.name}</b> (${ROLES[e.role].name})</p>
        <p class="small">Wer geht mit in die Backrooms? Anklicken = dabei. Danach stempeln – dann kommt die Ausrüstung.</p>
        <div class="crew">${all.map((o, i) => `<span class="pick who${i ? '' : ' on lead'}" data-i="${i}">${icon(o.role)} ${o.name}</span>`).join('')}</div>`;
      el.querySelectorAll('[data-i]').forEach(p => p.onclick = () => {
        const o = all[p.dataset.i];
        if (o === e) return;
        if (!team.delete(o)) team.add(o);
        p.classList.toggle('on', team.has(o));
      });
    },
    tool: stampWith('TEAM OK', null, () => [...team].map(o => o.name)),
    cb: step(lead, names => mkDoc('expGear', lead, names)),
  };
}

// ---------- 2 Ausruestung: oben die Leute, darunter das Regal der gewaehlten Person; ein Teil pro Person ----------
function gearDoc(lead, names) {
  const team = people(names);
  if (!team.length) return null;
  const kit = Object.fromEntries(team.map(o => [o.name, null]));
  let cur = team[0];
  const nr = no();
  const left = k => (company.gear[k] ?? 0) - Object.values(kit).filter(x => x === k).length;
  return {
    title: 'Expedition 2/4: Ausrüstung', cls: 'form permit exp', ref: true,
    render(el) {
      const box = el.appendChild(document.createElement('div'));   // eigener Kasten: Neuzeichnen laesst den Wegwerfen-Knopf (desk.js) stehen
      const draw = () => {
        box.innerHTML = `${head(2, 'Ausrüstung', nr)}
          <div class="crew">${team.map((o, i) => `<span class="pick who${o === cur ? ' on' : ''}" data-i="${i}">${icon(kit[o.name] ? ITEM[kit[o.name]][1] : o.role)} ${o.name}</span>`).join('')}</div>
          <p class="small">${cur.name} (${ROLES[cur.role].name}) nimmt mit – ein Teil anklicken, nochmal = zurück:</p>
          <div class="gshelf">${ITEMS.filter(it => mayTake(cur, it[0])).map(([k]) => cardHTML(k, kit[cur.name] === k ? 'eingepackt' : `noch ${left(k)}`, kit[cur.name] === k, kit[cur.name] !== k && left(k) <= 0)).join('') || '<p class="small">Für diesen Beruf gibt es nichts.</p>'}</div>
          <p class="small">Leerer Vorrat? Im Computer (Expedix) nachkaufen. Ohne Ausrüstung geht man ohne Koffer.</p>`;
        box.querySelectorAll('[data-i]').forEach(p => p.onclick = () => { cur = team[p.dataset.i]; draw(); });
        box.querySelectorAll('.gcard:not(.empty)').forEach(c => c.onclick = () => { kit[cur.name] = kit[cur.name] === c.dataset.k ? null : c.dataset.k; sfx.paper(); draw(); });
      };
      draw();
    },
    tool: stampWith('GEPACKT', null, () => kit),
    cb: step(lead, k => mkDoc('expCart', lead, names, k)),
  };
}

// ---------- 3 Zusatzausruestung: Golfcart mit oder ohne, und was aus dem Lager drauf soll ----------
function cartDoc(lead, names, kit) {
  const room = company.cartRoom?.() ?? 0, want = {}, nr = no();
  let take = false;
  const n = () => Object.values(want).reduce((a, b) => a + b, 0);
  return {
    title: 'Expedition 3/4: Golfcart', cls: 'form permit exp', ref: true,
    render(el) {
      const box = el.appendChild(document.createElement('div'));
      const draw = () => {
        const kinds = LOADABLE.filter(k => inStock(k)), have = carts();
        if (!have) take = false;
        box.innerHTML = `${head(3, 'Zusatzausrüstung', nr)}
          <p>Golfcart: ${have ? `<span class="pick${take ? ' on' : ''}" data-cart="1">mitnehmen</span>` : ''}<span class="pick${take ? '' : ' on'}" data-cart="">nicht</span>
            <span class="small">${have ? `${company.gear.golfcart ?? 0} im Vorrat` : 'keins im Vorrat – im Expedix-Shop kaufen'}</span></p>
          ${!take ? '<p class="small">Ohne Golfcart gehen alle zu Fuß.</p>' : `<p class="small">Fahrer und Beifahrer fahren durchs Portal. Was soll drauf? Nur, was im Lager liegt – ${n()} von ${room} freien Plätzen gewählt.</p>
            ${company.cartLoad?.length ? `<p class="small">Liegt schon drauf: ${company.cartLoad.map(k => PROPS[k]).join(', ')}</p>` : ''}
            <table class="cartload">${kinds.map(k => `<tr><td>${icon(PROP_ICON[k] ?? 'lager')} ${PROPS[k]}</td><td class="small">${inStock(k)} da</td>
              <td><button data-m="${k}">−</button> <b>${want[k] ?? 0}</b> <button data-p="${k}">+</button></td></tr>`).join('') || '<tr><td class="small">Im Lager liegt nichts.</td></tr>'}</table>`}
          <p class="small">Stempeln = weiter zur Bestätigung.</p>`;
        box.querySelectorAll('[data-cart]').forEach(p => p.onclick = () => { take = !!p.dataset.cart; draw(); });
        box.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { const k = b.dataset.p; if (n() < room && (want[k] ?? 0) < inStock(k)) want[k] = (want[k] ?? 0) + 1; draw(); });
        box.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { const k = b.dataset.m; if (want[k]) want[k]--; draw(); });
      };
      draw();
    },
    tool: stampWith('ZUSATZ OK', null, () => (take ? Object.entries(want).flatMap(([k, c]) => Array(c).fill(k)) : null)),
    cb: step(lead, load => mkDoc('expOk', lead, names, kit, load)),
  };
}

// ---------- 4 Bestaetigung: alles grob zusammengefasst, unterschreiben, stempeln, Durchschlag abreissen ----------
function confirmDoc(lead, names, kit, load) {
  const team = people(names), nr = no();
  if (!team.length) return null;
  return {
    title: 'Expedition 4/4: Bestätigung', cls: 'form permit exp', ref: true,
    render(el) {
      el.innerHTML = `${head(4, 'Bestätigung', nr)}<p>Tag ${company.day} · Leitung: <b>${lead}</b></p>
        <table class="team"><tr><th>Person</th><th>Koffer</th></tr>${team.map(o => `<tr><td>${o.name} <span class="small">${ROLES[o.role].name}</span></td>
          <td>${kit[o.name] ? `${icon(ITEM[kit[o.name]][1])} ${ITEM[kit[o.name]][2]}` : '<span class="small">ohne</span>'}</td></tr>`).join('')}</table>
        <p>Golfcart: <b>${load ? 'ja' : 'nein'}</b>${load?.length ? ` <span class="small">– lädt ${load.map(k => PROPS[k]).join(', ')}</span>` : ''}</p>
        <p class="small">Unterschreiben, stempeln, Durchschlag abreißen = Expedition genehmigt. Dann packen alle und warten am Portal.</p>${SIGN}`;
    },
    tool: stampWith('GENEHMIGT', null, () => true, 'ok', tearOff),
    cb: step(lead, () => approve(lead, team, kit, load)),
  };
}

function approve(lead, team, kit, load) {
  const e = byName(lead);
  if (!e) return;
  e.request = null;
  if (load && !company.homeCart) {   // Golfcart aus dem Vorrat in den Portalraum (main.js parkCart)
    if ((company.gear.golfcart ?? 0) < 1) { company.notify('Kein Golfcart mehr im Vorrat – alle gehen zu Fuß.', 'warn'); load = null; }
    else { company.gear.golfcart--; company.homeCart = true; }
  }
  const fetchers = [...team];   // Ladung reihum verteilen, die Kabelrolle nur an Techniker
  let i = 0;
  for (const o of team) o.fetch = [];
  for (const k of load ?? []) {
    const can = k === 'kabel' ? fetchers.filter(o => o.role === 'techniker') : fetchers;
    if (!can.length) { company.notify('Die Kabelrolle darf nur ein Techniker tragen – bleibt im Lager.', 'warn'); continue; }
    can[i++ % can.length].fetch.push(k);
  }
  for (const o of team) {
    let k = kit[o.name];
    if (k && (company.gear[k] ?? 0) < 1) { company.notify(`${ITEM[k][2]} ist nicht mehr im Vorrat – ${o.name} geht ohne.`, 'warn'); k = null; }
    if (k) company.gear[k]--;   // aus dem Vorrat in den Koffer
    o.lead = o === e;   // wer die Expedition beantragt hat, leitet sie (gruener Anzug)
    o.cartTrip = !!load;
    o.prePause = true;   // nach dem Beladen erst Pause (staff.js expeditionTask)
    o.kit = k ? [k] : []; o.rover = null; o.lamp = false; o.tape = o.tapeEnd = null; o.tapeLen = k === 'tape' ? tapeMax() : null; o.hasCase = false; o.handcam = false;   // ausruesten erst in den Backrooms
    if (!o.exploring && !o.suited) { o.permits = { ...o.permits, expedition: company.day }; assignJob(o, 'expedition'); }
  }
  company.notify(`Expedition genehmigt: ${team.map(o => o.name).join(', ')}${load ? ' mit Golfcart' : ''}.`, 'good');
}

docKind('expTeam', teamDoc);
docKind('expGear', gearDoc);
docKind('expCart', cartDoc);
docKind('expOk', confirmDoc);
