// Pruebas en Node del mapa del final (src/final.js) y de las imágenes
// (public/imagenes/): npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync, existsSync } from 'node:fs';
import { MAP_IMAGES, CHAPTER_TITLES, mapStates, beeFlight } from '../src/final.js';

const image = (name) => new URL(`../public/imagenes/${name}.webp`, import.meta.url);

test('las 4 imágenes del mapa, la portada y el final están en WebP, livianas', () => {
  assert.deepEqual(MAP_IMAGES, ['mapa-1-ciudad', 'mapa-2-templo', 'mapa-3-laboratorio', 'mapa-4-batalla']);
  for (const name of [...MAP_IMAGES, 'portada', 'final']) {
    assert.ok(existsSync(image(name)), `falta public/imagenes/${name}.webp`);
    const head = readFileSync(image(name)).subarray(0, 12).toString('latin1');
    assert.ok(head.startsWith('RIFF') && head.endsWith('WEBP'), `${name}.webp no es WebP`);
    const kb = statSync(image(name)).size / 1024;
    assert.ok(kb < 400, `${name}.webp pesa ${kb.toFixed(0)} KB (las PNG pesaban unos 2 MB)`);
  }
  assert.equal(CHAPTER_TITLES.length, 4);
  // Las PNG originales quedan fuera de public/ (no entran al build)
  for (const name of [...MAP_IMAGES, 'portada', 'final']) {
    assert.ok(!existsSync(new URL(`../public/imagenes/${name}.png`, import.meta.url)), `${name}.png sigue en public/`);
    assert.ok(existsSync(new URL(`../imagenes-originales/${name}.png`, import.meta.url)), `${name}.png no está en imagenes-originales/`);
  }
});

test('en el mapa, los capítulos jugados se iluminan, el siguiente es el objetivo y los demás quedan oscuros', () => {
  assert.deepEqual(mapStates(0), ['siguiente', 'falta', 'falta', 'falta'], 'al empezar el juego: el capítulo 1 es el siguiente');
  assert.deepEqual(mapStates(1), ['jugado', 'siguiente', 'falta', 'falta']);
  assert.deepEqual(mapStates(2), ['jugado', 'jugado', 'siguiente', 'falta']);
  assert.deepEqual(mapStates(3), ['jugado', 'jugado', 'jugado', 'siguiente']);
  assert.deepEqual(mapStates(4), ['jugado', 'jugado', 'jugado', 'jugado']);
});

test('la abejita vuela por la línea de puntos hasta la imagen del capítulo siguiente', () => {
  assert.deepEqual(beeFlight(0), { from: 0, to: 0 }, 'al empezar, sobre el capítulo 1');
  assert.deepEqual(beeFlight(1), { from: 0, to: 1 });
  assert.deepEqual(beeFlight(2), { from: 1, to: 2 });
  assert.deepEqual(beeFlight(3), { from: 2, to: 3 });
  assert.deepEqual(beeFlight(4), { from: 3, to: 3 }, 'después del último, se queda en la última');
});

test('la fuente del título (Lilita One) está en el proyecto, con su licencia, y el README la nombra', () => {
  const font = new URL('../public/fuentes/LilitaOne-Regular.ttf', import.meta.url);
  assert.ok(existsSync(font), 'falta la fuente');
  assert.equal(readFileSync(font).subarray(0, 4).toString('hex'), '00010000', 'es TrueType');
  assert.match(readFileSync(new URL('../public/fuentes/OFL.txt', import.meta.url), 'utf8'), /SIL Open Font License/);
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  assert.match(readme, /Lilita One/);
  assert.match(readme, /SIL Open Font License/);
  // Sin cargarla de internet
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(!/fonts\.googleapis|fonts\.gstatic/.test(html));
  assert.match(html, /url\('\/fuentes\/LilitaOne-Regular\.ttf'\)/);
});

test('la abejita de los íconos mira a la derecha, y los mensajes de la Colmena son dorados con texto negro', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  // El dibujo de la abeja (mapa e indicador de tamaño) está dado vuelta en x
  const symbol = html.slice(html.indexOf('<symbol id="dibujo-abeja"'), html.indexOf('</symbol>'));
  assert.match(symbol, /<g transform="matrix\(-1 0 0 1 34 0\)">/);
  assert.equal((html.match(/<use href="#dibujo-abeja"/g) ?? []).length, 3, 'mapa y las dos abejas del tamaño');
  // Cartel grande: fondo dorado, texto negro, bordes redondeados; el objetivo, oscuro con borde dorado
  const rule = (selector) => html.slice(html.indexOf(`${selector} {`), html.indexOf('}', html.indexOf(`${selector} {`)));
  assert.match(rule('#colmena-aviso'), /background: var\(--oro\)/);
  assert.match(rule('#colmena-aviso'), /color: #000/);
  assert.match(rule('#colmena-aviso'), /border-radius/);
  assert.match(rule('#colmena .remitente'), /font: 800/);
  assert.match(rule('#colmena-orden'), /border: 1px solid var\(--oro\)/);
  assert.match(rule('#colmena-orden'), /color: #fff/);
  assert.match(html, /--oro: #ffb627/);
});
