import { useEffect, useRef, useState } from "react";
import * as THREE from "../../vendor/three.module.js";

const DEFAULT_CHIPS = [
  { label: "RATING", value: "2.5 MVA · 33/0.4 kV", tone: "cyan", pos: "top-left" },
  { label: "COOLING", value: "ONAN · 55°C Rise", tone: "red", pos: "top-right" },
  { label: "WINDING", value: "Cu Core · 99.4% Eff", tone: "amber", pos: "bottom-left" },
  { label: "STANDARD", value: "IEC 60076 Validated", tone: "emerald", pos: "bottom-right" },
];

const PART_LABELS = [
  { key: "conservator", text: "Oil Conservator" },
  { key: "bushings", text: "HV / LV Bushings" },
  { key: "cover", text: "Tank Cover" },
  { key: "core", text: "Core & Copper Windings" },
  { key: "radiators", text: "Cooling Radiators" },
  { key: "tank", text: "Main Tank" },
  { key: "base", text: "Base Skids" },
];

// Camera framing padding per placement (bigger = model appears smaller)
const FIT_PADDING = { hero: 1.05, auth: 0.94, dashboard: 1.0, splash: 1.0 };

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function hasWebGLSupport() {
  try {
    const testCanvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (testCanvas.getContext("webgl2") || testCanvas.getContext("webgl")),
    );
  } catch {
    return false;
  }
}

function createNameplateTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#e9edf2";
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 502, 246);

  ctx.fillStyle = "#d9262c";
  ctx.fillRect(10, 10, 492, 58);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 36px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("ELSEWEDY ELECTRIC", 256, 52);

  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 30px Arial, sans-serif";
  ctx.fillText("2500 kVA  ·  33 / 0.4 kV", 256, 118);
  ctx.font = "26px Arial, sans-serif";
  ctx.fillStyle = "#334155";
  ctx.fillText("ONAN  ·  Dyn11  ·  50 Hz", 256, 162);
  ctx.fillText("IEC 60076  ·  SWEDEC AI", 256, 204);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function addEdges(mesh, color, opacity) {
  const lines = new THREE.LineSegments(
    new THREE.EdgesGeometry(mesh.geometry, 25),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity }),
  );
  lines.position.copy(mesh.position);
  lines.rotation.copy(mesh.rotation);
  return lines;
}

/* ------------------------------------------------------------------ */
/* Model: realistic oil-immersed 3-phase distribution transformer      */
/* ------------------------------------------------------------------ */

function buildTransformer() {
  const root = new THREE.Group();
  const parts = [];
  const anchors = {};

  const register = (group, explodeOffset, labelKey, labelPos) => {
    parts.push({
      obj: group,
      base: group.position.clone(),
      offset: new THREE.Vector3(...explodeOffset),
    });
    if (labelKey) {
      const anchor = new THREE.Object3D();
      anchor.position.set(...labelPos);
      group.add(anchor);
      anchors[labelKey] = anchor;
    }
    root.add(group);
  };

  // --- Materials (low metalness so surfaces stay bright without env maps)
  const tankMat = new THREE.MeshStandardMaterial({
    color: 0xc5d0dc, metalness: 0.3, roughness: 0.42, transparent: true,
  });
  const radiatorMat = new THREE.MeshStandardMaterial({
    color: 0xaab7c6, metalness: 0.35, roughness: 0.45, transparent: true,
  });
  const coverMat = new THREE.MeshStandardMaterial({
    color: 0xb3bfcd, metalness: 0.35, roughness: 0.4, transparent: true,
  });
  const redMat = new THREE.MeshStandardMaterial({
    color: 0xd9262c, metalness: 0.15, roughness: 0.4, transparent: true,
  });
  const plateMat = new THREE.MeshStandardMaterial({
    map: createNameplateTexture(), metalness: 0.1, roughness: 0.5, transparent: true,
  });
  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x2f3b4c, metalness: 0.45, roughness: 0.5,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x55606e, metalness: 0.45, roughness: 0.38,
  });
  const copperMat = new THREE.MeshStandardMaterial({
    color: 0xd07a32, metalness: 0.55, roughness: 0.3,
    emissive: 0x6b2a0a, emissiveIntensity: 0.25,
  });
  const insulationMat = new THREE.MeshStandardMaterial({
    color: 0xe8d9b5, metalness: 0, roughness: 0.7,
  });
  const porcelainMat = new THREE.MeshStandardMaterial({
    color: 0xf4f5f7, metalness: 0, roughness: 0.22,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xc9a861, metalness: 0.75, roughness: 0.28,
  });
  const silicaMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b, emissive: 0x7c2d12, emissiveIntensity: 0.35, roughness: 0.4,
    transparent: true, opacity: 0.85,
  });

  const fadeMats = [tankMat, radiatorMat, coverMat, redMat, plateMat];

  // Dimensions (metres-ish)
  const W = 2.0; // tank length (x)
  const H = 1.5; // tank height (y)
  const D = 1.1; // tank depth (z)
  const topY = H / 2;

  /* 1. Base skids ------------------------------------------------- */
  const base = new THREE.Group();
  [-0.42, 0.42].forEach((z) => {
    const skid = new THREE.Mesh(new THREE.BoxGeometry(W + 0.3, 0.14, 0.16), darkSteelMat);
    skid.position.set(0, -topY - 0.11, z);
    base.add(skid);
  });
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(W + 0.06, 0.06, D + 0.06), darkSteelMat);
  plinth.position.set(0, -topY - 0.02, 0);
  base.add(plinth);
  register(base, [0, -0.55, 0], "base", [W / 2 + 0.15, -topY - 0.12, 0.42]);

  /* 2. Main tank: body, stiffener ribs, red band, nameplate, drain valve */
  const tank = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), tankMat);
  tank.add(body);
  const tankEdges = addEdges(body, 0x1e293b, 0.55);
  tank.add(tankEdges);

  // Vertical stiffener ribs on the front face
  [-0.75, 0.75].forEach((x) => {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.06, H - 0.1, 0.05), tankMat);
    rib.position.set(x, 0, D / 2 + 0.025);
    tank.add(rib);
  });

  // Elsewedy red band around tank
  const band = new THREE.Mesh(new THREE.BoxGeometry(W + 0.02, 0.09, D + 0.02), redMat);
  band.position.y = topY - 0.2;
  tank.add(band);

  // Nameplate on front face
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.39), plateMat);
  plate.position.set(0, -0.08, D / 2 + 0.006);
  tank.add(plate);

  // Drain valve
  const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.12, 16), brassMat);
  valve.rotation.x = Math.PI / 2;
  valve.position.set(0.55, -topY + 0.15, D / 2 + 0.06);
  tank.add(valve);

  register(tank, [0, 0, 0.9], "tank", [-0.45, -0.45, D / 2 + 0.02]);

  /* 3. Radiators: back face + both ends, with header pipes ---------- */
  const radiators = new THREE.Group();
  const finH = H - 0.3;

  // Back bank (panels perpendicular to the back face)
  for (let i = 0; i < 9; i += 1) {
    const x = -0.8 + i * 0.2;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.035, finH, 0.4), radiatorMat);
    fin.position.set(x, -0.02, -D / 2 - 0.24);
    radiators.add(fin);
  }
  [topY - 0.22, -topY + 0.2].forEach((y) => {
    const header = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.75, 14), radiatorMat);
    header.rotation.z = Math.PI / 2;
    header.position.set(0, y, -D / 2 - 0.08);
    radiators.add(header);
  });

  // End banks (left & right)
  [-1, 1].forEach((side) => {
    for (let i = 0; i < 4; i += 1) {
      const z = -0.33 + i * 0.22;
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.4, finH, 0.035), radiatorMat);
      fin.position.set(side * (W / 2 + 0.24), -0.02, z);
      radiators.add(fin);
    }
    [topY - 0.22, -topY + 0.2].forEach((y) => {
      const header = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.8, 14), radiatorMat);
      header.rotation.x = Math.PI / 2;
      header.position.set(side * (W / 2 + 0.08), y, 0);
      radiators.add(header);
    });
  });
  register(radiators, [0, 0, -0.75], "radiators", [-W / 2 - 0.42, finH / 2 - 0.1, 0]);

  /* 4. Cover: lid, bolt ring, lifting lugs, tap changer ------------ */
  const cover = new THREE.Group();
  const lid = new THREE.Mesh(new THREE.BoxGeometry(W + 0.12, 0.08, D + 0.12), coverMat);
  lid.position.y = topY + 0.04;
  cover.add(lid);
  cover.add(addEdges(lid, 0x1e293b, 0.5));

  const boltGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.04, 8);
  for (let i = 0; i <= 10; i += 1) {
    const x = -W / 2 + (i / 10) * W;
    [D / 2 + 0.03, -D / 2 - 0.03].forEach((z) => {
      const bolt = new THREE.Mesh(boltGeo, darkSteelMat);
      bolt.position.set(x, topY + 0.1, z);
      cover.add(bolt);
    });
  }

  [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(([sx, sz]) => {
    const lug = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.018, 8, 16, Math.PI), darkSteelMat);
    lug.position.set(sx * (W / 2 - 0.08), topY + 0.08, sz * (D / 2 - 0.02));
    cover.add(lug);
  });

  const tapChanger = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.1, 20), darkSteelMat);
  tapChanger.position.set(W / 2 - 0.25, topY + 0.13, D / 2 - 0.22);
  const tapHandle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.03), redMat);
  tapHandle.position.set(W / 2 - 0.25, topY + 0.19, D / 2 - 0.22);
  cover.add(tapChanger, tapHandle);

  register(cover, [0, 0.75, 0], "cover", [W / 2 - 0.2, topY + 0.1, D / 2]);

  /* 5. Core + windings (inside the tank) -------------------------- */
  const core = new THREE.Group();
  const limbX = [-0.56, 0, 0.56];
  [0.6, -0.6].forEach((y) => {
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.18, 0.28), coreMat);
    yoke.position.y = y;
    core.add(yoke);
    core.add(addEdges(yoke, 0x0f172a, 0.5));
  });
  limbX.forEach((x) => {
    const limb = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.02, 0.26), coreMat);
    limb.position.x = x;
    core.add(limb);

    // LV (inner) + HV (outer) windings
    const lv = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.96, 28, 1, true), insulationMat);
    lv.position.x = x;
    core.add(lv);
    const hv = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.88, 32), copperMat);
    hv.position.x = x;
    core.add(hv);

    // Winding turns for readability
    for (let k = 0; k < 7; k += 1) {
      const turn = new THREE.Mesh(new THREE.TorusGeometry(0.248, 0.008, 6, 32), darkSteelMat);
      turn.rotation.x = Math.PI / 2;
      turn.position.set(x, -0.36 + k * 0.12, 0);
      core.add(turn);
    }
  });
  register(core, [0, 0.1, 0], "core", [0.56, 0.5, 0.26]);

  /* 6. Bushings: 3 HV (tall, sheds) + 4 LV (3 phase + neutral) ---- */
  const bushings = new THREE.Group();
  limbX.forEach((x) => {
    const hv = new THREE.Group();
    hv.position.set(x, topY + 0.08, 0.08);
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 20), darkSteelMat);
    flange.position.y = 0.025;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.62, 20), porcelainMat);
    stem.position.y = 0.36;
    hv.add(flange, stem);
    for (let s = 0; s < 6; s += 1) {
      const shed = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.115, 0.035, 24), porcelainMat);
      shed.position.y = 0.12 + s * 0.09;
      hv.add(shed);
    }
    const terminal = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 12), brassMat);
    terminal.position.y = 0.72;
    hv.add(terminal);
    bushings.add(hv);
  });

  [-0.6, -0.2, 0.2, 0.6].forEach((x, i) => {
    const lv = new THREE.Group();
    lv.position.set(x * 0.95, topY + 0.08, 0.4);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 0.26, 16), porcelainMat);
    stem.position.y = 0.13;
    const shed = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.03, 18), porcelainMat);
    shed.position.y = 0.12;
    const stud = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.12, 0.05),
      i === 3 ? darkSteelMat : brassMat,
    );
    stud.position.y = 0.32;
    lv.add(stem, shed, stud);
    bushings.add(lv);
  });
  register(bushings, [0, 1.25, 0.15], "bushings", [0.56, topY + 0.85, 0.08]);

  /* 7. Conservator tank with supports, Buchholz pipe, breather ----- */
  const conservator = new THREE.Group();
  const drumY = topY + 0.72;
  const drumZ = -0.36;
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.3, 28), coverMat);
  drum.rotation.z = Math.PI / 2;
  drum.position.set(-0.2, drumY, drumZ);
  conservator.add(drum);
  [-0.85, 0.45].forEach((x) => {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 16), coverMat);
    cap.scale.set(0.3, 1, 1);
    cap.position.set(x, drumY, drumZ);
    conservator.add(cap);
  });
  // oil level gauge
  const gauge = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.02, 20), redMat);
  gauge.rotation.z = Math.PI / 2;
  gauge.position.set(0.52, drumY, drumZ);
  conservator.add(gauge);
  // supports
  [-0.7, 0.3].forEach((x) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.6, 0.05), darkSteelMat);
    leg.position.set(x, topY + 0.38, drumZ);
    conservator.add(leg);
  });
  // Buchholz relay pipe
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.55, 12), darkSteelMat);
  pipe.position.set(-0.2, topY + 0.38, drumZ + 0.05);
  const relay = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.1), darkSteelMat);
  relay.position.set(-0.2, topY + 0.3, drumZ + 0.05);
  conservator.add(pipe, relay);
  // silica-gel breather hanging from the drum
  const breatherPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.3, 8), darkSteelMat);
  breatherPipe.position.set(-0.75, drumY - 0.32, drumZ - 0.15);
  const breather = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 16), silicaMat);
  breather.position.set(-0.75, drumY - 0.52, drumZ - 0.15);
  conservator.add(breatherPipe, breather);

  register(conservator, [0, 1.15, -0.65], "conservator", [-0.2, drumY + 0.22, drumZ]);

  // Shadows for all meshes
  root.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  plate.castShadow = false;

  return { root, parts, anchors, fadeMats, tankEdges, copperMat };
}

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

function Transformer3DStage({
  variant = "hero",
  showControls = true,
  showChips,
  chips = DEFAULT_CHIPS,
  compact = false,
  className = "",
}) {
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const labelRefs = useRef({});
  const [exploded, setExploded] = useState(false);
  const [xray, setXray] = useState(false);
  const [autoSpin, setAutoSpin] = useState(true);
  const [webglSupported] = useState(hasWebGLSupport);
  const chipsVisible = showChips ?? variant === "hero";

  const stateRef = useRef({
    exploded: false,
    xray: false,
    autoSpin: true,
    rotY: -0.62,
    rotX: 0.18,
    targetRotY: -0.62,
    targetRotX: 0.18,
    fitDistance: 7,
    zoom: 7,
  });

  useEffect(() => {
    stateRef.current.exploded = exploded;
  }, [exploded]);
  useEffect(() => {
    stateRef.current.xray = xray;
  }, [xray]);
  useEffect(() => {
    stateRef.current.autoSpin = autoSpin;
  }, [autoSpin]);

  useEffect(() => {
    const container = stageRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
      });
    } catch {
      return undefined;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);

    // Studio lighting: bright & neutral so every part reads clearly
    scene.add(new THREE.HemisphereLight(0xffffff, 0x3b4a5e, 1.35));

    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(4, 7, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -3;
    key.shadow.camera.right = 3;
    key.shadow.camera.top = 3;
    key.shadow.camera.bottom = -3;
    key.shadow.bias = -0.0005;
    scene.add(key);

    const fill = new THREE.DirectionalLight(0xcfe8ff, 0.9);
    fill.position.set(-5, 3, 3);
    scene.add(fill);

    const rim = new THREE.DirectionalLight(0x29b6d1, 1.1);
    rim.position.set(-2, 4, -6);
    scene.add(rim);

    const model = buildTransformer();

    // Centre the model on its own bounding box
    const box = new THREE.Box3().setFromObject(model.root);
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    model.root.position.sub(sphere.center);
    const pivot = new THREE.Group();
    pivot.add(model.root);
    scene.add(pivot);

    // Ground: soft shadow + subtle platform ring
    const groundY = box.min.y - sphere.center.y - 0.01;
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 10),
      new THREE.ShadowMaterial({ opacity: 0.32 }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = groundY;
    shadowPlane.receiveShadow = true;
    pivot.add(shadowPlane);

    const platformRing = new THREE.Mesh(
      new THREE.RingGeometry(sphere.radius * 0.95, sphere.radius * 0.98, 96),
      new THREE.MeshBasicMaterial({
        color: 0x29b6d1, transparent: true, opacity: 0.45, side: THREE.DoubleSide,
      }),
    );
    platformRing.rotation.x = -Math.PI / 2;
    platformRing.position.y = groundY + 0.005;
    pivot.add(platformRing);

    const size = { w: 1, h: 1 };
    const padding = FIT_PADDING[variant] ?? 1.08;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      size.w = Math.max(rect.width, 200);
      size.h = Math.max(rect.height, 200);
      renderer.setSize(size.w, size.h, false);
      camera.aspect = size.w / size.h;
      camera.updateProjectionMatrix();

      // Fit the bounding sphere inside the narrowest field of view
      const vFov = THREE.MathUtils.degToRad(camera.fov);
      const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
      const fov = Math.min(vFov, hFov);
      stateRef.current.fitDistance = (sphere.radius / Math.sin(fov / 2)) * padding;
    };
    resize();
    stateRef.current.zoom = stateRef.current.fitDistance;

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);

    // Only render while visible on screen
    let visible = true;
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    io.observe(container);

    // Orbit interaction
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (event) => {
      dragging = true;
      lastX = event.clientX;
      lastY = event.clientY;
      canvas.setPointerCapture?.(event.pointerId);
    };
    const onPointerMove = (event) => {
      const rect = container.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        container.style.setProperty("--stage-px", ((event.clientX - rect.left) / rect.width - 0.5).toFixed(3));
        container.style.setProperty("--stage-py", ((event.clientY - rect.top) / rect.height - 0.5).toFixed(3));
      }
      if (!dragging) return;
      const st = stateRef.current;
      st.targetRotY += (event.clientX - lastX) * 0.009;
      st.targetRotX = Math.max(-0.35, Math.min(0.75, st.targetRotX + (event.clientY - lastY) * 0.006));
      lastX = event.clientX;
      lastY = event.clientY;
    };
    const onPointerUp = (event) => {
      dragging = false;
      canvas.releasePointerCapture?.(event.pointerId);
    };
    const onPointerLeave = () => {
      container.style.setProperty("--stage-px", "0");
      container.style.setProperty("--stage-py", "0");
    };

    canvas.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerup", onPointerUp);
    container.addEventListener("pointerleave", onPointerLeave);

    let rafId = 0;
    let explode = 0;
    let xrayMix = 0;
    let elapsed = 0;
    const tmp = new THREE.Vector3();

    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      if (!visible) return;

      elapsed += 0.016;
      const st = stateRef.current;

      if (st.autoSpin && !dragging) st.targetRotY += variant === "splash" ? 0.01 : 0.004;
      st.rotY += (st.targetRotY - st.rotY) * 0.08;
      st.rotX += (st.targetRotX - st.rotX) * 0.08;

      explode += ((st.exploded ? 1 : 0) - explode) * 0.08;
      xrayMix += ((st.xray ? 1 : 0) - xrayMix) * 0.1;

      // Zoom out a bit while exploded so all parts stay in frame
      const targetZoom = st.fitDistance * (1 + explode * 0.3);
      st.zoom += (targetZoom - st.zoom) * 0.08;

      pivot.rotation.set(st.rotX, st.rotY, 0);
      pivot.position.y = Math.sin(elapsed * 1.2) * 0.03;
      camera.position.set(0, 0, st.zoom);
      camera.lookAt(0, 0, 0);

      for (const part of model.parts) {
        part.obj.position.copy(part.base).addScaledVector(part.offset, explode);
      }

      // X-Ray: fade the shell so the core & windings are visible
      const shellOpacity = 1 - xrayMix * 0.84;
      for (const mat of model.fadeMats) {
        mat.opacity = shellOpacity;
        mat.depthWrite = shellOpacity > 0.95;
      }
      model.tankEdges.material.color.setHex(xrayMix > 0.5 ? 0x29b6d1 : 0x1e293b);
      model.tankEdges.material.opacity = 0.55 + xrayMix * 0.4;
      model.copperMat.emissiveIntensity = 0.25 + xrayMix * 0.45 + Math.sin(elapsed * 3) * 0.06;

      platformRing.material.opacity = 0.35 + Math.sin(elapsed * 2) * 0.1;

      renderer.render(scene, camera);

      // Project part labels to screen space
      for (const { key: labelKey } of PART_LABELS) {
        const el = labelRefs.current[labelKey];
        const anchor = model.anchors[labelKey];
        if (!el || !anchor) continue;
        anchor.getWorldPosition(tmp);
        tmp.project(camera);
        const showCore = labelKey === "core" ? xrayMix : 0;
        const opacity = Math.max(Math.max(0, (explode - 0.45) / 0.55), showCore);
        if (tmp.z > 1 || opacity < 0.02) {
          el.style.opacity = "0";
          continue;
        }
        const x = (tmp.x * 0.5 + 0.5) * size.w;
        const y = (-tmp.y * 0.5 + 0.5) * size.h;
        el.style.opacity = opacity.toFixed(2);
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      }
    };
    animate();

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      io.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      container.removeEventListener("pointerleave", onPointerLeave);
      scene.traverse((obj) => {
        obj.geometry?.dispose?.();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          m?.map?.dispose?.();
          m?.dispose?.();
        });
      });
      renderer.dispose();
    };
  }, [variant]);

  const handleReset = () => {
    setExploded(false);
    setXray(false);
    setAutoSpin(true);
    stateRef.current.targetRotY = -0.62;
    stateRef.current.targetRotX = 0.18;
  };

  return (
    <div
      ref={stageRef}
      className={`transformer-3d-stage is-${variant}${compact ? " is-compact" : ""} ${className}`.trim()}
    >
      <div className="transformer-3d-glow" aria-hidden="true" />

      {!webglSupported ? (
        <div className="transformer-3d-fallback">
          <span>Interactive 3D Transformer Studio</span>
        </div>
      ) : (
        <canvas
          ref={canvasRef}
          className="transformer-3d-canvas"
          aria-label="Interactive 3D power transformer. Drag to rotate."
        />
      )}

      <div className="transformer-3d-labels" aria-hidden="true">
        {PART_LABELS.map((label) => (
          <span
            key={label.key}
            ref={(el) => {
              labelRefs.current[label.key] = el;
            }}
            className="transformer-3d-label"
          >
            {label.text}
          </span>
        ))}
      </div>

      {chipsVisible && chips.length > 0 && (
        <div className="transformer-3d-chips" aria-hidden="true">
          {chips.map((chip, idx) => (
            <div
              key={chip.label}
              className={`flying-spec-chip pos-${chip.pos} tone-${chip.tone}`}
              style={{ "--chip-delay": `${idx * -1.4}s` }}
            >
              <span className="flying-spec-dot" />
              <div>
                <small>{chip.label}</small>
                <strong>{chip.value}</strong>
              </div>
            </div>
          ))}
        </div>
      )}

      {showControls && (
        <div className="transformer-3d-hud" role="toolbar" aria-label="3D transformer controls">
          <button type="button" className={exploded ? "is-active" : ""} onClick={() => setExploded((v) => !v)}>
            {exploded ? "Assemble" : "Explode"}
          </button>
          <button type="button" className={xray ? "is-active" : ""} onClick={() => setXray((v) => !v)}>
            {xray ? "Solid" : "X-Ray"}
          </button>
          <button type="button" className={autoSpin ? "is-active" : ""} onClick={() => setAutoSpin((v) => !v)}>
            {autoSpin ? "Pause" : "Rotate"}
          </button>
          <button type="button" onClick={handleReset}>
            Reset
          </button>
        </div>
      )}

      {variant !== "splash" && (
        <span className="transformer-3d-hint" aria-hidden="true">
          Drag to rotate 360°
        </span>
      )}
    </div>
  );
}

export default Transformer3DStage;
