// Viñetas 2D: una serie de cuadros de texto que se pasan de a uno (por ahora,
// solo texto; los dibujos van después). Las usan el inicio del juego (main.js),
// la computadora del capítulo 3 y el final del capítulo 4, las tres con el
// aspecto de pantalla ('pantalla'). El HTML y el estilo están en index.html.
//
// Enter, Espacio o un clic: el cuadro siguiente (en el último, cierra). Esc:
// saltea todas. El juego se pausa mientras se ven (main.js mira `open`). Con el
// mouse capturado, Esc lo suelta el navegador y no llega como tecla: main.js
// llama a skip() desde onEscape.
//
// Hay una sola en la página (el mismo HTML): createVignettes() devuelve siempre
// la misma.

const $ = (id) => document.getElementById(id);
let instance = null;

export function createVignettes() {
  instance ??= buildVignettes();
  return instance;
}

function buildVignettes() {
  const box = $('vinetas');
  const title = $('vinetas-titulo');
  const text = $('vinetas-texto');
  const count = $('vinetas-cuenta');
  let panels = [];
  let index = 0;
  let onClose = null;
  let open = false;
  let openedAt = 0;
  // (el mismo clic o Enter que cerró la planilla no pasa la primera viñeta)
  const tooSoon = () => performance.now() - openedAt < 300;

  // El recuadro toma el alto de la viñeta más larga de la serie: así entra
  // cualquier texto y el cuadro no salta de una viñeta a la otra. Se mide con
  // el ancho real (cambia con la pantalla), al abrir y al cambiar el tamaño.
  function fitTallest() {
    text.style.minHeight = '';
    let tallest = 0;
    for (const panel of panels) {
      text.textContent = panel;
      tallest = Math.max(tallest, text.scrollHeight);
    }
    text.style.minHeight = `${tallest}px`;
    text.textContent = panels[index];
  }
  addEventListener('resize', () => { if (open) fitTallest(); });

  // Al aparecer cada texto suena un tecleo suave (main.js le pasa sound.typing)
  let onPanel = null;

  function render() {
    onPanel?.();
    text.textContent = panels[index];
    count.textContent = `${index + 1} / ${panels.length}`;
    // (vuelve a animar la entrada del texto)
    text.classList.remove('entra');
    void text.offsetWidth;
    text.classList.add('entra');
  }

  /** Muestra las viñetas. look: 'pantalla' (una computadora) o 'historia'. */
  function show({ title: heading = '', panels: list, look = 'pantalla', onClose: done = null }) {
    if (open || !list?.length) return;
    panels = list;
    index = 0;
    onClose = done;
    open = true;
    openedAt = performance.now();
    title.textContent = heading;
    box.className = look;
    box.hidden = false;
    fitTallest();
    render();
  }

  function close(skipped) {
    if (!open) return;
    open = false;
    box.hidden = true;
    const done = onClose;
    onClose = null;
    done?.({ skipped });
  }

  function next() {
    if (!open) return;
    if (index < panels.length - 1) {
      index++;
      render();
    } else {
      close(false);
    }
  }

  addEventListener('keydown', (e) => {
    if (!open || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['Enter', 'NumpadEnter', 'Space'].includes(e.code)) {
      e.preventDefault();
      e.stopPropagation(); // que el juego no lo tome
      if (!e.repeat && !tooSoon()) next();
    } else if (e.code === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    }
  }, { capture: true });
  addEventListener('pointerdown', (e) => {
    if (!open) return;
    e.preventDefault();
    e.stopPropagation();
    if (!tooSoon()) next();
  }, { capture: true });

  return {
    show,
    next,
    /** Lo que suena al aparecer cada texto. */
    setOnPanel(fn) { onPanel = fn; },
    /** Saltea todas (Esc). */
    skip: () => close(true),
    get open() { return open; },
  };
}
