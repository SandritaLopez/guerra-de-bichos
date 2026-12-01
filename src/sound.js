import { m } from './scale.js';
import { COSTANERA_WIDTH } from './city.js';

// Sonido: la abeja (zumbido del cambio de tamaño y zumbido de alas), los bichos,
// los avisos y las escenas, generados con Web Audio, sin archivos; y el
// ambiente (mar y grillos) con volumen según la distancia. Los audios del
// ambiente van en public/sounds/: mar-olas y grillos (si falta un archivo, ese
// sonido no suena y lo demás sigue igual). El canto de aves (E) es generado. Todo arranca con el primer clic o la primera tecla, porque el
// navegador no deja sonar nada antes. La tecla M silencia y vuelve a activar.

// --- Volúmenes y distancias (para ajustar de oído) -------------------------------
const BUZZ_VOLUME = 0.25; // zumbido del cambio de tamaño y el de «no puedo»
const WINGS_VOLUME = 0.05; // zumbido de alas continuo, a toda velocidad (0 = sin alas)
const SEA_VOLUME = 0.6; // mar al máximo (era 1,2; después 0,48)
const SEA_COSTANERA = 0.65; // en la costanera, esta fracción del máximo
const SEA_SILENT_AT = m(100); // a esta distancia de la orilla (z = −295) ya no se oye
const GRILLOS_VOLUME = 0.2; // grillos al máximo, de noche (empieza bajo: subirlo de oído)
const CRICKETS_SILENT_AT = m(20); // a esta distancia del parque, el bulevar o un pulmón ya no se oyen
const MASTER = 0.8; // volumen general
const CLICK_VOLUME = 0.35; // chasquido de aviso de los mensajes de la Colmena
// Alarma de infestación (capítulos 3 y 4): sirena de low a high Hz y vuelta en
// period s; volume durante los primeros loud s y después background, de fondo
// (30 de noviembre: más baja que la primera versión, que era 0,1 y 0,035)
const ALARM = { low: 560, high: 940, period: 1.6, volume: 0.065, background: 0.022, loud: 7, filter: 2200 };
const CLICK = { seconds: 0.035, band: 2600, tic: 1900 }; // largo del golpecito, filtro y tono del «tic»
// Canto de aves (E, desde que se toma el emisor en el capítulo 1): silbidos
// generados que suben y bajan: [comienzo (s), desde (Hz), hasta (Hz), largo (s)].
// (El 1 de diciembre se probó un fragmento de aves-parque.mp3 y se volvió a
// estos silbidos, que a la autora le gustan más; ese audio ya no está.)
export const SONG = {
  volume: 0.18,
  notes: [
    [0, 2800, 4200, 0.12], [0.16, 4200, 2600, 0.14], [0.36, 3000, 4600, 0.1], [0.5, 4600, 3000, 0.1],
    [0.7, 2600, 3800, 0.16], [0.95, 3800, 5000, 0.08], [1.06, 5000, 3200, 0.2],
  ],
};
// Golpes: el choque de la abeja (suave) y el golpe fuerte cuando llega la avispa.
// seconds: largo; decay: qué tan rápido se apaga el ruido; filter: pasabajos (Hz);
// from, to: el tono grave que cae (Hz)
const HIT = {
  soft: { volume: 0.3, seconds: 0.14, decay: 4, filter: 700, from: 140, to: 70 },
  loud: { volume: 0.9, seconds: 0.7, decay: 2.5, filter: 380, from: 75, to: 32 },
};

// --- Abeja ---------------------------------------------------------------------
// Zumbido del cambio de tamaño: un oscilador de diente de sierra con filtro
// pasabajos y un temblor de alas (el volumen late a WING_BEAT Hz). El tono sube
// al achicarse (agudo) y baja al crecer (grave), y dura lo que la transición.
// «No puedo» (no entra o no le alcanza la energía): dos zumbidos cortos y graves.
const BUZZ = {
  shrink: { from: 260, to: 620, seconds: 0.5 }, // Hz: sube, agudo
  grow: { from: 200, to: 95, seconds: 0.5 }, // Hz: baja, grave
  cannot: { freq: 140, seconds: 0.09, gap: 0.06 }, // dos pulsos
  filter: 1800, // Hz, corte del pasabajos
};
const WING_BEAT = 34; // Hz: aleteo que hace temblar el volumen
// Zumbido de alas continuo: más agudo chiquita, más grave gigante; el volumen
// sube con la velocidad (de un tercio, quieta, al máximo a toda velocidad).
const WINGS = { small: 240, giant: 110, filter: 900 };

// --- Ambiente ------------------------------------------------------------------
// Suenan siempre en bucle; solo cambia el volumen. El final de cada audio se
// funde con el principio (fundido cruzado), así el bucle no tiene corte.
const SEA = { file: 'mar-olas', crossfade: 2 };
// Grillos: el audio dura 9 s, así que se notaría la repetición. Suenan dos
// copias a la vez, con fundido cruzado en la vuelta, desfasadas medio bucle, a
// velocidades apenas distintas y una de cada lado: la mezcla de las dos nunca se
// repite igual (con el bucle de 7,6 s y un 6 % de diferencia, se realinean recién
// cada ~2 min).
const CRICKETS = {
  file: 'grillos', crossfade: 1.5,
  voices: [{ rate: 1, offset: 0, pan: -0.35 }, { rate: 0.94, offset: 0.5, pan: 0.35 }],
  voiceGain: 0.7, // cada copia (las dos juntas suenan más que una sola)
};
// Capítulo 4. Murmullo del mar de bichos: banda grave de las alas (Hz) que late
// a flutter Hz, y el repiqueteo de las patas (banda aguda que se corta ticks
// veces por segundo), mezclado a legsMix. Volumen con la calle más llena.
const SWARM = { volume: 0.28, wings: 260, flutter: 7, legs: 3200, ticks: 17, legsMix: 0.35 };
// Zumbido grave de la Reina Avispa (dos dientes de sierra en quinta, filtrados)
const QUEEN_DRONE = { freq: 82, filter: 650, volume: 0.9 };
// --- Sonidos generados del 1 de diciembre (para ajustar de oído) ------------------
// Tecleo de las viñetas: golpecitos de ruido agudo, keys en seconds s (lo que
// tarda en aparecer el texto), con algo de azar en el ritmo y el tono
const TYPING = { volume: 0.12, keys: 9, seconds: 0.5, band: 3400 };
// Logro: un acorde corto que sube (Do, Mi, Sol, Do agudo), de a una nota
const ACHIEVEMENT = { volume: 0.09, notes: [523, 659, 784, 1046], step: 0.07, seconds: 0.9 };
// Vuelo de la avispa del capítulo 1: zumbido áspero que late con las alas,
// desde donde está (sonido espacial: se aleja con ella)
const WASP_FLIGHT = { freq: 165, filter: 1400, beat: 46, volume: 1.2, refDistance: 6 };
// Chillido del dormilón al asustarse: dos «ii» agudos que suben y bajan
const SQUEAK = { volume: 0.16, chirps: [[0, 1300, 2600, 0.12], [0.16, 1700, 3000, 0.16]] };
// Lomo del monstruo del mar: oleaje grave que crece mientras sube (rise s), se
// queda (hold s) y se apaga mientras se hunde (fall s); y un tono muy grave
const SEA_SWELL = { volume: 0.55, rise: 4.5, hold: 3, fall: 4.5, filter: 220, sub: 42 };
// Laboratorio (capítulo 3): zumbido eléctrico bajo de fondo (red de 50 Hz y su
// armónico), con un temblor lento
const LAB_HUM = { freq: 50, filter: 260, volume: 0.035, wobble: 0.3 };
// Los audios del ambiente que tienen que estar en public/sounds/ (para las pruebas)
export const AMBIENT_FILES = { sea: SEA.file, crickets: CRICKETS.file };
const SMOOTH = 0.35; // s: constante de tiempo de los cambios de volumen (sin saltos)
const FLAP_VOLUME = 1.4; // aleteo de la mariposa (capítulo 2), a 3 m; más lejos baja solo

const smoothstep = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// Distancia horizontal a un rectángulo { x0, x1, z0, z1 } (0 adentro)
const rectDistance = (r, x, z) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));

// Volumen de los grillos (0 a 1): máximo en el parque, el bulevar y los pulmones
// de manzana (zones.crickets); baja con la distancia (también hacia arriba)
// hasta el silencio a CRICKETS_SILENT_AT
export function cricketsVolume(zones, x, z, height) {
  const d = Math.min(...zones.crickets.map((r) => rectDistance(r, x, z)));
  return 1 - smoothstep(0, CRICKETS_SILENT_AT, Math.hypot(d, Math.max(0, height)));
}

// Volumen del mar (0 a 1): máximo en la arena y el agua, SEA_COSTANERA en la
// costanera, y baja hasta el silencio a SEA_SILENT_AT de la orilla (tierra
// adentro o hacia arriba). u = distancia al borde de la arena.
export function seaVolume(zones, x, z, height) {
  const u = Math.hypot(Math.max(0, z - zones.sandEdge), Math.max(0, height));
  const silent = zones.shore + SEA_SILENT_AT - zones.sandEdge; // 54 m desde la arena
  if (u <= COSTANERA_WIDTH) return 1 + (SEA_COSTANERA - 1) * smoothstep(0, m(1), u);
  return SEA_COSTANERA * (1 - smoothstep(COSTANERA_WIDTH, silent, u));
}

// Bucle sin corte: los primeros `seconds` del audio se mezclan con los últimos
// (fundido cruzado de igual potencia) y el bucle termina donde empieza esa cola.
// Se hace sobre el mismo audio, sin copiarlo. Devuelve dónde termina el bucle (s).
export function makeSeamless(buffer, seconds) {
  const fade = Math.min(Math.floor(seconds * buffer.sampleRate), Math.floor(buffer.length / 3));
  const end = buffer.length - fade;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < fade; i++) {
      const t = (i / fade) * (Math.PI / 2);
      data[i] = data[i] * Math.sin(t) + data[end + i] * Math.cos(t);
    }
  }
  return end / buffer.sampleRate;
}

// options: { floorAt(x, z), zones: { crickets, sandEdge, shore }, onChange() }
export function createSound({ floorAt, zones, onChange }) {
  const buffers = {}; // nombre de archivo → AudioBuffer
  let ctx = null;
  let master = null;
  let muted = false;
  let started = false; // ya hubo un clic
  const ambient = {}; // 'sea' | 'crickets' → { gain, source(s) }
  let wings = null; // { osc, gain }: zumbido de alas continuo

  // Carga y decodificación al abrir la página (sin esperar el clic). Se decodifica
  // a 32 kHz, la frecuencia de los archivos: así no se agrandan en memoria.
  const decoder = new OfflineAudioContext(2, 1, 32000);
  const load = async (name) => {
    try {
      // (BASE_URL lo pone Vite; fuera de Vite, como en las pruebas, la raíz)
      const response = await fetch(`${import.meta.env?.BASE_URL ?? '/'}sounds/${name}.mp3`);
      if (!response.ok) return;
      buffers[name] = await decoder.decodeAudioData(await response.arrayBuffer());
    } catch { /* si uno falla, los demás siguen */ }
  };
  const files = [SEA.file, CRICKETS.file];
  const loading = Promise.all(files.map(load)).then(() => {
    for (const a of [SEA, CRICKETS]) if (buffers[a.file]) a.loopEnd = makeSeamless(buffers[a.file], a.crossfade);
  });

  // Mar en bucle, desde volumen 0 (update lo lleva a su nivel de a poco)
  function startAmbient() {
    for (const [key, a] of [['sea', SEA]]) {
      if (ambient[key] || !buffers[a.file]) continue;
      const source = ctx.createBufferSource();
      source.buffer = buffers[a.file];
      source.loop = true;
      source.loopStart = 0;
      source.loopEnd = a.loopEnd;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(gain).connect(master);
      source.start();
      ambient[key] = { source, gain };
    }
    // Grillos: dos copias desfasadas, a distinta velocidad y de cada lado, a un
    // mismo control de volumen
    if (!ambient.crickets && buffers[CRICKETS.file]) {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(master);
      const sources = CRICKETS.voices.map((v) => {
        const source = ctx.createBufferSource();
        source.buffer = buffers[CRICKETS.file];
        source.loop = true;
        source.loopStart = 0;
        source.loopEnd = CRICKETS.loopEnd;
        source.playbackRate.value = v.rate;
        const voice = ctx.createGain();
        voice.gain.value = CRICKETS.voiceGain;
        let node = source.connect(voice);
        if (ctx.createStereoPanner) {
          const pan = ctx.createStereoPanner();
          pan.pan.value = v.pan;
          node = node.connect(pan);
        }
        node.connect(gain);
        source.start(0, v.offset * CRICKETS.loopEnd);
        return source;
      });
      ambient.crickets = { sources, gain };
    }
  }

  // Primer clic o primera tecla: se crea el audio (el navegador lo exige: tiene
  // que ser un gesto de la persona). Con la tecla también, así arranca al pasar
  // la portada y las viñetas con Enter (antes, solo con un clic: el juego
  // empezaba mudo). Esc no cuenta: el navegador no lo toma como gesto.
  function unlock(e) {
    if (e.type === 'keydown' && (e.repeat || e.code === 'Escape')) return;
    if (!started) start();
    else if (ctx.state === 'suspended' && !held && !document.hidden) ctx.resume();
  }
  function start() {
    if (started) return;
    started = true;
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : MASTER;
    master.connect(ctx.destination);
    applyHold(); // (suena, salvo que el juego esté en pausa)
    loading.then(startAmbient); // si todavía se están cargando, arrancan al terminar
    onChange?.();
  }
  addEventListener('pointerdown', unlock, { capture: true });
  addEventListener('keydown', unlock, { capture: true });

  function toggleMute() {
    muted = !muted;
    if (master) master.gain.setTargetAtTime(muted ? 0 : MASTER, ctx.currentTime, 0.05);
    onChange?.();
  }
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) toggleMute();
  });
  // Con la pestaña oculta, o el juego en pausa con el menú de Esc (hold), no
  // suena nada: el audio se detiene y, al volver, sigue donde estaba
  let held = false;
  const applyHold = () => {
    if (!ctx) return;
    if (document.hidden || held) ctx.suspend();
    else ctx.resume();
  };
  document.addEventListener('visibilitychange', applyHold);
  /** Detiene (o sigue) todo el sonido: lo usa main.js con el menú de Esc abierto. */
  function hold(on) {
    held = Boolean(on);
    applyHold();
  }

  // Un zumbido: diente de sierra → pasabajos → temblor de alas → volumen.
  // glide: [[tiempo, Hz], ...] desde ahora; seconds: duración total.
  function buzzTone(at, glide, seconds) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(glide[0][1], at);
    for (const [t, hz] of glide.slice(1)) osc.frequency.exponentialRampToValueAtTime(hz, at + t);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = BUZZ.filter;
    // Temblor: el volumen late entre 0,5 y 1 al ritmo del aleteo
    const flutter = ctx.createGain();
    flutter.gain.value = 0.75;
    const beat = ctx.createOscillator();
    beat.frequency.value = WING_BEAT;
    const depth = ctx.createGain();
    depth.gain.value = 0.25;
    beat.connect(depth).connect(flutter.gain);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(BUZZ_VOLUME, at + 0.03);
    gain.gain.setValueAtTime(BUZZ_VOLUME, at + Math.max(0.04, seconds - 0.08));
    gain.gain.linearRampToValueAtTime(0, at + seconds);
    osc.connect(filter).connect(flutter).connect(gain).connect(master);
    for (const o of [osc, beat]) {
      o.start(at);
      o.stop(at + seconds + 0.02);
    }
  }

  // Zumbido según el resultado de Shift (SHIFT de bee.js): 'grow', 'shrink',
  // 'no-room' o 'tired'. 'busy' y 'locked' no suenan.
  function buzz(result) {
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (result === 'grow' || result === 'shrink') {
      const b = BUZZ[result];
      buzzTone(now, [[0, b.from], [b.seconds, b.to]], b.seconds);
    } else if (result === 'no-room' || result === 'tired') {
      const c = BUZZ.cannot;
      buzzTone(now, [[0, c.freq], [c.seconds, c.freq * 0.9]], c.seconds);
      buzzTone(now + c.seconds + c.gap, [[0, c.freq], [c.seconds, c.freq * 0.85]], c.seconds);
    }
  }

  // Chasquido de aviso: llegó un mensaje de la Colmena. Un golpecito de ruido muy
  // corto y filtrado, y un «tic» agudo encima. Sin archivos.
  function click() {
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const length = Math.round(ctx.sampleRate * CLICK.seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = CLICK.band;
    band.Q.value = 1.5;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = CLICK_VOLUME;
    noise.connect(band).connect(noiseGain).connect(master);
    noise.start(now);
    const tic = ctx.createOscillator();
    tic.type = 'sine';
    tic.frequency.setValueAtTime(CLICK.tic, now);
    tic.frequency.exponentialRampToValueAtTime(CLICK.tic * 0.7, now + 0.05);
    const ticGain = ctx.createGain();
    ticGain.gain.setValueAtTime(CLICK_VOLUME * 0.5, now);
    ticGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    tic.connect(ticGain).connect(master);
    tic.start(now);
    tic.stop(now + 0.07);
  }

  // Golpe: ruido grave filtrado y un tono que cae. strength de 0 a 1.
  // soft: el choque de la abeja (suave y corto); si no, el golpe fuerte a las
  // espaldas cuando llega la avispa (grave, largo y más fuerte).
  function hit(strength, soft) {
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const h = soft ? HIT.soft : HIT.loud;
    const length = Math.round(ctx.sampleRate * h.seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** h.decay;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = h.filter;
    const volume = h.volume * (0.4 + 0.6 * strength);
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = volume;
    noise.connect(low).connect(noiseGain).connect(master);
    noise.start(now);
    const thud = ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(h.from, now);
    thud.frequency.exponentialRampToValueAtTime(h.to, now + h.seconds);
    const thudGain = ctx.createGain();
    thudGain.gain.setValueAtTime(volume, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + h.seconds);
    thud.connect(thudGain).connect(master);
    thud.start(now);
    thud.stop(now + h.seconds + 0.02);
  }
  // Canto de aves (E): unos silbidos que suben y bajan, generados
  function song() {
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    SONG.notes.forEach(([start, from, to, seconds]) => {
      const at = now + start;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(from, at);
      osc.frequency.exponentialRampToValueAtTime(to, at + seconds);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(SONG.volume, at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, at + seconds);
      osc.connect(gain).connect(master);
      osc.start(at);
      osc.stop(at + seconds + 0.02);
    });
  }
  const bump = (strength) => hit(strength, true);
  const boom = () => hit(1, false);

  // --- Capítulo 2 ---------------------------------------------------------------------

  // Un tono corto: [desde (Hz), hasta (Hz)], largo (s), volumen, forma de onda
  function tone([from, to], seconds, volume, type = 'sine', at = 0) {
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, now);
    osc.frequency.exponentialRampToValueAtTime(to, now + seconds);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    osc.connect(gain).connect(master);
    osc.start(now);
    osc.stop(now + seconds + 0.02);
  }
  // Ruido filtrado corto: filtro 'lowpass' | 'highpass' | 'bandpass' de from a to Hz
  function noise(seconds, volume, type, [from, to]) {
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const length = Math.round(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(from, now);
    filter.frequency.exponentialRampToValueAtTime(to, now + seconds);
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(filter).connect(gain).connect(master);
    source.start(now);
  }
  const pollenThrow = () => noise(0.18, 0.25, 'bandpass', [2400, 700]); // «fsss»
  const plop = () => { tone([260, 110], 0.16, 0.3); noise(0.1, 0.15, 'lowpass', [900, 300]); }; // le pegó
  const chime = () => { tone([880, 880], 0.35, 0.12); tone([1320, 1320], 0.5, 0.1, 'sine', 0.09); }; // polen de un lirio
  const empty = () => tone([180, 150], 0.06, 0.15, 'square'); // sin cargas
  const rumble = () => noise(1.6, 0.5, 'lowpass', [260, 60]); // una tubería sale del muro

  // --- Capítulos 3 y 4 ----------------------------------------------------------------

  // Alarma de infestación: una sirena que sube y baja, sin archivo. Dos ondas
  // cuadradas apenas desafinadas, cuya altura mueve una onda triangular lenta,
  // y un pasabajos para que no raspe. alarm(true) la prende: suena fuerte unos
  // segundos y después queda de fondo, más baja; alarm(false) la apaga.
  let siren = null;
  function alarm(on) {
    if (!ctx) return;
    const now = ctx.currentTime;
    const A = ALARM;
    if (on && !siren) {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(A.volume, now + 0.3);
      gain.gain.setValueAtTime(A.volume, now + A.loud);
      gain.gain.linearRampToValueAtTime(A.background, now + A.loud + 3);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = A.filter;
      filter.connect(gain).connect(master);
      const lfo = ctx.createOscillator();
      lfo.type = 'triangle';
      lfo.frequency.value = 1 / A.period;
      const depth = ctx.createGain();
      depth.gain.value = (A.high - A.low) / 2;
      lfo.connect(depth);
      const oscs = [0, 7].map((detune) => {
        const osc = ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.value = (A.low + A.high) / 2;
        osc.detune.value = detune;
        depth.connect(osc.frequency);
        osc.connect(filter);
        return osc;
      });
      for (const o of [lfo, ...oscs]) o.start(now);
      siren = { gain, nodes: [lfo, ...oscs] };
    } else if (!on && siren) {
      const { gain, nodes } = siren;
      siren = null;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0, now + 0.6);
      for (const o of nodes) o.stop(now + 0.7);
    }
  }

  // --- Capítulo 4 --------------------------------------------------------------------

  // Murmullo del mar de bichos: patas y alas. Ruido grave que tiembla (alas) y
  // un repiqueteo agudo (patas), generados. level de 0 (callado) a 1 (la calle
  // más llena); sube y baja suave.
  let swarmNoise = null;
  function swarm(level) {
    if (!ctx || ctx.state !== 'running') return;
    if (!swarmNoise && level <= 0) return;
    if (!swarmNoise) {
      const length = ctx.sampleRate * 3;
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(master);
      // Alas: banda grave que late despacio
      const wingsSource = ctx.createBufferSource();
      wingsSource.buffer = buffer;
      wingsSource.loop = true;
      const low = ctx.createBiquadFilter();
      low.type = 'bandpass';
      low.frequency.value = SWARM.wings;
      low.Q.value = 0.8;
      const flutter = ctx.createGain();
      flutter.gain.value = 0.7;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = SWARM.flutter;
      const depth = ctx.createGain();
      depth.gain.value = 0.3;
      lfo.connect(depth).connect(flutter.gain);
      wingsSource.connect(low).connect(flutter).connect(gain);
      // Patas: repiqueteo agudo, más bajito
      const legsSource = ctx.createBufferSource();
      legsSource.buffer = buffer;
      legsSource.loop = true;
      legsSource.playbackRate.value = 0.83;
      const high = ctx.createBiquadFilter();
      high.type = 'bandpass';
      high.frequency.value = SWARM.legs;
      high.Q.value = 2;
      const tick = ctx.createGain();
      tick.gain.value = 0.5;
      const tickLfo = ctx.createOscillator();
      tickLfo.type = 'square';
      tickLfo.frequency.value = SWARM.ticks;
      const tickDepth = ctx.createGain();
      tickDepth.gain.value = 0.5;
      tickLfo.connect(tickDepth).connect(tick.gain);
      const legsGain = ctx.createGain();
      legsGain.gain.value = SWARM.legsMix;
      legsSource.connect(high).connect(tick).connect(legsGain).connect(gain);
      for (const node of [wingsSource, legsSource, lfo, tickLfo]) node.start();
      swarmNoise = { gain };
    }
    swarmNoise.gain.gain.setTargetAtTime(Math.max(0, Math.min(1, level)) * SWARM.volume, ctx.currentTime, 0.6);
  }

  // Una avispa que llama a las cercanas: un zumbido áspero que sube
  function waspCall() {
    if (!ctx || ctx.state !== 'running') return;
    buzzTone(ctx.currentTime, [[0, 170], [0.35, 260], [0.6, 210]], 0.6);
  }

  // Zumbido grave de la Reina Avispa, desde donde está (sonido espacial).
  // position: { x, y, z } o null (callada)
  let drone = null;
  function setDrone(position) {
    if (!ctx || ctx.state !== 'running') return;
    if (!drone && !position) return;
    if (!drone) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = QUEEN_DRONE.freq;
      const osc2 = ctx.createOscillator();
      osc2.type = 'sawtooth';
      osc2.frequency.value = QUEEN_DRONE.freq * 1.5;
      osc2.detune.value = 9;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = QUEEN_DRONE.filter;
      const beat = ctx.createGain();
      beat.gain.value = 0.7;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = WING_BEAT * 0.6;
      const depth = ctx.createGain();
      depth.gain.value = 0.3;
      lfo.connect(depth).connect(beat.gain);
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const panner = ctx.createPanner();
      Object.assign(panner, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 4, rolloffFactor: 1.1, maxDistance: 120 });
      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(beat).connect(gain).connect(panner).connect(master);
      for (const o of [osc, osc2, lfo]) o.start();
      drone = { gain, panner };
    }
    const t = ctx.currentTime;
    drone.gain.gain.setTargetAtTime(position ? QUEEN_DRONE.volume : 0, t, 0.2);
    if (!position) return;
    if (drone.panner.positionX) {
      drone.panner.positionX.setValueAtTime(position.x, t);
      drone.panner.positionY.setValueAtTime(position.y, t);
      drone.panner.positionZ.setValueAtTime(position.z, t);
    } else {
      drone.panner.setPosition(position.x, position.y, position.z);
    }
  }

  // La cúpula de panal que se rompe: un crujido seco de cera y muchos «tac»
  // cortos de pedazos que caen
  function shatter() {
    if (!ctx || ctx.state !== 'running') return;
    noise(0.5, 0.55, 'bandpass', [1800, 500]);
    for (let k = 0; k < 14; k++) {
      const hz = 500 + Math.random() * 900;
      tone([hz, hz * 0.7], 0.06 + Math.random() * 0.08, 0.07, 'triangle', 0.05 + Math.random() * 0.9);
    }
  }

  // La onda de luz de la Recielo: un acorde que se abre, suave
  function bloom() {
    if (!ctx || ctx.state !== 'running') return;
    [523, 659, 784, 1046].forEach((hz, k) => tone([hz, hz], 3.2, 0.07, 'sine', k * 0.18));
  }

  // --- Sonidos del 1 de diciembre ---------------------------------------------------

  // Un ruido corto ya armado: seconds s, que se apaga solo (decay), desde at
  function burst(at, seconds, volume, type, hz, decay = 3) {
    const length = Math.max(1, Math.round(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** decay;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = hz;
    filter.Q.value = 1.2;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(filter).connect(gain).connect(master);
    source.start(at);
  }

  // Tecleo suave al aparecer el texto de una viñeta. (Puede sonar con el audio
  // recién creado, todavía arrancando: queda programado y suena enseguida.)
  function typing() {
    if (!ctx || held || document.hidden) return;
    const T = TYPING;
    let at = ctx.currentTime + 0.02;
    for (let k = 0; k < T.keys; k++) {
      burst(at, 0.018, T.volume * (0.7 + Math.random() * 0.3), 'bandpass', T.band * (0.85 + Math.random() * 0.3), 4);
      at += (T.seconds / T.keys) * (0.6 + Math.random() * 0.8);
    }
  }

  // Acorde corto de logro conseguido
  function achievement() {
    if (!ctx || ctx.state !== 'running') return;
    const A = ACHIEVEMENT;
    A.notes.forEach((hz, k) => {
      tone([hz, hz], A.seconds - k * A.step, A.volume, 'triangle', k * A.step);
      tone([hz * 2, hz * 2], 0.3, A.volume * 0.25, 'sine', k * A.step); // brillo
    });
  }

  // Chillido corto del bicho dormilón al asustarse (capítulos 1 y 4)
  function squeak() {
    if (!ctx || ctx.state !== 'running') return;
    for (const [at, from, peak, seconds] of SQUEAK.chirps) {
      const now = ctx.currentTime + at;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(from, now);
      osc.frequency.exponentialRampToValueAtTime(peak, now + seconds * 0.4);
      osc.frequency.exponentialRampToValueAtTime(from * 0.9, now + seconds);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(SQUEAK.volume, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
      osc.connect(gain).connect(master);
      osc.start(now);
      osc.stop(now + seconds + 0.02);
    }
  }

  // Oleaje grave del lomo del monstruo del mar: crece mientras asoma y se apaga
  // mientras se hunde (dura lo que la escena)
  function seaSwell() {
    if (!ctx || ctx.state !== 'running') return;
    const S = SEA_SWELL;
    const now = ctx.currentTime;
    const total = S.rise + S.hold + S.fall;
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.setValueAtTime(S.filter * 0.5, now);
    low.frequency.linearRampToValueAtTime(S.filter, now + S.rise);
    low.frequency.linearRampToValueAtTime(S.filter * 0.4, now + total);
    // Las olas: el volumen late despacio
    const surge = ctx.createGain();
    surge.gain.value = 0.75;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.35;
    const depth = ctx.createGain();
    depth.gain.value = 0.25;
    lfo.connect(depth).connect(surge.gain);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(S.volume, now + S.rise);
    gain.gain.setValueAtTime(S.volume, now + S.rise + S.hold);
    gain.gain.linearRampToValueAtTime(0, now + total);
    source.connect(low).connect(surge).connect(gain).connect(master);
    const sub = ctx.createOscillator();
    sub.frequency.value = S.sub;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.5;
    sub.connect(subGain).connect(gain);
    for (const node of [source, lfo, sub]) {
      node.start(now);
      node.stop(now + total + 0.1);
    }
  }

  // Vuelo de la avispa del capítulo 1, desde donde está (sonido espacial).
  // position: { x, y, z } o null (callada)
  let waspFlight = null;
  function setWaspFlight(position) {
    if (!ctx || ctx.state !== 'running') return;
    if (!waspFlight && !position) return;
    if (!waspFlight) {
      const W = WASP_FLIGHT;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = W.freq;
      const osc2 = ctx.createOscillator();
      osc2.type = 'sawtooth';
      osc2.frequency.value = W.freq * 2.01;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = W.filter;
      const beat = ctx.createGain();
      beat.gain.value = 0.7;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = W.beat;
      const depth = ctx.createGain();
      depth.gain.value = 0.3;
      lfo.connect(depth).connect(beat.gain);
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const panner = ctx.createPanner();
      Object.assign(panner, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: W.refDistance, rolloffFactor: 1.2, maxDistance: 200 });
      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(beat).connect(gain).connect(panner).connect(master);
      for (const o of [osc, osc2, lfo]) o.start();
      waspFlight = { gain, panner, oscs: [osc, osc2, lfo] };
    }
    const t = ctx.currentTime;
    waspFlight.gain.gain.setTargetAtTime(position ? WASP_FLIGHT.volume : 0, t, 0.25);
    if (!position) {
      // (se perdió de vista: se apaga y se libera)
      const { oscs } = waspFlight;
      waspFlight = null;
      for (const o of oscs) o.stop(t + 1.5);
      return;
    }
    const p = waspFlight.panner;
    if (p.positionX) {
      p.positionX.setValueAtTime(position.x, t);
      p.positionY.setValueAtTime(position.y, t);
      p.positionZ.setValueAtTime(position.z, t);
    } else {
      p.setPosition(position.x, position.y, position.z);
    }
  }

  // Zumbido eléctrico bajo del laboratorio (capítulo 3), de fondo
  let hum = null;
  function setHum(on) {
    if (!ctx || ctx.state !== 'running') return;
    if (Boolean(hum) === on) return;
    const t = ctx.currentTime;
    if (on) {
      const H = LAB_HUM;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = H.filter;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(H.volume, t + 2);
      const wobble = ctx.createOscillator();
      wobble.frequency.value = H.wobble;
      const depth = ctx.createGain();
      depth.gain.value = H.volume * 0.25;
      wobble.connect(depth).connect(gain.gain);
      const oscs = [[H.freq, 'sawtooth', 1], [H.freq * 2, 'sine', 0.6], [H.freq * 3, 'square', 0.12]].map(([hz, type, level]) => {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = hz;
        const g = ctx.createGain();
        g.gain.value = level;
        osc.connect(g).connect(filter);
        return osc;
      });
      filter.connect(gain).connect(master);
      for (const o of [...oscs, wobble]) o.start(t);
      hum = { gain, nodes: [...oscs, wobble] };
    } else {
      const { gain, nodes } = hum;
      hum = null;
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(gain.gain.value, t);
      gain.gain.linearRampToValueAtTime(0, t + 1);
      for (const o of nodes) o.stop(t + 1.1);
    }
  }

  // El oído sigue a la cámara (para el aleteo espacial de la mariposa)
  function listen(camera) {
    if (!ctx) return;
    const l = ctx.listener;
    const p = camera.position;
    const e = camera.matrixWorld.elements; // (la cámara mira hacia su −z)
    const f = { x: -e[8], y: -e[9], z: -e[10] };
    if (l.positionX) {
      const t = ctx.currentTime;
      l.positionX.setValueAtTime(p.x, t); l.positionY.setValueAtTime(p.y, t); l.positionZ.setValueAtTime(p.z, t);
      l.forwardX.setValueAtTime(f.x, t); l.forwardY.setValueAtTime(f.y, t); l.forwardZ.setValueAtTime(f.z, t);
      l.upX.setValueAtTime(0, t); l.upY.setValueAtTime(1, t); l.upZ.setValueAtTime(0, t);
    } else {
      l.setPosition(p.x, p.y, p.z);
      l.setOrientation(f.x, f.y, f.z, 0, 1, 0);
    }
  }

  // Aleteo de la mariposa gigante: ruido grave filtrado que late al ritmo de las
  // alas, desde donde está (sonido espacial: se oye de qué lado viene y crece al
  // acercarse). position: { x, y, z } o null (callada); rate: aleteos por segundo
  let flap = null;
  function setFlap(position, rate = 2.4) {
    if (!ctx || ctx.state !== 'running') return;
    if (!flap) {
      const length = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      const beat = ctx.createGain(); // late con las alas
      beat.gain.value = 0.5;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = rate;
      const depth = ctx.createGain();
      depth.gain.value = 0.5;
      lfo.connect(depth).connect(beat.gain);
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const panner = ctx.createPanner();
      Object.assign(panner, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 3, rolloffFactor: 1.3, maxDistance: 80 });
      source.connect(filter).connect(beat).connect(gain).connect(panner).connect(master);
      source.start();
      lfo.start();
      flap = { gain, panner, lfo };
    }
    const t = ctx.currentTime;
    flap.gain.gain.setTargetAtTime(position && rate > 0 ? FLAP_VOLUME : 0, t, 0.15);
    if (!position) return;
    flap.lfo.frequency.setTargetAtTime(Math.max(0.5, rate), t, 0.2);
    if (flap.panner.positionX) {
      flap.panner.positionX.setValueAtTime(position.x, t);
      flap.panner.positionY.setValueAtTime(position.y, t);
      flap.panner.positionZ.setValueAtTime(position.z, t);
    } else {
      flap.panner.setPosition(position.x, position.y, position.z);
    }
  }

  // Zumbido de alas continuo (se crea la primera vez que se lo necesita)
  function startWings() {
    if (wings || WINGS_VOLUME <= 0) return;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = WINGS.small;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = WINGS.filter;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc.connect(filter).connect(gain).connect(master);
    osc.start();
    wings = { osc, gain };
  }

  // En cada cuadro: bee = flyState de cameraModes ({ flying, height, grown, pace });
  // position = la cámara; mix = mezcla del ambiente según el clima
  // (ambience.soundMix()): cuánto se oyen el mar y los grillos (1 = al
  // máximo)
  function update(dt, position, bee, mix = { sea: 1, crickets: 0 }) {
    if (!ctx || ctx.state !== 'running') return;
    // Alas: de un tercio del volumen quieta al máximo a toda velocidad; el tono
    // baja al crecer
    startWings();
    if (wings) {
      const level = bee.flying ? WINGS_VOLUME * (1 + 2 * Math.min(1, bee.pace)) / 3 : 0;
      wings.gain.gain.setTargetAtTime(level, ctx.currentTime, 0.1);
      wings.osc.frequency.setTargetAtTime(WINGS.small * (WINGS.giant / WINGS.small) ** bee.grown, ctx.currentTime, 0.05);
    }

    const height = position.y - floorAt(position.x, position.z);
    const levels = {
      sea: seaVolume(zones, position.x, position.z, height) * SEA_VOLUME * mix.sea,
      crickets: mix.crickets > 0 ? cricketsVolume(zones, position.x, position.z, height) * GRILLOS_VOLUME * mix.crickets : 0,
    };
    for (const key of ['sea', 'crickets']) {
      ambient[key]?.gain.gain.setTargetAtTime(levels[key], ctx.currentTime, SMOOTH);
    }
  }

  return {
    update, buzz, click, bump, boom, song, toggleMute, hold,
    pollenThrow, plop, chime, empty, rumble, listen, setFlap, alarm,
    swarm, waspCall, setDrone, shatter, bloom,
    typing, achievement, squeak, seaSwell, setWaspFlight, setHum,
    get muted() { return muted; }, get started() { return started; },
  };
}
