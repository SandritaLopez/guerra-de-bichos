import * as THREE from 'three';
import { createRandom } from './random.js';
import { createFacadeMaterial, FLOOR_HEIGHT, BAY_WIDTH, SIDE_CODES } from './facades.js';
import { m } from './scale.js';
import { lightUniforms } from './ambience.js';

// Tipos de edificio
export const TOWER = 'torre'; // alta, con un retiro arriba
export const APARTMENTS = 'departamentos'; // altura media, con balcones
export const HOUSE = 'casa'; // 1 o 2 pisos, con toldo

// Todas las medidas en metros (1 unidad = 1 m, ver scale.js)
const MIN_TOWER_FLOORS = 8;
const MAX_TOWER_FLOORS = 20;
const SETBACK_MIN_FLOORS = 10; // desde cuántos pisos una torre tiene retiro
const SETBACK = [m(3), m(5)]; // cuánto se retira de la calle el cuerpo de arriba
const HOUSE_MAX_HEIGHT = m(14); // con menos altura permitida, casi todo son casas
const TOWER_FROM = m(24); // altura permitida desde la que empieza a haber torres
const TOWER_RANGE = m(30); // de TOWER_FROM a TOWER_FROM + TOWER_RANGE la probabilidad sube hasta 0,7
const SHOP_CHANCE = { [TOWER]: 0.25, [APARTMENTS]: 0.25, [HOUSE]: 0.55 };
const AWNING_CHANCE = 0.7; // locales de torres y departamentos con toldo
const ROOF_DETAIL_CHANCE = 0.65; // techos con algo encima

const CORNICE_HEIGHT = m(0.35);
const CORNICE_OVERHANG = m(0.12);
const BALCONY_DEPTH = m(1.2);
const BALCONY_HEIGHT = m(1); // losa más baranda
const AWNING_DEPTH = m(1.2);
const AWNING_TILT = 0.35; // radianes hacia abajo
const RAILING_HEIGHT = m(1);

const AWNING_COLORS = [0xc8463d, 0x2f7d6d, 0xe0a33a, 0x3d6fa8, 0x8e4a7e, 0xf0ede4];
const DARK_METAL = new THREE.Color(0x4a4f55);
const AC_COLOR = new THREE.Color(0xd5d8da);
const TANK_COLORS = [0x9aa3a8, 0x3d6fa8, 0xd9d4c7];

// Entrada y detalles de uso (medidas reales pasadas a unidades con m())
const STEP_SIZE = { w: m(1.4), h: m(0.15), d: m(0.45) }; // escalón o umbral
const LAMP = { w: m(0.3), h: m(0.18), d: m(0.18) };
const PLATE = { w: m(0.3), h: m(0.22), d: m(0.03) }; // placa con el número
const MAILBOX = { w: m(0.38), h: m(0.5), d: m(0.14) };
const SIGN_HEIGHT = 0.16; // cartel del local, en fracción de la planta baja (≈ 50 cm)
const SIGN_COLORS = [0x2f3a45, 0x7a2e2a, 0x1f5c50, 0x3d3a6b, 0x5a4a2e, 0x24476b];
const LAMP_COLOR = new THREE.Color(0xffdf96);
const PLATE_COLOR = new THREE.Color(0xb08d57);
const STEP_COLOR = new THREE.Color(0xb9b2a4);
const MAILBOX_COLORS = [0x3e4a45, 0x4a4f55, 0x6b2e2a];
// De noche brillan solas (lightUniforms.uLights): luz de la entrada y carteles.
// En Era están apagadas, como las ventanas (Ciudad Prompt: 1,3, 0,9 y 0,3)
const GLOW = { entranceLamp: 0, signPanel: 0, signBoard: 0 };

// Lados: hacia dónde mira cada cara, cuánto girar algo para que mire hacia ese
// lado y hacia dónde queda la derecha de alguien parado frente a la cara
export const SIDES = {
  '+x': { x: 1, z: 0, yaw: Math.PI / 2, right: { x: 0, z: -1 } },
  '-x': { x: -1, z: 0, yaw: -Math.PI / 2, right: { x: 0, z: 1 } },
  '+z': { x: 0, z: 1, yaw: 0, right: { x: 1, z: 0 } },
  '-z': { x: 0, z: -1, yaw: Math.PI, right: { x: -1, z: 0 } },
};

const faceWidth = (box, side) => (SIDES[side].x ? box.d : box.w);
// Cantidad de ventanas de una cara (igual que en el shader de facades.js)
const baysOf = (box, side) => Math.max(1, Math.round(faceWidth(box, side) / BAY_WIDTH));

// Punto sobre una cara: t de 0 (izquierda) a 1 (derecha) mirándola desde afuera,
// `out` = distancia hacia afuera de la pared
function facePoint(box, side, t, out = 0) {
  const s = SIDES[side];
  const half = (s.x ? box.w : box.d) / 2 + out;
  const along = (t - 0.5) * faceWidth(box, side);
  return { x: box.x + s.x * half + s.right.x * along, z: box.z + s.z * half + s.right.z * along };
}

// Entrada del edificio: en una cara a la calle; si hay local, en la otra cara,
// separada de la vidriera. Usa su propio generador: no cambia nada de lo anterior.
function planEntrance(id, base, streetSides, shopSide, awningSide) {
  const random = createRandom(`entrance:${id}`);
  const others = streetSides.filter((s) => s !== shopSide);
  const side = shopSide
    ? (others.length ? random.pick(others) : shopSide)
    : (awningSide ?? random.pick(streetSides)); // la casa entra bajo su toldo
  const bays = baysOf(base, side);
  let bay = bays % 2 ? (bays - 1) / 2 : bays / 2 - random.int(2); // al medio o al lado
  if (side === shopSide) bay = bay === Math.floor(bays / 2) ? 0 : bay; // no sobre la puerta del local
  const door = facePoint(base, side, (bay + 0.5) / bays);
  return { side, bay, x: door.x, z: door.z, facing: { x: SIDES[side].x, z: SIDES[side].z } };
}

// Decide el tipo, los pisos, el retiro y el local de un edificio que ocupa todo
// su lote: x, z = centro; w, d = medidas en X y en Z; front = cara principal.
// streetSides: caras que dan a la calle (las únicas que pueden tener vidriera).
// partySides: medianeras, pegadas a los vecinos (van lisas, sin ventanas).
export function planBuilding({ id, x, y, z, w, d, front, streetSides, partySides, maxHeight, color, random }) {
  const maxFloors = Math.max(1, Math.floor(maxHeight / FLOOR_HEIGHT));
  const pTower = THREE.MathUtils.clamp((maxHeight - TOWER_FROM) / TOWER_RANGE, 0, 0.7);
  const roll = random.next();
  let type = maxHeight < HOUSE_MAX_HEIGHT
    ? (roll < 0.6 ? HOUSE : APARTMENTS)
    : (roll < pTower ? TOWER : roll < pTower + 0.15 ? HOUSE : APARTMENTS);
  if (type === TOWER && maxFloors < MIN_TOWER_FLOORS) type = APARTMENTS;
  if (type === APARTMENTS && maxFloors < 3) type = HOUSE;

  let floors;
  if (type === TOWER) {
    const max = Math.min(MAX_TOWER_FLOORS, maxFloors);
    const min = Math.max(MIN_TOWER_FLOORS, Math.ceil(max * 0.6));
    floors = min + random.int(max - min + 1);
  } else if (type === APARTMENTS) {
    floors = 3 + random.int(Math.min(8, maxFloors) - 2);
  } else {
    floors = 1 + random.int(2);
  }
  const h = floors * FLOOR_HEIGHT;

  // Cuerpos con fachada: uno, o dos si la torre tiene retiro. El retiro es de
  // frente: el cuerpo de arriba mantiene el ancho (sigue pegado a los vecinos)
  // y se corre hacia el fondo del lote.
  const blocks = [];
  if (type === TOWER && floors >= SETBACK_MIN_FLOORS) {
    const lower = Math.round(floors * random.range(0.55, 0.75));
    const base = { x, y, z, w, h: lower * FLOOR_HEIGHT, d };
    const back = random.range(SETBACK[0], SETBACK[1]);
    const f = SIDES[front];
    blocks.push(base, {
      x: x - (f.x * back) / 2, y: y + base.h, z: z - (f.z * back) / 2,
      w: f.x ? w - back : w,
      h: (floors - lower) * FLOOR_HEIGHT,
      d: f.z ? d - back : d,
    });
  } else {
    blocks.push({ x, y, z, w, h, d });
  }

  const shopSide = random.chance(SHOP_CHANCE[type]) ? random.pick(streetSides) : null;
  const hasAwning = type === HOUSE || (shopSide !== null && random.chance(AWNING_CHANCE));
  const balconySides = type === APARTMENTS
    ? (random.chance(0.5) ? streetSides : [random.pick(streetSides)])
    : [];
  const awningSide = hasAwning ? (shopSide ?? random.pick(streetSides)) : null;

  // (Hasta acá, lo mismo de siempre con el generador de la ciudad. Lo que sigue
  // usa generadores propios de cada edificio.)
  const entrance = planEntrance(id, blocks[0], streetSides, shopSide, awningSide);

  return {
    id, type, floors, x, y, z, w, h, d, color,
    front, // cara principal del lote
    streetSides, // caras a la calle (dos en las esquinas)
    partySides, // medianeras: lisas, pegadas a los vecinos
    // Local en planta baja (veterinaria, peluquería, venta de celulares...).
    // business queda libre para asignarle un proyecto más adelante; el cartel
    // tiene un panel claro para el nombre del comercio.
    shop: shopSide && {
      side: shopSide,
      facing: { x: SIDES[shopSide].x, z: SIDES[shopSide].z },
      business: null,
      sign: shopSign(blocks[0], shopSide),
    },
    // Puerta del edificio (departamentos o casa): cara, número de ventana en la
    // planta baja y posición sobre la fachada, a nivel de la vereda
    entrance,
    awningSide,
    balconySides,
    blocks,
  };
}

// Une dos edificios vecinos de la misma fila (a y b, con el mismo frente) en una
// sola torre de `floors` pisos, sin retiro, que ocupa los dos lotes: la torre de
// la Reina Avispa (capítulo 4; se ve en todos los capítulos). Queda con el id de
// a, sin local, toldo ni balcones, y con el techo libre (bareRoof: la terraza de
// la Reina lleva sus propias cosas, ver torre.js). Sin medianeras: aunque está
// pegada a los vecinos, es mucho más alta que ellos, y una medianera es una pared lisa de
// abajo arriba (en el capítulo 1, vista desde el bulevar, parecía sin ventanas
// ni puertas). Abajo, donde la toca un vecino, la pared del vecino la tapa.
export function mergeTower(a, b, floors) {
  const x0 = Math.min(a.x - a.w / 2, b.x - b.w / 2);
  const x1 = Math.max(a.x + a.w / 2, b.x + b.w / 2);
  const z0 = Math.min(a.z - a.d / 2, b.z - b.d / 2);
  const z1 = Math.max(a.z + a.d / 2, b.z + b.d / 2);
  const x = (x0 + x1) / 2;
  const z = (z0 + z1) / 2;
  const w = x1 - x0;
  const d = z1 - z0;
  const h = floors * FLOOR_HEIGHT;
  const block = { x, y: a.y, z, w, h, d };
  const streetSides = [...new Set([...a.streetSides, ...b.streetSides])];
  return {
    ...a,
    type: TOWER, floors, x, z, w, h, d,
    streetSides, partySides: [],
    shop: null, awningSide: null, balconySides: [],
    entrance: planEntrance(a.id, block, streetSides, null, null),
    blocks: [block],
    bareRoof: true,
  };
}

// El mismo edificio, con floors pisos (un solo cuerpo) y el techo libre: la
// terraza del arranque del capítulo 4 (capitulo4.js, START_BUILDING), que tiene
// que verse por encima de los árboles del parque.
export function raiseBuilding(b, floors) {
  const h = floors * FLOOR_HEIGHT;
  const base = b.blocks[0];
  return { ...b, floors, h, blocks: [{ ...base, h }], bareRoof: true };
}

// Cartel sobre la vidriera: centro, ancho y alto, para escribir el nombre después
function shopSign(base, side) {
  const p = facePoint(base, side, 0.5, m(0.06));
  return {
    x: p.x, y: base.y + FLOOR_HEIGHT * (1 - SIGN_HEIGHT / 2 - 0.02), z: p.z,
    width: faceWidth(base, side) * 0.92, height: FLOOR_HEIGHT * SIGN_HEIGHT,
  };
}

// Junta todas las piezas en 3 mallas instanciadas (cuerpos, cajas y cilindros)
// y arma la lista de cajas de colisión.
export function createBuildingMeshes(buildings) {
  const random = createRandom('buildings:details'); // aparte: cambiar techos no cambia edificios
  const bodies = [];
  const boxes = []; // { x, y, z, w, h, d, color, yaw?, tilt? }, con y = centro
  const cylinders = [];
  const colliders = []; // { x, y, z, w, h, d }, con y = base

  // Id del edificio dueño de cada pieza (para encontrarlo desde una instancia)
  const owners = { bodies: [], boxes: [], cylinders: [] };
  const claim = (list, ids, id) => { while (ids.length < list.length) ids.push(id); };

  for (const b of buildings) {
    // Edificio oculto (b.hidden: la manzana-plaza, o cómo era una manzana antes
    // de abrirle un pasaje): hace todo igual, para
    // gastar los mismos números al azar, pero sus piezas van a listas que se tiran
    if (b.hidden) {
      buildPieces(b, random, [], [], [], []);
      continue;
    }
    // b.detailRandom: generador propio (los edificios de una manzana con pasaje
    // usan el de su manzana, así no corren el azar de los techos de las demás)
    buildPieces(b, b.detailRandom ?? random, bodies, boxes, cylinders, colliders);
    claim(bodies, owners.bodies, b.id);
    claim(boxes, owners.boxes, b.id);
    claim(cylinders, owners.cylinders, b.id);
  }

  const meshes = [createBodies(bodies), createDetailBoxes(boxes), createCylinders(cylinders)];
  meshes[0].userData.ids = owners.bodies;
  meshes[1].userData.ids = owners.boxes;
  meshes[2].userData.ids = owners.cylinders;
  return { meshes, colliders, sorter: createInstanceSorter(meshes) };
}

// Todas las piezas de un edificio, en las listas que se le pasan
function buildPieces(b, random, bodies, boxes, cylinders, colliders) {
  const trim = b.color.clone().offsetHSL(0, -0.05, 0.12); // cornisas y balcones
  b.blocks.forEach((block, index) => {
    bodies.push({
      ...block, color: b.color,
      shop: index === 0 && b.shop ? SIDE_CODES[b.shop.side] : 0,
      // Solo el cuerpo apoyado en la vereda tiene planta baja con entrada
      entrance: index === 0 ? [SIDE_CODES[b.entrance.side], b.entrance.bay] : [0, 0],
      // Medianeras: una marca por cara (bit = código de la cara − 1)
      blank: b.partySides.reduce((mask, side) => mask | (1 << (SIDE_CODES[side] - 1)), 0),
    });
    colliders.push(block);
    addCornice(block, trim, boxes);
  });

  const base = b.blocks[0];
  for (const side of b.balconySides) addBalconies(b, base, side, trim, boxes, colliders);
  if (b.awningSide) addAwning(base, b.awningSide, random.pick(AWNING_COLORS), boxes);

  // Terraza sobre el retiro de las torres
  if (b.blocks.length > 1 && random.chance(0.5)) addRailing(base, boxes);
  const roof = b.blocks[b.blocks.length - 1];
  // (la torre de la Reina, con el techo libre: sus cosas las pone torre.js)
  if (!b.bareRoof && random.chance(ROOF_DETAIL_CHANCE)) addRoofDetails(b.type, roof, random, boxes, cylinders, colliders);
  // Lo nuevo de la planta baja, con generadores propios de cada edificio
  addEntranceDetails(b, base, boxes);
  if (b.shop) addShopSign(b, boxes);
}

// Dibujar de adelante hacia atrás: la GPU descarta los píxeles tapados antes de
// calcular su color. Con las instancias en orden fijo pintaba fachadas que después
// quedaban detrás de otras (en la calle, ~5 ms por cuadro en una Intel HD 610).
// Las instancias se reordenan solo cuando la cámara se movió SORT_STEP o más.
// Ojo: el índice de instancia cambia; para saber de qué edificio es una
// instancia usar mesh.userData.ids[instanceId].
const SORT_STEP = m(8);

function createInstanceSorter(meshes) {
  const entries = meshes.map((mesh) => {
    // Matriz, color y los atributos propios por instancia (aShop, aEntrance)
    const attrs = [mesh.instanceMatrix, mesh.instanceColor,
      ...Object.values(mesh.geometry.attributes).filter((a) => a.isInstancedBufferAttribute)];
    const n = mesh.count;
    const centers = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      centers[i * 3] = mesh.instanceMatrix.array[i * 16 + 12];
      centers[i * 3 + 1] = mesh.instanceMatrix.array[i * 16 + 13];
      centers[i * 3 + 2] = mesh.instanceMatrix.array[i * 16 + 14];
    }
    return {
      mesh, attrs, centers,
      originals: attrs.map((a) => a.array.slice()),
      ids: mesh.userData.ids.slice(),
      order: new Uint32Array(n),
      dist: new Float32Array(n),
    };
  });
  const last = new THREE.Vector3(Infinity, 0, 0);

  function sortFor(position) {
    for (const e of entries) {
      const { centers, dist, order } = e;
      for (let i = 0; i < order.length; i++) {
        const dx = centers[i * 3] - position.x;
        const dy = centers[i * 3 + 1] - position.y;
        const dz = centers[i * 3 + 2] - position.z;
        dist[i] = dx * dx + dy * dy + dz * dz;
        order[i] = i;
      }
      order.sort((a, b) => dist[a] - dist[b]);
      e.attrs.forEach((attr, k) => {
        const size = attr.itemSize;
        const from = e.originals[k];
        for (let dst = 0; dst < order.length; dst++) {
          const src = order[dst] * size;
          for (let c = 0; c < size; c++) attr.array[dst * size + c] = from[src + c];
        }
        attr.needsUpdate = true;
      });
      for (let dst = 0; dst < order.length; dst++) e.mesh.userData.ids[dst] = e.ids[order[dst]];
    }
  }

  return {
    // Llamar en cada cuadro: solo trabaja si la cámara se movió lo suficiente
    update(position) {
      if (position.distanceToSquared(last) < SORT_STEP * SORT_STEP) return false;
      last.copy(position);
      sortFor(position);
      return true;
    },
  };
}

// Escalón frente a la puerta, luz arriba, placa con el número a la derecha y
// buzón a la izquierda (el timbre está dibujado en la textura de la entrada)
function addEntranceDetails(b, base, boxes) {
  const random = createRandom(`entrance-details:${b.id}`);
  const { side, bay } = b.entrance;
  const s = SIDES[side];
  const bays = baysOf(base, side);
  const bayWidth = faceWidth(base, side) / bays;
  const t = (bay + 0.5) / bays; // centro de la puerta, de 0 a 1 sobre la cara
  const facing = (k) => (s.x ? { w: k.d, d: k.w } : { w: k.w, d: k.d }); // ancho a lo largo de la cara
  const put = (dt, out, y, size, color, glow = 0) => {
    const p = facePoint(base, side, t + dt / faceWidth(base, side), out);
    boxes.push({ x: p.x, y, z: p.z, h: size.h, ...facing(size), color, glow });
  };
  const stepSize = { ...STEP_SIZE, w: Math.min(STEP_SIZE.w, bayWidth * 0.9) };
  put(0, STEP_SIZE.d / 2, base.y + STEP_SIZE.h / 2, stepSize, STEP_COLOR);
  put(0, LAMP.d / 2, base.y + FLOOR_HEIGHT * 0.9, LAMP, LAMP_COLOR, GLOW.entranceLamp);
  put(bayWidth * 0.36, PLATE.d / 2, base.y + FLOOR_HEIGHT * 0.62, PLATE, PLATE_COLOR);
  if (b.type !== HOUSE || random.chance(0.5)) {
    put(-bayWidth * 0.4, MAILBOX.d / 2, base.y + FLOOR_HEIGHT * 0.42, MAILBOX, new THREE.Color(random.pick(MAILBOX_COLORS)));
  }
}

// Cartel del local: tablero de color con un panel claro para el nombre
function addShopSign(b, boxes) {
  const random = createRandom(`shop:${b.id}`);
  const { side, sign } = b.shop;
  const s = SIDES[side];
  const board = new THREE.Color(random.pick(SIGN_COLORS));
  const orient = (w, d) => (s.x ? { w: d, d: w } : { w, d });
  boxes.push({ x: sign.x, y: sign.y, z: sign.z, h: sign.height, ...orient(sign.width, m(0.1)), color: board, glow: GLOW.signBoard });
  boxes.push({
    x: sign.x + s.x * m(0.06), y: sign.y, z: sign.z + s.z * m(0.06),
    h: sign.height * 0.6, ...orient(sign.width * 0.7, m(0.02)), color: new THREE.Color(0xf3ecdc), glow: GLOW.signPanel,
  });
}

// Cornisa: un marco apenas saliente alrededor del borde del techo (4 tiras,
// así el techo conserva su color)
function addCornice(block, color, boxes) {
  const o = CORNICE_OVERHANG;
  const band = o + m(0.18); // ancho de la tira: lo que sale más lo que entra sobre el techo
  const y = block.y + block.h - CORNICE_HEIGHT / 2 + m(0.1);
  const w = block.w + o * 2;
  const d = block.d + o * 2;
  for (const k of [-1, 1]) {
    boxes.push({ x: block.x, y, z: block.z + (k * (d - band)) / 2, w, h: CORNICE_HEIGHT, d: band, color });
    boxes.push({ x: block.x + (k * (w - band)) / 2, y, z: block.z, w: band, h: CORNICE_HEIGHT, d: d - band * 2, color });
  }
}

// Un balcón por piso (desde el primero) en la cara pedida
function addBalconies(building, base, side, color, boxes, colliders) {
  const s = SIDES[side];
  const width = faceWidth(base, side) * 0.72;
  const out = (s.x ? base.w : base.d) / 2 + BALCONY_DEPTH / 2;
  const x = base.x + s.x * out;
  const z = base.z + s.z * out;
  const w = s.x ? BALCONY_DEPTH : width;
  const d = s.x ? width : BALCONY_DEPTH;
  const bottom = base.y + FLOOR_HEIGHT;
  let top = bottom;
  for (let floor = 1; floor < building.floors; floor++) {
    const y = base.y + floor * FLOOR_HEIGHT;
    boxes.push({ x, y: y + BALCONY_HEIGHT / 2, z, w, h: BALCONY_HEIGHT, d, color });
    top = y + BALCONY_HEIGHT;
  }
  // Una sola caja de colisión para toda la columna de balcones
  if (top > bottom) colliders.push({ x, y: bottom, z, w, h: top - bottom, d });
}

function addAwning(base, side, color, boxes) {
  const s = SIDES[side];
  const half = (s.x ? base.w : base.d) / 2;
  const reach = (AWNING_DEPTH / 2) * Math.cos(AWNING_TILT);
  boxes.push({
    x: base.x + s.x * (half + reach),
    y: base.y + FLOOR_HEIGHT * 0.8 - (AWNING_DEPTH / 2) * Math.sin(AWNING_TILT),
    z: base.z + s.z * (half + reach),
    w: faceWidth(base, side) * 0.9, h: m(0.08), d: AWNING_DEPTH,
    yaw: s.yaw, tilt: AWNING_TILT,
    color: new THREE.Color(color),
  });
}

// Baranda alrededor de un techo
function addRailing(block, boxes) {
  const top = block.y + block.h + RAILING_HEIGHT / 2;
  const t = m(0.06);
  const w = block.w - m(0.45); // justo por dentro de la cornisa
  const d = block.d - m(0.45);
  for (const k of [-1, 1]) {
    boxes.push({ x: block.x, y: top, z: block.z + (k * (d - t)) / 2, w, h: RAILING_HEIGHT, d: t, color: DARK_METAL });
    boxes.push({ x: block.x + (k * (w - t)) / 2, y: top, z: block.z, w: t, h: RAILING_HEIGHT, d, color: DARK_METAL });
  }
}

function addRoofDetails(type, roof, random, boxes, cylinders, colliders) {
  const top = roof.y + roof.h;
  const taken = [];
  // Busca un lugar libre en el techo para algo de cierto radio
  const spot = (radius) => {
    const mx = roof.w / 2 - radius - m(0.5);
    const mz = roof.d / 2 - radius - m(0.5);
    if (mx <= 0 || mz <= 0) return null;
    for (let tries = 0; tries < 10; tries++) {
      const x = roof.x + random.range(-mx, mx);
      const z = roof.z + random.range(-mz, mz);
      if (taken.every((t) => Math.hypot(t.x - x, t.z - z) > t.radius + radius)) {
        taken.push({ x, z, radius });
        return { x, z };
      }
    }
    return null;
  };

  const railing = type !== TOWER && random.chance(0.35);
  if (railing) addRailing(roof, boxes);

  // Tanque de agua de ~1000 litros sobre una base de hierro
  const TANK = { base: m(1.4), baseH: m(0.4), r: m(0.6), h: m(1.3) };
  if (type !== HOUSE && random.chance(0.55)) {
    const p = spot(m(0.8));
    if (p) {
      boxes.push({ x: p.x, y: top + TANK.baseH / 2, z: p.z, w: TANK.base, h: TANK.baseH, d: TANK.base, color: DARK_METAL });
      cylinders.push({ x: p.x, y: top + TANK.baseH, z: p.z, r: TANK.r, h: TANK.h, color: new THREE.Color(random.pick(TANK_COLORS)) });
      colliders.push({ x: p.x, y: top, z: p.z, w: TANK.base, h: TANK.baseH + TANK.h, d: TANK.base });
    }
  }

  // Equipos de aire acondicionado
  const AC = { w: m(0.95), h: m(0.6), d: m(0.7) };
  const units = random.int(railing ? 2 : 4);
  for (let i = 0; i < units; i++) {
    const p = spot(m(0.6));
    if (!p) break;
    boxes.push({ x: p.x, y: top + AC.h / 2, z: p.z, ...AC, color: AC_COLOR });
    colliders.push({ x: p.x, y: top, z: p.z, ...AC });
  }

  // Antena con travesaño
  if (random.chance(type === TOWER ? 0.6 : 0.15)) {
    const p = spot(m(0.4));
    if (p) {
      const height = random.range(m(2.5), m(5));
      cylinders.push({ x: p.x, y: top, z: p.z, r: m(0.05), h: height, color: DARK_METAL });
      boxes.push({ x: p.x, y: top + height * 0.75, z: p.z, w: m(1.1), h: m(0.05), d: m(0.05), color: DARK_METAL });
    }
  }
}

function createBodies(bodies) {
  const geometry = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const shop = new Float32Array(bodies.length);
  const entrance = new Float32Array(bodies.length * 2);
  const blank = new Float32Array(bodies.length);
  const mesh = new THREE.InstancedMesh(geometry, createFacadeMaterial(), bodies.length);
  const matrix = new THREE.Matrix4();
  bodies.forEach((b, i) => {
    mesh.setMatrixAt(i, matrix.makeScale(b.w, b.h, b.d).setPosition(b.x, b.y, b.z));
    mesh.setColorAt(i, b.color);
    shop[i] = b.shop;
    entrance.set(b.entrance, i * 2);
    blank[i] = b.blank;
  });
  geometry.setAttribute('aShop', new THREE.InstancedBufferAttribute(shop, 1));
  geometry.setAttribute('aEntrance', new THREE.InstancedBufferAttribute(entrance, 2));
  geometry.setAttribute('aBlank', new THREE.InstancedBufferAttribute(blank, 1));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'edificios';
  return mesh;
}

function createDetailBoxes(boxes) {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  // Brillo propio de noche de cada caja (luz de la entrada, carteles); 0 en el resto
  geometry.setAttribute('aGlow', new THREE.InstancedBufferAttribute(new Float32Array(boxes.map((b) => b.glow ?? 0)), 1));
  const material = new THREE.MeshLambertMaterial();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLights = lightUniforms.uLights;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uLights;\nvarying float vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow * uLights;');
  };
  material.customProgramCacheKey = () => 'detail-glow';
  const mesh = new THREE.InstancedMesh(geometry, material, boxes.length);
  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ'; // primero se inclina, después se gira hacia su lado
  boxes.forEach((b, i) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(b.tilt ?? 0, b.yaw ?? 0, 0);
    dummy.scale.set(b.w, b.h, b.d); // en las cajas giradas: w = a lo ancho de la cara, d = hacia afuera
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, b.color);
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'detalles (cajas)';
  return mesh;
}

function createCylinders(cylinders) {
  const geometry = new THREE.CylinderGeometry(1, 1, 1, 8).translate(0, 0.5, 0);
  const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial(), cylinders.length);
  const matrix = new THREE.Matrix4();
  cylinders.forEach((c, i) => {
    mesh.setMatrixAt(i, matrix.makeScale(c.r, c.h, c.r).setPosition(c.x, c.y, c.z));
    mesh.setColorAt(i, c.color);
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'detalles (cilindros)';
  return mesh;
}
