import * as THREE from 'three';
import { createPark, planTree, parkSurface, parkFloor } from './park.js';
import { createRandom } from './random.js';
import { planBuilding, createBuildingMeshes, mergeTower, raiseBuilding } from './buildings.js';
import { createPavementMaterial, TILE_SIZE } from './pavement.js';
import { CURB_HEIGHT, SAND_HEIGHT, m } from './scale.js'; // CURB_HEIGHT: altura de la vereda sobre la calle (15 cm)
import { createBenches, benchAngle } from './benches.js';
import { planBoulevard } from './boulevard.js';
import { createLamps, createLampLights, planStreetLamps, lampCollider } from './lamps.js';
import { createBalustrade } from './balustrade.js';
import { createGrass } from './grass.js';

// Trazado en metros reales (1 unidad = 1 m). Referencia: el Nivel 11 de los
// Backrooms (calles cada 64 m, calzada de 12, vereda de 3,5).
export const BLOCKS = 6; // manzanas por lado
const PARK_BLOCKS = 2; // manzanas por lado que ocupa el parque central (par)
export const STREET = m(10); // calzada: 2 carriles de 3,5 m y una banda de 1,5 m junto a cada cordón
export const LANE = m(3.5); // ancho de un carril; los autos van por el centro de su carril
export const SIDEWALK_WIDTH = m(4); // vereda, del cordón a la línea de edificación
const BLOCK_SIZE = m(70); // manzana, de cordón a cordón
export const STEP = BLOCK_SIZE + STREET; // distancia entre ejes de calles (80 m)
const PARK_SIZE = PARK_BLOCKS * STEP - STREET; // 150 m

// Lotes alrededor de cada manzana, con edificios pegados entre sí
const LOT_DEPTH = m(20); // fondo del lote
const LOT_FRONT = [m(8), m(12)]; // frente de cada lote
const BUILDING_DEPTH_MIN = m(14); // el edificio ocupa de 14 a 20 m del fondo; el resto es patio
const BUILDING_LINE = BLOCK_SIZE / 2 - SIDEWALK_WIDTH; // de centro de manzana a línea de edificación (31 m)

// Pulmón de manzana: césped 3 cm sobre la vereda. Empieza 0,5 m adentro de la
// línea de edificación (y de los costados de cada pasaje), así su borde queda
// escondido debajo de los edificios y no asoma al pie de las fachadas.
const LAWN_HEIGHT = m(0.03);
const LAWN_INSET = m(0.5);

// Pasajes: en algunas manzanas queda un hueco entre dos edificios para entrar al
// pulmón. Es vereda con baldosas (la caja de vereda cubre toda la manzana: solo
// se saca el césped). Se decide con el generador de la manzana, después de
// planificarla, así las manzanas sin pasaje no cambian.
const PASSAGE_CHANCE = 0.35;
const PASSAGE_WIDTH = [m(3), m(6)]; // de a medio metro (múltiplos de la baldosa)
const PASSAGE_MIN_SIDE = m(16); // en las filas largas, al menos 16 m de edificios a cada lado
// Lo que se suma al pulmón de una manzana con pasaje
const YARD_TREE = m(7); // árboles cerca de las 4 esquinas del pulmón (a 7 m del centro en X y en Z)
const YARD_TREE_SCALE = [0.8, 1]; // de 5 a 7 m de alto, para que las copas no toquen los fondos
const YARD_BENCH = m(4); // bancos a 4 m del centro, mirando hacia el centro

// Alturas máximas permitidas: más altas hacia el centro, bajas junto al parque
const HEIGHT_EDGE = m(9); // en el borde de la ciudad
const HEIGHT_CENTER = m(70); // lo que se suma hacia el centro
const HEIGHT_NEAR_PARK = m(12); // manzanas del lado del sol del parque
// Torre de la Reina Avispa: estos dos edificios vecinos se unen en uno de 20
// pisos (60 m). Las demás llegan a 45 m. Desde el 30 de noviembre (pedido de la
// autora), cerca de la playa: los dos del medio de la manzana al oeste del
// bulevar, frente a la costanera (antes, B-1-3-2 y B-1-3-3, al oeste del
// parque). No tapa el cartel de ERA (x = −40), la alcantarilla (x = 30) ni el
// atasco (al norte del parque), y su sombra cae hacia el oeste.
export const QUEEN_TOWER = { ids: ['B-1-0-2', 'B-1-0-3'], floors: 20 };

// Pintura de la calle, en medidas reales
const DASH = m(3); // largo de cada trazo de la línea del medio
const DASH_PERIOD = m(8); // de un trazo al siguiente (3 m de trazo, 5 de espacio)
const DASH_WIDTH = m(0.12);
const CROSSWALK_WIDTH = m(3); // senda: largo a lo largo de la calle
const CROSSWALK_GAP = m(1); // separación entre el cruce y la senda
const ZEBRA_BAR = m(0.5); // ancho de cada raya
const ZEBRA_SPACE = m(0.5); // espacio entre rayas
const ZEBRA_MARGIN = m(0.5); // distancia de la primera y la última raya al cordón
const DASH_COLOR = new THREE.Color(0xe8dfb0);
const ZEBRA_COLOR = new THREE.Color(0xf2f1ec);
const LAWN_COLOR = new THREE.Color(0x6fa04c);

export const inPark = (x, z) => Math.max(Math.abs(x), Math.abs(z)) < PARK_SIZE / 2;

export const CITY_SIZE = BLOCKS * STEP + STREET; // 490 m

// Bulevar peatonal (boulevard.js): las manzanas que hay entre el parque y la
// playa, con las calles de adentro, más la calle de la costa frente a ellas, que
// pasa a ser una explanada peatonal. Mismo ancho que el parque (x de −75 a 75) y
// de la calle al sur del parque (z = −85) hasta la arena (z = −245). Sus edificios
// se siguen planificando, para no cambiar el azar de los demás, pero no se construyen.
const BOULEVARD = { halfWidth: PARK_SIZE / 2, north: -PARK_SIZE / 2 - STREET, south: -CITY_SIZE / 2 + STREET, beach: -CITY_SIZE / 2 };
export const inBoulevard = (x, z) => Math.abs(x) < BOULEVARD.halfWidth && z < BOULEVARD.north && z > BOULEVARD.beach;
// Lugares sin calles ni autos
export const isClosed = (x, z) => inPark(x, z) || inBoulevard(x, z);
const AXIS_CROSSWALK = m(6); // senda en el eje, del camino del parque al bulevar

// Costanera: vereda del lado de la playa, entre la calle de la costa y la arena,
// de punta a punta de la ciudad. Es la misma vereda de baldosas y cordón de
// 15 cm, y se une sin cortes con la explanada del bulevar. El espacio sale de
// la arena: la orilla del mar no se movió.
export const COAST = -CITY_SIZE / 2; // cordón de la costanera, del lado de la calle (z = −245)
export const COSTANERA_WIDTH = m(4);
export const SAND_EDGE = COAST - COSTANERA_WIDTH; // donde empieza la arena (z = −249)
// Arena de la costanera a la orilla (eran 50 m: la costanera se llevó 4)
export const SAND_WIDTH = m(46);
// Línea media de la orilla (z = −295). El agua va y viene con las olas, pero
// para los pasos se usa esta línea fija: de acá hacia el mar se pisa agua.
export const SHORE = SAND_EDGE - SAND_WIDTH;
// Bajadas a la playa: rampas de 4 m de largo hacia la arena (pendiente del 9 %),
// cada 40 m. La del eje del bulevar es más ancha.
const RAMP = { length: m(4), width: m(3), thickness: m(0.4), step: m(40) };
const AXIS_RAMP_WIDTH = m(8);
const RAMP_FOOT = SAND_HEIGHT + m(0.02); // el pie de la rampa queda 2 cm sobre la arena (sin parpadeo)
// Rampas: { x, width, z0 (arriba, en la costanera), z1 (pie, en la arena) }
export const RAMPS = Array.from({ length: Math.floor(CITY_SIZE / 2 / RAMP.step) * 2 + 1 }, (_, k) => {
  const x = (k - Math.floor(CITY_SIZE / 2 / RAMP.step)) * RAMP.step;
  return { x, width: x === 0 ? AXIS_RAMP_WIDTH : RAMP.width, z0: SAND_EDGE, z1: SAND_EDGE - RAMP.length };
});

// Centro de la manzana (i, j)
const blockCenter = (i) => (i - (BLOCKS - 1) / 2) * STEP;

// Altura del piso en (x, z): vereda (manzanas, parque, bulevar y costanera),
// calle, rampa o arena. La usa la abeja como piso mínimo.
export function floorAt(x, z) {
  if (z <= COAST) {
    // Costanera; a sus costados, fuera de la ciudad, sigue la arena
    if (z > SAND_EDGE) return Math.abs(x) <= CITY_SIZE / 2 ? CURB_HEIGHT : SAND_HEIGHT;
    const ramp = RAMPS.find((r) => Math.abs(x - r.x) <= r.width / 2 && z >= r.z1);
    if (ramp) return RAMP_FOOT + ((CURB_HEIGHT - RAMP_FOOT) * (z - ramp.z1)) / (ramp.z0 - ramp.z1);
    return SAND_HEIGHT;
  }
  if (inPark(x, z)) return parkFloor(x, z, PARK_SIZE, SIDEWALK_WIDTH); // césped, caminos y plaza
  if (isClosed(x, z)) return CURB_HEIGHT;
  const i = Math.round(x / STEP + (BLOCKS - 1) / 2);
  const j = Math.round(z / STEP + (BLOCKS - 1) / 2);
  if (i < 0 || j < 0 || i >= BLOCKS || j >= BLOCKS) return 0;
  const half = BLOCK_SIZE / 2;
  return Math.abs(x - blockCenter(i)) <= half && Math.abs(z - blockCenter(j)) <= half ? CURB_HEIGHT : 0;
}

// Pintura sobre el asfalto: planos sin altura. polygonOffset los dibuja apenas
// por delante del asfalto, así no parpadean (z-fighting) aunque estén pegados.
// marks: [{ x, z, w, d, color }]: línea punteada y sendas en una sola llamada.
function createMarkings(marks) {
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const material = new THREE.MeshLambertMaterial({
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, marks.length);
  const matrix = new THREE.Matrix4();
  marks.forEach((k, i) => {
    mesh.setMatrixAt(i, matrix.makeScale(k.w, 1, k.d).setPosition(k.x, m(0.002), k.z));
    mesh.setColorAt(i, k.color);
  });
  mesh.receiveShadow = true;
  mesh.name = 'pintura de la calle';
  return mesh;
}

const COLORS = [0xd9c7ae, 0xb9725a, 0x8c9bab, 0xe3ded3, 0x6f8793, 0xc99a5b, 0xa3a89a, 0x7c6a75];

// Id fijo de un edificio: manzana en X, manzana en Z (0 a BLOCKS-1) y lote dentro
// de la manzana (ver blockLots: primero la fila −z, después +z, −x y +x)
export const buildingId = (i, j, lot) => `B-${i}-${j}-${lot}`;

// Muchas cajas en una sola llamada de dibujo.
// boxes: [{ x, y, z, w, h, d, color, tilt? }], con y = base de la caja. tilt:
// inclinación alrededor de X (las rampas); la caja gira desde el medio de su base.
function createBoxes(boxes, material = new THREE.MeshLambertMaterial()) {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  geometry.translate(0, 0.5, 0);
  const mesh = new THREE.InstancedMesh(geometry, material, boxes.length);
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const size = new THREE.Vector3();
  const xAxis = new THREE.Vector3(1, 0, 0);
  boxes.forEach((b, i) => {
    if (b.tilt) matrix.compose(position.set(b.x, b.y, b.z), turn.setFromAxisAngle(xAxis, b.tilt), size.set(b.w, b.h, b.d));
    else matrix.makeScale(b.w, b.h, b.d).setPosition(b.x, b.y, b.z);
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, b.color);
  });
  mesh.receiveShadow = true;
  return mesh;
}

function createRoads() {
  const city = new THREE.Group();

  const asphalt = new THREE.Mesh(
    new THREE.PlaneGeometry(CITY_SIZE, CITY_SIZE),
    new THREE.MeshLambertMaterial({ color: 0x45484d }),
  );
  asphalt.rotation.x = -Math.PI / 2;
  asphalt.receiveShadow = true;
  asphalt.name = 'asfalto';
  city.add(asphalt);

  // Línea del medio punteada: entre las sendas de cada cuadra, sin pisarlas
  const marks = [];
  const dashReach = BLOCK_SIZE / 2 - CROSSWALK_GAP - CROSSWALK_WIDTH - m(1); // hasta dónde llega el punteado
  const DASHES = Math.floor((dashReach * 2 - DASH) / DASH_PERIOD) + 1;
  for (let s = 0; s <= BLOCKS; s++) {
    const across = (s - BLOCKS / 2) * STEP;
    for (let b = 0; b < BLOCKS; b++) {
      const center = blockCenter(b);
      for (let k = 0; k < DASHES; k++) {
        const along = center + (k - (DASHES - 1) / 2) * DASH_PERIOD;
        // Calle a lo largo de Z (x = across) y calle a lo largo de X (z = across)
        if (!isClosed(across, along)) marks.push({ x: across, z: along, w: DASH_WIDTH, d: DASH, color: DASH_COLOR });
        if (!isClosed(along, across)) marks.push({ x: along, z: across, w: DASH, d: DASH_WIDTH, color: DASH_COLOR });
      }
    }
  }
  marks.push(...createCrosswalks());
  city.add(createMarkings(marks));
  return city;
}

// Cebra en cada brazo de cada cruce: rayas paralelas a la calle, de cordón a
// cordón, justo antes del cruce. No hay senda donde la calle no sigue (borde de
// la ciudad, parque o bulevar), ni donde el cruce quedó como una calle derecha
// (solo dos brazos enfrentados: al sur del parque, frente al bulevar). Ahí va en
// cambio una senda en el eje, del camino del parque al bulevar.
function createCrosswalks() {
  const bars = [];
  const period = ZEBRA_BAR + ZEBRA_SPACE;
  const count = Math.floor((STREET - ZEBRA_MARGIN * 2 + ZEBRA_SPACE) / period);
  const first = -((count - 1) * period) / 2;
  const offset = STREET / 2 + CROSSWALK_GAP + CROSSWALK_WIDTH / 2; // centro de la senda desde el cruce
  // Rayas de una senda centrada en (cx, cz) que cruza una calle a lo largo de X (dx) o de Z
  const zebra = (cx, cz, alongX, width) => {
    for (let k = 0; k < count; k++) {
      const across = first + k * period;
      bars.push(alongX
        ? { x: cx, z: cz + across, w: width, d: ZEBRA_BAR, color: ZEBRA_COLOR }
        : { x: cx + across, z: cz, w: ZEBRA_BAR, d: width, color: ZEBRA_COLOR });
    }
  };
  for (let si = 0; si <= BLOCKS; si++) {
    for (let sj = 0; sj <= BLOCKS; sj++) {
      const x = (si - BLOCKS / 2) * STEP;
      const z = (sj - BLOCKS / 2) * STEP;
      if (isClosed(x, z)) continue;
      const arms = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dz]) => {
        const ni = si + dx;
        const nj = sj + dz;
        return ni >= 0 && nj >= 0 && ni <= BLOCKS && nj <= BLOCKS
          && !isClosed(x + (dx * STEP) / 2, z + (dz * STEP) / 2);
      });
      const straight = arms.length === 2 && arms[0][0] === -arms[1][0] && arms[0][1] === -arms[1][1];
      if (straight) {
        if (x === 0) zebra(x, z, arms[0][0] !== 0, AXIS_CROSSWALK);
        continue;
      }
      for (const [dx, dz] of arms) zebra(x + dx * offset, z + dz * offset, dx !== 0, CROSSWALK_WIDTH);
    }
  }
  return bars;
}

// Frentes al azar entre LOT_FRONT[0] y LOT_FRONT[1] que suman exacto `length`
function splitFronts(length, random) {
  const count = Math.round(length / ((LOT_FRONT[0] + LOT_FRONT[1]) / 2));
  const fronts = [];
  let left = length;
  for (let k = count; k > 1; k--) {
    const lo = Math.max(LOT_FRONT[0], left - LOT_FRONT[1] * (k - 1));
    const hi = Math.min(LOT_FRONT[1], left - LOT_FRONT[0] * (k - 1));
    const front = random.range(lo, hi);
    fronts.push(front);
    left -= front;
  }
  fronts.push(left);
  return fronts;
}

// Largo de cada fila de lotes: las filas −z y +z van de esquina a esquina; las
// −x y +x, entre las esquinas
const rowLength = (side) => (side.endsWith('z') ? BUILDING_LINE * 2 : (BUILDING_LINE - LOT_DEPTH) * 2);

// Frentes de una fila. Sin pasaje: los de siempre. Con pasaje ({ start, width },
// medidos desde el comienzo de la fila): se reparte cada lado por separado.
// Devuelve [{ offset, width }] con offset desde el comienzo de la fila.
function rowFronts(length, random, passage) {
  const place = (fronts, start) => {
    let offset = start;
    return fronts.map((width) => {
      const lot = { offset, width };
      offset += width;
      return lot;
    });
  };
  if (!passage) return place(splitFronts(length, random), 0);
  const after = passage.start + passage.width;
  return [
    ...place(splitFronts(passage.start, random), 0),
    ...place(splitFronts(length - after, random), after),
  ];
}

// Lotes de una manzana, en coordenadas del mundo. Las filas −z y +z van de
// esquina a esquina; las filas −x y +x llenan el hueco entre ellas. Los lotes de
// esquina usan todo el fondo (20 m), así la pared sobre la calle lateral no se corta.
// passage: { side, start, width } o null. Los lotes pegados al pasaje no tienen
// medianera de ese lado: esa cara lleva ventanas.
// Cada lote: { x, z, w, d, front, streetSides, partySides }.
function blockLots(cx, cz, random, passage = null) {
  const lots = [];
  const edge = BUILDING_LINE;
  // Saca de las medianeras la cara que da al pasaje: la de abajo (low) del lote
  // que arranca donde termina el pasaje y la de arriba (high) del que termina donde empieza
  const near = (a, b) => Math.abs(a - b) < 1e-6;
  const open = (sides, lot, low, high) => sides.filter((s) => !(
    (s === low && near(lot.offset, passage.start + passage.width))
    || (s === high && near(lot.offset + lot.width, passage.start))
  ));
  for (const front of ['-z', '+z']) {
    const sz = front === '-z' ? -1 : 1;
    const back = front === '-z' ? '+z' : '-z';
    const cut = passage?.side === front ? passage : null;
    const fronts = rowFronts(edge * 2, random, cut);
    fronts.forEach((lot, k) => {
      const { offset, width } = lot;
      const corner = k === 0 ? '-x' : k === fronts.length - 1 ? '+x' : null;
      const depth = corner ? LOT_DEPTH : random.range(BUILDING_DEPTH_MIN, LOT_DEPTH);
      // La esquina queda pegada al vecino de al lado y, por el fondo, a la fila lateral
      let partySides = corner ? [corner === '-x' ? '+x' : '-x', back] : ['-x', '+x'];
      if (cut) partySides = open(partySides, lot, '-x', '+x');
      lots.push({
        x: cx - edge + offset + width / 2, z: cz + sz * (edge - depth / 2), w: width, d: depth, front,
        streetSides: corner ? [front, corner] : [front],
        partySides,
      });
    });
  }
  for (const front of ['-x', '+x']) {
    const sx = front === '-x' ? -1 : 1;
    const cut = passage?.side === front ? passage : null;
    const fronts = rowFronts((edge - LOT_DEPTH) * 2, random, cut);
    fronts.forEach((lot) => {
      const { offset, width } = lot;
      const depth = random.range(BUILDING_DEPTH_MIN, LOT_DEPTH);
      let partySides = ['-z', '+z'];
      if (cut) partySides = open(partySides, lot, '-z', '+z');
      lots.push({
        x: cx + sx * (edge - depth / 2), z: cz - edge + LOT_DEPTH + offset + width / 2, w: depth, d: width, front,
        streetSides: [front], partySides,
      });
    });
  }
  return lots;
}

// ¿La manzana tiene pasaje? Se llama con el generador de la manzana después de
// planificarla. Devuelve { side, start, width } (en metros, desde el comienzo de
// la fila) o null. Todo cae en múltiplos de la baldosa, así las juntas siguen
// derechas en el pasaje.
function planPassage(random) {
  if (!random.chance(PASSAGE_CHANCE)) return null;
  const side = random.pick(['-z', '+z', '-x', '+x']);
  const snaps = (from, to) => Math.round((to - from) / TILE_SIZE);
  const width = PASSAGE_WIDTH[0] + TILE_SIZE * random.int(snaps(...PASSAGE_WIDTH) + 1);
  const length = rowLength(side);
  // Filas largas: al menos 16 m de cada lado. Filas cortas (entre esquinas): un
  // lote de 8 a 12 m de cada lado.
  const lo = side.endsWith('z') ? PASSAGE_MIN_SIDE : Math.max(LOT_FRONT[0], length - width - LOT_FRONT[1]);
  const hi = side.endsWith('z') ? length - width - PASSAGE_MIN_SIDE : Math.min(LOT_FRONT[1], length - width - LOT_FRONT[0]);
  const first = Math.ceil(lo / TILE_SIZE) * TILE_SIZE;
  const start = first + TILE_SIZE * random.int(Math.floor((hi - first) / TILE_SIZE) + 1);
  return { side, start, width };
}

// Rectángulo del pasaje en el mundo ({ x0, x1, z0, z1 }), de la línea de
// edificación hasta el fondo de los lotes. margin: lo agranda a los costados.
function passageRect(cx, cz, { side, start, width }, margin = 0) {
  const along = side.endsWith('z')
    ? [cx - BUILDING_LINE + start - margin, cx - BUILDING_LINE + start + width + margin]
    : [cz - BUILDING_LINE + LOT_DEPTH + start - margin, cz - BUILDING_LINE + LOT_DEPTH + start + width + margin];
  const sign = side.startsWith('+') ? 1 : -1;
  const c = side.endsWith('z') ? cz : cx;
  const across = [c + sign * BUILDING_LINE, c + sign * (BUILDING_LINE - LOT_DEPTH)].sort((a, b) => a - b);
  return side.endsWith('z')
    ? { x0: along[0], x1: along[1], z0: across[0], z1: across[1] }
    : { x0: across[0], x1: across[1], z0: along[0], z1: along[1] };
}

// a menos b, como lista de rectángulos { x0, x1, z0, z1 }
function subtractRect(a, b) {
  const x0 = Math.max(a.x0, b.x0);
  const x1 = Math.min(a.x1, b.x1);
  const z0 = Math.max(a.z0, b.z0);
  const z1 = Math.min(a.z1, b.z1);
  if (x0 >= x1 || z0 >= z1) return [a];
  return [
    { x0: a.x0, x1: a.x1, z0: a.z0, z1: z0 }, // franja de abajo, de punta a punta
    { x0: a.x0, x1: a.x1, z0: z1, z1: a.z1 }, // franja de arriba
    { x0: a.x0, x1: x0, z0, z1 }, // a la izquierda del hueco
    { x0: x1, x1: a.x1, z0, z1 }, // a la derecha
  ].filter((r) => r.x1 - r.x0 > 1e-6 && r.z1 - r.z0 > 1e-6);
}

// Árboles y bancos del pulmón de una manzana con pasaje, con el generador de la
// manzana. Los bancos miran al centro; no hay banco del lado del pasaje (le
// daría la espalda a quien entra).
function planYard(cx, cz, passage, random) {
  const y = CURB_HEIGHT + LAWN_HEIGHT;
  const trees = [];
  const skipTree = random.int(5); // 0 a 3: falta ese árbol; 4: están los cuatro
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz], k) => {
    if (k === skipTree) return;
    const x = cx + sx * YARD_TREE + random.range(-m(0.8), m(0.8));
    const z = cz + sz * YARD_TREE + random.range(-m(0.8), m(0.8));
    trees.push(planTree(x, y, z, random, random.range(...YARD_TREE_SCALE)));
  });
  const toPassage = { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] }[passage.side];
  const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([nx, nz]) => nx !== toPassage[0] || nz !== toPassage[1]);
  const skipBench = random.int(4); // 0 a 2: falta ese banco; 3: están los tres
  const benches = sides
    .filter((_, k) => k !== skipBench)
    .map(([nx, nz]) => ({ x: cx + nx * YARD_BENCH, y, z: cz + nz * YARD_BENCH, angle: benchAngle(-nx, -nz) }));
  return { trees, benches };
}

// Costanera y rampas, como cajas de vereda (mismo material de baldosas y cordón).
// La costanera baja hasta la arena: del lado de la playa se ve un cordón de 35 cm.
// Cada rampa es una losa inclinada que va del borde de la costanera a la arena.
function costanera(color) {
  const boxes = [{
    x: 0, y: SAND_HEIGHT, z: (COAST + SAND_EDGE) / 2,
    w: CITY_SIZE, h: CURB_HEIGHT - SAND_HEIGHT, d: COSTANERA_WIDTH, color,
  }];
  const rise = CURB_HEIGHT - RAMP_FOOT;
  // Girar alrededor de X un ángulo negativo levanta el lado +z: la rampa sube
  // hacia la costanera
  const angle = Math.atan2(rise, RAMP.length);
  const tilt = -angle;
  const slope = Math.hypot(rise, RAMP.length);
  for (const r of RAMPS) {
    // La caja gira desde el medio de su base: se ubica para que el medio de su
    // cara de arriba quede en el medio de la rampa
    const top = { y: (CURB_HEIGHT + RAMP_FOOT) / 2, z: (r.z0 + r.z1) / 2 };
    boxes.push({
      x: r.x, y: top.y - RAMP.thickness * Math.cos(angle), z: top.z + RAMP.thickness * Math.sin(angle),
      w: r.width, h: RAMP.thickness, d: slope, tilt, color,
    });
  }
  return boxes;
}

// Devuelve el grupo 3D, la lista de edificios (con id, tipo, local y entrada) y
// las cajas de colisión (cuerpos, retiros, columnas de balcones y equipos del techo).
// clear: { x0, x1, z0, z1 } o null: un rectángulo del parque sin árboles,
// faroles ni pasto alto (el templo del capítulo 2)
// plazaClearing: radio alrededor de la fuente sin árboles (capítulo 4: ahí caminan
// los escarabajos gigantes de la plaza), o 0
// stripBalconies(edificios): los ids de los edificios a los que se les sacan los
// balcones (capítulo 4: los que tienen ciempiés en las fachadas, que los
// taparían), o null. Se llama con los edificios ya planificados.
// raise: { id, floors }: ese edificio sube a floors pisos (el arranque del capítulo 4)
export function createCity({ clear = null, plazaClearing = 0, stripBalconies = null, raise = null } = {}) {
  const cleared = (x, z) => Boolean(clear) && x > clear.x0 && x < clear.x1 && z > clear.z0 && z < clear.z1;
  const city = createRoads();
  const sidewalks = [];
  const lawns = [];
  const planned = []; // todos los edificios planificados, también los ocultos
  const white = new THREE.Color(0xffffff); // el color de la vereda lo pone su material
  const passages = []; // { block: [i, j], side, width, x0, x1, z0, z1 }
  const yardTrees = [];
  const benches = [];
  const yardLawns = []; // césped de cada pulmón de manzana (para el pasto alto)

  for (let i = 0; i < BLOCKS; i++) {
    for (let j = 0; j < BLOCKS; j++) {
      const x = blockCenter(i);
      const z = blockCenter(j);
      if (inPark(x, z)) continue;
      // Un generador por manzana: lo que cambie en una no corre el azar de las otras
      const random = createRandom(`block:${i}-${j}`);
      const boulevard = inBoulevard(x, z);
      if (!boulevard) sidewalks.push({ x, y: 0, z, w: BLOCK_SIZE, h: CURB_HEIGHT, d: BLOCK_SIZE, color: white });

      // 1 en el centro, 0 en las esquinas: los más altos quedan en el centro
      const centrality = 1 - Math.hypot(x, z) / (CITY_SIZE * Math.SQRT1_2);
      // Edificios bajos del lado del sol, para no tapar ni oscurecer el parque
      const nearPark = Math.max(x, z) > PARK_SIZE / 2
        && Math.max(x, z) < PARK_SIZE / 2 + STEP * 1.5
        && Math.min(x, z) > -PARK_SIZE / 2;
      const maxHeight = nearPark ? HEIGHT_NEAR_PARK : HEIGHT_EDGE + HEIGHT_CENTER * centrality ** 1.3;

      const planBlock = (passage) => blockLots(x, z, random, passage).map((lot, k) => {
        const color = new THREE.Color(random.pick(COLORS));
        color.offsetHSL(0, 0, random.range(-0.05, 0.05));
        return planBuilding({ id: buildingId(i, j, k), y: CURB_HEIGHT, ...lot, maxHeight, color, random });
      });
      let blockBuildings = planBlock(null);

      // Manzana del bulevar: planificada pero sin construir (gasta el mismo
      // azar de detalles que antes, así las demás manzanas no cambian)
      if (boulevard) {
        for (const b of blockBuildings) b.hidden = true;
        planned.push(...blockBuildings);
        continue;
      }

      // El pasaje se decide recién ahora, con lo que sigue del generador de la
      // manzana: las manzanas sin pasaje quedan exactamente igual que antes
      const passage = planPassage(random);
      if (passage) {
        // Los edificios de antes quedan ocultos, para que los detalles de las
        // demás manzanas (techos, toldos) sigan saliendo iguales. Los nuevos
        // sacan sus detalles del generador de la manzana.
        for (const b of blockBuildings) b.hidden = true;
        planned.push(...blockBuildings);
        blockBuildings = planBlock(passage);
        for (const b of blockBuildings) b.detailRandom = random;
        const yard = planYard(x, z, passage, random);
        yardTrees.push(...yard.trees);
        benches.push(...yard.benches);
        passages.push({ block: [i, j], side: passage.side, width: passage.width, ...passageRect(x, z, passage) });
      }
      // Torre de la Reina Avispa: dos edificios vecinos frente a la costanera se
      // unen en una de 20 pisos (60 m), la más alta de la ciudad (en todos los
      // capítulos; en el 4 es el objetivo)
      const pair = QUEEN_TOWER.ids.map((id) => blockBuildings.findIndex((b) => b.id === id));
      if (pair.every((k) => k >= 0)) {
        const tower = mergeTower(blockBuildings[pair[0]], blockBuildings[pair[1]], QUEEN_TOWER.floors);
        blockBuildings = blockBuildings.map((b, k) => (k === pair[0] ? tower : b)).filter((_, k) => k !== pair[1]);
      }
      if (raise) blockBuildings = blockBuildings.map((b) => (b.id === raise.id ? raiseBuilding(b, raise.floors) : b));
      planned.push(...blockBuildings);

      // Pulmón de manzana: césped en el centro, sin el pasaje. Los edificios
      // tapan los bordes.
      const lawn = BUILDING_LINE - LAWN_INSET;
      let rects = [{ x0: x - lawn, x1: x + lawn, z0: z - lawn, z1: z + lawn }];
      if (passage) rects = subtractRect(rects[0], passageRect(x, z, passage, LAWN_INSET));
      yardLawns.push(rects.map((r) => ({ ...r, y: CURB_HEIGHT + LAWN_HEIGHT })));
      for (const r of rects) {
        lawns.push({
          x: (r.x0 + r.x1) / 2, y: CURB_HEIGHT, z: (r.z0 + r.z1) / 2,
          w: r.x1 - r.x0, h: LAWN_HEIGHT, d: r.z1 - r.z0, color: LAWN_COLOR,
        });
      }
    }
  }

  // Bulevar: su vereda va con las veredas, sus jardines y canteros con los
  // pulmones, sus árboles con los del parque y sus bancos con los demás bancos
  const boulevard = planBoulevard(BOULEVARD);
  sidewalks.push(boulevard.pavement);
  sidewalks.push(...costanera(white));
  lawns.push(...boulevard.lawns);
  yardTrees.push(...boulevard.trees);

  // Número de la puerta, como en una calle real: 100 por cuadra contando desde el
  // borde de la ciudad, pares en las caras +x/+z e impares en las otras
  for (const b of planned) {
    const e = b.entrance;
    const along = (e.side.endsWith('z') ? e.x : e.z) + CITY_SIZE / 2;
    const block = Math.floor(along / STEP);
    const within = Math.floor(((along % STEP) / STEP) * 49) * 2;
    e.number = (block + 1) * 100 + within + (e.side.startsWith('+') ? 0 : 1);
    e.y = CURB_HEIGHT;
  }

  // createBuildingMeshes recorre también los ocultos (para que el azar de los
  // detalles siga igual), pero no los dibuja ni les da colisión
  if (stripBalconies) {
    const strip = stripBalconies(planned.filter((b) => !b.hidden));
    for (const b of planned) if (strip.has(b.id) && !b.hidden) b.balconySides = [];
  }
  const { meshes, colliders, sorter } = createBuildingMeshes(planned);
  const buildings = planned.filter((b) => !b.hidden);
  for (const b of buildings) {
    delete b.hidden;
    delete b.detailRandom;
  }

  const pavement = createPavementMaterial(); // compartido con la vereda del parque
  const sidewalkMesh = createBoxes(sidewalks, pavement);
  sidewalkMesh.name = 'veredas';
  // El césped está 3 cm sobre la vereda; polygonOffset evita que parpadee de lejos
  const lawnMesh = createBoxes(lawns, new THREE.MeshLambertMaterial({
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  lawnMesh.name = 'césped y canteros'; // pulmones de manzana y jardines del bulevar
  // Los árboles de los pulmones y del bulevar van en las mismas mallas que los del parque
  const park = createPark(PARK_SIZE, {
    sidewalkWidth: SIDEWALK_WIDTH, pavement, extraTrees: yardTrees, cleared,
    clearTrees: (x, z) => Math.hypot(x, z) < plazaClearing,
  });
  city.add(sidewalkMesh, lawnMesh, ...meshes, park.group);

  // Pasto alto (grass.js): en el césped del parque, de los jardines del bulevar
  // (sin los canteros, que son más altos) y de los pulmones de manzana
  const grass = createGrass({
    park: {
      half: PARK_SIZE / 2,
      isGrass: (x, z) => parkSurface(x, z, PARK_SIZE, SIDEWALK_WIDTH) === 'cesped' && !cleared(x, z),
      floorAt: (x, z) => parkFloor(x, z, PARK_SIZE, SIDEWALK_WIDTH),
    },
    boulevard: boulevard.lawns.filter((b) => b.h <= LAWN_HEIGHT + 1e-6).map((b) => ({
      x0: b.x - b.w / 2, x1: b.x + b.w / 2, z0: b.z - b.d / 2, z1: b.z + b.d / 2, y: b.y + b.h,
    })),
    yards: yardLawns,
  });
  city.add(grass.mesh);
  benches.unshift(...park.benches); // Plaza Central primero
  benches.push(...boulevard.benches);

  // Todos los bancos de la ciudad en una sola llamada de dibujo, con colisión
  const benchMeshes = createBenches(benches);
  city.add(benchMeshes.mesh);
  colliders.push(...benchMeshes.colliders, ...boulevard.colliders);

  // Balaustrada de la costanera, del lado de la arena, con baranda en las rampas
  const balustrade = createBalustrade({
    halfWidth: CITY_SIZE / 2, edge: SAND_EDGE, coast: COAST, ramps: RAMPS, floorAt,
  });
  city.add(...balustrade.meshes);
  colliders.push(...balustrade.colliders);

  // Faroles del parque (Plaza Central, anillo y caminos en cruz), con colisión
  colliders.push(...park.lamps.map(lampCollider));

  // Faroles en las veredas de todas las calles (al final: así no caen sobre
  // ninguna otra cosa con colisión). Con los del bulevar y el parque, una sola
  // malla, y de noche sus halos y círculos de luz.
  // (sobre la costanera, nunca delante de una rampa: 1,5 m libres a cada lado)
  const rampWays = RAMPS.map((r) => ({ x0: r.x - r.width / 2 - m(1.5), x1: r.x + r.width / 2 + m(1.5), z0: SAND_EDGE, z1: COAST + m(1) }));
  const streetLamps = planStreetLamps({
    buildings, passages, colliders, lamps: [...boulevard.lamps, ...park.lamps], keepClear: rampWays, floorAt, isClosed,
    blocks: BLOCKS, step: STEP, street: STREET, curbHeight: CURB_HEIGHT,
  });
  colliders.push(...streetLamps.map(lampCollider));
  const allLamps = [...boulevard.lamps, ...park.lamps, ...streetLamps];
  const lampLights = createLampLights(allLamps, floorAt);
  city.add(createLamps(allLamps), lampLights.halos, lampLights.pools);

  // Qué se pisa en (x, z): 'agua' (de la línea media de la orilla hacia el mar),
  // 'arena' (playa), 'cesped' (parque, pulmones, jardines del bulevar y el pasto
  // fuera de la ciudad) o 'dura' (veredas, calles, costanera, explanada, rampas,
  // plaza, pasajes y caminos). Usa las mismas cajas de césped que se dibujan, así
  // coincide con lo que se ve.
  const lawnRects = lawns.map((b) => ({ x0: b.x - b.w / 2, x1: b.x + b.w / 2, z0: b.z - b.d / 2, z1: b.z + b.d / 2 }));
  const half = CITY_SIZE / 2;
  function surfaceAt(x, z) {
    if (z <= SHORE) return 'agua';
    if (z <= SAND_EDGE) {
      const onRamp = RAMPS.some((r) => Math.abs(x - r.x) <= r.width / 2 && z >= r.z1);
      return onRamp ? 'dura' : 'arena';
    }
    if (z <= COAST) return Math.abs(x) <= half ? 'dura' : 'arena'; // costanera; a sus costados, arena
    if (Math.abs(x) > half || z > half) return 'cesped'; // pasto fuera de la ciudad
    if (inPark(x, z)) return parkSurface(x, z, PARK_SIZE, SIDEWALK_WIDTH);
    if (lawnRects.some((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1)) return 'cesped';
    return 'dura';
  }

  // update(posición de cámara): reordena los edificios de adelante hacia atrás.
  // palms: palmeras del bulevar, que dibuja beach.js con las de la playa.
  // ramps: bajadas a la playa, que beach.js deja libres de palmeras y sombrillas.
  // soundZones: dónde se oyen los grillos (parque, bulevar y pulmones de manzana)
  // y dónde empieza la arena (el mar)
  const greenZones = [
    { x0: -PARK_SIZE / 2, x1: PARK_SIZE / 2, z0: -PARK_SIZE / 2, z1: PARK_SIZE / 2 },
    { x0: -BOULEVARD.halfWidth, x1: BOULEVARD.halfWidth, z0: BOULEVARD.beach, z1: BOULEVARD.north },
  ];
  const yard = BUILDING_LINE - BUILDING_DEPTH_MIN;
  const yardZones = [];
  for (let i = 0; i < BLOCKS; i++) {
    for (let j = 0; j < BLOCKS; j++) {
      const x = blockCenter(i);
      const z = blockCenter(j);
      if (isClosed(x, z)) continue;
      yardZones.push({ x0: x - yard, x1: x + yard, z0: z - yard, z1: z + yard });
    }
  }

  return {
    surfaceAt,
    soundZones: {
      // Grillos: lo verde y los pulmones de manzana (la parte que nunca ocupan los
      // lotes: 17 m alrededor del centro de cada manzana)
      crickets: [...greenZones, ...yardZones],
      sandEdge: SAND_EDGE,
      shore: SHORE,
    },
    ramps: RAMPS,
    balustrade: balustrade.counts,
    group: city, buildings, colliders, passages, benches,
    trees: { park: park.trees, yards: yardTrees.length - boulevard.trees.length, boulevard: boulevard.trees.length },
    glades: park.glades,
    grass: { tufts: grass.count, triangles: grass.triangles },
    boulevard: { ...BOULEVARD, lamps: boulevard.lamps.length, palms: boulevard.palms.length },
    // lamps: faroles de las calles (los del bulevar están en boulevard);
    // lampLights: halos y círculos de luz, que ambience.js prende de noche
    lamps: streetLamps,
    lampLights,
    parkLamps: park.lamps,
    allLamps, // todos los faroles (para los autos: toman algo de su luz de noche)
    palms: boulevard.palms,
    update: (cameraPosition) => sorter.update(cameraPosition),
  };
}
