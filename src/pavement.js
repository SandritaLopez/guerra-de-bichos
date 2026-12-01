import * as THREE from 'three';
import { createRandom } from './random.js';
import { m } from './scale.js';

// Baldosas de vereda estilo costanera: una textura chica de canvas que se repite
// según la posición en el mundo, así las baldosas no se estiran y siguen la
// misma grilla en todas las veredas. Todos los bordes de vereda caen en múltiplos
// de TILE_SIZE, así que ninguna baldosa queda cortada contra el cordón.
export const TILE_SIZE = m(0.5); // baldosas de 50 × 50 cm

const TILES = 4; // la textura tiene 4 × 4 baldosas
const PX = 64; // píxeles por baldosa
const TONES = ['#e4ddcd', '#ddd5c3', '#e8e2d4', '#d8cfbc'];
export const JOINT = '#a39b8a'; // juntas entre baldosas
const CURB = 0xbdb8ad; // costado del cordón

function createTileTexture() {
  const random = createRandom('pavement');
  const canvas = document.createElement('canvas');
  canvas.width = TILES * PX;
  canvas.height = TILES * PX;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = JOINT;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let row = 0; row < TILES; row++) {
    for (let col = 0; col < TILES; col++) {
      const x = col * PX;
      const y = row * PX;
      // Baldosa con junta de 3 px por lado y un tono que varía apenas
      ctx.fillStyle = TONES[(row + col) % 2 === 0 ? random.int(2) : 2 + random.int(2)];
      ctx.fillRect(x + 3, y + 3, PX - 6, PX - 6);
      // Borde superior izquierdo más claro: da relieve a la baldosa
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.fillRect(x + 3, y + 3, PX - 6, 3);
      ctx.fillRect(x + 3, y + 3, 3, PX - 6);
      // Unas pintas, como piedra
      for (let k = 0; k < 14; k++) {
        ctx.fillStyle = random.chance(0.5) ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.12)';
        ctx.fillRect(x + 6 + random.int(PX - 14), y + 6 + random.int(PX - 14), 2, 2);
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

// Material para cajas de vereda (instanciadas o no): arriba baldosas, a los
// costados el gris del cordón.
export function createPavementMaterial() {
  const material = new THREE.MeshLambertMaterial({ color: CURB });
  const pavementMap = { value: createTileTexture() };
  const scale = (1 / (TILE_SIZE * TILES)).toFixed(5);
  material.customProgramCacheKey = () => 'pavement';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.pavementMap = pavementMap;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec2 vPavement;
        varying float vPavementTop;`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        {
          #ifdef USE_INSTANCING
            vec4 pavementWorld = modelMatrix * instanceMatrix * vec4(position, 1.0);
          #else
            vec4 pavementWorld = modelMatrix * vec4(position, 1.0);
          #endif
          vPavement = pavementWorld.xz * ${scale};
          vPavementTop = normal.y;
        }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D pavementMap;
        varying vec2 vPavement;
        varying float vPavementTop;`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        if (vPavementTop > 0.5) diffuseColor.rgb = texture(pavementMap, vPavement).rgb;`);
  };
  return material;
}
