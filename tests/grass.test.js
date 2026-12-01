import test from 'node:test';
import assert from 'node:assert/strict';
import { planGrass, GRASS_COUNT, GRASS_TRIANGLES_PER_TUFT } from '../src/grass.js';
import { parkSurface, parkFloor } from '../src/park.js';

// Las mismas medidas que city.js
const PARK_SIZE = 150;
const SIDEWALK = 4;
const park = {
  half: PARK_SIZE / 2,
  isGrass: (x, z) => parkSurface(x, z, PARK_SIZE, SIDEWALK) === 'cesped',
  floorAt: (x, z) => parkFloor(x, z, PARK_SIZE, SIDEWALK),
};
const boulevard = [{ x0: -60, x1: -20, z0: -200, z1: -100, y: 0.18 }, { x0: 20, x1: 60, z0: -200, z1: -100, y: 0.18 }];
// 28 pulmones de manzana (6 × 6 manzanas, menos 4 del parque y 4 del bulevar)
const yards = Array.from({ length: 28 }, (_, k) => [{ x0: k * 80 - 30, x1: k * 80 + 30, z0: -30, z1: 30, y: 0.18 }]);

test('cantidad fija de matas: se sabe cuántos triángulos suman', () => {
  const spots = planGrass({ park, boulevard, yards });
  const expected = GRASS_COUNT.park + GRASS_COUNT.boulevard + 28 * GRASS_COUNT.perYard;
  assert.equal(spots.length, expected);
  assert.equal(expected * GRASS_TRIANGLES_PER_TUFT, 61000);
});

test('en el parque, las matas caen en el césped y a su altura', () => {
  const spots = planGrass({ park, boulevard, yards }).slice(0, GRASS_COUNT.park);
  for (const s of spots) {
    assert.ok(park.isGrass(s.x, s.z), `mata fuera del césped en (${s.x}, ${s.z})`);
    assert.equal(s.y, park.floorAt(s.x, s.z));
  }
});

test('en el bulevar y los pulmones, dentro de sus rectángulos', () => {
  const spots = planGrass({ park, boulevard, yards }).slice(GRASS_COUNT.park);
  const rects = [...boulevard, ...yards.flat()];
  for (const s of spots) {
    assert.ok(rects.some((r) => s.x >= r.x0 && s.x <= r.x1 && s.z >= r.z0 && s.z <= r.z1 && s.y === r.y));
  }
});
