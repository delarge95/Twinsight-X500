// Escena 3D de la landing de TwinSight X500.
// Un solo modelo (el GLB optimizado de la app web) y un estado numérico que el scroll interpola:
// cámara, explosión y vuelo reproducido. El modo de dibujo no se funde: la pantalla se parte en franjas verticales («la línea», sight.js)
// y cada franja se pinta con su aspecto: papel (macizo sobre claro), macizo, malla, rayos X o térmico.
// En tema claro todo va sobre claro: la malla y los rayos X se dibujan como un plano, en tinta azul (mezcla normal en vez de aditiva, que
// sobre blanco no se vería), el macizo lleva la luz del papel y la estela es tinta. El aspecto «app» es el macizo sobre oscuro, siempre.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, Color, Vector3, Vector4, Box3, MathUtils,
  PMREMGenerator, Quaternion, DirectionalLight, HemisphereLight, ShaderMaterial, PlaneGeometry, BufferGeometry,
  BufferAttribute, MeshBasicMaterial, AdditiveBlending, NormalBlending, DoubleSide, SRGBColorSpace, Vector2, Matrix4, Line, LineBasicMaterial, Euler,
  ACESFilmicToneMapping, Texture, VideoTexture, GLTFLoader, MeshoptDecoder, RoomEnvironment,
} from '../vendor/three.bundle.js';

const ACCENT = new Color('#46afff');
const HIGHLIGHT = new Color('#bfeaff');
const FOV = 28;
const HEAT_COUNT = 6;
const TRAIL_POINTS = 70;
const UNITS_PER_METRE = 0.32; // escala visual de la estela (no es la escala del modelo)
const TRAIL_LENGTH = 2.1;      // longitud máxima de la estela, en unidades de escena (≈ 6,5 m de vuelo)

export const DEFAULT_STATE = {
  az: 0.7, el: 0.38, dist: 1, sx: 0, sy: 0,
  explode: 0, flight: 0,
  grid: 0.5, sway: 0.2, spin: 1, labels: 0,
  fov: 28, // campo de visión vertical, en grados; se anima para igualar la cámara de la web app al abrirla
  aim: 0,  // 0 = la cámara mira al centro del modelo; 1 = a su origen, como hace la web app
  gz: 0,   // 0 = escena normal; 1 = sección Gazebo (cámara de Gazebo, vídeo en un plano y gemelo con la telemetría; ver gazebo.js)
};
// Origen de la cámara de Gazebo en la escena: mira hacia −z, con el plano del vídeo a D unidades (lejos del dron de los demás capítulos).
const GZ_ORIGIN = new Vector3(0, 0, 12);

// Piezas que la landing rotula en la vista explosionada. `match` es el prefijo del nodo en el GLB;
// los nombres visibles salen de las fichas técnicas del proyecto (ver main.js).
export const ANCHORS = [
  { id: 'fc', match: 'DIKE-PIXHAWK6C' },
  { id: 'gps', match: 'x500v2_gps_m10_PROXY' },
  { id: 'motor', match: 'DJ-2216-KV880_001' },
  { id: 'prop', match: 'x500v2_propeller_instance_2' },
  { id: 'battery', match: 'x500v2_battery_PROXY' },
  { id: 'pm', match: 'PCB-PM06' },
  { id: 'radio', match: 'x500v2_telemetry_radio_PROXY' },
  { id: 'plate', match: 'TOP-PLATE-X500' },
];

const smooth = (x) => { const t = MathUtils.clamp(x, 0, 1); return t * t * (3 - 2 * t); };

const OVERLAY_VERT = /* glsl */ `
  varying vec3 vW; varying vec3 vN; varying vec3 vV;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    vV = normalize(cameraPosition - w.xyz);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const OVERLAY_FRAG = /* glsl */ `
  uniform vec4 uClip; uniform vec3 uColor; uniform vec3 uHot; uniform float uMode;
  varying vec3 vW; varying vec3 vN; varying vec3 vV;
  void main() {
    float s = dot(vW, uClip.xyz);
    if (s > uClip.w) discard;
    float edge = smoothstep(0.07, 0.0, uClip.w - s);
    float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
    vec3 col; float a = 1.0;
    if (uMode < 0.5) { col = uColor * (0.04 + 0.95 * f); }            // rayos X (aditivo)
    else if (uMode < 1.5) { col = mix(uColor, uHot, 0.45); a = 0.3; }  // malla
    else if (uMode < 2.5) { col = vec3(0.027, 0.039, 0.058) * (0.7 + 0.6 * (1.0 - f)); } // relleno bajo la malla
    else if (uMode < 3.5) { gl_FragColor = vec4(mix(uColor, uHot, f), 0.035 + 0.8 * f); return; } // rayos X en tinta: lo que se superpone, se oscurece
    else if (uMode < 4.5) { gl_FragColor = vec4(uColor, 0.42); return; }                          // malla en tinta
    else { gl_FragColor = vec4(mix(vec3(0.955, 0.965, 0.975), vec3(0.80, 0.85, 0.90), f), 1.0); return; } // relleno claro bajo la malla
    col += uHot * edge * (uMode > 1.5 ? 0.25 : 0.9);
    gl_FragColor = vec4(col, a);
  }`;

const THERMAL_HEAD = /* glsl */ `
  varying vec3 vTwinW;
  uniform vec4 uClip; uniform float uThermal; uniform float uRim; uniform float uPaper;
  uniform vec4 uHeat[${HEAT_COUNT}]; uniform float uHeatSigma[${HEAT_COUNT}];
  uniform vec2 uSel; // selección de pieza: x = atenuar, y = resaltar (uno por material, ver patchMaterial)
  vec3 twinRamp(float t) {
    vec3 c = mix(vec3(0.03, 0.07, 0.30), vec3(0.36, 0.10, 0.55), smoothstep(0.0, 0.28, t));
    c = mix(c, vec3(0.86, 0.20, 0.36), smoothstep(0.24, 0.50, t));
    c = mix(c, vec3(1.00, 0.54, 0.16), smoothstep(0.46, 0.72, t));
    c = mix(c, vec3(1.00, 0.90, 0.48), smoothstep(0.70, 0.92, t));
    return mix(c, vec3(1.0), smoothstep(0.95, 1.0, t) * 0.7);
  }
  float twinHeat(vec3 p) {
    float h = 0.05;
    for (int i = 0; i < ${HEAT_COUNT}; i++) {
      vec3 d = p - uHeat[i].xyz;
      h += uHeat[i].w * exp(-dot(d, d) / (2.0 * uHeatSigma[i] * uHeatSigma[i]));
    }
    return clamp(h, 0.0, 1.0);
  }`;

const THERMAL_MIX = /* glsl */ `
  {
    // luz de contorno celeste: separa las piezas negras de carbono del fondo oscuro
    float rim = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.4);
    gl_FragColor.rgb += vec3(0.30, 0.70, 1.0) * rim * uRim * (1.0 - uThermal);
  }
  if (uThermal > 0.001) {
    float lum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
    vec3 th = twinRamp(twinHeat(vTwinW)) * (0.5 + 0.85 * lum);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, th, uThermal);
  }
  if (uSel.x + uSel.y > 0.001) {
    // pieza elegida: celeste de acento con luz de contorno; el resto, casi apagado
    float lumS = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
    float facing = clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);
    float rimS = pow(1.0 - facing, 2.0);
    // lo no elegido: gris sin color (los rojos y azules del modelo no compiten); las caras de canto se oscurecen y dibujan el contorno
    vec3 grayDark = mix(vec3(0.20, 0.22, 0.25), vec3(0.45, 0.48, 0.52), facing) + lumS * 0.4;
    vec3 grayPaper = mix(vec3(0.17, 0.19, 0.22), vec3(0.47, 0.50, 0.54), facing) + lumS * 0.55;
    vec3 dimmed = mix(grayDark, grayPaper, uPaper);
    // sobre papel el celeste se perdía: allí la pieza va en el azul de datos del tema claro
    vec3 litHue = mix(vec3(0.275, 0.72, 1.0) * (0.8 + 0.6 * lumS), vec3(0.0, 0.42, 0.86) * (0.82 + 0.7 * lumS), uPaper);
    vec3 lit = mix(gl_FragColor.rgb, litHue, 0.9) + vec3(0.30, 0.70, 1.0) * rimS * 0.35 * (1.0 - uPaper);
    gl_FragColor.rgb = mix(mix(gl_FragColor.rgb, dimmed, uSel.x), lit, uSel.y);
  }`;

const GRID_FRAG = /* glsl */ `
  uniform vec2 uOff; uniform float uAlpha; uniform vec3 uColor;
  varying vec3 vW;
  float gridLine(vec2 p) {
    vec2 g = abs(fract(p - 0.5) - 0.5) / fwidth(p);
    return 1.0 - min(min(g.x, g.y), 1.0);
  }
  void main() {
    vec2 p = vW.xz + uOff;
    float fade = smoothstep(7.5, 0.6, length(vW.xz));
    float g = gridLine(p * 2.0) * 0.35 + gridLine(p * 0.5) * 0.65;
    // v3 Instrumento: rejilla gris plana sobre el lienzo Grafito; sin charco de luz azul bajo el dron
    gl_FragColor = vec4(uColor, g * fade * uAlpha);
  }`;

const QUALITY_STEPS = [1.5, 1, 0.75];

/** ¿El navegador dibuja WebGL por software? Pregunta a un contexto de prueba que se descarta enseguida. */
function isSoftwareRenderer() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
    if (!gl) return false;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i.test(name);
  } catch { return false; }
}

export async function createTwin(canvas, { modelUrl, onProgress, onAnchors, groups = null, reducedMotion = false, light = false, capture = false } = {}) {
  // groups: { nombreDeNodo: idDeGrupo } (landing/data/parts.json). Sin él no hay selección de piezas.
  // capture: conserva el búfer para poder exportar el lienzo a PNG (solo lo usan las plantillas de imagen)
  // Sin aceleración por hardware (SwiftShader, llvmpipe, «Microsoft Basic Render Driver», escritorio remoto) el
  // navegador dibuja con la CPU: todo va a pocos cuadros por segundo y el scroll se ve a saltos. Se detecta antes de
  // crear el renderer para arrancar ya en calidad baja (sin antialias y con menos píxeles).
  const software = isSoftwareRenderer();
  const renderer = new WebGLRenderer({ canvas, antialias: !software, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: capture });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.22;
  renderer.debug.checkShaderErrors = false; // leer el registro de errores espera a la tarjeta gráfica y congela la página

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 1.15; // subido de 0,8: las patas y las piezas de carbono se perdían sobre el fondo
  pmrem.dispose();

  const camera = new PerspectiveCamera(FOV, 1, 0.1, 120);
  const key = new DirectionalLight(0xffffff, 3.0); key.position.set(3, 5, 4);
  const rim = new DirectionalLight(ACCENT, 3.2); rim.position.set(-4, 1.5, -4);
  const hemi = new HemisphereLight(0xcfe3ff, 0x3a4656, 1.5);
  scene.add(key, rim, hemi);
  for (const l of [key, rim, hemi]) l.layers.enable(1); // la capa 1 es la pieza que se ve a través (ver renderSegments)

  // ---- uniforms compartidos ----
  const clipNormal = new Vector3(0.93, 0.31, 0.2).normalize();
  const clip = new Vector4(clipNormal.x, clipNormal.y, clipNormal.z, -9);
  const shared = {
    uClip: { value: clip },
    uThermal: { value: 0 },
    uRim: { value: 0.55 },
    uPaper: { value: 0 },
    uHeat: { value: Array.from({ length: HEAT_COUNT }, () => new Vector4(0, 0, 0, 0)) },
    uHeatSigma: { value: new Array(HEAT_COUNT).fill(0.3) },
  };

  const overlayMat = (mode, extra) => new ShaderMaterial({
    vertexShader: OVERLAY_VERT, fragmentShader: OVERLAY_FRAG,
    uniforms: { uClip: shared.uClip, uColor: { value: ACCENT }, uHot: { value: HIGHLIGHT }, uMode: { value: mode } },
    ...extra,
  });
  const xrayMat = overlayMat(0, { transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
  const wireMat = overlayMat(1, { transparent: true, wireframe: true, depthWrite: false });
  const fillMat = overlayMat(2, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });

  // versión en tinta para el tema claro (colores en sRGB directo: este sombreador escribe el valor tal cual)
  const ink = (mode, color, hot, extra) => { const m = overlayMat(mode, extra); m.uniforms.uColor.value = new Color(...color); m.uniforms.uHot.value = new Color(...hot); return m; };
  const BLUE = [0.04, 0.39, 0.72], DEEP = [0.02, 0.2, 0.42]; // #0A64B8 (azul de datos en claro) y su tono oscuro
  const xrayInk = ink(3, BLUE, DEEP, { transparent: true, depthWrite: false, side: DoubleSide });
  const wireInk = ink(4, BLUE, DEEP, { transparent: true, wireframe: true, depthWrite: false });
  const fillInk = ink(5, BLUE, DEEP, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });

  // ---- modelo ----
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await new Promise((resolve, reject) => {
    loader.load(modelUrl, resolve, (e) => onProgress?.(e.total ? e.loaded / e.total : 0), reject);
  });
  const root = gltf.scene;
  root.updateMatrixWorld(true);

  const box = new Box3().setFromObject(root);
  const center = box.getCenter(new Vector3());
  const size = box.getSize(new Vector3());
  const radius = size.length() / 2;
  const halfHeight = size.y / 2;

  // Hélices: pivote en su centro para poder girarlas.
  const props = [];
  for (const node of root.children.slice()) {
    if (!node.name.startsWith('x500v2_propeller')) continue;
    const c = new Box3().setFromObject(node).getCenter(new Vector3());
    const pivot = new Group();
    pivot.name = node.name; node.name += '_mesh';
    pivot.position.copy(c);
    root.add(pivot);
    pivot.attach(node);
    props.push({ pivot, dir: Math.sign((c.x - center.x) * (c.z - center.z)) || 1 });
  }
  root.updateMatrixWorld(true);

  // Explosión procedural: separación radial + capas verticales (no usa el bake de Unity).
  const parts = [];
  const tmpBox = new Box3();
  for (const node of root.children) {
    const c = tmpBox.setFromObject(node).getCenter(new Vector3());
    const rel = c.clone().sub(center);
    const fastener = /^GB70|_PRIM$/.test(node.name);
    const off = new Vector3(rel.x * 0.72, 0, rel.z * 0.72);
    off.y = Math.sign(rel.y) * radius * 0.85 * Math.pow(Math.abs(rel.y) / halfHeight, 0.62);
    if (fastener) { off.multiplyScalar(1.14); off.y += Math.sign(rel.y || 1) * radius * 0.09; }
    parts.push({
      node, base: node.position.clone(), off, localCenter: node.worldToLocal(c.clone()),
      delay: 0.34 * (1 - Math.min(1, rel.length() / radius)),
    });
  }

  // Materiales sólidos: recorte de escáner + mezcla térmica + selección inyectados en el PBR original.
  // Cada material lleva su propio uniforme uSel; el programa se comparte (misma customProgramCacheKey).
  const meshes = [];
  root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  function patchMaterial(mat) {
    const sel = { value: new Vector2(0, 0) };
    mat.userData.twinSel = sel;
    mat.envMapIntensity = 1;
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, shared);
      shader.uniforms.uSel = sel;
      shader.vertexShader = 'varying vec3 vTwinW;\n' + shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\n  vTwinW = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );
      shader.fragmentShader = THERMAL_HEAD + '\n' + shader.fragmentShader
        .replace('void main() {', 'void main() {\n  if (dot(vTwinW, uClip.xyz) < uClip.w) discard;')
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n' + THERMAL_MIX);
    };
    mat.customProgramCacheKey = () => 'twinsight-landing';
    return mat;
  }
  // Grupos de selección: cada malla hereda el grupo del nodo raíz del que cuelga. Un material por (grupo, material original).
  const groupMats = new Map(); // idGrupo → Set de materiales
  const pickables = [];
  if (groups) {
    const clones = new Map();
    for (const p of parts) {
      const g = groups[p.node.name];
      if (!g) continue;
      p.node.traverse((o) => {
        if (!o.isMesh) return;
        const key = g + '|' + o.material.uuid;
        if (!clones.has(key)) clones.set(key, patchMaterial(o.material.clone()));
        o.material = clones.get(key);
        o.userData.group = g;
        if (!groupMats.has(g)) groupMats.set(g, new Set());
        groupMats.get(g).add(o.material);
        pickables.push(o);
      });
    }
  }
  const patched = new Set();
  for (const m of meshes) {
    if (patched.has(m.material) || m.material.userData.twinSel) continue;
    patched.add(m.material);
    patchMaterial(m.material);
  }
  const overlays = meshes.map((m) => {
    const fill = new Mesh(m.geometry, fillMat); fill.visible = false;
    const ov = new Mesh(m.geometry, wireMat); ov.visible = false;
    ov.renderOrder = 2;
    m.add(fill, ov);
    return { fill, ov };
  });

  const model = new Group();
  model.add(root);
  root.position.copy(center).multiplyScalar(-1);
  model.scale.setScalar(1 / radius);
  const rig = new Group();
  rig.add(model);
  scene.add(rig);
  const groundY = (box.min.y - center.y) / radius - 0.03;

  // Fuentes de calor de la vista térmica ilustrativa: motores, batería y controlador.
  const find = (prefix) => parts.find((p) => p.node.name.startsWith(prefix));
  const heat = [
    ...parts.filter((p) => p.node.name.startsWith('DJ-2216-KV880')).slice(0, 4).map((p, i) => ({ p, w: 0.9, sigma: 0.2, phase: i * 1.7 })),
    { p: find('x500v2_battery_PROXY'), w: 0.42, sigma: 0.26, phase: 0 },
    { p: find('PCB-PM06') ?? find('DIKE-PIXHAWK6C'), w: 0.34, sigma: 0.14, phase: 2 },
  ].filter((h) => h.p).slice(0, HEAT_COUNT);
  heat.forEach((h, i) => { shared.uHeatSigma.value[i] = h.sigma; });

  const nose = new Vector3(0, 0, -1);
  const front = find('ZHIJIA-CAMERA');
  if (front) {
    // el modelo ya está centrado y escalado: basta el signo del eje dominante
    scene.updateMatrixWorld(true);
    const rel = front.node.localToWorld(front.localCenter.clone());
    if (Math.abs(rel.x) > Math.abs(rel.z)) nose.set(Math.sign(rel.x), 0, 0); else nose.set(0, 0, Math.sign(rel.z) || -1);
  }
  const up = new Vector3(0, 1, 0);
  const right = new Vector3().crossVectors(nose, up);
  const qPitch = new Quaternion(), qRoll = new Quaternion(), qId = new Quaternion();

  const anchors = ANCHORS.map((a) => ({ id: a.id, part: find(a.match) })).filter((a) => a.part);

  // ---- suelo, hoja de escáner y estela ----
  const grid = new Mesh(
    new PlaneGeometry(18, 18),
    new ShaderMaterial({
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: GRID_FRAG,
      uniforms: { uOff: { value: { x: 0, y: 0 } }, uAlpha: { value: 0 }, uColor: { value: new Color('#858C94') } }, // token --ts-color-text-tertiary: rejilla neutra (v3)
      transparent: true, depthWrite: false,
    }),
  );
  grid.rotation.x = -Math.PI / 2;
  grid.position.y = groundY;
  grid.renderOrder = -1;
  scene.add(grid);

  const trailPts = Array.from({ length: TRAIL_POINTS }, () => new Vector3());
  const trailPos = new Float32Array(TRAIL_POINTS * 2 * 3);
  const trailCol = new Float32Array(TRAIL_POINTS * 2 * 4); // con alfa: en claro la estela es tinta que se desvanece
  const trailLen = new Float32Array(TRAIL_POINTS);
  const trailIdx = [];
  for (let k = 0; k < TRAIL_POINTS - 1; k++) trailIdx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
  const trailGeo = new BufferGeometry();
  trailGeo.setAttribute('position', new BufferAttribute(trailPos, 3));
  trailGeo.setAttribute('color', new BufferAttribute(trailCol, 4));
  trailGeo.setIndex(trailIdx);
  const trail = new Mesh(trailGeo, new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }));
  trail.frustumCulled = false;
  trail.visible = false;
  scene.add(trail);

  // ---- estado ----
  const target = { ...DEFAULT_STATE };
  const cur = { ...DEFAULT_STATE };
  let segments = [{ x0: 0, x1: 1, look: 'solid' }]; // franjas de pantalla (0…1) y su aspecto
  let lastExplode = -1;
  let pointer = { x: 0, y: 0 };
  const pcur = { x: 0, y: 0 };
  let userAz = 0, userVel = 0, dragging = false;
  let flight = null; // { frames, index }
  let propAngle = 0;
  let width = 1, height = 1, aspect = 1;
  let running = true, visible = true;
  let pixelCap = Math.min(window.devicePixelRatio || 1, matchMedia('(pointer: coarse)').matches ? 1.5 : 2);
  if (software) pixelCap = Math.min(pixelCap, 0.75);
  let slowFrames = 0, measured = 0;

  // ---- selección de piezas ----
  // selId: grupo elegido (resaltado, el resto atenuado); hoverId: vista previa suave al pasar el ratón.
  let selId = null, hoverId = null, throughId = null;
  const selAnim = new Map([...groupMats.keys()].map((g) => [g, { x: 0, y: 0 }]));
  function updateSelection(dt) {
    if (!selAnim.size) return;
    const k = 1 - Math.exp(-dt * (reducedMotion ? 18 : 10));
    for (const [g, a] of selAnim) {
      let tx = 0, ty = 0;
      if (selId) { ty = g === selId ? 1 : 0; tx = g === selId ? 0 : 1; }
      else if (hoverId === g) ty = 0.3;
      if (Math.abs(tx - a.x) < 0.002 && Math.abs(ty - a.y) < 0.002) { if (a.x === tx && a.y === ty) continue; a.x = tx; a.y = ty; } else { a.x += (tx - a.x) * k; a.y += (ty - a.y) * k; }
      for (const m of groupMats.get(g)) m.userData.twinSel.value.set(a.x, a.y);
    }
  }
  /** Centro de un grupo de piezas en la escena (con el dron quieto y centrado), o null. */
  const centerSum = new Vector3(), centerOne = new Vector3();
  function groupCenter(id) {
    let n = 0;
    centerSum.set(0, 0, 0);
    for (const mesh of pickables) {
      if (mesh.userData.group !== id) continue;
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
      mesh.updateWorldMatrix(true, false);
      centerSum.add(mesh.localToWorld(centerOne.copy(mesh.geometry.boundingSphere.center)));
      n++;
    }
    return n ? centerSum.multiplyScalar(1 / n) : null;
  }

  // ---- encuadre de componentes: el dron llena el hueco que dejan los textos ----
  let cloud = null;
  /** Vértices de cada malla, uno por celda de la rejilla: bastan para saber hasta dónde llega el dibujo en pantalla. */
  function modelCloud() {
    if (cloud) return cloud;
    const at = new Vector3();
    cloud = meshes.map((mesh) => {
      mesh.updateWorldMatrix(true, false);
      const pos = mesh.geometry.attributes.position, seen = new Set(), list = [];
      for (let i = 0; i < pos.count; i++) {
        at.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        const key = Math.round(at.x / 0.025) + ',' + Math.round(at.y / 0.025) + ',' + Math.round(at.z / 0.025);
        if (seen.has(key)) continue;
        seen.add(key);
        list.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      }
      return { mesh, local: Float32Array.from(list) };
    });
    return cloud;
  }
  /**
   * Cámara que deja el dron lo más grande posible en un hueco de la pantalla (px del lienzo).
   * view: { az, el, explode, fov } · box: { width (ancho buscado), left, right, top, bottom, avoid: [[x0, y0, x1, y1]] (textos y flechas) }.
   * Devuelve { dist, sx, sy } para setState.
   */
  function frameBox(view, box) {
    const clouds = modelCloud();
    applyExplode(view.explode);
    for (const p of props) p.pivot.rotation.y = 0; // las hélices quietas en componentes: el encuadre es el que se ve
    let total = 0;
    for (const c of clouds) total += c.local.length / 3;
    const pts = new Float32Array(total * 3), at = new Vector3();
    let n = 0;
    for (const c of clouds) {
      c.mesh.updateWorldMatrix(true, false);
      for (let i = 0; i < c.local.length; i += 3) {
        at.set(c.local[i], c.local[i + 1], c.local[i + 2]).applyMatrix4(c.mesh.matrixWorld);
        pts[n++] = at.x; pts[n++] = at.y; pts[n++] = at.z;
      }
    }
    applyExplode(cur.explode);
    const sa = Math.sin(view.az), ca = Math.cos(view.az), se = Math.sin(view.el), ce = Math.cos(view.el);
    const half = MathUtils.degToRad(view.fov / 2), focal = height / 2 / Math.tan(half);
    const xy = new Float32Array(total * 2);
    let x0 = 0, x1 = 0, y0 = 0, y1 = 0;
    const project = (d) => {
      x0 = y0 = Infinity; x1 = y1 = -Infinity;
      for (let i = 0; i < total; i++) {
        const x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2];
        const depth = Math.max(0.05, d - (x * sa * ce + y * se + z * ca * ce));
        const px = ((x * ca - z * sa) / depth) * focal;
        const py = -((-x * se * sa + y * ce - z * se * ca) / depth) * focal;
        xy[i * 2] = px; xy[i * 2 + 1] = py;
        if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py;
      }
    };
    const clear = (cx, cy) => {
      for (const [ax, ay, bx, by] of box.avoid) {
        if (bx < cx + x0 || ax > cx + x1 || by < cy + y0 || ay > cy + y1) continue;
        for (let i = 0; i < total; i++) {
          const x = cx + xy[i * 2], y = cy + xy[i * 2 + 1];
          if (x > ax && x < bx && y > ay && y < by) return false;
        }
      }
      return true;
    };
    /** Dónde se pone el centro de la cámara para que quepa a la distancia d, o null. */
    const place = (d) => {
      project(d);
      if (x1 - x0 > Math.min(box.width, box.right - box.left) || y1 - y0 > box.bottom - box.top) return null;
      const cx = (box.left + box.right) / 2 - (x0 + x1) / 2;
      const min = box.top - y0, max = box.bottom - y1, mid = (min + max) / 2;
      for (let off = 0; off <= (max - min) / 2 + 6; off += 6) {
        for (const cy of off ? [mid - off, mid + off] : [mid]) if (cy >= min - 0.5 && cy <= max + 0.5 && clear(cx, cy)) return { d, cx, cy };
      }
      return null;
    };
    let near = 1.2, far = 60, best = null;
    for (let i = 0; i < 16; i++) {
      const d = Math.sqrt(near * far), fit = place(d);
      if (fit) { best = fit; far = d; } else near = d;
    }
    if (!best) return null;
    const fitDist = 1 / Math.sin(Math.min(half, Math.atan(Math.tan(half) * aspect)));
    return { dist: best.d / fitDist, sx: best.cx / width - 0.5, sy: best.cy / height - 0.5 };
  }
  // Rayo cámara → modelo, a mano (el paquete de three no trae Raycaster): esfera envolvente y Möller–Trumbore.
  // Solo se llama al hacer clic o, con límite de frecuencia, al pasar el ratón; nunca por cuadro.
  const pickInv = new Matrix4(), pickO = new Vector3(), pickD = new Vector3(), pickE1 = new Vector3(), pickE2 = new Vector3();
  const pickP = new Vector3(), pickQ = new Vector3(), pickT = new Vector3(), pickA = new Vector3(), pickB = new Vector3(), pickC = new Vector3();
  function pickGroup(clientX, clientY) {
    if (!pickables.length) return null;
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const ox = camera.position.x, oy = camera.position.y, oz = camera.position.z;
    pickD.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1, 0.5).unproject(camera).sub(camera.position).normalize();
    let best = Infinity, hit = null;
    for (const mesh of pickables) {
      const geo = mesh.geometry;
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      pickInv.copy(mesh.matrixWorld).invert();
      pickO.set(ox, oy, oz).applyMatrix4(pickInv);
      const dx = pickD.x, dy = pickD.y, dz = pickD.z;
      // dirección local sin normalizar: el parámetro t sigue siendo el del mundo
      const ld = pickT.set(ox + dx, oy + dy, oz + dz).applyMatrix4(pickInv).sub(pickO);
      const s = geo.boundingSphere;
      const cx = s.center.x - pickO.x, cy = s.center.y - pickO.y, cz = s.center.z - pickO.z;
      const dd = ld.lengthSq();
      const tc = (cx * ld.x + cy * ld.y + cz * ld.z) / dd;
      const d2 = cx * cx + cy * cy + cz * cz - tc * tc * dd;
      if (d2 > s.radius * s.radius) continue;
      const pos = geo.attributes.position, idx = geo.index;
      const n = idx ? idx.count : pos.count;
      for (let i = 0; i < n; i += 3) {
        const ia = idx ? idx.getX(i) : i, ib = idx ? idx.getX(i + 1) : i + 1, ic = idx ? idx.getX(i + 2) : i + 2;
        pickA.fromBufferAttribute(pos, ia); pickB.fromBufferAttribute(pos, ib); pickC.fromBufferAttribute(pos, ic);
        pickE1.subVectors(pickB, pickA); pickE2.subVectors(pickC, pickA);
        pickP.crossVectors(ld, pickE2);
        const det = pickE1.dot(pickP);
        if (Math.abs(det) < 1e-12) continue;
        const inv = 1 / det;
        pickQ.subVectors(pickO, pickA);
        const u = pickQ.dot(pickP) * inv;
        if (u < 0 || u > 1) continue;
        pickQ.cross(pickE1);
        const w = ld.dot(pickQ) * inv;
        if (w < 0 || u + w > 1) continue;
        const t = pickE2.dot(pickQ) * inv;
        if (t > 1e-5 && t < best) { best = t; hit = mesh.userData.group; }
      }
    }
    return hit;
  }

  // ---- sección Gazebo (datos, vídeo y ventana en gazebo.js / gazebo-ventana.js) ----
  // Una ventana PEQUEÑA de simulador (marco estilizado en un lienzo 2D + el vídeo real recortado encima) es un plano de la escena,
  // clavado al recuadro #gzFrame del DOM. El gemelo vuela alrededor, grande y más cerca del espectador, copiando el vuelo; nunca tapa
  // al dron del vídeo. La ventana se inclina unos grados con el puntero y el scroll.
  let gzShade = 0.55, gzLayer = null, gzOn = false, twinAlpha = 1, twinMats = null;
  const gzRoot = new Group();
  gzRoot.visible = false;
  scene.add(gzRoot);
  const gzChrome = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ toneMapped: false, transparent: true, depthWrite: true }));
  gzChrome.renderOrder = -3;
  const gzPlane = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ toneMapped: false, transparent: true, depthWrite: true }));
  gzPlane.renderOrder = -2;
  const gzBack = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ color: new Color('#000000'), transparent: true, depthWrite: false, toneMapped: false }));
  gzBack.renderOrder = -4; // sombra dura (sin desenfoque) desplazada: la ventana flota delante del fondo
  gzRoot.add(gzBack, gzChrome, gzPlane);
  const gzCam = new Vector3(), gzP0 = new Matrix4(), gzP1 = new Matrix4(), gzPos = new Vector3(), gzRel = new Vector3();
  const gzTilt = new Quaternion(), gzEuler = new Euler();
  const gzRay = new Vector3(), gzAxis = new Vector3(0, 0, -1), gzQRay = new Quaternion(), gzQAbove = new Quaternion(), gzXAxis = new Vector3(1, 0, 0);
  let gzBuilt = false;
  function setTwinAlpha(a) {
    if (Math.abs(a - twinAlpha) < 1e-3) return;
    if (!twinMats) twinMats = [...new Set(meshes.map((m) => m.material))].map((m) => ({ m, tr: m.transparent, op: m.opacity, sp: m.forceSinglePass }));
    const on = a < 0.999;
    for (const o of twinMats) {
      const tr = on || o.tr;
      // forceSinglePass: un material transparente de doble cara se dibujaría en dos pasadas y three lo recompilaría en cada una
      if (o.m.transparent !== tr) { o.m.transparent = tr; o.m.forceSinglePass = on || o.sp; o.m.needsUpdate = true; }
      o.m.opacity = o.op * a;
    }
    twinAlpha = a;
  }
  function gazeboOff() {
    if (!gzOn) return;
    gzOn = false;
    gzRoot.visible = false;
    rig.visible = true;
    rig.position.x = rig.position.z = 0;
    rig.scale.setScalar(1);
    setTwinAlpha(1);
  }
  // unidades de la ventana: el vídeo recortado mide 2·crop.hw de ancho; la ventana, W veces eso (ventanaLayout)
  let gzWin = null;
  function buildGazebo(L) {
    const vw = 2 * L.crop.hw, V = L.ventana;
    gzWin = { W: V.W * vw, H: V.H * vw, vx: V.vx * vw, vy: V.vy * vw };
    gzChrome.scale.set(gzWin.W, gzWin.H, 1);
    gzChrome.position.z = -0.004;
    gzChrome.material.map = L.chrome();
    gzChrome.material.needsUpdate = true;
    gzPlane.scale.set(vw, 2 * L.crop.hh, 1);
    gzPlane.position.set(gzWin.vx, gzWin.vy, 0);
    gzBack.scale.set(gzWin.W, gzWin.H, 1);
    gzBack.position.set(gzWin.W * 0.03, -gzWin.H * 0.045, -0.12);
    gzBuilt = true;
  }
  // La sección anterior y la siguiente tapan la escena, así que al entrar en Gazebo la cámara ya está en su sitio y la ventana solo se
  // funde, clavada a su recuadro. La mezcla de cámaras queda para cuando la app se abre desde aquí (target.aim): allí el dron no se corta.
  function applyGazebo(gz, dt) {
    const g = target.aim > 0.5 ? gz : 1, fade = target.aim > 0.5 ? gz : MathUtils.smoothstep(gz, 0.05, 0.6);
    const s = gzLayer.sample(dt);
    if (!s) { gazeboOff(); return; }
    gzOn = true;
    const L = gzLayer, p = L.params(), cr = L.crop;
    if (!gzBuilt) buildGazebo(L);
    const r = L.rect();
    const ok = r && r.width > 0;
    const cx = ok ? r.left + r.width / 2 : width / 2, cy = ok ? r.top + r.height / 2 : height * 0.75;
    const ppu = (ok ? r.width : 360) / gzWin.W; // píxeles por unidad de escena a la distancia del plano
    // centro de la ventana en el espacio de la cámara de Gazebo (unidades a la distancia D)
    const wcx = cr.cx - gzWin.vx, wcy = cr.cy - gzWin.vy;
    // «cabeza» del espectador: puntero + posición de la ventana en la pantalla + vaivén lento. La ventana queda clavada al recuadro
    // del DOM (proyección descentrada); el gemelo, más cerca, se desplaza respecto a ella: así se ve que está delante.
    const scrollN = cy / height - 0.5;
    const sway = reducedMotion ? 0 : p.vaiven;
    const hx = reducedMotion ? 0 : p.paralaje * pcur.x + sway * Math.sin(time * 0.31);
    const hy = reducedMotion ? 0 : p.paralaje * (0.9 * scrollN - 0.5 * pcur.y) + sway * 0.4 * Math.sin(time * 0.23);
    gzCam.set(GZ_ORIGIN.x + hx, GZ_ORIGIN.y + hy, GZ_ORIGIN.z);
    const n = camera.near, f = n / L.D;
    gzP1.makePerspective((-hx + wcx - cx / ppu) * f, (-hx + wcx + (width - cx) / ppu) * f, (-hy + wcy + cy / ppu) * f, (-hy + wcy - (height - cy) / ppu) * f, n, camera.far);
    gzP0.copy(camera.projectionMatrix);
    const e0 = gzP0.elements, e1 = gzP1.elements, e = camera.projectionMatrix.elements;
    for (let i = 0; i < 16; i++) e[i] = e0[i] + (e1[i] - e0[i]) * g;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.position.lerp(gzCam, g);
    camera.quaternion.slerp(qId, g);

    // inclinación de la ventana: mira un poco hacia el puntero; con el scroll se ve desde arriba o desde abajo. Tope en grados.
    const tmax = reducedMotion ? 0 : MathUtils.degToRad(p.inclinacion);
    gzEuler.set(MathUtils.clamp(tmax * (0.6 * pcur.y - 0.8 * scrollN), -tmax, tmax), MathUtils.clamp(tmax * pcur.x, -tmax, tmax), 0);
    gzTilt.setFromEuler(gzEuler);
    gzRoot.visible = true;
    gzRoot.position.set(GZ_ORIGIN.x + wcx, GZ_ORIGIN.y + wcy, GZ_ORIGIN.z - L.D);
    gzRoot.quaternion.copy(gzTilt);

    const tex = L.texture();
    if (gzPlane.material.map !== tex) { gzPlane.material.map = tex; gzPlane.material.needsUpdate = true; }
    gzPlane.visible = !!tex;
    gzPlane.material.opacity = fade;
    gzPlane.material.transparent = fade < 0.999;
    gzChrome.material.opacity = fade;
    gzChrome.material.transparent = fade < 0.999;
    gzBack.material.opacity = gzShade * fade;

    // ── gemelo ── posición en pantalla a partir de la del dron en el vídeo (gazebo-config.js → gemelo), tamaño según la cercanía.
    const KX = 0.9, KY = 0.55; // silueta aproximada: media anchura 0,9·r, media altura 0,55·r (el dron es ancho y bajo)
    const fpx = ppu * L.D;
    const winW = gzWin.W * ppu, winH = gzWin.H * ppu;
    // dron del vídeo en pantalla (su caja), a partir de la posición normalizada en el recorte
    const vidL = cx + (gzWin.vx - cr.hw) * ppu, vidT = cy - (gzWin.vy + cr.hh) * ppu, vidW = 2 * cr.hw * ppu, vidH = 2 * cr.hh * ppu;
    const xe = vidL + (s.nx + 1) / 2 * vidW, ye = vidT + (s.ny + 1) / 2 * vidH;
    const rE = s.rVid * (vidW / (L.cropPx.x1 - L.cropPx.x0)); // px de pantalla
    const short = Math.min(width, height);
    let rPx = Math.min(p.radioMax * short, p.tamBase * short * Math.pow(1 / Math.max(s.rho, p.rhoMin), p.crecimiento));
    let sx = cx + p.desvioX * winW + p.ampX * s.nx * winW / 2;
    let sy = cy - p.elevacion * winH + p.ampY * s.ny * winH / 2;
    // arriba: la barra de navegación y, en móvil, el título de la sección (el gemelo no se mete debajo del texto)
    const hr = width <= 860 ? L.headRect?.() : null;
    const top = Math.max(56 + 8, hr && hr.bottom > 0 && hr.bottom < cy ? hr.bottom + 8 : 0), m = 8;
    // dentro de la pantalla: primero en tamaño (que quepa), luego en posición
    rPx = Math.min(rPx, (width - 2 * m) / (2 * KX), (height - top - m) / (2 * KY));
    sx = MathUtils.clamp(sx, m + KX * rPx, width - m - KX * rPx);
    sy = MathUtils.clamp(sy, top + KY * rPx, height - m - KY * rPx);
    // sin tapar al dron del vídeo (si se ve en el recorte): si las cajas se cruzan, el gemelo sube; si arriba no cabe, se encoge
    const dVis = xe + KX * rE > vidL && xe - KX * rE < vidL + vidW && ye + KY * rE > vidT && ye - KY * rE < vidT + vidH;
    // margen: fijo + proporcional al tamaño del dron del vídeo (la altura del EKF difiere de la real hasta ~0,5 m: de cerca son px)
    const gap = p.sinSolape + (p.margenEKF ?? 0) * rE;
    const dTop = Math.max(vidT, ye - KY * rE) - gap;
    const crosses = () => dVis && sx + KX * rPx > xe - KX * rE - gap && sx - KX * rPx < xe + KX * rE + gap && sy + KY * rPx > dTop;
    if (crosses()) {
      sy = dTop - KY * rPx;
      if (sy - KY * rPx < top) { rPx = Math.max(6, (dTop - top) / (2 * KY)); sy = top + KY * rPx; }
    }
    // profundidad del gemelo (delante de la ventana; más cerca cuanto más se acerca el dron a la cámara de Gazebo)
    const z = Math.max(0.05, -s.pos.z);
    const scale = (rPx * z) / fpx;
    gzRel.set(((sx - cx) / ppu + wcx) * z / L.D, (-(sy - cy) / ppu + wcy) * z / L.D, -z);
    const u = (L.ultimo ??= {}); // para afinar y para la prueba de solape (?gzdebug); sin crear objetos por cuadro
    u.g = g; u.z = z; u.rPx = rPx; u.rE = rE; u.xe = xe; u.ye = ye; u.sx = sx; u.sy = sy; u.kx = KX; u.ky = KY; u.dVis = dVis;
    u.video = [vidL, vidT, vidW, vidH]; u.frame = ok ? [r.left, r.top, r.width, r.height] : null;

    const gIn = target.aim > 0.5 ? MathUtils.smoothstep(g, 0.85, 1) : MathUtils.smoothstep(gz, 0.4, 0.9), gOut = 1 - MathUtils.smoothstep(g, 0, 0.4);


    // gemelo en el espacio de la cámara de Gazebo, delante de la ventana. En la transición no viaja entre las dos poses (la cámara
    // lo atravesaría y llenaría la pantalla): se desvanece en la de los capítulos y aparece en la de Gazebo.
    rig.position.x = 0; rig.position.z = 0;
    rig.visible = gIn > 0.001 || gOut > 0.001;
    if (gIn > 0.001) {
      rig.position.copy(gzPos.copy(GZ_ORIGIN).add(gzRel));
      // El gemelo vuela lejos del eje óptico (encima de la ventana) y muy cerca: con la perspectiva se vería desde abajo y de lado.
      // Se gira para que la cámara lo vea como lo vería si estuviera en el eje (de frente) y un poco desde arriba (vistaDesdeArriba).
      gzRay.copy(rig.position).sub(gzCam).normalize();
      gzQRay.setFromUnitVectors(gzAxis, gzRay);
      gzQAbove.setFromAxisAngle(gzXAxis, MathUtils.degToRad(p.vistaDesdeArriba ?? 0));
      rig.quaternion.copy(gzQRay).multiply(gzQAbove).multiply(s.quat);
      rig.scale.setScalar(scale);
      setTwinAlpha(s.alpha * gIn);
    } else {
      rig.scale.setScalar(1);
      setTwinAlpha(gOut);
    }
    return s;
  }

  const v = new Vector3();
  const v2 = new Vector3();
  const originN = center.clone().multiplyScalar(-1 / radius); // origen del GLB en la escena normalizada
  const camTarget = new Vector3();

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    width = w; height = h; aspect = w / h;
    renderer.setPixelRatio(pixelCap);
    renderer.setSize(w, h, false);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }

  function fitDistance() {
    const half = MathUtils.degToRad(cur.fov / 2);
    const horizontal = Math.atan(Math.tan(half) * aspect);
    return 1 / Math.sin(Math.min(half, horizontal));
  }

  function applyExplode(e) {
    if (Math.abs(e - lastExplode) < 1e-4) return;
    lastExplode = e;
    for (const p of parts) {
      const k = smooth((e - p.delay) / 0.66);
      p.node.position.copy(p.base).addScaledVector(p.off, k);
    }
  }

  const INK = new Color('#0C0D0E'), GRID_GREY = new Color('#858C94');
  /** Prepara los materiales para un aspecto. El corte de los sombreadores hace el cambio: con w = −9 solo se ve el macizo; con 9, solo la capa. */
  function applyLook(look) {
    const over = look === 'wire' || look === 'xray';
    const bright = look === 'paper' || (light && look !== 'app'); // ¿el fondo de esta franja es claro?
    clip.w = over ? 9 : -9;
    for (const o of overlays) {
      o.ov.visible = over; o.fill.visible = look === 'wire';
      if (over) o.ov.material = look === 'xray' ? (bright ? xrayInk : xrayMat) : bright ? wireInk : wireMat;
      o.fill.material = bright ? fillInk : fillMat;
    }
    shared.uThermal.value = look === 'thermal' ? 1 : 0;
    shared.uRim.value = bright ? 0 : 0.55; // la luz de contorno celeste solo hace falta sobre negro
    shared.uPaper.value = bright ? 1 : 0;
    rim.intensity = bright ? 0.6 : 3.2;
    grid.material.uniforms.uColor.value = bright ? INK : GRID_GREY;
    grid.material.uniforms.uAlpha.value = cur.grid * (bright && look !== 'paper' ? 0.26 : 0.42); // sobre el lienzo claro la tinta pesa más
  }
  /** Lo que no depende de la franja: mezcla de la estela y sombra de la ventana de Gazebo. */
  function applyTheme() {
    trail.material.blending = light ? NormalBlending : AdditiveBlending;
    gzShade = light ? 0.2 : 0.55;
  }
  /** Piezas que van por dentro (módulo de potencia, placa inferior, tornillería): segunda pasada solo con ellas, sin lo que las tapa. */
  function drawThrough() {
    renderer.autoClear = false;
    renderer.clearDepth();
    camera.layers.set(1);
    renderer.render(scene, camera);
    camera.layers.set(0);
    renderer.autoClear = true;
  }
  function renderSegments() {
    const pr = renderer.getPixelRatio(), snap = (x) => Math.round(x * width * pr) / pr; // el corte cae en un píxel entero
    const many = segments.length > 1;
    renderer.setScissorTest(many);
    for (const g of segments) {
      if (many) { const a = snap(g.x0), b = snap(g.x1); if (b - a <= 0) continue; renderer.setScissor(a, 0, b - a, height); }
      applyLook(g.look);
      renderer.render(scene, camera);
      if (throughId && throughId === selId) drawThrough();
    }
    renderer.setScissorTest(false);
  }

  function updateFlight(w, dt, time) {
    if (!flight || w < 0.002) {
      rig.quaternion.identity();
      rig.position.y = reducedMotion ? 0 : Math.sin(time * 1.1) * 0.012;
      trail.visible = false;
      grid.material.uniforms.uOff.value.x = 0; grid.material.uniforms.uOff.value.y = 0;
      grid.position.y = groundY;
      return;
    }
    const { frames } = flight;
    const n = frames.length;
    const fi = ((flight.index % n) + n) % n;
    const i0 = Math.floor(fi), i1 = (i0 + 1) % n, t = fi - i0;
    const a = frames[i0], b = i1 === 0 ? a : frames[i1];
    const L = (k) => a[k] + (b[k] - a[k]) * t;
    const roll = MathUtils.degToRad(L(0)), pitch = MathUtils.degToRad(L(1));
    const yaw = MathUtils.degToRad(a[2]);
    // cabeceo positivo levanta el morro; alabeo positivo baja el lado derecho
    qPitch.setFromAxisAngle(right, pitch); qRoll.setFromAxisAngle(nose, roll);
    rig.quaternion.copy(qId).slerp(qPitch.multiply(qRoll), w);
    rig.position.y = 0;
    const north = L(3), east = L(4), alt = L(5);
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    // Estela tipo cometa: solo el último tramo recorrido (longitud acotada), fina y que se desvanece.
    // Posiciones anteriores relativas a la actual, en el marco del morro (adelante / derecha / arriba).
    let count = 0, length = 0;
    for (let k = 0; k < TRAIL_POINTS; k++) {
      const idx = i0 - k;
      if (idx < 0) break;
      const f = frames[idx];
      const dn = k === 0 ? 0 : f[3] - north, de = k === 0 ? 0 : f[4] - east, da = k === 0 ? 0 : f[5] - alt;
      const fwd = dn * cy + de * sy, rgt = -dn * sy + de * cy;
      trailPts[k].set(0, 0, 0).addScaledVector(nose, fwd * UNITS_PER_METRE).addScaledVector(right, rgt * UNITS_PER_METRE);
      trailPts[k].y = da * UNITS_PER_METRE;
      if (k > 0) length += trailPts[k].distanceTo(trailPts[k - 1]);
      trailLen[k] = length;
      count++;
      if (length > TRAIL_LENGTH) break;
    }
    for (let k = 0; k < count; k++) {
      const p = trailPts[k];
      const frac = Math.min(1, trailLen[k] / TRAIL_LENGTH);
      const tan = v.copy(trailPts[Math.min(count - 1, k + 1)]).sub(trailPts[Math.max(0, k - 1)]);
      const side = tan.cross(v2.copy(camera.position).sub(p)).normalize().multiplyScalar(0.013 * (1 - frac) + 0.0015);
      const o = k * 6;
      trailPos[o] = p.x + side.x; trailPos[o + 1] = p.y + side.y; trailPos[o + 2] = p.z + side.z;
      trailPos[o + 3] = p.x - side.x; trailPos[o + 4] = p.y - side.y; trailPos[o + 5] = p.z - side.z;
      // nace ya fuera del cuerpo del dron y se apaga hacia la cola
      const fade = Math.pow(1 - frac, 1.7) * Math.min(1, trailLen[k] / 0.5) * w;
      for (let j = 0; j < 2; j++) {
        const c = k * 8 + j * 4;
        if (light) { trailCol[c] = 0.003; trailCol[c + 1] = 0.12; trailCol[c + 2] = 0.48; trailCol[c + 3] = fade; }
        else { trailCol[c] = 0.55 * fade; trailCol[c + 1] = 0.86 * fade; trailCol[c + 2] = fade; trailCol[c + 3] = 1; }
      }
    }
    trailGeo.setDrawRange(0, Math.max(0, count - 1) * 6);
    trailGeo.attributes.position.needsUpdate = true;
    trailGeo.attributes.color.needsUpdate = true;
    trail.visible = count > 2;
    const gf = north * cy + east * sy, gr = -north * sy + east * cy;
    grid.material.uniforms.uOff.value.x = -(nose.x * gf + right.x * gr) * UNITS_PER_METRE * w;
    grid.material.uniforms.uOff.value.y = -(nose.z * gf + right.z * gr) * UNITS_PER_METRE * w;
    grid.position.y = groundY - w * 1.9;
  }

  let last = performance.now();
  let time = 0;
  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (document.hidden) return;
    if (visible) update(dt); else settle(dt); // tapada por un bloque opaco: no se dibuja, pero la cámara llega a su sitio
  }
  // La cámara siempre sigue al scroll con suavizado: sin él, con «reducir movimiento» activo en el sistema, cada
  // paso de la rueda del ratón era un salto (el scroll «no se veía continuo»). Con movimiento reducido solo es más rápido.
  function settle(dt) {
    const k = 1 - Math.exp(-dt * (reducedMotion ? 9 : 5.5));
    for (const name in cur) cur[name] += (target[name] - cur[name]) * k;
  }

  function update(dt) {
    time += dt;

    // calidad adaptativa: por tandas de 90 cuadros (ignorando los 30 de arranque, que cargan sombreadores), si más
    // del 40 % va lento baja la resolución un escalón (2 → 1,5 → 1 → 0,75). Nunca sube, para no oscilar.
    // No mide mientras se abre la app (aim > 0): cargarla roba cuadros y dejaría la landing borrosa al volver.
    if (dt > 0 && cur.aim < 0.01) {
      measured++;
      if (measured > 30) {
        if (dt > 0.034) slowFrames++;
        if (measured === 120) {
          const step = QUALITY_STEPS.find((q) => q < pixelCap - 0.01);
          if (slowFrames > 36 && step) { pixelCap = step; resize(); }
          measured = 30; slowFrames = 0;
        }
      }
    }

    settle(dt);
    pcur.x += (pointer.x - pcur.x) * (reducedMotion ? 0 : 1 - Math.exp(-dt * 3));
    pcur.y += (pointer.y - pcur.y) * (reducedMotion ? 0 : 1 - Math.exp(-dt * 3));
    if (!dragging) { userAz += userVel; userVel *= 0.92; userAz *= 0.988; }

    const thermal = segments.some((g) => g.look === 'thermal');

    applyExplode(cur.explode);
    updateSelection(dt);
    updateFlight(cur.flight, dt, time);

    const spin = (reducedMotion ? 0 : 1) * (cur.spin * 1.6 + cur.flight * 38 + (thermal ? 9 : 0)) * (1 - smooth(cur.explode * 1.6));
    propAngle += spin * dt;
    for (const p of props) p.pivot.rotation.y = (selId ? 0 : propAngle) * p.dir; // en componentes, quietas

    if (thermal) {
      heat.forEach((h, i) => {
        v.copy(h.p.localCenter); h.p.node.localToWorld(v);
        const pulse = 0.86 + 0.14 * Math.sin(time * 0.9 + h.phase);
        shared.uHeat.value[i].set(v.x, v.y, v.z, h.w * pulse);
      });
    }

    // cámara
    const sway = reducedMotion ? 0 : Math.sin(time * 0.22) * cur.sway;
    const lean = selId ? 0.2 : 1; // en componentes el encuadre va ajustado: el puntero apenas inclina
    const az = cur.az + sway + userAz + pcur.x * 0.16 * lean;
    const el = MathUtils.clamp(cur.el - pcur.y * 0.06 * lean, -0.2, 1.45);
    const d = cur.dist * fitDistance();
    camera.position.set(Math.sin(az) * Math.cos(el) * d, Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d);
    camTarget.copy(originN).multiplyScalar(cur.aim);
    camera.position.add(camTarget);
    camera.lookAt(camTarget);
    camera.fov = cur.fov; // setViewOffset recalcula la proyección a continuación
    camera.setViewOffset(width, height, -cur.sx * width, -cur.sy * height, width, height);

    const gzs = gzLayer && cur.gz > 0.002 ? applyGazebo(Math.min(1, cur.gz), dt) : (gazeboOff(), null);
    if (gzs) { propAngle += gzs.u * gzLayer.spin * cur.gz * dt; for (const p of props) p.pivot.rotation.y = propAngle * p.dir; }

    renderSegments();

    if (onAnchors && cur.labels > 0.02) {
      const out = anchors.map((a) => {
        v.copy(a.part.localCenter); a.part.node.localToWorld(v); v.project(camera);
        return { id: a.id, x: (v.x * 0.5 + 0.5) * width, y: (-v.y * 0.5 + 0.5) * height, hidden: v.z > 1 };
      });
      onAnchors(out, cur.labels);
    } else if (onAnchors) onAnchors(null, 0);
  }

  // Calentamiento, con el lienzo aún invisible: se compila en paralelo todo lo que saldrá al bajar (rayos X, dron semitransparente y
  // ventana de Gazebo) y se dibuja una vez cada aspecto. Sin esto, la primera vez que aparecía cada uno la página se paraba (hasta 1,6 s).
  const nextFrame = () => new Promise((ok) => { const t = setTimeout(ok, 120); requestAnimationFrame(() => { clearTimeout(t); ok(); }); }); // con la pestaña oculta no hay cuadros
  async function warmUp() {
    const t0 = performance.now();
    const warm = new Group(), quad = new PlaneGeometry(1, 1), kinds = new Set();
    warm.visible = false;
    const add = (geo, mat) => warm.add(new Mesh(geo, mat));
    add(meshes[0].geometry, xrayMat);
    for (const m of meshes) {
      const o = m.material, kind = [o.side, !!o.map, !!o.normalMap, !!o.roughnessMap, !!o.metalnessMap, !!o.aoMap, !!o.emissiveMap, o.vertexColors, o.type, Object.keys(m.geometry.attributes)].join();
      if (kinds.has(kind)) continue;
      kinds.add(kind);
      const c = patchMaterial(o.clone());
      c.transparent = true; c.forceSinglePass = true;
      add(m.geometry, c);
    }
    for (const Tex of [Texture, VideoTexture]) for (const transparent of [true, false]) {
      const map = new Tex(Tex === VideoTexture ? document.createElement('video') : undefined);
      map.colorSpace = SRGBColorSpace;
      add(quad, new MeshBasicMaterial({ map, transparent, toneMapped: false }));
    }
    scene.add(warm);
    await Promise.race([renderer.compileAsync(scene, camera), new Promise((ok) => setTimeout(ok, 1500))]);
    const spare = () => performance.now() - t0 < 1500; // en un equipo lento la portada no espera: lo que falte se prepara al aparecer
    if (!software) {
      const keep = segments;
      for (const look of ['paper', 'xray', 'wire', 'thermal']) { if (!spare()) break; await nextFrame(); segments = [{ x0: 0, x1: 1, look }]; update(0); }
      if (spare()) { await nextFrame(); setTwinAlpha(0.5); renderSegments(); setTwinAlpha(1); }
      if (spare()) { await nextFrame(); trail.visible = true; renderSegments(); trail.visible = false; }
      segments = keep;
    }
    scene.remove(warm); // los materiales no se liberan: sus programas quedan listos para los de verdad
  }

  resize();
  applyTheme();
  await warmUp();
  requestAnimationFrame((t) => { last = t; frame(t); });

  return {
    resize,
    setState(next) {
      for (const name in next) if (name in target) target[name] = next[name];
    },
    snap() { Object.assign(cur, target); },
    frame: frameBox,
    groupCenter(id) { return groupCenter(id)?.toArray() ?? null; },
    /** Franjas de la pantalla: [{ x0, x1, look }] con look = paper | solid | wire | xray | thermal | app. */
    setSegments(list) { segments = list; },
    /** Tema de la página: cambia colores y mezclas en el siguiente cuadro. */
    setLight(on) { light = on; applyTheme(); },
    setPointer(x, y) { pointer = { x, y }; },
    drag(dx, active) { dragging = active; if (active) { userAz += dx; userVel = dx; } },
    setFlight(frames) { flight = { frames, index: 0 }; },
    setFlightIndex(i) { if (flight) flight.index = i; },
    setVisible(vis) { visible = vis; },
    /** Capa de la sección Gazebo (gazebo.js): { D, halfW, halfH, sample(dt), texture(), rect(), params(), spin }. */
    setGazebo(layer) { gzLayer = layer; },
    /** Morro del modelo en la escena (vector unitario): lo necesita el mapeo de actitud de la sección Gazebo. */
    noseDir: nose.toArray(),
    /** Resalta un grupo de piezas (id de landing/data/parts.json) y atenúa el resto; null lo quita. */
    select(id, through = false) {
      selId = id && groupMats.has(id) ? id : null;
      throughId = through ? selId : null;
      for (const m of pickables) if (m.userData.group === throughId) m.layers.enable(1); else m.layers.disable(1);
    },
    /** Vista previa suave de un grupo (ratón encima). */
    hover(id) { hoverId = id && groupMats.has(id) ? id : null; },
    /** Grupo bajo un punto de la pantalla (px de cliente) o null. Cuesta un recorrido de mallas: úsese solo en clic o con límite. */
    pick: pickGroup,
    get canSelect() { return groupMats.size > 0; },
    renderNow() { update(0.016); }, // un cuadro inmediato, sin esperar a requestAnimationFrame
    get state() { return cur; },
    /** Radio del modelo en metros (el GLB está en metros): la escena lo normaliza a 1. */
    radiusM: radius,
    /** Caja del modelo en metros, en el marco del GLB. */
    sizeM: size.toArray(),
    stats: { triangles: meshes.reduce((n, m) => n + (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3, 0), parts: parts.length },
    /** true si el navegador dibuja sin tarjeta gráfica (ver isSoftwareRenderer). */
    software,
    /** Escala de píxeles actual (baja sola si el equipo no da abasto). */
    get pixelRatio() { return pixelCap; },
    dispose() { running = false; renderer.dispose(); },
  };
}
