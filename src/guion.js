// Motor de guion: recorre una lista de pasos, de a uno, en orden. No usa
// Three.js ni el DOM, así se prueba en Node (tests/guion.test.js).
//
// Cada paso (ver capitulo1.js) es un objeto con:
// - id: nombre corto
// - message: texto del mensaje de la Colmena (sin mensaje: null)
// - summary: la orden resumida en chico, mientras dura el paso
// - target: qué objetivo marca la baliza ('primaverina', 'emisor', ...) o null
// - unlock: qué se desbloquea al empezar ('shrink', 'song') o nada
// - scene: escena con la cámara que gira sola ('lomo', 'avispa') o nada
// - done(state, elapsed): si ya se cumplió (state: lo que pasa en el juego en
//   este cuadro; elapsed: segundos desde que empezó el paso)
//
// update(state, dt) devuelve los eventos del cuadro, en orden:
// - { type: 'step', step, index }: empezó un paso
// - { type: 'end' }: se cumplió el último

// options.from: índice del paso por el que se empieza (para probar con
// ?debug&paso=N; quien llama aplica lo que desbloquean los pasos salteados)
export function createScript(steps, { from = 0 } = {}) {
  if (!steps.length) throw new Error('El guion no tiene pasos');
  if (from < 0 || from >= steps.length) throw new Error(`No hay paso ${from}`);
  let index = -1; // todavía no empezó
  let elapsed = 0;
  let finished = false;

  function update(state, dt = 0) {
    const events = [];
    if (finished) return events;
    if (index < 0) {
      index = from;
      elapsed = 0;
      events.push({ type: 'step', step: steps[from], index: from });
      return events; // la condición se mira desde el cuadro siguiente
    }
    elapsed += dt;
    // Un paso por cuadro como máximo: cada paso se ve empezar
    if (!steps[index].done(state, elapsed)) return events;
    if (index === steps.length - 1) {
      finished = true;
      events.push({ type: 'end' });
      return events;
    }
    index++;
    elapsed = 0;
    events.push({ type: 'step', step: steps[index], index });
    return events;
  }

  return {
    update,
    get step() { return index >= 0 ? steps[index] : null; },
    get index() { return index; },
    get elapsed() { return elapsed; },
    get finished() { return finished; },
  };
}
