# 08. Sistema térmico hibrido

## Estado

Activo, en desarrollo técnico. No debe describirse todavía como simulación termodinamica completa ni como FEA en tiempo real.

## Objetivo

Implementar una simulación térmica hibrida, fisicamente inspirada y visualmente creible para el dron Holybro X500 V2 en Unity WebGL.

## Alcance real de la V1

- solver térmico reducido por componentes canónicos,
- conducción entre piezas en contacto,
- convección simplificada al ambiente,
- vista térmica alimentada por temperatura calculada por pieza,
- propagación espacial visual en piezas criticas,
- leyenda térmica visible en UI,
- authoring offline del grafo de contactos térmicos,
- y fallback heuristico solo como respaldo de desarrollo.

## Componentes principales

### ThermalSimulationManager

Responsable del solver por componentes. Construye nodos térmicos, evalua carga efectiva, calcula equilibrio, enfriamiento y conducción.

### ThermalViewController

Puente entre solver y render. Lee temperaturas, cachea la leyenda y envia parámetros al shader térmico por `MaterialPropertyBlock`.

### ThermalSurfaceProfile

Perfil opcional por pieza critica. Permite definir hotspot, dirección y propagación visual sin modificar la física global.

### ThermalContactGraphAsset

Asset que almacena nodos, metadata de build y enlaces térmicos entre piezas.

### ThermalContactGraphBuilderWindow

Herramienta de editor que analiza `ExplodablePart` en la escena, estima cercania/contacto por bounds y genera un `ThermalContactGraphAsset` reutilizable en runtime.

### ThermalCanonicalContactGraph.asset

Asset canónico oficial de la V1. Define la red explicita de contactos para las 28 piezas oficiales del solver.

### Thermal.shader

Shader térmico ajustado para recibir banda de temperatura normalizada, modo de propagación visual, hotspot local, dirección axial local, spread, edge cooling y propagation.

## Modelo matematico operativo

La V1 usa un solver reducido por componentes, no una simulación FEA. La cadena real del sistema es:

`DroneStateController -> ThermalSimulationManager -> ThermalViewController -> Thermal.shader`

### Calentamiento por equilibrio

Para nodos que no son fuente de calor:

```text
T_eq = T_amb
```

Para fuentes térmicas, el equilibrio se interpola entre temperatura ambiente, hover y pico según la carga efectiva del dron.

La aproximación temporal usada en runtime es:

```text
sourceBlend = 1 - exp(-Δt / τ)
sourceDelta = (T_eq - T_actual) * sourceBlend * sourceWeight
```

### Enfriamiento ambiental

```text
coolingDelta = (T_amb - T_actual) * coolingRate * exposure * Δt
```

### Acoplamiento entre piezas

La transferencia entre nodos conectados se aproxima mediante:

```text
ΔT_ij = (T_j - T_i) * Ĝ_ij * Δt
Ĝ_ij = max(0.001, s_ij * A_ij / L_ij)
```

donde:

- `A_ij` es el area de contacto proxy,
- `L_ij` es la longitud efectiva del camino térmico,
- `s_ij` es un factor heuristico de enlace.

Esta forma comparte la estructura de una conducción tipo Fourier, pero `s_ij` no es una conductividad térmica calibrada en unidades SI. Por eso el sistema debe documentarse como simulación hibrida heuristica.

## Integración con el sistema existente

- `DroneStateController` expone `SystemLoadFactor` y estados del dron.
- En esta rama, la carga térmica visible se gobierna desde `DroneStateController`; un slider dedicado de usuario sigue siendo una mejora futura, no una capacidad ya cerrada.
- `SceneBootstrapper` asegura la presencia de `ThermalSimulationManager` y `ThermalViewController` en runtime.
- `MainLayout.uxml`, `Theme.uss` y `UIAnalyzePanel.cs` ya sostienen la leyenda térmica visible en modo Thermal.
- `ThermalContactGraphBuilderWindow` habilita un workflow de preprocesado offline sin tocar escenas serializadas.
- `ThermalTestSetup.cs` se conserva solo como harness experimental para CAD bruto.

## Limitaciones actuales

- el grafo canónico requiere calibración final sobre la geometría retopologizada del X500 V2,
- no hay validación cuantitativa cerrada contra termografias reales,
- no se han asignado aun overrides manuales refinados a todas las piezas criticas,
- la simulación actual prioriza credibilidad visual y estabilidad WebGL sobre exactitud numerica de alta fidelidad.

## Siguiente hito

Validar el sistema sobre la escena final retopologizada, decidir donde usar `ThermalSurfaceProfile` manual y medir rendimiento del modo Thermal en Unity Editor y build objetivo.
## Actualización 2026-03-31

### Integración del dron importado

La escena oficial ya dispone de una ruta de preparación para `x500v2_Drone` basada en dos pasos:

1. `Tools > Import Drone Model Into Scene`
2. `Tools > Thermal > Prepare Imported Drone For Thermal Test`

Esa preparación agrega anchors canónicos, categorías por renderer, colliders de selección, layer `SelectablePart` y un `ImportedDroneRuntimeBinder` para recachear managers en runtime.

### Estado de energía visible

En la rama actual el modo Inspect ya expone un panel de power con estado textual y slider de carga. `DroneStateController` gobierna `OFF`, `STARTING`, `IDLE`, `FLYING` y alimenta la carga térmica visible del solver.

### Fasteners y Misc

`Fasteners` y `Misc` ya forman parte de la taxonomía publica de filtros y pueden aislarse como colección visual. No amplian la granularidad física del solver: heredan la temperatura del ensamblaje padre.

## Actualización 2026-04-10

### Refinamiento visual de cierre

La vista térmica recibio un ajuste final para reducir flicker y microcontraste falso en la escena retopologizada:

- ruido animado más grande, más lento y más suavizado,
- menor amplitud de variación por defecto,
- y brillo de borde desacoplado del valor térmico mostrado.

### Regla para el modelo con más piezas

El incremento de piezas y subpiezas visibles del dron no cambia la jerarquía oficial del solver V1. La lectura térmica sigue anclada en los ensamblajes canónicos de mayor interes: motores, ESC, batería, stack central, brazos y plates.

## Actualización 2026-05-20

### Hélices como elementos pasivos de baja respuesta

Las hélices existen como nodos renderizables del modo Thermal, pero no deben comportarse como fuentes calientes primarias dentro del modelo heuristico. La lectura final las trata como piezas pasivas de baja respuesta porque no concentran disipación electrica ni generación térmica interna comparable con motores, batería o electrónica. Si aparece una elevación visual leve, debe entenderse como acoplamiento aproximado con el conjunto motor-hub, no como medición calibrada ni como perfil térmico experimental de las palas.
