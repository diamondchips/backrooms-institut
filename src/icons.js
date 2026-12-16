// Pixel-Icons 8x8: ein Zeichen pro Pixel, Farben aus PAL ('.' = durchsichtig).
// Fuer die Oberflaeche als <img> (icon()), fuer die Welt als Canvas (iconCanvas()).
const PAL = { k: '#1a1620', w: '#f0ece0', y: '#e8c840', o: '#c87a2a', r: '#c84040', g: '#6ab04c', b: '#4a90c8', c: '#9ad8f0',
  s: '#9a9aa8', d: '#5a5a68', n: '#8a5a30', p: '#9a5ad8', m: '#d8ccaa' };

const ICONS = {
  computer:   ['.kkkkkk.', 'kmbbbbmk', 'kmbcbbmk', 'kmbbbbmk', 'kmmmmmmk', '.kkkkkk.', '..kmmk..', '.kkkkkk.'],
  buch:       ['.kkkkkk.', 'kbbbbbbk', 'kbwbbbbk', 'kbwbyybk', 'kbwbbbbk', 'kbwbbbbk', 'kbbbbbbk', '.kmmmmmk'],   // Guide
  shop:       ['kk......', '.kkkkkkk', '.kyyyyyk', '.kyyyyk.', '..kkkkk.', '..k.....', '..kkkkk.', '..kk.kk.'],
  // Rollen / Taetigkeiten
  forscher:   ['...kk...', '...ww...', '...ww...', '..kwwk..', '.kwggwk.', 'kwggggwk', 'kggggggk', '.kkkkkk.'],
  verwaltung: ['.kkkkk..', '.kwwwkk.', '.kwsswwk', '.kwwwwwk', '.kwssswk', '.kwwwwwk', '.kwssswk', '.kkkkkkk'],
  techniker:  ['.....kk.', '....kssk', '....ks.k', '...kssk.', '..kssk..', '.kssk...', 'kssk....', '.kk.....'],
  erkunder:   ['..kkkk..', '.kyyyyk.', 'kyyyyyyk', 'kykkkkyk', 'kykddkyk', 'kyyyyyyk', '.kyyyyk.', '..kkkk..'],
  energie:    ['bbbbb...', '...b....', '..b.....', '.b......', 'bbbbb...', '....bbb.', '.....b..', '....bbb.'],
  hunger:     ['....n...', '...ng...', '.kkkkkk.', 'krrrrwrk', 'krrrrrrk', 'krrrrrrk', '.krrrrk.', '..kkkk..'],
  durst:      ['...kk...', '..kbbk..', '..kbbk..', '.kbbbbk.', 'kbbwbbbk', 'kbwbbbbk', '.kbbbbk.', '..kkkk..'],
  ruhe:       ['..s.s...', '...s.s..', 'kkkkkk..', 'kwwwwkkk', 'kwwwwk.k', 'kwwwwkkk', '.kwwkk..', 'kkkkkkk.'],
  walk:       ['..kkk...', '..knk...', '..knk...', '..knk...', '..knkkk.', '.knnnnnk', '.knnnnnk', '.kkkkkkk'],
  wait:       ['........', '........', '........', 'ww.ww.ww', 'ww.ww.ww', '........', '........', '........'],
  down:       ['..kkkk..', '..kyyk..', '..kyyk..', 'kkkyykkk', '.kyyyyk.', '..kyyk..', '...kk...', '........'],
  eye:        ['........', '..kkkk..', '.kwwwwk.', 'kwwkkwwk', 'kwwkkwwk', '.kwwwwk.', '..kkkk..', '........'],
  lager:      ['kkkkkkkk', 'knnnnnnk', 'kkkkkkkk', 'knnoonnk', 'knnoonnk', 'knnnnnnk', 'kkkkkkkk', '........'],
  hausmeister: ['......k.', '.....kn.', '....kn..', '...kn...', '..kn....', '.kyyk...', 'kyyyyk..', 'kykyky..'],
  portal:     ['kkkkkkkk', 'kddddddk', 'kdccccdk', 'kdcwwcdk', 'kdcwwcdk', 'kdccccdk', 'kddddddk', 'kykykyky'],
  // Zustaende (Moodles)
  stress:     ['....kkk.', '...kyyk.', '..kyyk..', '.kyyyykk', '.kkkyyk.', '...kyk..', '..kyk...', '..kk....'],
  strom:      ['....kkk.', '...kwwk.', '..kwwk..', '.kwwwwkk', '.kkkwwk.', '...kwk..', '..kwk...', '..kk....'],
  verletzt:   ['..kkkk..', '..krrk..', 'kkkrrkkk', 'krrrrrrk', 'krrrrrrk', 'kkkrrkkk', '..krrk..', '..kkkk..'],
  motiviert:  ['...kk...', '..kyyk..', 'kkkyykkk', 'kyyyyyyk', '.kyyyyk.', '.kyykyk.', 'kyk..kyk', 'kk....kk'],
  erholt:     ['.kk..kk.', 'krrkkrrk', 'krwrrrrk', 'krrrrrrk', '.krrrrk.', '..krrk..', '...kk...', '........'],
  // Oberflaeche
  pause:      ['........', '.ww..ww.', '.ww..ww.', '.ww..ww.', '.ww..ww.', '.ww..ww.', '.ww..ww.', '........'],
  play:       ['........', '.w......', '.www....', '.wwwww..', '.wwwww..', '.www....', '.w......', '........'],
  fast:       ['........', 'w...w...', 'ww..ww..', 'www.www.', 'www.www.', 'ww..ww..', 'w...w...', '........'],
  faster:     ['........', '........', 'w..w..w.', 'ww.ww.ww', 'ww.ww.ww', 'w..w..w.', '........', '........'],
  build:      ['.ssssss.', '.ssssss.', '.ss.....', '...nn...', '...nn...', '...nn...', '...nn...', '...nn...'],
  floor:      ['...w....', '..www...', '.wwwww..', '...w....', '...w....', '.wwwww..', '..www...', '...w....'],
  walls:      ['........', 'ooo.oooo', '........', 'oo.ooo.o', '........', 'ooo.oooo', '........', 'oo.ooo.o'],
  hire:       ['..ww....', '..ww.g..', '.wwwwggg', '.wwww.g.', '.wwww...', '.w..w...', '.w..w...', '........'],
  menu:       ['........', 'wwwwwww.', '........', 'wwwwwww.', '........', 'wwwwwww.', '........', '........'],
  save:       ['bbbbbbb.', 'bbwwwbb.', 'bbwwwbb.', 'bbbbbbb.', 'bwwwwwb.', 'bwwwwwb.', 'bbbbbbb.', '........'],
  load:       ['........', 'yyy.....', 'yyyyyyy.', 'yoooooy.', 'yyyyyyy.', 'yyyyyyy.', '........', '........'],
  geld:       ['..kkkk..', '.kyyyyk.', 'kyywyyok', 'kyywyyok', 'kyyyyyok', 'kyyyyook', '.kooook.', '..kkkk..'],
  uhr:        ['..kkkk..', '.kwwwwk.', 'kwwkwwwk', 'kwwkwwwk', 'kwwkkkwk', 'kwwwwwwk', '.kwwwwk.', '..kkkk..'],
  abriss:     ['kk....kk', 'krk..krk', '.krkkrk.', '..krrk..', '..krrk..', '.krkkrk.', 'krk..krk', 'kk....kk'],
  knock:      ['...kk...', '..kyyk..', '..kyyk..', '..kyyk..', '..kyyk..', '...kk...', '..kyyk..', '...kk...'],
  // Ausruestung (Expeditionsauftrag, Vorschriften)
  lampe:      ['........', 'kkkkk...', 'kyyyskkk', 'kyyyssdk', 'kyyyssdk', 'kyyyskkk', 'kkkkk...', '........'],
  tape:       ['..kkkk..', '.krrrrk.', 'krrkkrrk', 'krkwwkrk', 'krkwwkrk', 'krrkkrrk', '.krrrrk.', 'kkkkkkkk'],   // Klebeband-Abroller
  handkamera: ['........', '.kkkkk..', 'kddddkkk', 'kdccdkrk', 'kdccdkdk', 'kddddkkk', '.kkkkk..', '..k..k..'],   // Camcorder (Foto/Video)
  kamera:     ['..kkkkk.', '..kddkkk', '...kk...', '...ks...', '..sksk..', '..s.s.s.', '.s..s..s', 's...s...'],   // Tripod-Kamera
  rover:      ['..kkkk..', '..ksdk..', '...kk...', '.kkkkkk.', '.kyyyyk.', 'kkkkkkkk', 'kdkdkdkk', 'kkkkkkkk'],   // ferngesteuerter Rover
  cart:       ['........', '.kk.....', '.kwk....', 'kwwwkkkk', 'kwwwwddk', 'kkkkkkkk', '.kd..kd.', '..k...k.'],   // Golfcart
  funk:       ['.k......', '.k......', 'kkkkkkk.', 'kcccccsk', 'kdddddsk', 'kdsdsdsk', 'kdddddsk', 'kkkkkkkk'],
  seil:       ['..kkkk..', '.knnnnk.', 'knnkknnk', 'knk..knk', 'knk..knk', 'knnkknnk', '.knnnnk.', '..kkkknk'],
  kreide:     ['........', '......kk', '.....kwk', '....kwk.', '...kwk..', '..kwk...', '.kwk....', '.kk.....'],
  filter:     ['..kkkk..', '.kssssk.', 'ksdsdsdk', 'ksdsdsdk', 'ksdsdsdk', 'kssssssk', '.kddddk.', '..kkkk..'],
  ration:     ['.kkkkkk.', 'kssssssk', 'kkkkkkkk', 'kggggggk', 'kgwwwwgk', 'kggggggk', 'kssssssk', '.kkkkkk.'],
};
// Grosse Pixelbilder 16x16: Werkzeuge auf dem Schreibtisch
const BIG = {
  stempel: ['................', '......kkkk......', '.....knnnnk.....', '....knnnnnnk....', '....knnnnnnk....', '.....knnnnk.....', '......knnk......',
    '......knnk......', '......knnk......', '...kkkkkkkkkk...', '..knnnnnnnnnnk..', '..knnnnnnnnnnk..', '..kkkkkkkkkkkk..', '..krrrrrrrrrrk..', '..kkkkkkkkkkkk..', '................'],
  stift:   ['............kk..', '...........krrk.', '..........krrrrk', '.........kyrrrk.', '........kyyyk...', '.......kyyyk....', '......kyyyk.....',
    '.....kyyyk......', '....kyyyk.......', '...kyyyk........', '..kmmyk.........', '..kmmmk.........', '.kmmmk..........', '.kdmk...........', 'kdk.............', 'k...............'],   // Spitze unten links
  thermo:  ['.......kk.......', '......kwwk......', '......kwwk......', '......kwsk.k....', '......kwwk......', '......kwsk.k....', '......kwrk......',
    '......kwrk.k....', '......kwrk......', '......kwrk.k....', '......kwrk......', '.....kwrrwk.....', '....kwrrrrwk....', '....krrrrrrk....', '.....krrrrk.....', '......kkkk......'],
  mikro:   ['......kkkk......', '.....kssssk.....', '....ksdsdssk....', '....ksssdsdk....', '....ksdsdssk....', '.....kssssk.....', '......kkkk......',
    '......kddk......', '......kddk......', '......kddk......', '......kddk......', '......kddk......', '......kddk......', '......kddk......', '.......kk.......', '................'],
};
console.assert(Object.values(ICONS).every(r => r.length === 8 && r.every(l => l.length === 8)), 'Icon nicht 8x8');
console.assert(Object.entries(BIG).every(([, r]) => r.length === 16 && r.every(l => l.length === 16)), 'Bild nicht 16x16',
  Object.entries(BIG).filter(([, r]) => r.length !== 16 || r.some(l => l.length !== 16)).map(([k]) => k));

const canvases = new Map(), urls = new Map();
export function iconCanvas(name) {
  if (!canvases.has(name)) {
    const rows = ICONS[name] ?? BIG[name] ?? ICONS.wait, c = document.createElement('canvas');
    c.width = rows[0].length; c.height = rows.length;
    const g = c.getContext('2d');
    rows.forEach((row, y) => [...row].forEach((ch, x) => { if (PAL[ch]) { g.fillStyle = PAL[ch]; g.fillRect(x, y, 1, 1); } }));
    canvases.set(name, c);
  }
  return canvases.get(name);
}
export const iconURL = name => { if (!urls.has(name)) urls.set(name, iconCanvas(name).toDataURL()); return urls.get(name); };
export const icon = (name, cls = '') => `<img class="ico ${cls}" src="${iconURL(name)}" alt="">`;
