# Landing de TwinSight X500 (v2)

La página pública vive en `docs/` y GitHub Pages la publica tal cual desde `master` (sin paso de compilación).
Esta carpeta guarda solo las herramientas para regenerar sus assets; **no se publica**.

## Qué hay en `docs/`

| Ruta | Qué es |
|---|---|
| `index.html` | La landing en español (`/`). Es la fuente: los textos en inglés están en `landing/js/i18n.js`. |
| `en/` | La versión inglesa (`/en/`). **Generada** por `build-en.mjs`; no se edita a mano. |
| `landing/js/arranque.js` | Tema claro/oscuro e idioma, antes de pintar. Lo cargan todas las páginas. |
| `app/` | La web app nueva (twinsight-web-twin, Three.js / R3F), compilada con `build-app.mjs`. |
| `parts/`, `models/`, `data/` | Datos, modelo y vuelo real que la web app pide con ruta absoluta. La landing usa el mismo `models/holybro-x500.glb`. |
| `Build/` | Versión legacy: el visor Unity WebGL evaluado con usuarios. |
| `index-v1.html` | La landing anterior, conservada tal cual (enlazada desde el pie). |
| `docs.html` | Lector de los manuales de `manuals/*.md`. |
| `landing/css/` | `landing.css` (tokens alineados con `design/tokens.json` de la app web) y `docs.css`. |
| `landing/js/main.js` | Carga, scroll → estado 3D, rótulos, telemetría reproducida y portal de la app. |
| `landing/js/scene.js` | Escena three.js: cámara, explosión, barrido malla / rayos X, térmico ilustrativo, vuelo. |
| `landing/data/flight.json` | 60 s de un vuelo real (PX4 Flight Review `0f3c4a74…`) a 10 Hz. |
| `landing/vendor/` | three.js empaquetado y `marked` (MIT). Sin CDN, salvo Mermaid en el lector. |
| `og.jpg`, `og-en.jpg`, `favicon.*`, `apple-touch-icon.png`, `site.webmanifest`, `landing/img/` | Miniatura para compartir e iconos. |

## Idiomas

```
node desarrollo/landing/build-en.mjs           # tras tocar index.html, versiones.html o i18n.js: escribe docs/en/ y sitemap.xml
node desarrollo/landing/build-en.mjs --check   # antes de publicar: falla si falta una traducción o docs/en/ está atrasado
```

- `/` es español y `/en/` inglés, con `hreflang` recíproco (`x-default` → inglés). El navegador **no** se redirige por su idioma: los buscadores
  rastrean en inglés y la versión española saldría del índice. A quien no tiene español en el navegador se le ofrece «Read this page in English».
- `?lang=es|en` y el conmutador guardan la elección (`twinsight.lang`); la siguiente entrada va directa a ese idioma.
- `docs.html` es una sola dirección con la interfaz en los dos idiomas (`?lang=en`): los manuales están escritos en español.
- La app guarda su idioma en `partSheetLang`; la landing escribe esa clave al abrirla.

## Tema claro y oscuro

La primera vez manda el sistema; luego, el botón (`twinsight.theme`). `?theme=light|dark` lo fuerza sin guardarlo (capturas, pruebas).
Los colores están en `landing/css/tokens.css`; la escena 3D los cambia con `twin.setLight()`. La app abre en el
mismo tema (comparten `twinsight.theme`; `twinsightTheme.pass()` añade `?theme=` solo si hace falta) y se funde sin hoja intermedia. El visor de Unity
solo es oscuro: al abrirlo desde el tema claro, la línea trae primero la hoja oscura (`#night`).

## Cómo se abre la app («portal»), sin corte

Los botones con `data-open="app"` o `data-open="legacy"` no navegan:

1. La landing apaga su interfaz y lleva la cámara a **la misma vista con la que arranca la web app** (`launchPose()` en `main.js`:
   mismo ángulo, campo de visión, distancia y punto de mira que `director.ts`, `App.tsx` y `camera.ts` de la app).
2. La app carga debajo, invisible, en un `<iframe>` a pantalla completa (`./app/?embed=1`).
3. Cuando la app avisa de que ya dibujó (`postMessage({ type: 'twinsight:ready' })`), se funde encima. El dron no desaparece nunca.

La pestaña del borde izquierdo o el botón Atrás del navegador hacen el camino inverso. `/#app` y `/#legacy` abren directamente.
Si la app tarda más de 1,6 s aparece un aviso discreto abajo; la versión legacy (Unity) no avisa, así que se funde al cargar su página.

**Si cambia la cámara inicial de la app, hay que actualizar `APP_CAMERA` en `docs/landing/js/main.js`.**

Las direcciones están al principio de `docs/landing/js/main.js`:

```js
const LINKS = {
  app: './app/?embed=1', // web app nueva
  legacy: './Build/',    // visor Unity WebGL
  desktop: '',           // URL de descarga del escritorio. Vacío → «próximamente», sin enlace
};
```

## Actualizar la web app publicada

```
node desarrollo/landing/build-app.mjs      # compila E:/twinsight-web-twin tal como está en disco → docs/app, docs/parts, docs/models, docs/data
```

`docs/app/BUILD.txt` anota el commit y si había cambios sin confirmar. **Telemetría:** la app trae su propia reproducción local del vuelo
real y un simulador, así que funciona sin servidor. Si se despliega el Worker de Cloudflare, compilar con `VITE_REPLAY_WS=wss://…/ws`
en el entorno. Detalle en `docs/TELEMETRIA_Y_CONTROL.md` del repo de la web app.

## Previsualizar en local

```
node desarrollo/landing/serve.mjs        # http://127.0.0.1:4340/
```

## Regenerar otros assets

```
node desarrollo/landing/build-vendor.mjs     # three.bundle.js (three + GLTFLoader + meshopt + RoomEnvironment)
node desarrollo/landing/export-flight.mjs    # flight.json desde data/x500v2_flight.twf de twinsight-web-twin
node desarrollo/landing/make-images.mjs      # favicon.ico, apple-touch-icon e iconos PWA
node desarrollo/landing/make-og.mjs          # og.jpg: captura de la portada (con el servidor local en marcha)
node desarrollo/landing/make-og.mjs --lang=en # og-en.jpg
```

Las dependencias (`three`, `esbuild`, `sharp`, `vite`) se toman de `E:/twinsight-web-twin/node_modules`.

## Componentes (una pieza cada vez)

La sección `#piezas` es un explorador a pantalla completa: flechas, teclado ← →, deslizar, marcas o un toque en el modelo. Los datos salen de
`data/parts.json` (`build-parts.mjs`); en pantalla van nombre, una frase y hasta tres datos, y el resto en el desplegable «Ficha».
Desde dónde se mira cada pieza está en `PART_VIEW` (`landing/js/main.js`): `az`, `el`, `w` (ancho del dron como fracción del hueco entre flechas), `x` (despiece)
y `through` (piezas interiores que se dibujan encima). La distancia y el centrado no se escriben a mano: `twin.frame` (`scene.js`) los calcula para que
el dron se vea lo más grande posible sin pisar textos ni flechas. Un grupo nuevo en `parts.json` funciona sin entrada propia.
En tema claro la sección va sobre papel; en oscuro, sobre el lienzo (`sight.js`).

## Aire

- Una idea por pantalla, sin cajas ni filetes: se agrupa por cercanía. Sin rótulos pequeños encima de los títulos.
- Lo largo va plegado (`<details>`): ficha de la pieza, tecnologías y los documentos secundarios.
- El texto que había antes del recorte de 2026-12-24 está en `TEXTOS_ANTERIORES_2026-12-24.md`.

## Reglas de contenido y diseño

- Mínimo de texto: una idea por frase. Los detalles viven en la documentación, no en la landing.
- Color 60-30-10: fondo casi negro, superficies y texto neutros, y celeste solo como acento
  (botón primario, segunda línea de cada titular, luz del dron, estados activos). El naranja es solo marca.
- Ninguna cifra inventada: las métricas salen del informe final y de `docs/CONTEXTO.md` de la app web.
- Rotulado honesto: «sombra digital» para la repetición del vuelo real, «gemelo SITL» para PX4 + Gazebo,
  y «vista ilustrativa» para el térmico de esta página (el modelo real corre en las apps).
- La explosión de la landing es procedural (radial + capas); no usa los vectores del bake de Unity.

## Movimiento y equipos con poca gráfica

- Con «reducir movimiento» activo en el sistema (en Windows: Configuración › Accesibilidad › Efectos visuales › Efectos de animación desactivado) la landing quita solo el movimiento decorativo: vaivén, paralaje, intro de ensamblaje y contadores. La cámara sigue el scroll con suavizado y el vuelo reproducido sigue corriendo.
- `?motion=full` fuerza la versión completa y `?motion=reduced` la reducida, para comparar en cualquier equipo.
- Si el navegador dibuja WebGL sin tarjeta gráfica (SwiftShader, llvmpipe, «Microsoft Basic Render Driver»), la escena arranca sin antialias y con menos píxeles, y aparece un aviso para activar la aceleración por hardware. La resolución baja por escalones mientras el equipo no dé abasto.
- Sin WebGL, el póster queda fijo de fondo en todas las secciones y aparece el mismo aviso.
