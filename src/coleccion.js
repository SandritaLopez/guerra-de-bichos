// Colección: todo lo que se puede conseguir en el juego, por capítulo, y lo que
// la abeja ya consiguió. No usa Three.js ni el DOM, así se prueba en Node
// (tests/coleccion.test.js). La planilla que lo muestra está en planilla.js.
//
// Cada objeto: { id, name, icon } y, si se junta de a varios, total (la planilla
// muestra un contador, «3 de 8»). Sin total, se consigue una sola vez. icon: el
// nombre del dibujo en planilla.js. En una grilla (grid), cada objeto lleva su
// número y un nombre corto (short).

import { LILIES } from './templo-plano.js';

const css = (hex) => `#${hex.toString(16).padStart(6, '0')}`;

export const CHAPTERS = [
  {
    number: 1,
    title: 'La ciudad perdida',
    items: [
      { id: 'primaverina', name: 'Primaverina', icon: 'primaverina' },
      { id: 'emisor', name: 'Emisor de canto de aves', icon: 'emisor' },
    ],
  },
  {
    number: 2,
    title: 'El jardín liberado',
    // Los 8 Lirios Lazo del templo: figuritas numeradas (grid: la planilla las
    // muestra en una grilla, con su número), cada una con el color de su lirio
    grid: true,
    items: LILIES.map((l) => ({
      id: `lirio-${l.number}`,
      name: `Lirio Lazo ${l.colorName}`,
      short: l.colorName[0].toUpperCase() + l.colorName.slice(1),
      number: l.number,
      icon: 'lirio',
      color: css(l.color),
      tip: css(l.tip),
    })),
  },
  {
    number: 3,
    title: 'El laboratorio',
    items: [
      { id: 'escritos', name: 'Escritos del último humano', icon: 'escritos' },
      { id: 'hojas', name: 'Hojas de la Planta acorazada', icon: 'hojas' },
    ],
  },
  {
    number: 4,
    title: 'La ciudad de noche',
    items: [{ id: 'recielo', name: 'Flor Recielo', icon: 'recielo' }],
  },
];

// onChange(): se sumó algo (main.js la guarda, para el capítulo siguiente)
export function createCollection(chapters = CHAPTERS, { onChange } = {}) {
  const items = new Map();
  for (const chapter of chapters) {
    for (const item of chapter.items) {
      if (items.has(item.id)) throw new Error(`Objeto repetido en la colección: ${item.id}`);
      items.set(item.id, { ...item, chapter: chapter.number, total: item.total ?? 1 });
    }
  }
  const counts = new Map();

  const item = (id) => {
    const found = items.get(id);
    if (!found) throw new Error(`No hay ningún «${id}» en la colección`);
    return found;
  };
  const count = (id) => counts.get(item(id).id) ?? 0;

  /**
   * Suma uno. Devuelve { item, count, complete } o null si ya estaba completo
   * (no hay logro nuevo).
   */
  function add(id) {
    const it = item(id);
    const now = count(id);
    if (now >= it.total) return null;
    counts.set(id, now + 1);
    onChange?.();
    return { item: it, count: now + 1, complete: now + 1 >= it.total };
  }

  /** Lo conseguido, para guardarlo: { id: cantidad } */
  function save() {
    return Object.fromEntries(counts);
  }
  /** Vuelve a cargar lo guardado con save() (ignora lo que ya no existe). */
  function load(saved) {
    for (const [id, n] of Object.entries(saved ?? {})) {
      const it = items.get(id);
      if (it && Number.isFinite(n)) counts.set(id, Math.max(0, Math.min(it.total, Math.floor(n))));
    }
  }

  /**
   * Olvida lo conseguido en el capítulo `number` y los siguientes. Al abrir (o
   * volver a jugar) un capítulo, la colección guardada solo trae lo de los
   * anteriores: si no, al repetir el capítulo 2 la planilla mostraba lirios de
   * la vez anterior que en el juego todavía no se habían tomado.
   */
  function forgetFrom(number) {
    let changed = false;
    for (const id of [...counts.keys()]) {
      if (items.get(id).chapter >= number) {
        counts.delete(id);
        changed = true;
      }
    }
    if (changed) onChange?.();
  }

  return {
    chapters,
    add,
    save,
    load,
    forgetFrom,
    count,
    item,
    /** ¿Ya consiguió al menos uno? */
    has: (id) => count(id) > 0,
    /** ¿Ya consiguió todos? */
    complete: (id) => count(id) >= item(id).total,
  };
}
