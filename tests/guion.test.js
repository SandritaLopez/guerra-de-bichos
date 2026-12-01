// Pruebas en Node del motor de guion (src/guion.js) y de los pasos del
// capítulo 1 (src/capitulo1.js): npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScript } from '../src/guion.js';
import { STEPS, PLACES, REACH, INTRO, INTRO_TITLE } from '../src/capitulo1.js';
import { ENDING } from '../src/capitulo4.js';
import { LOGS } from '../src/capitulo3.js';

// Estado de un cuadro: la abeja en algún lugar, sin nada más
const state = (extra = {}) => ({
  position: { x: 0, y: 3, z: 0 }, size: 'giant', scenesDone: {}, underBench: false, songUsed: false, inPipe: false, ...extra,
});
const at = (place, extra) => state({ position: { x: place.x, y: 1, z: place.z }, ...extra });

test('el motor empieza por el primer paso y avanza de a uno, en orden', () => {
  const steps = [
    { id: 'a', done: (s) => s.a },
    { id: 'b', done: (s) => s.b },
  ];
  const script = createScript(steps);
  assert.deepEqual(script.update({}).map((e) => e.step.id), ['a']);
  assert.deepEqual(script.update({ b: true }), [], 'b todavía no es el paso actual');
  // Aunque a y b se cumplan en el mismo cuadro, se avanza un paso por cuadro
  assert.deepEqual(script.update({ a: true, b: true }).map((e) => e.step?.id), ['b']);
  assert.deepEqual(script.update({ a: true, b: true }).map((e) => e.type), ['end']);
  assert.equal(script.finished, true);
  assert.deepEqual(script.update({ a: true, b: true }), [], 'terminado, no hace nada más');
});

test('el motor puede empezar por otro paso (para probar)', () => {
  const script = createScript([{ id: 'a', done: () => true }, { id: 'b', done: () => false }], { from: 1 });
  assert.equal(script.update({})[0].step.id, 'b');
  assert.throws(() => createScript([{ id: 'a', done: () => true }], { from: 3 }));
});

test('el motor cuenta el tiempo de cada paso', () => {
  const script = createScript([{ id: 'espera', done: (s, elapsed) => elapsed >= 2 }, { id: 'fin', done: () => false }]);
  script.update({});
  assert.deepEqual(script.update({}, 1.5), []);
  assert.equal(script.update({}, 0.5)[0].step.id, 'fin');
  assert.equal(script.elapsed, 0);
});

test('capítulo 1: 9 pasos con los mensajes de historia-y-capitulos.md', () => {
  assert.deepEqual(STEPS.map((s) => s.message), [
    'Sal a la costanera y acostúmbrate a volar.',
    null,
    'Detectamos una Primaverina en la plaza. Toma su polen.',
    'Prueba achicarte y pasa por debajo de los bancos.',
    null,
    '¡Una avispa se ha llevado la Primaverina! No la sigas, es peligroso. Busca un emisor de canto de aves sobre un auto del embotellamiento, al norte.',
    'Ve a la alcantarilla de la costa. Es el camino hacia el laboratorio.',
    'Un bicho bloquea la alcantarilla. Usa el canto.',
    'El camino está libre. Entra chiquita por la alcantarilla.',
  ]);
  assert.deepEqual(STEPS.map((s) => s.scene ?? null), [null, 'lomo', null, null, 'avispa', null, null, null, null]);
});

test('capítulo 1: Shift se desbloquea al tomar el polen y E al tomar el emisor', () => {
  const unlocks = STEPS.map((s) => s.unlock ?? null);
  assert.equal(unlocks.indexOf('shrink'), STEPS.findIndex((s) => s.id === 'primaverina') + 1);
  assert.equal(unlocks.indexOf('song'), STEPS.findIndex((s) => s.id === 'emisor') + 1);
});

test('capítulo 1: las balizas marcan la Primaverina, el emisor y la alcantarilla', () => {
  assert.deepEqual([...new Set(STEPS.map((s) => s.target).filter(Boolean))], ['primaverina', 'emisor', 'alcantarilla']);
});

test('capítulo 1 completo, de punta a punta, con estados de juego', () => {
  const script = createScript(STEPS);
  const frames = [
    state(), // empieza
    state(), // todavía no se acercó al mar
    state({ position: { x: -40, y: 3, z: PLACES.sea.z - 1 } }), // → lomo
    state({ scenesDone: { lomo: true } }), // → primaverina
    at({ x: PLACES.primaverina.x + REACH.primaverina + 0.5, z: PLACES.primaverina.z }), // lejos todavía
    at(PLACES.primaverina), // → bancos
    at(PLACES.bench, { size: 'giant', underBench: true }), // gigante no cuenta
    at(PLACES.bench, { size: 'small', underBench: true }), // → avispa
    state({ scenesDone: { lomo: true, avispa: true } }), // → emisor
    at(PLACES.emisor), // → costa
    at(PLACES.alcantarilla), // → canto
    at(PLACES.bicho), // sin el canto, nada
    at(PLACES.bicho, { songUsed: true }), // → alcantarilla
    at(PLACES.alcantarilla, { size: 'giant', inPipe: true }), // gigante no entra
    at(PLACES.alcantarilla, { size: 'small', inPipe: true }), // → fin
  ];
  const seen = [];
  for (const f of frames) {
    for (const e of script.update(f, 1 / 60)) seen.push(e.type === 'end' ? 'fin' : e.step.id);
  }
  assert.deepEqual(seen, ['costanera', 'lomo', 'primaverina', 'bancos', 'avispa', 'emisor', 'costa', 'canto', 'alcantarilla', 'fin']);
});

test('viñetas del inicio (después de la portada) y del final: los textos de la historia', () => {
  assert.equal(INTRO_TITLE, 'GUERRA DE BICHOS');
  assert.equal(INTRO.length, 5);
  assert.equal(INTRO[0], 'Hace años, las catástrofes climáticas cambiaron el aire del mundo: cada vez había más oxígeno.');
  assert.ok(INTRO[3].includes('desde el laboratorio central'));
  assert.ok(INTRO.at(-1).startsWith('Hoy, tú eres una abejita'));
  assert.equal(ENDING.length, 6, 'el final: las 6 viñetas');
});

// Estimación del recuadro de las viñetas con el aspecto de pantalla (index.html):
// 560 px de ancho, 28 px de margen y 10 px de borde por lado, letra monoespaciada
// de 17 px (unos 0,6 em por letra) con interlineado 1,55. Lo demás del cuadro
// (título, pie y márgenes) suma unos 130 px.
function boxHeight(text, width) {
  const inner = Math.min(560, width - 32) - 2 * 28 - 2 * 10;
  const perLine = Math.floor(inner / (17 * 0.6));
  let lines = 1;
  let used = 0;
  for (const word of text.split(' ')) {
    const need = used ? used + 1 + word.length : word.length;
    if (need > perLine) { lines++; used = word.length; } else used = need;
  }
  return lines * 17 * 1.55 + 130;
}

test('todos los textos de las viñetas entran en el recuadro (en pantallas de 1280 × 720 o más)', () => {
  for (const text of [...INTRO, ...LOGS, ...ENDING]) {
    const h = boxHeight(text, 1280);
    assert.ok(h < 720 - 32, `«${text.slice(0, 40)}…»: ${h.toFixed(0)} px`);
  }
  // (en un celular apaisado, el más largo se desplaza adentro del recuadro: max-height y overflow en index.html)
});
