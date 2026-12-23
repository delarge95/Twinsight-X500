// Imagen para compartir (1200×630): una captura de la portada real, con el dron partido por la línea.
//   node desarrollo/landing/serve.mjs            (en otra terminal)
//   node desarrollo/landing/make-og.mjs [--lang=es|en] [--origin=http://127.0.0.1:4340] [--modules=carpeta con playwright-core]
//     --lang=es → docs/og.jpg    --lang=en → docs/og-en.jpg
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split('=')[1] ?? d;
const { chromium } = createRequire(path.join(arg('modules', 'E:/TwinSight_coord/video_demo'), 'x.js'))('playwright-core');
const docs = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../docs');
const lang = arg('lang', 'es');
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.goto(`${arg('origin', 'http://127.0.0.1:4340')}/${lang === 'en' ? 'en/' : ''}?motion=full&theme=dark`);
await p.waitForFunction(() => document.documentElement.classList.contains('has-3d'), null, { timeout: 60000 });
await p.addStyleTag({ content: `::-webkit-scrollbar { display: none } .nav, .grip, .rail, .hero__cta, .hero__sub, .lang-hint { display: none !important }
  .hero__top { top: 44px } .sides { top: 226px; font-size: 21px } .hero__end { bottom: 32px } .hero__tag { font-size: 36px }` });
await p.waitForTimeout(6000);
await p.screenshot({ path: path.join(docs, lang === 'en' ? 'og-en.jpg' : 'og.jpg'), type: 'jpeg', quality: 88 });
await b.close();
