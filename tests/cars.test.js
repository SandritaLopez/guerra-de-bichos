// Pruebas en Node de los autos abandonados de Era (src/cars.js): npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planAbandonedCars, carsOverlap, carColliders, TRUCK, truckFootprint, truckCollider, pickEmitterCar } from '../src/cars.js';
import { isClosed, inPark } from '../src/city.js';

// Entradas y faroles de prueba a lo largo de la calle del embotellamiento (en el
// navegador vienen de la ciudad): entradas en las dos líneas de edificación
// (x = ±9), faroles a 0,5 m del cordón (x = ±5,5)
const entrances = [];
const lamps = [];
for (let z = 90; z < 236; z += 9) for (const s of [-1, 1]) entrances.push({ x: s * 9, z });
for (let z = 95; z < 236; z += 25) for (const s of [-1, 1]) lamps.push({ x: s * 5.5, z: z + s * 12 });

const cars = planAbandonedCars({ entrances, lamps });
const wrecks = cars.filter((c) => Math.abs(c.roll) > 1);
const jam = cars.filter((c) => Math.abs(c.x) < 9 && c.z > 85 && c.z < 240);

// Distancia de un punto al rectángulo de un auto (4,3 × 1,8 m)
function distance(c, x, z) {
  const s = Math.sin(c.yaw);
  const k = Math.cos(c.yaw);
  const along = Math.abs((x - c.x) * s + (z - c.z) * k) - 2.15;
  const across = Math.abs((x - c.x) * k - (z - c.z) * s) - 0.9;
  return Math.hypot(Math.max(along, 0), Math.max(across, 0));
}
function corners(c) {
  const s = Math.sin(c.yaw);
  const k = Math.cos(c.yaw);
  return [[2.15, 0.9], [2.15, -0.9], [-2.15, -0.9], [-2.15, 0.9]].map(([a, b]) => [c.x + s * a + k * b, c.z + k * a - s * b]);
}

test('embotellamiento desordenado: girados, chocados y montados en la vereda', () => {
  assert.ok(jam.length >= 50, `embotellamiento: ${jam.length} autos`);
  assert.ok(jam.every((c) => Math.abs(c.yaw) < 0.7), 'todos mirando más o menos hacia afuera (+z)');
  assert.ok(jam.filter((c) => Math.abs(c.yaw) > 0.3).length >= 8, 'varios muy girados');
  assert.ok(jam.some((c) => c.crash), 'alguno chocado con el de adelante');
  assert.ok(jam.filter((c) => c.y > 0).length >= 3, 'algunos montados en la vereda');
  assert.equal(wrecks.length, 1);
});

test('ningún auto se pisa con otro, salvo los chocados (cada choque, de a dos)', () => {
  const pairs = [];
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      if (carsOverlap(cars[i], cars[j], 0)) pairs.push([cars[i], cars[j]]);
    }
  }
  assert.ok(pairs.every(([a, b]) => a.crash || b.crash), 'solo se tocan los chocados');
  assert.ok(pairs.length <= cars.filter((c) => c.crash).length);
});

test('ninguno tapa una entrada, queda pegado a un farol ni atraviesa una pared', () => {
  for (const c of cars) {
    for (const e of entrances) assert.ok(distance(c, e.x, e.z) >= 2.5, `entrada en (${e.x}, ${e.z})`);
    for (const l of lamps) assert.ok(distance(c, l.x, l.z) >= 0.4, `farol en (${l.x}, ${l.z})`);
  }
  // En la calle del embotellamiento, las paredes están en x = ±9
  for (const c of jam) for (const [x] of corners(c)) assert.ok(Math.abs(x) <= 9 - 1.2 + 1e-9, `esquina en x = ${x}`);
});

test('el volcado de la plaza: siempre rojo, en el cuarto −X −Z, lejos de la Primaverina y de los caminos', () => {
  const [w] = wrecks;
  assert.equal(w.color, 0xd23b33);
  assert.equal(planAbandonedCars().find((c) => Math.abs(c.roll) > 1).color, 0xd23b33, 'sin entradas ni faroles, igual');
  assert.ok(inPark(w.x, w.z) && w.x < 0 && w.z < 0);
  const primaverina = { x: Math.cos(Math.PI / 4) * 11.5, z: Math.sin(Math.PI / 4) * 11.5 };
  assert.ok(Math.hypot(w.x - primaverina.x, w.z - primaverina.z) > 25);
  for (const [x, z] of corners(w)) assert.ok(Math.min(Math.abs(x), Math.abs(z)) > 4.5, `punta en (${x.toFixed(1)}, ${z.toFixed(1)})`);
});

test('los colores no dependen del orden: el mismo lugar, el mismo color', () => {
  const again = planAbandonedCars({ entrances, lamps });
  assert.deepEqual(again.map((c) => c.color), cars.map((c) => c.color));
});

test('los demás autos están en la calle o la vereda, no en el parque ni en el bulevar', () => {
  for (const car of cars.filter((c) => Math.abs(c.roll) <= 1)) {
    assert.ok(!isClosed(car.x, car.z), `auto en (${car.x.toFixed(1)}, ${car.z.toFixed(1)})`);
  }
});

test('el camión volcado está sobre la calle este-oeste del borde norte y tapa la salida', () => {
  const truck = truckFootprint();
  assert.ok(cars.every((c) => !carsOverlap(c, truck, 0)), 'ningún auto lo pisa');
  // Acostado a lo largo de esa calle, sobre su calzada (z de 235 a 245)
  assert.ok(TRUCK.z - TRUCK.height / 2 > 235 && TRUCK.z + TRUCK.height / 2 < 245);
  // Tapa toda la boca de la calle del embotellamiento (x de −5 a 5)
  assert.ok(TRUCK.x - TRUCK.length / 2 <= -5 && TRUCK.x + TRUCK.length / 2 >= 5);
  // Toda la fila queda detrás (al sur) del camión
  assert.ok(jam.every((c) => c.z < TRUCK.z - TRUCK.height / 2));
  const box = truckCollider();
  assert.equal(box.y, 0);
  assert.ok(box.w === TRUCK.length && box.d === TRUCK.height && box.h === TRUCK.width);
});

test('el emisor va sobre el techo de un auto del embotellamiento, al norte del parque', () => {
  const roof = pickEmitterCar(cars);
  assert.ok(roof, 'hay un auto para el emisor');
  const car = cars.find((c) => c.x === roof.x && c.z === roof.z);
  assert.ok(jam.includes(car) && car.roll === 0 && !car.crash);
  assert.ok(roof.z > 100 && roof.z < 150);
  assert.ok(Math.abs(roof.y - 1.45) < 1e-9, 'a la altura del techo');
});

test('todos tienen colisión, apoyada en el piso; los torcidos, con varias cajas', () => {
  for (const car of cars) {
    const boxes = carColliders(car);
    const twisted = Math.min(Math.abs(Math.sin(car.yaw)), Math.abs(Math.cos(car.yaw))) >= 0.2;
    assert.equal(boxes.length, twisted ? 3 : 1);
    for (const b of boxes) {
      assert.ok(b.y >= 0 && b.y < 0.5, `base a ${b.y}`);
      assert.ok(b.h > 1 && b.w > 0 && b.d > 0);
    }
  }
});
