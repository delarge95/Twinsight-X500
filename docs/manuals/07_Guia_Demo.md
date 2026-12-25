# Guia de Demostración - TwinSight X500

> Versión: 2.0
> Última actualización: 2026-05-08
> Alcance: demo real de la app actual, sin herramientas legacy ni métricas no medidas.

---

## Regla principal

La demo debe mostrar solo el flujo visible:

```text
Hero -> Explore -> seleccion -> bottom sheet -> Inspect / Analyze / Studio
```

No mostrar como final:

- medición;
- BOM;
- connection points;
- anotaciones;
- assembly checklist;
- catálogo legacy;
- siete modos visibles si la UI solo expone el subconjunto operativo.

Para el guion oral de 5 minutos usar también:

- `Informe_final/presentation/DEMO_SCRIPT.md`
- `docs/manuals/DEMO_SCRIPT.md`

---

## Preparación

1. Abrir la build WebGL o `MainScene_Final` en Play Mode.
2. Confirmar que no haya pieza seleccionada.
3. Confirmar modo base `Realistic`.
4. Confirmar que `Explode`, `Cut` y filtros esten en estado inicial.
5. Tener video/capturas de respaldo por si la PC o WebGL fallan.

Usar únicamente cifras de FPS, tiempos de carga, reducción geométrica y resultados SUS/NASA-TLX cuando coincidan con las métricas consolidadas del capítulo 5 y con los archivos de validación conservados en la carpeta del informe. En la demo oral conviene presentar los valores como evidencia fechada de la build evaluada, no como compatibilidad universal.

---

## Recorrido recomendado

### 1. Apertura

Mostrar el dron completo y explicar que la app convierte el ensamblaje Holybro X500 V2 en una experiencia inspeccionable, no solo en un modelo 3D.

### 2. Navegación

Demostrar orbit, zoom y pan. Aclarar que la cámara adapta zoom/pan/orbit según la escala de análisis para no perder fasteners o subpiezas pequenas.

### 3. Selección y bottom sheet

Seleccionar una pieza madre. Abrir la ficha inferior y senalar:

- identificación;
- especificaciones;
- ensamblaje;
- nivel de selección: pieza madre, subpieza, hotspot o fastener.

### 4. Inspect

Mostrar:

- hotspots/pins;
- isolate de pieza madre;
- isolate de fastener individual;
- power/load si aporta al flujo.

En fasteners, aclarar que el sistema combina proxies ligeros, metadatos por instancia y reconstrucción modular aplicada a tornillos. Las familias, instancias e identificadores permiten sostener inspección por sujetador sin duplicar la lógica por cada ocurrencia.

### 5. Analyze

Mostrar:

- explode con slider;
- cross-section;
- filtros por categoría: estructura, propulsión, avionica, sensores, power y fasteners.

### 6. Studio

Mostrar:

- `X-Ray`;
- `Solid`;
- `Thermal`;
- presets de entorno/iluminacion, incluyendo `Blueprint` si esta disponible desde el ciclo de entorno.

Thermal debe presentarse como visualización heuristica, no FEA ni medición física calibrada. En esa explicación conviene aclarar que las hélices se tratan como piezas pasivas de baja respuesta dentro del modelo: cualquier activación visual leve debe leerse como acoplamiento aproximado con el conjunto motor-hub, no como temperatura física medida en las palas.

### 7. Cierre

Cerrar con la idea:

> "La contribución no es mostrar más piezas; es hacer legibles sus relaciones."

---

## Preguntas esperadas

| Pregunta | Respuesta segura |
|----------|------------------|
| Hay 7 modos? | El sistema implementa varios modos, pero la UI final expone el subconjunto operativo. Lo oculto se documenta como capacidad no publicada. |
| Thermal es simulación física? | No. Es una visualización heuristica por componentes, no FEA. |
| Los fasteners son definitivos? | La lógica Unity si; las mallas detalladas pueden reemplazarse desde Blender por receta/asset. |
| El FBX final ya cierra resultados? | No. Debe verificarse en Unity con reporte de importación, texturas finales y profiling. |
| Donde estan las métricas? | En el capitulo 5 se reportan las métricas técnicas, SUS, NASA-TLX Raw, tareas completadas y sintesis Think-Aloud; los archivos fuente se conservan en `validacion/`. |

---

## Checklist de QA antes de demo publica

- [ ] El modelo completo se ve correctamente.
- [ ] Las hélices giran sobre el eje correcto.
- [ ] Selección, hover y color selected funcionan.
- [ ] Cada fastener puede aislarse como unidad completa.
- [ ] Una pieza madre aislada conserva sus fasteners reconciliados.
- [ ] El detalle modular de fasteners aparece solo bajo contexto necesario.
- [ ] Zoom, pan y orbit se sienten correctos en dron completo y piezas pequenas.
- [ ] Analyze conserva explode, cut y filtros.
- [ ] Studio conserva modos visibles y entorno.
- [ ] Thermal tiene leyenda y se explica como heuristico.
- [ ] No se muestran herramientas legacy como feature final.
