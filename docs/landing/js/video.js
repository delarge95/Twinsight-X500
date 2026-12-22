// Vídeo de presentación (sección Apps). Se descarga solo al acercarse, arranca sin sonido y con subtítulos, y se detiene al salir
// de pantalla o al abrir la app. Si el visitante lo pausa, no vuelve a arrancar solo. La voz es en español; en inglés cambian los
// rótulos grabados en la imagen y los subtítulos. Archivos: media/video/ (montaje en TwinSight_coord/video_demo/montar_corto.py).
const BASE = 'media/video/twinsight-';
// Los rótulos de procedencia van grabados en la imagen; en un móvil no se leen y en ordenador los tapan los controles, así que se
// repiten debajo: [desde (s), es, en]
const SITL = ['Gemelo digital SITL · el dron es simulado', 'SITL digital twin · the drone is simulated'];
const LABELS = [
  [0, ...SITL], [10, '', ''],
  [28, 'Sombra digital · vuelo real repetido (no es en directo)', 'Digital shadow · real flight, replayed (not live)'],
  [40, 'Simulador de vuelo · no es PX4 ni un dron real', 'Flight simulator · not PX4, not a real drone'],
  [51, 'Gemelo digital SITL · PX4 y Gazebo en este equipo (el dron es simulado)', 'SITL digital twin · PX4 and Gazebo on this computer (the drone is simulated)'],
  [64, ...SITL],
];

export function createDemoVideo(v, { reduced }) {
  const root = document.documentElement;
  const portal = document.getElementById('portal');
  const quiet = reduced || navigator.connection?.saveData; // sin arranque automático
  const size = Math.min(innerWidth, screen.width) <= 860 ? 720 : 1080;
  let loaded = false, visible = false, byUs = false, stopped = false;

  const lang = () => (root.lang === 'en' ? 'en' : 'es');
  // si el visitante quitó los subtítulos, el cambio de idioma no los vuelve a poner
  const tracks = (on) => { for (const t of v.textTracks) t.mode = on && t.language === lang() ? 'showing' : 'disabled'; };
  const play = () => { if (!quiet && loaded && visible && !stopped && !v.ended && portal.hidden) v.play().catch(() => {}); };
  const pause = () => { if (!v.paused) { byUs = true; v.pause(); } };

  const label = document.getElementById('demoLabel');
  const paint = () => {
    if (v.error) return; // queda el aviso
    const s = v.src && (v.currentTime > 0 || !v.paused) ? LABELS.findLast(([t]) => v.currentTime >= t)[lang() === 'en' ? 2 : 1] : '';
    if (label.textContent !== s) label.textContent = s;
  };
  v.addEventListener('error', () => {
    label.setAttribute('role', 'alert');
    label.removeAttribute('aria-hidden');
    label.textContent = lang() === 'en' ? 'The video could not be loaded.' : 'No se pudo cargar el vídeo.';
  });
  for (const e of ['timeupdate', 'seeked', 'play']) v.addEventListener(e, paint);

  function load() {
    const at = v.currentTime, was = loaded && !v.paused;
    const subs = !loaded || [...v.textTracks].some((t) => t.mode === 'showing');
    loaded = true;
    v.src = `${BASE}${lang()}-${size}.mp4`;
    tracks(subs);
    label.removeAttribute('role');
    label.setAttribute('aria-hidden', 'true');
    paint();
    if (at) v.addEventListener('loadedmetadata', () => { v.currentTime = at; }, { once: true });
    if (was) v.play().catch(() => {});
  }

  v.addEventListener('pause', () => { if (!byUs && !v.ended) stopped = true; byUs = false; });
  v.addEventListener('play', () => { stopped = false; });
  new IntersectionObserver((es, io) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); load(); play(); } }, { rootMargin: '100% 0px' }).observe(v);
  new IntersectionObserver((es) => {
    const r = es.at(-1).intersectionRatio;
    if (r >= 0.5) { visible = true; play(); } else if (r < 0.2) { visible = false; pause(); }
  }, { threshold: [0, 0.2, 0.5] }).observe(v);
  new MutationObserver(() => { if (loaded) load(); }).observe(root, { attributeFilter: ['lang'] });
  new MutationObserver(() => { if (portal.hidden) play(); else pause(); }).observe(portal, { attributeFilter: ['hidden'] });
}
