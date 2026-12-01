import * as THREE from 'three';
import { createRandom } from './random.js';
import { lampCollider } from './lamps.js';
import { planTree } from './park.js';
import { benchAngle } from './benches.js';
import { CURB_HEIGHT, m } from './scale.js';

// Bulevar peatonal del parque a la playa: 2 × 2 manzanas sin edificios, sin
// autos y sin calles adentro. Su eje es x = 0, el del camino central del parque,
// así desde la fuente se ve el mar al final. Todas las medidas en metros.
//
// Corte transversal, desde el eje hacia cada lado (simétrico):
const CENTER_GREEN = m(6); //  0 a 6: franja verde central, sin árboles (no tapa el mar)
const CANTERO_HALF = m(1.5); //  cantero de flores de 3 m en el medio de la franja verde
const WALK = m(16); //  6 a 16: paseo peatonal principal, de baldosas
const TREE_STRIP = m(22); // 16 a 22: fila de árboles, faroles y bancos
const GARDEN = m(62); // 22 a 62: jardín lateral con palmeras y canteros
const SIDE_PATH = m(66); // 62 a 66: camino lateral, de baldosas
const BORDER = m(71); // 66 a 71: fila de árboles de borde
// 71 a 75: vereda perimetral, de baldosas, como la del parque
//
// A lo largo (z, del parque hacia la playa): ver planBoulevard
const ENTRY = m(12); // plaza de entrada, frente al parque
const CROSS = m(10); // paseo transversal, donde estaba la calle del medio
const MIRADOR = m(12); // mirador sobre la playa
const EDGE_WALK = m(4); // vereda perimetral del lado del parque (y franja de baldosas hacia la explanada)

const TREE_STEP = m(12); // árboles de las filas, cada 12 m
const SIDE_LAMP_STEP = m(25); // faroles del camino lateral
const CANTERO_PIECE = m(18); // largo de cada tramo del cantero central (con cortes de 2 m)
const CANTERO_HEIGHT = m(0.45);
const CANTERO_BORDER = m(0.15); // borde de hormigón alrededor de las flores
const GARDEN_CANTERO = m(5); // canteros cuadrados del jardín lateral
const LAWN_HEIGHT = m(0.03);


const LAWN = 0x6fa04c;
const CONCRETE = 0xbdb8ac;
const FLOWERS = [0xd94b4b, 0xf0c040, 0xe88ab4, 0xb35fd1, 0xf08a3a];

// bounds: { halfWidth, north, south, beach } en metros: el bulevar va de x = −halfWidth
// a halfWidth y de z = north (lado del parque) a z = south; de south a beach queda
// la explanada peatonal donde antes estaba la calle de la costa.
// Devuelve lo que city.js suma a sus mallas: { pavement, lawns, trees, palms,
// benches, lamps, colliders }.
export function planBoulevard({ halfWidth, north, south, beach }) {
  const random = createRandom('boulevard');
  const lawnY = CURB_HEIGHT + LAWN_HEIGHT;
  const lawns = []; // { x, y, z, w, h, d, color } con y = base (como las cajas de city.js)
  const trees = [];
  const palms = [];
  const benches = [];
  const lamps = [];
  const colliders = [];
  const lawnColor = new THREE.Color(LAWN);
  const concrete = new THREE.Color(CONCRETE);

  // Caja entre x0..x1 y z0..z1 (en cualquier orden), apoyada en y
  const box = (x0, x1, z0, z1, y, h, color) => ({
    x: (x0 + x1) / 2, y, z: (z0 + z1) / 2, w: Math.abs(x1 - x0), h, d: Math.abs(z1 - z0), color,
  });
  const lawn = (x0, x1, z0, z1) => lawns.push(box(x0, x1, z0, z1, CURB_HEIGHT, LAWN_HEIGHT, lawnColor));
  const cantero = (x0, x1, z0, z1) => {
    const flowers = new THREE.Color(random.pick(FLOWERS));
    const b = box(x0, x1, z0, z1, CURB_HEIGHT, CANTERO_HEIGHT - m(0.05), concrete);
    lawns.push(b);
    lawns.push({ ...b, w: b.w - CANTERO_BORDER * 2, d: b.d - CANTERO_BORDER * 2, h: CANTERO_HEIGHT, color: flowers });
    colliders.push({ x: b.x, y: CURB_HEIGHT, z: b.z, w: b.w, h: CANTERO_HEIGHT, d: b.d });
  };
  const lamp = (x, z) => {
    const l = { x, y: CURB_HEIGHT, z };
    lamps.push(l);
    colliders.push(lampCollider(l));
  };
  const bench = (x, y, z, fx, fz) => benches.push({ x, y, z, angle: benchAngle(fx, fz) });

  // Tramos con jardines, entre la plaza de entrada, el paseo transversal y el mirador
  const middle = (north + south) / 2;
  const core = [ // franja verde y filas de árboles: entre las plazas
    { n: north - ENTRY, s: middle + CROSS / 2 },
    { n: middle - CROSS / 2, s: south + MIRADOR },
  ];
  const outer = [ // jardín lateral y borde: desde la vereda perimetral
    { n: north - EDGE_WALK, s: middle + CROSS / 2 },
    { n: middle - CROSS / 2, s: south + EDGE_WALK },
  ];

  for (const side of [-1, 1]) {
    const X = (d) => side * d; // distancia al eje → x del mundo, de este lado

    for (const t of core) {
      const length = t.n - t.s;
      // Franja verde central (la mitad de este lado) y su cantero, en tramos de 18 m
      lawn(0, X(CENTER_GREEN), t.n, t.s);
      // Fila de árboles con faroles y bancos entre ellos, mirando al paseo
      lawn(X(WALK), X(TREE_STRIP), t.n, t.s);
      const treeX = (WALK + TREE_STRIP) / 2;
      const first = (length - Math.floor(length / TREE_STEP) * TREE_STEP) / 2 + m(1);
      for (let d = first; d < length; d += TREE_STEP) {
        trees.push(planTree(X(treeX) + random.range(-m(0.3), m(0.3)), lawnY, t.n - d, random, random.range(0.9, 1.1)));
        if (d + TREE_STEP < length) {
          lamp(X(WALK + m(0.5)), t.n - d - TREE_STEP / 2); // farol a mitad de camino entre dos árboles
          bench(X(WALK + m(0.9)), lawnY, t.n - d - m(3), -side, 0); // banco entre el árbol y el farol
        }
      }
    }
    // Cantero central: una sola vez (los dos lados comparten el mismo cantero)
    if (side === 1) {
      for (const t of core) {
        for (let d = 0; d + CANTERO_PIECE <= t.n - t.s + 1e-6; d += CANTERO_PIECE + m(2)) {
          cantero(-CANTERO_HALF, CANTERO_HALF, t.n - d, t.n - d - CANTERO_PIECE);
        }
      }
    }

    for (const t of outer) {
      const length = t.n - t.s;
      // Jardín lateral: césped, 2 canteros cuadrados y palmeras en tresbolillo
      lawn(X(TREE_STRIP), X(GARDEN), t.n, t.s);
      const canteros = [length / 3, (length * 2) / 3].map((d) => ({ x: X(m(34.5)), z: t.n - d }));
      for (const c of canteros) {
        cantero(c.x - GARDEN_CANTERO / 2, c.x + GARDEN_CANTERO / 2, c.z - GARDEN_CANTERO / 2, c.z + GARDEN_CANTERO / 2);
      }
      const rows = 4;
      for (let r = 0; r < rows; r++) {
        for (const column of [m(28), m(41), m(54)]) {
          const x = X(column + (r % 2) * m(3) + random.range(-m(1), m(1)));
          const z = t.n - ((r + 0.5) / rows) * length + random.range(-m(1.5), m(1.5));
          if (canteros.some((c) => Math.hypot(c.x - x, c.z - z) < m(5))) continue; // no encima de un cantero
          palms.push({ x, y: lawnY, z, angle: random.range(0, Math.PI * 2), scale: random.range(0.85, 1.1) });
        }
      }
      // Fila de árboles de borde
      lawn(X(SIDE_PATH), X(BORDER), t.n, t.s);
      const first = (length - Math.floor(length / TREE_STEP) * TREE_STEP) / 2 + m(1);
      for (let d = first; d < length; d += TREE_STEP) {
        trees.push(planTree(X((SIDE_PATH + BORDER) / 2), lawnY, t.n - d, random, random.range(0.85, 1.15)));
      }
    }
    // Faroles del camino lateral, cada 25 m
    for (let z = north - m(12); z > south + m(5); z -= SIDE_LAMP_STEP) {
      if (Math.abs(z - middle) > CROSS / 2) lamp(X(GARDEN + m(0.5)), z);
    }

    // Plaza de entrada: 2 bancos por lado mirando al parque y 2 faroles
    for (const d of [m(11), m(17)]) bench(X(d), CURB_HEIGHT, north - ENTRY + m(3), 0, 1);
    for (const d of [m(8), m(20)]) lamp(X(d), north - m(2.5));
    // Paseo transversal: 2 bancos y 1 farol por lado
    for (const d of [m(32), m(48)]) bench(X(d), CURB_HEIGHT, middle + CROSS / 2 - m(1.8), 0, -1);
    lamp(X(m(40)), middle + CROSS / 2 - m(1));
    // Mirador: 4 bancos por lado mirando al mar, con los faroles detrás
    for (const d of [m(4), m(9), m(14), m(19)]) bench(X(d), CURB_HEIGHT, south + m(6), 0, -1);
    for (const d of [m(11.5), m(21.5)]) lamp(X(d), south + m(10));
    // Explanada sobre la playa: faroles del lado de la arena
    for (const d of [m(30), m(50), m(70)]) lamp(X(d), beach + m(1.5));
  }

  // Todo el bulevar y la explanada son vereda (los jardines van encima)
  const pavement = box(-halfWidth, halfWidth, north, beach, 0, CURB_HEIGHT, new THREE.Color(0xffffff));
  return { pavement, lawns, trees, palms, benches, lamps, colliders };
}
