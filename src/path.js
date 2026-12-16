// Wegfindung auf dem Kachelraster: Breitensuche, 8 Richtungen, keine Ecken schneiden.
// Stuehle gelten als begehbar (man setzt sich drauf), sonst alles, was an der Kachelmitte frei ist.
const grids = new WeakMap();   // Begehbarkeit pro Raum einmal berechnen (Raum wird beim Bauen neu erzeugt)

function grid(room) {
  if (!grids.has(room)) {
    const g = new Uint8Array(room.W * room.H);
    for (let y = 0; y < room.H; y++) for (let x = 0; x < room.W; x++) {
      g[y * room.W + x] = room.at(x, y) === 'c' || !room.isBlocked(x + 0.5, y + 0.5, 0.2) ? 1 : 0;
    }
    grids.set(room, g);
  }
  return grids.get(room);
}

export const resetGrid = room => { grids.delete(room); sights.delete(room); };   // Hindernisse haben sich geaendert (Klappmoebel auf-/abgebaut)

// Sicht der Wesen je Kachel (office.js seeThrough): Waende und hohe Moebel verdecken, kleine Dinge wie Stuehle nicht
const sights = new WeakMap();
export function seeable(room, x, y) {
  if (x < 0 || y < 0 || x >= room.W || y >= room.H) return false;
  if (!sights.has(room)) {
    const W = room.W, s = new Uint8Array(W * room.H);
    for (let ty = 0; ty < room.H; ty++) for (let tx = 0; tx < W; tx++) s[ty * W + tx] = room.tallSolids ? (room.at(tx, ty) !== ' ' ? 1 : 0) : walkable(room, tx, ty) ? 1 : 0;
    for (const o of room.tallSolids?.() ?? []) {   // Kachel verdeckt, wenn das Hindernis bis auf 0,3 an ihre Mitte reicht
      for (let ty = Math.max(0, Math.floor(o.y - 0.8)); ty <= Math.min(room.H - 1, Math.floor(o.y + o.d + 0.2)); ty++)
        for (let tx = Math.max(0, Math.floor(o.x - 0.8)); tx <= Math.min(W - 1, Math.floor(o.x + o.w + 0.2)); tx++)
          if (tx + 0.8 > o.x && tx + 0.2 < o.x + o.w && ty + 0.8 > o.y && ty + 0.2 < o.y + o.d) s[ty * W + tx] = 0;
    }
    sights.set(room, s);
  }
  return sights.get(room)[y * room.W + x] === 1;
}

export const walkable =(room, x, y) => x >= 0 && y >= 0 && x < room.W && y < room.H && grid(room)[y * room.W + x] === 1;

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

// Liefert Kacheln vom Start (ohne) bis zur ersten Zielkachel (mit), [] wenn schon am Ziel, null wenn unerreichbar.
export function findPath(room, from, isGoal) {
  const W = room.W, sx = Math.floor(from.x), sy = Math.floor(from.y);
  const prev = new Map([[sy * W + sx, -1]]);
  const queue = [sy * W + sx];
  for (let i = 0; i < queue.length; i++) {
    const k = queue[i], x = k % W, y = (k - x) / W;
    if (isGoal(x, y) && (walkable(room, x, y) || k === queue[0])) {
      const path = [];
      for (let c = k; c !== queue[0]; c = prev.get(c)) path.unshift({ x: c % W, y: Math.floor(c / W) });
      return path;
    }
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy, nk = ny * W + nx;
      if (prev.has(nk) || !walkable(room, nx, ny)) continue;
      if (dx && dy && (!walkable(room, x + dx, y) || !walkable(room, x, y + dy))) continue;
      prev.set(nk, k);
      queue.push(nk);
    }
  }
  return null;
}
