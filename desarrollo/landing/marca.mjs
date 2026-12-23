// Marca «la línea»: letras y símbolo dibujados a mano (sin fuente). Reglas en MARCA.md; make-images.mjs genera los archivos.
export const L = {
  T: [96, 'M0 0H96V24H60V130H36V24H0Z'], I: [24, 'M0 0H24V130H0Z'], H: [100, 'M0 0H24V53H76V0H100V130H76V77H24V130H0Z'],
  N: [104, 'M0 0H27L80 88V0H104V130H77L24 42V130H0Z'], W: [156, 'M0 0H25L43 92L64 0H92L113 92L131 0H156L128 130H100L78 36L56 130H28Z'],
  S: [98, 'M98 44V38A38 38 0 0 0 60 0H38A38 38 0 0 0 0 38V39A38 38 0 0 0 38 77H60A14 14 0 0 1 74 91V92A14 14 0 0 1 60 106H38A14 14 0 0 1 24 92V86H0V92A38 38 0 0 0 38 130H60A38 38 0 0 0 98 92V91A38 38 0 0 0 60 53H38A14 14 0 0 1 24 39V38A14 14 0 0 1 38 24H60A14 14 0 0 1 74 38V44Z'],
  G: [102, 'M102 44V38A38 38 0 0 0 64 0H38A38 38 0 0 0 0 38V92A38 38 0 0 0 38 130H64A38 38 0 0 0 102 92V60H54V83H78V92A14 14 0 0 1 64 106H38A14 14 0 0 1 24 92V38A14 14 0 0 1 38 24H64A14 14 0 0 1 78 38V44Z'],
};
const GAP = [8, 12, 20, 17, 17, 18, 18, 12];
const mueve = (d, x) => { let abs = ''; for (const [, c, a] of d.matchAll(/([MLHVAZ])([^MLHVAZ]*)/g)) { const n = a.trim() ? a.trim().split(/[ ,]+/).map(Number) : []; if (c === 'H') n[0] += x; else if (c === 'M' || c === 'L') n[0] += x; else if (c === 'A') n[5] += x; abs += c + n.join(' '); } return abs; };
/** Contornos de una parte del nombre: desde/hasta son índices de letra en TWINSIGHT (el espaciado depende del par). */
export function nombre(desde = 0, hasta = 9) {
  let x = 0;
  const d = [...'TWINSIGHT'].slice(desde, hasta).map((c, i, a) => { const p = mueve(L[c][1], x); x += L[c][0] + (i < a.length - 1 ? GAP[desde + i] : 0); return p; });
  return { w: x, h: 130, d: d.join('') };
}
/** Ficha: papel | línea | tinta. A la izquierda el X500 macizo (el dron); a la derecha, su contorno (el gemelo). */
export const TINTA = '#0C0D0E', PAPEL = '#D8DCDF', LINEA = '#FF6A1A';
export function ficha({ escala = 0.8, fondo = true } = {}) {
  const c = 21, r = 18, h = 7, q = r - h / 2, k = q * Math.SQRT1_2, e = 100 - c;
  const giro = `translate(50 50) scale(${escala}) translate(-50 -50)`;
  return `${fondo ? `<path d="M0 0H50V100H0Z" fill="${PAPEL}"/><path d="M50 0H100V100H50Z" fill="${TINTA}"/>` : ''}<g transform="${giro}"><g fill="${TINTA}"><circle cx="${c}" cy="${c}" r="${r}"/><circle cx="${c}" cy="${e}" r="${r}"/><path d="M${c} ${c}L45 45V55L${c} ${e}" fill="none" stroke="${TINTA}" stroke-width="13"/></g><g fill="none" stroke="${PAPEL}" stroke-width="${h}"><circle cx="${e}" cy="${c}" r="${q}"/><circle cx="${e}" cy="${e}" r="${q}"/><path d="M${(e - k).toFixed(2)} ${(c + k).toFixed(2)}L55 45V55L${(e - k).toFixed(2)} ${(e - k).toFixed(2)}"/></g></g><path d="M47.500 0H52.500V100H47.500Z" fill="${LINEA}"/>`;
}
const svg = (vb, dentro) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${dentro}</svg>\n`;
/** Archivos de marca: { nombre: svg }. En una sola tinta el nombre va macizo | contorno, con la línea en medio. */
export function archivos() {
  const todo = nombre(), a = nombre(0, 4), b = nombre(4, 9), g = GAP[3];
  const logo = (tinta) => svg(`-2 -14 ${todo.w + 4} 158`, `<path d="${a.d}" fill="${tinta}"/><path d="${b.d}" transform="translate(${a.w + g} 0)" fill="none" stroke="${tinta}" stroke-width="3"/><path d="M${a.w + g / 2 - 2} -14h4v158h-4Z" fill="${LINEA}"/>`);
  return { 'simbolo.svg': svg('0 0 100 100', ficha()), 'nombre.svg': svg(`0 0 ${todo.w} 130`, `<path d="${todo.d}"/>`), 'logo-tinta.svg': logo(TINTA), 'logo-papel.svg': logo(PAPEL) };
}
