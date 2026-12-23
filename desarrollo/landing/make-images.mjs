// Genera los iconos y la imagen para compartir de la landing.
//   node desarrollo/landing/make-images.mjs            → iconos (favicon.ico, apple-touch-icon, PWA)
// La imagen para compartir (og.jpg) sale de la propia portada: make-og.mjs.
// sharp se toma de E:/twinsight-web-twin/node_modules (o de la ruta que se pase con --modules=).
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { archivos, ficha } from './marca.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const docs = path.resolve(here, '../../docs');
const arg = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const modules = path.resolve(arg('modules', 'E:/twinsight-web-twin/node_modules'));
const sharp = createRequire(path.join(modules, 'x.js'))('sharp');
const img = path.join(docs, 'landing/img');
fs.mkdirSync(img, { recursive: true });

// archivos de marca (símbolo, nombre y logotipos) y favicon: salen de marca.mjs
for (const [name, svg] of Object.entries(archivos())) fs.writeFileSync(path.join(img, name), svg);
const tile = (escala) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${ficha({ escala })}</svg>`);
const rounded = tile(0.8);
fs.writeFileSync(path.join(docs, 'favicon.svg'), rounded);
const bleed = tile; // a sangre: iOS y Android recortan el icono con su propia máscara
const png = (svg, size) => sharp(svg, { density: 72 * (size / 100) * 4 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer();

const out = async (file, buf) => { fs.writeFileSync(file, buf); console.log(path.relative(docs, file), buf.length, 'bytes'); };
await out(path.join(docs, 'apple-touch-icon.png'), await png(bleed(0.7), 180));
await out(path.join(img, 'icon-192.png'), await png(rounded, 192));
await out(path.join(img, 'icon-512.png'), await png(rounded, 512));
await out(path.join(img, 'icon-maskable-512.png'), await png(bleed(0.56), 512));

// favicon.ico con PNG incrustados (16, 32, 48)
const sizes = [16, 32, 48];
const pngs = await Promise.all(sizes.map((s) => png(rounded, s)));
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
sizes.forEach((s, i) => {
  const e = 6 + 16 * i;
  header.writeUInt8(s, e); header.writeUInt8(s, e + 1); header.writeUInt8(0, e + 2); header.writeUInt8(0, e + 3);
  header.writeUInt16LE(1, e + 4); header.writeUInt16LE(32, e + 6);
  header.writeUInt32LE(pngs[i].length, e + 8); header.writeUInt32LE(offset, e + 12);
  offset += pngs[i].length;
});
await out(path.join(docs, 'favicon.ico'), Buffer.concat([header, ...pngs]));
