// Menú de Esc (como el del Nivel 11): un cuadro en el centro con Continuar,
// colección, noche (solo con ?debug), sonido y la lista de controles según el modo. Es una pausa:
// mientras está abierto el juego queda quieto y el sonido se calla (main.js
// mira `open`), y no se va solo (antes se desvanecía a los 10 s, y el juego
// seguía de fondo). En pantallas táctiles lo abre el botón ☰. El HTML y el
// estilo están en index.html.

const ESC_GUARD = 400; // ms: el mismo Esc que lo abrió no lo cierra
const $ = (id) => document.getElementById(id);

const CONTROLS = {
  fly: [
    ['Mouse', 'mirar (hacé clic para capturarlo)'],
    ['W / S', 'avanzar y retroceder hacia donde mirás'],
    ['A / D', 'de costado'],
    ['Clic derecho', 'mantener para ir más rápido'],
    ['Espacio / C', 'subir y bajar recto'],
    ['Shift', 'cambiar de tamaño'],
  ],
  aerial: [
    ['Arrastrar', 'girar'],
    ['Clic derecho', 'mover'],
    ['Rueda', 'acercar y alejar'],
  ],
  song: ['E', 'canto de aves'], // desde que se toma el emisor (capítulo 1)
  // Capítulo 2: polen pegajoso de los Lirios Lazo y mirar hacia atrás
  chapter2: [['Clic izquierdo', 'lanzar polen'], ['Q', 'mantener para mirar atrás']],
  // Capítulo 3: las hojas de la Planta acorazada
  chapter3: [['F', 'usar una hoja (invisible 6 s)']],
  keys: [['Tab', 'colección'], ['M', 'sonido'], ['Esc', 'este menú']],
  // Solo con ?debug: vista aérea y noche (cada capítulo tiene su hora)
  debug: { fly: [['V', 'vista aérea']], aerial: [['V', 'volar']], keys: [['N', 'noche']] },
  // El juego se juega con teclado (y mouse): en pantallas táctiles solo se avisa
  touch: [['Teclado y mouse', 'hacen falta para jugar'], ['☰', 'este menú']],
};
const MODE_NAMES = { fly: 'Vuelo', aerial: 'Vista aérea' };

// cameraModes: { mode, locked, lock(), cancelLock() }
// debug: con ?debug se muestran V y N y el botón de la noche
// hasSong(): si ya tiene el emisor de canto de aves (capítulo 1): entonces se
// muestra E en los controles
// onCollection(): el botón «Colección» (abre la planilla, planilla.js)
// canOpen(): si Esc o ☰ pueden abrirlo (no sobre la portada ni las viñetas)
// onToggle(open): se abrió o se cerró (main.js pausa el sonido)
export function createMenu({ cameraModes, ambience, sound, debug = false, hasSong = () => false, chapter = 1, onCollection, canOpen = () => true, onToggle }) {
  const html = document.documentElement;
  const menu = $('menu');
  let open = false;
  let since = 0; // cuándo se abrió
  let touch = matchMedia('(hover: none) and (pointer: coarse)').matches;
  let shownControls = '';

  function setTouch(on) {
    if (on === touch) return;
    touch = on;
    refresh();
  }
  // Lo decide el último dedo o mouse que se usó (hay notebooks con pantalla táctil)
  addEventListener('pointerdown', (e) => setTouch(e.pointerType === 'touch'), { capture: true });

  function show() {
    if (open || !canOpen()) return;
    open = true;
    since = performance.now();
    cameraModes.cancelLock(); // si quedaba un pedido de capturar el mouse
    menu.hidden = false;
    html.classList.add('menu-abierto');
    refresh();
    onToggle?.(true);
  }

  function hide() {
    if (!open) return;
    open = false;
    if (menu.contains(document.activeElement)) document.activeElement.blur();
    menu.hidden = true;
    html.classList.remove('menu-abierto');
    refresh();
    onToggle?.(false);
  }

  /** Cierra y, volando, vuelve a capturar el mouse (lo llama un clic: el navegador lo permite). */
  function resume() {
    hide();
    cameraModes.lock();
  }

  $('menu-noche').hidden = !debug;
  $('menu-continuar').addEventListener('click', resume);
  $('menu-coleccion').addEventListener('click', () => onCollection?.());
  $('menu-noche').addEventListener('click', () => ambience.toggleNight());
  $('menu-sonido').addEventListener('click', () => sound.toggleMute());
  $('abrir-menu').addEventListener('click', show);
  // Clic fuera del cuadro: cerrar (como Continuar)
  menu.addEventListener('click', (e) => {
    if (e.target === menu) resume();
  });

  addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.code !== 'Escape') return; // (L, N, M o V con el menú abierto: sigue abierto)
    if (!open) show();
    else if (performance.now() - since > ESC_GUARD) hide();
  });

  const state = (button, on) => {
    button.setAttribute('aria-pressed', on);
    button.querySelector('.estado').textContent = on ? 'sí' : 'no';
  };
  const rows = (list) => list.map(([key, what]) => `<dt>${key}</dt><dd>${what}</dd>`).join('');

  /** Vuelve a escribir los estados y la lista de controles. */
  function refresh() {
    const { mode } = cameraModes;
    html.classList.toggle('tactil', touch);
    if (!open) return;
    state($('menu-noche'), ambience.night);
    state($('menu-sonido'), !sound.muted);
    const extra = (list) => (debug ? list : []);
    const song = mode === 'fly' && hasSong() ? [CONTROLS.song] : [];
    if (mode === 'fly' && chapter >= 2) song.push(...CONTROLS.chapter2);
    if (mode === 'fly' && chapter >= 3) song.push(...CONTROLS.chapter3);
    const controls = touch ? rows(CONTROLS.touch)
      : rows([...CONTROLS[mode], ...song, ...extra(CONTROLS.debug[mode])]) + rows([...extra(CONTROLS.debug.keys), ...CONTROLS.keys]);
    if (controls !== shownControls) $('menu-controles').innerHTML = shownControls = controls;
    $('menu-modo').textContent = touch ? 'Pantalla táctil' : MODE_NAMES[mode];
  }

  refresh();
  // show() lo llama también main.js cuando el mouse se soltó con Esc (con el mouse
  // capturado, Esc no llega como tecla); hide(), cuando se lo vuelve a capturar.
  return { show, hide, refresh, get open() { return open; } };
}
