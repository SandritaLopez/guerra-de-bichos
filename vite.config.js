import { defineConfig } from 'vite';

// Ruta base relativa: itch.io sirve el juego desde una subcarpeta, así que las
// rutas del build (scripts, imágenes, fuente y sonidos) tienen que ser relativas
// a index.html, no a la raíz del sitio.
export default defineConfig({
  base: './',
});
