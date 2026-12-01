// Hojas de la Planta acorazada (capítulos 3 y 4): con F, cada una hace invisible
// a la abeja para los bichos durante unos segundos. Al empezar cada capítulo la
// abeja tiene 3. Si choca contra un bicho, el efecto se termina antes. No usa
// Three.js ni el DOM, así se prueba en Node (tests/capitulo3.test.js).

export const LEAVES = { max: 3, seconds: 6 };

// count: con cuántas empieza (en el capítulo 3, ninguna hasta tomarlas)
export function createLeaves({ count = LEAVES.max, max = LEAVES.max, seconds = LEAVES.seconds } = {}) {
  let left = Math.min(count, max); // hojas sin usar
  let time = 0; // s de invisibilidad que quedan (0: visible)

  return {
    /**
     * Usa una hoja. Devuelve 'used', 'empty' (no quedan) o 'busy' (ya está
     * invisible: no se gasta otra).
     */
    use() {
      if (time > 0) return 'busy';
      if (left <= 0) return 'empty';
      left--;
      time = seconds;
      return 'used';
    },
    /** Avanza dt segundos. Devuelve 'ended' en el cuadro en que se termina el efecto. */
    update(dt) {
      if (time <= 0) return null;
      time = Math.max(0, time - dt);
      return time === 0 ? 'ended' : null;
    },
    /** Termina el efecto ya (chocó contra un bicho). Devuelve si estaba invisible. */
    cancel() {
      const was = time > 0;
      time = 0;
      return was;
    },
    /** Suma n hojas sin pasar del máximo (capítulo 4: las sueltas de las terrazas). Devuelve cuántas sumó. */
    give(n = 1) {
      const before = left;
      left = Math.min(max, left + n);
      return left - before;
    },
    /** Vuelve a tener n hojas (al tomarlas, o al volver a intentar). */
    reset(n = max) {
      left = Math.min(n, max);
      time = 0;
    },
    get invisible() { return time > 0; },
    get time() { return time; },
    get left() { return left; },
    max,
    seconds,
  };
}
