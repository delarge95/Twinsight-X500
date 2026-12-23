// Imagen para compartir (docs/og.jpg, 1200×630): una captura de la portada real, con el dron partido por la línea.
//   node desarrollo/landing/serve.mjs            (en otra terminal)
//   node desarrollo/landing/make-og.mjs [--origin=http://localhost:5199] [--modules=carpeta con playwright-core]
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split('=')[1] ?? d;
const { chromium } = createRequire(path.join(arg('modules', 'E:/TwinSight_coord/video_demo'), 'x.js'))('playwright-core');
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../docs/og.jpg');
const b = await chromium.launch({ channel: 'msedge', headless: false, args: ['--window-position=0,0', '--disable-backgrounding-occluded-windows'] });
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.goto(arg('origin', 'http://localhost:5199') + '/?lang=es&motion=full');
await p.addStyleTag({ content: `::-webkit-scrollbar { display: none } .nav, .grip, .rail, .hero__cta { display: none !important }
  .hero__top { top: 44px } .sides { top: 226px; font-size: 21px } .hero__end { bottom: 32px } .hero__tag { font-size: 36px }` });
await p.waitForTimeout(6000);
await p.screenshot({ path: out, type: 'jpeg', quality: 88 });
await b.close();
