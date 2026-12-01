import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CLASSES, SIGHT, seesBee, POLLEN_SLOW, WALL_CENTIPEDES, WALL_WALK } from './capitulo4.js';

// Mar de bichos del capítulo 4: más de mil bichos de 5 clases (escarabajos
// comunes y rinoceronte, mariposas, ciempiés y avispas) en las calles, las
// terrazas, las fachadas y el aire.
//
// - planSwarm: dónde va cada uno y qué hace de lejos (sin Three.js: se prueba en Node).
// - createSwarmBrain: lo que hace cada cuadro. Los lejanos solo siguen su
//   movimiento simple (caminar por su cuadra, dar vueltas, subir y bajar una
//   pared) y no miran a la abeja. Solo los cercanos se fijan si la ven: se frenan
//   con los ojos encendidos 1 s y después la persiguen (sin Three.js).
// - createSwarmMeshes: cómo se ven. Una InstancedMesh por clase (una llamada de
//   dibujo cada una). Las alas y las patas se mueven en la placa de video, con un
//   desfase por bicho: la CPU solo escribe dónde está cada uno.

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Todos los bichos tienen los mismos campos, en el mismo orden (aunque cada clase
// use solo algunos): así el motor de JavaScript los lee rápido. Con formas
// distintas, el cuadro del mar de bichos tardaba más de 2 ms.
const BUG = {
  cls: '', kind: '', phase: 0,
  // Su movimiento simple (según kind): calle, terraza, esquina, aire, pared, órbita o patrulla
  ax: 0, az: 0, bx: 0, bz: 0, len: 1, u0: 0, walk: 0,
  cx: 0, cy: 0, cz: 0, top: 0, radius: 1, a0: 0, w: 0, x0: 0, x1: 0, z0: 0, z1: 0,
  sx: 0, sz: 0, yaw: 0, nx: 0, nz: 0, y0: 0, y1: 0, tower: false,
  calm: false, // de ambiente: no se fija en la abeja (los ciempiés que bajan o vigilan)
  big: 1, // cuántas veces más grande que el modelo (los ciempiés de las paredes, gigantes)
  bid: '', // el edificio donde está (los ciempiés de las paredes: ahí no hay balcones)
  gx: 0, gz: 0, gy: 0, R: 1, g0: 0, gw: 0, ox: 0, oy: 0, oz: 0,
  // Los ciempiés de las paredes: sus fachadas (spots), en cuál está, su camino
  // (wallPath), por dónde va la cabeza (s, m) y su cuerpo (chain: por segmento,
  // posición, adelante, arriba y si se ve); ex, ey, ez: los ojos
  spots: null, spot: 0, path: null, s: 0, lastT: -1, chain: null, ex: 0, ey: 0, ez: 0,
  // Lo que pasa en el juego (createSwarmBrain)
  state: 'idle', timer: 0, lost: 0, slow: 0, frozen: 0, alert: 0,
  x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 1, ux: 0, uy: 1, uz: 0,
  hx: 0, hy: 0, hz: 0, hfx: 0, hfy: 0, hfz: 1, hux: 0, huy: 1, huz: 0,
  px: 0, pz: 0, moving: 1, see: 0, speed: 0, reach: 0,
  delay: 0, appearTime: 1, from: null, visible: false, scale: 1,
  chargeX: 0, chargeZ: 0, hit: false, dist: 0, isNear: false, leaveT: 0, index: 0,
};

// --- Plan ------------------------------------------------------------------------------
// Calles (ejes): cada 80 m, de −240 a 240
const STREET_AXES = [-240, -160, -80, 0, 80, 160, 240];
const CROSS_GAP = 7; // m: las filas de una cuadra no entran al cruce
const START_CLEAR = 50; // m: alrededor del arranque no hay bichos en la calle (la ciudad parece vacía)

/**
 * Dónde va cada bicho. city: { buildings, isClosed(x, z) }; start: { x, z } (el
 * cartel); tower: { x0, x1, z0, z1 } (la torre de la Reina: ahí no va ninguno, y
 * las avispas de la torre le dan vueltas); random: createRandom(...);
 * routeDistance(x, z): distancia al camino del ciempiés gigante (ahí van los
 * ciempiés de las paredes que se tienen que ver), o null; view: { x, z }, hacia
 * dónde mira la abeja al arrancar (algunos ciempiés van donde se ven).
 * Devuelve [{ cls, kind, ... }]: kind dice cuál es su movimiento simple.
 */
export function planSwarm({ buildings, isClosed, start, tower, random, routeDistance = null, view = null }) {
  const bugs = [];
  const far = (x, z, d = START_CLEAR) => Math.hypot(x - start.x, z - start.z) > d;
  const towerCenter = { x: (tower.x0 + tower.x1) / 2, z: (tower.z0 + tower.z1) / 2 };
  const inTower = (x, z, m = 0) => x > tower.x0 - m && x < tower.x1 + m && z > tower.z0 - m && z < tower.z1 + m;
  const add = (cls, kind, data) => {
    for (const key of Object.keys(data)) if (!(key in BUG)) throw new Error(`Dato de bicho desconocido: ${key}`);
    bugs.push({ ...BUG, cls, kind, phase: random.range(0, TAU), ...data });
  };

  // Cuadras: tramos de calle entre dos cruces, sin el parque ni el bulevar
  const segments = [];
  for (const a of STREET_AXES) {
    for (let k = 0; k < STREET_AXES.length - 1; k++) {
      const b0 = STREET_AXES[k] + CROSS_GAP;
      const b1 = STREET_AXES[k + 1] - CROSS_GAP;
      const mid = (b0 + b1) / 2;
      // a lo largo de z (x = a) y a lo largo de x (z = a)
      for (const along of ['z', 'x']) {
        const [mx, mz] = along === 'z' ? [a, mid] : [mid, a];
        if (isClosed(mx, mz) || !far(mx, mz, START_CLEAR + 20)) continue;
        segments.push(along === 'z'
          ? { ax: a, az: b0, bx: a, bz: b1, mx, mz }
          : { ax: b0, az: a, bx: b1, bz: a, mx, mz });
      }
    }
  }

  // Escarabajos comunes: en filas por las calles, ida y vuelta por su cuadra. (En
  // las terrazas, desde el 30 de noviembre, solo los escarabajos gigantes de
  // titanes.js, que son paisaje.)
  const C = CLASSES;
  const streetBeetles = C.beetle.count;
  let placed = 0;
  while (placed < streetBeetles) {
    const s = random.pick(segments);
    const len = Math.hypot(s.bx - s.ax, s.bz - s.az);
    const across = random.pick([-1, 1]) * random.range(1.5, 3.5);
    const nx = (s.bz - s.az) / len; // a un costado de la línea del medio
    const nz = -(s.bx - s.ax) / len;
    const row = Math.min(streetBeetles - placed, 3 + random.int(3));
    const u0 = random.range(0, 2);
    const walk = C.beetle.walk * random.range(0.8, 1.2);
    for (let k = 0; k < row; k++) {
      add('beetle', 'street', {
        ax: s.ax + nx * across, az: s.az + nz * across, bx: s.bx + nx * across, bz: s.bz + nz * across,
        len, u0: (u0 + (k * 3.2) / len) % 2, walk,
      });
      placed++;
    }
  }

  // Rinocerontes: quietos en las esquinas de los cruces (y 3 en la Plaza Central),
  // girando la cabeza despacio
  const corners = [];
  for (const x of STREET_AXES) {
    for (const z of STREET_AXES) {
      if (isClosed(x, z) || !far(x, z, START_CLEAR + 15)) continue;
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) corners.push({ x: x + sx * 6.5, z: z + sz * 6.5 });
    }
  }
  for (let k = 0; k < C.rhino.count; k++) {
    if (k < 3) {
      const a = (k / 3) * TAU + 0.4;
      add('rhino', 'corner', { sx: Math.cos(a) * 25, sz: Math.sin(a) * 25, yaw: a + Math.PI }); // (a 25 m: más adentro caminan los escarabajos gigantes de la plaza)
      continue;
    }
    const c = corners.splice(random.int(corners.length), 1)[0];
    add('rhino', 'corner', { sx: c.x, sz: c.z, yaw: random.range(0, TAU) });
  }

  // Mariposas: en el aire, a media altura, dando vueltas lentas sobre calles y plazas
  for (let k = 0; k < C.butterfly.count; k++) {
    let cx;
    let cz;
    if (random.chance(0.2)) { // sobre el parque
      cx = random.range(-60, 60);
      cz = random.range(-60, 60);
    } else {
      const s = random.pick(segments);
      cx = s.mx;
      cz = s.mz;
    }
    const radius = random.range(6, 18);
    add('butterfly', 'air', {
      cx, cz, cy: random.range(12, 26), radius, a0: random.range(0, TAU),
      w: (C.butterfly.walk * random.range(0.6, 1) * random.pick([-1, 1])) / radius,
    });
  }

  // Ciempiés de las paredes, gigantes (de 18 a 28 m: una infestación sin
  // escape), pegados a la fachada, cabeza abajo. Casi todos bajan en línea
  // recta; algunos están quietos, vigilando. No giran ni se tiran: tocarlos es
  // que te atrapen (createSwarmBrain). Repartidos por toda la ciudad: un
  // ciempiés por fachada, de a uno por manzana por vez, primero en las fachadas
  // que dan al parque, al camino del ciempiés gigante (routeDistance) y a lo que
  // se ve al arrancar (view), así mire adonde mire hay bichos.
  const W = WALL_CENTIPEDES;
  const A = W;
  const SIDE = { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] };
  const facades = buildings.flatMap((b) => {
    const base = b.blocks[0];
    if (base.h < W.minHeight || inTower(base.x, base.z, 2) || !far(base.x, base.z, W.clear)) return [];
    return b.streetSides.map((side) => {
      const [nx, nz] = SIDE[side];
      const x = base.x + (nx * base.w) / 2;
      const z = base.z + (nz * base.d) / 2;
      // Da al parque: sobre las calles que lo rodean, mirando hacia él
      const aroundPark = Math.max(Math.abs(x), Math.abs(z)) > 75 && Math.max(Math.abs(x), Math.abs(z)) < 97
        && Math.min(Math.abs(x), Math.abs(z)) < 97 && nx * -x + nz * -z > 0;
      const nearRoute = routeDistance ? routeDistance(x, z) < A.routeNear : false;
      // Se ve al arrancar: delante y mirando hacia el arranque
      const dx = x - start.x;
      const dz = z - start.z;
      const d = Math.hypot(dx, dz);
      const inView = Boolean(view) && d > A.viewMin && d < A.viewMax
        && (dx * view.x + dz * view.z) / d > Math.cos((A.viewCone * Math.PI) / 180) && (-dx * nx - dz * nz) / d > 0.3;
      const block = b.id.split('-').slice(1, 3).join('-');
      return { base, side, nx, nz, x, z, id: b.id, block, d, inView, priority: aroundPark || nearRoute || inView, setback: b.blocks.length > 1 };
    });
  });
  // De a una por manzana por vez (así quedan repartidas)
  const roundRobin = (list) => {
    const blocks = new Map();
    for (const f of list) {
      if (!blocks.has(f.block)) blocks.set(f.block, []);
      blocks.get(f.block).push(f);
    }
    const queues = [...blocks.values()].map((q) => q.sort(() => random.next() - 0.5));
    const order = [];
    while (queues.some((q) => q.length)) for (const q of queues) if (q.length) order.push(q.shift());
    return order;
  };
  const inView = facades.filter((f) => f.inView).sort((a, b) => a.d - b.d);
  const first = inView.slice(0, A.inView);
  const used = new Set(first);
  const order = [
    ...first,
    ...roundRobin(facades.filter((f) => f.priority && !used.has(f))),
    ...roundRobin(facades.filter((f) => !f.priority && !used.has(f))),
  ];
  let next = 0;
  const take = () => order[next++ % order.length];
  // Un lugar en una fachada: el punto del borde de arriba (fx, fz, top), hacia
  // dónde da (nx, nz), cuánto hay de terraza detrás (avail) y para qué lado
  // dobla en la calle (dir)
  const spotOf = (f, t) => ({
    fx: f.x + (f.nz ? t * f.base.w : 0), fz: f.z + (f.nx ? t * f.base.d : 0), nx: f.nx, nz: f.nz,
    top: f.base.y + f.base.h, avail: f.setback ? 1.5 : (f.nx ? f.base.w : f.base.d) - 1, dir: random.pick([-1, 1]),
  });
  const place = (kind, f) => {
    const size = Math.min(random.range(...W.size), f.base.h - 1); // (no más alto que la fachada)
    const big = size / C.centipede.size;
    const t = random.range(-0.3, 0.3);
    const out = WALL_WALK.belly * big; // (despegado de la pared lo que mide su panza)
    const y0 = f.base.y + size / 2 + 0.3;
    const y1 = Math.max(y0, f.base.y + f.base.h - size / 2 - 0.3);
    // Los que bajan, después de irse por la calle, vuelven a aparecer arriba de otra fachada
    const spots = [spotOf(f, t)];
    if (kind === 'wallDown') {
      for (let k = 1; k < WALL_WALK.spots; k++) spots.push(spotOf(random.pick(facades), random.range(-0.3, 0.3)));
    }
    add('centipede', kind, {
      sx: f.x + f.nx * out + (f.nz ? t * f.base.w : 0),
      sz: f.z + f.nz * out + (f.nx ? t * f.base.d : 0),
      nx: f.nx, nz: f.nz, y0, y1, big, bid: f.id, calm: true, spots,
      // (los que bajan: dónde empiezan y a qué velocidad; los que vigilan: a qué altura están)
      u0: random.range(0, 1), walk: kind === 'wallDown' ? random.range(...W.speed) : 0,
    });
  };
  // Primero los que bajan (los que se ven al arrancar), después los que vigilan
  for (let k = 0; k < C.centipede.count; k++) place(k < C.centipede.count - W.still ? 'wallDown' : 'wallWatch', take());

  // Avispas: 60 dan vueltas alrededor de la torre a distintas alturas; las demás
  // patrullan alto, en grupos
  const orbiters = 60;
  for (let k = 0; k < orbiters; k++) {
    const radius = random.range(15, 32);
    add('wasp', 'orbit', {
      cx: towerCenter.x, cz: towerCenter.z, cy: random.range(18, 70), radius, a0: random.range(0, TAU),
      w: (C.wasp.walk * random.range(0.5, 0.9) * random.pick([-1, 1])) / radius, tower: true,
    });
  }
  let left = C.wasp.count - orbiters;
  while (left > 0) {
    const n = Math.min(left, 6 + random.int(2));
    const g = {
      gx: random.range(-180, 180), gz: random.range(-160, 200), R: random.range(40, 110),
      g0: random.range(0, TAU), gy: random.range(34, 52),
    };
    g.gw = (C.wasp.walk * random.range(0.5, 0.8) * random.pick([-1, 1])) / g.R;
    for (let k = 0; k < n; k++) {
      add('wasp', 'patrol', { ...g, ox: random.range(-6, 6), oy: random.range(-3, 3), oz: random.range(-6, 6) });
    }
    left -= n;
  }
  return bugs;
}

// --- Camino de los ciempiés de las paredes ---------------------------------------------------

/**
 * El camino de un ciempiés de pared (WALL_WALK): por la terraza hacia el
 * borde, dobla sobre el borde, baja por la fachada, abajo dobla hacia la calle,
 * se aleja de la pared y dobla otra vez para seguir por la calle. spot: uno de
 * planSwarm; size: el largo del ciempiés (m); groundAt(x, z): el piso.
 * s = 0 es la cabeza en el borde de la terraza. Devuelve { start (el s más
 * atrás: el fondo de la terraza), end (la punta del camino), wallAt(y) (el s
 * con la cabeza a la altura y, en la pared), sample(s, out) → { x, y, z, fx,
 * fy, fz (adelante), ux, uy, uz (arriba: la espalda) } }.
 */
export function wallPath(spot, size, groundAt) {
  const W = WALL_WALK;
  const big = size / CLASSES.centipede.size;
  const off = W.belly * big; // el centro del cuerpo, despegado de la pared o del piso
  const { fx, fz, nx, nz, top } = spot;
  const tx = -nz * spot.dir;
  const tz = nx * spot.dir;
  const ground = groundAt(fx + nx * (off + W.bottom), fz + nz * (off + W.bottom));
  const pts = [];
  const add = (x, y, z, ux, uy, uz, onGround = false) => pts.push({ x, y, z, ux, uy, uz, g: onGround });
  const A = 8; // puntos por curva
  const q = (k) => (k / A) * (Math.PI / 2);
  // Terraza, hasta el borde; la curva sobre el borde
  add(fx - nx * spot.avail, top + off, fz - nz * spot.avail, 0, 1, 0);
  for (let k = 0; k <= A; k++) {
    const s = Math.sin(q(k));
    const c = Math.cos(q(k));
    add(fx + nx * off * s, top + off * c, fz + nz * off * s, nx * s, c, nz * s);
  }
  const edgeIndex = 1;
  const wallIndex = pts.length - 1;
  // Fachada abajo; la curva hacia la calle
  const rb = W.bottom;
  const yb = Math.min(top, ground + off + rb);
  for (let k = 0; k <= A; k++) {
    const s = Math.sin(q(k));
    const c = Math.cos(q(k));
    const d = off + rb - rb * c;
    add(fx + nx * d, yb - rb * s, fz + nz * d, nx * c, s, nz * c, k === A);
  }
  // Se aleja de la pared, dobla y sigue por la calle
  const d1 = off + W.out - W.turn;
  const px = fx + nx * d1;
  const pz = fz + nz * d1;
  add(px, ground + off, pz, 0, 1, 0, true);
  const cx = px + tx * W.turn;
  const cz = pz + tz * W.turn;
  for (let k = 1; k <= A; k++) {
    const s = Math.sin(q(k));
    const c = Math.cos(q(k));
    add(cx - tx * W.turn * c + nx * W.turn * s, ground + off, cz - tz * W.turn * c + nz * W.turn * s, 0, 1, 0, true);
  }
  const last = pts[pts.length - 1];
  add(last.x + tx * W.along, ground + off, last.z + tz * W.along, 0, 1, 0, true);

  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
  }
  const length = cum[cum.length - 1];
  const edge = cum[edgeIndex];
  const wall = cum[wallIndex] - edge; // s con la cabeza recién en la pared (a la altura top)

  function sample(s, out = {}) {
    const d = clamp(s + edge, 0, length);
    let lo = 0;
    let hi = pts.length - 2;
    while (lo < hi) { // el último tramo que empieza antes de d
      const m = (lo + hi + 1) >> 1;
      if (cum[m] <= d) lo = m; else hi = m - 1;
    }
    const a = pts[lo];
    const b = pts[lo + 1];
    const seg = cum[lo + 1] - cum[lo] || 1;
    const t = clamp((d - cum[lo]) / seg, 0, 1);
    out.x = a.x + (b.x - a.x) * t;
    out.z = a.z + (b.z - a.z) * t;
    out.y = a.g && b.g ? groundAt(out.x, out.z) + off : a.y + (b.y - a.y) * t;
    out.fx = (b.x - a.x) / seg;
    out.fy = (b.y - a.y) / seg;
    out.fz = (b.z - a.z) / seg;
    let ux = a.ux + (b.ux - a.ux) * t;
    let uy = a.uy + (b.uy - a.uy) * t;
    let uz = a.uz + (b.uz - a.uz) * t;
    const l = Math.hypot(ux, uy, uz) || 1;
    ux /= l; uy /= l; uz /= l;
    out.ux = ux; out.uy = uy; out.uz = uz;
    return out;
  }

  return {
    start: -edge,
    end: length - edge,
    off,
    ground,
    wallAt: (y) => wall + (top - y),
    sample,
  };
}

// El cuerpo del ciempiés: la cabeza (0) y WALL_WALK.segments segmentos, cada uno
// donde pasó la cabeza unos metros antes (en b.chain, 10 números por segmento)
const CHAIN = WALL_WALK.segments + 1;
const chainPoint = {};
function fillChain(b, time) {
  const W = WALL_WALK;
  const size = CLASSES.centipede.size * b.big;
  const step = size / (W.segments + 0.6);
  if (!b.chain) b.chain = new Float32Array(CHAIN * 10);
  const c = b.chain;
  const amp = W.wave * b.big * (b.kind === 'wallDown' ? 1 : 0.6);
  for (let i = 0; i < CHAIN; i++) {
    const s = b.s - i * step;
    const p = b.path.sample(s, chainPoint);
    // Ondula de costado (de lado a lado de la espalda)
    const lx = p.uy * p.fz - p.uz * p.fy;
    const ly = p.uz * p.fx - p.ux * p.fz;
    const lz = p.ux * p.fy - p.uy * p.fx;
    const w = amp * Math.sin(i * W.waveK - time * W.waveRate + b.phase) * (i === 0 ? 0.5 : 1);
    const o = i * 10;
    c[o] = p.x + lx * w; c[o + 1] = p.y + ly * w; c[o + 2] = p.z + lz * w;
    c[o + 3] = p.fx; c[o + 4] = p.fy; c[o + 5] = p.fz;
    c[o + 6] = p.ux; c[o + 7] = p.uy; c[o + 8] = p.uz;
    c[o + 9] = s >= b.path.start ? 1 : 0; // (más atrás del fondo de la terraza no se ve)
  }
  // Cada segmento mira hacia el de adelante: así el cuerpo sigue la onda (la
  // cabeza, hacia donde va el camino)
  for (let i = CHAIN - 1; i >= 1; i--) {
    const o = i * 10;
    const a = o - 10;
    let dx = c[a] - c[o];
    let dy = c[a + 1] - c[o + 1];
    let dz = c[a + 2] - c[o + 2];
    const l = Math.hypot(dx, dy, dz);
    if (l < 1e-5) continue;
    dx /= l; dy /= l; dz /= l;
    c[o + 3] = dx; c[o + 4] = dy; c[o + 5] = dz;
  }
}

// --- Cerebro ------------------------------------------------------------------------------

// Cajas de los edificios en una grilla, para saber rápido si un punto está adentro
export function createSolidGrid(blocks, cell = 20) {
  const grid = new Map();
  const key = (i, j) => i * 10007 + j;
  for (const b of blocks) {
    for (let i = Math.floor((b.x - b.w / 2) / cell); i <= Math.floor((b.x + b.w / 2) / cell); i++) {
      for (let j = Math.floor((b.z - b.d / 2) / cell); j <= Math.floor((b.z + b.d / 2) / cell); j++) {
        const k = key(i, j);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(b);
      }
    }
  }
  /** La altura del techo si (x, y, z) está dentro de un edificio (con margen m), o null. */
  return (x, y, z, margin = 0) => {
    const list = grid.get(key(Math.floor(x / cell), Math.floor(z / cell)));
    if (!list) return null;
    for (const b of list) {
      if (Math.abs(x - b.x) < b.w / 2 + margin && Math.abs(z - b.z) < b.d / 2 + margin && y < b.y + b.h && y > b.y - 1) return b.y + b.h;
    }
    return null;
  };
}

const FLYERS = new Set(['butterfly', 'wasp']);

/**
 * bugs: los de planSwarm. options:
 * - solid(x, y, z, margin): altura del techo si ahí hay un edificio (createSolidGrid)
 * - groundAt(x, z): altura del piso
 * - keepOut(p): si p está en un lugar prohibido (la terraza de la Reina), lo
 *   corre afuera (cambia p) y devuelve true
 */
export function createSwarmBrain(bugs, { solid = () => null, groundAt = () => 0, keepOut = () => false } = {}) {
  let time = 0;
  let shown = false; // ya aparecieron
  let appearT = -1;
  let leaving = null; // { x, z, t }: se van (el final)
  // (px, pz: se apartan al paso del ciempiés gigante; moving, para el dibujo: 0
  // quieto, 1 caminando o volando; from: de dónde sale al aparecer)
  for (const b of bugs) {
    const c = CLASSES[b.cls];
    b.see = c.see;
    b.speed = c.speed;
    b.reach = c.reach * (b.big > 1 ? b.big * 0.6 : 1); // (los ciempiés gigantes atrapan de más lejos)
  }

  // El lugar de su movimiento simple en el tiempo t (en b.h*)
  function home(b, t) {
    let x = 0; let y = 0; let z = 0; let fx = 0; let fy = 0; let fz = 1;
    let ux = 0; let uy = 1; let uz = 0;
    switch (b.kind) {
      case 'street': {
        let u = (b.u0 + (t * b.walk) / b.len) % 2;
        const dir = u < 1 ? 1 : -1;
        u = u < 1 ? u : 2 - u;
        x = b.ax + (b.bx - b.ax) * u;
        z = b.az + (b.bz - b.az) * u;
        y = groundAt(x, z);
        fx = ((b.bx - b.ax) / b.len) * dir;
        fz = ((b.bz - b.az) / b.len) * dir;
        break;
      }
      case 'roof': {
        const a = b.a0 + t * b.w;
        x = b.cx + b.radius * Math.cos(a);
        z = b.cz + b.radius * Math.sin(a);
        y = b.top;
        const s = Math.sign(b.w) || 1;
        fx = -Math.sin(a) * s;
        fz = Math.cos(a) * s;
        break;
      }
      case 'corner': {
        x = b.sx; // (sx, sz: su lugar fijo; x y z son dónde está ahora)
        z = b.sz;
        y = groundAt(x, z);
        const yaw = b.yaw + 0.9 * Math.sin(t * 0.25 + b.phase);
        fx = Math.sin(yaw);
        fz = Math.cos(yaw);
        break;
      }
      case 'air':
      case 'orbit': {
        const a = b.a0 + t * b.w;
        x = b.cx + b.radius * Math.cos(a);
        z = b.cz + b.radius * Math.sin(a);
        y = b.cy + 1.2 * Math.sin(t * 0.7 + b.phase);
        const s = Math.sign(b.w) || 1;
        fx = -Math.sin(a) * s;
        fz = Math.cos(a) * s;
        break;
      }
      case 'patrol': {
        const a = b.g0 + t * b.gw;
        const s = Math.sign(b.gw) || 1;
        x = b.gx + b.R * Math.cos(a) + b.ox;
        z = b.gz + b.R * Math.sin(a) + b.oz;
        y = b.gy + b.oy + Math.sin(t * 0.9 + b.phase);
        fx = -Math.sin(a) * s;
        fz = Math.cos(a) * s;
        break;
      }
      case 'wall': {
        let u = (b.u0 + (t * b.walk) / (b.y1 - b.y0)) % 2;
        const dir = u < 1 ? 1 : -1;
        u = u < 1 ? u : 2 - u;
        x = b.sx; z = b.sz;
        y = b.y0 + (b.y1 - b.y0) * u;
        fx = 0; fy = dir; fz = 0;
        ux = b.nx; uy = 0; uz = b.nz;
        break;
      }
      case 'wallDown': // sale de la terraza, baja por la fachada y sigue por la calle (wallPath)
      case 'wallWatch': { // quieto, cabeza abajo, pegado a la pared (solo ondula el cuerpo)
        const size = CLASSES.centipede.size * b.big;
        if (!b.path) {
          b.path = wallPath(b.spots[b.spot], size, groundAt);
          // (el que vigila: con el centro a su altura; el que baja: por cualquier parte del camino)
          b.s = b.kind === 'wallWatch' ? b.path.wallAt(b.y0 + (b.y1 - b.y0) * b.u0 - size / 2) : b.u0 * b.path.end * 0.6;
        }
        if (b.kind === 'wallDown') {
          const dt = b.lastT < 0 || b.frozen > 0 ? 0 : clamp(t - b.lastT, 0, 0.1);
          b.lastT = t;
          b.s += b.walk * dt;
          if (b.s > b.path.end) {
            // Ya se alejó: vuelve a aparecer arriba de otra de sus fachadas
            b.spot = (b.spot + 1) % b.spots.length;
            b.path = wallPath(b.spots[b.spot], size, groundAt);
            b.s = 0;
          }
          // (aparece y se va de a poco)
          b.scale = clamp(Math.min((b.s + 0.5) / WALL_WALK.fadeIn, (b.path.end - b.s) / WALL_WALK.fadeOut), 0, 1);
        }
        fillChain(b, t);
        const c = b.chain;
        const m = (CHAIN >> 1) * 10; // el centro: el segmento del medio
        x = c[m]; y = c[m + 1]; z = c[m + 2];
        fx = c[3]; fy = c[4]; fz = c[5];
        ux = c[6]; uy = c[7]; uz = c[8];
        // Los ojos, en la cabeza
        b.ex = c[0] + (c[3] * 0.3 + c[6] * 0.12) * b.big;
        b.ey = c[1] + (c[4] * 0.3 + c[7] * 0.12) * b.big;
        b.ez = c[2] + (c[5] * 0.3 + c[8] * 0.12) * b.big;
        break;
      }
      default:
    }
    b.hx = x; b.hy = y; b.hz = z;
    b.hfx = fx; b.hfy = fy; b.hfz = fz;
    b.hux = ux; b.huy = uy; b.huz = uz;
  }
  function face(b, tx, ty, tz, flat) {
    let dx = tx - b.x;
    let dy = flat ? 0 : ty - b.y;
    let dz = tz - b.z;
    const l = Math.hypot(dx, dy, dz);
    if (l < 1e-6) return;
    dx /= l; dy /= l; dz /= l;
    b.fx = dx; b.fy = dy; b.fz = dz;
    b.ux = 0; b.uy = 1; b.uz = 0;
  }

  // Avanza hacia (tx, ty, tz) a speed; los que caminan no suben ni bajan (van por su piso)
  function moveToward(b, tx, ty, tz, speed, dt) {
    const flyer = FLYERS.has(b.cls) || b.cls === 'centipede';
    const dx = tx - b.x;
    const dy = flyer ? ty - b.y : 0;
    const dz = tz - b.z;
    const d = Math.hypot(dx, dy, dz);
    if (d < 1e-4) return 0;
    const step = Math.min(d, speed * dt);
    let nx = b.x + (dx / d) * step;
    let ny = b.y + (dy / d) * step;
    let nz = b.z + (dz / d) * step;
    if (b.kind === 'roof') { // no se cae del techo
      nx = clamp(nx, b.x0 + 0.8, b.x1 - 0.8);
      nz = clamp(nz, b.z0 + 0.8, b.z1 - 0.8);
    } else if (!flyer) {
      // Por la calle: los edificios frenan
      if (solid(nx, b.y + 0.5, b.z, 0.6) !== null) nx = b.x;
      if (solid(b.x, b.y + 0.5, nz, 0.6) !== null) nz = b.z;
      ny = groundAt(nx, nz);
    } else {
      // Volando: un edificio adelante se pasa por arriba
      const top = solid(nx, ny, nz, 0.8);
      if (top !== null) ny = Math.max(b.y, top + 1.5);
    }
    const p = { x: nx, y: ny, z: nz };
    keepOut(p);
    b.x = p.x; b.y = p.y; b.z = p.z;
    return step;
  }

  const setPose = (b) => {
    b.x = b.hx + b.px; b.y = b.hy; b.z = b.hz + b.pz;
    b.fx = b.hfx; b.fy = b.hfy; b.fz = b.hfz;
    b.ux = b.hux; b.uy = b.huy; b.uz = b.huz;
  };

  let near = [];
  const events = [];
  const chasing = () => {
    let n = 0;
    for (const b of bugs) if (b.state === 'chase') n++;
    return n;
  };

  function startChase(b, bee) {
    if (b.cls === 'rhino') {
      b.state = 'charge';
      b.timer = 1.8;
      const d = Math.hypot(bee.x - b.x, bee.z - b.z) || 1;
      b.chargeX = (bee.x - b.x) / d;
      b.chargeZ = (bee.z - b.z) / d;
      b.hit = false;
      events.push({ type: 'charge', bug: b });
      return;
    }
    b.state = 'chase';
    b.lost = 0;
    b.timer = b.cls === 'centipede' ? 1.8 : 0; // el ciempiés se tira de la pared: un salto corto
    events.push({ type: 'chase', bug: b });
    if (b.cls === 'wasp') {
      // Llama a las avispas cercanas
      let called = 0;
      for (const o of bugs) {
        if (o === b || o.cls !== 'wasp' || o.state !== 'idle' || !o.visible) continue;
        if (Math.hypot(o.x - b.x, o.y - b.y, o.z - b.z) < SIGHT.call) {
          o.state = 'alert';
          o.timer = SIGHT.alert;
          called++;
        }
      }
      if (called) events.push({ type: 'call', bug: b });
    }
  }

  function update(dt, bee, giant = []) {
    events.length = 0;
    time += dt;
    if (!shown) return events;
    if (appearT >= 0) appearT += dt;
    const chasers = chasing();
    let slots = SIGHT.chasers - chasers;

    // Los cercanos: a menos de SIGHT.near, como mucho SIGHT.nearMax
    near = [];
    const near2 = SIGHT.near * SIGHT.near;
    for (const b of bugs) {
      if (!b.visible || leaving) continue;
      const dx = b.x - bee.x; const dy = b.y - bee.y; const dz = b.z - bee.z;
      const d2 = dx * dx + dy * dy + dz * dz; // (sin Math.hypot: acá pasan todos, en cada cuadro)
      b.dist = d2;
      if (d2 < near2 || b.state !== 'idle') near.push(b);
    }
    near.sort((a, b) => a.dist - b.dist);
    if (near.length > SIGHT.nearMax) {
      // Los que ya estaban activos siguen; de los quietos, solo los más cercanos
      const active = near.filter((b) => b.state !== 'idle');
      const idle = near.filter((b) => b.state === 'idle').slice(0, Math.max(0, SIGHT.nearMax - active.length));
      near = [...active, ...idle];
    }
    for (const b of bugs) b.isNear = false;
    for (const b of near) b.isNear = true;

    for (const b of bugs) {
      if (!b.visible && !b.from) continue;
      home(b, time);

      // Apareciendo: de su lugar de salida a su lugar
      if (b.from) {
        const k = clamp((appearT - b.delay) / b.appearTime, 0, 1);
        if (k <= 0) { b.visible = false; continue; }
        b.visible = true;
        const e = k * k * (3 - 2 * k);
        // Los de las terrazas: primero suben por la fachada y después entran al techo
        if (b.kind === 'roof' && b.from.climb) {
          const up = clamp(e / 0.7, 0, 1);
          const inn = clamp((e - 0.7) / 0.3, 0, 1);
          b.x = b.from.x + (b.hx - b.from.x) * inn;
          b.z = b.from.z + (b.hz - b.from.z) * inn;
          b.y = b.from.y + (b.hy - b.from.y) * up;
          if (up < 1) { b.fx = 0; b.fy = 1; b.fz = 0; b.ux = b.from.nx; b.uy = 0; b.uz = b.from.nz; } else setPose(b);
        } else if (b.chain) {
          // Los ciempiés de las paredes: ya en su lugar, crecen de a poco
          setPose(b);
          b.scale = (b.kind === 'wallDown' ? b.scale : 1) * e;
        } else {
          b.x = b.from.x + (b.hx - b.from.x) * e;
          b.y = b.from.y + (b.hy - b.from.y) * e;
          b.z = b.from.z + (b.hz - b.from.z) * e;
          if (b.kind.startsWith('wall')) { b.fx = b.hfx; b.fy = -1; b.fz = b.hfz; b.ux = b.hux; b.uy = b.huy; b.uz = b.huz; } else face(b, b.hx, b.hy, b.hz, !FLYERS.has(b.cls));
        }
        b.moving = 1;
        if (k >= 1) b.from = null;
        continue;
      }

      // Se van (el final): las que vuelan, lejos y arriba; las que caminan, se meten bajo tierra
      if (leaving) {
        b.timer -= dt;
        if (b.timer > 0) { setPose(b); continue; }
        if (FLYERS.has(b.cls)) {
          const dx = b.x - leaving.x;
          const dz = b.z - leaving.z;
          const d = Math.hypot(dx, dz) || 1;
          b.x += (dx / d) * 9 * dt;
          b.z += (dz / d) * 9 * dt;
          b.y += 4 * dt;
          face(b, b.x + dx, b.y + 2, b.z + dz, false);
        } else {
          b.y -= 0.8 * dt;
          b.scale = Math.max(0, b.scale - 0.12 * dt);
          if (b.kind.startsWith('wall')) b.y -= 2 * dt;
        }
        b.leaveT = (b.leaveT ?? 0) + dt;
        if (b.leaveT > 9) b.visible = false;
        b.moving = 1;
        continue;
      }

      b.slow = Math.max(0, b.slow - dt);
      b.alert = Math.max(0, b.alert - dt * 2);
      if (b.frozen > 0) {
        b.frozen -= dt;
        b.moving = 0;
        continue;
      }
      const speedK = b.slow > 0 ? 0.5 : 1;

      // Lejos y quietos: su movimiento simple, y se apartan del ciempiés gigante
      if (b.state === 'idle') {
        if (!FLYERS.has(b.cls) && !b.kind.startsWith('wall') && b.kind !== 'roof') {
          let ox = 0;
          let oz = 0;
          for (const g of giant) {
            const dx = b.hx + b.px - g.x;
            const dz = b.hz + b.pz - g.z;
            if (dx > 6.5 || dx < -6.5 || dz > 6.5 || dz < -6.5) continue;
            const d = Math.sqrt(dx * dx + dz * dz);
            if (d < 6.5 && d > 1e-3) { ox += (dx / d) * (6.5 - d); oz += (dz / d) * (6.5 - d); }
          }
          // (se corren hacia el costado de a poco y vuelven cuando pasó)
          const k = 1 - Math.exp(-4 * dt);
          if (ox || oz || b.px || b.pz) {
            b.px += (ox * 1.6 - b.px) * k;
            b.pz += (oz * 1.6 - b.pz) * k;
            if (!ox && !oz && Math.abs(b.px) + Math.abs(b.pz) < 0.01) { b.px = 0; b.pz = 0; }
          }
        }
        setPose(b);
        b.moving = b.kind === 'corner' || b.kind === 'wallWatch' ? 0.3 : 1;
        if (b.calm) b.alert = WALL_CENTIPEDES.eyes; // (los de las paredes, con los ojos bien encendidos: se ven de lejos)
        // Los ciempiés de las paredes no persiguen, pero tocarlos (cualquier parte
        // del cuerpo) es que te atrapen
        if (b.chain && !bee.invisible && !bee.riding && b.scale > 0.5
          && Math.abs(bee.x - b.x) + Math.abs(bee.y - b.y) + Math.abs(bee.z - b.z) < CLASSES.centipede.size * b.big * 2) {
          const r = WALL_CENTIPEDES.body * b.big * b.scale + bee.r;
          const c = b.chain;
          for (let i = 0; i < CHAIN; i++) {
            const o = i * 10;
            if (!c[o + 9]) continue;
            const dx = bee.x - c[o]; const dy = bee.y - c[o + 1]; const dz = bee.z - c[o + 2];
            if (dx * dx + dy * dy + dz * dz < r * r) {
              events.push({ type: 'caught', bug: b });
              break;
            }
          }
        }
        if (!b.isNear || b.calm) continue;
        if (seesBee(b, b.see, bee)) {
          b.state = 'alert';
          b.timer = SIGHT.alert;
          events.push({ type: 'spot', bug: b });
        }
        continue;
      }

      // Ya la vio: la sigue con la vista para todos lados (sin cono), un poco más lejos
      const flat = Math.hypot(bee.x - b.x, bee.z - b.z) || 1;
      const sees = seesBee({ x: b.x, y: b.y, z: b.z, fx: (bee.x - b.x) / flat, fz: (bee.z - b.z) / flat }, b.see * 1.5, bee);
      switch (b.state) {
        case 'alert': // se frena, con los ojos encendidos, mirándola
          b.moving = 0;
          b.alert = 1;
          face(b, bee.x, bee.y, bee.z, !FLYERS.has(b.cls));
          if (b.kind === 'wall') { b.ux = b.hux; b.uy = b.huy; b.uz = b.huz; }
          b.timer -= dt;
          if (b.timer > 0) break;
          if (!sees) { b.state = 'return'; break; }
          if (b.cls === 'rhino' || slots > 0) {
            if (b.cls !== 'rhino') slots--;
            startChase(b, bee);
          } else {
            b.state = 'watch';
            b.lost = 0;
          }
          break;
        case 'watch': // ya hay muchos persiguiendo: se queda mirando
          b.moving = 0;
          b.alert = 1;
          face(b, bee.x, bee.y, bee.z, !FLYERS.has(b.cls));
          b.lost = sees ? 0 : b.lost + dt;
          if (b.lost > SIGHT.lose || bee.invisible || bee.riding) b.state = 'return';
          else if (sees && slots > 0) { slots--; startChase(b, bee); }
          break;
        case 'chase': {
          b.alert = 1;
          b.moving = 1;
          if (bee.invisible || bee.riding) { b.state = b.cls === 'centipede' ? 'fall' : 'return'; break; }
          b.lost = sees ? 0 : b.lost + dt;
          if (b.lost > SIGHT.lose) { b.state = b.cls === 'centipede' ? 'fall' : 'return'; break; }
          if (b.cls === 'centipede') {
            b.timer -= dt;
            if (b.timer <= 0) { b.state = 'fall'; break; }
          }
          moveToward(b, bee.x, bee.y, bee.z, b.speed * speedK, dt);
          face(b, bee.x, bee.y, bee.z, !FLYERS.has(b.cls) && b.cls !== 'centipede');
          // ¿La atrapó? (los que caminan, si la abeja no está muy por encima)
          const dy = bee.y - b.y;
          const reachUp = FLYERS.has(b.cls) || b.cls === 'centipede' ? b.reach : 3;
          if (Math.hypot(bee.x - b.x, bee.z - b.z) < b.reach + bee.r && dy < reachUp + bee.r && dy > -b.reach - bee.r) {
            events.push({ type: 'caught', bug: b });
          }
          break;
        }
        case 'charge': { // el rinoceronte embiste en línea recta
          b.alert = 1;
          b.moving = 1;
          b.timer -= dt;
          const before = b.x + b.z;
          moveToward(b, b.x + b.chargeX * 5, b.y, b.z + b.chargeZ * 5, b.speed * speedK, dt);
          b.fx = b.chargeX; b.fy = 0; b.fz = b.chargeZ;
          const stuck = Math.abs(b.x + b.z - before) < 1e-4;
          if (!b.hit && Math.hypot(bee.x - b.x, bee.z - b.z) < b.reach + bee.r && bee.y - b.y < 3 + bee.r) {
            b.hit = true;
            events.push({ type: 'ram', bug: b, dx: b.chargeX, dz: b.chargeZ });
          }
          if (b.timer <= 0 || stuck) b.state = 'return';
          break;
        }
        case 'fall': { // el ciempiés, después del salto, cae a la calle
          b.moving = 1;
          const floor = groundAt(b.x, b.z);
          b.y = Math.max(floor, b.y - 9 * dt);
          b.fy = 0;
          if (b.y <= floor + 1e-3) b.state = 'return';
          break;
        }
        case 'return': { // vuelve a su lugar y sigue con su movimiento simple
          b.moving = 1;
          b.alert = Math.min(b.alert, 0.3);
          const step = Math.max(3, CLASSES[b.cls].walk * 2) * speedK;
          const flyerBack = FLYERS.has(b.cls) || b.cls === 'centipede';
          if (!flyerBack) {
            moveToward(b, b.hx, b.hy, b.hz, step, dt);
          } else {
            // (vuelve derecho; atraviesa lo que haya: está lejos y es un rato)
            const dx = b.hx - b.x; const dy = b.hy - b.y; const dz = b.hz - b.z;
            const d = Math.hypot(dx, dy, dz);
            const s = Math.min(d, step * dt);
            if (d > 1e-4) { b.x += (dx / d) * s; b.y += (dy / d) * s; b.z += (dz / d) * s; }
          }
          face(b, b.hx, b.hy, b.hz, !FLYERS.has(b.cls));
          if (Math.hypot(b.hx - b.x, b.hy - b.y, b.hz - b.z) < 1.2) {
            b.state = 'idle';
            b.px = 0;
            b.pz = 0;
          }
          break;
        }
        default:
      }
    }
    return events;
  }

  return {
    bugs,
    update,
    /** Los bichos llenan la ciudad en seconds (salen de las calles laterales, los
     * escarabajos suben a las terrazas, las mariposas bajan del cielo). */
    appear(seconds = 3.5, random = Math.random) {
      shown = true;
      appearT = 0;
      for (const b of bugs) {
        home(b, time);
        b.state = 'idle';
        b.appearTime = seconds * (0.45 + 0.3 * random());
        b.delay = (seconds - b.appearTime) * random();
        switch (b.kind) {
          case 'street': { // desde el cruce más cercano de su cuadra
            const atA = Math.hypot(b.hx - b.ax, b.hz - b.az) < Math.hypot(b.hx - b.bx, b.hz - b.bz);
            const ex = atA ? b.ax : b.bx; const ez = atA ? b.az : b.bz;
            const dx = (b.bx - b.ax) / b.len; const dz = (b.bz - b.az) / b.len;
            const k = atA ? -12 : 12;
            b.from = { x: ex + dx * k, y: groundAt(ex, ez), z: ez + dz * k };
            break;
          }
          case 'roof': { // sube por la fachada que da a la calle
            const sides = [[b.x0 - 0.4, b.cz, -1, 0], [b.x1 + 0.4, b.cz, 1, 0], [b.cx, b.z0 - 0.4, 0, -1], [b.cx, b.z1 + 0.4, 0, 1]];
            const [x, z, nx, nz] = sides[Math.floor(random() * 4)];
            b.from = { x, y: groundAt(x, z), z, nx, nz, climb: true };
            break;
          }
          case 'corner':
            b.from = { x: b.hx - b.hfx * 14, y: b.hy, z: b.hz - b.hfz * 14 };
            break;
          case 'air':
            b.from = { x: b.hx, y: b.hy + 55, z: b.hz };
            break;
          case 'wall': case 'wallDown': case 'wallWatch': // bajan desde el techo
            b.from = { x: b.hx, y: b.y1 + 1.5, z: b.hz };
            break;
          default: // las avispas llegan de lejos
            b.from = { x: b.hx * 1.6, y: b.hy + 30, z: b.hz * 1.6 };
        }
        b.visible = false;
      }
    },
    /** Se van todos (el final), alejándose de center. */
    leave(center, random = Math.random) {
      leaving = { x: center.x, z: center.z };
      for (const b of bugs) {
        b.state = 'idle';
        b.frozen = 0;
        b.alert = 0;
        b.timer = random() * 3;
        if (b.from) { b.from = null; b.visible = b.visible || false; }
      }
    },
    /** El canto de aves: congela a los que están a menos de radius (seconds: según la clase). */
    freeze(p, radius, secondsOf) {
      let n = 0;
      for (const b of bugs) {
        if (!b.visible) continue;
        const s = secondsOf[b.cls] ?? 0;
        if (s <= 0 || Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z) > radius) continue;
        b.frozen = s;
        n++;
      }
      return n;
    },
    /** Le pegó el polen: lo frena unos segundos. */
    slow(b) { b.slow = POLLEN_SLOW; },
    /** Las avispas de la torre se lanzan hacia la abeja (al detenerse el ciempiés). */
    attack(bee, n = 4) {
      const wasps = bugs.filter((b) => b.tower && b.visible && b.state === 'idle')
        .sort((a, b) => Math.hypot(a.x - bee.x, a.y - bee.y, a.z - bee.z) - Math.hypot(b.x - bee.x, b.y - bee.y, b.z - bee.z));
      for (const b of wasps.slice(0, n)) {
        b.state = 'alert';
        b.timer = SIGHT.alert;
      }
      return Math.min(n, wasps.length);
    },
    /** Todos los que la perseguían la pierden (atrapada, o llegó a la terraza). */
    calm() {
      for (const b of bugs) {
        if (b.state === 'idle') continue;
        b.state = b.cls === 'centipede' && b.state === 'chase' ? 'fall' : 'return';
      }
    },
    /** Todos de vuelta a su lugar ya (al volver a intentar). */
    reset() {
      for (const b of bugs) {
        if (!b.visible) continue;
        b.state = 'idle';
        b.frozen = 0;
        b.slow = 0;
        b.alert = 0;
        b.px = 0;
        b.pz = 0;
        home(b, time);
        setPose(b);
      }
    },
    get near() { return near; },
    get shown() { return shown; },
    get ready() { return shown && appearT >= 0 && bugs.every((b) => !b.from); },
    get chasers() { return chasing(); },
    get time() { return time; },
  };
}

// --- Dibujo -------------------------------------------------------------------------------

// Una pieza del modelo: color, parte (0 cuerpo; 1 y 2 alas izquierda y derecha;
// 3 patas), punto de giro y brillo (los ojos)
export function piece(geometry, hex, { part = 0, pivot = [0, 0, 0], glow = 0 } = {}) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  const n = g.attributes.position.count;
  const c = new THREE.Color(hex);
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).map((_, i) => [c.r, c.g, c.b][i % 3]), 3));
  g.setAttribute('part', new THREE.Float32BufferAttribute(new Float32Array(n).fill(part), 1));
  g.setAttribute('pivot', new THREE.Float32BufferAttribute(new Float32Array(n * 3).map((_, i) => pivot[i % 3]), 3));
  g.setAttribute('glow', new THREE.Float32BufferAttribute(new Float32Array(n).fill(glow), 1));
  return g;
}
// Ojos que brillan, un color por clase, para no confundirlos con las luces rojas
// de alerta de los edificios (el rojo queda solo para esas). Los mismos en todos
// los capítulos (escarabajos.js, ciempies.js y gigante.js).
export const EYES = {
  beetle: 0x7dff5a, // verde
  centipede: 0xff9a1f, // naranja
  wasp: 0xffe23a, // amarillo
  butterfly: 0x5ff0e8, // turquesa, como los ojos de las alas de la mariposa del capítulo 2
};

// Escarabajo común (2,4 m): caparazón en cúpula con una línea en el medio,
// cabeza, ojitos y seis patas. Mira hacia +z; los pies en y = 0.
// which: 'all'; 'body' (sin la cabeza) o 'head' (solo la cabeza, con el cuello
// en el origen: los escarabajos gigantes de las terrazas giran la cabeza)
export const BEETLE_NECK = { y: 0.45 / 2.4, z: 0.8 / 2.4 }; // (en fracciones del largo)
export function beetleGeometry(L = 2.4, horn = false, which = 'all') {
  const k = L / 2.4;
  const head = [
    piece(new THREE.SphereGeometry(0.42 * k, 8, 6).scale(1.1, 0.8, 1).translate(0, 0.45 * k, 1.05 * k), 0x23211c),
    ...[-1, 1].map((s) => piece(new THREE.SphereGeometry(0.11 * k, 6, 4).translate(s * 0.24 * k, 0.6 * k, 1.38 * k), EYES.beetle, { glow: 1 })),
  ];
  if (horn) {
    head.push(piece(new THREE.ConeGeometry(0.22 * k, 1.1 * k, 6).rotateX(Math.PI / 2 - 0.5).translate(0, 0.95 * k, 1.5 * k), 0x5c4c38));
  }
  if (which === 'head') {
    for (const g of head) g.translate(0, -BEETLE_NECK.y * L, -BEETLE_NECK.z * L);
    return mergeGeometries(head);
  }
  const parts = [
    piece(new THREE.SphereGeometry(1, 10, 6, 0, TAU, 0, Math.PI / 2).scale(0.8 * k, 0.75 * k, 1.05 * k).translate(0, 0.35 * k, -0.1 * k), horn ? 0x3b3026 : 0x2f3b2a),
    // Línea del medio (donde se juntan las alas duras): una tajada fina de la
    // misma cúpula, apenas más grande, así sigue la curva del caparazón. (Antes
    // era una barra recta que flotaba como un palo sobre el lomo; es el mismo
    // arreglo que en los escarabajos del capítulo 2 y el bicho dormido del 1.)
    piece(new THREE.SphereGeometry(1, 4, 8, 0, TAU, 0, Math.PI / 2).scale(0.03 * k, 0.75 * k * 1.012, 1.05 * k * 1.012).translate(0, 0.35 * k, -0.1 * k), 0x151a14),
    piece(new THREE.SphereGeometry(0.75 * k, 8, 4).scale(1, 0.35, 1.3).translate(0, 0.38 * k, -0.1 * k), 0x1a1a16),
    ...(which === 'all' ? head : []),
  ];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const z = (0.5 - i * 0.55) * k;
      parts.push(piece(new THREE.BoxGeometry(0.75 * k, 0.07 * k, 0.07 * k).translate(s * 0.95 * k, 0.32 * k, z).rotateZ(s * -0.35), 0x1d1b17, { part: 3, pivot: [s * 0.6 * k, 0.35 * k, z] }));
    }
  }
  if (horn) parts.push(piece(new THREE.ConeGeometry(0.12 * k, 0.5 * k, 5).rotateX(-0.2).translate(0, 1.0 * k, 0.6 * k), 0x5c4c38));
  return mergeGeometries(parts);
}

// Mariposa (3,2 m de punta a punta): cuerpo y cuatro alas con un degradado de
// violeta a naranja con borde oscuro (como la del capítulo 2)
function butterflyGeometry(span = 3.2) {
  const S = span / 2;
  const parts = [
    piece(new THREE.CapsuleGeometry(0.1, 0.9, 3, 6).rotateX(Math.PI / 2).translate(0, 0, -0.2), 0x2b1f1a),
    piece(new THREE.SphereGeometry(0.14, 6, 4).translate(0, 0.03, 0.42), 0x2b1f1a),
  ];
  for (const side of [-1, 1]) {
    parts.push(piece(new THREE.SphereGeometry(0.05, 5, 4).translate(side * 0.08, 0.08, 0.53), EYES.butterfly, { glow: 1 }));
    for (const front of [true, false]) {
      const shape = new THREE.Shape();
      if (front) {
        shape.moveTo(0, 0.05);
        shape.bezierCurveTo(S * 0.4, 0.7, S * 0.95, 0.85, S, 0.45);
        shape.bezierCurveTo(S * 1.02, 0.15, S * 0.7, -0.08, 0, -0.1);
      } else {
        shape.moveTo(0, -0.08);
        shape.bezierCurveTo(S * 0.6, -0.08, S * 0.85, -0.4, S * 0.7, -0.85);
        shape.bezierCurveTo(S * 0.5, -1.15, S * 0.15, -0.8, 0, -0.35);
      }
      // (acostada, el frente hacia +z, como en mariposa.js; del lado izquierdo, espejada)
      const g = new THREE.ShapeGeometry(shape, 6).rotateX(Math.PI / 2).scale(side, 1, 1).toNonIndexed();
      g.deleteAttribute('uv');
      // Color por vértice: del cuerpo (violeta oscuro) al borde (naranja), borde negro
      const pos = g.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const c = new THREE.Color();
      const inner = new THREE.Color(0x4a2270);
      const mid = new THREE.Color(0xc4448f);
      const outer = new THREE.Color(0xf08a3a);
      for (let i = 0; i < pos.count; i++) {
        const r = Math.min(1, Math.hypot(pos.getX(i), pos.getZ(i)) / S);
        if (r > 0.93) c.set(0x1a1015);
        else if (r < 0.5) c.copy(inner).lerp(mid, r / 0.5);
        else c.copy(mid).lerp(outer, (r - 0.5) / 0.43);
        colors.set([c.r, c.g, c.b], i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const n = pos.count;
      g.setAttribute('part', new THREE.Float32BufferAttribute(new Float32Array(n).fill(side < 0 ? 1 : 2), 1));
      g.setAttribute('pivot', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
      g.setAttribute('glow', new THREE.Float32BufferAttribute(new Float32Array(n).fill(0.12), 1));
      parts.push(g);
    }
  }
  return mergeGeometries(parts);
}

// Ciempiés común (3,4 m): siete segmentos en fila, con patas, cabeza y ojitos
function centipedeGeometry(L = 3.4) {
  const n = 7;
  const step = L / (n + 0.6);
  const parts = [];
  for (let i = 0; i < n; i++) {
    const z = (n / 2 - i) * step - step * 0.3;
    const r = 0.26 * (1 - i * 0.04);
    parts.push(piece(new THREE.SphereGeometry(r, 7, 5).scale(1, 0.6, 1.3).translate(0, 0.22, z), i % 2 ? 0x4a2418 : 0x5a2c1c));
    for (const s of [-1, 1]) {
      parts.push(piece(new THREE.BoxGeometry(0.45, 0.04, 0.04).translate(s * 0.4, 0.14, z).rotateZ(s * -0.3), 0xc9772f, { part: 3, pivot: [s * 0.2, 0.2, z] }));
    }
  }
  const head = (n / 2) * step + step * 0.2;
  parts.push(piece(new THREE.SphereGeometry(0.28, 8, 6).scale(1, 0.7, 1.1).translate(0, 0.24, head), 0x7a3a22));
  for (const s of [-1, 1]) {
    parts.push(piece(new THREE.SphereGeometry(0.055, 5, 4).translate(s * 0.13, 0.33, head + 0.2), EYES.centipede, { glow: 1 }));
    parts.push(piece(new THREE.CylinderGeometry(0.015, 0.01, 0.7, 4).rotateX(Math.PI / 2 - 0.5).rotateY(s * 0.45).translate(s * 0.18, 0.45, head + 0.45), 0x2a160f));
  }
  return mergeGeometries(parts);
}

// Los ciempiés de las paredes van de a segmentos (cada uno sigue el camino de
// la cabeza): un segmento con su par de patas y la cabeza, con los ojos y las
// antenas. En medidas del modelo de 3,4 m, con el centro del cuerpo en el origen.
function centipedeSegmentGeometry() {
  const parts = [piece(new THREE.SphereGeometry(0.26, 7, 5).scale(1, 0.6, 1.15), 0x5a2c1c)];
  for (const s of [-1, 1]) {
    parts.push(piece(new THREE.BoxGeometry(0.45, 0.04, 0.04).translate(s * 0.4, -0.08, 0).rotateZ(s * -0.3), 0xc9772f, { part: 3, pivot: [s * 0.2, -0.02, 0] }));
  }
  return mergeGeometries(parts);
}
function centipedeHeadGeometry() {
  const parts = [piece(new THREE.SphereGeometry(0.28, 8, 6).scale(1, 0.7, 1.1).translate(0, 0.02, 0.05), 0x7a3a22)];
  for (const s of [-1, 1]) {
    parts.push(piece(new THREE.SphereGeometry(0.055, 5, 4).translate(s * 0.13, 0.11, 0.25), EYES.centipede, { glow: 1 }));
    parts.push(piece(new THREE.CylinderGeometry(0.015, 0.01, 0.7, 4).rotateX(Math.PI / 2 - 0.5).rotateY(s * 0.45).translate(s * 0.18, 0.23, 0.5), 0x2a160f));
  }
  return mergeGeometries(parts);
}

// Avispa (2,6 m; la Reina, tres veces más grande): abdomen a rayas, tórax,
// cabeza, ojos, antenas, patas y dos alas que aletean
export function waspGeometry(L = 2.6, queen = false) {
  const k = L / 4.7; // (el modelo de la avispa del capítulo 1 mide 4,7 m)
  const yellow = queen ? 0xd99a1e : 0xe8b324;
  const black = queen ? 0x161210 : 0x1d1b18;
  const parts = [];
  for (let i = 0; i < 5; i++) {
    const r = 0.75 * k * (1 - Math.abs(i - 1.6) / 4.2);
    parts.push(piece(new THREE.SphereGeometry(1, 8, 6).scale(r, r * 0.9, 0.42 * k).translate(0, 1.2 * k, -0.9 * k - i * 0.42 * k), i % 2 ? black : yellow));
  }
  parts.push(piece(new THREE.ConeGeometry(0.18 * k, 0.5 * k, 6).rotateX(-Math.PI / 2).translate(0, 1.15 * k, -3 * k), black));
  parts.push(piece(new THREE.SphereGeometry(0.55 * k, 8, 6).scale(1, 0.95, 1.2).translate(0, 1.35 * k, 0), black));
  parts.push(piece(new THREE.SphereGeometry(0.48 * k, 8, 6).scale(1.1, 1, 0.9).translate(0, 1.45 * k, 0.95 * k), yellow));
  for (const s of [-1, 1]) {
    parts.push(piece(new THREE.SphereGeometry(0.2 * k, 6, 4).translate(s * 0.32 * k, 1.6 * k, 1.25 * k), EYES.wasp, { glow: queen ? 1.2 : 0.8 }));
    parts.push(piece(new THREE.CylinderGeometry(0.025 * k, 0.025 * k, 0.9 * k, 4).rotateX(0.9).rotateZ(s * 0.35).translate(s * 0.25 * k, 2.05 * k, 1.55 * k), black));
    for (let i = 0; i < 3; i++) {
      const z = 0.35 * k - i * 0.35 * k;
      parts.push(piece(new THREE.CylinderGeometry(0.04 * k, 0.03 * k, 1.1 * k, 4).rotateZ(s * 0.5).translate(s * 0.45 * k, 0.65 * k, z), black, { part: 3, pivot: [s * 0.2 * k, 1.1 * k, z] }));
    }
    const wing = new THREE.CircleGeometry(1, 10).scale(1.7 * k, 0.55 * k, 1).rotateX(-Math.PI / 2).translate(s * 1.6 * k, 1.75 * k, -0.4 * k);
    parts.push(piece(wing, 0xb7c4cf, { part: s < 0 ? 1 : 2, pivot: [s * 0.35 * k, 1.75 * k, 0], glow: 0.15 }));
  }
  if (queen) {
    // Corona: tres puntas sobre la cabeza
    for (const s of [-1, 0, 1]) {
      parts.push(piece(new THREE.ConeGeometry(0.1 * k, 0.45 * k, 4).translate(s * 0.22 * k, 1.95 * k + (s ? 0 : 0.08 * k), 0.85 * k), 0xf2c94c, { glow: 0.3 }));
    }
  }
  return mergeGeometries(parts);
}

// Material de todos los bichos: colores por vértice, sombreado plano y, en la
// placa de video, alas que aletean y patas que caminan, con el desfase de cada
// bicho (aAnim: desfase, cuánto se mueve, ojos encendidos, ritmo en rad/s).
// amp: cuánto abren las alas.
// wave: el cuerpo ondula de costado al avanzar (los ciempiés), en metros del modelo
export function createBugMaterial({ amp = 0.8, legs = 0.5, wave = 0 } = {}) {
  const uniforms = { uTime: { value: 0 } };
  // (de los dos lados: las alas son planas)
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float part;
        attribute vec3 pivot;
        attribute float glow;
        attribute vec4 aAnim;
        uniform float uTime;
        varying float vBugGlow;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          float ph = aAnim.x + uTime * aAnim.w;
          ${wave > 0 ? `transformed.x += sin(transformed.z * 2.2 - ph * 0.25) * ${wave.toFixed(3)} * (0.35 + 0.65 * aAnim.y);` : ''}
          vec3 q = transformed - pivot;
          if (part > 0.5 && part < 2.5) {
            float side = part < 1.5 ? -1.0 : 1.0;
            float a = side * (0.25 + ${amp.toFixed(2)} * sin(ph)) * aAnim.y + side * 0.15 * (1.0 - aAnim.y);
            float c = cos(a); float s = sin(a);
            q.xy = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
            transformed = q + pivot;
          } else if (part > 2.5) {
            float a = sin(ph + pivot.z * 2.6 + (pivot.x > 0.0 ? 0.0 : 3.1416)) * ${legs.toFixed(2)} * aAnim.y;
            float c = cos(a); float s = sin(a);
            q.yz = vec2(c * q.y - s * q.z, s * q.y + c * q.z);
            transformed = q + pivot;
          }
          vBugGlow = glow * (0.35 + 3.0 * aAnim.z);
        }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBugGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vBugGlow;');
  };
  material.customProgramCacheKey = () => `bichos-${amp}-${legs}-${wave}`;
  return { material, uniforms };
}

// Una InstancedMesh de count bichos, con su atributo de animación
export function createBugMesh(geometry, material, count, { rate = 6 } = {}) {
  const anim = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    anim[i * 4] = Math.random() * TAU;
    anim[i * 4 + 1] = 1;
    anim[i * 4 + 3] = rate * TAU;
  }
  const attr = new THREE.InstancedBufferAttribute(anim, 4);
  attr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aAnim', attr);
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return { mesh, anim, attr };
}

// Escribe la matriz de un bicho: posición p, hacia adelante f y hacia arriba u
// (unitarios), agrandado s. El modelo mira hacia +z con la espalda hacia +y.
export function writePose(array, i, px, py, pz, fx, fy, fz, ux, uy, uz, s) {
  // Arriba, sin la parte que va hacia adelante (por si no eran perpendiculares)
  const d = ux * fx + uy * fy + uz * fz;
  ux -= fx * d; uy -= fy * d; uz -= fz * d;
  let l = Math.hypot(ux, uy, uz);
  if (l < 1e-4) { ux = 1; uy = 0; uz = 0; l = 1; }
  ux /= l; uy /= l; uz /= l;
  // Derecha = arriba × adelante
  const rx = uy * fz - uz * fy;
  const ry = uz * fx - ux * fz;
  const rz = ux * fy - uy * fx;
  const o = i * 16;
  array[o] = rx * s; array[o + 1] = ry * s; array[o + 2] = rz * s; array[o + 3] = 0;
  array[o + 4] = ux * s; array[o + 5] = uy * s; array[o + 6] = uz * s; array[o + 7] = 0;
  array[o + 8] = fx * s; array[o + 9] = fy * s; array[o + 10] = fz * s; array[o + 11] = 0;
  array[o + 12] = px; array[o + 13] = py; array[o + 14] = pz; array[o + 15] = 1;
}

// Ritmo de las alas o las patas (Hz) y colores de cada clase (cada bicho, apenas distinto)
const LOOK = {
  beetle: { rate: 5, tints: [0xffffff, 0xd8e6c8, 0xe8d8c0, 0xc8d0e0] },
  rhino: { rate: 3, tints: [0xffffff, 0xe0d0c0] },
  butterfly: { rate: 2.2, tints: [0xffffff, 0xc8d8ff, 0xffd0e0, 0xd0ffe8] },
  centipede: { rate: 3, tints: [0xffffff, 0xe8c8b8] },
  wasp: { rate: 24, tints: [0xffffff, 0xfff0d0] },
};

/** Las mallas del mar de bichos: una por clase. draw(dt) escribe dónde está cada uno. */
export function createSwarmMeshes(bugs) {
  const group = new THREE.Group();
  group.name = 'mar de bichos';
  const { material, uniforms } = createBugMaterial();
  const { material: flyMaterial, uniforms: flyUniforms } = createBugMaterial({ amp: 0.9 });
  // (los ciempiés: el cuerpo ondula al bajar por la pared)
  const { material: waveMaterial, uniforms: waveUniforms } = createBugMaterial({ wave: 0.16 });
  const geometries = {
    beetle: beetleGeometry(CLASSES.beetle.size),
    rhino: beetleGeometry(CLASSES.rhino.size, true),
    butterfly: butterflyGeometry(CLASSES.butterfly.size),
    centipede: centipedeGeometry(CLASSES.centipede.size),
    wasp: waspGeometry(CLASSES.wasp.size),
  };
  const byClass = {};
  // (los ciempiés de las paredes van aparte, de a segmentos)
  const isWall = (b) => b.kind === 'wallDown' || b.kind === 'wallWatch';
  for (const cls of Object.keys(CLASSES)) {
    const list = bugs.filter((b) => b.cls === cls && !isWall(b));
    if (!list.length) continue;
    const mat = cls === 'butterfly' ? flyMaterial : cls === 'centipede' ? waveMaterial : material;
    const { mesh, anim, attr } = createBugMesh(geometries[cls], mat, list.length, { rate: LOOK[cls].rate });
    mesh.name = `mar de bichos: ${cls}`;
    const tint = new THREE.Color();
    list.forEach((b, i) => {
      b.index = i;
      mesh.setColorAt(i, tint.set(LOOK[cls].tints[i % LOOK[cls].tints.length]));
      anim[i * 4] = b.phase;
    });
    byClass[cls] = { mesh, anim, attr, list };
    group.add(mesh);
  }

  // Los ciempiés de las paredes: una malla de segmentos y una de cabezas
  const walls = bugs.filter(isWall);
  const S = WALL_WALK.segments;
  const { material: chainMaterial, uniforms: chainUniforms } = createBugMaterial({ legs: 0.6 });
  const segs = createBugMesh(centipedeSegmentGeometry(), chainMaterial, Math.max(1, walls.length * S), { rate: LOOK.centipede.rate });
  const heads = createBugMesh(centipedeHeadGeometry(), chainMaterial, Math.max(1, walls.length), { rate: LOOK.centipede.rate });
  segs.mesh.name = 'mar de bichos: ciempiés de las paredes';
  heads.mesh.name = 'mar de bichos: cabezas de los ciempiés';
  const segTint = [new THREE.Color(0xffffff), new THREE.Color(0xc9a08a)]; // (anillos de dos tonos)
  walls.forEach((b, k) => {
    heads.anim[k * 4] = b.phase;
    for (let i = 0; i < S; i++) {
      const j = k * S + i;
      segs.anim[j * 4] = b.phase + (i + 1) * 0.7;
      segs.mesh.setColorAt(j, segTint[i % 2]);
    }
  });
  group.add(segs.mesh, heads.mesh);
  function drawWalls() {
    const sm = segs.mesh.instanceMatrix.array;
    const hm = heads.mesh.instanceMatrix.array;
    walls.forEach((b, k) => {
      const c = b.chain;
      for (let i = 0; i <= S; i++) {
        const o = i * 10;
        const shown = b.visible && c && c[o + 9];
        const size = shown ? b.scale * b.big * (1 - i * 0.025) : 0;
        const [array, j] = i === 0 ? [hm, k] : [sm, k * S + i - 1];
        if (!size) {
          writePose(array, j, 0, -1000, 0, 0, 0, 1, 0, 1, 0, 0);
          continue;
        }
        writePose(array, j, c[o], c[o + 1], c[o + 2], c[o + 3], c[o + 4], c[o + 5], c[o + 6], c[o + 7], c[o + 8], size);
        const anim = i === 0 ? heads.anim : segs.anim;
        anim[j * 4 + 1] = b.frozen > 0 ? 0 : b.moving;
        anim[j * 4 + 2] = b.alert;
      }
    });
    segs.mesh.instanceMatrix.needsUpdate = true;
    heads.mesh.instanceMatrix.needsUpdate = true;
    segs.attr.needsUpdate = true;
    heads.attr.needsUpdate = true;
  }

  let time = 0;
  function draw(dt) {
    time += dt;
    uniforms.uTime.value = time;
    flyUniforms.uTime.value = time;
    waveUniforms.uTime.value = time;
    chainUniforms.uTime.value = time;
    drawWalls();
    for (const { mesh, anim, attr, list } of Object.values(byClass)) {
      const m = mesh.instanceMatrix.array;
      for (const b of list) {
        const i = b.index;
        if (!b.visible) {
          writePose(m, i, 0, -1000, 0, 0, 0, 1, 0, 1, 0, 0);
          continue;
        }
        writePose(m, i, b.x, b.y, b.z, b.fx, b.fy, b.fz, b.ux, b.uy, b.uz, b.scale * b.big);
        anim[i * 4 + 1] = b.frozen > 0 ? 0 : b.moving;
        anim[i * 4 + 2] = b.alert;
      }
      mesh.instanceMatrix.needsUpdate = true;
      attr.needsUpdate = true;
    }
  }
  draw(0);
  return { group, draw, byClass, walls: { segs, heads } };
}
