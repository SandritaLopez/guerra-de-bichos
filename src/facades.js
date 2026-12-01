import * as THREE from 'three';
import { createRandom } from './random.js';
import { FLOOR_HEIGHT, m } from './scale.js';
import { lightUniforms } from './ambience.js';

// De noche (lightUniforms.uLights de ambience.js). Era está abandonada: ninguna
// ventana, vidriera ni entrada se prende (Ciudad Prompt usaba 0,25, 0,75 y 0,2).
// Si algún capítulo necesita una ventana encendida, alcanza con subir WINDOW_LIT.
const WINDOW_LIT = 0; // fracción de ventanas encendidas
// Cada ventana encendida tiene su tono: [color, cuántas de cada 100]. Ninguno es
// blanco puro (siempre le falta algo de azul o de rojo)
const WINDOW_TONES = [
  [0xfff0d8, 30], // blanco cálido
  [0xffeaa6, 24], // amarillo claro
  [0xfff3d0, 24], // crema
  [0xe2ecff, 12], // apenas fría (pantalla, tubo)
  [0xffbe78, 10], // naranja
];
const WINDOW_GLOW = [0.7, 1]; // brillo de cada ventana encendida, distinto entre ventanas
const WINDOW_PERIOD = [30, 80]; // s: cada cuánto una ventana puede cambiar de estado
const WINDOW_FADE = 0.06; // fracción de la época que tarda en prenderse o apagarse (2 a 5 s)
const SHOP_GLOW = 0; // vidrieras iluminadas por dentro
const ENTRANCE_GLOW = 0; // hall de entrada

// Medidas de las fachadas. Las alturas de los edificios son múltiplos de FLOOR_HEIGHT
// (un piso de 3 m, ver scale.js) y el shader calcula cuántas ventanas entran
// según el ancho real de cada cara: así las ventanas nunca se estiran.
export { FLOOR_HEIGHT };
export const BAY_WIDTH = m(1.8); // ancho de una ventana con su pared
export const SIDE_CODES = { '+x': 1, '-x': 2, '+z': 3, '-z': 4 }; // para los atributos aShop, aEntrance y aBlank

const TILE = 8; // la textura de ventanas tiene 8 × 8 ventanas distintas
const CELL = 96; // píxeles por ventana
const ZOCALO = 0.15; // alto del zócalo, en fracción de la planta baja (≈ 45 cm)
const STONE = [0.2, 0.19, 0.17]; // color del zócalo (lineal)

// Era: vidrios oscuros (adentro no hay nadie), marcos sin pintura, telas y
// persianas sucias
const GLASS = ['#1d2529', '#232c31', '#2a3338', '#1a2024', '#2f383c', '#161b1e'];
const FRAME = ['#c9c2b2', '#b8b0a0', '#a59d8c'];
const FABRIC = ['#a89f8a', '#9a8b72', '#b3a894', '#8f9599', '#a58f84'];
const BLIND = '#a8a090';
const PLANKS = ['#7a6a55', '#6b5c4a', '#857560', '#5e5142'];
const DEAD = ['#6b5a3e', '#7d6a4a', '#5a4c36']; // plantas secas
const VINE = ['#4f7a35', '#3f6a2c', '#5b8a3c']; // enredaderas

function canvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8; // el renderer lo limita a lo que soporte la GPU
  return texture;
}

// Persiana: tablillas horizontales desde arriba hasta `height`
function drawBlind(ctx, x, y, w, height, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, height);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
  for (let k = y + 3; k < y + height; k += 4) ctx.fillRect(x, k, w, 1);
}

// Vidrio roto: el hueco oscuro con astillas que quedaron en el marco
function drawBroken(ctx, gx, gy, gw, gh, random) {
  ctx.fillStyle = '#0f1315';
  ctx.fillRect(gx, gy, gw, gh);
  ctx.fillStyle = 'rgba(120, 140, 148, 0.55)';
  for (const [cx, cy, sx, sy] of [[gx, gy, 1, 1], [gx + gw, gy, -1, 1], [gx, gy + gh, 1, -1], [gx + gw, gy + gh, -1, -1]]) {
    if (!random.chance(0.7)) continue;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + sx * random.range(8, 26), cy);
    ctx.lineTo(cx + sx * random.range(3, 10), cy + sy * random.range(3, 10));
    ctx.lineTo(cx, cy + sy * random.range(8, 26));
    ctx.fill();
  }
}

// Tablas clavadas sobre la ventana
function drawBoards(ctx, gx, gy, gw, gh, random) {
  ctx.fillStyle = '#14191b';
  ctx.fillRect(gx, gy, gw, gh);
  const count = 2 + random.int(3);
  for (let k = 0; k < count; k++) {
    ctx.save();
    ctx.translate(gx + gw / 2, gy + ((k + 0.5) / count) * gh);
    ctx.rotate(random.range(-0.35, 0.35));
    ctx.fillStyle = random.pick(PLANKS);
    ctx.fillRect(-gw / 2 - 4, -5, gw + 8, 10);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.fillRect(-gw / 2 - 4, 3, gw + 8, 2);
    ctx.restore();
  }
}

// Mancha de suciedad que chorrea desde el alféizar
function drawStreak(ctx, x, y, w, h) {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, 'rgba(45, 38, 30, 0.28)');
  g.addColorStop(1, 'rgba(45, 38, 30, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
}

// Pisos superiores (y planta baja sin local ni entrada). Lo transparente es pared:
// toma el color de cada edificio. En Era nadie vive ahí: vidrios oscuros o rotos,
// tablas, persianas caídas, macetas secas o tomadas por enredaderas.
function createWindowTexture(random) {
  const texture = canvasTexture(CELL * TILE, CELL * TILE, (ctx) => {
    for (let row = 0; row < TILE; row++) {
      for (let col = 0; col < TILE; col++) {
        const x = col * CELL;
        const y = row * CELL;
        // Franja entre pisos (oscurece la pared)
        ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
        ctx.fillRect(x, y + CELL - 9, CELL, 9);
        // Suciedad bajo el alféizar
        if (random.chance(0.6)) drawStreak(ctx, x + 16 + random.int(20), y + 79, random.range(12, 40), CELL - 88 + random.int(12));
        // Marco y alféizar
        const frame = random.pick(FRAME);
        ctx.fillStyle = frame;
        ctx.fillRect(x + 16, y + 13, 64, 61);
        ctx.fillRect(x + 12, y + 74, 72, 5);
        const gx = x + 21;
        const gy = y + 18;
        const gw = 54;
        const gh = 51;

        const kind = random.next();
        let mullion = true;
        if (kind < 0.22) {
          // Cuarto vacío y oscuro, a veces con una cortina caída de un lado
          ctx.fillStyle = random.pick(GLASS);
          ctx.fillRect(gx, gy, gw, gh);
          if (random.chance(0.5)) {
            ctx.fillStyle = random.pick(FABRIC);
            const side = random.range(8, 16);
            const left = random.chance(0.5);
            ctx.beginPath();
            ctx.moveTo(left ? gx : gx + gw, gy);
            ctx.lineTo(left ? gx + side : gx + gw - side, gy);
            ctx.lineTo(left ? gx + side * 0.6 : gx + gw - side * 0.6, gy + gh);
            ctx.lineTo(left ? gx : gx + gw, gy + gh);
            ctx.fill();
          }
        } else if (kind < 0.38) {
          drawBroken(ctx, gx, gy, gw, gh, random);
          mullion = random.chance(0.4);
        } else if (kind < 0.48) {
          drawBoards(ctx, gx, gy, gw, gh, random);
          mullion = false;
        } else if (kind < 0.62) {
          // Persiana trabada a medio bajar, torcida
          ctx.fillStyle = random.pick(GLASS);
          ctx.fillRect(gx, gy, gw, gh);
          const left = random.range(10, 40);
          const right = random.range(10, 40);
          drawBlind(ctx, gx, gy, gw, Math.max(left, right), BLIND);
          ctx.fillStyle = random.pick(GLASS); // lo que queda abierto, en diagonal
          ctx.beginPath();
          ctx.moveTo(gx, gy + left);
          ctx.lineTo(gx + gw, gy + right);
          ctx.lineTo(gx + gw, gy + Math.max(left, right) + 1);
          ctx.lineTo(gx, gy + Math.max(left, right) + 1);
          ctx.fill();
        } else if (kind < 0.76) {
          // Persiana de enrollar cerrada, con manchas de óxido
          drawBlind(ctx, gx, gy, gw, gh, '#8f877a');
          drawStreak(ctx, gx + random.range(4, gw - 14), gy + random.range(0, gh / 2), 10, gh / 2);
          mullion = false;
        } else {
          // Vidrio sucio, con un reflejo apagado del cielo
          ctx.fillStyle = random.pick(GLASS);
          ctx.fillRect(gx, gy, gw, gh);
          ctx.fillStyle = 'rgba(150, 165, 170, 0.18)';
          ctx.fillRect(gx, gy, gw * random.range(0.3, 0.6), gh);
        }
        if (mullion) {
          ctx.fillStyle = frame;
          ctx.fillRect(x + CELL / 2 - 2, gy, 3, gh);
        }
        // Maceta bajo la ventana: plantas secas o una enredadera que cuelga
        if (random.chance(0.22)) {
          ctx.fillStyle = '#7d4a34';
          ctx.fillRect(x + 18, y + 79, 60, 8);
          if (random.chance(0.5)) {
            for (let k = 0; k < 7; k++) {
              ctx.fillStyle = random.pick(DEAD);
              ctx.fillRect(x + 20 + k * 8, y + 70 + random.int(6), 2, 10);
            }
          } else {
            for (let k = 0; k < 6; k++) {
              ctx.fillStyle = random.pick(VINE);
              ctx.fillRect(x + 20 + random.int(54), y + 74, 4, random.range(14, CELL - 76));
            }
            for (let k = 0; k < 10; k++) {
              ctx.fillStyle = random.pick(VINE);
              ctx.fillRect(x + 18 + random.int(58), y + 72 + random.int(10), 6, 6);
            }
          }
        }
      }
    }
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

// Interior de un local abandonado visto a través del vidrio: en penumbra, con
// tubos apagados, estantes casi vacíos (uno caído), cosas tiradas y el mostrador
function drawShopInterior(ctx, x0, x1, y0, y1, random) {
  const w = x1 - x0;
  ctx.fillStyle = '#4a463f'; // pared del fondo, en penumbra
  ctx.fillRect(x0, y0, w, y1 - y0);
  ctx.fillStyle = '#35312b'; // piso
  ctx.fillRect(x0, y1 - 30, w, 30);
  ctx.fillStyle = '#6a675f'; // tubos apagados
  for (let lx = x0 + 18; lx < x1 - 20; lx += 70) ctx.fillRect(lx, y0 + 4, 34, 5);
  // Estantes con lo poco que quedó; el de abajo se cayó de un lado
  const goods = ['#6e4a44', '#4a5a6e', '#7a6a40', '#46605a', '#8a857a'];
  ctx.fillStyle = '#5a4634';
  ctx.fillRect(x0 + 6, y0 + 52, w - 12, 5);
  for (let px = x0 + 10; px < x1 - 14; px += 22 + random.int(30)) {
    ctx.fillStyle = random.pick(goods);
    const ph = 8 + random.int(12);
    ctx.fillRect(px, y0 + 52 - ph, 8, ph);
  }
  ctx.save();
  ctx.translate(x0 + 6, y0 + 92);
  ctx.rotate(0.12);
  ctx.fillStyle = '#5a4634';
  ctx.fillRect(0, 0, w - 12, 5);
  ctx.restore();
  // Cosas tiradas en el piso
  for (let k = 0; k < 5; k++) {
    ctx.fillStyle = random.pick(goods);
    ctx.fillRect(x0 + 8 + random.int(w - 30), y1 - 12 - random.int(10), 10 + random.int(8), 6);
  }
  // Mostrador
  ctx.fillStyle = '#3e2c20';
  ctx.fillRect(x1 - 92, y1 - 58, 84, 50);
  ctx.fillStyle = '#4f3a2b';
  ctx.fillRect(x1 - 96, y1 - 62, 92, 7);
}

// Planta baja de un local: vidriera o puerta, con interior detrás del vidrio
function createShopTexture(withDoor, random) {
  return canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)'; // franja del cartel (la tapa el cartel 3D)
    ctx.fillRect(0, 8, 256, 38);
    ctx.fillStyle = '#2f3438'; // marco
    ctx.fillRect(6, 54, 244, 202);
    drawShopInterior(ctx, 14, 242, 62, 240, random);
    ctx.fillStyle = '#6b6b66'; // zócalo
    ctx.fillRect(0, 240, 256, 16);

    if (withDoor) {
      ctx.fillStyle = '#26292c'; // marco de la puerta
      ctx.fillRect(66, 58, 124, 198);
      ctx.fillStyle = '#d9d4c7';
      ctx.fillRect(72, 64, 112, 4); // dintel claro
      // Hoja de vidrio: se ve el interior más oscuro
      ctx.fillStyle = 'rgba(40, 60, 72, 0.45)';
      ctx.fillRect(76, 72, 104, 184);
      ctx.fillStyle = '#d9d4c7';
      ctx.fillRect(166, 130, 5, 46); // manija
      ctx.fillStyle = '#26292c';
      ctx.fillRect(76, 196, 104, 6); // travesaño
    } else {
      // Vidriera vacía: un par de cajas volcadas
      for (const [x, w, h, color] of [[40, 34, 18, '#6e5a3c'], [150, 28, 12, '#5a5048']]) {
        ctx.fillStyle = color;
        ctx.fillRect(x, 234 - h, w, h);
      }
    }
    // Vidrio sucio: tinte de polvo, manchas y un reflejo apagado
    ctx.fillStyle = 'rgba(150, 150, 135, 0.3)';
    ctx.fillRect(14, 62, 228, 178);
    for (let k = 0; k < 6; k++) {
      const x = 20 + random.int(200);
      const y = 70 + random.int(150);
      const r = 14 + random.int(30);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(120, 112, 95, 0.35)');
      g.addColorStop(1, 'rgba(120, 112, 95, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.beginPath();
    ctx.moveTo(30, 62); ctx.lineTo(90, 62); ctx.lineTo(40, 240); ctx.lineTo(14, 240); ctx.lineTo(14, 120);
    ctx.fill();
    drawStreak(ctx, 20, 8, 216, 50); // óxido y lluvia bajo la franja del cartel
  });
}

// Entrada de un edificio (a los departamentos o a la casa): marco de piedra,
// banderola, puerta de madera con vidrio y portero eléctrico. El zócalo sigue debajo.
function createEntranceTexture() {
  return canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = '#77716a'; // zócalo
    ctx.fillRect(0, 218, 256, 38);
    ctx.fillStyle = '#d8d0c0'; // marco de piedra
    ctx.fillRect(40, 18, 176, 238);
    ctx.fillStyle = '#2c383e'; // banderola (adentro está oscuro)
    ctx.fillRect(64, 32, 128, 36);
    ctx.fillStyle = '#d8d0c0';
    ctx.fillRect(126, 32, 4, 36);
    ctx.fillStyle = '#4a3426'; // puerta de madera
    ctx.fillRect(64, 74, 128, 182);
    ctx.fillStyle = '#34444b'; // vidrios de las dos hojas
    ctx.fillRect(76, 88, 44, 104);
    ctx.fillRect(136, 88, 44, 104);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.fillRect(76, 88, 16, 104);
    ctx.fillRect(136, 88, 16, 104);
    ctx.fillStyle = '#2e2018'; // junta entre hojas
    ctx.fillRect(126, 74, 4, 182);
    ctx.fillStyle = '#c9a66b'; // manijas
    ctx.fillRect(116, 150, 5, 18);
    ctx.fillRect(135, 150, 5, 18);
    // Portero eléctrico
    ctx.fillStyle = '#3a3d40';
    ctx.fillRect(222, 116, 24, 52);
    ctx.fillStyle = '#c9c4b8';
    for (let k = 0; k < 4; k++) ctx.fillRect(228, 124 + k * 10, 12, 5);
  });
}

// GLSL que elige el tono de una ventana según `pick` (0 a 1) y WINDOW_TONES
function toneSelect() {
  const total = WINDOW_TONES.reduce((s, [, n]) => s + n, 0);
  const vec = (hex) => `vec3(${new THREE.Color(hex).toArray().map((v) => v.toFixed(4)).join(', ')})`;
  // (pick < límite1 ? tono1 : (pick < límite2 ? tono2 : … último))
  return WINDOW_TONES.slice(0, -1).reduceRight((rest, [hex], k) => {
    const limit = WINDOW_TONES.slice(0, k + 1).reduce((s, [, n]) => s + n, 0) / total;
    return `(pick < ${limit.toFixed(4)} ? ${vec(hex)} : ${rest})`;
  }, vec(WINDOW_TONES[WINDOW_TONES.length - 1][0]));
}

// Material de las fachadas: Lambert común con las texturas aplicadas según el tamaño
// real de cada instancia. aShop indica qué cara tiene local (0: ninguna) y
// aEntrance = (cara, ventana) dónde va la puerta del edificio.
export function createFacadeMaterial() {
  const random = createRandom('facades');
  const shopRandom = createRandom('facades:shops'); // aparte: cambiar locales no cambia las ventanas
  const uniforms = {
    windowMap: { value: createWindowTexture(random) },
    shopMap: { value: createShopTexture(false, shopRandom) },
    doorMap: { value: createShopTexture(true, shopRandom) },
    entranceMap: { value: createEntranceTexture() },
  };
  const f = (n) => n.toFixed(4);
  const varyings = /* glsl */ `
    varying vec2 vFacade;
    varying vec2 vTileOffset;
    varying float vSide;
    varying float vShop;
    varying vec2 vEntrance;
    varying float vBlank;
    varying float vBays;
    varying float vRoof;
    varying float vLightSeed;
  `;

  const material = new THREE.MeshLambertMaterial();
  material.customProgramCacheKey = () => 'facade';
  material.userData.maps = uniforms; // para inspeccionar desde ?debug
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aShop;
        attribute vec2 aEntrance;
        attribute float aBlank;
        ${varyings}`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        {
          // Tamaño de esta caja (la geometría es un cubo de 1 con la base en y = 0)
          vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          bool facesX = abs(normal.x) > 0.5;
          vBays = max(1.0, floor((facesX ? size.z : size.x) / ${f(BAY_WIDTH)} + 0.5));
          float floors = max(1.0, floor(size.y / ${f(FLOOR_HEIGHT)} + 0.5));
          // De izquierda a derecha, mirando la cara desde afuera
          float across = facesX
            ? (normal.x > 0.0 ? 0.5 - position.z : position.z + 0.5)
            : (normal.z > 0.0 ? position.x + 0.5 : 0.5 - position.x);
          vFacade = vec2(across * vBays, position.y * floors);
          // Cada edificio arranca la textura de ventanas en otro lugar (entero,
          // para no cortar ventanas), así no se repite el mismo dibujo en todos
          vec2 origin = instanceMatrix[3].xz;
          vTileOffset = floor(fract(sin(vec2(dot(origin, vec2(12.9898, 78.233)), dot(origin, vec2(39.3468, 11.135)))) * 43758.5453) * ${f(TILE)});
          vSide = facesX ? (normal.x > 0.0 ? 1.0 : 2.0) : (normal.z > 0.0 ? 3.0 : 4.0);
          vRoof = abs(normal.y);
          vShop = aShop;
          vEntrance = aEntrance;
          vBlank = aBlank;
          vLightSeed = fract(sin(dot(origin, vec2(27.17, 91.31))) * 43758.5453); // cada edificio, sus ventanas
        }`);
    shader.uniforms.uLights = lightUniforms.uLights;
    shader.uniforms.uClock = lightUniforms.uClock;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D windowMap;
        uniform sampler2D shopMap;
        uniform sampler2D doorMap;
        uniform sampler2D entranceMap;
        uniform float uLights;
        uniform float uClock;
        ${varyings}
        // Hash de una ventana (celda) para una época: decide si está encendida
        float windowHash(vec2 cell, float seed, float epoch) {
          return fract(sin(dot(cell, vec2(12.9898, 78.233)) + seed * 1.37 + epoch * 17.13) * 43758.5453);
        }`)
      // De noche: lo que brilla solo (ventanas encendidas, vidrieras) se suma a la
      // luz emitida, así no lo apaga la noche
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += facadeGlow;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec3 facadeGlow = vec3(0.0);
        {
          vec2 uv = vFacade;
          // Derivadas de la coordenada continua: evitan líneas en los bordes de cada ventana
          vec2 gx = dFdx(uv);
          vec2 gy = dFdy(uv);
          vec4 facade = textureGrad(windowMap, (uv + vTileOffset) / ${f(TILE)}, gx / ${f(TILE)}, gy / ${f(TILE)});
          // Medianera (cara pegada al vecino): pared lisa, sin ventanas ni planta baja
          int blankBit = 1 << (int(vSide + 0.5) - 1);
          bool party = (int(vBlank + 0.5) & blankBit) != 0;
          if (party) {
            facade = vec4(0.0);
          } else if (uv.y < 1.0 && vEntrance.x > 0.5) {
            // Planta baja: entrada del edificio, local o zócalo. Solo los cuerpos
            // apoyados en la vereda tienen entrada (el retiro de una torre no).
            // La entrada va primero: en una esquina puede compartir cara con el local.
            vec2 cell = vec2(fract(uv.x), uv.y);
            float bay = floor(uv.x);
            if (abs(vSide - vEntrance.x) < 0.5 && abs(bay - vEntrance.y) < 0.5) {
              facade = textureGrad(entranceMap, cell, gx, gy);
              facadeGlow = facade.rgb * ${f(ENTRANCE_GLOW)} * uLights; // hall iluminado detrás del vidrio
            } else if (vShop > 0.5 && abs(vSide - vShop) < 0.5) {
              facade = abs(bay - floor(vBays * 0.5)) < 0.5
                ? textureGrad(doorMap, cell, gx, gy)
                : textureGrad(shopMap, cell, gx, gy);
              facadeGlow = facade.rgb * ${f(SHOP_GLOW)} * uLights; // vidriera iluminada por dentro
            } else if (uv.y < ${f(ZOCALO)}) {
              facade = vec4(${STONE.map(f).join(', ')}, 1.0);
            }
          } else if (vRoof < 0.5 && uLights > 0.001) {
            // Pisos de arriba, de noche: una parte de las ventanas encendidas. Cada
            // ventana decide por épocas de 30 a 80 s si está prendida, y pasa de un
            // estado al otro despacio. Al anochecer cada una se enciende en su momento.
            vec2 cell = floor(uv) + vTileOffset * 31.0;
            float seed = vLightSeed * 113.0 + vSide * 7.0;
            float h = windowHash(cell, seed, -1.0);
            float t = uClock / (${f(WINDOW_PERIOD[0])} + ${f(WINDOW_PERIOD[1] - WINDOW_PERIOD[0])} * fract(h * 3.17)) + fract(h * 7.31);
            float epoch = floor(t);
            float now = step(windowHash(cell, seed, epoch), ${f(WINDOW_LIT)});
            float next = step(windowHash(cell, seed, epoch + 1.0), ${f(WINDOW_LIT)});
            float lit = mix(now, next, smoothstep(${f(1 - WINDOW_FADE)}, 1.0, fract(t)));
            float start = fract(h * 11.7) * 0.6;
            lit *= smoothstep(start, start + 0.4, uLights);
            // Solo el vidrio de la ventana (el marco y la pared no brillan)
            vec2 q = fract(uv);
            float glass = step(0.22, q.x) * step(q.x, 0.78) * step(0.28, q.y) * step(q.y, 0.81);
            // Tono e intensidad propios de cada ventana
            float pick = fract(h * 5.71);
            vec3 tone = ${toneSelect()};
            float glow = ${f(WINDOW_GLOW[0])} + ${f(WINDOW_GLOW[1] - WINDOW_GLOW[0])} * fract(h * 9.13);
            facadeGlow = tone * glow * lit * glass;
          }
          float roof = step(0.5, vRoof);
          diffuseColor.rgb = mix(diffuseColor.rgb, facade.rgb, facade.a * (1.0 - roof));
          diffuseColor.rgb *= 1.0 - 0.18 * roof; // techos un poco más oscuros
          if (party && roof < 0.5) diffuseColor.rgb *= 0.9; // medianera: revoque algo más apagado
        }`);
  };
  return material;
}
