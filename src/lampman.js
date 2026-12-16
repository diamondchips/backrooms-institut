// Lampenmann (Weihnachts-Zone, Nutzer-Bilder aus dem Film): kleine Puppe im Anzug, sitzt im Holz-Rollstuhl (office.js Kachel '°').
// Gezeichnet wie eine Spielfigur (Player), bewegt sich aber nie; reach 0..1 hebt die linke Hand zur Lampenkette.
import { Player, OUTFITS } from './player.js';
import { S } from './iso.js';

OUTFITS.lampenmann = { shirt: '#e8e4d8', tie: '#1e2632', neck: '#1e2632',   // graubraunes Sakko, weisses Hemd, dunkles Halstuch
  pants: { suit: '#4a4238', suitLight: '#5a5246', suitDark: '#36302a', fold: '#423a32' },
  coat: { suit: '#6a6052', suitLight: '#7e7464', suitDark: '#4a4238', fold: '#5a5246', edge: '#2a2620' } };

export class LampMan extends Player {
  constructor(x, y) {
    super(x, y, null);
    Object.assign(this, { outfit: 'lampenmann', pose: 'sit', angle: Math.PI / 2, tall: 0.85, reach: 0 });   // blickt nach +y wie der Stuhl
  }
  flail(side, T, g) { return side < 0 ? [g + this.reach * 2.3, this.reach * 0.9] : [g, 0]; }   // linke Hand (zur Lampe hin) nach vorn oben
  paintBare(s, head, f, H) {   // dazu eine runde Brille
    super.paintBare(s, head, f, H);
    const side = (f.x - f.y) / Math.SQRT2, cx = Math.round(head.x + side * 1.6 * S), cy = Math.round(head.y + 0.6 * S);
    s.fillStyle = '#e0d8b0';
    for (const dx of [-1.3 * S, 1.3 * S]) s.fillRect(Math.round(cx + dx) - 1, cy, 2, 1);
  }
}
