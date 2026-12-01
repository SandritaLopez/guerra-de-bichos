// Planilla de colección y logros. El HTML y el estilo están en index.html; los
// datos, en coleccion.js.
//
// Planilla: Tab la abre y la cierra (también el botón «Colección» del menú de
// Esc). Muestra todo lo que se puede conseguir, por capítulo: lo conseguido con
// su nombre, su dibujo y ✓; lo que falta, «???» con la silueta en gris; lo que
// se junta de a varios, con un contador «3 de 8». Se cierra con un clic, Enter,
// Tab o Esc. El juego se pausa mientras está abierta (lo hace main.js mirando
// `busy`).
//
// Logros: achieve(id) suma el objeto a la colección y, si es nuevo, muestra el
// cuadrito «¡Logro conseguido!» con su nombre y su dibujo. Enseguida se abre
// sola la planilla y el objeto pasa de «???» a conseguido, con su ✓. Se cierra
// sola a los 4 s (o antes, con un clic o Enter). Si llegan varios logros juntos,
// van de a uno. after(fn) deja algo para cuando no quede ninguno (un mensaje de
// la Colmena, por ejemplo).

const TOAST_MS = 1500; // cuánto se ve el cuadrito antes de abrir la planilla
const REVEAL_MS = 700; // la planilla abre con el objeto en «???» y a este tiempo se revela
const AUTO_CLOSE_MS = 4000; // la planilla de un logro se cierra sola
const $ = (id) => document.getElementById(id);

// Dibujos de los objetos (40 × 40), con los colores que tienen en la ciudad
const petals = (n, color, rx, ry, cx = 20, cy = 16) => Array.from({ length: n }, (_, k) => (
  `<ellipse cx="${cx}" cy="${cy - ry}" rx="${rx}" ry="${ry}" fill="${color}" transform="rotate(${(360 / n) * k} ${cx} ${cy})"/>`
)).join('');
const ICONS = {
  // Pétalos lila claro y centro amarillo (objects.js)
  primaverina: `<path d="M20 22v15" stroke="#4c8a35" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M20 31c-4-1-7-4-8-7 4 0 7 2 8 7z" fill="#4c8a35"/>
    ${petals(6, '#d9b3f0', 4, 6.5)}<circle cx="20" cy="16" r="4" fill="#ffd23f"/>`,
  // Caja gris con la rejilla, la antena, la luz verde y el pajarito amarillo
  emisor: `<path d="M30 14V5" stroke="#2a2e33" stroke-width="1.6"/><circle cx="30" cy="4.5" r="2" fill="#7dff8a"/>
    <rect x="5" y="14" width="30" height="20" rx="2" fill="#5d6670"/>
    <circle cx="14" cy="24" r="6.5" fill="#23282d"/><circle cx="14" cy="24" r="3" fill="none" stroke="#3a4047"/>
    <ellipse cx="27.5" cy="23" rx="4" ry="3" fill="#ffd23f"/><path d="M31 22.5l3-1.5-1.5 3z" fill="#ffd23f"/>`,
  // Lirio Lazo (capítulo 2): pétalos como cintas enruladas, del color de cada
  // lirio (item.color y item.tip), y el centro ámbar
  lirio: (item) => `<path d="M20 21v16" stroke="#3f7d33" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M20 35c-5-1-8-4-9-8 5 1 8 3 9 8z" fill="#3f7d33"/>
    <g fill="${item?.color ?? '#7b3fc4'}" stroke="${item?.tip ?? '#c59af0'}" stroke-width="0.8">
      <path d="M20 17C15 9 7 8 6 13c-1 4 4 5 5 2-3 0-2-3 1-2 3 1 5 3 8 4z"/>
      <path d="M20 17C25 9 33 8 34 13c1 4-4 5-5 2 3 0 2-3-1-2-3 1-5 3-8 4z"/>
      <path d="M20 17C17 10 18 4 21 3c4 0 3 5 0 5 0-2 2-3 0-3-2 1-1 6-1 12z"/>
      <path d="M20 17C14 19 9 24 11 27c2 2 5-1 3-3-1 2-3 0-1-1 2-2 5-3 7-6z"/>
      <path d="M20 17C26 19 31 24 29 27c-2 2-5-1-3-3 1 2 3 0 1-1-2-2-5-3-7-6z"/>
    </g>
    <circle cx="20" cy="17" r="3.2" fill="#f2a31b"/>`,
  // Escritos del último humano (capítulo 3): la pantalla celeste de la computadora
  escritos: `<rect x="5" y="7" width="30" height="20" rx="2" fill="#23282c"/>
    <rect x="7.5" y="9.5" width="25" height="15" fill="#06141c"/>
    <g fill="#9fe8ff"><rect x="10" y="12" width="14" height="1.8"/><rect x="10" y="15.5" width="19" height="1.2" opacity="0.7"/>
    <rect x="10" y="18.5" width="16" height="1.2" opacity="0.7"/><rect x="10" y="21.5" width="3" height="1.2"/></g>
    <path d="M17 27h6l1.5 5h-9z" fill="#3a4047"/><rect x="11" y="32" width="18" height="2.2" rx="1" fill="#3a4047"/>`,
  // Hojas de la Planta acorazada (capítulo 3): verdes, con placas claras
  hojas: `<g transform="rotate(-25 20 20)"><path d="M20 4c8 4 9 20 0 30-9-10-8-26 0-30z" fill="#2f5d3a" stroke="#16401f" stroke-width="1"/>
    <g stroke="#8fbf6a" stroke-width="1.6" stroke-linecap="round"><path d="M15 13h10M14 19h12M15 25h10"/></g>
    <path d="M20 6v28" stroke="#16401f" stroke-width="0.8"/></g>`,
  // Flor Recielo (capítulo 4): pétalos verde celeste que brillan, dentro de la
  // cúpula de panal de la Reina (media esfera con celdas hexagonales)
  recielo: `<path d="M3 36a17 17 0 0 1 34 0z" fill="#c98a2a" fill-opacity="0.22" stroke="#8a5a1c" stroke-width="1.4"/>
    <g fill="none" stroke="#8a5a1c" stroke-width="0.8" opacity="0.8">
      <path d="M10 26l3-2 3 2v4l-3 2-3-2zM24 26l3-2 3 2v4l-3 2-3-2zM17 14l3-2 3 2v4l-3 2-3-2zM8 18l2-1.5 2 1.5M28 18l2-1.5 2 1.5"/>
    </g>
    <path d="M20 23v13" stroke="#3f8a5c" stroke-width="2" stroke-linecap="round"/>
    <circle cx="20" cy="20" r="9" fill="#7fffe0" opacity="0.25"/>
    ${petals(7, '#7fffe0', 2.6, 5, 20, 20)}<circle cx="20" cy="20" r="2.8" fill="#f5fff9"/>`,
};
// item: el objeto de la colección (algunos dibujos toman de ahí su color)
const icon = (name, item) => {
  const drawing = typeof ICONS[name] === 'function' ? ICONS[name](item) : ICONS[name] ?? '';
  return `<svg viewBox="0 0 40 40" aria-hidden="true">${drawing}</svg>`;
};

// collection: la de coleccion.js
// onOpen(): se va a abrir la planilla (main.js cierra el menú de Esc)
// onClose(resume): se cerró (con resume, main.js vuelve a capturar el mouse)
// enabled(): si Tab puede abrirla (no durante el final del capítulo)
// onToast(): aparece el cartel de «¡Logro conseguido!» (main.js: suena el acorde)
export function createPlanilla({ collection, onOpen, onClose, enabled = () => true, onToast }) {
  const html = document.documentElement;
  const sheet = $('planilla');
  const list = $('planilla-lista');
  const toast = $('logro');
  let open = false;
  let toasting = false;
  let timers = [];
  const queue = []; // logros que esperan su turno: { item, count }
  const waiting = []; // funciones para cuando no quede ningún logro

  const later = (ms, fn) => timers.push(setTimeout(fn, ms));
  const clearTimers = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };

  // shown: { [id]: cantidad que se muestra } para dibujar un objeto con menos de
  // los que tiene (antes de revelarlo)
  function render(shown = {}, revealed = null) {
    list.innerHTML = collection.chapters.map((chapter) => {
      if (chapter.grid) return gridChapter(chapter, shown, revealed);
      const items = chapter.items.map((it) => {
        const total = it.total ?? 1;
        const count = shown[it.id] ?? collection.count(it.id);
        const got = count > 0;
        const done = count >= total;
        const mark = (total > 1 ? `${count} de ${total}` : '') + (done ? ' ✓' : '');
        const classes = ['objeto', got ? 'conseguido' : 'falta', done ? 'completo' : '', it.id === revealed ? 'revelado' : ''];
        return `<li class="${classes.join(' ').trim()}">
          <span class="icono">${icon(it.icon, it)}</span>
          <span class="nombre">${got ? it.name : '???'}</span>
          <span class="tilde" aria-label="${done ? 'conseguido' : 'falta'}">${mark.trim()}</span></li>`;
      }).join('') || '<li class="objeto por-descubrir"><span class="nombre">Por descubrir</span></li>';
      return `<li class="capitulo"><h3>${chapter.number}. ${chapter.title}</h3><ul>${items}</ul></li>`;
    }).join('');
  }

  // Figuritas numeradas (los 8 Lirios Lazo): una grilla, con «N de 8» en el título
  function gridChapter(chapter, shown, revealed) {
    let got = 0;
    const cells = chapter.items.map((it) => {
      const has = (shown[it.id] ?? collection.count(it.id)) > 0;
      if (has) got++;
      const classes = ['figurita', has ? 'conseguido' : 'falta', it.id === revealed ? 'revelado' : ''];
      const color = has && it.color ? ` style="--lirio: ${it.color}"` : '';
      return `<li class="${classes.join(' ').trim()}"${color}>
        <span class="numero">${it.number}</span>
        <span class="icono">${icon(it.icon, it)}</span>
        <span class="nombre">${has ? it.short ?? it.name : '???'}</span>
        ${has ? '<span class="tilde" aria-label="conseguido">✓</span>' : ''}</li>`;
    }).join('');
    return `<li class="capitulo"><h3>${chapter.number}. ${chapter.title}<span class="cuenta">${got} de ${chapter.items.length}</span></h3>
      <ul class="figuritas">${cells}</ul></li>`;
  }

  function show({ reveal = null } = {}) {
    if (open) return;
    onOpen?.();
    open = true;
    html.classList.add('planilla-abierta');
    sheet.hidden = false;
    if (!reveal) {
      render();
      return;
    }
    // El objeto nuevo aparece como estaba antes y, enseguida, conseguido
    render({ [reveal.item.id]: reveal.count - 1 });
    later(REVEAL_MS, () => render({}, reveal.item.id));
    later(AUTO_CLOSE_MS, () => hide());
  }

  // resume: volver al juego (main.js recaptura el mouse); no, cuando se cierra
  // porque se abre el menú de Esc
  function hide({ resume = true } = {}) {
    if (!open) return;
    clearTimers();
    open = false;
    sheet.hidden = true;
    html.classList.remove('planilla-abierta');
    onClose?.(resume);
    next();
  }

  // El próximo logro de la cola o, si no queda ninguno, lo que esperaba
  function next() {
    if (open || toasting) return;
    const achievement = queue.shift();
    if (!achievement) {
      while (waiting.length && !open && !toasting) waiting.shift()();
      return;
    }
    toasting = true;
    const { item, count } = achievement;
    const total = item.total ?? 1;
    $('logro-icono').innerHTML = icon(item.icon, item);
    $('logro-nombre').textContent = total > 1 ? `${item.name} · ${count} de ${total}` : item.name;
    toast.hidden = false;
    toast.classList.remove('yendose');
    onToast?.();
    later(TOAST_MS, () => {
      toasting = false;
      toast.classList.add('yendose');
      later(400, () => { toast.hidden = true; });
      show({ reveal: achievement });
    });
  }

  /** Suma un objeto a la colección. Si es nuevo, logro y planilla. Devuelve si hubo logro. */
  function achieve(id, { quiet = false } = {}) {
    const achievement = collection.add(id);
    if (!achievement || quiet) return Boolean(achievement);
    queue.push(achievement);
    next();
    return true;
  }

  /** fn ahora, o cuando terminen los logros pendientes. */
  function after(fn) {
    if (open || toasting || queue.length) waiting.push(fn);
    else fn();
  }

  // Tab abre y cierra; Enter y Esc cierran. (Con el mouse capturado, Esc lo
  // suelta el navegador y abre el menú: main.js cierra la planilla.)
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.code === 'Tab') {
      e.preventDefault(); // que no salte el foco entre botones
      if (e.repeat || toasting) return;
      if (open) hide();
      else if (enabled()) show();
    } else if (open && ['Enter', 'NumpadEnter', 'Escape'].includes(e.code)) {
      e.preventDefault();
      e.stopPropagation(); // que el menú de Esc no lo tome
      hide({ resume: e.code !== 'Escape' });
    }
  }, { capture: true });
  // Un clic (o un toque) en cualquier lado la cierra, sin que llegue al juego
  addEventListener('pointerdown', (e) => {
    if (!open) return;
    e.preventDefault();
    e.stopPropagation();
    hide();
  }, { capture: true });

  return {
    show, hide, achieve, after,
    get open() { return open; },
    /** Planilla abierta o un logro en camino: el juego está en pausa. */
    get busy() { return open || toasting || queue.length > 0; },
  };
}
