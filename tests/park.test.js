// Pruebas en Node de los árboles del parque central (src/park.js): npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planParkTrees, ringOf, PARK_TREES } from '../src/park.js';
import { SIDEWALK_WIDTH } from '../src/city.js';
import { SIZES } from '../src/bee.js';

const PARK = 150; // lado del parque con su vereda
const LAWN = PARK - SIDEWALK_WIDTH * 2;
const { trees } = planParkTrees(PARK, LAWN);

test('el parque tiene pocos árboles: se ve el parque desde arriba (eran unos 200)', () => {
  assert.ok(trees.length <= PARK_TREES.target, `${trees.length} árboles`);
  assert.ok(trees.length >= 80, 'pero sigue siendo un parque');
});

test('caminos, anillo y plaza despejados: ninguna copa encima', () => {
  const ring = ringOf(PARK);
  for (const t of trees) {
    const crown = PARK_TREES.maxCrown;
    const r = Math.hypot(t.x, t.z);
    assert.ok(Math.min(Math.abs(t.x), Math.abs(t.z)) - crown > PARK_TREES.pathWidth / 2, `copa sobre un camino en (${t.x.toFixed(1)}, ${t.z.toFixed(1)})`);
    assert.ok(r - crown > ring.outer || r + crown < ring.inner, `copa sobre el anillo en (${t.x.toFixed(1)}, ${t.z.toFixed(1)})`);
    assert.ok(r >= PARK_TREES.clearing, 'lejos de la plaza');
  }
  assert.ok(PARK_TREES.clearing >= 25);
});

test('entre las copas de dos árboles vecinos pasa la abeja gigante', () => {
  const giant = SIZES.giant.radius * 2;
  for (const a of trees) {
    for (const b of trees) {
      if (a === b) continue;
      const gap = Math.hypot(a.x - b.x, a.z - b.z) - 2 * PARK_TREES.maxCrown;
      assert.ok(gap >= giant - 0.5, `entre (${a.x.toFixed(1)}, ${a.z.toFixed(1)}) y (${b.x.toFixed(1)}, ${b.z.toFixed(1)}) quedan ${gap.toFixed(2)} m`);
    }
  }
});
