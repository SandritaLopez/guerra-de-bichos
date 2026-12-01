// Pruebas en Node de los bichos del capítulo 1 (src/bichos.js): npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSeaBack, createWasp, createSleepingBug } from '../src/bichos.js';
import { CHAPTER1_PLACES as P } from '../src/places.js';
import { PIPE } from '../src/objects.js';

const run = (thing, seconds) => { for (let i = 0; i < Math.round(seconds * 60); i++) thing.update(1 / 60); };

test('el lomo es enorme, asoma una sola vez sobre el agua y se hunde', () => {
  const back = createSeaBack(P.lomo);
  const body = back.mesh.getObjectByName('lomo');
  body.geometry.computeBoundingBox();
  const size = body.geometry.boundingBox.getSize(new THREE.Vector3());
  assert.ok(size.x >= 150 && size.x <= 200, `largo ${size.x.toFixed(0)} m`);
  const top = body.geometry.boundingBox.max.y;
  assert.ok(top >= 15 && top <= 22, `asoma ${top.toFixed(1)} m sobre el agua`);
  assert.ok(P.lomo.z <= -295 - 120 && P.lomo.z >= -295 - 150, 'a 120 a 150 m de la orilla');
  assert.equal(back.mesh.visible, false);
  const look = back.play(-10);
  assert.equal(look.x, -10, 'frente a la abeja');
  run(back, 6);
  assert.ok(back.mesh.visible && body.position.y > -1, 'asomó entero');
  run(back, back.duration);
  assert.equal(back.mesh.visible, false, 'se hundió');
  back.play();
  assert.equal(back.mesh.visible, false, 'no vuelve a asomar');
});

test('la avispa agarra la flor y se va con ella', () => {
  const scene = new THREE.Scene();
  const flower = new THREE.Object3D();
  const wasp = createWasp();
  scene.add(flower, wasp.group);
  const above = new THREE.Vector3(8, 4, 8);
  const route = [new THREE.Vector3(16, 10, 20), new THREE.Vector3(40, 25, 60)];
  wasp.play(above, route, flower);
  run(wasp, 0.3);
  assert.equal(flower.parent, scene, 'todavía no la agarró');
  run(wasp, 1);
  assert.notEqual(flower.parent, scene, 'la lleva');
  run(wasp, wasp.duration);
  const end = flower.getWorldPosition(new THREE.Vector3());
  assert.ok(end.distanceTo(route[1]) < 2, 'se fue lejos con la flor');
});

test('el bicho dormido tapa la boca de la alcantarilla hasta que se despierta', () => {
  const bug = createSleepingBug(P.bicho, -0.2, Math.PI / 2);
  const b = bug.collider;
  // Tapa la boca (x = 30, z = −249,6) de punta a punta y llega hasta el caño
  assert.ok(b.x - b.w / 2 < P.alcantarilla.x - 1 && b.x + b.w / 2 > P.alcantarilla.x + 1);
  assert.ok(b.z + b.d / 2 > PIPE.wallZ - PIPE.out - 0.12, 'pegado a la boca');
  assert.ok(b.z + b.d / 2 < PIPE.wallZ - PIPE.out, 'sin meterse en el caño');
  assert.ok(b.w >= 6 && b.w <= 8, `mide ${b.w.toFixed(1)} m`);
  bug.wakeUp();
  assert.ok(b.y < -100, 'ya no choca');
  // Al irse no se mete en el muro de la costanera ni en la balaustrada (z > −249):
  // se miran las puntas del caparazón con las patas mientras gira y camina
  for (let i = 0; i < 9 * 60; i++) {
    bug.update(1 / 60);
    if (!bug.group.visible) break;
    const yaw = bug.group.rotation.y;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const back = 7 - 0.5 * 7 / 4.2; // de la cola al centro del modelo (con la cabeza adelante)
    const tips = [[-back * 0.62, 2.67], [-back * 0.62, -2.67], [4.34, 1], [4.34, -1]];
    for (const [a, s] of tips) {
      const z = bug.group.position.z + fz * a - fx * s;
      assert.ok(z < -249, `una punta se mete en el muro (z = ${z.toFixed(2)})`);
    }
  }
  assert.equal(bug.group.visible, false, 'se fue al mar');
});
