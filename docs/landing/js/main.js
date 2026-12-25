// Landing de TwinSight X500: intro, idioma, scroll → estado 3D, rótulos, telemetría reproducida
// y el «portal» que abre la app dentro de la propia página.
import { ES, EN } from './i18n.js';
import { createSight, lookAt, AT, LAST } from './sight.js';

// ─────────────────────────────────────────────────────────────────────────────
// ENLACES DE PRODUCTO
//   app:     la web app nueva (Three.js / R3F), compilada en docs/app con desarrollo/landing/build-app.mjs
//   legacy:  el visor Unity WebGL evaluado con usuarios (docs/Build)
//   desktop: URL de descarga del escritorio. Vacío → el enlace dice «próximamente» y no lleva a nada.
// ─────────────────────────────────────────────────────────────────────────────
const BASE_URL = new URL('../../', import.meta.url).href; // raíz del sitio: la página puede estar en / o en /en/
const LINKS = {
  app: BASE_URL + 'app/?embed=1', // embed=1: la app salta su pantalla de inicio y avisa cuando ha dibujado
  legacy: BASE_URL + 'Build/',
  desktop: 'https://github.com/delarge95/Twinsight-X500/releases/download/v0.0.6/TwinSightX500_PC_v0.0.6.zip', // v0.0.6; el historial y el SHA-256 están en versiones.html
};

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const root = document.documentElement;
// Movimiento reducido: lo pide el sistema (Windows «Efectos de animación» desactivado, macOS «Reducir movimiento»,
// escritorio remoto…). Se puede forzar con ?motion=full o ?motion=reduced para comparar en cualquier equipo.
const motionParam = new URLSearchParams(location.search).get('motion');
const reduced = motionParam === 'reduced' || (motionParam !== 'full' && matchMedia('(prefers-reduced-motion: reduce)').matches);
root.classList.toggle('reduced-motion', reduced);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } },
};

// ───────────── idioma ─────────────
const esDom = {};
for (const el of $$('[data-i18n]')) if (!(el.dataset.i18n in esDom)) esDom[el.dataset.i18n] = el.textContent;
const lang = root.lang === 'en' ? 'en' : 'es'; // cada idioma es una página: / en español y /en/ en inglés (desarrollo/landing/build-en.mjs)
const t = (key) => (lang === 'en' ? EN[key] : ES[key] ?? esDom[key]) ?? ES[key] ?? key;

function fmt(value, dec) {
  const [int, frac] = Math.abs(value).toFixed(dec).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, lang === 'en' ? ',' : ' ');
  return (value < 0 ? '−' : '') + grouped + (frac ? (lang === 'en' ? '.' : ',') + frac : '');
}

function applyLinks() {
  const hasDesk = !!LINKS.desktop;
  for (const a of $$('[data-link="desktop"]')) {
    const label = $('[data-i18n]', a);
    if (hasDesk) { a.href = LINKS.desktop; a.removeAttribute('aria-disabled'); label.dataset.i18n = 'ctaDesktop'; }
    else { a.removeAttribute('href'); a.setAttribute('aria-disabled', 'true'); a.setAttribute('role', 'link'); label.dataset.i18n = 'ctaDesktopSoon'; }
  }
  const sd = $('[data-status="desktop"]');
  if (sd) { sd.dataset.i18n = hasDesk ? 'stLive' : 'stSoon'; sd.classList.toggle('status--ok', hasDesk); }
}

/** Textos que pone el código (índice lateral, rótulos, piezas). El resto ya viene en el HTML de cada idioma. */
function paintTexts() {
  for (const el of $$('[data-status][data-i18n], [data-link] [data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const a of $$('#rail a')) a.textContent = t('rail_' + a.dataset.ch);
  for (const [id, tag] of tags) { $('b', tag.el).textContent = t('a_' + id); $('i', tag.el).textContent = t('a_' + id + '_c'); tag.w = undefined; }
  paintPieces();
}

// ───────────── capítulos ─────────────
const sections = $$('[data-chapter]');
// Qué aspecto tiene el dron en cada capítulo (papel, malla, rayos X, térmico…) lo decide la línea: ver sight.js.
const BASE = { az: 2.27, el: 0.34, dist: 0.98, sx: 0, sy: 0.07, explode: 0, flight: 0, grid: 0.55, sway: 0.1, spin: 1, labels: 0, o: 1, fov: 28, aim: 0, gz: 0 };
const KEYS = {
  hero: {},
  pipeline: { az: 2.05, el: 0.52, dist: 0.92, sx: 0.2, sy: 0, sway: 0.12, grid: 0.7 },
  explode: {}, // componentes: la vista la pone cada pieza (partsKey)
  xray: { az: 0.35, el: 0.22, dist: 0.86, sx: 0.2, sy: 0, sway: 0.16, grid: 0.3 },
  thermal: { az: -0.95, el: 0.78, dist: 0.96, sx: -0.2, sy: 0, sway: 0.1 },
  flight: { az: 2.6, el: 0.2, dist: 1.95, sx: 0.05, sy: -0.27, flight: 1, grid: 1, sway: 0.05 },
  connect: { az: 1.3, el: 0.3, dist: 1.7, sx: 0, sy: -0.04, o: 0, sway: 0.1 },
  gazebo: { az: 1.3, el: 0.3, dist: 1.7, gz: 1, o: 1, grid: 0, sway: 0, spin: 0 }, // con gz = 1 la cámara y el dron los pone gazebo.js
  apps: { az: 0.9, el: 0.3, dist: 1.7, sx: 0, sy: -0.08, o: 0, sway: 0.1 },
  evidence: { az: 0.4, el: 0.3, dist: 1.7, sx: 0, sy: 0, o: 0 },
  engineering: { az: 0.4, el: 0.3, dist: 1.7, sx: 0, sy: 0, o: 0 },
  docs: { az: 0.2, el: 0.3, dist: 1.2, sx: 0, sy: 0, o: 0 },
  outro: { az: 0.7, el: 0.95, dist: 0.95, sx: 0, sy: 0, o: 1, sway: 0.2 },
};
const MOBILE = { // el dron sube y el texto queda abajo
  hero: { sy: 0.08, dist: 1.02 },
  pipeline: { sy: -0.2 }, xray: { sy: -0.2 },
  thermal: { sy: -0.2 }, flight: { sy: -0.26, dist: 1.3 }, apps: { sy: -0.2 }, outro: { sy: -0.06, dist: 1.05 },
};
const LOW = { hero: { sy: 0.06, dist: 1.0 }, pipeline: { sx: 0.24, dist: 1.0 }, xray: { sx: 0.24, dist: 1.0 }, thermal: { sx: -0.24 }, flight: { sx: 0.28, sy: 0 } }; // móvil tumbado
const DOCK_CHAPTERS = new Set(['pipeline', 'xray', 'thermal']); // en componentes el pie de pantalla es de la pieza
const MODES = {
  solid: { look: 'solid', explode: 0, labels: 0 },
  wire: { look: 'wire', explode: 0, labels: 0 },
  xray: { look: 'xray', explode: 0, labels: 0 },
  thermal: { look: 'thermal', explode: 0, labels: 0 },
  explode: { look: 'solid', explode: 1, labels: 1, spin: 0 },
};
// Intro: el dron llega desarmado y se ensambla. Lanzamiento: la cámara entra en el dron antes de abrir la app.
const INTRO_FROM = { az: 0.8, el: 0.95, dist: 2.3, sx: 0, sy: 0.06, explode: 1, sway: 0, spin: 0, grid: 0 };
// Vista con la que arranca la web app, copiada de su código para que el fundido sea exacto. Si cambia allí, cambiar aquí:
//   src/web/scene/director.ts  DEFAULT_DIR (1.1, 0.6, 1.3), la cámara mira al origen del dron
//   src/web/App.tsx            fov 45
//   src/shared/camera.ts       defaultView(): la distancia que encuadra el modelo (CAM.DEFAULT_VIEW_*)
const APP_CAMERA = { dir: [1.1, 0.6, 1.3], fov: 45, padding: 1.85, dominant: 2.8, minRatio: 0.18 };
const LAUNCH_BASE = { sx: 0, sy: 0, explode: 0, flight: 0, labels: 0, sway: 0, spin: 0, grid: 0.35, o: 1, aim: 1 };
/** El estado de la escena que reproduce esa vista: mismo ángulo, mismo campo de visión, misma distancia y mismo punto de mira. */
function launchPose() {
  const c = APP_CAMERA;
  const aspect = innerWidth / innerHeight;
  const halfV = (c.fov / 2) * (Math.PI / 180), halfH = Math.atan(Math.tan(halfV) * aspect);
  const [sx, sy, sz] = twin?.sizeM ?? [0.6, 0.25, 0.6];
  const ex = sx / 2, ey = sy / 2, ez = sz / 2;
  const framing = Math.max((Math.max(ey / Math.tan(halfV), ex / Math.tan(halfH)) + ez) * c.padding, Math.max(ex, ey, ez) * c.dominant);
  const metres = Math.max(framing, clamp(Math.max(sx, sy, sz) * c.minRatio, 0.05, 2) + 0.5);
  const fit = 1 / Math.sin(Math.min(halfV, halfH));
  const [x, y, z] = c.dir;
  // La app gira el modelo −90° sobre el eje vertical (src/shared/frames.ts: NED_TO_THREE · MODEL_TO_FRD); aquí el modelo no gira,
  // así que es la cámara la que suma esos 90°.
  return { ...LAUNCH_BASE, az: Math.atan2(x, z) + Math.PI / 2, el: Math.asin(y / Math.hypot(x, y, z)), fov: c.fov, dist: metres / (twin?.radiusM ?? 0.4) / fit };
}

let twin = null;
let active = 0;
let override = null, overrideAt = -1;
let flightOn = false;
let introT = 1;     // 0 → dron desarmado; 1 → estado normal
let launching = false;
let sight = null;   // «la línea» (sight.js); se crea en el arranque
const light = () => root.dataset.theme === 'light';
addEventListener('twinsight:theme', () => { twin?.setLight(light()); gazebo?.setLight(light()); schedule(); });
const stage = $('#stage');
const dock = $('#dock');
const nav = $('#nav');
const progress = $('#progress');

// Componentes: desde dónde se mira cada pieza. az (rad; si falta, desde el lado en el que está la pieza) · el (altura) ·
// w (ancho del dron, como fracción del hueco entre flechas; las piezas pequeñas, algo más cerca) · x (despiece, 0…1) ·
// through = la pieza va por dentro: se dibuja encima para que se vea sin desarmar el dron.
// La distancia y el centrado los calcula la escena (twin.frame) para que el dron se vea igual de grande en todas.
const PART_W = 0.64;
const PART_VIEW = {
  fc: { el: 0.55, w: 0.675 },
  gps: { el: 0.42, w: 0.675 },
  radio: { el: 0.45, w: 0.675 },
  motor: { az: 0.8, el: 0.45 },
  prop: { az: 0.25, el: 0.7 },
  battery: { az: 1.25, el: 0.08, x: 0.2 },
  pm: { el: 0.6, w: 0.675, x: 0.12, through: true },
  plate: { az: 0.6, el: 0.65 },
  bottom: { az: 0.9, el: 0.5, x: 0.12, through: true },
  arm: { az: 0.75, el: 0.6 },
  gear: { az: 1.35, el: 0.12 },
  rails: { az: 1.9, el: 0, x: 0.2 },
  fasteners: { az: 0.6, el: 0.45, through: true },
};
const partsSec = $('#piezas'), partsPin = $('.parts__pin'), partsHead = $('.parts__head'), partsInfo = $('#pzInfo');
const pz = { data: null, i: 0, id: null, hover: null, az: 0.7, exploded: false, root: $('#pieza'), card: $('#pcard'), sheet: $('#pzSheetBody'), marks: $('#piezaMarks'), applied: '' };

/** Pantalla baja y apaisada (móvil tumbado): texto a un lado y dron al otro, como en escritorio. Misma condición en landing.css. */
const isLow = () => innerHeight <= 500 && innerWidth > innerHeight;
const WIDE_HERO = { sy: 0.12, dist: 1.06 }; // portátil apaisado (1366×680…): el nombre ocupa más alto y el dron pisaba los rótulos
/** Cámara de componentes: el dron llena el hueco libre y gira hacia la pieza elegida. */
const framed = new Map(); // el encuadre se calcula una vez por pieza y maquetación, no en cada cuadro de scroll
function partsKey() {
  const v = PART_VIEW[pz.id] ?? {};
  const el = v.el ?? 0.42, x = pz.exploded ? 0.68 : v.x ?? 0;
  const { left, right, top, bottom, avoid, fill } = layout.parts;
  const box = { left, right, top, bottom, avoid, width: (right - left) * (fill ? 1 : v.w ?? PART_W) };
  let fit = null;
  if (twin && box.width > 0 && bottom > top) {
    const key = [pz.id, pz.exploded, pz.az.toFixed(2), innerWidth, innerHeight, JSON.stringify(box)].join('|');
    fit = framed.get(key) ?? twin.frame({ az: pz.az, el, explode: x, fov: BASE.fov }, box);
    if (fit) framed.set(key, fit);
  }
  return { az: pz.az, el, dist: fit?.dist ?? 1.2, explode: x, sx: fit?.sx ?? 0, sy: fit?.sy ?? 0, sway: 0, spin: 0, grid: 0, labels: 0 };
}
function keyFor(name, mobile) {
  if (name === 'explode') return { ...BASE, ...partsKey() };
  if (name === 'hero' && !mobile && !isLow() && innerWidth / innerHeight > 1.75) return { ...BASE, ...WIDE_HERO };
  return { ...BASE, ...KEYS[name], ...(mobile ? { sx: 0, ...MOBILE[name] } : isLow() ? LOW[name] : null) };
}

// Posición de cada sección: se mide solo cuando cambia la maquetación (idioma, fuentes, ficha abierta, tamaño), nunca al bajar.
const layout = { tops: sections.map(() => 0), max: 0, cols: [], gz: [0, 0], parts: { left: 0, right: 0, top: 0, bottom: 0, avoid: [], fill: false } };
/** Hueco para el dron en componentes (coordenadas de la sección fija): entre la barra y el contador, sin pisar textos ni flechas. */
function measureParts() {
  const pin = partsPin.getBoundingClientRect(), vw = root.clientWidth, low = isLow(), mobile = vw <= 860 && !low;
  const rect = (el, pad = 10) => {
    const r = el.getBoundingClientRect();
    return r.width && r.height ? [Math.round(r.left - pin.left - pad), Math.round(r.top - pin.top - pad), Math.round(r.right - pin.left + pad), Math.round(r.bottom - pin.top + pad)] : null;
  };
  const top = mobile ? Math.round(partsHead.offsetTop + partsHead.offsetHeight) + 4 : nav.offsetHeight + 10; // en ancho, el dron sube entre los dos textos
  const bottom = low ? pin.height - 8 : pz.root.hidden ? pin.height - 40 : Math.round(partsInfo.offsetTop) - 8;
  // en el móvil las flechas van a los lados del contador; en pantalla grande, a media altura del dron
  const counter = $('.pcard__n', pz.card);
  partsPin.style.setProperty('--mid', Math.round(mobile && counter ? counter.getBoundingClientRect().top - pin.top + counter.offsetHeight / 2 : (top + bottom) / 2) + 'px');
  const avoid = $$('.parts__title, .parts__lead, .parts__count, .parts__explode', partsHead).map((el) => rect(el)).filter(Boolean);
  let left = 6, right = vw - 6;
  if (!mobile && !pz.root.hidden) {
    left = Math.round($('#pzPrev').getBoundingClientRect().right - pin.left) + 12;
    right = Math.round($('#pzNext').getBoundingClientRect().left - pin.left) - 12;
  }
  layout.parts = { left, right, top, bottom, avoid, fill: mobile || low };
}
function measureLayout() {
  const y = scrollY;
  layout.tops = sections.map((sec) => sec.getBoundingClientRect().top + y);
  layout.max = root.scrollHeight - innerHeight;
  layout.cols = sections.map((sec) => $('.chapter__text', sec)?.getBoundingClientRect() ?? null); // columnas de texto: los rótulos no entran
  measureParts();
  layout.gz = [$('#gazebo').getBoundingClientRect().top + y, $('#gzFrame').getBoundingClientRect().bottom + y];
}
measureLayout();
new ResizeObserver(() => { measureLayout(); schedule(); }).observe($('main'));
new ResizeObserver(() => { measureParts(); schedule(); }).observe(partsInfo); // cambia al abrir la ficha

function compute() {
  const vh = innerHeight, y = scrollY;
  const max = layout.max;
  const mobile = innerWidth <= 860 && !isLow();
  const s = keyFor('hero', mobile);
  let p = 0;
  let current = 0, outro = 0;
  sections.forEach((sec, i) => {
    if (i === 0) return;
    const top = layout.tops[i] - y;
    const k = ease(clamp((vh * 0.92 - top) / (vh * 0.66)));
    if (k <= 0) return;
    const key = keyFor(sec.dataset.chapter, mobile);
    for (const name in s) s[name] = lerp(s[name], key[name], k);
    const ch = sec.dataset.chapter;
    p = lerp(p, AT[ch] ?? LAST, k);
    if (ch === 'outro') { outro = k; s.sy += Math.min(0, top) / vh * k; } // el dron sube con el cierre: «Tu turno.» no se queda encima de él
    if (top < vh * 0.55) current = i;
  });
  // mientras la ventana de Gazebo se vea, está entera: las secciones vecinas son opacas y ya la tapan al entrar y al salir
  if (layout.gz[0] < y + vh && layout.gz[1] > y + nav.offsetHeight) { s.gz = 1; s.o = 1; }
  if (current !== active) {
    active = current;
    for (const a of $$('#rail a')) a.classList.toggle('is-active', +a.dataset.i === active);
    root.dataset.section = active ? sections[active].id : ''; // el enlace de idioma la conserva (arranque.js)
    for (const a of $$('.nav__links a')) a.classList.toggle('is-active', a.getAttribute('href') === '#' + navTarget(active));
  }
  if (override && overrideAt !== active) override = null;
  const chapter = sections[active].dataset.chapter;
  const { look, ...pose } = MODES[override] ?? {};
  Object.assign(s, pose);
  if (introT < 1) { const k = 1 - Math.pow(1 - introT, 3); for (const name in INTRO_FROM) s[name] = lerp(INTRO_FROM[name], s[name], k); }
  if (launching) Object.assign(s, launchPose());
  const box = partsSec.getBoundingClientRect(); // el texto de componentes es tinta: sale con el papel entero y la sección ya en su sitio
  partsSec.classList.toggle('is-lit', p > 2.95 && p < 3.05 && box.top < vh * 0.08 && box.bottom > vh * 0.92);
  sight?.goTo(p); sight?.outro(outro); sight?.force(launching ? (light() && portal.kind === 'legacy' ? 'app' : 'solid') : look); // la app abre en el mismo tema; el visor de Unity es oscuro y, en claro, la línea trae antes la hoja oscura

  rail.classList.toggle('is-off', chapter === 'explode'); // sus enlaces tapaban la flecha «siguiente»
  dock.classList.toggle('is-on', DOCK_CHAPTERS.has(chapter) && !!twin && !launching);
  const shown = look ?? lookAt(p);
  const mode = s.explode > 0.5 ? 'explode' : shown === 'paper' ? 'solid' : shown;
  for (const b of $$('button', dock)) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));

  stage.style.setProperty('--stage-o', s.o.toFixed(3));
  flightOn = s.flight > 0.02;
  if (twin) {
    const seen = s.o > 0.01 && !portal.covered;
    twin.setState(s); twin.setVisible(seen);
    if (!seen) placeTags(null, 0); // sin dron el bucle se detiene: sin esto los rótulos se quedaban pegados al saltar de capítulo
  }
  applySelection();

  progress.style.transform = `scaleX(${max > 0 ? clamp(y / max) : 0})`;
  nav.classList.toggle('is-stuck', y > 24);
}

const NAV_ORDER = ['producto', 'telemetria', 'gazebo', 'apps', 'evidencia', 'docs', 'contacto'];
function navTarget(index) {
  let id = '';
  for (let i = 0; i <= index; i++) if (NAV_ORDER.includes(sections[i].id)) id = sections[i].id;
  return id;
}

let ticking = false;
function schedule() { if (!ticking) { ticking = true; requestAnimationFrame(() => { ticking = false; compute(); }); } }

// ───────────── índice lateral y rótulos ─────────────
const rail = $('#rail');
sections.forEach((sec, i) => {
  if (!sec.id) sec.id = 'ch-' + sec.dataset.chapter;
  const a = document.createElement('a');
  a.href = '#' + sec.id; a.dataset.i = i; a.dataset.ch = sec.dataset.chapter; a.tabIndex = -1;
  rail.append(a);
});

const labelLayer = $('#labels');
const SVG = 'http://www.w3.org/2000/svg';
const labelSvg = document.createElementNS(SVG, 'svg');
labelLayer.append(labelSvg);
const tags = new Map();
const MOBILE_TAGS = new Set(['fc', 'motor', 'battery', 'gps']);
for (const id of ['fc', 'gps', 'motor', 'prop', 'battery', 'pm', 'radio', 'plate']) {
  const el = document.createElement('div');
  el.className = 'tag'; el.dataset.id = id;
  el.innerHTML = '<b></b><i></i>';
  const line = document.createElementNS(SVG, 'line'), dot = document.createElementNS(SVG, 'circle');
  dot.setAttribute('r', 3);
  labelSvg.append(line, dot);
  labelLayer.append(el);
  tags.set(id, { el, line, dot });
}
labelLayer.style.opacity = 0;
// Rótulos tipo plano técnico: caja desplazada hacia fuera, línea guía hasta la pieza y sin solapes.
function placeTags(list, alpha) {
  const o = list ? clamp((alpha - 0.5) / 0.5) : 0;
  labelLayer.style.opacity = o.toFixed(2);
  if (!list || o === 0) return;
  const mobile = innerWidth <= 860;
  const col = layout.cols[active];
  const gap = mobile ? 20 : 54, pitch = mobile || innerHeight <= 760 ? 36 : 52; // en pantallas bajas el rótulo va en una línea (landing.css)
  const shown = [];
  for (const a of list) {
    const tag = tags.get(a.id);
    if (!tag) continue;
    const off = a.hidden || a.x < 12 || a.x > innerWidth - 12 || a.y < 76 || a.y > innerHeight - 60 || (mobile && !MOBILE_TAGS.has(a.id));
    tag.el.style.visibility = tag.line.style.visibility = tag.dot.style.visibility = off ? 'hidden' : 'visible';
    if (!off) shown.push({ a, tag });
  }
  if (!shown.length) return;
  const maxX = !mobile && col && col.left > innerWidth * 0.45 ? col.left - 28 : innerWidth - 8, // los rótulos no entran en la columna de texto
    minX = !mobile && col && col.right < innerWidth * 0.55 ? col.right + 28 : 8,
    maxY = innerHeight - (mobile ? 48 : 104);
  const cx = shown.reduce((n, s) => n + s.a.x, 0) / shown.length;
  for (const s of shown) s.side = s.a.x < cx ? -1 : 1;
  const xs = shown.map((s) => s.a.x), edge = { '-1': Math.min(...xs) - gap, 1: Math.max(...xs) + gap }; // columnas de rótulos, fuera del dron
  if (!mobile) { // reparto parejo: si un lado se llena, sus piezas más centradas pasan al otro
    const count = (side) => shown.filter((s) => s.side === side).sort((p, q) => (p.a.x - q.a.x) * side);
    for (const side of [-1, 1]) while (count(side).length > count(-side).length + 1) { const s = count(side)[0]; s.side = -side; s.column = true; }
  }
  for (const side of [-1, 1]) {
    const group = shown.filter((s) => s.side === side).sort((p, q) => p.a.y - q.a.y);
    let prev = -Infinity;
    for (const g of group) prev = g.y = Math.max(g.a.y - 14, prev + pitch, 90);
    let next = maxY; // si se pasan por abajo, se recolocan hacia arriba guardando la separación
    for (const g of [...group].reverse()) { g.y = Math.min(g.y, next); next = g.y - pitch; }
    for (const { a, tag, y, column } of group) {
      const w = (tag.w ??= tag.el.offsetWidth);
      let x = mobile || (side < 0 && !column) ? a.x + side * gap : edge[side];
      x = side < 0 ? Math.max(x, w + minX) : Math.min(x, maxX - w); // la caja no se sale de la pantalla
      tag.el.classList.toggle('tag--flip', side < 0);
      tag.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(${side < 0 ? '-100%' : '0'}, -50%)`;
      tag.line.setAttribute('x1', a.x.toFixed(1)); tag.line.setAttribute('y1', a.y.toFixed(1));
      tag.line.setAttribute('x2', x.toFixed(1)); tag.line.setAttribute('y2', y.toFixed(1));
      tag.dot.setAttribute('cx', a.x.toFixed(1)); tag.dot.setAttribute('cy', a.y.toFixed(1));
    }
  }
}

// ───────────── componentes: una pieza cada vez ─────────────
// Flechas, teclado ← →, deslizar, marcas o un toque en el modelo. La escena resalta la pieza, atenúa el resto y gira hacia ella.
// Los datos salen de landing/data/parts.json, generado de las fichas técnicas del proyecto (desarrollo/landing/build-parts.mjs).
// Lo que la ficha no trae no se muestra.
const partsReq = fetch(BASE_URL + 'landing/data/parts.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
const loc = (o) => (o ? o[lang] ?? o.es : '');
function make(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}
const inParts = () => sections[active]?.dataset.chapter === 'explode';
function initPieces(data) {
  if (!data?.groups?.length || !pz.root) return;
  pz.data = data;
  pz.id = data.groups[0].id;
  data.groups.forEach((g, i) => {
    const b = make('button', 'mark');
    b.type = 'button'; b.dataset.id = g.id;
    b.addEventListener('click', () => selectPart(i));
    b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hoverPart(g.id); });
    b.addEventListener('pointerleave', () => hoverPart(null));
    pz.marks.append(b);
  });
  pz.root.hidden = false;
  aimAt(pz.id);
  paintPieces();
  measureParts();
  applySelection();
  schedule();
  document.fonts?.ready.then(() => { measureParts(); schedule(); });
}
function paintPieces() {
  if (!pz.data) return;
  const list = pz.data.groups, g = list[pz.i];
  [...pz.marks.children].forEach((b, i) => {
    b.setAttribute('aria-label', loc(list[i].short)); b.title = loc(list[i].short);
    b.setAttribute('aria-current', String(i === pz.i)); b.tabIndex = i === pz.i ? 0 : -1;
  });
  // como mucho tres datos en una línea; lo demás, en la ficha
  const facts = [
    loc(g.cat),
    g.dims ? loc(g.dims) : g.qty != null ? fmt(g.qty, 0) + ' ' + t('pzUnits') : null,
    g.massG != null ? fmt(g.massG, 0) + ' g (' + t('pzEst') + ')' : g.sizes?.join(', '),
  ].filter(Boolean);
  const line = make('p', 'pcard__facts');
  line.append(...facts.map((f) => make('span', '', f)));
  pz.card.replaceChildren(make('p', 'pcard__n', (pz.i + 1) + ' / ' + list.length), make('h3', 'pcard__name', loc(g.name)), make('p', 'pcard__role', loc(g.role)), line);

  const rows = make('dl', 'ficha__rows');
  const row = (label, value, note) => {
    const d = make('div'), dd = make('dd', '', value);
    if (note) dd.append(' ', make('small', '', '(' + note + ')'));
    d.append(make('dt', '', label), dd);
    rows.append(d);
  };
  if (g.material) row(t('pzMaterial'), loc(g.material));
  if (g.dims) row(t('pzDims'), loc(g.dims));
  if (g.massG != null) row(t('pzMass'), fmt(g.massG, 0) + ' g', t('pzMassNote'));
  if (g.qty != null) row(t('pzQty'), fmt(g.qty, 0));
  if (g.sizes?.length) row(t('pzSizes'), g.sizes.join(', '));
  pz.sheet.replaceChildren(rows);
  if (g.massG != null) pz.sheet.append(make('p', 'ficha__src', t('pzSrc')));
  $('#pzFicha').hidden = !rows.children.length;
}
/** La cámara da la vuelta por el camino corto hasta el lado de la pieza. */
function aimAt(id) {
  let to = PART_VIEW[id]?.az;
  if (to === undefined) {
    const c = twin?.groupCenter(id);
    to = c && Math.hypot(c[0], c[2]) > 0.08 ? Math.atan2(c[0], c[2]) + 0.55 : 0.7;
  }
  pz.az += Math.atan2(Math.sin(to - pz.az), Math.cos(to - pz.az));
}
function selectPart(i) {
  if (!pz.data) return;
  const n = pz.data.groups.length;
  pz.i = ((i % n) + n) % n;
  pz.id = pz.data.groups[pz.i].id;
  aimAt(pz.id);
  paintPieces();
  applySelection();
  measureParts();
  compute();
  if (reduced) twin?.snap(); // sin movimiento: la vista salta a la pieza
}
function hoverPart(id) {
  if (id === pz.hover) return;
  pz.hover = id;
  twin?.hover(id);
}
// La escena solo resalta la pieza mientras el capítulo de componentes está en pantalla.
function applySelection() {
  const on = !!twin && inParts();
  const key = (on ? pz.id ?? '' : '·') + '|' + (twin ? 1 : 0);
  if (key === pz.applied) return;
  pz.applied = key;
  twin?.select(on ? pz.id : null, on && !!PART_VIEW[pz.id]?.through);
}

$('#pzPrev').addEventListener('click', () => selectPart(pz.i - 1));
$('#pzNext').addEventListener('click', () => selectPart(pz.i + 1));
$('#pzExplode').addEventListener('click', (e) => {
  pz.exploded = !pz.exploded;
  e.currentTarget.setAttribute('aria-pressed', String(pz.exploded));
  compute();
  if (reduced) twin?.snap();
});
addEventListener('keydown', (e) => {
  if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  if (!pz.data || portal.open || !inParts() || e.target.closest?.('input, textarea, select, video, .nav, .dock, [role="slider"]')) return;
  e.preventDefault();
  const onMark = e.target.classList?.contains('mark');
  selectPart(pz.i + (e.key === 'ArrowRight' ? 1 : -1));
  if (onMark) pz.marks.children[pz.i].focus({ preventScroll: true });
});
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !portal.open) $('#pzFicha').open = false; });
{ // deslizar con el dedo: en horizontal cambia de pieza; en vertical la página se desplaza como siempre
  let from = null;
  partsSec.addEventListener('pointerdown', (e) => { from = e.pointerType === 'mouse' ? null : [e.clientX, e.clientY]; });
  partsSec.addEventListener('pointercancel', () => { from = null; });
  partsSec.addEventListener('pointerup', (e) => {
    if (!from) return;
    const dx = e.clientX - from[0], dy = e.clientY - from[1];
    from = null;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) selectPart(pz.i + (dx < 0 ? 1 : -1));
  });
}

// ───────────── telemetría reproducida ─────────────
const hud = {
  alt: $('#hAlt'), spd: $('#hSpd'), roll: $('#hRoll'), pitch: $('#hPitch'), bat: $('#hBat'), bar: $('#hBatBar'), t: $('#hudT'),
  motors: $$('.motors__x i'), path: $('#hudPath'), done: $('#hudDone'), dot: $('#hudDot'),
};
let flight = null, flightIdx = 0, flightReq = false, hudClock = 0, track = null, flightPaused = reduced, flightPainted = false;
async function loadFlight() {
  if (flightReq) return;
  flightReq = true;
  try {
    flight = await (await fetch(BASE_URL + 'landing/data/flight.json')).json();
    // trayectoria vista desde arriba (norte arriba, este a la derecha), encajada en el recuadro del HUD
    const f = flight.frames;
    const n = f.map((r) => r[3]), e = f.map((r) => r[4]);
    const minN = Math.min(...n), maxN = Math.max(...n), minE = Math.min(...e), maxE = Math.max(...e);
    const scale = 80 / Math.max(maxN - minN, maxE - minE, 1);
    const ox = 50 - ((minE + maxE) / 2) * scale, oy = 50 + ((minN + maxN) / 2) * scale;
    track = f.map((r) => [(ox + r[4] * scale).toFixed(1), (oy - r[3] * scale).toFixed(1)]);
    hud.path.setAttribute('d', 'M' + track.map((p) => p.join(' ')).join('L'));
    twin?.setFlight(flight.frames);
  } catch { flightReq = false; }
}
function paintHud() {
  if (!flight) return;
  const i = Math.floor(flightIdx) % flight.frames.length;
  const f = flight.frames[i];
  hud.alt.textContent = fmt(f[5], 1);
  hud.spd.textContent = fmt(f[6], 1);
  hud.roll.textContent = fmt(f[0], 1);
  hud.pitch.textContent = fmt(f[1], 1);
  hud.bat.textContent = fmt(f[7], 2);
  hud.bar.style.width = (clamp(f[8]) * 100).toFixed(1) + '%';
  const secs = Math.floor(flight.start_s + flightIdx / flight.rate_hz);
  hud.t.textContent = 'T+' + String(Math.floor(secs / 60)).padStart(2, '0') + ':' + String(secs % 60).padStart(2, '0');
  for (const m of hud.motors) m.style.setProperty('--u', clamp(f[9 + +m.dataset.m]).toFixed(3));
  if (track) {
    hud.done.setAttribute('d', 'M' + track.slice(0, i + 1).map((p) => p.join(' ')).join('L'));
    hud.dot.setAttribute('cx', track[i][0]); hud.dot.setAttribute('cy', track[i][1]);
  }
}
let lastTick = performance.now();
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.1, (now - lastTick) / 1000);
  lastTick = now;
  if (!document.hidden) sight.update(dt); // va antes que el cuadro 3D: la línea y las franjas coinciden
  if (!flight || !flightOn || document.hidden || portal.open) return;
  if (flightPaused && flightPainted) return; // en pausa se queda en la última lectura
  if (!flightPaused) flightIdx = (flightIdx + dt * flight.rate_hz) % flight.frames.length;
  twin?.setFlightIndex(flightIdx);
  hudClock += dt;
  if (hudClock > 0.1) { hudClock = 0; paintHud(); flightPainted = true; }
}
// con «reducir movimiento» el vuelo empieza en pausa y arranca solo si alguien lo pide
$('#hudPausa')?.setAttribute('aria-pressed', String(flightPaused));
$('#hudPausa')?.addEventListener('click', (e) => { flightPaused = !flightPaused; flightPainted = false; e.currentTarget.setAttribute('aria-pressed', String(flightPaused)); });

// ───────────── entradas y contadores ─────────────
function setupReveals() {
  for (const title of $$('.title')) $$('.ln > span', title).forEach((s, i) => s.style.setProperty('--l', i));
  for (const parent of new Set($$('[data-reveal]').map((e) => e.parentElement))) {
    [...parent.children].filter((c) => c.hasAttribute('data-reveal')).forEach((c, i) => c.style.setProperty('--i', i));
  }
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('is-in');
      for (const n of $$('[data-count]', e.target).concat(e.target.matches('[data-count]') ? [e.target] : [])) countUp(n);
      io.unobserve(e.target);
    }
  }, { rootMargin: '0px 0px -12% 0px', threshold: 0.08 });
  for (const el of $$('[data-reveal], .title')) {
    if (!el.closest('.hero')) io.observe(el); // la portada se ve desde el principio (landing.css)
  }
}
function countUp(el) {
  if (reduced || el.dataset.counting) return;
  const end = +el.dataset.num, dec = +el.dataset.dec || 0, start = performance.now(), dur = 1500;
  el.dataset.counting = '1';
  const step = (now) => {
    const k = clamp((now - start) / dur);
    el.textContent = fmt(end * (1 - Math.pow(1 - k, 4)), dec);
    if (k < 1) requestAnimationFrame(step); else delete el.dataset.counting;
  };
  requestAnimationFrame(step);
}

// ───────────── intro ─────────────
let loadShown = 0, loadReal = 0, loading = true;
function introProgress() {
  if (!loading) return;
  // avanza con la descarga real y, si el servidor no informa del tamaño, con un avance suave que no llega al final
  loadShown = Math.max(loadShown + (0.9 - loadShown) * 0.012, loadReal * 0.96);
  sight.load(loadShown); // la línea es la barra de progreso
  requestAnimationFrame(introProgress);
}
// La intro no retiene nada: el nombre, la frase, el botón y la barra se ven desde el primer momento y la página se puede recorrer.
// Al terminar la carga (o a los INTRO_MAX ms) la línea se queda en su sitio; cuando el 3D está listo, el dron llega desarmado y se monta.
const INTRO_MAX = 7000;
let introDone = false;
setTimeout(() => endIntro(false), INTRO_MAX);
function endIntro(has3d) {
  if (!introDone) {
    introDone = true;
    loading = false;
    sight.load(1);
    root.classList.remove('is-intro');
    sight.ready();
  }
  if (!has3d || reduced || introT > 0 || scrollY >= 40) { introT = 1; compute(); return; }
  const start = performance.now(), dur = 2200;
  const step = (now) => {
    introT = clamp((now - start) / dur, 0.0001);
    compute();
    if (introT < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ───────────── portal: la app se abre dentro de la página ─────────────
// Sin corte: la landing apaga su interfaz y lleva la cámara a la vista inicial de la app; la app carga debajo, invisible, y cuando
// avisa de que ya dibujó su primer cuadro (postMessage 'twinsight:ready') se funde encima. El dron está en pantalla todo el tiempo.
const portal = { el: $('#portal'), frame: $('#portalFrame'), label: $('#portalLabel'), close: $('#portalClose'), open: false, covered: false, kind: null, opener: null, token: 0 };
let appReady = null; // resuelve la promesa de «la app ya dibujó»
addEventListener('message', (e) => {
  if (e.origin === location.origin && e.source === portal.frame.contentWindow && e.data?.type === 'twinsight:ready') appReady?.();
});
// con la app abierta, el teclado y el lector de pantalla no entran en la landing que queda detrás
function setBehindInert(on) { for (const el of [$('main'), $('.foot'), nav, dock]) if (el) el.inert = on; }
async function openPortal(kind, push = true) {
  if (portal.open || !LINKS[kind]) return;
  const token = ++portal.token;
  portal.open = true; portal.kind = kind; portal.opener = document.activeElement;
  portal.label.textContent = t(kind === 'app' ? 'portalApp' : 'portalLegacy');
  if (kind === 'app') { store.set('twinsight.lang', lang); store.set('partSheetLang', lang); } // «partSheetLang» es la clave de idioma de la app: abre en el mismo idioma
  // Los avisos se escuchan antes de poner la dirección: la app puede terminar de cargar durante la transición.
  const drawn = new Promise((r) => { appReady = r; });
  const loaded = new Promise((r) => portal.frame.addEventListener('load', r, { once: true }));
  portal.el.hidden = false;
  portal.el.classList.remove('is-ready', 'is-closing', 'is-slow');
  portal.el.dataset.kind = root.dataset.portal = kind;
  portal.frame.src = LINKS[kind] + (kind === 'app' ? twinsightTheme.pass() : ''); // la app lee la misma elección guardada; pass() solo añade ?theme= si no la encontraría
  if (push) history.pushState({ portal: kind }, '', '#' + kind);
  launching = true;
  root.classList.add('is-launching', 'is-portal');
  setBehindInert(true);
  compute();
  const slow = setTimeout(() => { if (token === portal.token) portal.el.classList.add('is-slow'); }, 1600);
  // La web app avisa cuando ha dibujado; la versión legacy (Unity) no, así que basta con que cargue su página.
  const ready = kind === 'app' ? Promise.race([drawn, loaded.then(() => wait(6000))]) : loaded.then(() => wait(300));
  await Promise.all([Promise.race([ready, wait(15000)]), wait(reduced ? 0 : 1150)]); // 1150 ms: la cámara ya llegó a la vista de la app
  clearTimeout(slow);
  if (token !== portal.token) return;
  portal.el.classList.add('is-ready');
  await wait(900); // fundido terminado: la app tapa la landing
  if (token !== portal.token) return;
  portal.covered = true;
  twin?.setVisible(false);
  portal.frame.focus();
}
async function closePortal(pop = false) {
  if (!portal.open) return;
  const token = ++portal.token;
  portal.open = false;
  portal.covered = false;
  appReady = null;
  twin?.setVisible(true);
  portal.el.classList.add('is-closing'); // la app se desvanece y deja ver el mismo dron de la landing
  if (!pop && history.state?.portal) history.back();
  else if (!pop) history.replaceState(null, '', location.pathname + location.search);
  await wait(reduced ? 0 : 450);
  if (token !== portal.token) return;
  launching = false;
  root.classList.remove('is-launching', 'is-portal');
  delete root.dataset.portal;
  setBehindInert(false);
  compute();
  portal.opener?.focus?.({ preventScroll: true });
  await wait(200);
  if (token !== portal.token) return;
  // Se cambia el iframe por uno nuevo: libera la GPU de la app y no deja entradas en el historial (navegarlo a about:blank
  // borraba el «Adelante» del navegador y obligaba a pulsar «Atrás» de más).
  const fresh = portal.frame.cloneNode(false);
  fresh.removeAttribute('src');
  portal.frame.replaceWith(fresh);
  portal.frame = fresh;
  portal.el.hidden = true;
  portal.el.classList.remove('is-ready', 'is-closing', 'is-slow');
}
addEventListener('popstate', () => { if (portal.open) closePortal(true); else if (location.hash === '#app' || location.hash === '#legacy') openPortal(location.hash.slice(1), false); });
portal.close.addEventListener('click', () => closePortal());
document.addEventListener('click', (e) => {
  const opener = e.target.closest('[data-open]');
  if (opener) { e.preventDefault(); openPortal(opener.dataset.open); return; }
  if (e.target.closest('[aria-disabled="true"]')) e.preventDefault();
});
addEventListener('keydown', (e) => { if (e.key === 'Escape' && portal.open) closePortal(); });

// ───────────── interacción ─────────────
// menú de secciones en pantallas estrechas
const navMenu = $('#navMenu');
function toggleMenu(on) { nav.classList.toggle('is-open', on); navMenu.setAttribute('aria-expanded', String(on)); }
navMenu.addEventListener('click', () => toggleMenu(!nav.classList.contains('is-open')));
document.addEventListener('click', (e) => { if (nav.classList.contains('is-open') && (e.target.closest('.nav__links a') || !e.target.closest('.nav'))) toggleMenu(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('is-open')) { toggleMenu(false); navMenu.focus(); } });
for (const b of $$('button', dock)) b.addEventListener('click', () => { override = b.dataset.mode; overrideAt = active; compute(); });
addEventListener('scroll', schedule, { passive: true });
addEventListener('resize', () => { measureLayout(); twin?.resize(); for (const tag of tags.values()) tag.w = undefined; schedule(); });
addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  twin?.setPointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
  const card = e.target.closest?.('.app');
  if (card) { const r = card.getBoundingClientRect(); card.style.setProperty('--mx', e.clientX - r.left + 'px'); card.style.setProperty('--my', e.clientY - r.top + 'px'); }
}, { passive: true });

// la línea: en la portada y en el cierre sigue al ratón; con el dedo, arrastrando en horizontal
for (const sec of [$('#top'), $('#contacto')]) {
  let start = null;
  sec.addEventListener('pointerdown', (e) => { start = e.pointerType === 'mouse' ? null : [e.clientX, e.clientY]; });
  sec.addEventListener('pointermove', (e) => {
    if (root.classList.contains('is-intro') || portal.open) return;
    if (e.pointerType !== 'mouse' && !(start && Math.abs(e.clientX - start[0]) > Math.max(12, Math.abs(e.clientY - start[1])))) return;
    sight.setCut(e.clientX / root.clientWidth);
  }, { passive: true });
}

// arrastrar con el ratón sobre zonas vacías gira el modelo
let dragX = null;
addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse' || e.button !== 0 || !twin || portal.open) return;
  if (e.target.closest('a, button, summary, p, h1, h2, h3, li, dl, aside, article, header, footer, .grip, .pieza__info, .parts__head')) return;
  dragX = e.clientX; root.style.cursor = 'grabbing'; e.preventDefault();
});
addEventListener('pointermove', (e) => { if (dragX !== null) { twin.drag((dragX - e.clientX) * 0.006, true); dragX = e.clientX; } });
addEventListener('pointerup', () => { if (dragX !== null) { dragX = null; twin.drag(0, false); root.style.cursor = ''; } });

// Elegir una pieza tocando el modelo: solo en el capítulo de componentes y fuera de textos y botones. El rayo se lanza al soltar
// (un toque, sin arrastre) y, con el ratón, como máximo cada 90 ms para la vista previa; nunca por cuadro.
const INERT = 'a, button, summary, p, h1, h2, h3, li, dl, aside, article, header, footer, .grip, .pieza__info, .parts__head, .flow, .dock';
const canPick = (e) => !!twin?.canSelect && !!pz.data && !portal.open && inParts() && !e.target.closest?.(INERT);
const tap = { id: -1, x: 0, y: 0, t: 0 };
addEventListener('pointerdown', (e) => {
  tap.id = canPick(e) && (e.pointerType !== 'mouse' || e.button === 0) ? e.pointerId : -1;
  tap.x = e.clientX; tap.y = e.clientY; tap.t = performance.now();
});
addEventListener('pointerup', (e) => {
  if (e.pointerId !== tap.id) return;
  tap.id = -1;
  if (Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 8 || performance.now() - tap.t > 700) return;
  const g = twin.pick(e.clientX, e.clientY);
  const i = g ? pz.data.groups.findIndex((x) => x.id === g) : -1;
  if (i >= 0 && i !== pz.i) selectPart(i);
});
addEventListener('pointercancel', () => { tap.id = -1; });
let hoverAt = 0;
addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || dragX !== null || e.target.closest?.('.pieza__info')) return;
  const now = performance.now();
  if (now - hoverAt < 90) return;
  hoverAt = now;
  const id = canPick(e) ? twin.pick(e.clientX, e.clientY) : null;
  hoverPart(id);
  root.style.cursor = id ? 'pointer' : '';
}, { passive: true });

// ───────────── sección Gazebo: vídeo grabado + gemelo que sale de la pantalla (gazebo.js, constantes en gazebo-config.js) ─────────────
let gazebo = null;
const gzSection = $('#gazebo');
if (gzSection) {
  import('./gazebo.js').then(({ createGazebo }) => {
    gazebo = createGazebo({ section: gzSection, video: $('#gzVideo'), frame: $('#gzFrame'), fail: $('#gzFail'), reduced, light: light() });
    if (twin) gazebo.attach(twin);
    if (new URLSearchParams(location.search).has('gzdebug')) window.twinsightGazebo = gazebo; // para afinar el efecto desde la consola
  }).catch((err) => console.warn('TwinSight: sin sección Gazebo', err));
}
const demo = $('#demoVideo');
if (demo) import('./video.js').then(({ createDemoVideo }) => createDemoVideo(demo, { reduced })).catch((err) => console.warn('TwinSight: sin vídeo', err));
// ⓘ: el texto largo aparece al pasar el cursor o con el foco; en táctil, al tocar. Escape o un toque fuera lo cierran.
document.addEventListener('click', (e) => {
  const btn = e.target.closest?.('.tip__btn');
  for (const b of $$('.tip__btn[aria-expanded="true"]')) if (b !== btn) b.setAttribute('aria-expanded', 'false');
  if (btn) btn.setAttribute('aria-expanded', String(btn.getAttribute('aria-expanded') !== 'true'));
});
addEventListener('keydown', (e) => { if (e.key === 'Escape') for (const b of $$('.tip__btn[aria-expanded="true"]')) b.setAttribute('aria-expanded', 'false'); });

// ───────────── arranque ─────────────
applyLinks();
paintTexts();
setupReveals();
partsReq.then(initPieces);
let segments = [{ x0: 0, x1: 1, look: 'solid' }];
sight = createSight({ reduced, grips: $$('.grip'), onSegments: (list) => { segments = list; twin?.setSegments(list); } });
introT = reduced || scrollY >= 40 ? 1 : 0;
compute();
if (scrollY >= 40) sight.jump();
requestAnimationFrame(tick);
requestAnimationFrame(introProgress);
if (location.hash === '#app' || location.hash === '#legacy') openPortal(location.hash.slice(1), false);
new IntersectionObserver((entries, io) => { if (entries.some((e) => e.isIntersecting)) { loadFlight(); io.disconnect(); } }, { rootMargin: '150% 0px' }).observe($('#telemetria'));

// Aviso discreto cuando el 3D no puede ir bien en este equipo (sin WebGL o sin aceleración por hardware).
function showGpuNote(key) {
  const hero = $('.hero');
  if (!hero || $('.gpu-note')) return;
  const p = document.createElement('p');
  p.className = 'gpu-note';
  p.setAttribute('role', 'status');
  p.dataset.i18n = key;
  p.textContent = t(key);
  $('.hero__end', hero).prepend(p);
}

function hasWebgl() { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } }

async function boot3d() {
  // primero se pinta la portada: crear el contexto 3D ocupa el hilo principal (de 0,3 a 2 s según el equipo)
  await new Promise((ok) => { setTimeout(ok, 400); requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(ok, 0))); });
  try {
    const { createTwin } = await import('./scene.js');
    const parts = await partsReq; // sin estos datos la escena arranca igual, solo que sin selección de piezas
    twin = await createTwin(stage, {
      groups: parts?.nodes,
      modelUrl: BASE_URL + 'models/holybro-x500.glb', // el mismo archivo que usa la web app: se descarga una sola vez
      reducedMotion: reduced, light: light(),
      onProgress: (p) => { loadReal = clamp(p); },
      onAnchors: placeTags,
    });
    if (flight) twin.setFlight(flight.frames);
    gazebo?.attach(twin);
    aimAt(pz.id);
    compute();
    twin.snap();
    twin.setSegments(segments);
    stage.classList.add('is-ready');
    root.classList.add('has-3d');
    if (twin.software) showGpuNote('gpuSlow');
    endIntro(true);
  } catch (err) {
    console.warn('TwinSight: sin 3D', err);
    root.classList.add('no-3d');
    showGpuNote(hasWebgl() ? 'gpuNet' : 'gpuNone');
    endIntro(false);
  }
}
boot3d();

// A quien navega en otro idioma se le ofrece la versión inglesa; no se redirige (ver arranque.js). Al cerrarlo no vuelve a salir.
const langHint = $('#langHint');
if (langHint && lang === 'es' && !store.get('twinsight.lang') && !(navigator.languages ?? [navigator.language]).some((l) => /^es/i.test(l))) {
  langHint.hidden = false;
  $('button', langHint).addEventListener('click', () => { langHint.hidden = true; store.set('twinsight.lang', 'es'); });
}
