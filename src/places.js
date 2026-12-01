// Lugares del capítulo 1, en metros (x, z del mundo). Están juntos para poder
// moverlos probando. Referencias de la ciudad (city.js): la Plaza Central está
// en el centro, el bulevar baja de z = −85 a −235, la explanada llega a −245, la
// costanera a −249, la arena a −295 (orilla) y después el mar. El cartel de ERA
// está en la explanada, en x ≈ −40, z = −240 (sign.js).

// Banco que faltaba en la Plaza Central: a 11,5 m de la fuente, a 45° en el
// cuarto +X +Z (park.js). La Primaverina asoma por el costado del banco.
const BENCH_GAP = { x: Math.cos(Math.PI / 4) * 11.5, z: Math.sin(Math.PI / 4) * 11.5 };

export const CHAPTER1_PLACES = {
  // Arranque: gigante, en la explanada, al norte del cartel (lo ve de frente,
  // con el mar detrás)
  start: { x: -40, y: 3, z: -228, look: { x: -40, y: 3, z: -250 } },
  // «Se acerca al mar»: ya sobre la arena, a 30 m de la orilla
  sea: { z: -265 },
  // Donde asoma el lomo del bicho gigante: a 135 m de la orilla. Su x es la de
  // la abeja al llegar al mar (así lo tiene de frente); esta es la de referencia.
  lomo: { x: -40, z: -430 },
  bench: BENCH_GAP,
  primaverina: { x: BENCH_GAP.x - 0.8, z: BENCH_GAP.z + 0.8 }, // 1,1 m hacia el costado del banco
  // Emisor de canto de aves: sobre el techo de un auto del embotellamiento, al
  // norte del parque, a la vista desde arriba. El auto lo elige main.js entre los
  // de cars.js (pickEmitterCar) y completa x, y (el techo) y z; estos son los
  // valores de referencia, por si no hubiera ninguno.
  emisor: { x: 0, y: 1.45, z: 125 },
  // Alcantarilla: la boca de un caño en el muro de la costanera, del lado de la
  // arena, al este del eje (al final del camino de la avispa)
  alcantarilla: { x: 30, z: -249 },
  // El bicho dormido (7 m), echado en la arena a lo largo del muro, pegado a la
  // boca del caño (que asoma hasta z = −249,6): la tapa entera. Es el centro de
  // lo que ocupa (5,3 m de ancho con las patas)
  bicho: { x: 30, z: -252.35 },
};
