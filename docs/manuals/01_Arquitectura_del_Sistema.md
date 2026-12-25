# Arquitectura del Sistema

Este documento describe la arquitectura real del visor documentado para el cierre del trabajo de grado. La fuente canónica de la app es:

- `MainScene_Final`
- `EditorBuildSettings.asset`
- `ImportedDroneRuntimeBinder.cs`
- `UIManager.cs`
- `MainLayout.uxml`
- `x500v2_info_panel_bilingual_catalog.json`
- `Assets/Core/Data/X500V2Generated`
- `holybro_fastener_families.json`
- `holybro_fastener_instances.json`
- `holybro_fastener_reconciliation.json`
- `holybro_selection_hierarchy.json`
- `VALIDACION_FUNCIONAL_FINA_2026-04-09.md`

## 1. Convenciones canónicas

### Piezas
- `28` piezas canónicas de investigación
- `30` anchors de escena (`28` + `x500v2_fastener_group` + `x500v2_misc_group`)
- `257` renderers/colliders auditados
- `257` assets `.asset` generados en `Assets/Core/Data/X500V2Generated`

### Scripts
- `95` runtime propios en `Assets/Scripts` excluyendo `Editor/Tests`
- `103` scripts bajo `Assets` excluyendo tests
- `129` `.cs` totales incluyendo editor/plugins

## 2. Flujo visible del producto

```text
Hero -> Explore -> seleccion de pieza -> bottom sheet -> Inspect / Analyze / Studio
```

Funciones visibles:
- hotspots
- isolate
- power/load
- explode
- cross-section
- filtros por categoría
- render modes visibles de Studio
- leyenda thermal

## 3. Arquitectura por capas

```mermaid
flowchart TD
    A["Hero / MainLayout.uxml"] --> B["UIManager"]
    B --> C["UIDetailsSheet"]
    B --> D["UIModeController"]
    B --> E["UIHeroController"]
    D --> F["InspectModeHandler"]
    D --> G["AnalyzeModeHandler"]
    D --> H["StudioModeHandler"]
    B --> I["SelectionManager"]
    B --> J["ViewModeManager"]
    B --> K["CrossSectionManager"]
    B --> L["PartVisibilityManager"]
    B --> M["ExplodedViewManager"]
    B --> N["DroneStateController"]
    B --> O["ThermalSimulationManager"]
    B --> P["ThermalViewController"]
    Q["ImportedDroneRuntimeBinder"] --> I
    Q --> J
    Q --> K
    Q --> L
    Q --> M
    Q --> O
    Q --> P
    R["x500v2_info_panel_bilingual_catalog.json / DronePartData"] --> Q
```

### Presentación
- `MainLayout.uxml`
- USS del sistema de interfaz
- `UIDetailsSheet`
- paneles de modos

### Orquestación
- `UIManager`
- `UIModeController`
- `AppStateMachine`
- `UIHeroController`

### Servicios runtime
- `SelectionManager`
- `ViewModeManager`
- `CrossSectionManager`
- `PartVisibilityManager`
- `ExplodedViewManager`
- `FastenerRegistry`
- `FastenerInspectionManager`
- `DroneStateController`
- `ThermalSimulationManager`
- `ThermalViewController`
- `HotspotManager`
- `EnvironmentController`

### Datos
- `DronePartData`
- assets generados de piezas
- grafo térmico
- catálogo canónico JSON
- catálogos modulares de fasteners (`families`, `instances`, `reconciliation`)

## 4. Bootstrap real

El runtime usa dos rutas complementarias:

1. `UIManager.EnsureManagers()`
   - crea managers minimos si faltan
   - asegura `ImportedDroneRuntimeBinder` en el root del dron

2. `ImportedDroneRuntimeBinder`
   - resuelve anchors por `id`
   - reubica huerfanos
   - sintetiza grupos para fasteners y misc
   - garantiza `FastenerRegistry` y `FastenerInspectionManager`
   - sella `familyId` / `instanceId` sobre fasteners detectados
   - reconstruye caches dependientes
   - publica el evento de runtime bound

## 4.1 Sistema de fasteners

La build actual ya implementa una capa Unity específica para tornillería y piezas de fijación:

- `holybro_fastener_families.json` describe `20` familias modulares con métrica, longitud, receta técnica y source Holybro.
- `holybro_fastener_instances.json` registra `168` instancias presentes en `MainScene_Final` con pose local e `instanceId` estable.
- `holybro_fastener_reconciliation.json` documenta aliases, overrides semánticos y discrepancias entre escena y catálogos públicos de runtime.
- `FastenerRegistry` resuelve metadata sin parsing de nombres en caliente.
- `FastenerInspectionManager` mantiene proxies ligeros en reposo y solo crea detalle procedural para la instancia seleccionada.
- `SelectionManager` fuerza la selección de fasteners al root de la pieza para mantener hover, selected color e isolate completos por tornillo.
- `holybro_selection_hierarchy.json` fija el desglose madre -> subpiezas -> fasteners y se replica en `subComponentNames` de los assets generados para que la UI consuma la misma estructura.
- `PartVisibilityManager` usa ese mismo `parentCanonicalPartId` para que aislar una pieza madre conserve también sus fasteners asociados, mientras que aislar un fastener individual no arrastra geometría ancestro.
- `OrbitCameraController` calcula foco y distancia a partir de bounds reales de la selección para permitir inspección cercana de tornillería y subpiezas pequenas.

Regla editorial:
- la geometría de fasteners combina malla original, proxies ligeros y reconstrucción modular aplicada a tornillos;
- los IDs y recetas quedan estables para actualizar mallas Blender o variantes de detalle sin reescribir la lógica runtime.

## 5. Estados de aplicación

`AppStateMachine` define estos estados:
- `Loading`
- `Intro`
- `Exploration`
- `ExplodedView`
- `FocusMode`
- `Settings`
- `Menu`
- `Analyze`
- `Studio`

No todos los estados deben venderse como pantallas visibles independientes; algunos son estados internos de orquestación.

## 6. Modos funcionales

### Expuesto en UI final
- `Inspect`
- `Analyze`
- `Studio`

### Implementado pero oculto
- `MeasurementTool`
- algunos view modes/shaders
- partes del sistema térmico avanzado

### Legacy o no integrado
- `PartCatalogUI`
- `SettingsPanel`
- `LoadingController`
- parte de `EnhancedInfoPanel`
- suite de ensamblaje/BOM/anotaciones/connections

## 7. Studio y render modes

`ViewModeManager` implementa:
- `Realistic`
- `XRay`
- `Blueprint`
- `SolidColor`
- `Wireframe`
- `Ghosted`
- `Thermal`

La UI final visible no expone todos esos modos al mismo tiempo. `Realistic` funciona como modo base; la tarjeta visible principal permite alternar `XRay`, `SolidColor` y `Thermal`, mientras otros modos quedan implementados pero ocultos.

## 8. Tooling de editor

Herramientas de editor que si son defendibles:
- `ProjectSetupWizard`
- `ImportedDroneCoverageAudit`
- `ThermalContactGraphBuilderWindow`
- `WebGLBuildFixer` y fixers asociados

## 9. Modulos que no deben figurar como activos finales

No documentar como componentes activos del cierre:
- `ViewModeToolbar`
- `WebGLOptimizer`
- `ScreenshotManager`
- `KeyboardShortcuts`
- `PerformanceMonitor`
- `RuntimeConsole`
- `SceneTransitionManager`
- `TooltipSystem`

## 10. Regla editorial

La narrativa principal del informe y los manuales debe describir solo la build visible final. Lo oculto, experimental o futuro se relega a anexos, limitaciones o trabajo futuro.
