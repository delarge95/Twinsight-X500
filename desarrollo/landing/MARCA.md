# Marca TwinSight: «la línea»

**Idea.** TwinSight pone un dron junto a su gemelo digital. La marca es la línea que los separa: a un lado, macizo; al otro, por dentro.

| Pieza | Regla |
|---|---|
| Línea | Vertical, naranja, de borde a borde. Siempre separa dos vistas de lo mismo. Nunca es un adorno. |
| Nombre | TWINSIGHT, dibujado a mano (no es una fuente). TWIN macizo, SIGHT en contorno, la línea en medio. |
| Símbolo | El X500 desde arriba, partido: brazos macizos y brazos huecos. Sin esquinas redondeadas. |
| Papel `#D8DCDF` | El dron, lo medido y lo escrito. |
| Tinta `#0C0D0E` | El gemelo digital y las herramientas. |
| Naranja `#FF6A1A` | La línea y la acción principal. Nada más. |
| Celeste `#46AFFF` | Rayos X y datos dentro del producto. No es color de marca. Nunca en menús, botones ni enlaces de la landing: lo activo y lo elegido van en claro sobre oscuro (o tinta sobre papel). |
| Texto | IBM Plex Sans; IBM Plex Mono solo en lecturas. Nada por debajo de 12 px. |
| Movimiento | Un cambio de vista es la línea cruzando la pantalla. Sin fundidos entre vistas. |

- No usar: sombras, degradados, brillos, el dron de cuatro círculos anterior ni «TwinSight» en Space Grotesk.
- Tamaño mínimo: símbolo 16 px; nombre 90 px de ancho.
- El rótulo de procedencia («Sombra digital», «Gemelo digital SITL»…) no lo sustituye ningún color.

**Archivos.** Todo sale de `marca.mjs` con `node desarrollo/landing/make-images.mjs`: `docs/landing/img/` (`simbolo.svg`, `nombre.svg`, `logo-tinta.svg` para fondo claro, `logo-papel.svg` para fondo oscuro), favicon e iconos. `og.jpg` sale de `make-og.mjs`.

## Tema claro

- No es el oscuro invertido: el gemelo pasa a ser **un plano**. Papel `#D8DCDF` a la izquierda (el dron), hoja casi blanca `#F3F4F5` a la derecha,
  y rayos X y malla en tinta azul en vez de luz celeste.
- La línea y la acción principal siguen en naranja `#FF6A1A`, siempre con texto tinta encima. El naranja no se usa como texto sobre claro (no llega a AA).
- Cambiar de tema es un cambio de vista: la línea cruza la pantalla.
- La app abre en el mismo tema que la landing. El visor de Unity solo es oscuro: al abrirlo desde el tema claro, la línea trae la hoja oscura.
