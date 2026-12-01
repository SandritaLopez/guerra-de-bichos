// Mensajes de la Colmena: notificaciones en pantalla, no audio. Un cartel
// arriba a la derecha entra deslizándose, con el ícono de colmena, el remitente
// «Colmena» y el texto en una o dos líneas; se va solo a los pocos segundos. La
// orden actual queda resumida en chico, debajo. El HTML y el estilo están en
// index.html; el chasquido de aviso lo hace sound.js.
//
// En pausa (menú de Esc, pestaña oculta) la cuenta para que el cartel se vaya
// se detiene: al volver, queda el tiempo que le faltaba.

const SHOW_SECONDS = 6; // cuánto queda el cartel (más un poco por cada palabra)
const PER_WORD = 0.25;
const SLIDE = 450; // ms, igual que la transición en index.html
const $ = (id) => document.getElementById(id);

export function createColmena() {
  const card = $('colmena-aviso');
  const text = $('colmena-texto');
  const order = $('colmena-orden');
  // La cuenta en curso: qué hacer al terminar y cuánto falta (ms)
  let timer = 0;
  let pending = null; // { fn, left, since }
  let paused = false;

  function schedule(fn, ms) {
    clearTimeout(timer);
    pending = { fn, left: ms, since: performance.now() };
    if (!paused) timer = setTimeout(run, ms);
  }
  function run() {
    const fn = pending?.fn;
    pending = null;
    fn?.();
  }

  /** Muestra un mensaje. Si había otro, lo reemplaza (sale y entra el nuevo). */
  function notify(message) {
    const enter = () => {
      text.textContent = message;
      card.classList.add('visible');
      const seconds = SHOW_SECONDS + PER_WORD * message.split(/\s+/).length;
      schedule(() => card.classList.remove('visible'), seconds * 1000);
    };
    if (card.classList.contains('visible')) {
      card.classList.remove('visible');
      schedule(enter, SLIDE);
    } else {
      clearTimeout(timer);
      pending = null;
      enter();
    }
  }

  /** La orden actual, en chico (null: ninguna). */
  function setOrder(summary) {
    order.hidden = !summary;
    if (summary) order.textContent = summary;
  }

  /** Pausa (o sigue) la cuenta del cartel. */
  function pause(on) {
    if (on === paused) return;
    paused = on;
    if (!pending) return;
    if (on) {
      clearTimeout(timer);
      pending.left = Math.max(0, pending.left - (performance.now() - pending.since));
    } else {
      pending.since = performance.now();
      timer = setTimeout(run, pending.left);
    }
  }

  return { notify, setOrder, pause };
}
