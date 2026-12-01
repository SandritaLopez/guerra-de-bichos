import * as THREE from 'three';
import { m } from './scale.js';

// Baliza: una columna de luz vertical sobre el objetivo actual del guion. Sin
// niebla (fog: false), así se ve de lejos; se suma a lo que hay detrás (aditiva)
// y se desvanece hacia arriba. Late despacio. Hay una sola a la vez.

const BEACON = {
  radius: m(0.7),
  height: m(60), // alto de la columna
  color: 0xffd76a, // el amarillo de lo que está prendido (index.html: --sol)
  strength: 0.55,
  pulse: 1.6, // s por latido
  pulseDepth: 0.25, // cuánto late (0: nada; 0,5: se apaga casi del todo)
  near: m(6), // de cerca se apaga (no tapa el objetivo)
};

// options: cambia cualquier valor de BEACON (el mapa usa balizas más anchas,
// altas y de otros colores)
export function createBeacon(options = {}) {
  const B = { ...BEACON, ...options };
  const geometry = new THREE.CylinderGeometry(B.radius, B.radius, B.height, 20, 1, true)
    .translate(0, B.height / 2, 0);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(B.color) },
      uStrength: { value: B.strength },
      uTime: { value: 0 },
      uNear: { value: B.near },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: /* glsl */ `
      varying float vUp;
      varying float vDistance;
      varying float vEdge;
      void main() {
        vUp = uv.y; // 0 abajo, 1 arriba
        vec4 world = modelMatrix * vec4(position, 1.0);
        vDistance = distance(cameraPosition.xz, world.xz);
        // Más brillo en el medio de la columna que en los bordes que se ven de costado
        vec3 n = normalize(mat3(modelMatrix) * normal);
        vEdge = abs(dot(n, normalize(cameraPosition - world.xyz)));
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uStrength;
      uniform float uTime;
      uniform float uNear;
      varying float vUp;
      varying float vDistance;
      varying float vEdge;
      void main() {
        float fade = pow(1.0 - vUp, 2.0); // se desvanece hacia arriba
        float pulse = ${(1 - B.pulseDepth).toFixed(3)} + ${B.pulseDepth.toFixed(3)} * sin(uTime * ${((2 * Math.PI) / B.pulse).toFixed(4)});
        float near = smoothstep(uNear * 0.3, uNear, vDistance); // de cerca, casi nada
        float a = uStrength * fade * pulse * near * vEdge;
        gl_FragColor = vec4(uColor * a, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'baliza';
  mesh.visible = false;
  mesh.renderOrder = 3; // después de lo opaco
  mesh.frustumCulled = false; // es alta y fina: que no desaparezca en los bordes

  let time = 0;
  return {
    mesh,
    /** Pone la baliza en (x, y, z) (y: el piso del objetivo), o la apaga con null. */
    set(point) {
      mesh.visible = Boolean(point);
      if (point) mesh.position.set(point.x, point.y ?? 0, point.z);
    },
    update(dt) {
      time += dt;
      material.uniforms.uTime.value = time;
    },
  };
}
