// Pruebas en Node de src/bee.js: npm test
// Gigante es el tamaño natural: recupera energía. Chiquita la gasta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBee, SIZES, TRANSITION, ENERGY, SHIFT, mixLog, smoothstep } from '../src/bee.js';

const close = (actual, expected, msg) => assert.ok(Math.abs(actual - expected) < 1e-6, `${msg ?? ''} ${actual} ≠ ${expected}`);

// Avanza la abeja de a pasos de 0,1 s; devuelve los eventos de update
function run(bee, seconds, options, step = 0.1) {
  const events = [];
  for (let i = 0; i < Math.round(seconds / step); i++) {
    const e = bee.update(step, options);
    if (e) events.push(e);
  }
  return events;
}

const shrinkNow = (bee) => {
  assert.equal(bee.shift(), SHIFT.SHRINK);
  bee.update(TRANSITION);
  assert.equal(bee.transitioning, false);
  assert.equal(bee.size, 'small');
};

test('arranca gigante, el tamaño natural', () => {
  assert.equal(createBee().size, 'giant');
});

test('la transición dura 0,5 s', () => {
  const bee = createBee();
  assert.equal(TRANSITION, 0.5);
  assert.equal(bee.shift(), SHIFT.SHRINK);
  bee.update(0.25);
  assert.equal(bee.transitioning, true);
  bee.update(0.24);
  assert.equal(bee.transitioning, true, 'a los 0,49 s sigue cambiando');
  bee.update(0.01);
  assert.equal(bee.transitioning, false, 'a los 0,5 s terminó');
  assert.equal(bee.size, 'small');
});

test('los valores arrancan y terminan en los de cada tamaño, mezclados en escala logarítmica', () => {
  const bee = createBee({ size: 'small' });
  for (const [key, value] of Object.entries(SIZES.small)) close(bee.params()[key], value, key);
  bee.shift();
  bee.update(TRANSITION / 2);
  // A mitad de tiempo, smoothstep da 0,5: media geométrica de los dos radios
  close(bee.params().radius, Math.sqrt(SIZES.small.radius * SIZES.giant.radius), 'radio a mitad');
  bee.update(TRANSITION / 2);
  for (const [key, value] of Object.entries(SIZES.giant)) close(bee.params()[key], value, key);
});

test('smoothstep y mixLog', () => {
  close(smoothstep(0), 0);
  close(smoothstep(0.5), 0.5);
  close(smoothstep(1), 1);
  close(smoothstep(2), 1, 'se limita a 1');
  close(mixLog(0.06, 1, 0), 0.06);
  close(mixLog(0.06, 1, 1), 1);
});

test('mientras cambia, la colisión usa el radio gigante', () => {
  const bee = createBee({ size: 'small' });
  assert.equal(bee.collisionRadius(), SIZES.small.radius);
  bee.shift();
  bee.update(0.05);
  assert.equal(bee.collisionRadius(), SIZES.giant.radius);
});

test('chiquita gasta 5 por segundo y dura 20 s', () => {
  const bee = createBee();
  shrinkNow(bee); // 0,5 s chiquita: −2,5
  close(bee.energy, ENERGY.max - TRANSITION * ENERGY.drain);
  run(bee, 4);
  close(bee.energy, ENERGY.max - (TRANSITION + 4) * ENERGY.drain);
  const events = run(bee, 15.4);
  assert.deepEqual(events, [], 'a los 19,9 s sigue chiquita');
  assert.equal(bee.size, 'small');
});

test('gigante recupera 10 por segundo, hasta 100', () => {
  const bee = createBee({ energy: 0 });
  run(bee, 3);
  close(bee.energy, 3 * ENERGY.recover);
  run(bee, 20);
  assert.equal(bee.energy, ENERGY.max);
});

test('en 0, chiquita vuelve sola a gigante si hay lugar', () => {
  const bee = createBee();
  shrinkNow(bee); // quedan 97,5: llega a 0 a los 19,5 s
  const events = run(bee, 19.6);
  assert.deepEqual(events, [SHIFT.GROW]);
  assert.equal(bee.size, 'giant');
  assert.equal(bee.transitioning, true);
  assert.equal(bee.stuck, false);
});

test('en 0 y sin lugar, queda chiquita y trabada, y crece apenas hay lugar', () => {
  const bee = createBee();
  shrinkNow(bee);
  let room = false;
  const asked = [];
  const fits = (radius) => { asked.push(radius); return room; };
  const events = run(bee, 25, { fits });
  assert.deepEqual(events, [SHIFT.NO_ROOM], 'avisa una sola vez');
  assert.equal(bee.size, 'small');
  assert.equal(bee.stuck, true);
  assert.equal(bee.energy, 0);
  assert.ok(asked.every((r) => r === SIZES.giant.radius), 'pregunta por el radio gigante');
  room = true;
  assert.equal(bee.update(0.1, { fits }), SHIFT.GROW);
  assert.equal(bee.stuck, false);
  assert.equal(bee.size, 'giant');
});

test('con energía, update no pregunta si entra', () => {
  const bee = createBee();
  shrinkNow(bee);
  let asked = false;
  run(bee, 5, { fits: () => { asked = true; return false; } });
  assert.equal(asked, false);
});

test('dentro de tuberías y ductos la energía no se gasta', () => {
  const bee = createBee();
  shrinkNow(bee);
  const before = bee.energy;
  const events = run(bee, 60, { sheltered: true });
  assert.deepEqual(events, []);
  assert.equal(bee.energy, before);
  assert.equal(bee.size, 'small');
});

test('no se achica con menos de 15 de energía', () => {
  const bee = createBee({ energy: 14.9 });
  assert.equal(bee.shift(), SHIFT.TIRED);
  assert.equal(bee.size, 'giant');
  assert.equal(bee.transitioning, false);
  bee.update(0.01); // 14,9 + 0,1 = 15
  assert.equal(bee.shift(), SHIFT.SHRINK);
});

test('crecer no pide energía, pero sí lugar (y pregunta por el radio gigante)', () => {
  const bee = createBee({ size: 'small', energy: 1 });
  const asked = [];
  assert.equal(bee.shift((radius) => { asked.push(radius); return false; }), SHIFT.NO_ROOM);
  assert.deepEqual(asked, [SIZES.giant.radius]);
  assert.equal(bee.size, 'small');
  assert.equal(bee.transitioning, false);
  assert.equal(bee.shift(() => true), SHIFT.GROW);
});

test('achicarse siempre tiene lugar: no pregunta si entra', () => {
  const bee = createBee();
  let asked = false;
  assert.equal(bee.shift(() => { asked = true; return false; }), SHIFT.SHRINK);
  assert.equal(asked, false);
});

test('Shift durante la transición se ignora', () => {
  const bee = createBee();
  bee.shift();
  bee.update(0.2);
  assert.equal(bee.shift(), SHIFT.BUSY);
  assert.equal(bee.size, 'small');
  bee.update(0.3);
  assert.equal(bee.transitioning, false);
  assert.equal(bee.size, 'small');
  // Y al crecer, también
  assert.equal(bee.shift(), SHIFT.GROW);
  bee.update(0.1);
  assert.equal(bee.shift(), SHIFT.BUSY);
  assert.equal(bee.size, 'giant');
});

test('sin el poder (canShrink en false) Shift no hace nada', () => {
  const bee = createBee({ canShrink: false, energy: 50 });
  assert.equal(bee.shift(), SHIFT.LOCKED);
  run(bee, 30);
  assert.equal(bee.size, 'giant');
  assert.equal(bee.energy, ENERGY.max, 'gigante igual recupera');
  bee.canShrink = true;
  assert.equal(bee.shift(), SHIFT.SHRINK);
});
