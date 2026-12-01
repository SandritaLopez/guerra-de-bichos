// Escala de la ciudad: 1 unidad = 1 metro (como en el Nivel 11 de los Backrooms).
// Todas las medidas del código se escriben en metros con m(), así queda claro
// en qué unidad está cada número.
export const METERS_PER_UNIT = 1;

// Metros → unidades de la escena (hoy es la misma cifra)
export const m = (meters) => meters / METERS_PER_UNIT;

// Un piso: 3 m. Las alturas de los edificios son múltiplos de este valor.
export const FLOOR_METERS = 3;
export const FLOOR_HEIGHT = m(FLOOR_METERS);

// Altura de un cordón real (15 cm): veredas, lotes y parque se apoyan a esta altura
export const CURB_HEIGHT = m(0.15);

// Altura de la arena de la playa respecto de la calle (20 cm más abajo)
export const SAND_HEIGHT = m(-0.2);
