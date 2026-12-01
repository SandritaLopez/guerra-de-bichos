// Pruebas en Node de los objetos del capítulo 1 (src/objects.js): npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChapterObjects, PIPE } from '../src/objects.js';
import { CHAPTER1_PLACES as P } from '../src/places.js';
import { SIZES } from '../src/bee.js';

const objects = createChapterObjects({ places: P, floorAt: () => -0.2 });
const mouth = objects.pipeMouth;
const isInside = (b, p, r) => Math.abs(p.x - b.x) < b.w / 2 + r && Math.abs(p.z - b.z) < b.d / 2 + r
  && p.y < b.y + b.h + r && p.y > b.y - r;

test('la abeja chiquita entra al caño volando a su altura de siempre; la gigante no', () => {
  const small = SIZES.small.radius;
  const y = -0.2 + SIZES.small.eyeMin; // 10 cm sobre la arena
  for (const z of [mouth.z - 0.3, mouth.z + 0.1, PIPE.wallZ - 0.05]) {
    assert.ok(!objects.colliders.some((b) => isInside(b, { x: mouth.x, y, z }, small)), `chiquita choca en z = ${z}`);
  }
  assert.ok(objects.inPipe({ x: mouth.x, y, z: mouth.z + 0.2 }), 'adentro del caño');
  assert.ok(!objects.inPipe({ x: mouth.x, y, z: mouth.z - 0.2 }), 'todavía afuera');
  const giant = SIZES.giant.radius;
  assert.ok(objects.colliders.some((b) => isInside(b, { x: mouth.x, y: -0.2 + SIZES.giant.eyeMin, z: mouth.z + 0.1 }, giant)), 'la gigante choca');
});

test('tomar el polen y el emisor los esconde', () => {
  const o = createChapterObjects({ places: P, floorAt: () => 0 });
  const pollen = o.flower.getObjectByName('polen');
  assert.equal(pollen.visible, true);
  o.takePollen();
  assert.equal(pollen.visible, false);
  const emitter = o.group.getObjectByName('emisor de canto de aves');
  o.hideEmitter();
  assert.equal(emitter.visible, false);
});
