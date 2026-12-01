// Pruebas en Node del capítulo 4: el guion y los números (src/capitulo4.js), el
// mar de bichos (src/enjambre.js), el camino del ciempiés gigante, la Reina
// (el cerebro de src/mariposa.js con sus números), la torre de la Reina
// (src/buildings.js) y lo que se sumó a la abeja y las hojas: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScript } from '../src/guion.js';
import {
  STEPS, REACH, CLASSES, SWARM_TOTAL, SIGHT, GIANT, QUEEN, SONG_FREEZE, POLLEN_START, LEAVES_START, LEAVES_EXTRA,
  ENDING, WALL_CENTIPEDES, WALL_WALK, TITANS, PLAZA_TITANS, SLEEPER, START_BUILDING, START_ROOF, GIANT_SCENE, TERRACE, DOME, DOME_ENERGY, LILY_HINT, SLEEPER_LEAVE, sleeperLeavePath,
  seesBee, underLamp, createGiantPath, createGiantBrain, giantRoute, startSpot, planTerrace,
} from '../src/capitulo4.js';
import { planSwarm, createSwarmBrain, createSolidGrid, EYES, wallPath } from '../src/enjambre.js';
import { planTitans } from '../src/titanes.js';
import { createButterflyBrain } from '../src/mariposa.js';
import { mergeTower, raiseBuilding } from '../src/buildings.js';
import { createSleepingBug, BEETLE_SIZE } from '../src/bichos.js';
import { createLeaves } from '../src/hojas.js';
import { createBee, SIZES, SHIFT, ENERGY } from '../src/bee.js';
import { CHAPTERS, createCollection } from '../src/coleccion.js';
import { createRandom } from '../src/random.js';
import { QUEEN_TOWER } from '../src/city.js';

// --- Guion ---------------------------------------------------------------------------------

test('capítulo 4: los mensajes de la Colmena son los de historia-y-capitulos.md', () => {
  const messages = STEPS.filter((s) => s.message).map((s) => s.message);
  assert.deepEqual(messages, [
    '¡Todos los bichos saben lo que buscas! La luz de la torre más alta es la Recielo. Si te ven, te persiguen. Chiquita, les cuesta más verte.',
    '¡Sube rápido a la terraza!',
    'Es la Reina. Hazla chocar contra la antena o el tanque de agua, y cuando esté mareada, pégale las alas con polen.',
    'Hay un bicho dormido frente a la cúpula. Despiértalo con el canto de aves.',
    '¡Ahora! Hazte chiquita, entra a la cúpula y libera la Recielo.',
  ]);
  assert.equal(STEPS[0].summary, 'Llega a la torre');
  // Ya no se monta al ciempiés gigante: su escena va aparte, fuera de los pasos
  assert.deepEqual(STEPS.filter((s) => s.scene).map((s) => s.scene), ['reina']);
  assert.ok(!STEPS.some((s) => ['montar', 'viaje', 'gigante'].includes(s.id)));
  assert.ok(!STEPS.some((s) => /efecto de las hojas|monta|lomo/.test(s.message ?? '')));
});

test('capítulo 4 completo, de punta a punta, con estados de juego', () => {
  const script = createScript(STEPS);
  const state = {
    moved: false, swarmReady: false, scenesDone: {}, nearTower: false, onTerrace: false,
    queenStuck: false, sleeperAwake: false, flowerReached: false,
  };
  const seen = [];
  let ended = false;
  const run = () => {
    for (const e of script.update(state, 1 / 60)) {
      if (e.type === 'step') seen.push(e.step.id);
      else ended = true;
    }
  };
  run(); // calma
  run(); // quieta: no pasa nada
  assert.deepEqual(seen, ['calma']);
  state.moved = true; run(); // aparecen los bichos
  run(); // todavía aparecen
  assert.deepEqual(seen, ['calma', 'aparecen']);
  state.swarmReady = true; run(); // el aviso
  run(); // vuela hacia la torre
  assert.equal(seen.at(-1), 'avisa');
  state.nearTower = true; run(); // al pie de la torre: «¡Sube rápido a la terraza!»
  state.onTerrace = true; run(); // la escena de la Reina
  state.scenesDone.reina = true; run(); // batalla
  state.queenStuck = true; run(); // el bicho dormido
  state.flowerReached = true; run(); // (con el dormilón delante no se llega a la flor)
  assert.equal(seen.at(-1), 'dormilon');
  state.sleeperAwake = true; run(); // la cúpula
  assert.ok(!ended);
  run();
  assert.deepEqual(seen, STEPS.map((s) => s.id));
  assert.ok(ended);
});

test('capítulo 4: si llega a la terraza sin pasar por el pie de la torre, el guion no se traba', () => {
  const script = createScript(STEPS, { from: 2 }); // el aviso
  const state = { scenesDone: {}, onTerrace: true };
  const seen = [];
  for (let k = 0; k < 10; k++) for (const e of script.update(state, 1 / 60)) if (e.type === 'step') seen.push(e.step.id);
  assert.deepEqual(seen, ['avisa', 'subir', 'reina']);
});

test('el dormilón: el canto siempre alcanza (al pegarle las alas a la Reina, si no le queda, se recarga uno)', () => {
  const step = STEPS.find((s) => s.id === 'dormilon');
  assert.equal(step.unlock, 'song');
  assert.ok(SLEEPER.scale > 1, 'más grande que el del capítulo 1');
  assert.ok(REACH.song >= 10, 'el canto llega hasta el dormilón');
});

// El edificio de la esquina noreste del parque (B-4-4-0: x = 95, z = 99, 12 × 20 m, 2 pisos)
const startLot = () => ({
  id: START_BUILDING.id, type: 'casa', floors: 2, x: 95, y: 0.15, z: 99, w: 12, h: 6, d: 20,
  blocks: [{ x: 95, y: 0.15, z: 99, w: 12, h: 6, d: 20 }], streetSides: ['-z', '-x'], partySides: ['+x', '+z'],
});

test('el arranque: en la terraza del edificio de la punta noreste del parque, subido para ver por encima de los árboles', () => {
  assert.equal(START_BUILDING.id, 'B-4-4-0');
  const building = raiseBuilding(startLot(), START_BUILDING.floors);
  assert.equal(building.floors, 5);
  assert.equal(building.h, 15);
  assert.equal(building.blocks[0].h, 15);
  assert.ok(building.bareRoof, 'la terraza, libre');
  const start = startSpot(building);
  // En la esquina de la terraza que da al parque (al suroeste del edificio)
  assert.ok(start.x > 75 && start.z > 75, 'afuera del parque, en la punta noreste');
  assert.ok(Math.abs(start.x - (95 - 6 + START_ROOF.inset)) < 1e-9 && Math.abs(start.z - (99 - 10 + START_ROOF.inset)) < 1e-9);
  assert.ok(Math.abs(start.y - (15.15 + START_ROOF.above)) < 1e-9, 'sobre la terraza');
  assert.ok(start.y > 12, 'por encima de los árboles del parque');
  // Ahí los bichos no la perciben (un rato para mirar); en la calle de abajo, sí
  assert.ok(start.on(start));
  assert.ok(!start.on({ x: start.x, y: 1, z: start.z }));
  assert.ok(!start.on({ x: start.x - 20, y: start.y, z: start.z }));
  // La escena del ciempiés gigante, en la punta suroeste del parque (en el camino)
  assert.ok(GIANT_SCENE.at.x < -60 && GIANT_SCENE.at.z < -60);
});

test('capítulo 4: los números de la propuesta', () => {
  assert.equal(POLLEN_START, 6);
  assert.equal(LEAVES_START, 3);
  assert.equal(LEAVES_EXTRA, 2);
  assert.deepEqual(SONG_FREEZE, { beetle: 2, rhino: 2, butterfly: 5, centipede: 5, wasp: 0 });
  assert.ok(REACH.flower >= 1 && REACH.flower <= 2, 'la flor, a 1 o 2 m');
  assert.equal(ENDING.length, 6);
  assert.equal(ENDING[0], 'Al romperse la cúpula, la Flor Recielo empezó a absorber el exceso de oxígeno y el aire volvió a ser como antes.');
  assert.equal(ENDING.at(-1), 'Abejas y humanos conviven bajo un nuevo cielo.');
});

// --- Mar de bichos -----------------------------------------------------------------------

test('el mar de bichos: 5 clases, con los números de la propuesta', () => {
  // (30 de noviembre: menos ciempiés, pero gigantes y todos en las paredes; antes eran 1.010 bichos)
  assert.equal(SWARM_TOTAL, 890);
  assert.deepEqual(Object.fromEntries(Object.entries(CLASSES).map(([k, c]) => [k, c.count])), {
    beetle: 450, rhino: 30, butterfly: 150, centipede: 60, wasp: 200,
  });
  assert.deepEqual(Object.fromEntries(Object.entries(CLASSES).map(([k, c]) => [k, c.see])), {
    beetle: 12, rhino: 20, butterfly: 18, centipede: 10, wasp: 25,
  });
  assert.equal(CLASSES.beetle.speed, 4);
  assert.equal(CLASSES.butterfly.speed, 6);
  assert.equal(CLASSES.wasp.speed, 9);
  assert.equal(SIGHT.near, 30);
  assert.equal(SIGHT.nearMax, 40);
  assert.equal(SIGHT.chasers, 5);
  assert.equal(SIGHT.alert, 1);
  assert.equal(SIGHT.lose, 3);
});

test('ser vista: un cono hacia adelante; chiquita, desde la mitad; bajo un farol, desde 1,5 veces', () => {
  const bug = { x: 0, y: 0, z: 0, fx: 0, fz: 1 };
  const bee = (z, more = {}) => ({ x: 0, y: 0, z, small: false, invisible: false, riding: false, lit: false, ...more });
  assert.ok(seesBee(bug, 12, bee(11)));
  assert.ok(!seesBee(bug, 12, bee(13)));
  assert.ok(!seesBee(bug, 12, bee(-8)), 'detrás no la ve');
  assert.ok(!seesBee(bug, 12, bee(7, { small: true })), 'chiquita: desde 6 m');
  assert.ok(seesBee(bug, 12, bee(5.5, { small: true })));
  assert.ok(seesBee(bug, 12, bee(17, { lit: true })), 'bajo un farol: desde 18 m');
  assert.ok(!seesBee(bug, 12, bee(5, { invisible: true })), 'con una hoja, no');
  assert.ok(!seesBee(bug, 12, bee(5, { riding: true })), 'en el lomo del ciempiés, no');
  assert.ok(underLamp([{ x: 0, y: 0.15, z: 0 }], { x: 3, y: 4, z: 2 }));
  assert.ok(!underLamp([{ x: 0, y: 0.15, z: 0 }], { x: 9, y: 4, z: 0 }));
});

// Una ciudad de prueba: una fila de edificios a cada lado de las calles
function fakeCity() {
  const buildings = [];
  for (const x of [-200, -120, -40, 40, 120, 200]) {
    for (const z of [-120, -40, 40, 120, 200]) {
      const h = 26 + ((x + z) & 15); // (todos de 26 m o más: sirven para los escarabajos gigantes)
      const block = { x, y: 0.15, z, w: 20, h, d: 20 };
      buildings.push({ id: `${x},${z}`, x, z, w: 20, d: 20, blocks: [block], streetSides: ['-z', '+x'] });
    }
  }
  return { buildings, isClosed: (x, z) => Math.max(Math.abs(x), Math.abs(z)) < 20 };
}
const TOWER = { x0: -130.4, x1: -113, z0: 9, z1: 27.6 };

test('planSwarm: cada clase en su lugar; nadie en la torre ni junto al cartel', () => {
  const city = fakeCity();
  const start = { x: -40, z: -240 };
  const bugs = planSwarm({ ...city, start, tower: TOWER, random: createRandom('prueba') });
  assert.equal(bugs.length, SWARM_TOTAL);
  const kinds = {};
  for (const b of bugs) kinds[`${b.cls}:${b.kind}`] = (kinds[`${b.cls}:${b.kind}`] ?? 0) + 1;
  assert.deepEqual(kinds, {
    'beetle:street': 450, 'rhino:corner': 30, 'butterfly:air': 150,
    'centipede:wallDown': 40, 'centipede:wallWatch': 20, 'wasp:orbit': 60, 'wasp:patrol': 140,
  });
  // Los de ambiente no persiguen
  assert.ok(bugs.filter((k) => k.kind === 'wallDown' || k.kind === 'wallWatch').every((k) => k.calm));
  assert.ok(bugs.filter((k) => k.kind !== 'wallDown' && k.kind !== 'wallWatch').every((k) => !k.calm));
  // Las avispas de la torre le dan vueltas por afuera de la terraza
  const cx = (TOWER.x0 + TOWER.x1) / 2;
  const cz = (TOWER.z0 + TOWER.z1) / 2;
  for (const b of bugs.filter((k) => k.kind === 'orbit')) assert.ok(Math.hypot(b.cx - cx, b.cz - cz) < 1 && b.radius >= 15);
  // Junto al cartel no hay ninguno en la calle (la ciudad parece vacía)
  const brain = createSwarmBrain(bugs);
  brain.appear(0.01, () => 0.5);
  brain.update(0.05, { x: 0, y: 500, z: 0, r: 1 });
  for (const b of bugs.filter((k) => k.kind === 'street')) assert.ok(Math.hypot(b.hx - start.x, b.hz - start.z) > 50);
});

// Un mar de prueba: n bichos de una clase, quietos en el aire, mirando a la abeja
function hovering(cls, n, at) {
  const bugs = planSwarm({ ...fakeCity(), start: { x: 999, z: 999 }, tower: TOWER, random: createRandom('x') })
    .filter((b) => b.cls === cls).slice(0, n);
  for (const [k, b] of bugs.entries()) Object.assign(b, { kind: 'air', cx: at.x + k * 0.8, cz: at.z, cy: at.y, radius: 0.01, w: 0, a0: Math.PI });
  return bugs;
}

test('los cercanos: se frenan 1 s con los ojos encendidos, después persiguen (hasta 5 a la vez)', () => {
  const bugs = hovering('butterfly', 9, { x: 0, y: 10, z: 0 });
  const brain = createSwarmBrain(bugs);
  brain.appear(0.01, () => 0);
  const bee = { x: 2, y: 10, z: 8, r: 1, small: false, invisible: false, riding: false, lit: false };
  // (miran hacia −z al dar la vuelta: la abeja tiene que estar delante)
  for (const b of bugs) { b.cz = 12; }
  let events = [];
  for (let k = 0; k < 3; k++) events.push(...brain.update(0.02, bee));
  const spotted = bugs.filter((b) => b.state === 'alert').length;
  assert.ok(spotted > 0, 'la vieron');
  assert.equal(brain.chasers, 0, 'todavía no persiguen');
  for (let k = 0; k < 60; k++) events.push(...brain.update(1 / 60, bee));
  assert.equal(brain.chasers, SIGHT.chasers, 'persiguen 5');
  assert.ok(bugs.some((b) => b.state === 'watch'), 'los demás se quedan mirando');
  assert.ok(events.some((e) => e.type === 'chase'));
  // Con una hoja la pierden enseguida
  bee.invisible = true;
  brain.update(1 / 60, bee);
  assert.equal(brain.chasers, 0);
});

test('perseguir: si no la ven 3 s, vuelven a su movimiento simple; si la alcanzan, la atrapan', () => {
  const bugs = hovering('wasp', 1, { x: 0, y: 20, z: 12 });
  const brain = createSwarmBrain(bugs);
  brain.appear(0.01, () => 0);
  const bee = { x: 0, y: 20, z: 4, r: 1, small: false, invisible: false, riding: false, lit: false };
  let caught = false;
  for (let k = 0; k < 240 && !caught; k++) caught = brain.update(1 / 60, bee).some((e) => e.type === 'caught');
  assert.ok(caught, 'una avispa (9 m/s) alcanza a la abeja quieta');
  brain.calm();
  assert.equal(bugs[0].state, 'return');
  // Lejos (más de 1,5 veces lo que ve): la pierde a los 3 s
  const far = hovering('wasp', 1, { x: 0, y: 20, z: 12 });
  const b2 = createSwarmBrain(far);
  b2.appear(0.01, () => 0);
  const bee2 = { x: 0, y: 20, z: 6, r: 1, small: false, invisible: false, riding: false, lit: false };
  for (let k = 0; k < 70; k++) b2.update(1 / 60, bee2);
  assert.equal(far[0].state, 'chase');
  bee2.z = -200;
  for (let k = 0; k < 60 * 2.5; k++) b2.update(1 / 60, bee2);
  assert.equal(far[0].state, 'chase', 'a los 2,5 s todavía la busca');
  for (let k = 0; k < 60; k++) b2.update(1 / 60, bee2);
  assert.equal(far[0].state, 'return');
});

test('el canto: 5 s a mariposas y ciempiés, 2 s a escarabajos; a las avispas, nada', () => {
  const bugs = [...hovering('butterfly', 1, { x: 0, y: 5, z: 0 }), ...hovering('wasp', 1, { x: 2, y: 5, z: 0 })];
  const brain = createSwarmBrain(bugs);
  brain.appear(0.01, () => 0);
  brain.update(0.05, { x: 0, y: 500, z: 0, r: 1 });
  assert.equal(brain.freeze({ x: 0, y: 5, z: 0 }, REACH.song, SONG_FREEZE), 1);
  assert.equal(bugs[0].frozen, 5);
  assert.equal(bugs[1].frozen, 0);
});

test('la grilla de edificios dice si un punto está adentro', () => {
  const solid = createSolidGrid([{ x: 10, y: 0, z: 10, w: 8, h: 30, d: 8 }]);
  assert.equal(solid(10, 5, 10), 30);
  assert.equal(solid(10, 31, 10), null);
  assert.equal(solid(20, 5, 10), null);
});

// --- Ciempiés gigante ----------------------------------------------------------------------

test('el ciempiés gigante: sale del mar, pasa por el cruce de x = −80 y z = −80 y se detiene frente a la torre', () => {
  const towerX = (TOWER.x0 + TOWER.x1) / 2;
  const path = createGiantPath(towerX);
  const p = {};
  path.pointAt(0, p);
  assert.ok(p.y < -10, 'arranca hundido en el mar');
  assert.ok(Math.abs(p.x + 160) <= GIANT.lane + 0.01);
  path.pointAt(path.stopAt, p);
  assert.ok(Math.abs(p.x - towerX) < 0.01 && Math.abs(p.z) <= GIANT.lane + 0.01 && p.y === 0, 'frente a la torre, en la calle de z = 0');
  // Pasa por el cruce
  let closest = Infinity;
  for (let s = 0; s < path.stopAt; s += 0.5) {
    path.pointAt(s, p);
    closest = Math.min(closest, Math.hypot(p.x + 80, p.z + 80));
  }
  assert.ok(closest < 4);
  // Por las calles del camino (a lo sumo un carril de la línea del medio)
  const route = giantRoute(towerX);
  for (let s = 40; s < path.stopAt; s += 1) {
    path.pointAt(s, p);
    const off = Math.min(...route.slice(1).map(([x, z], k) => {
      const [ax, az] = route[k];
      const t = Math.max(0, Math.min(1, ((p.x - ax) * (x - ax) + (p.z - az) * (z - az)) / ((x - ax) ** 2 + (z - az) ** 2)));
      return Math.hypot(p.x - ax - (x - ax) * t, p.z - az - (z - az) * t);
    }));
    assert.ok(off <= GIANT.lane * 1.5, `s = ${s}`);
  }
  // Unos 100 s por sentido a 4 m/s
  const oneWay = path.stopAt / GIANT.speed;
  assert.ok(oneWay > 90 && oneWay < 125, `${oneWay.toFixed(0)} s`);
  // El camino es cerrado: vuelve al principio
  path.pointAt(path.length - 0.01, p);
  const q = path.pointAt(0, {});
  assert.ok(Math.hypot(p.x - q.x, p.z - q.z) < 0.1);
});

test('el ciempiés gigante se detiene 10 s frente a la torre, una vez por vuelta, y sigue', () => {
  const path = createGiantPath(-121.7);
  const brain = createGiantBrain(path);
  brain.start(path.stopAt - 4);
  const events = [];
  for (let k = 0; k < 60 * 3; k++) { const e = brain.update(1 / 60); if (e) events.push(e); }
  assert.deepEqual(events, ['stopped']);
  assert.ok(brain.stopped);
  assert.equal(brain.s, path.stopAt);
  for (let k = 0; k < 60 * 9; k++) brain.update(1 / 60);
  assert.ok(!brain.stopped, 'a los 10 s sigue');
  assert.ok(brain.s > path.stopAt);
  // Al volver a ponerlo antes de la torre, se detiene otra vez
  brain.set(path.stopAt - 2);
  let again = false;
  for (let k = 0; k < 60; k++) again = brain.update(1 / 60) === 'stopped' || again;
  assert.ok(again);
  assert.equal(GIANT.length, 40);
  assert.equal(GIANT.speed, 4);
  assert.equal(GIANT.stop, 10);
});

// --- Reina Avispa -------------------------------------------------------------------------

test('la Reina: más rápida que la abeja gigante y más lenta que la gigante acelerando', () => {
  assert.ok(QUEEN.speed > SIZES.giant.speed && QUEEN.speed < SIZES.giant.speed * 2);
  assert.equal(QUEEN.dizzy, 4);
  assert.equal(QUEEN.stuck, 8);
  assert.equal(QUEEN.slow, 3);
});

test('la Reina se marea al chocar contra la antena y, mareada, el polen le pega las alas al piso', () => {
  const antenna = { x: 0, z: 6, r: 0.9 };
  const brain = createButterflyBrain({
    blockers: [antenna], bounds: { x0: -9, x1: 9, z0: -9, z1: 9 }, floorY: 60, params: QUEEN, open: () => false,
  });
  brain.appear({ x: 0, y: 63, z: -6 }, { x: 0, y: 0, z: 1 });
  brain.startChase();
  assert.equal(brain.hitByPollen(), 'slowed', 'sin marear, solo se frena');
  // La abeja, detrás de la antena: la Reina va derecho y choca
  const bee = { x: 0, y: 63, z: 9, fx: 0, fz: -1, r: 1 };
  let crashed = false;
  for (let k = 0; k < 300 && !crashed; k++) crashed = brain.update(1 / 60, bee).includes('crash');
  assert.ok(crashed);
  assert.equal(brain.mode, 'dizzy');
  assert.equal(brain.hitByPollen(), 'stuck');
  for (let k = 0; k < 60; k++) brain.update(1 / 60, bee);
  assert.equal(brain.mode, 'stuck');
  assert.ok(brain.pos.y < 60.5, 'pegada al piso de la terraza');
});

// --- Torre, abeja, hojas y colección --------------------------------------------------------

test('la torre de la Reina: dos edificios vecinos frente a la costanera se unen en una torre de 20 pisos (60 m)', () => {
  assert.deepEqual(QUEEN_TOWER, { ids: ['B-1-0-2', 'B-1-0-3'], floors: 20 });
  const lot = (id, x, w) => ({
    id, type: 'departamentos', floors: 6, x, y: 0.15, z: -221, w, h: 18, d: 19.8, front: '-z', streetSides: ['-z'], partySides: ['-x', '+x'],
    blocks: [{ x, y: 0.15, z: -221, w, h: 18, d: 19.8 }], shop: null, awningSide: null, balconySides: ['-z'],
  });
  const tower = mergeTower(lot('B-1-0-2', -125.1, 11.8), lot('B-1-0-3', -113.8, 10.8), 20);
  assert.equal(tower.id, 'B-1-0-2');
  assert.equal(tower.floors, 20);
  assert.equal(tower.h, 60);
  assert.equal(tower.blocks.length, 1, 'sin retiro: la terraza ocupa toda la planta');
  assert.ok(Math.abs(tower.w - 22.6) < 0.01);
  // Sin medianeras: las cuatro caras con ventanas (en el capítulo 1 se veía lisa
  // desde el bulevar); abajo, la pared de cada vecino tapa la suya
  assert.deepEqual(tower.partySides, [], 'ventanas en las cuatro caras');
  assert.ok(tower.entrance, 'con puerta de entrada');
  assert.ok(tower.streetSides.includes(tower.entrance.side), 'la puerta da a la calle');
  assert.deepEqual(tower.balconySides, []);
  assert.ok(tower.bareRoof);
  // Cerca de la playa, y lejos del cartel de ERA (x = −40), la alcantarilla (x = 30) y el atasco (al norte)
  assert.ok(tower.z < -200 && tower.x + tower.w / 2 < -100);
});

test('las hojas: 3 al empezar y 2 sueltas que se suman', () => {
  const leaves = createLeaves({ count: LEAVES_START, max: LEAVES_START + LEAVES_EXTRA });
  assert.equal(leaves.left, 3);
  assert.equal(leaves.use(), 'used');
  assert.equal(leaves.give(1), 1);
  assert.ok(leaves.invisible, 'sumar una hoja no corta la que está en uso');
  assert.equal(leaves.give(5), 2);
  assert.equal(leaves.left, 5);
});

test('el final: la abeja se achica sola, sin Shift y sin energía', () => {
  const bee = createBee({ size: 'giant', energy: 0, canShrink: true });
  assert.equal(bee.shift(), SHIFT.TIRED);
  assert.equal(bee.shrinkNow(), SHIFT.SHRINK);
  bee.update(0.6, { sheltered: true });
  assert.equal(bee.size, 'small');
  assert.equal(bee.shrinkNow(), null);
});

test('la colección: en el capítulo 4, la Flor Recielo', () => {
  assert.deepEqual(CHAPTERS[3].items.map((i) => i.id), ['recielo']);
  const c = createCollection();
  assert.equal(c.add('recielo').item.name, 'Flor Recielo');
});

// --- Cambios del 30 de noviembre (después de la primera prueba) -------------------------

test('los ciempiés de las paredes: bajan por la fachada, doblan y siguen por la calle, como un tren; tocarlos es que te atrapen', () => {
  // (30 de noviembre, tercera prueba: antes no terminaban de bajar y quedaban chocando contra el piso)
  const bugs = planSwarm({ ...fakeCity(), start: { x: 999, z: 999 }, tower: TOWER, random: createRandom('x') })
    .filter((b) => b.cls === 'centipede').slice(0, 8);
  const brain = createSwarmBrain(bugs); // (el piso, en y = 0)
  brain.appear(0.01, () => 0);
  const far = { x: 0, y: 500, z: 0, r: 1 };
  brain.update(0.05, far);
  brain.update(0.05, far);
  const down = bugs.find((b) => b.kind === 'wallDown');
  assert.equal(down.spots.length, WALL_WALK.spots, 'tiene otras fachadas donde volver a aparecer');
  const size = CLASSES.centipede.size * down.big;
  const step = size / (WALL_WALK.segments + 0.6);
  const off = WALL_WALK.belly * down.big;
  const amp = WALL_WALK.wave * down.big;
  // Desde el borde de la terraza, con la cabeza recién asomada
  down.s = 0;
  const spot0 = down.spots[0];
  const head = () => ({ x: down.chain[0], y: down.chain[1], z: down.chain[2], fy: down.chain[4] });
  const trail = []; // por donde pasó la cabeza
  let onWall = false;
  let turned = false;
  let respawned = false;
  for (let k = 0; k < 3000 && !respawned; k++) {
    brain.update(0.1, far);
    if (down.spot !== 0) { respawned = true; break; }
    const h = head();
    trail.push(h);
    // En la pared: baja derecho, pegada a la fachada
    if (down.s > down.path.wallAt(spot0.top - 1) && down.s < down.path.wallAt(4)) {
      onWall = true;
      assert.ok(h.fy < -0.95, 'cabeza abajo');
      const fromWall = (h.x - spot0.fx) * spot0.nx + (h.z - spot0.fz) * spot0.nz;
      assert.ok(Math.abs(fromWall - off) < 0.01, 'pegada a la fachada');
    }
    // Abajo dobló: la cabeza ya camina por la calle mientras la cola sigue en la pared
    if (Math.abs(h.y - off) < 0.01 && Math.abs(h.fy) < 0.05) {
      const tail = down.chain[WALL_WALK.segments * 10 + 4];
      if (tail < -0.9) turned = true;
      assert.ok(h.y >= 0, 'no se mete en el piso');
    }
    // El cuerpo pasa por donde pasó la cabeza: nunca gira sobre su centro
    if (k % 25 === 0 && trail.length > 60) {
      for (let i = 1; i <= WALL_WALK.segments; i++) {
        const o = i * 10;
        if (!down.chain[o + 9] || down.s - i * step < 0.5) continue; // (los que siguen en la terraza)
        const p = { x: down.chain[o], y: down.chain[o + 1], z: down.chain[o + 2] };
        const near = Math.min(...trail.map((t) => Math.hypot(t.x - p.x, t.y - p.y, t.z - p.z)));
        assert.ok(near < amp * 1.6 + 0.3, `segmento ${i}: a ${near.toFixed(2)} m del camino de la cabeza`);
      }
    }
  }
  assert.ok(onWall, 'bajó por la fachada');
  assert.ok(turned, 'abajo dobló hacia la calle');
  // Al alejarse por la calle vuelve a aparecer arriba de otra fachada
  assert.ok(respawned);
  const spot1 = down.spots[1];
  brain.update(0.1, far);
  assert.ok(Math.abs(down.chain[1] - (spot1.top + off)) < 1.5 && Math.hypot(down.chain[0] - spot1.fx, down.chain[2] - spot1.fz) < 1.5, 'la cabeza, en el borde de la otra terraza');
  assert.ok(down.scale < 0.5, 'aparece de a poco');
  // Los que vigilan, quietos en la pared
  const watch = bugs.find((b) => b.kind === 'wallWatch');
  if (watch) {
    const y = watch.y;
    brain.update(2, far);
    assert.ok(Math.abs(watch.y - y) < 1e-6, 'los que vigilan, quietos');
  }
  // Nunca persiguen, pero si la abeja toca cualquier parte del cuerpo, la atrapan
  assert.ok(bugs.every((b) => b.calm && b.state === 'idle'));
  const o = 8 * 10; // un segmento de atrás
  const b = bugs.find((k) => k.scale > 0.9 && k.chain[o + 9]);
  const at = { x: b.chain[o], y: b.chain[o + 1], z: b.chain[o + 2], r: 1 };
  assert.ok(brain.update(0.01, at).some((e) => e.type === 'caught' && e.bug === b));
  assert.ok(!brain.update(0.01, { ...at, invisible: true }).some((e) => e.type === 'caught'), 'con una hoja, no');
  assert.ok(!brain.update(0.01, { ...at, riding: true }).some((e) => e.type === 'caught'), 'en una terraza segura, no');
});

test('el camino de los ciempiés de las paredes: por la terraza, el borde, la fachada y la calle, siempre con la espalda hacia afuera', () => {
  const spot = { fx: 10, fz: 0, nx: 1, nz: 0, top: 30, avail: 15, dir: 1 };
  const size = 24;
  const path = wallPath(spot, size, () => 0.15);
  const off = WALL_WALK.belly * (size / CLASSES.centipede.size);
  const p = {};
  path.sample(path.start, p);
  assert.ok(Math.abs(p.x - (10 - 15)) < 1e-9 && Math.abs(p.y - (30 + off)) < 1e-9 && p.uy > 0.99, 'en la terraza, panza abajo');
  path.sample(path.wallAt(20), p);
  assert.ok(Math.abs(p.y - 20) < 1e-6 && Math.abs(p.x - (10 + off)) < 1e-6 && p.fy < -0.99 && p.ux > 0.99, 'en la fachada: baja, con la espalda hacia afuera');
  path.sample(path.end, p);
  assert.ok(Math.abs(p.y - (0.15 + off)) < 1e-9 && p.uy > 0.99, 'en la calle');
  assert.ok(Math.abs(p.x - (10 + off + WALL_WALK.out)) < 1e-6, `se alejó de la pared (${p.x.toFixed(2)})`);
  assert.ok(p.z > WALL_WALK.along, 'y siguió por la calle');
  assert.ok(Math.abs(p.fz - 1) < 1e-6, 'a lo largo de la calle');
});

test('escarabajos gigantes en las terrazas: entre 4 y 6, de 15 a 20 m, asomados al borde, cerca del camino', () => {
  assert.ok(TITANS.count >= 4 && TITANS.count <= 6);
  const city = fakeCity();
  const route = [[-40, -240], [-80, -80], [-80, 0], [-121.7, 0]];
  const titans = planTitans({ buildings: city.buildings, route, random: createRandom('titanes') });
  assert.ok(titans.length >= 4 && titans.length <= TITANS.count, `${titans.length}`);
  for (const t of titans) {
    assert.ok(t.size >= 15 && t.size <= 20);
    const b = city.buildings.find((k) => k.id === t.id);
    const roof = b.blocks[0];
    assert.ok(roof.y + roof.h >= TITANS.minTop);
    assert.equal(t.y, roof.y + roof.h, 'sobre la terraza');
    // La cabeza asoma del borde de la terraza
    const head = { x: t.x + Math.sin(t.yaw) * t.size * 0.5, z: t.z + Math.cos(t.yaw) * t.size * 0.5 };
    const out = Math.abs(head.x - roof.x) > roof.w / 2 || Math.abs(head.z - roof.z) > roof.d / 2;
    assert.ok(out, 'sobresale del borde');
  }
  for (const a of titans) for (const b of titans) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= TITANS.apart - 0.01);
});

test('ojos por clase: el rojo queda solo para las luces de alerta', () => {
  const c = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
  const [br, bg] = c(EYES.beetle);
  assert.ok(bg > br, 'escarabajos: verde');
  const [cr, cg, cb] = c(EYES.centipede);
  assert.ok(cr > cg && cg > 120 && cb < 80, 'ciempiés: naranja');
  const [wr, wg, wb] = c(EYES.wasp);
  assert.ok(wr > 200 && wg > 200 && wb < 120, 'avispas: amarillo');
});

test('el camino del ciempiés gigante sabe a qué distancia está cada punto (para sacar los autos)', () => {
  const path = createGiantPath(-121.7);
  assert.ok(path.distanceTo(-160, -135) < 4, 'la calle de x = −160 es parte del camino');
  assert.ok(path.distanceTo(-120, -135) > 30);
});

// --- Cambios del 30 de noviembre (segunda prueba) ---------------------------------------

test('ciempiés de las paredes: gigantes, repartidos, algunos a la vista al arrancar', () => {
  const start = { x: -40, z: -240 };
  const view = { x: 0, z: 1 }; // (mira hacia +z)
  const routeDistance = (x, z) => Math.abs(x + 40); // (un camino de prueba: la calle de x = −40)
  const city = fakeCity();
  const bugs = planSwarm({ ...city, start, tower: TOWER, random: createRandom('x'), routeDistance, view });
  const walls = bugs.filter((b) => b.cls === 'centipede');
  assert.equal(walls.length, CLASSES.centipede.count);
  // Gigantes, sin pasarse del alto de la fachada, y cada uno sabe en qué edificio está
  for (const b of walls) {
    const size = b.big * CLASSES.centipede.size;
    const base = city.buildings.find((k) => k.id === b.bid).blocks[0];
    assert.ok(size <= WALL_CENTIPEDES.size[1] + 1e-6 && size <= base.h - 1 + 1e-6, `${size}`);
    assert.ok(size >= Math.min(WALL_CENTIPEDES.size[0], base.h - 1) - 1e-6);
    assert.ok(b.y0 - size / 2 >= base.y - 1e-6 && b.y1 + size / 2 <= base.y + base.h + 1e-6, 'adentro de la fachada');
  }
  assert.ok(WALL_CENTIPEDES.size[0] >= 18, 'mucho más grandes que antes (10 a 15 m)');
  // Repartidos: en muchas manzanas, no amontonados
  const blocks = new Set(walls.map((b) => b.bid.split(',')[0]));
  assert.ok(blocks.size >= 5, `${blocks.size}`);
  // Los primeros que bajan se ven al arrancar: delante y mirando hacia el arranque
  const down = bugs.filter((b) => b.kind === 'wallDown');
  const seen = down.slice(0, WALL_CENTIPEDES.inView).filter((b) => {
    const dx = b.sx - start.x;
    const dz = b.sz - start.z;
    const d = Math.hypot(dx, dz);
    return (dx * view.x + dz * view.z) / d > Math.cos((WALL_CENTIPEDES.viewCone * Math.PI) / 180) && (-dx * b.nx - dz * b.nz) / d > 0.3;
  });
  assert.ok(seen.length >= 2, `${seen.length} se ven al arrancar`);
  for (const b of down) assert.ok(b.walk >= WALL_CENTIPEDES.speed[0] && b.walk <= WALL_CENTIPEDES.speed[1]);
  // Con los ojos bien encendidos
  const brain = createSwarmBrain(down);
  brain.appear(0.01, () => 0);
  brain.update(0.05, { x: 0, y: 500, z: 0, r: 1 });
  brain.update(0.05, { x: 0, y: 500, z: 0, r: 1 });
  assert.ok(down.every((b) => b.alert === WALL_CENTIPEDES.eyes));
});

test('escarabajos gigantes en la Plaza Central: 3, de 10 a 12 m, caminan alrededor de la fuente, se detienen, chocan y se van', async () => {
  const { planPlazaTitans, createTitans } = await import('../src/titanes.js');
  const plan = planPlazaTitans({ random: createRandom('plaza') });
  assert.equal(plan.length, PLAZA_TITANS.count);
  for (const t of plan) assert.ok(t.size >= 10 && t.size <= 12);
  const titans = createTitans(plan, { floorAt: () => 0.2 });
  // Antes de que la abeja se mueva no están (y no chocan)
  titans.update(1);
  assert.ok(titans.colliders.every((c) => c.h === 0));
  titans.show();
  const before = plan.map((t) => [t.x, t.z]);
  titans.update(10); // (en 10 s camina por lo menos 4: cada vuelta, 14 s caminando y 6 detenido)
  plan.forEach((t, i) => {
    assert.ok(Math.abs(Math.hypot(t.x, t.z) - PLAZA_TITANS.radius) < 1e-6, 'en su círculo');
    assert.ok(Math.hypot(t.x - before[i][0], t.z - before[i][1]) > 0.5, 'camina');
    assert.equal(t.y, 0.2, 'en el piso');
    // La caja de choque va con él
    assert.ok(Math.hypot(titans.colliders[i].x - t.x, titans.colliders[i].z - t.z) < t.size * 0.2);
    assert.ok(titans.colliders[i].h > 3);
  });
  // No pisan los bancos ni los faroles de la plaza (a 11,5 m) ni los rinocerontes (a 25 m)
  for (const t of plan) {
    const half = t.size * 0.35;
    assert.ok(PLAZA_TITANS.radius - half > 12 && PLAZA_TITANS.radius + half < 23);
  }
  titans.leave();
  assert.ok(titans.colliders.every((c) => c.h === 0), 'en el final dejan de chocar');
});

test('el dormilón de la terraza: el bicho del capítulo 1, más grande; con el canto se asusta, se corre y deja de tapar', async () => {
  const { createSleepingBug, BEETLE_SIZE } = await import('../src/bichos.js');
  const place = { x: 10, z: 20 };
  const scaredTo = { x: 14, z: 25 };
  const bug = createSleepingBug(place, 60, 0.7, { scale: SLEEPER.scale, scaredTo });
  assert.ok(Math.abs(bug.collider.d - BEETLE_SIZE.length * SLEEPER.scale) < 1e-6, 'más grande');
  assert.equal(bug.collider.angle, 0.7, 'la caja de choque, girada como el bicho');
  assert.ok(bug.collider.h > 0);
  const start = bug.group.position.clone();
  bug.wakeUp();
  assert.ok(bug.awake);
  assert.equal(bug.collider.h, 0, 'ya no tapa la entrada');
  for (let k = 0; k < 60 * 5; k++) bug.update(1 / 60);
  assert.ok(bug.group.visible, 'se queda en la terraza');
  assert.ok(Math.abs(bug.group.position.x - start.x - (scaredTo.x - place.x)) < 1e-6);
  assert.ok(Math.abs(bug.group.position.z - start.z - (scaredTo.z - place.z)) < 1e-6);
  assert.equal(bug.group.position.y, 60, 'no se hunde ni se cae');
});

// --- Cambios del 30 de noviembre (tercera prueba): la terraza de la torre nueva -------------

// La torre de la Reina, como la arma city.js (los dos lotes del medio de la
// manzana al oeste del bulevar, frente a la costanera)
function realTower() {
  const lot = (id, x, w) => ({
    id, type: 'departamentos', floors: 6, x, y: 0.15, z: -221.08, w, h: 18, d: 19.84, front: '-z', streetSides: ['-z'], partySides: ['-x', '+x'],
    blocks: [{ x, y: 0.15, z: -221.08, w, h: 18, d: 19.84 }], shop: null, awningSide: null, balconySides: ['-z'],
  });
  return mergeTower(lot('B-1-0-2', -125.1, 11.8), lot('B-1-0-3', -113.8, 10.8), 20);
}
const sleeperSize = {
  length: BEETLE_SIZE.length * SLEEPER.scale, across: BEETLE_SIZE.across * SLEEPER.scale, height: BEETLE_SIZE.height * SLEEPER.scale,
};

// Como cameraModes.js: ¿la caja de la abeja (medio lado r) se mete en la caja b?
function isInside(b, p, r) {
  if (p.y >= b.y + b.h + r || p.y <= b.y - r) return false;
  if (b.round) return Math.hypot(p.x - b.x, p.z - b.z) < b.w / 2 + r;
  let ox = p.x - b.x;
  let oz = p.z - b.z;
  if (b.angle) {
    const c = Math.cos(b.angle);
    const s = Math.sin(b.angle);
    [ox, oz] = [ox * c - oz * s, ox * s + oz * c];
  }
  const dx = Math.max(Math.abs(ox) - b.w / 2, 0);
  const dz = Math.max(Math.abs(oz) - b.d / 2, 0);
  return dx * dx + dz * dz < r * r;
}

test('la abeja en la terraza de la torre nueva: arranca la escena de la Reina (y ahí los bichos no la atrapan)', () => {
  const tower = realTower();
  const terrace = planTerrace(tower, sleeperSize);
  const { top, rect } = terrace;
  assert.ok(Math.abs(top - 60.15) < 1e-9, 'el piso de la terraza, a 60 m');
  assert.ok(rect.z1 < -200, 'la torre nueva, frente a la costanera');
  // Lugares donde llega la abeja: en el medio de la terraza, recién pasada la
  // baranda y, la gigante, frenada por la baranda del lado de afuera (la causa
  // del 30 de noviembre: ahí no contaba como «en la terraza»)
  const rail = terrace.colliders.find((c) => c.part === 'baranda' && Math.abs(c.z - (rect.z1 - TERRACE.rail.t / 2)) < 1e-9);
  const blocked = { x: tower.x, y: top + 1.6, z: rect.z1 + 0.95 };
  assert.ok(isInside(rail, { ...blocked, z: blocked.z - 0.1 }, 1), 'la gigante, a esa altura, choca con la baranda');
  const places = [
    { x: tower.x + 3, y: top + 2.5, z: tower.z + 4 },
    { x: tower.x, y: top + 1.2, z: rect.z1 - 1.3 },
    blocked,
  ];
  for (const p of places) {
    assert.ok(terrace.onTerrace(p), `en la terraza: ${JSON.stringify(p)}`);
    const script = createScript(STEPS, { from: STEPS.findIndex((s) => s.id === 'subir') });
    const seen = [];
    const state = { scenesDone: {}, onTerrace: terrace.onTerrace(p) };
    for (let k = 0; k < 3; k++) for (const e of script.update(state, 1 / 60)) if (e.type === 'step') seen.push(e.step);
    assert.deepEqual(seen.map((s) => s.id), ['subir', 'reina']);
    assert.equal(seen[1].scene, 'reina', 'arranca la escena de la Reina');
    // Y los bichos no la perciben (cuenta como a resguardo)
    const bee = { ...p, small: false, invisible: false, riding: terrace.onTerrace(p), lit: false };
    assert.ok(!seesBee({ x: p.x, y: p.y, z: p.z + 3, fx: 0, fz: -1 }, 25, bee));
  }
  // Lejos de la torre, muy arriba o al pie, no
  assert.ok(!terrace.onTerrace({ x: tower.x, y: top + 1.6, z: rect.z1 + 6 }));
  assert.ok(!terrace.onTerrace({ x: tower.x, y: top + 20, z: tower.z }));
  assert.ok(!terrace.onTerrace({ x: tower.x, y: 6, z: rect.z1 + 1 }), 'al pie de la torre, no');
});

// Llena por vecinos el aire alrededor de la cúpula (de a cell m) desde un punto
// de la terraza y dice si la abeja (medio lado r) llega a la flor
function reachesFlower(colliders, terrace, r, cell = 0.15) {
  const { top, dome } = terrace;
  const R = dome.radius;
  const x0 = dome.x - R - 1.5;
  const z0 = dome.z - R - 1.5;
  const y0 = top + Math.max(r, 0.1);
  const nx = Math.ceil((2 * R + 5) / cell);
  const nz = Math.ceil((2 * R + 10.5) / cell);
  const ny = Math.ceil((R + 1.2) / cell);
  const at = (i, j, k) => ({ x: x0 + i * cell, y: y0 + k * cell, z: z0 + j * cell });
  // (solo las cajas que tocan la zona)
  const near = colliders.filter((c) => c.h > 0 && c.x + c.w + c.d > x0 - 2 && c.x - c.w - c.d < x0 + nx * cell + 2
    && c.z + c.w + c.d > z0 - 2 && c.z - c.w - c.d < z0 + nz * cell + 2);
  const free = new Uint8Array(nx * ny * nz);
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      for (let k = 0; k < ny; k++) {
        if (!near.some((c) => isInside(c, at(i, j, k), r))) free[(i * nz + j) * ny + k] = 1;
      }
    }
  }
  // Desde la terraza, al este de la cúpula
  const si = Math.round((dome.x + R + 2 - x0) / cell);
  const sj = Math.round((dome.z - z0) / cell);
  const sk = Math.round((2.5 - (y0 - top)) / cell);
  assert.ok(free[(si * nz + sj) * ny + sk], 'el punto de partida está libre');
  const seen = new Uint8Array(nx * ny * nz);
  const queue = [[si, sj, sk]];
  seen[(si * nz + sj) * ny + sk] = 1;
  while (queue.length) {
    const [i, j, k] = queue.pop();
    if (terrace.atFlower(at(i, j, k), r)) return true;
    for (const [di, dj, dk] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const a = i + di; const b = j + dj; const c = k + dk;
      if (a < 0 || b < 0 || c < 0 || a >= nx || b >= nz || c >= ny) continue;
      const id = (a * nz + b) * ny + c;
      if (seen[id] || !free[id]) continue;
      seen[id] = 1;
      queue.push([a, b, c]);
    }
  }
  return false;
}

test('la cúpula de panal: en la esquina de la terraza, con la Recielo adentro y sin abertura arriba', () => {
  const tower = realTower();
  const terrace = planTerrace(tower, sleeperSize);
  const { dome, flower, top, rect } = terrace;
  // En la esquina suroeste, adentro de la terraza
  assert.ok(dome.x - dome.radius > rect.x0 + TERRACE.rail.t && dome.z - dome.radius > rect.z0 + TERRACE.rail.t);
  assert.ok(dome.x < tower.x && dome.z < tower.z, 'la esquina suroeste');
  // La flor, en el medio de la cúpula, en el piso
  assert.equal(flower.x, dome.x);
  assert.equal(flower.z, dome.z);
  assert.equal(flower.y, top);
  assert.ok(terrace.inDome({ x: flower.x, y: top + 0.5, z: flower.z }));
  // Sin abertura arriba: sobre la flor, la cúpula es maciza (el rayo pasa a través)
  const solids = terrace.colliders.filter((c) => c.part === 'cupula');
  for (const y of [1.8, 2.5, 3.2]) assert.ok(solids.some((c) => isInside(c, { x: flower.x, y: top + y, z: flower.z }, 0.01)), `cerrada a ${y} m`);
  // Ya no hay frasco, pedestal, muros ni techito
  assert.ok(!terrace.colliders.some((c) => ['nicho', 'techo', 'vidrio', 'pedestal'].includes(c.part)));
  // Desde arriba de la cúpula no se llega a la flor
  assert.ok(!terrace.atFlower({ x: flower.x, y: top + dome.radius + 0.1, z: flower.z }, SIZES.small.radius));
});

test('la cúpula: una sola entrada, solo para la chiquita, tapada por el dormilón (prueba de recorrido)', () => {
  const tower = realTower();
  const terrace = planTerrace(tower, sleeperSize);
  const { dome, top } = terrace;
  const { entrance } = dome;
  // La entrada: al ras del piso, del lado norte; pasa la chiquita (12 cm) y no la gigante (2 m)
  assert.ok(entrance.z > dome.z && Math.abs(entrance.x - dome.x) < 1e-9, 'del lado norte');
  assert.ok(entrance.w > 4 * SIZES.small.radius && entrance.h > 4 * SIZES.small.radius);
  assert.ok(entrance.w < 2 * SIZES.giant.radius && entrance.h < 2 * SIZES.giant.radius);
  const sleeper = createSleepingBug(terrace.sleeper.at, top, terrace.sleeper.facing, { scale: SLEEPER.scale, scaredTo: terrace.sleeper.away });
  const building = { x: tower.x, y: tower.y, z: tower.z, w: tower.w, h: tower.h, d: tower.d };
  const solids = [building, ...terrace.colliders];
  const small = SIZES.small.radius;
  const giant = SIZES.giant.radius;
  // Dormido: ni la chiquita ni la gigante llegan a la flor
  assert.ok(!reachesFlower([...solids, sleeper.collider], terrace, small), 'con el dormilón dormido, la chiquita no entra');
  assert.ok(!reachesFlower([...solids, sleeper.collider], terrace, giant), 'la gigante tampoco');
  // Sin el dormilón pero con la entrada tapada: no hay otra forma de entrar
  const plug = { x: entrance.x, y: top, z: entrance.z, w: entrance.w + 0.6, h: entrance.h + 0.3, d: 1.2 };
  assert.ok(!reachesFlower([...solids, plug], terrace, small), 'tapada la entrada, no hay otro hueco');
  // Despierto se corre: la chiquita entra y llega a la flor; la gigante no entra
  sleeper.wakeUp();
  assert.ok(reachesFlower([...solids, sleeper.collider], terrace, small), 'despierto, la chiquita llega a la flor');
  assert.ok(!reachesFlower([...solids, sleeper.collider], terrace, giant), 'la gigante no entra');
  // Ya corrido, el dormilón deja lugar delante de la entrada y no se sale de la terraza
  const away = terrace.sleeper.away;
  assert.ok(away.z - sleeperSize.across / 2 > entrance.z + 2, 'deja lugar delante de la entrada');
  assert.ok(away.x + sleeperSize.length / 2 < terrace.rect.x1 && away.z + sleeperSize.across / 2 < terrace.rect.z1);
  assert.ok(terrace.sleeper.at.x - sleeperSize.length / 2 > terrace.rect.x0, 'dormido, tampoco se sale');
  // Donde vuelve la abeja si la atrapa la Reina: en la terraza, lejos de la cúpula y del dormilón
  const edge = terrace.spots.edge;
  assert.ok(terrace.onTerrace({ x: edge.x, y: top + 2.2, z: edge.z }));
  assert.ok(Math.hypot(edge.x - dome.x, edge.z - dome.z) > dome.radius + 3);
  for (const at of [terrace.sleeper.at, away]) {
    assert.ok(Math.abs(edge.x - at.x) > sleeperSize.length / 2 + 1 || Math.abs(edge.z - at.z) > sleeperSize.across / 2 + 1);
  }
  assert.ok(Math.hypot(terrace.spots.far.x - edge.x, terrace.spots.far.z - edge.z) > 10, 'la Reina reaparece lejos de la abeja');
});

test('la cúpula se rompe al llegar chiquita a la flor; los textos dicen «cúpula»', async () => {
  const step = STEPS.find((s) => s.id === 'cupula');
  assert.equal(step.message, '¡Ahora! Hazte chiquita, entra a la cúpula y libera la Recielo.');
  assert.equal(step.summary, 'Entra a la cúpula (chiquita)');
  assert.ok(step.done({ flowerReached: true }) && !step.done({ flowerReached: false }));
  assert.equal(ENDING[0], 'Al romperse la cúpula, la Flor Recielo empezó a absorber el exceso de oxígeno y el aire volvió a ser como antes.');
  const { LOGS } = await import('../src/capitulo3.js');
  assert.ok(LOGS.some((t) => t.includes('La Reina Avispa la guarda dentro de una cúpula de su panal.')));
  // Ningún «frasco» en mensajes, resúmenes, viñetas ni escritos
  const texts = [...STEPS.flatMap((s) => [s.message, s.summary]), ...ENDING, ...LOGS].filter(Boolean);
  assert.ok(!texts.some((t) => /frasco/i.test(t)));
  assert.ok(!STEPS.some((s) => s.id === 'frasco' || s.target === 'frasco'));
  // Adentro, junto a la flor; en la entrada, todavía no
  const terrace = planTerrace(realTower(), sleeperSize);
  const { flower, top, dome } = terrace;
  assert.ok(terrace.atFlower({ x: flower.x + 0.8, y: top + 0.4, z: flower.z }, SIZES.small.radius));
  assert.ok(!terrace.atFlower({ x: dome.entrance.x, y: top + 0.3, z: dome.entrance.z - 0.3 }, SIZES.small.radius));
});

test('energía para la cúpula: al despertar al dormilón, si no le alcanza para achicarse, se recarga; adentro no se gasta', () => {
  assert.equal(STEPS.find((s) => s.id === 'cupula').unlock, 'energy');
  assert.ok(DOME_ENERGY.reserve > ENERGY.minToShrink);
  // Con menos de 15: se recarga lo necesario y ya puede achicarse
  const tired = createBee({ size: 'giant', energy: 4 });
  assert.equal(tired.shift(), SHIFT.TIRED);
  assert.ok(tired.refill(DOME_ENERGY.reserve));
  assert.equal(tired.energy, DOME_ENERGY.reserve);
  assert.equal(tired.shift(), SHIFT.SHRINK);
  // Con lo suficiente, no cambia
  const rested = createBee({ size: 'giant', energy: 60 });
  assert.ok(!rested.refill(DOME_ENERGY.reserve));
  assert.equal(rested.energy, 60);
  // Adentro de la cúpula (a resguardo), chiquita no gasta: nunca queda trabada
  const inside = createBee({ size: 'small', energy: 20 });
  for (let k = 0; k < 60 * 10; k++) inside.update(1 / 60, { sheltered: true, fits: () => false });
  assert.equal(inside.size, 'small');
  assert.equal(inside.energy, 20);
  assert.ok(!inside.stuck);
});

// --- Últimos ajustes: la hoja contra la Reina y el tablero ---------------------------------------

test('la hoja contra la Reina: invisible, la Reina pierde el rastro y la busca sin atacarla; al terminarse, la vuelve a perseguir', () => {
  const brain = createButterflyBrain({
    blockers: [{ x: 0, z: 6, r: 0.9 }], bounds: { x0: -11, x1: 11, z0: -10, z1: 10 }, floorY: 60, params: QUEEN, open: () => false,
  });
  brain.appear({ x: 8, y: 63, z: -8 }, { x: 0, y: 0, z: 1 });
  brain.startChase();
  const bee = { x: -6, y: 62.5, z: -6, fx: 1, fz: 0, r: 1, invisible: false };
  for (let k = 0; k < 30; k++) brain.update(1 / 60, bee);
  assert.equal(brain.mode, 'chase');
  // Se vuelve invisible donde está y se queda quieta ahí: la Reina va hacia ese
  // lugar y da vueltas, pero no la atrapa (aunque pase pegada)
  bee.invisible = true;
  const events = [];
  let closest = Infinity;
  let far = 0;
  for (let k = 0; k < 60 * 6; k++) {
    events.push(...brain.update(1 / 60, bee));
    const d = Math.hypot(brain.pos.x - bee.x, brain.pos.z - bee.z);
    closest = Math.min(closest, d);
    if (k > 60 * 4) far = Math.max(far, d);
  }
  assert.equal(events[0], 'lost');
  assert.equal(brain.mode, 'search');
  assert.ok(!events.includes('caught'), 'buscando, no ataca');
  assert.ok(closest < QUEEN.search.radius * 1.6, 'fue hacia donde la vio por última vez');
  assert.ok(far < QUEEN.search.radius * 2, 'y da vueltas ahí');
  assert.ok(QUEEN.search.speed < 1, 'buscando va más despacio');
  // Buscando, si choca con algo no se marea (la hoja no hace la pelea demasiado fácil)
  const b2 = createButterflyBrain({
    blockers: [{ x: 0, z: 0, r: 0.9 }], bounds: { x0: -11, x1: 11, z0: -10, z1: 10 }, floorY: 60, params: QUEEN, open: () => false,
  });
  b2.appear({ x: 0, y: 63, z: -8 }, { x: 0, y: 0, z: 1 });
  b2.startChase();
  const hidden = { x: 0, y: 63, z: 3, fx: 0, fz: -1, r: 1, invisible: true }; // (detrás de la antena)
  const e2 = [];
  for (let k = 0; k < 60 * 4; k++) e2.push(...b2.update(1 / 60, hidden));
  assert.ok(!e2.includes('crash') && b2.mode === 'search');
  // Se termina la hoja: la vuelve a ver y la persigue hasta atraparla
  bee.invisible = false;
  const back = brain.update(1 / 60, bee);
  assert.deepEqual(back, ['found']);
  assert.equal(brain.mode, 'chase');
  let caught = false;
  for (let k = 0; k < 60 * 10 && !caught; k++) caught = brain.update(1 / 60, bee).includes('caught');
  assert.ok(caught);
});

test('la hoja no cambia a la mariposa del capítulo 2 (sin search, la sigue persiguiendo)', async () => {
  const { BUTTERFLY } = await import('../src/mariposa.js');
  assert.equal(BUTTERFLY.search, undefined);
  const brain = createButterflyBrain({ blockers: [], bounds: { x0: -11, x1: 11, z0: -10, z1: 10 }, floorY: 0, params: BUTTERFLY, open: () => false, random: () => 0.5 });
  brain.appear({ x: 5, y: 2, z: 5 }, { x: 0, y: 0, z: -1 });
  brain.startChase();
  brain.update(1 / 60, { x: -5, y: 2, z: -5, fx: 1, fz: 0, r: 1, invisible: true });
  assert.notEqual(brain.mode, 'search');
});

test('el tablero (todos los capítulos): hojas, polen y energía apilados; el tiempo invisible y el canto, en una segunda línea dentro de su panel', async () => {
  const { readFile } = await import('node:fs/promises');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  // Los tres paneles, dentro del tablero y en orden (de arriba hacia abajo)
  const board = html.slice(html.indexOf('<div id="tablero">'));
  const order = ['id="hojas"', 'id="polen"', 'id="energia"'].map((id) => board.indexOf(id));
  assert.ok(order.every((i) => i > 0) && order[0] < order[1] && order[1] < order[2]);
  // Ningún panel con su propia posición fija (antes, con alturas fijas, se pisaban al crecer)
  for (const id of ['#hojas', '#polen', '#energia']) {
    const rule = html.match(new RegExp(`\\n\\s*${id} \\{([^}]*)\\}`))?.[1] ?? '';
    assert.ok(!/position:\s*fixed/.test(rule), `${id} no va con position: fixed`);
  }
  // Los textos van en su propia línea, a lo ancho del panel, y sin texto no ocupan lugar
  const texts = html.match(/#polen-canto, #hojas-tiempo \{([^}]*)\}/)?.[1] ?? '';
  assert.match(texts, /flex-basis:\s*100%/);
  assert.match(html, /#polen-canto:empty, #hojas-tiempo:empty \{ display: none; \}/);
  assert.match(html, /#polen, #hojas \{[^}]*flex-wrap:\s*wrap/);
});

// --- Correcciones: la playa, el Lirio Lazo, la entrada de la cúpula y el dormilón en el final ---

test('el ciempiés gigante no está en la playa antes de su escena (ni se ve ni choca)', async () => {
  const { createGiantCentipede } = await import('../src/gigante.js');
  // La causa: con la cabeza esperando bajo el mar, la cola quedaba sobre la arena de la orilla
  const path = createGiantPath(GIANT_SCENE.endX);
  const step = GIANT.length / GIANT.segments;
  const tail = path.pointAt(-(GIANT.segments - 1) * step, {});
  assert.ok(tail.y > -1 && tail.z > -300, 'la cola, en la orilla, casi sin hundirse');
  const giant = createGiantCentipede(GIANT_SCENE.endX);
  assert.equal(giant.group.visible, false, 'antes de su escena no se ve');
  assert.ok(!giant.shown);
  assert.ok(giant.colliders.every((c) => c.y < -500), 'ni choca');
  assert.equal(giant.update(1), null);
  assert.ok(giant.colliders.every((c) => c.y < -500), 'y sigue sin estar');
  // En su escena aparece doblando por la calle y desde ahí se ve y choca
  giant.set(GIANT_SCENE.headAt);
  assert.ok(giant.shown && giant.group.visible);
  giant.update(0.1);
  assert.ok(giant.colliders.every((c, i) => Math.abs(c.y - giant.segments[i].y) < 1e-9));
  assert.ok(giant.head.z > -100, 'en la ciudad, no en la playa');
});

test('el Lirio Lazo de la terraza: destellos dorados (como el polen) y el aviso de la Colmena', async () => {
  assert.equal(LILY_HINT.message, 'Es un Lirio Lazo: recarga tu polen.');
  assert.ok(LILY_HINT.reach > REACH.lily, 'avisa antes de llegar a tomarlo');
  // Dorado, como las cargas de polen del tablero, y no turquesa como la Recielo
  const { readFile } = await import('node:fs/promises');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const pip = html.match(/#polen-cargas i\.llena \{ background: #([0-9a-f]{6})/i)[1];
  assert.equal(LILY_HINT.color, parseInt(pip, 16));
  const [r, g, b] = [(LILY_HINT.color >> 16) & 255, (LILY_HINT.color >> 8) & 255, LILY_HINT.color & 255];
  assert.ok(r > 200 && g > 120 && b < 80, 'dorado');
});

test('el dormilón se va en el final: al borde norte, baja por la fachada de la torre, se aleja y se mete bajo tierra', () => {
  const tower = realTower();
  const terrace = planTerrace(tower, sleeperSize);
  const { top, rect } = terrace;
  const from = { x: terrace.sleeper.away.x, y: top, z: terrace.sleeper.away.z };
  const ground = tower.y;
  const path = sleeperLeavePath(from, top, rect.z1, ground);
  const p = {};
  path.sample(0, p);
  assert.ok(Math.hypot(p.x - from.x, p.y - top, p.z - from.z) < 1e-9, 'sale de donde estaba');
  assert.ok(p.uy > 0.99, 'parado en la terraza');
  // Por la fachada norte (la que da a la ciudad): cabeza abajo, la espalda hacia afuera
  let onWall = 0;
  let minY = Infinity;
  for (let s = 0; s <= path.length; s += 0.5) {
    path.sample(s, p);
    minY = Math.min(minY, p.y);
    if (p.y < top - 5 && p.y > ground + 5) {
      onWall++;
      assert.ok(Math.abs(p.z - rect.z1) < 1e-6, 'pegado a la fachada');
      assert.ok(p.fy < -0.99 && p.uz > 0.99, 'cabeza abajo, con la espalda hacia afuera');
    }
  }
  assert.ok(onWall > 50, 'baja toda la fachada');
  // Abajo se aleja de la torre y se mete bajo tierra
  path.sample(path.length, p);
  assert.ok(p.z > rect.z1 + SLEEPER_LEAVE.walk, 'se alejó');
  assert.ok(p.y < ground - SLEEPER_LEAVE.sink + 1e-6 && minY < ground, 'bajo tierra');
  // Tarda unos segundos: mientras la cámara mira la ciudad (antes de las viñetas)
  const seconds = path.length / SLEEPER_LEAVE.speed;
  assert.ok(seconds > 5 && seconds < 16, `${seconds.toFixed(1)} s`);
});
