// Se carga en <head> sin defer: decide idioma y tema ANTES de pintar, para que no haya destello. Lo usan todas las páginas públicas.
//   Tema:   1) ?theme=light|dark (no se guarda)  2) lo elegido con el botón (localStorage «twinsight.theme»)  3) el del sistema.
//           Pone data-theme="light|dark" en <html>, actualiza theme-color y avisa con el evento «twinsight:theme».
//   Idioma: cada idioma tiene su dirección (/ y /en/). Solo se cambia de dirección si la persona lo pidió (?lang= o una elección
//           guardada): por el idioma del navegador no se redirige, porque los buscadores rastrean en inglés y la versión española
//           desaparecería del índice. A quien navega en otro idioma se le ofrece la versión inglesa (aviso #langHint).
(function () {
  var root = document.documentElement;
  var get = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  // la elección de tema se comparte con alexwoodcock.me y el cotizador (cookie «tema» del dominio); fuera de él, solo localStorage
  var shared = function () { var m = /(?:^|; )tema=(light|dark)/.exec(document.cookie); return m ? m[1] : null; };
  var share = function (v) { if (/(^|\.)alexwoodcock\.me$/.test(location.hostname)) document.cookie = 'tema=' + v + ';domain=alexwoodcock.me;path=/;max-age=31536000;samesite=lax' + (location.protocol === 'https:' ? ';secure' : ''); };
  var set = function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* sin almacenamiento */ } };
  var params = new URLSearchParams(location.search);
  var LANG = 'twinsight.lang', THEME = 'twinsight.theme';

  // ───── idioma ─────
  var alternate = function (lang) {
    var link = document.querySelector('link[rel="alternate"][hreflang="' + lang + '"]');
    return link ? new URL(link.href).pathname : null; // las etiquetas llevan la dirección pública; aquí solo interesa la ruta
  };
  var asked = params.get('lang');
  if (asked !== 'es' && asked !== 'en') asked = null;
  if (asked) set(LANG, asked);
  var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
  var inside = document.referrer.indexOf(location.origin + '/') === 0 || (nav && nav.type === 'back_forward');
  var want = asked || (inside ? null : get(LANG));
  var to = want && want !== root.lang ? alternate(want) : null;
  if (to && to !== location.pathname) {
    params.delete('lang');
    var q = params.toString();
    location.replace(to + (q ? '?' + q : '') + location.hash);
    return;
  }

  // ───── tema ─────
  var COLOR = { dark: '#0C0D0E', light: '#F3F4F5' };
  var system = matchMedia('(prefers-color-scheme: light)');
  var forced = params.get('theme');
  if (forced !== 'light' && forced !== 'dark') forced = null;
  var saved = function () { var s = get(THEME); return s === 'light' || s === 'dark' ? s : null; };
  var current = function () { return root.dataset.theme === 'light' ? 'light' : 'dark'; };
  function paint() { // rótulo del botón: dice lo que hará
    var en = root.lang === 'en', light = current() === 'light';
    var label = en ? (light ? 'Switch to dark theme' : 'Switch to light theme') : (light ? 'Cambiar a tema oscuro' : 'Cambiar a tema claro');
    document.querySelectorAll('[data-theme-toggle]').forEach(function (b) { b.setAttribute('aria-label', label); b.title = label; });
  }
  function apply(theme) {
    var changed = root.dataset.theme !== theme;
    root.dataset.theme = theme;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = COLOR[theme];
    paint();
    if (changed) dispatchEvent(new CustomEvent('twinsight:theme', { detail: theme }));
  }
  function toggle() {
    var next = current() === 'light' ? 'dark' : 'light';
    forced = null;
    set(THEME, next); share(next);
    // el cambio de tema es la línea cruzando la pantalla (MARCA.md); sin esa función del navegador o con movimiento reducido, cambia sin más
    var calm = root.classList.contains('reduced-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!document.startViewTransition || calm || document.hidden) { apply(next); return; }
    var line = document.createElement('i');
    line.className = 'theme-line';
    root.classList.add('theme-sweep');
    var end = function () { line.remove(); root.classList.remove('theme-sweep'); };
    document.startViewTransition(function () { document.body.append(line); apply(next); }).finished.then(end, end);
  }
  if (shared() && shared() !== get(THEME)) set(THEME, shared()); // la app lee la misma clave
  apply(forced || saved() || (system.matches ? 'light' : 'dark'));
  system.addEventListener('change', function () { if (!forced && !saved()) apply(system.matches ? 'light' : 'dark'); });
  // otra pestaña abierta, o la app dentro de la página: su botón cambia también la landing (sin valor = seguir al sistema)
  addEventListener('storage', function (e) { if (e.key !== THEME) return; forced = null; apply(saved() || (system.matches ? 'light' : 'dark')); });
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-theme-toggle]')) { toggle(); return; }
    var link = e.target.closest('a[data-lang]');
    if (!link) return;
    set(LANG, link.dataset.lang);
    // conserva la sección que se está viendo y los parámetros (main.js deja la sección en data-section)
    var id = root.dataset.section, url = new URL(link.href);
    url.search = location.search.replace(/([?&])lang=[^&]*&?/, '$1').replace(/[?&]$/, '');
    if (id) url.hash = id;
    link.href = url.href;
  });
  document.addEventListener('DOMContentLoaded', paint);
  new MutationObserver(paint).observe(root, { attributes: true, attributeFilter: ['lang'] }); // docs.html cambia de idioma sin recargar

  // pass(): lo que hay que añadir a la dirección de la app para que abra en el tema que se ve. Casi siempre nada (comparten la elección guardada y el
  // sistema); hace falta si el tema viene de ?theme= o si el navegador no deja guardar.
  function pass() { return current() === (saved() || (system.matches ? 'light' : 'dark')) ? '' : '&theme=' + current(); }
  window.twinsightTheme = { get: current, toggle: toggle, pass: pass };
})();
