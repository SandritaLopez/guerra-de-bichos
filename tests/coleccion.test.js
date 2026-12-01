// Pruebas en Node de la colección (src/coleccion.js): npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAPTERS, createCollection } from '../src/coleccion.js';

test('la colección tiene los 4 capítulos; en el 1, la Primaverina y el emisor', () => {
  assert.deepEqual(CHAPTERS.map((c) => c.number), [1, 2, 3, 4]);
  assert.deepEqual(CHAPTERS[0].items.map((i) => i.id), ['primaverina', 'emisor']);
  // Capítulo 2: los 8 Lirios Lazo, figuritas numeradas de 1 a 8
  assert.equal(CHAPTERS[1].grid, true);
  assert.deepEqual(CHAPTERS[1].items.map((i) => i.id), [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `lirio-${n}`));
  assert.deepEqual(CHAPTERS[1].items.map((i) => i.number), [1, 2, 3, 4, 5, 6, 7, 8]);
  // Cada figurita con el color de su lirio
  assert.equal(new Set(CHAPTERS[1].items.map((i) => i.color)).size, 8);
  for (const i of CHAPTERS[1].items) assert.match(i.color, /^#[0-9a-f]{6}$/);
});

test('lo conseguido se guarda y se vuelve a cargar (para el capítulo siguiente)', () => {
  let changes = 0;
  const a = createCollection(undefined, { onChange: () => changes++ });
  a.add('primaverina');
  a.add('lirio-3');
  assert.equal(changes, 2);
  const b = createCollection();
  b.load(JSON.parse(JSON.stringify(a.save())));
  assert.equal(b.has('primaverina'), true);
  assert.equal(b.has('lirio-3'), true);
  assert.equal(b.has('emisor'), false);
  b.load({ inventado: 3, emisor: 'mucho' }); // lo que no existe o no es un número, no
  assert.equal(b.has('emisor'), false);
});

test('un objeto único se consigue una sola vez: el segundo no es logro', () => {
  const c = createCollection();
  assert.equal(c.has('primaverina'), false);
  assert.deepEqual(c.add('primaverina'), { item: c.item('primaverina'), count: 1, complete: true });
  assert.equal(c.has('primaverina'), true);
  assert.equal(c.complete('primaverina'), true);
  assert.equal(c.add('primaverina'), null);
  assert.equal(c.has('emisor'), false, 'los demás siguen sin conseguir');
});

test('lo que se junta de a varios cuenta hasta el total', () => {
  const c = createCollection([{ number: 2, title: 'x', items: [{ id: 'flor', name: 'Flor', icon: 'f', total: 3 }] }]);
  assert.deepEqual([1, 2, 3].map(() => c.add('flor')).map((a) => [a.count, a.complete]), [[1, false], [2, false], [3, true]]);
  assert.equal(c.add('flor'), null, 'ya están todas');
  assert.equal(c.count('flor'), 3);
});

test('un objeto que no existe o repetido es un error', () => {
  assert.throws(() => createCollection().add('aguijon'));
  assert.throws(() => createCollection([{ number: 1, title: 'x', items: [{ id: 'a' }, { id: 'a' }] }]));
});

test('al abrir un capítulo se olvida lo conseguido en él y en los siguientes (cada lirio se cuenta recién al tomarlo)', () => {
  let changes = 0;
  const c = createCollection(undefined, { onChange: () => changes++ });
  // Una partida anterior del capítulo 2 que llegó a 7 lirios, y el capítulo 3 a medias
  for (const id of ['primaverina', 'emisor', ...[1, 2, 3, 4, 5, 6, 7].map((n) => `lirio-${n}`), 'escritos']) c.add(id);
  changes = 0;
  c.forgetFrom(2);
  assert.equal(changes, 1, 'avisa una vez (main.js lo guarda)');
  assert.equal(c.has('primaverina') && c.has('emisor'), true, 'lo del capítulo 1 queda');
  for (let n = 1; n <= 8; n++) assert.equal(c.has(`lirio-${n}`), false, `lirio ${n} sin contar`);
  assert.equal(c.has('escritos'), false);
  c.forgetFrom(2);
  assert.equal(changes, 1, 'sin cambios, no avisa');
  // Al volver a jugar, el 8.º lirio solo aparece cuando se lo toma
  for (let n = 1; n <= 7; n++) c.add(`lirio-${n}`);
  assert.equal(c.has('lirio-8'), false);
});
