// Pruebas en Node del capítulo 2: el plano del templo (src/templo-plano.js), el
// guion y las cargas de polen (src/capitulo2.js), la mariposa (src/mariposa.js)
// y los escarabajos (src/escarabajos.js): npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScript } from '../src/guion.js';
import {
  STEPS, POLLEN, LILY_COUNT, REACH, SONG, SONG_USES, RETURN_AWAY, BUTTERFLY_ORDER, NO_POLLEN_MESSAGE,
  createLilyField, createSongCharges, missingMessage, butterflyOrder,
} from '../src/capitulo2.js';
import {
  TEMPLE, INNER, CLEAR, ROOF_Y, PORTAL, COLUMNS, COLUMN, PALMS, LILIES, HOLES, PIPES, START, BEETLE_PATHS, BUTTERFLY_SPAWNS,
  HALLS, COURTS, GUARD, SUN, holeAbove, inTemple, inOpen, hitBlocker, segmentBlocked, clearSpotNear,
} from '../src/templo-plano.js';
import { createButterflyBrain, BUTTERFLY } from '../src/mariposa.js';
import { createBeetleBrain, separateBeetles, paceGuards, BEETLE, BEETLE_GAP } from '../src/escarabajos.js';
import { PLAZA_NAME } from '../src/park.js';
import { SIZES } from '../src/bee.js';

const inside = (p, margin = 0) => p.x > INNER.x0 + margin && p.x < INNER.x1 - margin && p.z > INNER.z0 + margin && p.z < INNER.z1 - margin;

// --- Plano -------------------------------------------------------------------------------

const lanes = BEETLE_PATHS.filter((p) => p.r === undefined);
const guards = BEETLE_PATHS.filter((p) => p.r !== undefined);

test('el templo ocupa la mitad oeste del parque, sin tocar la Plaza Central ni sus bancos', () => {
  assert.ok(PLAZA_NAME);
  const park = 75; // medio lado del parque
  assert.ok(CLEAR.x0 > -park && CLEAR.z0 > -park && CLEAR.z1 < park, 'adentro del parque');
  // Los bancos de la plaza están a 11,5 m de la fuente (1,8 m de largo): el pórtico no llega
  assert.ok(TEMPLE.x1 + PORTAL.depth < -11.5 - 1.2);
  // Bastante más grande que el primero (56 × 40 m)
  assert.ok((TEMPLE.x1 - TEMPLE.x0) * (TEMPLE.z1 - TEMPLE.z0) > 3 * 56 * 40);
});

test('hay salas con columnas y patios abiertos sin columnas, y la mariposa va más rápido en los patios', () => {
  assert.equal(HALLS.length, 2);
  assert.equal(COURTS.length, 2);
  for (const c of COLUMNS) assert.ok(!inOpen(c.x, c.z), `columna (${c.x}, ${c.z}) en un patio`);
  for (const court of COURTS) assert.ok(court.z1 - court.z0 >= 19);
  assert.ok(BUTTERFLY.openFactor > 1);
  assert.ok(BUTTERFLY.speed * BUTTERFLY.openFactor > 7, 'en el patio alcanza a la abeja gigante si no acelera');
});

test('entre columnas queda lugar para pasar gigante (2 m de ancho)', () => {
  const giant = 2;
  for (const a of COLUMNS) {
    for (const b of COLUMNS) {
      if (a === b) continue;
      const gap = Math.hypot(a.x - b.x, a.z - b.z) - COLUMN.base * 2 * 1.04;
      assert.ok(gap > giant + 1, `entre (${a.x}, ${a.z}) y (${b.x}, ${b.z}) quedan ${gap.toFixed(2)} m`);
      // Arriba, entre capiteles
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) - COLUMN.capital * 2 > giant);
    }
    // Entre una columna y una palmera (la gigante pasa por encima de las losas rotas)
    for (const p of PALMS) assert.ok(Math.hypot(a.x - p.x, a.z - p.z) - COLUMN.base * 1.04 - p.radius * 1.05 > giant);
  }
});

test('hay 8 Lirios Lazo, numerados, cada uno de un color, repartidos y lejos de columnas, palmeras y pasillos de escarabajos', () => {
  assert.equal(LILIES.length, 8);
  assert.equal(LILY_COUNT, 8);
  assert.deepEqual(LILIES.map((l) => l.number), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(new Set(LILIES.map((l) => l.color)).size, 8, 'colores distintos');
  assert.equal(new Set(LILIES.map((l) => l.colorName)).size, 8);
  for (const l of LILIES) {
    assert.ok(inside(l, 1), `lirio ${l.number} dentro del templo`);
    assert.equal(hitBlocker(l, 1.2), null, `lirio ${l.number} sin columnas ni palmeras encima`);
    for (const path of lanes) assert.ok(Math.abs(l.z - path.z0) > BEETLE.width, `lirio ${l.number} fuera del pasillo z=${path.z0}`);
  }
  // Repartidos: ninguno a menos de 15 m de otro, y en los cuatro sectores
  for (const a of LILIES) for (const b of LILIES) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 15);
  for (const band of [...HALLS, ...COURTS]) assert.ok(LILIES.some((l) => l.z >= band.z0 && l.z <= band.z1));
});

test('en el centro del patio grande, un lirio rodeado de escarabajos', () => {
  const big = COURTS.reduce((a, b) => (b.z1 - b.z0 > a.z1 - a.z0 ? b : a));
  const lily = LILIES.find((l) => l.x === GUARD.x && l.z === GUARD.z);
  assert.ok(lily && lily.open);
  assert.ok(Math.abs(lily.z - (big.z0 + big.z1) / 2) < 1 && Math.abs(lily.x - (INNER.x0 + INNER.x1) / 2) < 1, 'en el centro');
  assert.equal(guards.length, 3);
  for (const g of guards) assert.ok(g.r - BEETLE.width / 2 > 2.2, 'dejan lugar para tomar el lirio');
});

test('cada lirio de las salas está bajo un haz de luz: su agujero en el techo está adentro y no lo tapa ningún capitel', () => {
  assert.ok(LILIES.filter((l) => l.open).length >= 2, 'y hay lirios al sol, en los patios');
  for (const l of LILIES.filter((q) => !q.open)) {
    const h = holeAbove(l);
    const hole = HOLES.find((q) => Math.hypot(q.x - h.x, q.z - h.z) < 1e-9);
    assert.ok(hole, `agujero del lirio ${l.number}`);
    assert.ok(inside(hole), 'el agujero está en el techo del salón');
    assert.ok(hole.r >= 0.8);
    // El rayo de sol que llega al lirio no pasa por ningún capitel (arriba de las columnas)
    for (const c of COLUMNS) assert.ok(Math.hypot(h.x - c.x, h.z - c.z) > COLUMN.capital, `capitel en (${c.x}, ${c.z}) tapa el lirio ${l.number}`);
  }
  // El sol está casi a pico
  assert.ok(SUN.y > 0.99);
});

test('columnas y palmeras no se pisan, y las palmeras de las salas rompen el techo', () => {
  for (const p of PALMS) {
    for (const c of COLUMNS) assert.ok(Math.hypot(p.x - c.x, p.z - c.z) > COLUMN.base + p.radius + 1);
    if (!p.open) assert.ok(HOLES.some((h) => h.palm && h.x === p.x && h.z === p.z));
  }
  assert.equal(COLUMNS.length, 60);
  assert.equal(ROOF_Y, TEMPLE.floorY + TEMPLE.height);
});

test('las 4 tuberías están en los muros, mirando al salón; la de llegada se abre con los 8 lirios', () => {
  assert.equal(PIPES.length, 4);
  for (const p of PIPES) {
    const onWall = [INNER.x0, INNER.x1].includes(p.x) || [INNER.z0, INNER.z1].includes(p.z);
    assert.ok(onWall);
    assert.ok(inside({ x: p.x + p.dir.x * 2, z: p.z + p.dir.z * 2 }), 'la boca mira hacia adentro');
  }
  assert.deepEqual(PIPES.map((p) => p.appearsAt), [0, 2, 4, 6]);
  assert.equal(PIPES[0].opensAt, 8);
  assert.ok(inside(START) && inTemple(START.x, START.z), 'arranca adentro');
});

test('la mariposa aparece en lugares libres, y los pasillos de los escarabajos pasan entre las columnas', () => {
  for (const s of BUTTERFLY_SPAWNS) {
    assert.ok(inside(s, BUTTERFLY.radius));
    assert.equal(hitBlocker(s, BUTTERFLY.radius), null);
  }
  for (const path of lanes) {
    for (const c of COLUMNS) assert.ok(Math.abs(c.z - path.z0) >= COLUMN.base + BEETLE.width / 2, `columna en z=${c.z}`);
    for (const p of PALMS) assert.ok(Math.abs(p.z - path.z0) > p.radius + 1.1 + BEETLE.width / 2);
  }
  // Los guardianes: en el patio, sin columnas ni palmeras en la ronda
  for (const g of guards) assert.equal(hitBlocker({ x: g.cx, z: g.cz }, g.r + BEETLE.length / 2), null);
});

test('una columna tapa la vista', () => {
  const c = COLUMNS[0];
  assert.equal(segmentBlocked({ x: c.x - 3, z: c.z }, { x: c.x + 3, z: c.z }), true);
  assert.equal(segmentBlocked({ x: c.x - 3, z: c.z + 3.2 }, { x: c.x + 3, z: c.z + 3.2 }), false);
});

// --- Guion y polen -------------------------------------------------------------------------

test('capítulo 2: 6 pasos con los mensajes de historia-y-capitulos.md', () => {
  assert.deepEqual(STEPS.map((s) => s.id), ['lirio', 'lanzar', 'mariposa-llega', 'mariposa', 'lirios', 'salida']);
  assert.equal(STEPS[0].message, 'Llegaste a un templo antiguo, escondido en el parque. Es el único lugar donde crecen los Lirios Lazo. Toma el polen de uno.');
  assert.equal(STEPS[1].message, 'Su polen es pegajoso. Lánzalo con el clic izquierdo.');
  assert.equal(STEPS[2].message, null);
  assert.equal(STEPS[3].message, '¡Una mariposa gigante! Te va a perseguir. Hazla chocar contra las columnas y, cuando esté mareada, pégala con polen. Mantén Q para mirar atrás.');
  assert.equal(STEPS[4].message, 'Junta los 8 Lirios Lazo. Las tuberías del templo llevan al laboratorio, pero sin los 8 no te dejarán pasar.');
  assert.equal(STEPS[5].message, '¡Tienes los 8 Lirios Lazo! Entra chiquita por cualquier tubería.');
  assert.equal(missingMessage(3), 'Te faltan 3 Lirios Lazo.');
  assert.equal(missingMessage(1), 'Te falta 1 Lirio Lazo.');
});

test('capítulo 2 completo, de punta a punta, con estados de juego', () => {
  const script = createScript(STEPS);
  const s = (extra) => ({ position: { x: 0, y: 1, z: 0 }, size: 'giant', lilies: 0, thrown: false, scenesDone: {}, butterflyStuck: false, inPipe: false, ...extra });
  const frames = [
    s(), // empieza
    s({ lilies: 1 }), // → lanzar
    s({ lilies: 1 }),
    s({ lilies: 1, thrown: true }), // → escena de la mariposa
    s({ lilies: 1, thrown: true, scenesDone: { mariposa: true } }), // → la persecución
    s({ lilies: 2, thrown: true, scenesDone: { mariposa: true }, butterflyStuck: true }), // → junta los 8
    s({ lilies: 7 }),
    s({ lilies: 8 }), // → salida
    s({ lilies: 8, inPipe: true }), // gigante no entra
    s({ lilies: 8, size: 'small', inPipe: true }), // → fin
  ];
  const seen = [];
  for (const f of frames) for (const e of script.update(f, 1 / 60)) seen.push(e.type === 'end' ? 'fin' : e.step.id);
  assert.deepEqual(seen, ['lirio', 'lanzar', 'mariposa-llega', 'mariposa', 'lirios', 'salida', 'fin']);
});

test('cada lirio da 3 cargas, hasta 6, y vuelve a dar polen a los 20 s; en la colección cuenta una vez', () => {
  const field = createLilyField();
  assert.deepEqual(field.take(0), { first: true, gained: POLLEN.perLily });
  assert.equal(field.take(0), null, 'recién tomado');
  assert.deepEqual(field.take(1), { first: true, gained: 3 });
  assert.equal(field.charges, 6);
  assert.deepEqual(field.take(2), { first: true, gained: 0 }, 'la primera vez cuenta aunque las cargas estén llenas');
  field.update(POLLEN.regrow);
  assert.equal(field.take(0), null, 'con las cargas llenas, un lirio ya tomado queda para después');
  for (let k = 0; k < 6; k++) assert.equal(field.throw(), true);
  assert.equal(field.throw(), false, 'sin cargas');
  assert.deepEqual(field.take(0), { first: false, gained: 3 });
  assert.equal(field.collected, 3);
  assert.deepEqual(field.missing(), [3, 4, 5, 6, 7]);
});

// --- Mariposa ------------------------------------------------------------------------------

// Un generador fijo, para que las pasadas no dependan del azar
const fixed = () => 0.5;
const bee = (x, z, extra) => ({ x, y: TEMPLE.floorY + 2, z, fx: 1, fz: 0, r: 1, ...extra });

test('la mariposa persigue a la abeja y la atrapa si la alcanza', () => {
  const brain = createButterflyBrain({ random: fixed });
  // En el patio grande, sin columnas entre las dos
  brain.appear({ x: -60, y: TEMPLE.floorY + 2, z: 0 }, { x: 1, y: 0, z: 0 });
  brain.startChase();
  let caught = false;
  for (let k = 0; k < 600 && !caught; k++) caught = brain.update(1 / 60, bee(-45, 0, { fx: -1 })).includes('caught');
  assert.equal(caught, true);
  assert.equal(brain.mode, 'wait');
});

test('si choca contra una columna, se marea; mareada, el polen la pega al piso; si no, solo la frena', () => {
  const brain = createButterflyBrain({ random: fixed });
  const c = COLUMNS.find((q) => q.z === 23 && q.x === -50.5);
  // Viene derecho hacia la columna (desde el medio, entre esta y la anterior),
  // con la abeja del otro lado
  brain.appear({ x: c.x - 3.5, y: TEMPLE.floorY + 3, z: c.z }, { x: 1, y: 0, z: 0 });
  brain.startChase();
  assert.equal(brain.hitByPollen(), 'slowed');
  assert.equal(brain.slowed, true);
  let crashed = false;
  for (let k = 0; k < 300 && !crashed; k++) crashed = brain.update(1 / 60, bee(c.x + 3.5, c.z)).includes('crash');
  assert.equal(crashed, true);
  assert.equal(brain.mode, 'dizzy');
  assert.equal(brain.hitByPollen(), 'stuck');
  for (let k = 0; k < 60; k++) brain.update(1 / 60, bee(c.x + 3.5, c.z));
  assert.ok(brain.pos.y < TEMPLE.floorY + 0.5, 'en el piso');
  const events = [];
  for (let k = 0; k < BUTTERFLY.stuck * 60; k++) events.push(...brain.update(1 / 60, bee(c.x + 3.5, c.z)));
  assert.ok(events.includes('recovered'), 'después de un rato se despega');
  assert.notEqual(brain.mode, 'stuck');
});

test('si pierde de vista a la abeja detrás de una columna, se marea', () => {
  const brain = createButterflyBrain({ random: fixed, params: { ...BUTTERFLY, speed: 0, turn: 0 } });
  const c = COLUMNS.find((q) => q.z === 37 && q.x === -29.5);
  // Las dos en el medio entre columnas, con esta columna entre ellas
  brain.appear({ x: c.x - 3.5, y: TEMPLE.floorY + 3, z: c.z }, { x: 1, y: 0, z: 0 });
  brain.startChase();
  const events = [];
  for (let k = 0; k < (BUTTERFLY.lost + 0.2) * 60; k++) events.push(...brain.update(1 / 60, bee(c.x + 3.5, c.z)));
  assert.ok(events.includes('lost'));
  assert.equal(brain.mode, 'dizzy');
});

test('el canto de aves la congela, y después vuelve a perseguir', () => {
  const brain = createButterflyBrain({ random: fixed });
  brain.appear({ x: -60, y: TEMPLE.floorY + 2, z: 0 }, { x: 1, y: 0, z: 0 });
  brain.startChase();
  assert.equal(brain.freeze(5), true);
  const before = { ...brain.pos };
  for (let k = 0; k < 4 * 60; k++) brain.update(1 / 60, bee(-30, 0));
  assert.deepEqual(brain.pos, before, 'quieta');
  for (let k = 0; k < 2 * 60; k++) brain.update(1 / 60, bee(-30, 0));
  assert.equal(brain.mode, 'chase');
});

test('si la abeja no la mira, la mariposa hace una pasada por delante', () => {
  const brain = createButterflyBrain({ random: fixed, params: { ...BUTTERFLY, flybyEvery: [0.5, 0.5] } });
  brain.appear({ x: -60, y: TEMPLE.floorY + 2, z: 0 }, { x: 1, y: 0, z: 0 });
  brain.startChase();
  const events = [];
  // La abeja mira hacia +x, de espaldas a la mariposa
  for (let k = 0; k < 60 && !events.includes('flyby'); k++) events.push(...brain.update(1 / 60, bee(-45, 0, { fx: 1 })));
  assert.ok(events.includes('flyby'));
});

// --- Escarabajos ---------------------------------------------------------------------------

test('un escarabajo aparece de golpe cerca de la abeja, va y viene, y al chocar empuja y quita energía', () => {
  const path = lanes[0]; // cruza la sala sur a lo largo de x
  const z = path.z0;
  const beetle = createBeetleBrain(path);
  assert.equal(beetle.state, 'hidden');
  assert.deepEqual(beetle.update(1 / 60, { x: -40, y: 2, z: z + 20, r: 1 }), [], 'lejos: no aparece');
  const events = beetle.update(1 / 60, { x: -40, y: 2, z: z + 5, r: 1 });
  assert.deepEqual(events.map((e) => e.type), ['appear']);
  const d0 = Math.abs(beetle.pos.x + 40);
  assert.ok(d0 > 4 && d0 < 8, 'aparece a unos metros de la abeja');
  // Camina hacia la abeja, parada en el pasillo
  const standing = { x: -40, y: TEMPLE.floorY + 1.5, z, r: 1 };
  let hit = null;
  for (let k = 0; k < 10 * 60 && !hit; k++) hit = beetle.update(1 / 60, standing).find((e) => e.type === 'hit');
  assert.ok(hit, 'choca');
  assert.ok(Math.hypot(hit.push.x, hit.push.z) > 5 && hit.push.y > 0, 'empujón hacia atrás y un poco arriba');
  assert.equal(BEETLE.damage, 20);
  // Enseguida no vuelve a chocar (espera)
  assert.equal(beetle.update(1 / 60, standing).length, 0);
  // Por encima, no choca
  const above = createBeetleBrain(path);
  above.update(1 / 60, { x: -40, y: 2, z, r: 1 });
  for (let k = 0; k < 10 * 60; k++) {
    assert.equal(above.update(1 / 60, { x: -40, y: TEMPLE.floorY + BEETLE.height + 2, z, r: 1 }).length, 0);
  }
});

test('el polen frena al escarabajo y el canto lo congela', () => {
  const path = lanes[1];
  const beetle = createBeetleBrain(path);
  beetle.update(1 / 60, { x: -40, y: 30, z: path.z0, r: 1 }); // aparece (la abeja, muy arriba)
  const far = { x: -40, y: 30, z: path.z0 + 30, r: 1 };
  beetle.freeze(2);
  const before = { ...beetle.pos };
  beetle.update(1, far);
  assert.deepEqual(beetle.pos, before);
  beetle.update(1.5, far); // se descongela
  beetle.hitByPollen();
  const a = beetle.pos.x;
  beetle.update(1, far);
  assert.ok(Math.abs(beetle.pos.x - a) < BEETLE.speed * BEETLE.slowFactor + 1e-9, 'frenado');
});

test('dos escarabajos que se encuentran en un pasillo rebotan, sin atravesarse', () => {
  // Dos en el mismo pasillo, que aparecen uno frente al otro
  const path = lanes[0];
  const a = createBeetleBrain(path);
  const b = createBeetleBrain(path);
  a.update(1 / 60, { x: -50, y: 30, z: path.z0, r: 1 });
  b.update(1 / 60, { x: -30, y: 30, z: path.z0, r: 1 });
  const far = { x: -40, y: 30, z: path.z0 + 40, r: 1 };
  let closest = Infinity;
  for (let k = 0; k < 30 * 60; k++) {
    a.update(1 / 60, far);
    b.update(1 / 60, far);
    separateBeetles([a, b]);
    closest = Math.min(closest, Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z));
  }
  assert.ok(closest > BEETLE_GAP - BEETLE.speed / 60 * 2 - 1e-9, `se acercaron a ${closest.toFixed(2)} m`);
});

test('un escarabajo rebota contra la mariposa pegada al piso', () => {
  const path = lanes[0];
  const a = createBeetleBrain(path);
  a.update(1 / 60, { x: -40, y: 30, z: path.z0, r: 1 });
  const lying = { x: -40, z: path.z0, r: 1.5 };
  const far = { x: -40, y: 30, z: path.z0 + 40, r: 1 };
  for (let k = 0; k < 30 * 60; k++) {
    a.update(1 / 60, far);
    separateBeetles([a], [lying]);
    assert.ok(Math.hypot(a.pos.x - lying.x, a.pos.z - lying.z) > lying.r + BEETLE.length / 2 - 0.1);
  }
});

test('los guardianes no se juntan: aunque el polen frene a uno, vuelven a quedar repartidos', () => {
  const brains = guards.map((g) => createBeetleBrain(g));
  const far = { x: -60, y: 30, z: 60, r: 1 };
  const step = () => {
    paceGuards(brains);
    for (const b of brains) b.update(1 / 60, far);
    separateBeetles(brains);
  };
  brains[0].hitByPollen(); // el primero, frenado 3 s: los otros lo alcanzan
  let closest = Infinity;
  for (let k = 0; k < 6 * 60; k++) {
    step();
    for (const a of brains) for (const b of brains) if (a !== b) closest = Math.min(closest, Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z));
  }
  assert.ok(closest > BEETLE_GAP - 0.2, `se acercaron a ${closest.toFixed(2)} m`);
  for (let k = 0; k < 40 * 60; k++) step();
  // Después de un rato, cada uno a un tercio de vuelta del de adelante
  const turns = brains.map((b) => b.turn).sort((x, y) => x - y);
  const gaps = turns.map((t, i) => ((turns[(i + 1) % turns.length] - t) % 1 + 1) % 1);
  for (const g of gaps) assert.ok(Math.abs(g - 1 / 3) < 0.03, `separación ${g.toFixed(3)} vueltas`);
});

test('la mariposa choca con un escarabajo si vuela bajo, y se marea', () => {
  const brain = createButterflyBrain({ random: fixed });
  brain.appear({ x: -60, y: TEMPLE.floorY + 1.5, z: 0 }, { x: 1, y: 0, z: 0 });
  brain.startChase();
  const beetle = [{ x: -55, z: 0, r: 1.3, top: TEMPLE.floorY + BEETLE.height }];
  let crashed = false;
  for (let k = 0; k < 120 && !crashed; k++) crashed = brain.update(1 / 60, bee(-45, 0, { y: TEMPLE.floorY + 1.5 }), beetle).includes('crash');
  assert.equal(crashed, true);
  assert.equal(brain.mode, 'dizzy');
});

test('los guardianes están desde el principio y dan vueltas alrededor del lirio', () => {
  const brains = guards.map((g) => createBeetleBrain(g));
  const far = { x: -60, y: 30, z: 60, r: 1 };
  for (const b of brains) {
    assert.equal(b.state, 'walk');
    assert.ok(Math.abs(Math.hypot(b.pos.x - GUARD.x, b.pos.z - GUARD.z) - GUARD.r) < 1e-9);
  }
  const start = brains.map((b) => ({ ...b.pos }));
  for (let k = 0; k < 120; k++) for (const b of brains) b.update(1 / 60, far);
  brains.forEach((b, i) => {
    assert.ok(Math.hypot(b.pos.x - start[i].x, b.pos.z - start[i].z) > 1, 'se mueven');
    assert.ok(Math.abs(Math.hypot(b.pos.x - GUARD.x, b.pos.z - GUARD.z) - GUARD.r) < 1e-9, 'sobre la ronda');
  });
});

// --- Canto, regreso a un lirio y aviso sin polen ---------------------------------------------

test('el canto de aves: 2 cargas que se recargan solas, una cada 30 s', () => {
  assert.deepEqual(SONG, { max: 2, recharge: 30 });
  assert.equal(SONG_USES, 2, 'arranca con las 2');
  const song = createSongCharges();
  assert.equal(song.use(), true);
  assert.equal(song.use(), true);
  assert.equal(song.use(), false, 'sin cargas no canta');
  assert.equal(song.uses, 0);
  song.update(29.9);
  assert.equal(song.uses, 0, 'todavía no');
  song.update(0.2);
  assert.equal(song.uses, 1, 'una a los 30 s del primer uso');
  assert.ok(Math.abs(song.wait - 29.9) < 1e-9, 'y la otra 30 s después');
  song.update(30);
  assert.equal(song.uses, 2);
  song.update(100);
  assert.equal(song.uses, 2, 'nunca más de 2');
  assert.equal(song.wait, 0);
  // Usar una con la otra recargándose no reinicia la cuenta
  song.use();
  song.update(20);
  song.use();
  song.update(10);
  assert.equal(song.uses, 1, 'la primera llega a los 30 s de empezar la cuenta');
});

test('al volver a un lirio (atrapada o en una tubería sin los 8), queda fuera de su alcance: el lirio no se cuenta solo', () => {
  assert.ok(RETURN_AWAY.small > REACH.lily && RETURN_AWAY.giant > REACH.lily);
  for (const l of LILIES) {
    for (const size of ['small', 'giant']) {
      const q = clearSpotNear(l, RETURN_AWAY[size], SIZES[size].radius);
      assert.ok(q, `hay lugar libre cerca del lirio ${l.number} (${size})`);
      const d = Math.hypot(q.x - l.x, q.z - l.z);
      assert.ok(d > REACH.lily, `lirio ${l.number} (${size}): a ${d.toFixed(2)} m, fuera del alcance`);
      assert.ok(inside(q, SIZES[size].radius), 'adentro del templo');
      assert.equal(hitBlocker(q, SIZES[size].radius + 0.4), null, 'sin columnas ni palmeras');
    }
  }
});

test('los 8 lirios se alcanzan y solo se cuentan al tomarlos', () => {
  // Cada lirio tiene lugar libre alrededor, dentro del alcance, para la abeja de los dos tamaños
  for (const l of LILIES) {
    for (const size of ['small', 'giant']) {
      const q = clearSpotNear(l, REACH.lily * 0.8, SIZES[size].radius);
      assert.ok(q, `el lirio ${l.number} se alcanza (${size})`);
    }
  }
  const field = createLilyField();
  assert.equal(field.collected, 0);
  field.update(100); // el tiempo solo no cuenta ninguno
  assert.equal(field.collected, 0);
  for (let i = 0; i < 7; i++) field.take(i);
  assert.equal(field.collected, 7);
  assert.deepEqual(field.missing(), [7]);
  field.take(3); // volver a uno ya tomado no suma lirios
  assert.equal(field.collected, 7);
  field.take(7);
  assert.equal(field.collected, 8);
});

test('sin polen, la orden de la mariposa dice que vaya a recargar a un Lirio Lazo', () => {
  assert.equal(STEPS.find((s) => s.id === 'mariposa').summary, BUTTERFLY_ORDER.withPollen);
  assert.equal(butterflyOrder(3), 'Pega a la mariposa cuando esté mareada');
  assert.equal(butterflyOrder(0), BUTTERFLY_ORDER.noPollen);
  assert.match(BUTTERFLY_ORDER.noPollen, /Lirio Lazo/);
  assert.match(NO_POLLEN_MESSAGE, /Lirio Lazo/);
});
