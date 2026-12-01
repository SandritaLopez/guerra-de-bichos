import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRandom } from './random.js';
import { CURB_HEIGHT, m } from './scale.js';

// Cartel de bienvenida de Era. La ciudad se llamaba Primavera: al cartel se le
// cayeron las letras y solo quedó ERA. Está en la explanada, entre el mirador del
// bulevar y la costanera, mirando a la ciudad (con el mar detrás).
//
// - Chapa pintada (textura de canvas): «BIENVENIDOS A» casi borrado, óxido y la
//   marca limpia de las letras que faltan (PRIMAV), con los agujeros de los bulones.
// - E, R y A: letras recortadas (planos con transparencia) delante de la chapa. La
//   A quedó colgando de un bulón.
// - P, M y V tiradas en el piso, delante del cartel. Las otras no están.
// - Dos postes y un marco de hierro oxidado, con colisión.

const WORD = 'PRIMAVERA';
const KEPT = { E: 6, R: 7, A: 8 }; // las que siguen en la chapa (índice en WORD)
const FALLEN = ['P', 'M', 'V']; // las que están en el piso

// Medidas en metros
const PANEL = { w: m(12), h: m(3.4), t: m(0.12), bottom: m(2.6) }; // la chapa, a 2,6 m del piso
const POST = { size: m(0.25), x: m(4.5) }; // postes a 4,5 m del centro
const FRAME = m(0.12); // marco alrededor de la chapa
const SLOT = m(1.25); // ancho de cada letra en la chapa (9 letras + márgenes = 12 m)
const MARGIN = (PANEL.w - SLOT * WORD.length) / 2;
const CAP = m(2.1); // alto de las letras
const BASELINE = m(3.0); // desde el borde de arriba de la chapa
const LETTER = { w: m(1.33), h: m(2.33) }; // plano de cada letra recortada (proporción de la celda)

// Lugar: en el eje de la explanada (z = −240), del lado oeste. Si un farol queda
// demasiado cerca, se corre al próximo lugar libre.
const PLACE = { z: m(-240), xs: [m(-40), m(-38), m(-42), m(-60), m(40), m(60)] };
const LAMP_CLEARANCE = PANEL.w / 2 + m(1.5);

// Colores
const PAINT = '#d4c8a6'; // fondo de la chapa, crema gastado
const GHOST = 'rgba(232, 222, 196, 0.75)'; // donde estaba una letra la pintura se cuidó del sol
const RUST = ['#8a4a24', '#7a3e1e', '#9c5a2c', '#6b3a20'];
const LETTER_PAINT = '#a8442e';
const IRON = 0x5b3c28;

const PX = 160; // píxeles por metro en la chapa
const CELL = { w: 256, h: 448 }; // celda de cada letra en el atlas

function canvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const FONT = (px) => `900 ${px}px "Arial Black", Impact, "Helvetica Neue", Arial, sans-serif`;

// Una letra centrada en cx, apoyada en baseline, con alto de mayúscula cap. Si es
// más ancha que maxWidth, se angosta (no se achica de alto).
function drawLetter(ctx, letter, cx, baseline, cap, maxWidth) {
  const px = cap / 0.716; // alto de las mayúsculas en Arial ≈ 0,716 del tamaño
  ctx.font = FONT(px);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const width = ctx.measureText(letter).width;
  ctx.save();
  ctx.translate(cx, baseline);
  ctx.scale(Math.min(1, maxWidth / width), 1);
  ctx.fillText(letter, 0, 0);
  ctx.restore();
}

// Manchas redondas y suaves
function blotch(ctx, x, y, r, color, alpha) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1;
}

// Chorreadura de óxido hacia abajo desde (x, y)
function drip(ctx, x, y, length, width, color, alpha) {
  const g = ctx.createLinearGradient(0, y, 0, y + length);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.fillRect(x - width / 2, y, width, length);
  ctx.globalAlpha = 1;
}

// Óxido sobre lo que ya está pintado (source-atop: no se sale de la forma)
function rust(ctx, w, h, random, amount) {
  ctx.globalCompositeOperation = 'source-atop';
  for (let k = 0; k < amount; k++) {
    blotch(ctx, random.range(0, w), random.range(0, h), random.range(w * 0.03, w * 0.12), random.pick(RUST), random.range(0.3, 0.8));
  }
  ctx.globalCompositeOperation = 'source-over';
}

function createPanelTexture(random) {
  const W = Math.round(PANEL.w * PX);
  const H = Math.round(PANEL.h * PX);
  return canvasTexture(W, H, (ctx) => {
    ctx.fillStyle = PAINT;
    ctx.fillRect(0, 0, W, H);
    // Pintura descascarada y óxido, más fuerte en los bordes y abajo
    for (let k = 0; k < 90; k++) {
      const edge = random.chance(0.6);
      const x = random.range(0, W);
      const y = edge ? (random.chance(0.6) ? H - random.range(0, H * 0.25) : random.range(0, H * 0.15)) : random.range(0, H);
      blotch(ctx, x, y, random.range(20, 110), random.pick(RUST), random.range(0.15, 0.55));
    }
    // «BIENVENIDOS A», chico, casi borrado
    ctx.fillStyle = 'rgba(120, 60, 40, 0.45)';
    ctx.font = FONT(Math.round(0.42 * PX));
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('BIENVENIDOS A', MARGIN * PX + 10, 0.62 * PX);
    // Marca de cada letra que falta: más clara, con tierra alrededor
    const baseline = BASELINE * PX;
    const cap = CAP * PX;
    for (let i = 0; i < WORD.length; i++) {
      const cx = (MARGIN + SLOT * (i + 0.5)) * PX;
      if (i < KEPT.E) {
        ctx.fillStyle = GHOST;
        drawLetter(ctx, WORD[i], cx, baseline, cap, SLOT * PX * 0.88);
      }
      // Bulones: dos agujeros por letra, con óxido que chorrea
      for (const dy of [0.25, 0.75]) {
        const y = baseline - cap * dy;
        drip(ctx, cx, y, random.range(40, 140), random.range(6, 12), random.pick(RUST), random.range(0.35, 0.7));
        ctx.fillStyle = '#2a1d14';
        ctx.beginPath();
        ctx.arc(cx, y, 6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Chorreaduras desde el borde de arriba
    for (let k = 0; k < 24; k++) {
      drip(ctx, random.range(0, W), 0, random.range(30, H * 0.6), random.range(4, 16), random.pick(RUST), random.range(0.2, 0.5));
    }
  });
}

// Detrás: chapa de hierro oxidada
function createBackTexture(random) {
  return canvasTexture(512, 146, (ctx) => {
    ctx.fillStyle = '#6e4a32';
    ctx.fillRect(0, 0, 512, 146);
    for (let k = 0; k < 40; k++) blotch(ctx, random.range(0, 512), random.range(0, 146), random.range(10, 50), random.pick(RUST), random.range(0.3, 0.7));
    for (let k = 0; k < 16; k++) drip(ctx, random.range(0, 512), 0, random.range(20, 146), random.range(2, 6), '#3e2818', 0.4);
  });
}

// Atlas con las letras recortadas, en el orden de `letters`
function createLetterTexture(letters, random) {
  return canvasTexture(CELL.w * letters.length, CELL.h, (ctx) => {
    letters.forEach((letter, k) => {
      ctx.fillStyle = LETTER_PAINT;
      drawLetter(ctx, letter, CELL.w * (k + 0.5), CELL.h * 0.95, CELL.h * 0.9, CELL.w * 0.9);
    });
    rust(ctx, CELL.w * letters.length, CELL.h, random, 60);
    // Pintura saltada: puntos claros sobre las letras
    ctx.globalCompositeOperation = 'source-atop';
    for (let k = 0; k < 120; k++) {
      ctx.fillStyle = 'rgba(200, 120, 90, 0.5)';
      ctx.fillRect(random.range(0, CELL.w * letters.length), random.range(0, CELL.h), random.range(2, 8), random.range(2, 6));
    }
    ctx.globalCompositeOperation = 'source-over';
  });
}

// Plano de una letra del atlas, con su transformación ya aplicada
function letterQuad(index, count, matrix) {
  const g = new THREE.PlaneGeometry(LETTER.w, LETTER.h);
  const uv = g.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setX(k, (index + uv.getX(k)) / count);
  return g.applyMatrix4(matrix);
}

// lamps: faroles ({ x, z }), para no ponerlo encima de uno
// Devuelve { group, colliders, position: { x, z } }: el cartel mira hacia +z.
export function createSign({ lamps = [] } = {}) {
  const random = createRandom('cartel');
  const x = PLACE.xs.find((cx) => lamps.every((l) => Math.abs(l.z - PLACE.z) > m(5) || Math.abs(l.x - cx) > LAMP_CLEARANCE)) ?? PLACE.xs[0];
  const z = PLACE.z;
  const floor = CURB_HEIGHT;
  const group = new THREE.Group();
  group.name = 'cartel de ERA';

  // Postes y marco: una sola malla
  const panelY = floor + PANEL.bottom + PANEL.h / 2; // centro de la chapa
  const box = (w, h, d, bx, by, bz) => new THREE.BoxGeometry(w, h, d).translate(bx, by, bz);
  const postHeight = PANEL.bottom + PANEL.h + FRAME;
  const iron = mergeGeometries([
    ...[-1, 1].map((s) => box(POST.size, postHeight, POST.size, x + s * POST.x, floor + postHeight / 2, z - PANEL.t / 2 - POST.size / 2)),
    box(PANEL.w + FRAME * 2, FRAME, PANEL.t + m(0.04), x, panelY + PANEL.h / 2 + FRAME / 2, z),
    box(PANEL.w + FRAME * 2, FRAME, PANEL.t + m(0.04), x, panelY - PANEL.h / 2 - FRAME / 2, z),
    ...[-1, 1].map((s) => box(FRAME, PANEL.h, PANEL.t + m(0.04), x + s * (PANEL.w / 2 + FRAME / 2), panelY, z)),
  ]);
  const ironMaterial = new THREE.MeshLambertMaterial({ color: IRON });
  const frame = new THREE.Mesh(iron, ironMaterial);
  frame.castShadow = true;
  frame.receiveShadow = true;
  group.add(frame);

  // Chapa: adelante la pintura, atrás el hierro; los cantos, del color del marco
  const panel = new THREE.Mesh(
    new THREE.BoxGeometry(PANEL.w, PANEL.h, PANEL.t),
    [ironMaterial, ironMaterial, ironMaterial, ironMaterial,
      new THREE.MeshLambertMaterial({ map: createPanelTexture(random) }),
      new THREE.MeshLambertMaterial({ map: createBackTexture(random) })],
  );
  panel.position.set(x, panelY, z);
  panel.castShadow = true;
  panel.receiveShadow = true;
  group.add(panel);

  // Letras recortadas: E, R y A en la chapa; P, M y V en el piso
  const letters = [...Object.keys(KEPT), ...FALLEN];
  const quads = [];
  const matrix = new THREE.Matrix4();
  const holder = new THREE.Object3D();
  const front = z + PANEL.t / 2;
  const centerY = panelY + PANEL.h / 2 - (BASELINE - CAP / 2); // centro de la fila de letras
  const place = (letter, px, py, pz, rx, ry, rz) => {
    holder.position.set(px, py, pz);
    holder.rotation.set(rx, ry, rz, 'YXZ');
    holder.updateMatrix();
    quads.push(letterQuad(letters.indexOf(letter), letters.length, matrix.copy(holder.matrix)));
  };
  const slotX = (i) => x - PANEL.w / 2 + MARGIN + SLOT * (i + 0.5);
  place('E', slotX(KEPT.E), centerY, front + m(0.04), 0, 0, 0);
  place('R', slotX(KEPT.R), centerY - m(0.03), front + m(0.05), 0, 0, 0.05);
  // La A cuelga de su bulón de arriba a la izquierda: girada y más abajo
  place('A', slotX(KEPT.A) + m(0.3), centerY - m(0.45), front + m(0.06), 0, 0, -0.42);
  // Tiradas en el piso, delante del cartel, boca arriba y cada una girada
  FALLEN.forEach((letter, k) => {
    const fx = x + random.range(-PANEL.w * 0.4, PANEL.w * 0.4) + (k - 1) * m(2);
    const fz = z + random.range(m(1.2), m(3.2));
    place(letter, fx, floor + m(0.015) + k * m(0.004), fz, -Math.PI / 2, random.range(0, Math.PI * 2), 0);
  });
  const letterMesh = new THREE.Mesh(
    mergeGeometries(quads),
    new THREE.MeshLambertMaterial({ map: createLetterTexture(letters, random), alphaTest: 0.5, side: THREE.DoubleSide }),
  );
  letterMesh.receiveShadow = true;
  letterMesh.name = 'letras del cartel';
  group.add(letterMesh);

  // La luz de abajo (30 de noviembre): un reflector en el piso, delante de la
  // chapa, inclinado hacia arriba, como los de los carteles de bienvenida de las
  // ciudades. Apagado; en el capítulo 4, de noche, se enciende (juego4.js le
  // prende el vidrio y le pone una luz de verdad).
  const LAMP = { w: m(1.1), h: m(0.35), d: m(0.45), ahead: m(0.9), tilt: 0.55 }; // (tilt: el vidrio mira hacia arriba y hacia la chapa)
  const lamp = new THREE.Group();
  lamp.position.set(x, floor, z + PANEL.t / 2 + LAMP.ahead);
  const housing = new THREE.Mesh(new THREE.BoxGeometry(LAMP.w, LAMP.h, LAMP.d).translate(0, LAMP.h / 2, 0), ironMaterial);
  housing.rotation.x = LAMP.tilt;
  housing.castShadow = true;
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(LAMP.w * 0.86, LAMP.h * 0.7).rotateY(Math.PI).translate(0, LAMP.h / 2, -LAMP.d / 2 - m(0.005)),
    new THREE.MeshBasicMaterial({ color: 0x2c2a26 }),
  );
  glass.rotation.x = LAMP.tilt;
  lamp.add(housing, glass);
  group.add(lamp);

  const colliders = [
    ...[-1, 1].map((s) => ({ x: x + s * POST.x, y: floor, z: z - PANEL.t / 2 - POST.size / 2, w: POST.size, h: postHeight, d: POST.size })),
    { x, y: floor + PANEL.bottom - FRAME, z, w: PANEL.w + FRAME * 2, h: PANEL.h + FRAME * 2, d: PANEL.t + m(0.04) },
    { x, y: floor, z: lamp.position.z, w: LAMP.w, h: LAMP.h + m(0.1), d: LAMP.d },
  ];
  return {
    group, colliders, position: { x, z },
    // El reflector: dónde está, hacia dónde apunta (el centro de la chapa) y su vidrio
    lamp: {
      position: { x, y: floor + LAMP.h, z: lamp.position.z },
      target: { x, y: panelY, z },
      glass: glass.material,
    },
  };
}
