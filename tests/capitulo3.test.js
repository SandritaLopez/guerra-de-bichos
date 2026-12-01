// Pruebas en Node del capítulo 3: el plano del laboratorio
// (src/laboratorio-plano.js), el guion (src/capitulo3.js), las hojas
// (src/hojas.js) y los ciempiés (src/ciempies.js): npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScript } from '../src/guion.js';
import { STEPS, LOGS, REACH, POLLEN_START, BIG_SCREEN_TEXT } from '../src/capitulo3.js';
import {
  ROOMS, DOORS, WALLS, LINTELS, CEILINGS, BEDS, RECIELO_BED, PLAQUE, PLAQUE_BOARD, PLAQUE_VIEW, ARMORED_PLANT, PATIO_BEDS, DESK, SCREEN, BIG_SCREEN,
  TABLES, CHAIRS, FLOOR_COMPUTERS, LEAVES, LEAVES_CENTER, PIPES, VENTS, START, RETRY, FLOOR_Y, ORIGIN,
  roomAt, inLab, inCentipedeZone, wallBetween, route,
} from '../src/laboratorio-plano.js';
import { createLeaves, LEAVES as LEAF } from '../src/hojas.js';
import { createCentipedeBrain, CENTIPEDE } from '../src/ciempies.js';
import { SIZES } from '../src/bee.js';
import { CHAPTERS, createCollection } from '../src/coleccion.js';
import { CITY_SIZE } from '../src/city.js';

const GIANT = SIZES.giant.radius;
const L = (x, z) => ({ x: ORIGIN.x + x, z: ORIGIN.z + z }); // de local al mundo
// ¿Un círculo de radio r en (x, z) choca con alguna caja (a la altura y)?
const hits = (x, z, r, y = FLOOR_Y + 1.5, boxes = WALLS) => boxes.some((b) => y > b.y - r && y < b.y + b.h + r
  && Math.max(Math.abs(x - b.x) - b.w / 2, 0) ** 2 + Math.max(Math.abs(z - b.z) - b.d / 2, 0) ** 2 < r * r);
const center = (r) => ({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 });

// --- Plano -------------------------------------------------------------------------------

test('el laboratorio está afuera de la ciudad, al este, y no toca nada de ella', () => {
  for (const r of Object.values(ROOMS)) assert.ok(r.x0 > CITY_SIZE / 2 + 20, 'pasando el borde de la ciudad');
  for (const r of Object.values(ROOMS)) assert.ok(inLab(center(r).x, center(r).z));
  assert.ok(!inLab(0, 0));
});

test('las salas son amplias: pasillo largo y jardín grande', () => {
  const { hall, garden } = ROOMS;
  assert.ok(hall.z1 - hall.z0 >= 30, 'el pasillo, de 30 m o más');
  assert.ok((garden.x1 - garden.x0) * (garden.z1 - garden.z0) >= 1400, 'el jardín, mucho más grande que antes (28 × 24 m)');
  assert.ok(garden.ceiling >= 12, 'techo de vidrio alto: se ve la noche');
});

test('las puertas dejan pasar a la abeja gigante y no se puede salir volando por arriba', () => {
  for (const [key, d] of Object.entries(DOORS)) {
    assert.ok(!hits(d.x, d.z, GIANT, FLOOR_Y + 2), `la puerta ${key} está tapada`);
    // Arriba de la puerta, el dintel cierra hasta el techo más alto de las dos salas
    const top = Math.max(...key.split('-').map((n) => ROOMS[n].ceiling));
    for (let y = 5; y < top; y += 0.5) assert.ok(hits(d.x, d.z, 0.06, FLOOR_Y + y, [...WALLS, ...LINTELS]), `${key} abierta a ${y} m`);
  }
  for (let z = ROOMS.hall.z0 - 2; z <= ROOMS.hall.z1 + 2; z += 0.5) assert.ok(!hits(ORIGIN.x, z, GIANT), `pasillo z = ${z}`);
  // Cada sala tiene techo (los del jardín y el patio no se ven)
  for (const [name, r] of Object.entries(ROOMS)) {
    const c = CEILINGS.find((b) => b.room === name);
    assert.ok(c && Math.abs(c.y - (FLOOR_Y + r.ceiling)) < 0.01);
    assert.ok(r.ceiling >= 2 * GIANT + SIZES.giant.eyeMin, 'la abeja gigante entra de alto');
  }
  assert.ok(hits(ROOMS.arrival.x0, ROOMS.arrival.z0 + 5, 0.1));
  assert.ok(hits(ROOMS.patio.x1, ROOMS.patio.z0 + 5, 0.1));
});

test('cada cosa está en su sala', () => {
  assert.equal(roomAt(START.x, START.z), 'arrival');
  assert.equal(roomAt(RETRY.x, RETRY.z), 'office');
  for (const q of [SCREEN, DESK, ...TABLES, ...CHAIRS, ...FLOOR_COMPUTERS]) assert.equal(roomAt(q.x, q.z), 'office');
  assert.ok(Math.abs(BIG_SCREEN.x - ROOMS.office.x1) < 0.5 && BIG_SCREEN.y + 1.3 < FLOOR_Y + ROOMS.office.ceiling, 'la pantalla enorme, en la pared, arriba de la computadora');
  for (const b of BEDS) assert.equal(roomAt(b.x, b.z), 'garden');
  assert.equal(roomAt(PLAQUE.x, PLAQUE.z), 'garden');
  assert.ok(Math.hypot(PLAQUE.x - RECIELO_BED.x, PLAQUE.z - RECIELO_BED.z) < 3.5, 'la placa, junto al cantero vacío');
  assert.deepEqual(PLAQUE.text, ['Flor Recielo.', 'La esperanza de la humanidad']);
  // Las hojas, en el patio de las plantas (no junto a la computadora)
  for (const l of [...LEAVES, ARMORED_PLANT, ...PATIO_BEDS]) assert.equal(roomAt(l.x, l.z), 'patio');
  for (const l of LEAVES) assert.ok(Math.hypot(l.x - LEAVES_CENTER.x, l.z - LEAVES_CENTER.z) < REACH.leaves);
  assert.ok(Math.hypot(LEAVES_CENTER.x - SCREEN.x, LEAVES_CENTER.z - SCREEN.z) > 10);
  // La pantalla se alcanza desde afuera del escritorio
  assert.ok(SCREEN.x - (DESK.x - DESK.w / 2 - GIANT) < REACH.screen);
});

test('los ciempiés bajan lejos de la oficina: hay tiempo para reaccionar', () => {
  const office = DOORS['garden-office'];
  for (const v of VENTS) {
    assert.ok(inCentipedeZone(v.x, v.z), `ducto (${v.x}, ${v.z})`);
    assert.ok(Math.hypot(v.x - office.x, v.z - office.z) >= 8, `ducto a ${Math.hypot(v.x - office.x, v.z - office.z).toFixed(1)} m de la oficina`);
    assert.ok(!hits(v.x, v.z, 0.4, FLOOR_Y + 0.3));
    for (const p of PIPES) assert.ok(Math.hypot(v.x - p.x, v.z - p.z) > 1.5);
  }
  // A 3 m/s, el más cercano tarda más de 3 s en llegar a la puerta de la oficina
  const nearest = Math.min(...VENTS.map((v) => Math.hypot(v.x - office.x, v.z - office.z)));
  assert.ok(nearest / CENTIPEDE.speed > 2.5);
});

test('los caños salen de las paredes de la sala de llegada', () => {
  assert.equal(PIPES.length, 2);
  for (const p of PIPES) assert.equal(roomAt(p.x + p.dir.x * 0.6, p.z + p.dir.z * 0.6), 'arrival');
});

test('las paredes tapan la vista entre salas, pero no dentro de una', () => {
  const corner = L(-8, -36); // rincón de la sala de llegada
  const hall = L(0, -10);
  const office = L(27, 18);
  assert.ok(wallBetween(corner, hall));
  assert.ok(wallBetween(hall, office));
  assert.ok(!wallBetween(L(0, -33), L(0, -1)), 'a lo largo del pasillo');
  assert.ok(!wallBetween(L(-15, 5), L(15, 30)), 'dentro del jardín');
});

test('la ruta pasa por las puertas, en orden', () => {
  // Del fondo de la sala de llegada a la oficina: primero, la puerta del pasillo
  const a = route(L(0, -45), L(27, 18));
  assert.ok(Math.abs(a.z - (ORIGIN.z - 34)) < 2 && Math.abs(a.x - ORIGIN.x) < 0.1);
  // Del jardín a la oficina: la puerta de la oficina
  const b = route(L(-10, 10), L(27, 18));
  assert.ok(Math.abs(b.x - (ORIGIN.x + 20)) < 2);
  // En la misma sala, derecho
  assert.deepEqual(route(L(-10, 10), L(10, 30)), L(10, 30));
});

// --- Guion -------------------------------------------------------------------------------

test('el guion recorre los 8 pasos en orden y termina chiquita en un tubo', () => {
  assert.deepEqual(STEPS.map((s) => s.id), ['jardin', 'cantero', 'computadora', 'hojas', 'salir', 'alarma', 'ciempies-llegan', 'escape']);
  const script = createScript(STEPS);
  const state = {
    position: { x: 0, y: 0, z: 0 }, size: 'small', inGarden: false, scenesDone: {}, logsRead: false,
    leavesTaken: false, alarm: false, inPipe: false,
  };
  const ids = [];
  const run = () => {
    for (const e of script.update(state, 0.1)) ids.push(e.type === 'step' ? e.step.id : 'fin');
  };
  run();
  run();
  assert.deepEqual(ids, ['jardin'], 'sin cumplir nada no avanza');
  state.inGarden = true; run();
  state.scenesDone.cantero = true; run();
  state.logsRead = true; run();
  state.leavesTaken = true; run();
  state.alarm = true; run();
  state.scenesDone.pantalla = true; run();
  state.scenesDone.ciempies = true; run();
  state.inPipe = true; state.size = 'giant'; run();
  assert.equal(ids.at(-1), 'escape', 'gigante no entra al tubo');
  state.size = 'small'; run();
  assert.deepEqual(ids, [...STEPS.map((s) => s.id), 'fin']);
});

test('los mensajes, los escritos y la pantalla enorme son los del documento', () => {
  const messages = STEPS.filter((s) => s.message).map((s) => s.message);
  assert.equal(messages.length, 5);
  assert.ok(messages.includes('¡Ciempiés! Usa una hoja con F y escápate chiquita por los tubos.'));
  assert.ok(STEPS.find((s) => s.id === 'hojas').message.includes('patio'));
  assert.deepEqual(BIG_SCREEN_TEXT.calm, {
    title: ['No hay amenazas en el área'],
    sensors: 'Sensores: 1 abeja aliada detectada · Sistema en espera',
  });
  assert.deepEqual(BIG_SCREEN_TEXT.alarm, {
    title: ['Se aproxima una infestación de bichos.', '¡Abandonar el lugar urgente!'],
    sensors: 'Sensores: 37 detecciones hostiles',
  });
  assert.equal(LOGS.length, 5);
  assert.ok(LOGS[3].includes('dentro de una cúpula de su panal'));
  assert.ok(LOGS[0].includes('laboratorio central'));
  assert.equal(POLLEN_START, 6);
});

test('la colección del capítulo 3 tiene los escritos y las hojas', () => {
  const chapter = CHAPTERS.find((c) => c.number === 3);
  assert.deepEqual(chapter.items.map((i) => i.id), ['escritos', 'hojas']);
  const collection = createCollection();
  assert.ok(collection.add('hojas'));
  assert.equal(collection.add('hojas'), null, 'se consigue una sola vez');
  assert.equal(CHAPTERS.find((c) => c.number === 4).title, 'La ciudad de noche');
});

// --- Hojas -------------------------------------------------------------------------------

test('cada hoja da 6 s de invisibilidad; no se gasta otra mientras dura', () => {
  const leaves = createLeaves();
  assert.equal(leaves.left, 3);
  assert.equal(LEAF.seconds, 6);
  assert.equal(leaves.use(), 'used');
  assert.ok(leaves.invisible);
  assert.equal(leaves.use(), 'busy');
  assert.equal(leaves.left, 2);
  let ended = 0;
  for (let t = 0; t < 70; t++) if (leaves.update(0.1) === 'ended') ended++;
  assert.equal(ended, 1);
  assert.ok(!leaves.invisible);
  leaves.use();
  assert.ok(leaves.cancel(), 'al chocar con un bicho se termina antes');
  assert.ok(!leaves.invisible);
  leaves.use();
  leaves.cancel();
  assert.equal(leaves.use(), 'empty');
  leaves.reset();
  assert.equal(leaves.left, 3);
  assert.equal(createLeaves({ count: 0 }).use(), 'empty', 'en el capítulo 3, sin hojas hasta tomarlas');
});

// --- Ciempiés ----------------------------------------------------------------------------

const HALL_VENT = VENTS.find((v) => !v.glass);
const options = { floorY: FLOOR_Y, inZone: (x, z) => inCentipedeZone(x, z), blocked: wallBetween, route, random: () => 0.5 };
function landed(vent = HALL_VENT) {
  const brain = createCentipedeBrain(vent, options);
  brain.drop();
  const far = { x: ORIGIN.x + 27, y: 1, z: ORIGIN.z + 33, r: GIANT, invisible: false };
  for (let t = 0; t < 80 && brain.mode === 'drop'; t++) brain.update(0.1, far);
  return brain;
}

test('el ciempiés baja del ducto, espera y, con la caza, persigue y atrapa a la abeja quieta', () => {
  const brain = createCentipedeBrain(HALL_VENT, options);
  assert.equal(brain.mode, 'hidden');
  assert.ok(!brain.touches({ x: HALL_VENT.x, y: 1, z: HALL_VENT.z }, 1), 'escondido no toca');
  const b = landed();
  assert.equal(b.mode, 'wait');
  assert.ok(Math.abs(b.head.y - (FLOOR_Y + CENTIPEDE.base)) < 0.01);
  const bee = { ...L(0, -4), y: FLOOR_Y + 2.5, r: GIANT, invisible: false };
  b.hunt(bee);
  let caught = false;
  for (let t = 0; t < 100 && !caught; t++) caught = b.update(0.1, bee).some((e) => e.type === 'caught');
  assert.ok(caught, 'la alcanza aunque esté en el aire (se para sobre la cola)');
});

test('pasa de sala en sala por las puertas: desde la llegada llega hasta la oficina', () => {
  const b = landed(VENTS.find((v) => v.z < ORIGIN.z - 35));
  const bee = { ...L(27, 18), y: FLOOR_Y + 1.5, r: GIANT, invisible: false };
  b.hunt(bee);
  let caught = false;
  for (let t = 0; t < 600 && !caught; t++) {
    caught = b.update(0.1, bee).some((e) => e.type === 'caught');
    assert.ok(inCentipedeZone(b.head.x, b.head.z, 0), `salió: (${b.head.x.toFixed(1)}, ${b.head.z.toFixed(1)})`);
  }
  assert.ok(caught);
});

test('a la sala de llegada no entra por 15 s; después entra detrás de ella', () => {
  const b = landed();
  const bee = { ...L(0, -42), y: FLOOR_Y + 1.5, r: GIANT, invisible: false };
  const inArrival = (x, z) => roomAt(x, z) === 'arrival';
  assert.ok(b.keepOut(inArrival, 15));
  b.hunt(bee);
  for (let t = 0; t < 149; t++) {
    assert.ok(!b.update(0.1, bee).some((e) => e.type === 'caught'));
    assert.ok(!inArrival(b.head.x, b.head.z), `entró a los ${(t / 10).toFixed(1)} s`);
  }
  assert.ok(Math.hypot(b.head.x - ORIGIN.x, b.head.z - (ORIGIN.z - 34)) < 4, 'espera en la puerta');
  let caught = false;
  for (let t = 0; t < 100 && !caught; t++) caught = b.update(0.1, bee).some((e) => e.type === 'caught');
  assert.ok(!b.keptOut);
  assert.ok(caught, 'pasados los 15 s, entra y la alcanza');
  // Uno que ya estaba adentro no cambia
  const inside = landed(VENTS.find((v) => v.z < ORIGIN.z - 35));
  assert.equal(inside.keepOut(inArrival, 15), false);
});

test('a la abeja invisible no la ve: la busca donde la vio y después da vueltas', () => {
  const b = landed();
  const bee = { ...L(0, -4), y: FLOOR_Y + 1.5, r: GIANT, invisible: true };
  b.hunt(bee);
  b.update(0.1, bee);
  assert.equal(b.mode, 'search');
  for (let t = 0; t < 150; t++) b.update(0.1, bee);
  assert.equal(b.mode, 'wander');
  const events = b.update(0.1, { ...bee, invisible: false, x: b.head.x + 2, z: b.head.z });
  assert.ok(events.some((e) => e.type === 'spot'));
  assert.equal(b.mode, 'hunt');
});

test('tocar un ciempiés estando invisible avisa (y la hoja se termina)', () => {
  const b = landed();
  const bee = { x: b.head.x, y: b.head.y, z: b.head.z, r: 0.06, invisible: true };
  assert.ok(b.update(0.1, bee).some((e) => e.type === 'touch'));
});

test('no entra al patio de las plantas ni ve a través de las paredes', () => {
  const b = landed();
  const patio = { ...L(27, 33), y: 1.5, r: GIANT, invisible: false };
  b.update(0.1, patio);
  b.hunt(patio);
  b.update(0.1, patio);
  assert.equal(b.mode, 'search', 'desde el pasillo no la ve');
  // Va hasta la puerta del patio (y desde ahí la ve), pero no entra ni la alcanza
  for (let t = 0; t < 400; t++) {
    const events = b.update(0.1, patio);
    assert.ok(!events.some((e) => e.type === 'caught'));
    assert.notEqual(roomAt(b.head.x, b.head.z), 'patio');
  }
});

test('congelado por el canto o frenado por el polen, no se mueve', () => {
  for (const stop of ['freeze', 'pollen']) {
    const b = landed();
    const bee = { ...L(0, -4), y: 1.5, r: GIANT, invisible: false };
    b.hunt(bee);
    if (stop === 'freeze') b.freeze(5);
    else b.hitByPollen();
    const before = { ...b.head };
    for (let t = 0; t < 20; t++) b.update(0.1, bee);
    assert.ok(Math.hypot(b.head.x - before.x, b.head.z - before.z) < 1e-6, stop);
  }
  assert.ok(CENTIPEDE.speed > SIZES.small.speed && CENTIPEDE.speed < SIZES.giant.speed, 'más rápido que la chiquita, más lento que la gigante');
});

test('escena del cantero: la abeja se acerca hasta delante de la placa, un poco más arriba, y la placa mira hacia arriba', () => {
  // Cerca (antes se quedaba en la puerta del jardín, a ~15 m) y del lado de la entrada (sur)
  const d = Math.hypot(PLAQUE_VIEW.x - PLAQUE.x, PLAQUE_VIEW.y - PLAQUE_BOARD.y, PLAQUE_VIEW.z - PLAQUE.z);
  assert.ok(d < 2.5, `a ${d.toFixed(2)} m de la placa`);
  assert.ok(PLAQUE_VIEW.z < PLAQUE.z - 0.5, 'delante de la placa, del lado de la entrada');
  assert.ok(PLAQUE_VIEW.y > PLAQUE_BOARD.y + 0.4, 'por encima del tablero: la lee desde arriba');
  assert.equal(roomAt(PLAQUE_VIEW.x, PLAQUE_VIEW.z), 'garden');
  // El tablero, inclinado hacia arriba: su cara (que mira al sur, -z) gira hacia el cielo
  assert.ok(PLAQUE_BOARD.tilt > 0.3 && PLAQUE_BOARD.tilt < 1.2);
  const normal = { y: Math.sin(PLAQUE_BOARD.tilt), z: -Math.cos(PLAQUE_BOARD.tilt) };
  const toView = { y: PLAQUE_VIEW.y - PLAQUE_BOARD.y, z: PLAQUE_VIEW.z - PLAQUE.z };
  const len = Math.hypot(toView.y, toView.z);
  assert.ok(normal.y > 0, 'mira hacia arriba (antes, hacia abajo)');
  assert.ok((normal.y * toView.y + normal.z * toView.z) / len > 0.95, 'de frente a la abeja');
  // Sin nada en el camino desde la puerta del jardín hasta ahí (salvo la placa, que queda delante)
  const door = DOORS['hall-garden'];
  for (const b of BEDS) {
    const inPath = Math.abs(b.x - door.x) < b.w / 2 + 0.5 && b.z - b.d / 2 < PLAQUE_VIEW.z && b.z + b.d / 2 > door.z;
    assert.ok(!inPath, 'ningún cantero en el camino');
  }
});
