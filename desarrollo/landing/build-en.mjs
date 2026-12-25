// Genera la versión inglesa (docs/en/) y el sitemap a partir de las páginas en español. docs/en/ no se edita a mano.
//   node desarrollo/landing/build-en.mjs           → escribe docs/en/index.html, docs/en/versiones.html y docs/sitemap.xml
//   node desarrollo/landing/build-en.mjs --check   → no escribe: falla si algo está sin traducir o si docs/en/ quedó atrasado
// Fuentes:
//   index.html      cada data-i18n / data-i18n-aria se cambia por EN[clave] de docs/landing/js/i18n.js
//   versiones.html  lleva los dos idiomas (data-es / data-en); aquí se queda solo el inglés
// El lector de manuales (docs.html) no tiene copia inglesa: los manuales están escritos en español y una dirección /en/ con ese contenido
// sería inglés solo en el marco. Se enlaza con ?lang=en, que traduce la interfaz y avisa del idioma del contenido.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const docs = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../docs');
const { EN } = await import(pathToFileURL(path.join(docs, 'landing/js/i18n.js')));
const check = process.argv.includes('--check');
const SITE = 'https://twinsight.alexwoodcock.me/';
const read = (f) => fs.readFileSync(path.join(docs, f), 'utf8').replace(/\r\n/g, '\n'); // git puede dejar CRLF en Windows
const errors = [];
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const attr = (s) => esc(s).replace(/"/g, '&quot;');
const en = (key) => { if (!(key in EN)) errors.push(`falta EN.${key}`); return EN[key] ?? key; };
const num = (v, dec) => { const [i, f] = Number(v).toFixed(dec).split('.'); return i.replace(/\B(?=(\d{3})+$)/g, ',') + (f ? '.' + f : ''); };

/** Sustituye exactamente una vez; si no encaja, el HTML cambió y hay que actualizar este guion. */
function once(html, from, to) {
  const n = html.split(from).length - 1;
  if (n !== 1) errors.push(`se esperaba 1 vez y sale ${n}: ${String(from).slice(0, 80)}`);
  return html.replace(from, () => to);
}
const meta = (html, name, value) => {
  const re = new RegExp(`(<meta (?:name|property)="${name}" content=")[^"]*(")`);
  if (!re.test(html)) errors.push(`falta la etiqueta ${name}`);
  return html.replace(re, (_, a, b) => a + attr(value) + b);
};
/** La página baja un nivel: las rutas relativas suben con ../ */
const deeper = (html) => html.replace(/\b(href|src|poster)="(?!https?:|mailto:|#|\/|data:|\.\.\/)([^"]*)"/g, (_, a, v) => `${a}="${v === './' ? '../' : '../' + v.replace(/^\.\//, '')}"`);

function home() {
  let h = read('index.html');
  h = once(h, '<html lang="es">', '<html lang="en">');
  h = h.replace(/<title>[^<]*<\/title>/, () => `<title>${esc(en('docTitle'))}</title>`);
  h = meta(h, 'description', en('docDesc'));
  for (const n of ['og:title', 'twitter:title']) h = meta(h, n, en('docTitle'));
  for (const n of ['og:description', 'twitter:description']) h = meta(h, n, en('ogDesc'));
  h = meta(h, 'og:image:alt', en('ogAlt'));
  h = meta(h, 'og:url', SITE + 'en/');
  h = meta(h, 'og:locale', 'en_US');
  h = meta(h, 'og:locale:alternate', 'es_CO');
  for (const n of ['og:image', 'twitter:image']) h = meta(h, n, SITE + 'og-en.jpg');
  h = meta(h, 'og:video', SITE + 'media/video/twinsight-en-720.mp4');
  h = once(h, `<link rel="canonical" href="${SITE}">`, `<link rel="canonical" href="${SITE}en/">`);
  // datos estructurados
  h = h.replace(/(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/g, (_, a, json, b) => {
    const d = JSON.parse(json);
    if (d['@type'] === 'SoftwareApplication') Object.assign(d, { description: en('ldApp'), url: SITE + 'en/', image: SITE + 'og-en.jpg', inLanguage: 'en' });
    else if (d['@type'] === 'VideoObject') Object.assign(d, { name: en('ldVideoName'), description: en('ldVideo'), contentUrl: d.contentUrl.replace('-es-', '-en-') }); // la voz sigue en español
    else errors.push('JSON-LD sin traducir: ' + d['@type']);
    return a + '\n  ' + JSON.stringify(d, null, 2).replace(/\n/g, '\n  ') + '\n  ' + b;
  });
  // textos y rótulos accesibles
  h = h.replace(/(<(\w+)\b[^>]*\sdata-i18n="([^"]+)"[^>]*>)([^<]*)(<\/\2>)/g, (_, a, tag, key, old, b) => a + esc(en(key)) + b);
  h = h.replace(/<\w+\b[^>]*\sdata-i18n-aria="([^"]+)"[^>]*>/g, (tag, key) => tag.replace(/aria-label="[^"]*"/, () => `aria-label="${attr(en(key))}"`));
  h = h.replace(/(data-num="([\d.]+)"(?: data-dec="(\d)")?[^>]*>)[^<]*/g, (_, a, v, dec) => a + num(v, +(dec ?? 0)));
  // en el navegador solo hacen falta las claves que main.js cambia sobre la marcha
  h = h.replace(/<(?!\/)[^>]*data-i18n(?:-aria)?="[^>]*>/g, (tag) => (/data-i18n="ctaDesktop"/.test(tag) ? tag : tag.replace(/ data-i18n(?:-aria)?="[^"]*"/g, '')));
  h = h.replace(/(mailto:[^"?]*\?subject=)[^"]*/, (_, a) => a + encodeURIComponent(en('mailSubject')));
  // vídeo y manuales
  h = once(h, 'media/video/twinsight-es-720.mp4" type="video/mp4"', 'media/video/twinsight-en-720.mp4" type="video/mp4"');
  h = h.replace(/href="docs\.html\?doc=([^"&]+)"/g, 'href="docs.html?doc=$1&amp;lang=en"');
  h = h.replace(/\s*<aside class="lang-hint"[\s\S]*?<\/aside>\n/, '\n'); // el aviso «en inglés» no pinta nada aquí
  h = once(h, 'https://services.alexwoodcock.me/cotizador/"', 'https://services.alexwoodcock.me/cotizador/en/"');
  h = once(h, '<a href="https://alexwoodcock.me/"', '<a href="https://alexwoodcock.me/en/"');
  h = deeper(h);
  h = h.replace(/href="\.\.\/versiones\.html"/g, 'href="versiones.html"');
  // conmutador
  h = once(h, '<a href="../" hreflang="es" lang="es" data-lang="es" aria-current="true"', '<a href="../" hreflang="es" lang="es" data-lang="es"');
  h = once(h, '<a href="../en/" hreflang="en" lang="en" data-lang="en"', '<a href="./" hreflang="en" lang="en" data-lang="en" aria-current="true"');
  return h;
}

function versions() {
  let h = read('versiones.html');
  h = once(h, '<html lang="es">', '<html lang="en">');
  h = h.replace(/<title>[^<]*<\/title>/, '<title>Versions · TwinSight X500</title>');
  h = meta(h, 'description', 'Release history and download of the TwinSight X500 desktop app (Windows).');
  h = meta(h, 'og:title', 'Versions · TwinSight X500');
  h = meta(h, 'og:url', SITE + 'en/versiones.html');
  h = meta(h, 'og:image', SITE + 'og-en.jpg');
  h = once(h, `<link rel="canonical" href="${SITE}versiones.html">`, `<link rel="canonical" href="${SITE}en/versiones.html">`);
  h = h.replace(/[ \t]*<(li|p) data-es>[\s\S]*?<\/\1>\n/g, '').replace(/[ \t]*<p class="[^"]*" data-es>[\s\S]*?<\/p>\n/g, '').replace(/<span data-es>[^<]*<\/span>/g, '');
  h = h.replace(/<(\w+)((?: class="[^"]*")?) data-en>/g, '<$1$2>');
  h = h.replace(/(\d),(\d) MB · Windows 64 bits/g, '$1.$2 MB · 64-bit Windows');
  h = h.replace('aria-label="Idioma"', 'aria-label="Language"').replace('aria-label="Cambiar tema"', 'aria-label="Switch theme"');
  h = deeper(h);
  h = h.replace(/href="\.\.\/"(?! hreflang)/g, 'href="./"'); // marca e «inicio» llevan a la portada inglesa
  h = once(h, '<a href="../versiones.html" hreflang="es" lang="es" data-lang="es" aria-current="true"', '<a href="../versiones.html" hreflang="es" lang="es" data-lang="es"');
  h = once(h, '<a href="../en/versiones.html" hreflang="en" lang="en" data-lang="en"', '<a href="versiones.html" hreflang="en" lang="en" data-lang="en" aria-current="true"');
  return h;
}

function sitemap() {
  const pair = (es, en2) => [es, en2].map((u) => `  <url>\n    <loc>${SITE}${u}</loc>\n    <xhtml:link rel="alternate" hreflang="es" href="${SITE}${es}"/>\n    <xhtml:link rel="alternate" hreflang="en" href="${SITE}${en2}"/>\n    <xhtml:link rel="alternate" hreflang="x-default" href="${SITE}${en2}"/>\n  </url>`).join('\n');
  const one = (u) => `  <url><loc>${SITE}${u}</loc></url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!-- generado por desarrollo/landing/build-en.mjs -->\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${[pair('', 'en/'), pair('versiones.html', 'en/versiones.html'), one('app/'), one('docs.html')].join('\n')}\n</urlset>\n`;
}

const NOTE = '<!-- GENERADO por desarrollo/landing/build-en.mjs a partir de la página en español. No editar a mano. -->\n';
const out = {
  'en/index.html': home().replace('<!doctype html>\n', '<!doctype html>\n' + NOTE),
  'en/versiones.html': versions().replace('<!doctype html>\n', '<!doctype html>\n' + NOTE),
  'sitemap.xml': sitemap(),
};
// restos de español en el texto visible, los rótulos o la cabecera (fuera de comentarios, código y nombres propios)
for (const [f, html] of Object.entries(out)) {
  if (!f.endsWith('.html')) continue;
  const plain = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<script(?! type="application\/ld)[\s\S]*?<\/script>/g, '')
    .replace(/Alexander Woodcock Salomón|Español|“Estudio claro” in Spanish/g, '');
  for (const m of plain.matchAll(/[^<>"\n]*(?:[áéíóúñ¿¡]|\b(?:el|la|los|las|del|una|con|para|por|desde|sin|que|está|vuelo|piezas|idioma|tema|menú)\b)[^<>"\n]*/gi)) {
    if (/^(https?:|\.\.\/|landing\/|#|[\w./?=&;-]+$)/.test(m[0].trim())) continue; // direcciones y clases
    errors.push(`${f}: ¿español? «${m[0].trim().slice(0, 100)}»`);
  }
}
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
for (const [f, text] of Object.entries(out)) {
  const file = path.join(docs, f);
  const same = fs.existsSync(file) && read(f) === text;
  if (check) { if (!same) { console.error(`${f} está atrasado: ejecuta build-en.mjs`); process.exitCode = 1; } continue; }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!same) fs.writeFileSync(file, text);
  console.log(same ? 'igual' : 'escrito', f, text.length);
}
