import * as THREE from 'three';
import { createRandom } from './random.js';
import { CURB_HEIGHT, m } from './scale.js';
import { benchAngle } from './benches.js';

// Todas las medidas en metros. Todo se apoya sobre la vereda (cordón de 15 cm):
// césped apenas más alto y caminos encima.
const GRASS_Y = CURB_HEIGHT + m(0.06);
const PATH_Y = GRASS_Y + m(0.06);
const PATH_WIDTH = m(5);
export const PLAZA_NAME = 'Plaza Central'; // plaza central, con la fuente
const PLAZA_RADIUS = m(10);
const RING_RADIUS = 0.29; // radio interior del anillo, en proporción al lado del parque
const RING_WIDTH = m(4);
const TREES = 400;
// Árbol de tamaño real: tronco de 2,5 m; copa de ~2,8 m de radio (6 a 9 m de alto
// con la escala de cada uno); pinos de 8 m. Separación mínima entre árboles.
const TREE = { trunk: m(2.5), trunkR: [m(0.25), m(0.35)], crownR: m(2.8), crownY: m(5.2), pineR: m(2.3), pineH: m(7), pineY: m(5) };
// Entre troncos, 8,5 m: entre las copas más grandes (3,5 m de radio) queda al
// menos 1,5 m, así la abeja gigante (2 m) vuela entre ellas. (Eran 5 m: un
// parque tupido, que de arriba se veía como una sola mancha verde.)
const TREE_SPACING = m(8.5);
// Ningún tronco a menos de PATH_CLEAR del borde de los caminos y del anillo: las
// copas (hasta 3,5 m) no los tapan y se ven desde arriba (eran 3 m)
const PATH_CLEAR = m(4.5);
const CROWN_COLOR = 0x4f8f3a;
const PINE_COLOR = 0x2f6b45;

// Anillo de bancos alrededor de la Plaza Central, mirando a la fuente
const CLEARING_RADIUS = m(26); // sin troncos a menos de 26 m de la fuente: la plaza se ve de lejos (eran 20)

// Claros de césped: círculos sin árboles entre los grupos, como en un parque
// real. Se abren de a uno hasta que quedan unos TREES_TARGET árboles.
const TREES_TARGET = 110; // (eran 200)
// Lugares posibles, en cada cuarto del parque (x, z positivos; se copian a los
// 4 cuartos): uno entre la plaza y el anillo, y tres entre el anillo y el borde,
// donde hay árboles. Cada uno se corre hasta 3 m al azar y se abren en orden al azar.
const GLADE_SPOTS = [
  { x: m(21), z: m(21), r: [m(8), m(9.5)] }, // entre la plaza (20 m) y el anillo (43,5 m)
  { x: m(62), z: m(18), r: [m(14), m(18)] },
  { x: m(18), z: m(62), r: [m(14), m(18)] },
  { x: m(60), z: m(60), r: [m(14), m(18)] },
];
const GLADE_JITTER = m(3);
const BENCH_RING = m(11.5); // centro de cada banco, 1,5 m fuera del borde de la plaza
// Ángulos de los bancos en cada cuarto del parque, medidos desde el camino. A 25°
// el banco queda a más de 4 m del eje del camino (el camino mide 5 m).
const BENCH_ANGLES = [25, 45, 65];

// Faroles del parque (los mismos de las calles: lamps.js)
// - Plaza Central: de a pares a los costados de la entrada de cada camino, en el
//   anillo sin árboles, a la distancia de los bancos
// - Anillo: alternando su borde de adentro y el de afuera
// - Caminos en cruz: alternando de lado, sin tocar el anillo
const PLAZA_LAMPS = { radius: m(11.5), angle: 14 }; // grados a cada lado del eje de cada camino
const RING_LAMPS = { count: 12, firstAngle: 15, edge: m(0.6) }; // a 0,6 m del borde del anillo
const PATH_LAMPS = { along: [m(20), m(32), m(56), m(67)], side: m(3) }; // desde el centro; a 3 m del eje
const LAMP_TREE_CLEAR = m(0.6); // ninguna copa encima (radio de la copa más esto)
const LAMP_SHIFT = [0, m(2), -m(2), m(4), -m(4)]; // si hay un árbol encima, se corre a lo largo del camino

export const ringOf = (size) => ({ inner: size * RING_RADIUS, outer: size * RING_RADIUS + RING_WIDTH });
// (para las pruebas)
export const PARK_TREES = { spacing: TREE_SPACING, pathClear: PATH_CLEAR, pathWidth: PATH_WIDTH, clearing: CLEARING_RADIUS, target: TREES_TARGET, maxCrown: TREE.crownR * 1.25 };

const lambert = (color, extra) => new THREE.MeshLambertMaterial({ color, ...extra });

function add(group, geometry, material, y, cast = false) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = y;
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function addFlat(group, geometry, material, y) {
  geometry.rotateX(-Math.PI / 2);
  add(group, geometry, material, y);
}

function createGround(park, size, lawn, pavement) {
  const path = lambert(0xd8c49a);
  add(park, new THREE.BoxGeometry(size, CURB_HEIGHT, size), pavement, CURB_HEIGHT / 2).name = 'vereda del parque';
  add(park, new THREE.BoxGeometry(lawn, GRASS_Y, lawn), lambert(0x6fa04c), GRASS_Y / 2);

  const ring = ringOf(size);
  addFlat(park, new THREE.PlaneGeometry(lawn, PATH_WIDTH), path, PATH_Y);
  addFlat(park, new THREE.PlaneGeometry(PATH_WIDTH, lawn), path, PATH_Y);
  addFlat(park, new THREE.RingGeometry(ring.inner, ring.outer, 64), path, PATH_Y);
  // Plaza Central
  addFlat(park, new THREE.CircleGeometry(PLAZA_RADIUS, 40), lambert(0xc9bda6), PATH_Y + 0.05);
}

function createFountain(park) {
  const stone = lambert(0xe0dacd, { side: THREE.DoubleSide });
  const water = lambert(0x4fb3d9);
  const jet = lambert(0xd8f2ff, { transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false });
  // Perfiles en metros: [radio, altura]
  const lathe = (points) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(m(r), m(y))), 24);
  const base = PATH_Y + m(0.05);

  // Perfil girado: pileta de 7,6 m de diámetro, columna y plato superior en una sola malla
  add(park, lathe([
    [3.8, 0], [3.8, 0.9], [3.3, 0.9], [3.3, 0.2], [0.5, 0.2],
    [0.35, 1.9], [1.5, 2.4], [1.5, 2.55], [0.3, 2.1],
  ]), stone, base, true);
  addFlat(park, new THREE.CircleGeometry(m(3.35), 24), water, base + m(0.65));
  addFlat(park, new THREE.CircleGeometry(m(1.42), 24), water, base + m(2.45));

  // Agua: chorro central y cortina que cae del plato
  add(park, new THREE.ConeGeometry(m(0.28), m(2), 8, 1, true), jet, base + m(3.4));
  add(park, lathe([[1.5, 2.52], [1.85, 2.3], [2.1, 1.7], [2.25, 0.65]]), jet, base);
}

// Qué se pisa en el parque, en (x, z) desde su centro: 'cesped' o 'dura' (vereda
// de alrededor, caminos en cruz, anillo y Plaza Central). size: lado del parque.
export function parkSurface(x, z, size, sidewalkWidth) {
  const lawn = size / 2 - sidewalkWidth;
  if (Math.abs(x) > lawn || Math.abs(z) > lawn) return 'dura';
  if (Math.min(Math.abs(x), Math.abs(z)) < PATH_WIDTH / 2) return 'dura';
  const r = Math.hypot(x, z);
  const ring = ringOf(size);
  if (r < PLAZA_RADIUS || (r >= ring.inner && r <= ring.outer)) return 'dura';
  return 'cesped';
}

// Altura del piso en el parque, en (x, z) desde su centro: vereda de alrededor,
// césped, caminos y plaza. Para la abeja chiquita (ojos a 10 cm) los centímetros
// entre uno y otro importan. La fuente no cuenta: no tiene colisión.
export function parkFloor(x, z, size, sidewalkWidth) {
  const lawn = size / 2 - sidewalkWidth;
  if (Math.abs(x) > lawn || Math.abs(z) > lawn) return CURB_HEIGHT;
  if (Math.hypot(x, z) < PLAZA_RADIUS) return PATH_Y + 0.05;
  return parkSurface(x, z, size, sidewalkWidth) === 'dura' ? PATH_Y : GRASS_Y;
}

// Color de la copa de un árbol, apenas distinto en cada uno
const treeTint = (pine, rand) => new THREE.Color(pine ? PINE_COLOR : CROWN_COLOR)
  .offsetHSL(rand(-0.03, 0.03), 0, rand(-0.05, 0.05));

// Un árbol fuera del parque (por ejemplo, en un pulmón de manzana), con el
// generador de quien lo pide. y: altura del piso. scale: tamaño (1 = 6 a 9 m).
export function planTree(x, y, z, random, scale) {
  const pine = random.chance(0.25);
  return { x, y, z, scale, angle: random.range(0, Math.PI * 2), pine, tint: treeTint(pine, random.range) };
}

// Dónde van los árboles del parque (sin dibujarlos; se prueba en Node:
// tests/park.test.js). size: lado del parque con su vereda; lawn: lado del
// césped. Devuelve { trees: [{ x, y, z, scale, angle, pine, tint }], glades }.
export function planParkTrees(size, lawn, cleared = () => false, clearTrees = () => false) {
  const random = createRandom('park');
  const rand = random.range;
  const limit = lawn / 2 - m(3);
  const ring = ringOf(size);
  const spots = [];
  // Se prueban lugares al azar y se descartan caminos, plaza y vecinos cercanos
  for (let tries = 0; spots.length < TREES && tries < 30000; tries++) {
    const x = rand(-limit, limit);
    const z = rand(-limit, limit);
    const r = Math.hypot(x, z);
    const onPath = Math.min(Math.abs(x), Math.abs(z)) < PATH_WIDTH / 2 + PATH_CLEAR
      || r < PLAZA_RADIUS + m(4)
      || (r > ring.inner - PATH_CLEAR && r < ring.outer + PATH_CLEAR);
    if (onPath || spots.some((s) => Math.hypot(s.x - x, s.z - z) < TREE_SPACING)) continue;
    spots.push({ x, z, scale: rand(0.85, 1.25), angle: rand(0, Math.PI * 2), pine: random.chance(0.35) });
  }
  // Colores en el mismo orden de siempre (copas redondas y después pinos), y
  // recién después se despeja el anillo de los bancos: los demás árboles quedan
  // iguales, con su lugar y su color.
  for (const s of spots.filter((t) => !t.pine)) s.tint = treeTint(false, rand);
  for (const s of spots.filter((t) => t.pine)) s.tint = treeTint(true, rand);
  let parkTrees = spots
    .filter((s) => Math.hypot(s.x, s.z) >= CLEARING_RADIUS)
    .map((s) => ({ ...s, y: GRASS_Y }));
  // Claros con su propio generador: cambiar los claros no mueve los árboles
  const gladeRandom = createRandom('park:glades');
  const candidates = [[1, 1], [-1, 1], [1, -1], [-1, -1]]
    .flatMap(([sx, sz]) => GLADE_SPOTS.map((c) => ({ ...c, x: sx * c.x, z: sz * c.z })))
    .map((c) => ({
      x: c.x + gladeRandom.range(-GLADE_JITTER, GLADE_JITTER),
      z: c.z + gladeRandom.range(-GLADE_JITTER, GLADE_JITTER),
      r: gladeRandom.range(...c.r),
      order: gladeRandom.next(),
    }))
    .sort((a, b) => a.order - b.order);
  const glades = [];
  for (const { x, z, r } of candidates) {
    if (parkTrees.length <= TREES_TARGET) break;
    glades.push({ x, z, r });
    parkTrees = parkTrees.filter((s) => Math.hypot(s.x - x, s.z - z) >= r);
  }
  parkTrees = parkTrees.filter((s) => !cleared(s.x, s.z) && !clearTrees(s.x, s.z));
  return { trees: parkTrees, glades };
}

function createTrees(park, size, lawn, extraTrees, cleared = () => false, clearTrees = () => false) {
  const { trees: parkTrees, glades } = planParkTrees(size, lawn, cleared, clearTrees);
  const trees = parkTrees.concat(extraTrees);

  const instanced = (geometry, material, list, tinted) => {
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    const dummy = new THREE.Object3D();
    list.forEach((t, i) => {
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.y = t.angle;
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (tinted) mesh.setColorAt(i, t.tint);
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    park.add(mesh);
  };

  const leaves = () => lambert(0xffffff, { flatShading: true });
  instanced(new THREE.CylinderGeometry(TREE.trunkR[0], TREE.trunkR[1], TREE.trunk, 6).translate(0, TREE.trunk / 2, 0), lambert(0x76523a), trees);
  instanced(new THREE.IcosahedronGeometry(TREE.crownR, 1).translate(0, TREE.crownY, 0), leaves(), trees.filter((s) => !s.pine), true);
  instanced(new THREE.ConeGeometry(TREE.pineR, TREE.pineH, 7).translate(0, TREE.pineY, 0), leaves(), trees.filter((s) => s.pine), true);
  return { count: parkTrees.length, glades, trees: parkTrees };
}

// Faroles del parque: [{ x, y, z, poolY }]. y = el césped (al borde de los
// caminos); poolY = altura del círculo de luz, por encima de caminos y plaza.
function parkLamps(size, trees, benches) {
  const lamps = [];
  const crownOf = (t) => (t.pine ? TREE.pineR : TREE.crownR) * t.scale + LAMP_TREE_CLEAR;
  const free = (x, z) => trees.every((t) => Math.hypot(t.x - x, t.z - z) > crownOf(t))
    && benches.every((b) => Math.hypot(b.x - x, b.z - z) > m(1.6));
  // Prueba el lugar ideal y, si tiene un árbol encima, lo corre en la dirección (dx, dz)
  const place = (x, z, dx, dz) => {
    for (const s of LAMP_SHIFT) {
      const px = x + dx * s;
      const pz = z + dz * s;
      if (free(px, pz)) {
        lamps.push({ x: px, y: GRASS_Y, z: pz, poolY: PATH_Y + m(0.08) });
        return;
      }
    }
  };
  for (let q = 0; q < 4; q++) {
    const axis = (q * Math.PI) / 2;
    // Plaza Central: a los dos costados de la entrada de cada camino
    for (const sign of [-1, 1]) {
      const a = axis + (sign * PLAZA_LAMPS.angle * Math.PI) / 180;
      place(Math.cos(a) * PLAZA_LAMPS.radius, Math.sin(a) * PLAZA_LAMPS.radius, 0, 0);
    }
    // Caminos en cruz: a lo largo del eje, alternando de lado
    const ax = Math.cos(axis);
    const az = Math.sin(axis);
    PATH_LAMPS.along.forEach((d, i) => {
      const side = (i + q) % 2 ? 1 : -1;
      place(ax * d - az * side * PATH_LAMPS.side, az * d + ax * side * PATH_LAMPS.side, ax, az);
    });
  }
  // Anillo: a los bordes de adentro y de afuera, alternando
  const ring = ringOf(size);
  for (let k = 0; k < RING_LAMPS.count; k++) {
    const a = ((RING_LAMPS.firstAngle + (k * 360) / RING_LAMPS.count) * Math.PI) / 180;
    const r = k % 2 ? ring.outer + RING_LAMPS.edge : ring.inner - RING_LAMPS.edge;
    place(Math.cos(a) * r, Math.sin(a) * r, -Math.sin(a), Math.cos(a));
  }
  return lamps;
}

// Bancos de la Plaza Central: en el anillo despejado, mirando a la fuente. Tres por
// cuarto, entre los caminos. El del cuarto +X +Z a 45° (donde estaba la placa de
// Ciudad Prompt) es el de la Primaverina del capítulo 1, que asoma por su costado
// (places.js).
function plazaBenches() {
  const benches = [];
  for (let quarter = 0; quarter < 4; quarter++) {
    for (const degrees of BENCH_ANGLES) {
      const a = ((quarter * 90 + degrees) * Math.PI) / 180;
      const x = Math.cos(a) * BENCH_RING;
      const z = Math.sin(a) * BENCH_RING;
      benches.push({ x, y: GRASS_Y, z, angle: benchAngle(-x, -z) });
    }
  }
  return benches;
}

// size: lado del parque con su vereda. pavement: material de baldosas de la ciudad.
// extraTrees: árboles de otros lugares (pulmones de manzana, ver planTree), que se
// dibujan con los del parque, sin llamadas de dibujo de más.
// Devuelve el grupo, los bancos de la plaza ({ x, y, z, angle }), que city.js
// dibuja junto con los demás bancos de la ciudad, cuántos árboles quedaron en el
// parque (y dónde: treeSpots), los claros de césped ({ x, z, r }) y los faroles
// del parque ({ x, y, z, poolY }).
// cleared(x, z): lugares sin árboles ni faroles (el templo del capítulo 2). Se
// sacan después de ubicarlos: los demás quedan iguales.
// clearTrees(x, z): lugares sin árboles (los faroles quedan): capítulo 4, alrededor
// de la fuente, donde caminan los escarabajos gigantes de la plaza.
export function createPark(size, { sidewalkWidth, pavement, extraTrees = [], cleared = () => false, clearTrees = () => false }) {
  const park = new THREE.Group();
  const lawn = size - sidewalkWidth * 2;
  createGround(park, size, lawn, pavement);
  createFountain(park);
  const { count, glades, trees } = createTrees(park, size, lawn, extraTrees, cleared, clearTrees);
  const benches = plazaBenches();
  const lamps = parkLamps(size, trees, benches).filter((l) => !cleared(l.x, l.z));
  return { group: park, benches, trees: count, treeSpots: trees, glades, lamps };
}
