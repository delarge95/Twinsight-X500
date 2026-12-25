// «La línea»: la firma de TwinSight. Una línea vertical separa el dron (papel, macizo) de su gemelo (oscuro, por dentro).
//   · En la portada y en el cierre la mueve el visitante (ratón, dedo o flechas).
//   · Al bajar, cada cambio de modo es la misma línea cruzando la pantalla de derecha a izquierda.
//   · Durante la carga, la línea es la barra de progreso: avanza desde el borde hasta su sitio.
// En tema claro el gemelo también va sobre claro (tinta azul); la única hoja oscura es «app» (#night), la que se cruza al abrir el visor de Unity (la app nueva abre en el mismo tema y no la necesita).
// Aquí solo se calculan las franjas; la escena las pinta (scene.js → setSegments) y el DOM sigue a --cut (borde derecho del papel, en px).
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const width = () => document.documentElement.clientWidth; // sin la barra de desplazamiento: lo mismo que mide el lienzo
const near = (dt, v) => 1 - Math.exp(-dt * v);

/** Aspectos en orden de scroll (con qué colores se pinta cada uno según el tema lo decide scene.js). La portada va de papel a rayos X, y de ahí a la malla del primer capítulo. */
const SEQ = ['paper', 'xray', 'wire', 'paper', 'xray', 'thermal', 'solid']; // la vista explosionada va en papel, como un plano de montaje
export const AT = { hero: 0, pipeline: 2, explode: 3, xray: 4, thermal: 5, flight: 6 }; // los demás capítulos: macizo
export const LAST = SEQ.length - 1;
const MIN = 0.12, MAX = 0.88;
/** Los componentes siguen el tema: sobre papel en claro, sobre el lienzo oscuro en oscuro. */
const seqAt = (i) => (i === AT.explode && document.documentElement.dataset.theme !== 'light' ? 'solid' : SEQ[i]);
/** Aspecto que manda en una posición de la secuencia. */
export const lookAt = (p) => seqAt(clamp(Math.round(p), 0, SEQ.length - 1));

export function createSight({ reduced, grips, onSegments }) {
  const root = document.documentElement;
  const paper = document.querySelector('#paper');
  const night = document.querySelector('#night');
  const lines = [...document.querySelectorAll('.sight')];
  const st = { p: 0, pT: 0, h: 0, hT: 0.5, load: 0, loading: true, outro: 0, over: null, y: 1, touched: false };
  let key = '', cutPx = '';
  // --cut solo se escribe donde se usa: en la raíz obligaba a recalcular los estilos de toda la página en cada cuadro
  const cutters = [...document.querySelectorAll('.nav, .hero, .outro')];

  // textos sobre las dos mitades: cada uno necesita saber dónde empieza (--x) para partir su color justo en la línea
  const duo = [...document.querySelectorAll('.duo')];
  const word = document.querySelector('.wm');
  function measure() {
    const lefts = duo.map((el) => el.getBoundingClientRect().left); // primero se lee todo y luego se escribe: una sola maquetación
    duo.forEach((el, i) => el.style.setProperty('--x', lefts[i].toFixed(1) + 'px'));
    if (st.touched || !word) return;
    // reposo: la línea cae justo entre TWIN y SIGHT (en móvil van en dos renglones: en el centro)
    const [a, b] = [...word.children].map((n) => n.getBoundingClientRect());
    st.hT = b.top > a.top + 4 ? 0.5 : (a.right + b.left) / 2 / width();
  }

  function build() {
    const split = st.outro > 0 || st.p < 1;
    let segs;
    if (split) {
      const x = st.h * (st.outro > 0 ? st.outro : 1 - st.p);
      segs = [{ x0: 0, x1: x, look: 'paper' }, { x0: x, x1: 1, look: 'xray' }];
    } else {
      const i = Math.min(LAST, Math.floor(st.p)), x = 1 - (st.p - i);
      segs = i >= LAST ? [{ x0: 0, x1: 1, look: SEQ[LAST] }] : [{ x0: 0, x1: x, look: seqAt(i) }, { x0: x, x1: 1, look: seqAt(i + 1) }];
    }
    if (st.over) { // modo elegido en la barra (o la app abriéndose): entra desde la derecha por encima de lo que haya
      segs = segs.map((s) => ({ ...s, x1: Math.min(s.x1, st.y) }));
      segs.push({ x0: st.y, x1: 1, look: st.over });
    }
    segs = segs.filter((s) => s.x1 - s.x0 > 0.0005);
    return segs.reduce((out, s) => { const l = out.at(-1); if (l?.look === s.look) l.x1 = s.x1; else out.push({ ...s }); return out; }, []);
  }

  function update(dt) {
    const d = st.pT - st.p, step = Math.max(Math.abs(d) * near(dt, 7), dt * 0.5); // con velocidad mínima: no se queda una línea casi quieta en el borde
    st.p = Math.abs(d) <= step ? st.pT : st.p + Math.sign(d) * step;
    const goal = st.loading ? st.load * st.hT : st.hT; // al cargar, la línea avanza hasta su sitio de reposo
    st.h += (goal - st.h) * (reduced ? 1 : near(dt, st.loading ? 6 : st.touched ? 10 : 2.6));
    if (st.over) { const to = st.leaving ? 1 : 0; st.y += (to - st.y) * (reduced ? 1 : near(dt, 6)); if (Math.abs(to - st.y) < 0.002) { st.y = to; if (st.leaving) { st.over = null; st.leaving = false; } } }
    const segs = build();
    const k = segs.map((s) => s.look + s.x1.toFixed(4)).join();
    if (k === key) return;
    key = k;
    onSegments(segs);
    const w = width();
    const cut = segs[0].look === 'paper' ? segs[0].x1 : 0;
    for (const [el, look] of [[paper, 'paper'], [night, 'app']]) {
      const sheet = segs.find((s) => s.look === look);
      el.style.transform = sheet ? `translate3d(${(sheet.x0 * w).toFixed(1)}px,0,0) scaleX(${(sheet.x1 - sheet.x0).toFixed(5)})` : 'scaleX(0)';
    }
    const px = (cut * w).toFixed(1) + 'px';
    if (px !== cutPx) { cutPx = px; for (const el of cutters) el.style.setProperty('--cut', px); }
    root.classList.toggle('on-paper', cut * w > 120);
    lines.forEach((el, i) => { // las líneas son los bordes entre franjas
      const x = segs[i + 1]?.x0;
      const on = x !== undefined && x > 0.001 && x < 0.999;
      el.classList.toggle('is-on', on);
      if (on) el.style.transform = `translate3d(${(x * w).toFixed(1)}px,0,0)`;
    });
    if (!st.loading) for (const g of grips) g.setAttribute('aria-valuenow', Math.round(st.h * 100));
  }

  const setCut = (x) => { st.touched = true; st.hT = clamp(x, MIN, MAX); };
  for (const g of grips) {
    g.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: -0.04, ArrowDown: -0.04, ArrowRight: 0.04, ArrowUp: 0.04, PageDown: -0.2, PageUp: 0.2 }[e.key];
      if (d) setCut(st.hT + d); else if (e.key === 'Home') setCut(0); else if (e.key === 'End') setCut(1); else return;
      e.preventDefault();
    });
    // arrastrar mueve la línea; un toque sin arrastrar pasa por dron, mitad y gemelo
    let x0 = 0, moved = false;
    g.addEventListener('pointerdown', (e) => { g.setPointerCapture(e.pointerId); x0 = e.clientX; moved = false; });
    g.addEventListener('pointermove', (e) => { if (!g.hasPointerCapture(e.pointerId)) return; if (!moved && Math.abs(e.clientX - x0) < 5) return; moved = true; setCut(e.clientX / width()); });
    g.addEventListener('pointerup', () => { if (!moved) setCut(st.hT < 0.3 ? 0.5 : st.hT < 0.75 ? 1 : 0); });
  }
  addEventListener('resize', () => { key = ''; measure(); });
  document.fonts?.ready.then(measure);
  measure();

  return {
    update, measure, setCut,
    /** Posición en la secuencia (0 = portada). La línea la persigue con suavizado. */
    goTo(p) { st.pT = clamp(p, 0, LAST); },
    jump() { st.p = st.pT; st.h = st.loading ? st.load * st.hT : st.hT; },
    outro(k) { st.outro = k; },
    load(k) { st.load = Math.max(st.load, k); },
    /** Fin de la carga: la línea vuelve a su sitio. */
    ready() { st.loading = false; measure(); },
    /** Modo forzado: null lo retira. */
    force(look) {
      if (!look) { st.leaving = !!st.over; return; }
      if (st.over !== look) { st.over = look; st.y = 1; }
      st.leaving = false;
    },
  };
}
