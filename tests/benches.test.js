// Pruebas en Node de los bancos (src/benches.js): npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { underBench, createBenches, BENCH } from '../src/benches.js';

const bench = { x: 10, y: 0.2, z: -5, angle: 0 };

test('debajo del asiento, entre las patas', () => {
  assert.equal(underBench([bench], { x: 10, y: 0.35, z: -5 }), true);
  assert.equal(underBench([bench], { x: 10.5, y: 0.3, z: -4.9 }), true);
});

test('arriba del asiento, más allá de las patas o lejos: no', () => {
  assert.equal(underBench([bench], { x: 10, y: 0.2 + BENCH.seatHeight + 0.1, z: -5 }), false, 'arriba');
  assert.equal(underBench([bench], { x: 10 + BENCH.length / 2, y: 0.3, z: -5 }), false, 'al costado');
  assert.equal(underBench([bench], { x: 10, y: 0.3, z: -5 + BENCH.seatDepth }), false, 'adelante');
});

test('sirve con el banco girado', () => {
  const turned = { ...bench, angle: Math.PI / 2 }; // el largo del banco va a lo largo de z
  assert.equal(underBench([turned], { x: 10, y: 0.3, z: -5.6 }), true);
  assert.equal(underBench([turned], { x: 10.6, y: 0.3, z: -5 }), false);
});

// Planta de una caja de colisión (girada si tiene angle, como rotation.y)
const footprint = (b) => {
  const c = Math.cos(b.angle ?? 0);
  const s = Math.sin(b.angle ?? 0);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => {
    const lx = (u * b.w) / 2;
    const lz = (v * b.d) / 2;
    return { x: b.x + lx * c + lz * s, z: b.z - lx * s + lz * c };
  });
};
const segDist = (p, a, b) => {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(a.x + dx * t - p.x, a.z + dz * t - p.z);
};
const gap = (P, Q) => Math.min(...[[P, Q], [Q, P]].flatMap(([A, B]) => A.flatMap((p) => B.map((_, i) => segDist(p, B[i], B[(i + 1) % B.length])))));

test('bancos de la fuente: entre dos vecinos entra la abeja gigante (las cajas giran con el banco)', () => {
  // Los dos primeros bancos de la Plaza Central (a 25° y 45°, a 11,5 m de la fuente), mirando a la fuente
  const at = (deg) => {
    const a = (deg * Math.PI) / 180;
    const x = Math.cos(a) * 11.5;
    const z = Math.sin(a) * 11.5;
    return { x, y: 0.2, z, angle: Math.atan2(-x, -z) };
  };
  const [a, b] = [at(25), at(45)].map((q) => createBenches([q]).colliders);
  const d = Math.min(...a.flatMap((p) => b.map((q) => gap(footprint(p), footprint(q)))));
  assert.ok(d > 2, `el hueco es de ${d.toFixed(2)} m (la abeja gigante mide 2 m)`);
  // Las cajas siguen el banco: el asiento entero es una sola caja girada, de 1,8 m
  assert.ok(a.some((q) => Math.abs(q.w - BENCH.length) < 1e-9 && q.angle));
});

test('la colisión deja libre el hueco bajo el asiento (solo chocan las patas)', () => {
  const { colliders } = createBenches([bench]);
  const under = { x: 10, y: 0.3, z: -5 };
  const inside = (b, p) => Math.abs(p.x - b.x) < b.w / 2 && Math.abs(p.z - b.z) < b.d / 2 && p.y > b.y && p.y < b.y + b.h;
  assert.ok(!colliders.some((b) => inside(b, under)), 'debajo del asiento no hay caja');
  assert.ok(colliders.some((b) => inside(b, { x: 10, y: 0.7, z: -5.2 })), 'el respaldo choca');
});
