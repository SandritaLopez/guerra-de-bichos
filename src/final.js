// Final de un capítulo: fundido a negro, mapa de Era y, con Enter, el capítulo
// siguiente o, después del último, la pantalla «FIN» (con su imagen de fondo).
// Ahí otro Enter vuelve a empezar. El HTML y el estilo están en index.html.
//
// El mapa (1 de diciembre): las 4 imágenes de los capítulos en fila, unidas por
// una línea de puntos. Los capítulos jugados quedan iluminados y los que faltan,
// oscuros. Al terminar un capítulo, una abejita vuela por la línea de puntos
// desde su imagen hasta la del capítulo siguiente, que queda marcada como el
// objetivo. (Antes era la ciudad vista desde arriba, con balizas; se reemplazó.)
// Las imágenes están en public/imagenes/, en WebP.
//
// El mismo mapa se ve también al empezar el juego (showIntro): después de la
// portada, con el capítulo 1 como «Siguiente» y la abejita sobre él; «Seguir»
// lleva a las viñetas del inicio.

const FADE = 1000; // ms, igual que la transición de #fundido en index.html
export const FLIGHT_MS = 2600; // lo que tarda la abejita en volar a la imagen siguiente

// Las imágenes del mapa, una por capítulo
export const MAP_IMAGES = ['mapa-1-ciudad', 'mapa-2-templo', 'mapa-3-laboratorio', 'mapa-4-batalla'];
export const CHAPTER_TITLES = ['La ciudad perdida', 'El jardín liberado', 'El laboratorio', 'La ciudad de noche'];

/**
 * Cómo se ve cada capítulo en el mapa después de terminar el capítulo done
 * (1 a 4; 0, al empezar el juego): 'jugado' (iluminado), 'siguiente' (el objetivo: oscuro, con borde
 * que late) o 'falta' (oscuro).
 */
export function mapStates(done, count = MAP_IMAGES.length) {
  return Array.from({ length: count }, (_, k) => (k < done ? 'jugado' : k === done ? 'siguiente' : 'falta'));
}

/**
 * Por dónde vuela la abejita: { from, to } (índices de las imágenes). Si no
 * vuela, from = to: al empezar el juego (done 0), sobre la primera; después del
 * último capítulo, sobre la última.
 */
export function beeFlight(done, count = MAP_IMAGES.length) {
  const from = Math.max(0, Math.min(count, done) - 1);
  return { from, to: Math.min(done, count - 1) };
}

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// done: cuántos capítulos están completados (el que acaba de terminar).
// nextChapter(): si hay un capítulo siguiente, «Seguir» lo abre (si no, sale el
// cartel del final). restart(): «Volver a empezar».
// onMap(): a oscuras, justo antes de mostrar el mapa (main.js suelta el mouse).
// endTitle: el cartel del final, sin capítulo siguiente: «CONTINUARÁ» o, después
// del capítulo 4, «FIN» (con final.webp de fondo).
export function createChapterEnd({ done = 1, nextChapter = null, restart = () => location.reload(), onMap, endTitle = null }) {
  const fade = $('fundido');
  const map = $('mapa');
  const end = $('continuara');
  const bee = $('mapa-abeja');
  if (endTitle) {
    end.querySelector('p').textContent = endTitle;
    end.setAttribute('aria-label', endTitle);
    end.classList.toggle('fin', endTitle === 'FIN');
  }
  const html = document.documentElement;

  // Las 4 imágenes, con su número, su título y su estado (render: según cuántos
  // capítulos están completados)
  const row = $('mapa-fila');
  const cards = MAP_IMAGES.map((name, k) => {
    const card = document.createElement('figure');
    card.innerHTML = `<img src="${import.meta.env?.BASE_URL ?? '/'}imagenes/${name}.webp" alt="" loading="lazy" decoding="async">
      <figcaption><span class="numero">${k + 1}</span> ${CHAPTER_TITLES[k]} <span class="estado"></span></figcaption>`;
    row.append(card);
    return card;
  });
  let flight = null;
  function render(completed) {
    const states = mapStates(completed);
    cards.forEach((card, k) => {
      card.className = `capitulo ${states[k]}`;
      card.querySelector('.estado').textContent = states[k];
    });
    flight = beeFlight(completed);
    landed = false;
  }

  // La abejita, sobre el centro de una imagen (en píxeles, dentro de la fila)
  const centerOf = (k) => {
    const img = cards[k].querySelector('img');
    return { x: img.offsetLeft + img.offsetWidth / 2, y: img.offsetTop + img.offsetHeight / 2 };
  };
  // La línea de puntos: del centro de la primera imagen al de la última
  function drawLine() {
    const a = centerOf(0);
    const b = centerOf(cards.length - 1);
    const line = $('mapa-linea');
    line.style.left = `${a.x}px`;
    line.style.top = `${a.y}px`;
    line.style.width = `${b.x - a.x}px`;
  }
  const placeBee = (k) => {
    const p = centerOf(k);
    bee.style.left = `${p.x}px`;
    bee.style.top = `${p.y}px`;
  };
  let landed = false;
  // (al cambiar el tamaño de la ventana, todo se vuelve a ubicar)
  addEventListener('resize', () => {
    if (map.hidden) return;
    drawLine();
    if (landed) placeBee(flight.to);
  });

  // La abejita vuela de una imagen a la otra, por la línea, y aterriza
  async function fly() {
    drawLine();
    placeBee(flight.from);
    bee.hidden = false;
    if (flight.from === flight.to) {
      landed = true;
      cards[flight.to].classList.add('llego'); // (al empezar: el capítulo 1, el objetivo)
      return;
    }
    await wait(500);
    const a = centerOf(flight.from);
    const b = centerOf(flight.to);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const animation = bee.animate(
      [{ left: `${a.x}px`, top: `${a.y}px` }, { left: `${b.x}px`, top: `${b.y}px` }],
      { duration: reduce ? 1 : FLIGHT_MS, easing: 'ease-in-out', fill: 'forwards' },
    );
    await animation.finished.catch(() => {});
    placeBee(flight.to);
    animation.cancel();
    landed = true;
    cards[flight.to].classList.add('llego');
  }

  let stage = 'playing'; // 'intro' → 'playing' → 'fading' → 'map' → 'continue'
  let onIntroDone = null;

  /** Al empezar el juego: el mapa, con el capítulo 1 como «Siguiente». «Seguir» llama a done(). */
  function showIntro(then) {
    if (stage !== 'playing') return;
    stage = 'intro';
    onIntroDone = then;
    render(0);
    html.classList.add('en-mapa');
    map.hidden = false;
    $('mapa-seguir').focus({ preventScroll: true });
    fly();
  }

  async function start() {
    if (stage !== 'playing') return;
    stage = 'fading';
    fade.classList.add('negro');
    await wait(FADE);
    // A oscuras: el mapa encima de todo y el mouse suelto
    html.classList.add('en-mapa');
    render(done);
    onMap?.();
    if (document.pointerLockElement) document.exitPointerLock();
    map.hidden = false;
    await wait(200);
    fade.classList.remove('negro');
    await wait(FADE * 0.6);
    stage = 'map';
    $('mapa-seguir').focus({ preventScroll: true });
    fly();
  }

  async function next() {
    if (stage === 'intro') {
      // Del mapa del inicio, a las viñetas (y de ahí al capítulo 1)
      stage = 'playing';
      map.hidden = true;
      bee.hidden = true;
      html.classList.remove('en-mapa');
      const then = onIntroDone;
      onIntroDone = null;
      then?.();
    } else if (stage === 'map' && nextChapter) {
      // Al capítulo siguiente: fundido a negro y se abre
      stage = 'leaving';
      fade.classList.add('negro');
      await wait(FADE);
      nextChapter();
    } else if (stage === 'map') {
      map.hidden = true;
      end.hidden = false;
      stage = 'continue';
      $('continuara-otra-vez').focus({ preventScroll: true });
    } else if (stage === 'continue') {
      restart(); // volver a empezar el capítulo 1
    }
  }

  $('mapa-seguir').addEventListener('click', next);
  $('continuara-otra-vez').addEventListener('click', next);
  addEventListener('keydown', (e) => {
    if (e.code !== 'Enter' && e.code !== 'NumpadEnter') return;
    if (stage !== 'intro' && stage !== 'map' && stage !== 'continue') return;
    e.preventDefault(); // (si no, el botón con foco también lo tomaría como clic)
    next();
  });

  return {
    start,
    showIntro,
    update() {},
    get stage() { return stage; },
  };
}
