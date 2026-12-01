import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BLOCKS, STEP, STREET, LANE, CITY_SIZE, SIDEWALK_WIDTH, isClosed, floorAt } from './city.js';
import { CURB_HEIGHT } from './scale.js';
import { createRandom } from './random.js';
import { lightUniforms } from './ambience.js';
import { POOL_COLOR } from './lamps.js';
import { m } from './scale.js';

// Medidas de un auto mediano real, en metros
const CAR = {
  length: m(4.3), width: m(1.8),
  bodyBottom: m(0.3), bodyTop: m(0.95), // carrocería
  cabinTop: m(1.45), cabinLength: m(2.3), cabinWidth: m(1.6), cabinBack: m(0.25),
  wheelRadius: m(0.33), wheelWidth: m(0.21), rimRadius: m(0.21),
  wheelBase: m(2.6), // distancia entre ejes
};

const CARS = 50;
// Por ahora los autos quedan quietos en su lugar inicial. ?cars en la URL los pone en marcha.
export const CARS_PAUSED = true;
const paused = CARS_PAUSED
  && !(typeof location !== 'undefined' && new URLSearchParams(location.search).has('cars'));
const COLORS = [0xd23b33, 0xf2f0ea, 0x2f6fb5, 0xf0b429, 0x3c4149, 0x3f9b6b, 0xe07a3a, 0xa9b4bf];

const HALF = STREET / 2;
const LANE_OFFSET = LANE / 2; // centro del carril derecho, desde la línea del medio (1,75 m)
const LANE_LENGTH = STEP - STREET; // de cruce a cruce (70 m)
const CAR_HALF = CAR.length / 2;
const GAP = CAR.length + m(1.2); // distancia mínima entre centros de autos (1,2 m entre paragolpes)
const STOP = LANE_LENGTH - CAR_HALF - m(4.5); // dónde frenar: antes de la senda peatonal
const ASK = STOP - m(4); // desde dónde se pide paso
const CLEAR = CAR_HALF + m(0.5); // recorrido para dejar libre la esquina
const ACCEL = m(2.5); // m/s²
const BRAKE = m(7); // m/s²
const TURN_SPEED = m(4); // m/s al doblar (≈ 14 km/h)
const SPEED = [m(8), m(11)]; // velocidad máxima de cada auto, m/s (≈ 30 a 40 km/h)

// Estacionados (sin ?cars): pegados al cordón de la derecha, en la banda de 1,5 m
// junto a la vereda, mirando en el sentido de su mano. Las sendas están entre 6 y
// 9 m de cada cruce, o sea entre 1 y 4 m del comienzo de cada carril (y lo mismo
// al final): el auto entero queda a 5 m o más de cada senda.
const CURB_GAP = m(0.15); // entre la rueda y el cordón
const PARK_OFFSET = HALF - CAR.width / 2 - CURB_GAP; // del eje de la calle al centro del auto (3,95 m)
const CROSSWALK_END = m(4); // la senda termina a 4 m del comienzo del carril
const PARK_CLEARANCE = m(5); // libres antes y después de cada senda
const PARK_FROM = CROSSWALK_END + PARK_CLEARANCE + CAR_HALF; // centro del auto, desde el comienzo del carril (11,15 m)
const PARK_TO = LANE_LENGTH - PARK_FROM; // (58,85 m)
// En los bordes de la ciudad, del lado de afuera no hay cordón (salvo la
// costanera): ahí no se estaciona
const PARK_LIMIT = CITY_SIZE / 2 - STREET / 2;

// De noche, cerca de un farol, los autos (sin luces propias) toman un poco de
// su luz cálida. Sutil: nunca como si tuvieran luces. (Hasta el 1 de diciembre,
// con lluvia, la carrocería mojada también brillaba; la lluvia se quitó.)
const CAR_LAMP_LIGHT = 0.3; // luz cálida que toma de un farol cercano
const CAR_LAMP_REACH = m(7); // hasta dónde llega esa luz desde el pie del farol
const LAMP_CELL = m(20); // grilla para buscar los faroles cercanos

// Luz de los faroles de noche, sobre la carrocería y la cabina (Lambert)
function litCarMaterial(material) {
  const f = (v) => v.toFixed(3);
  const rgb = (hex) => new THREE.Color(hex).toArray().map(f).join(', ');
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uLights: lightUniforms.uLights });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aCarLamp;\nvarying float vCarLamp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCarLamp = aCarLamp;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uLights;
        varying float vCarLamp;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (uLights > 0.001) {
          totalEmissiveRadiance += vec3(${rgb(POOL_COLOR)}) * (0.35 + 0.65 * diffuseColor.rgb) * vCarLamp * ${f(CAR_LAMP_LIGHT)} * uLights;
        }`);
  };
  material.customProgramCacheKey = () => 'car-lit';
  return material;
}

// Cuánta luz de farol le llega a un punto (0 a 1), con una grilla de faroles
function createLampReach(lamps) {
  const grid = new Map();
  const key = (i, j) => `${i},${j}`;
  for (const l of lamps) {
    const k = key(Math.floor(l.x / LAMP_CELL), Math.floor(l.z / LAMP_CELL));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(l);
  }
  return (x, z) => {
    const i0 = Math.floor(x / LAMP_CELL);
    const j0 = Math.floor(z / LAMP_CELL);
    let best = 0;
    for (let i = i0 - 1; i <= i0 + 1; i++) {
      for (let j = j0 - 1; j <= j0 + 1; j++) {
        for (const l of grid.get(key(i, j)) ?? []) {
          const t = 1 - Math.hypot(l.x - x, l.z - z) / CAR_LAMP_REACH;
          if (t > best) best = t;
        }
      }
    }
    return best * best;
  };
}

// Se crea de nuevo en cada createCars(), así el arranque siempre es igual.
// (Los giros en las esquinas también salen de acá, pero dependen de los
// tiempos de cada cuadro, así que el tráfico se va desordenando con los segundos.)
let random = createRandom('cars');

// Red de calles: cada tramo entre esquinas tiene un carril por sentido.
function createLanes() {
  const nodes = new Map();
  const nodeAt = (i, j) => {
    const key = `${i},${j}`;
    if (!nodes.has(key)) nodes.set(key, { out: [], car: null });
    return nodes.get(key);
  };
  const lanes = [];

  for (let i = 0; i <= BLOCKS; i++) {
    for (let j = 0; j <= BLOCKS; j++) {
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const i2 = i + dx;
        const j2 = j + dz;
        if (i2 < 0 || j2 < 0 || i2 > BLOCKS || j2 > BLOCKS) continue;
        const x = (i - BLOCKS / 2) * STEP;
        const z = (j - BLOCKS / 2) * STEP;
        // Sin carriles dentro del parque ni del bulevar: los autos los rodean
        if (isClosed(x + dx * HALF * 1.5, z + dz * HALF * 1.5)
          || isClosed(x + (dx * STEP) / 2, z + (dz * STEP) / 2)) continue;
        const lane = {
          dx, dz,
          x: x + dx * HALF - dz * LANE_OFFSET,
          z: z + dz * HALF + dx * LANE_OFFSET,
          end: nodeAt(i2, j2),
          cars: [], // del primero al último
        };
        nodeAt(i, j).out.push(lane);
        lanes.push(lane);
      }
    }
  }
  return lanes;
}

// Lado del giro: 1 derecha, -1 izquierda, 0 derecho
const turnSide = (a, b) => -a.dz * b.dx + a.dx * b.dz;

function turnLength(side) {
  if (side === 0) return STREET;
  return (Math.PI / 2) * (side > 0 ? HALF - LANE_OFFSET : HALF + LANE_OFFSET);
}

// Posición del auto dentro de un carril (aunque ya lo esté dejando)
const positionIn = (car, lane) => (car.lane === lane ? car.d : car.prevTotal + car.d);

// Pide paso: la esquina debe estar libre y el carril elegido tener lugar.
function requestCrossing(car) {
  const { lane } = car;
  if (lane.end.car) return;
  const options = lane.end.out.filter((o) => {
    if (o.dx === -lane.dx && o.dz === -lane.dz) return false; // sin vuelta en U
    const last = o.cars[o.cars.length - 1];
    return !last || positionIn(last, o) > GAP + CLEAR;
  });
  if (!options.length) return;
  car.next = random.pick(options);
  car.side = turnSide(lane, car.next);
  car.total = LANE_LENGTH + turnLength(car.side);
  lane.end.car = car;
}

function moveCar(car, dt) {
  const { lane } = car;
  const index = lane.cars.indexOf(car);
  if (!car.next && index === 0 && car.d > ASK) requestCrossing(car);

  // Espacio libre: hasta el auto de adelante y, sin paso, hasta la esquina
  let free = Infinity;
  if (index > 0) free = positionIn(lane.cars[index - 1], lane) - GAP - car.d;
  if (!car.next) free = Math.min(free, STOP - car.d);
  free = Math.max(free, 0);

  let target = Math.min(car.maxSpeed, Math.sqrt(2 * ACCEL * free));
  if (car.next && car.side !== 0) target = Math.min(target, TURN_SPEED);
  car.speed = car.speed < target
    ? Math.min(target, car.speed + ACCEL * dt)
    : Math.max(target, car.speed - BRAKE * dt);
  const moved = Math.min(car.speed * dt, free);
  car.d += moved;
  car.roll += moved / CAR.wheelRadius; // giro de las ruedas

  if (car.next && car.d >= car.total) {
    car.d -= car.total;
    car.prev = lane;
    car.prevTotal = car.total;
    car.lane = car.next;
    car.lane.cars.push(car);
    car.next = null;
  }
  if (car.prev && car.d > CLEAR) {
    car.prev.cars.shift();
    car.prev.end.car = null;
    car.prev = null;
  }
}

// Lugares de estacionamiento: un auto por carril, en carriles al azar con cordón
// a la derecha, en algún punto del tramo libre. Usa su propio generador, así el
// tráfico de ?cars sigue saliendo igual. Devuelve las matrices de los autos.
function parkingSpots(lanes, count) {
  const rand = createRandom('cars:parked');
  const spot = (lane, d) => {
    const side = PARK_OFFSET - LANE_OFFSET; // del centro del carril hacia el cordón (a la derecha)
    return { x: lane.x + lane.dx * d - lane.dz * side, z: lane.z + lane.dz * d + lane.dx * side, hx: lane.dx, hz: lane.dz };
  };
  const curbed = lanes.filter((lane) => {
    const s = spot(lane, LANE_LENGTH / 2);
    return Math.abs(s.x) < PARK_LIMIT && s.z < PARK_LIMIT; // hacia z = −245 está la costanera
  });
  for (let i = curbed.length - 1; i > 0; i--) {
    const j = rand.int(i + 1);
    [curbed[i], curbed[j]] = [curbed[j], curbed[i]];
  }
  return curbed.slice(0, count).map((lane) => spot(lane, rand.range(PARK_FROM, PARK_TO)));
}

// --- Era: autos abandonados (sin ?cars) -----------------------------------------
// Además de los estacionados, que quedan algo torcidos:
// - Embotellamiento en la calle norte-sur del eje (x = 0), al norte del parque,
//   hasta el borde de la ciudad: autos mirando hacia afuera (+z), tierra adentro,
//   como una evacuación trabada. Desordenado: girados en ángulos distintos,
//   algunos chocados con el de adelante y algunos montados sobre la vereda. En el
//   cruce de z = 160, dos autos de la calle transversal quedaron atravesados.
// - Algunos estacionados quedaron cruzados en la calle, otros subidos a la vereda,
//   y algunos chocados de a dos.
// - Un auto volcado (con las ruedas para arriba) en la Plaza Central, en el cuarto
//   −X −Z, lejos del banco de la Primaverina (+X +Z) y del camino del bulevar.
// Ninguno tapa una entrada ni queda pegado a un farol o a una pared (ver allowed).
// Todos tienen colisión. Cada lugar: { x, y, z, yaw, roll, color } (yaw: hacia
// dónde mira, 0 = +z; roll: giro alrededor de su largo, π = volcado).
//
// Camión volcado de costado en la calle este-oeste del borde norte (z = 240),
// justo en el cruce con la calle del embotellamiento y acostado a lo largo de
// ella: iba por esa calle, volcó y tapó la salida. Corrido 1 m hacia el este,
// como si hubiera patinado. La panza y las ruedas miran a la fila (al sur).
// Medidas de un camión con caja de 12 m.
export const TRUCK = {
  length: m(12), width: m(2.5), height: m(3.9),
  cabLength: m(2.6), cabHeight: m(3.4), chassis: m(1), wheelRadius: m(0.55), wheelWidth: m(0.4),
  x: m(1), z: m(240), // centro: la calzada de esa calle va de z = 235 a 245
};
// Acostado, ocupa en z el alto del camión y en y su ancho
const TRUCK_SOUTH = TRUCK.z - TRUCK.height / 2;

const JAM = {
  lanes: [m(-3), 0, m(3)], // centro de cada fila (antes de desordenarlas)
  z: [m(88), TRUCK_SOUTH - m(0.4)], // del cruce del parque hasta el camión
  cross: { z: m(160), half: m(6) }, // cruce del medio: sin filas, con dos autos atravesados
  gap: [m(0.4), m(2.2)], // entre paragolpes
  shift: m(0.7), // cuánto se corre cada auto de su fila
  yaw: { calm: 0.18, wild: [0.3, 0.65], wildChance: 0.3 }, // giro: casi todos un poco, algunos mucho
  crash: { chance: 0.15, overlap: [m(0.1), m(0.35)] }, // chocado con el de adelante: se le mete en la cola
  curb: { chance: 0.3, onto: [m(-0.2), m(2.4)] }, // filas de los costados: cuánto pasó el cordón (más que su ancho: entero en la vereda)
};
// Lo que los autos respetan: la línea de edificación (paredes), las entradas y los faroles
const CLEAR_WALL = m(1.2);
const CLEAR_ENTRANCE = m(2.5);
const CLEAR_LAMP = m(0.4);
const CURB_X = STREET / 2; // cordón de la calle del eje (x = ±5)
const MESSY = { crossed: 0.2, curb: 0.2, crashes: 4 }; // fracción de los estacionados y choques
const CROSSED = { yaw: [0.6, 1.3], toward: [m(1.5), m(2.5)] }; // giro y cuánto se metió en la calle
const UP_CURB = m(1); // cuánto se subió a la vereda
const PLAZA_WRECK = { r: m(17), angle: (225 * Math.PI) / 180, yaw: 0.3 }; // radio, ángulo y giro extra
const COLLIDER_PARTS = 3; // cajas por auto torcido (a lo largo), para que la colisión siga su forma

const yawOf = (hx, hz) => Math.atan2(hx, hz);

// Esquinas de un auto en el piso (rectángulo girado), para ver si se pisan
function corners(p) {
  const s = Math.sin(p.yaw);
  const c = Math.cos(p.yaw);
  const l = p.halfLength ?? CAR_HALF; // (otro tamaño: el camión)
  const w = p.halfWidth ?? CAR.width / 2;
  // adelante = (s, c); costado = (c, −s)
  return [[l, w], [l, -w], [-l, -w], [-l, w]].map(([a, b]) => [p.x + s * a + c * b, p.z + c * a - s * b]);
}

// ¿Se pisan dos autos? (ejes separadores, con un margen)
export function carsOverlap(a, b, margin = m(0.05)) {
  const ca = corners(a);
  const cb = corners(b);
  for (const p of [a, b]) {
    for (const [ax, az] of [[Math.sin(p.yaw), Math.cos(p.yaw)], [Math.cos(p.yaw), -Math.sin(p.yaw)]]) {
      const project = (pts) => pts.map(([x, z]) => x * ax + z * az);
      const pa = project(ca);
      const pb = project(cb);
      if (Math.max(...pa) + margin < Math.min(...pb) || Math.max(...pb) + margin < Math.min(...pa)) return false;
    }
  }
  return true;
}

// Cajas de colisión de un auto: una si está derecho; si está torcido, varias a lo
// largo, así las esquinas vacías de la caja no frenan a la abeja chiquita
export function carColliders(p) {
  const s = Math.sin(p.yaw);
  const c = Math.cos(p.yaw);
  const straight = Math.min(Math.abs(s), Math.abs(c)) < 0.2;
  const parts = straight ? 1 : COLLIDER_PARTS;
  const length = CAR.length / parts;
  const base = Math.abs(p.roll) > 1 ? p.y - CAR.cabinTop : p.y; // volcado: p.y es la altura de las ruedas
  const boxes = [];
  for (let k = 0; k < parts; k++) {
    const along = -CAR_HALF + length * (k + 0.5);
    boxes.push({
      x: p.x + s * along, y: base, z: p.z + c * along,
      w: Math.abs(s) * length + Math.abs(c) * CAR.width,
      h: CAR.cabinTop,
      d: Math.abs(c) * length + Math.abs(s) * CAR.width,
    });
  }
  return boxes;
}

// Lo que ocupa el camión volcado en el piso (como un auto más grande, para carsOverlap)
export const truckFootprint = () => ({
  x: TRUCK.x, z: TRUCK.z, yaw: Math.PI / 2, halfLength: TRUCK.length / 2, halfWidth: TRUCK.height / 2,
});

// Colisión del camión volcado: una sola caja (está derecho, a lo largo de x)
export const truckCollider = () => ({
  x: TRUCK.x, y: 0, z: TRUCK.z, w: TRUCK.length, h: TRUCK.width, d: TRUCK.height,
});

// Camión low poly en una sola geometría con colores por vértice: chasis, cabina
// con parabrisas, caja con una franja de óxido y 6 ruedas. Centrado en el
// origen (así, volcado, el centro no se mueve); mira hacia +z.
function createTruckGeometry() {
  const T = TRUCK;
  const parts = [];
  const box = (w, h, d, x, y, z, hex) => {
    const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed();
    const c = new THREE.Color(hex);
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
    parts.push(g);
  };
  const front = T.length / 2;
  const boxLength = T.length - T.cabLength - m(0.3);
  box(T.width - m(0.3), m(0.4), T.length, 0, T.chassis - m(0.2), 0, 0x2a2d30); // chasis
  box(T.width - m(0.1), T.cabHeight - T.chassis, T.cabLength, 0, (T.cabHeight + T.chassis) / 2, front - T.cabLength / 2, 0xb8432f); // cabina
  box(T.width - m(0.4), m(0.9), m(0.06), 0, T.cabHeight - m(0.65), front + m(0.01), 0x23303a); // parabrisas
  box(T.width, T.height - T.chassis, boxLength, 0, (T.height + T.chassis) / 2, -front + boxLength / 2, 0xd6d2c6); // caja
  box(T.width + m(0.02), m(0.35), boxLength + m(0.02), 0, T.chassis + m(0.3), -front + boxLength / 2, 0x9c5a2c); // franja de óxido
  // Ruedas: un eje adelante y dos atrás
  for (const z of [front - m(1.5), -front + m(1.5), -front + m(2.8)]) {
    for (const side of [-1, 1]) {
      const g = new THREE.CylinderGeometry(T.wheelRadius, T.wheelRadius, T.wheelWidth, 10).rotateZ(Math.PI / 2)
        .translate(side * (T.width / 2 - T.wheelWidth / 2), T.wheelRadius, z).toNonIndexed();
      const c = new THREE.Color(0x1d1f21);
      g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
      parts.push(g);
    }
  }
  return mergeGeometries(parts).translate(0, -T.height / 2, 0);
}

// Distancia de un punto (x, z) al rectángulo de un auto (0 si está adentro)
function distanceToCar(p, x, z) {
  const s = Math.sin(p.yaw);
  const c = Math.cos(p.yaw);
  const dx = x - p.x;
  const dz = z - p.z;
  const along = Math.abs(dx * s + dz * c) - CAR_HALF;
  const across = Math.abs(dx * c - dz * s) - CAR.width / 2;
  return Math.hypot(Math.max(along, 0), Math.max(across, 0));
}

// ¿Puede ir un auto acá? No tapa una entrada, no queda pegado a un farol y no
// atraviesa una pared: ninguna esquina a menos de CLEAR_WALL de la línea de
// edificación de una manzana con edificios (31 m desde su centro).
// entrances, lamps: [{ x, z }] de la ciudad (en Node pueden faltar).
const BLOCK_HALF = (STEP - STREET) / 2;
const BUILDING_HALF = BLOCK_HALF - SIDEWALK_WIDTH;
function allowed(p, { entrances, lamps }) {
  if (entrances.some((e) => distanceToCar(p, e.x, e.z) < CLEAR_ENTRANCE)) return false;
  if (lamps.some((l) => distanceToCar(p, l.x, l.z) < CLEAR_LAMP)) return false;
  return corners(p).every(([x, z]) => {
    const i = Math.round(x / STEP + (BLOCKS - 1) / 2);
    const j = Math.round(z / STEP + (BLOCKS - 1) / 2);
    if (i < 0 || j < 0 || i >= BLOCKS || j >= BLOCKS) return true;
    const cx = (i - (BLOCKS - 1) / 2) * STEP;
    const cz = (j - (BLOCKS - 1) / 2) * STEP;
    if (isClosed(cx, cz)) return true; // parque y bulevar: sin edificios
    return Math.abs(x - cx) > BUILDING_HALF - CLEAR_WALL || Math.abs(z - cz) > BUILDING_HALF - CLEAR_WALL;
  });
}

// Color de un auto según su lugar (no según su orden en la lista): así no cambia
// cuando se agregan, se sacan o se reordenan autos
function colorAt(x, z) {
  let h = Math.imul(Math.round(x * 10), 73856093) ^ Math.imul(Math.round(z * 10), 19349663);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  return COLORS[((h ^ (h >>> 15)) >>> 0) % COLORS.length];
}
const WRECK_COLOR = 0xd23b33; // el volcado de la plaza: rojo, siempre

// Todos los autos abandonados. Usa sus propios generadores ('cars:parked' para
// los lugares de siempre, 'cars:abandoned' para el desorden).
// entrances, lamps: entradas de los edificios y faroles ({ x, z }), que no se tapan
export function planAbandonedCars({ lanes = createLanes(), entrances = [], lamps = [] } = {}) {
  const rand = createRandom('cars:abandoned');
  const placed = [];
  // ignore: un auto con el que sí puede tocarse (el del choque). Ninguno pisa el camión.
  const free = (p, ignore) => !carsOverlap(p, truckFootprint())
    && placed.every((q) => q === ignore || !carsOverlap(p, q))
    && allowed(p, { entrances, lamps });
  // Devuelve el auto puesto (con su color), o null si no entra
  const put = (p, ignore) => {
    if (!free(p, ignore)) return null;
    const car = { color: colorAt(p.x, p.z), ...p };
    placed.push(car);
    return car;
  };

  // Volcado en la Plaza Central (primero: nada le quita el lugar). A lo largo del
  // anillo (perpendicular al radio), con las ruedas para arriba y el techo
  // apoyado en el césped. Rojo, siempre.
  const wx = Math.cos(PLAZA_WRECK.angle) * PLAZA_WRECK.r;
  const wz = Math.sin(PLAZA_WRECK.angle) * PLAZA_WRECK.r;
  placed.push({ x: wx, y: floorAt(wx, wz) + CAR.cabinTop, z: wz, yaw: PLAZA_WRECK.angle + Math.PI / 2 + PLAZA_WRECK.yaw, roll: Math.PI, color: WRECK_COLOR });

  // Embotellamiento: cada fila, del parque hacia el camión
  JAM.lanes.forEach((lane, k) => {
    const outer = k === 0 || k === JAM.lanes.length - 1 ? Math.sign(lane) : 0; // fila de un costado: hacia qué vereda
    let z = JAM.z[0] + CAR_HALF + rand.range(0, m(3));
    let behind = null; // el último auto puesto en esta fila (queda detrás: todos miran a +z)
    while (z + CAR_HALF < JAM.z[1]) {
      if (Math.abs(z - JAM.cross.z) < JAM.cross.half + CAR_HALF) {
        z = JAM.cross.z + JAM.cross.half + CAR_HALF;
        behind = null;
        continue;
      }
      const wild = rand.chance(JAM.yaw.wildChance);
      const yaw = (wild ? rand.range(...JAM.yaw.wild) : rand.range(0, JAM.yaw.calm)) * (rand.chance(0.5) ? 1 : -1);
      let car = { x: lane + rand.range(-JAM.shift, JAM.shift), y: 0, z, yaw, roll: 0 };
      // Montado en la vereda: la rueda de afuera arriba del cordón, o el auto entero
      if (outer && rand.chance(JAM.curb.chance)) {
        const onto = rand.range(...JAM.curb.onto); // cuánto pasó el cordón el costado de afuera
        const x = outer * (CURB_X + onto - CAR.width / 2);
        const whole = onto > CAR.width; // entero sobre la vereda
        const up = { x, y: whole ? CURB_HEIGHT : CURB_HEIGHT / 2, z, yaw: rand.range(-0.2, 0.2), roll: whole ? 0 : outer * Math.atan2(CURB_HEIGHT, CAR.width) };
        if (free(up)) car = up;
      }
      // Chocado: el de atrás se le metió unos centímetros en la cola (el de atrás
      // chocó con el de adelante). Va pegado a él, casi en su misma fila.
      const crashed = behind && car.roll === 0 && rand.chance(JAM.crash.chance);
      if (crashed) {
        const front = behind.z + CAR_HALF * Math.cos(behind.yaw);
        car = {
          ...car, x: behind.x + rand.range(-m(0.4), m(0.4)),
          z: front - rand.range(...JAM.crash.overlap) + CAR_HALF, crash: true,
        };
      }
      const done = put(car, crashed ? behind : undefined);
      if (done) {
        behind = done;
        z = done.z + CAR.length + rand.range(...JAM.gap);
      } else {
        z += m(1); // no entra (otro auto, una entrada, un farol): se prueba un poco más allá
      }
    }
  });
  // En el cruce: dos autos de la calle transversal, atravesados
  put({ x: m(-8), y: 0, z: JAM.cross.z - LANE_OFFSET, yaw: Math.PI / 2 + 0.15, roll: 0 });
  put({ x: m(9), y: 0, z: JAM.cross.z + LANE_OFFSET, yaw: -Math.PI / 2 - 0.2, roll: 0 });

  // Estacionados: los lugares de siempre, algunos desordenados
  const spots = parkingSpots(lanes, CARS);
  let crashes = 0;
  for (const s of spots) {
    const yaw = yawOf(s.hx, s.hz);
    // Costado hacia el cordón (a la derecha de la mano)
    const rx = -s.hz;
    const rz = s.hx;
    const kind = rand.next();
    let car;
    if (kind < MESSY.crossed) {
      // Cruzado: se metió en la calle y quedó girado
      const toward = rand.range(...CROSSED.toward);
      const turn = rand.range(...CROSSED.yaw) * (rand.chance(0.5) ? 1 : -1);
      car = { x: s.x - rx * toward, y: 0, z: s.z - rz * toward, yaw: yaw + turn, roll: 0 };
    } else if (kind < MESSY.crossed + MESSY.curb) {
      // Subido a la vereda: las ruedas del lado del cordón, 15 cm más arriba
      car = {
        x: s.x + rx * UP_CURB, y: CURB_HEIGHT / 2, z: s.z + rz * UP_CURB,
        yaw: yaw + rand.range(-0.15, 0.15), roll: -Math.atan2(CURB_HEIGHT, CAR.width),
      };
    } else {
      car = { x: s.x, y: 0, z: s.z, yaw: yaw + rand.range(-0.06, 0.06), roll: 0 };
    }
    car = put(car);
    if (!car) continue;
    // Choque: otro auto que le pegó de frente, atravesado, con la trompa contra la suya
    if (crashes < MESSY.crashes && car.roll === 0 && rand.chance(0.25)) {
      const hx = Math.sin(car.yaw);
      const hz = Math.cos(car.yaw);
      const ahead = CAR_HALF + CAR.width / 2 + m(0.05);
      const inward = m(1.2); // un poco hacia el medio de la calle
      const hit = {
        x: car.x + hx * ahead - rx * inward, y: 0, z: car.z + hz * ahead - rz * inward,
        yaw: car.yaw + Math.PI / 2 + rand.range(-0.25, 0.25), roll: 0,
        crash: true, // se mete unos centímetros en la trompa del otro: es el choque
      };
      if (put(hit, car)) crashes++;
    }
  }
  return placed;
}

// Auto del embotellamiento que lleva el emisor de canto de aves en el techo
// (capítulo 1): de la fila del medio, derecho sobre la calle, sin chocar, lo más
// cerca posible de z = 125 (al norte del parque, a la vista desde arriba).
// Devuelve el centro del techo { x, y, z }, o null si no hay ninguno.
export const EMITTER_CAR = { z: m(125), z0: m(100), z1: m(150), x: m(1.5) };
export function pickEmitterCar(cars) {
  const candidates = cars.filter((c) => Math.abs(c.x) < EMITTER_CAR.x && c.z > EMITTER_CAR.z0 && c.z < EMITTER_CAR.z1
    && c.roll === 0 && c.y === 0 && !c.crash);
  if (!candidates.length) return null;
  const car = candidates.reduce((a, b) => (Math.abs(b.z - EMITTER_CAR.z) < Math.abs(a.z - EMITTER_CAR.z) ? b : a));
  return { x: car.x, y: car.y + CAR.cabinTop, z: car.z };
}

function placeCar(car, matrix) {
  const { lane, d, side } = car;
  let x = lane.x + lane.dx * d;
  let z = lane.z + lane.dz * d;
  let hx = lane.dx;
  let hz = lane.dz;

  if (car.next && side !== 0 && d > LANE_LENGTH) {
    const radius = side > 0 ? HALF - LANE_OFFSET : HALF + LANE_OFFSET;
    const angle = (d - LANE_LENGTH) / radius;
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    const { dx, dz } = car.next; // dirección hacia la que dobla
    x = lane.x + lane.dx * (LANE_LENGTH + radius * sin) + dx * radius * (1 - cos);
    z = lane.z + lane.dz * (LANE_LENGTH + radius * sin) + dz * radius * (1 - cos);
    hx = lane.dx * cos + dx * sin;
    hz = lane.dz * cos + dz * sin;
  }
  matrix.makeRotationY(Math.atan2(hx, hz)).setPosition(x, 0, z);
}

// Rueda: cubierta oscura, llanta clara y dos rayos (para que se note el giro),
// con el eje a lo largo de X. Una sola geometría con colores por vértice.
function createWheelGeometry() {
  const paint = (geometry, hex) => {
    const c = new THREE.Color(hex);
    const n = geometry.attributes.position.count;
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
    return geometry.toNonIndexed(); // todas sin índice, para poder unirlas
  };
  const w = CAR.wheelWidth;
  const tire = paint(new THREE.CylinderGeometry(CAR.wheelRadius, CAR.wheelRadius, w, 14).rotateZ(Math.PI / 2), 0x202224);
  const rim = paint(new THREE.CylinderGeometry(CAR.rimRadius, CAR.rimRadius, w + m(0.02), 8).rotateZ(Math.PI / 2), 0xc9ccd0);
  const spokes = [0, Math.PI / 2].map((a) => paint(
    new THREE.BoxGeometry(w + m(0.04), CAR.rimRadius * 1.9, m(0.035)).rotateX(a), 0x7d8288,
  ));
  return mergeGeometries([tire, rim, ...spokes]);
}

// Posición de las 4 ruedas respecto del centro del auto (y = eje de la rueda)
const WHEELS = [-1, 1].flatMap((side) => [-1, 1].map((axle) => new THREE.Vector3(
  side * (CAR.width / 2 - CAR.wheelWidth / 2 + m(0.02)), CAR.wheelRadius, axle * (CAR.wheelBase / 2),
)));

// lamps: faroles de la ciudad ({ x, z }), para la luz cálida de noche y para que
// ningún auto abandonado quede pegado a uno
// entrances: entradas de los edificios ({ x, z }), que los autos no tapan
// keepClear(x, z): lugares donde no puede quedar ningún auto abandonado (capítulo
// 4: el camino del ciempiés gigante, que no los atraviesa)
export function createCars({ lamps = [], entrances = [], keepClear = null } = {}) {
  random = createRandom('cars');
  const rand = random.range;
  const lanes = createLanes();
  // Un auto por carril al empezar, en carriles al azar (mezcla Fisher-Yates)
  const starts = [...lanes];
  for (let i = starts.length - 1; i > 0; i--) {
    const j = random.int(i + 1);
    [starts[i], starts[j]] = [starts[j], starts[i]];
  }
  const cars = starts.slice(0, CARS).map((lane) => {
    const car = {
      lane, d: rand(CLEAR, ASK), speed: 0, maxSpeed: rand(SPEED[0], SPEED[1]),
      next: null, side: 0, total: 0, prev: null, prevTotal: 0, roll: 0,
    };
    lane.cars.push(car);
    return car;
  });

  // Quietos (sin ?cars): los autos abandonados de Era, cada uno con su colisión
  const parked = paused
    ? planAbandonedCars({ lanes, entrances, lamps }).filter((p) => !keepClear?.(p.x, p.z))
    : null;
  const COUNT = parked ? parked.length : CARS;
  const colliders = parked ? [...parked.flatMap(carColliders), truckCollider()] : [];

  // Tres mallas que comparten las mismas matrices: se suben una sola vez por cuadro
  const bodyHeight = CAR.bodyTop - CAR.bodyBottom;
  const cabinHeight = CAR.cabinTop - CAR.bodyTop;
  const body = new THREE.InstancedMesh(
    new THREE.BoxGeometry(CAR.width, bodyHeight, CAR.length).translate(0, CAR.bodyBottom + bodyHeight / 2, 0),
    litCarMaterial(new THREE.MeshLambertMaterial()),
    COUNT,
  );
  const cabin = new THREE.InstancedMesh(
    new THREE.BoxGeometry(CAR.cabinWidth, cabinHeight, CAR.cabinLength)
      .translate(0, CAR.bodyTop + cabinHeight / 2, -CAR.cabinBack),
    litCarMaterial(new THREE.MeshLambertMaterial({ color: 0x35424f })),
    COUNT,
  );
  // Luz de farol de cada auto (la misma para carrocería y cabina)
  const lampLight = new THREE.InstancedBufferAttribute(new Float32Array(COUNT), 1);
  lampLight.setUsage(THREE.DynamicDrawUsage);
  body.geometry.setAttribute('aCarLamp', lampLight);
  cabin.geometry.setAttribute('aCarLamp', lampLight);
  const lampReach = createLampReach(lamps);
  const shadow = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(CAR.width + m(0.2), CAR.length + m(0.25)).rotateX(-Math.PI / 2).translate(0, m(0.01), 0),
    new THREE.MeshBasicMaterial({
      color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, // sin parpadeo con el asfalto
    }),
    COUNT,
  );
  // Ruedas: 4 por auto, con su propia matriz (posición en el auto y giro)
  const wheels = new THREE.InstancedMesh(
    createWheelGeometry(),
    new THREE.MeshLambertMaterial({ vertexColors: true }),
    COUNT * WHEELS.length,
  );
  wheels.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const group = new THREE.Group();
  group.name = 'autos';
  body.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // (quietos, la sombra lleva sus propias matrices: el volcado no tiene sombra,
  // que si no quedaría flotando a la altura de las ruedas)
  for (const mesh of parked ? [body, cabin] : [body, cabin, shadow]) mesh.instanceMatrix = body.instanceMatrix;
  for (const mesh of [body, cabin, shadow, wheels]) {
    mesh.frustumCulled = false; // los autos recorren toda la ciudad
    group.add(mesh);
  }
  body.receiveShadow = true;
  cabin.receiveShadow = true;
  wheels.name = 'ruedas';

  // Camión volcado de costado (quietos): InstancedMesh, listo para sumar más
  // camiones. Proyecta sombra de verdad (se calcula una sola vez, al arrancar).
  if (parked) {
    const truck = new THREE.InstancedMesh(createTruckGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true }), 1);
    // De costado: la panza hacia el sur (hacia la fila), el techo hacia el norte
    const lying = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, Math.PI / 2, 'YXZ'));
    truck.setMatrixAt(0, new THREE.Matrix4().compose(new THREE.Vector3(TRUCK.x, TRUCK.width / 2, TRUCK.z), lying, new THREE.Vector3(1, 1, 1)));
    truck.castShadow = true;
    truck.receiveShadow = true;
    truck.name = 'camión volcado';
    group.add(truck);
  }

  const color = new THREE.Color();
  // Quietos, cada auto trae su color (según su lugar; el volcado, rojo); en
  // marcha, al azar como siempre
  for (let i = 0; i < COUNT; i++) {
    body.setColorAt(i, color.set(parked ? parked[i].color : random.pick(COLORS)));
  }

  const matrix = new THREE.Matrix4();
  const wheelMatrix = new THREE.Matrix4();
  const spin = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ'); // primero el giro sobre su largo, después hacia dónde mira
  const where = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0); // instancia que no se dibuja
  let placed = false;
  function update(dt) {
    if (paused && placed) return; // quietos: ya están dibujados en su lugar
    if (!paused) for (const car of cars) moveCar(car, dt);
    for (let i = 0; i < COUNT; i++) {
      if (parked) {
        const p = parked[i];
        matrix.compose(where.set(p.x, p.y, p.z), turn.setFromEuler(euler.set(0, p.yaw, p.roll)), one);
      } else {
        placeCar(cars[i], matrix);
      }
      body.setMatrixAt(i, matrix);
      if (parked) shadow.setMatrixAt(i, Math.abs(parked[i].roll) > 1 ? hidden : matrix);
      lampLight.setX(i, lampReach(matrix.elements[12], matrix.elements[14]));
      spin.makeRotationX(parked ? 0 : cars[i].roll);
      WHEELS.forEach((offset, k) => {
        wheelMatrix.makeTranslation(offset.x, offset.y, offset.z).premultiply(matrix).multiply(spin);
        wheels.setMatrixAt(i * WHEELS.length + k, wheelMatrix);
      });
    }
    body.instanceMatrix.needsUpdate = true;
    shadow.instanceMatrix.needsUpdate = true;
    wheels.instanceMatrix.needsUpdate = true;
    lampLight.needsUpdate = true;
    placed = true;
  }
  update(0);

  // parked: lugares de los autos abandonados ({ x, y, z, yaw, roll }; null con ?cars)
  // colliders: sus cajas de colisión (vacío con ?cars: en movimiento no chocan)
  return { group, update, parked, colliders };
}
