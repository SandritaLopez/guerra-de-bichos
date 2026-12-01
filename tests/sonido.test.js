// Pruebas en Node del sonido (src/sound.js) que no necesitan el navegador: que
// estén los audios, que el mar suene donde debe, que no haya aves de ambiente y
// que el canto (E) sean los silbidos generados.
// Cómo suena cada cosa lo prueba la autora en el navegador. npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as THREE from 'three';
import { AMBIENT_FILES, SONG, seaVolume } from '../src/sound.js';
import { SAND_EDGE, SHORE, COAST } from '../src/city.js';
import { createWasp, createSleepingBug } from '../src/bichos.js';
import { CHAPTER1_PLACES as P } from '../src/places.js';

const file = (name) => new URL(`../public/sounds/${name}.mp3`, import.meta.url);

test('los audios están en public/sounds/ y son mp3: el mar y los grillos (y nada de aves)', () => {
  assert.deepEqual(AMBIENT_FILES, { sea: 'mar-olas', crickets: 'grillos' }, 'las aves no son ambiente');
  assert.ok(!existsSync(file('aves-parque')), 'aves-parque.mp3 ya no se usa');
  for (const name of Object.values(AMBIENT_FILES)) {
    assert.ok(existsSync(file(name)), `falta public/sounds/${name}.mp3`);
    const head = readFileSync(file(name)).subarray(0, 3);
    const id3 = head.toString('latin1') === 'ID3';
    const frame = head[0] === 0xff && (head[1] & 0xe0) === 0xe0; // comienzo de un cuadro MPEG
    assert.ok(id3 || frame, `${name}.mp3 no parece un mp3`);
  }
});

// Las zonas de sound.js como las arma city.js: el parque (150 m) y el bulevar
const zones = {
  crickets: [{ x0: -75, x1: 75, z0: -75, z1: 75 }],
  sandEdge: SAND_EDGE,
  shore: SHORE,
};

test('el canto de aves (E) son silbidos generados, sin archivo, que suben y bajan', () => {
  assert.ok(SONG.notes.length >= 5);
  for (const [start, from, to, seconds] of SONG.notes) {
    assert.ok(start >= 0 && seconds > 0 && seconds < 0.5);
    assert.ok(from >= 2000 && to >= 2000, 'agudos, como un pájaro');
  }
  const ups = SONG.notes.filter(([, from, to]) => to > from).length;
  assert.ok(ups > 0 && ups < SONG.notes.length, 'unos suben y otros bajan');
  const code = readFileSync(new URL('../src/sound.js', import.meta.url), 'utf8');
  assert.ok(!/birdsVolume|BIRDS_VOLUME|SONG\.file/.test(code), 'sin aves de ambiente ni audio para el canto');
});

test('el mar suena en la playa y en la costanera, y no en el parque', () => {
  assert.equal(seaVolume(zones, 0, (SAND_EDGE + SHORE) / 2, 0), 1, 'en la arena, al ras, al máximo');
  assert.ok(seaVolume(zones, 0, (COAST + SAND_EDGE) / 2, 1) >= 0.6, 'en la costanera, fuerte');
  assert.equal(seaVolume(zones, 0, 0, 2), 0, 'en el parque, nada');
});

test('la avispa del capítulo 1 está «en vuelo» desde que aparece hasta que se pierde (suena su vuelo)', () => {
  const wasp = createWasp();
  assert.equal(wasp.flying, false);
  wasp.play(new THREE.Vector3(0, 10, 0), [new THREE.Vector3(8, 16, 12), new THREE.Vector3(70, 45, 110)], null);
  assert.equal(wasp.flying, true);
  for (let t = 0; t < wasp.duration + 5; t += 0.1) wasp.update(0.1);
  assert.equal(wasp.flying, false, 'se perdió: se calla');
});

test('el dormilón dice si se despertó recién (para chillar una sola vez)', () => {
  const bug = createSleepingBug(P.bicho, -0.2, Math.PI / 2);
  assert.equal(bug.wakeUp(), true);
  assert.equal(bug.wakeUp(), false, 'la segunda vez, no');
});

test('sin lluvia: no hay audio de lluvia ni truenos', () => {
  assert.ok(!Object.values(AMBIENT_FILES).includes('lluvia-truenos'));
  const code = readFileSync(new URL('../src/sound.js', import.meta.url), 'utf8')
    + readFileSync(new URL('../src/ambience.js', import.meta.url), 'utf8')
    + readFileSync(new URL('../src/menu.js', import.meta.url), 'utf8');
  assert.ok(!/lluvia-truenos|toggleRain|onThunder|KeyL/.test(code));
});
