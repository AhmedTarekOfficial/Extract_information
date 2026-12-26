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

const FIT_PADDING = { hero: 1.06, auth: 0.96, dashboard: 1.02, splash: 1.0 };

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
  texture.anisotropy = 8;
  return texture;
}

function createStudioEnvironment(renderer) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  const sky = ctx.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, "#dfeaf7");
  sky.addColorStop(0.45, "#98aec6");
  sky.addColorStop(0.55, "#5b6d84");
  sky.addColorStop(1, "#1a2330");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1024, 512);

  const softbox = (x, y, w, h, alpha) => {
    const g = ctx.createRadialGradient(x + w / 2, y + h / 2, 0, x + w / 2, y + h / 2, w);
    g.addColorStop(0, `rgba(255,255,255,${alpha})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  };
  softbox(60, 30, 360, 220, 0.95);
  softbox(620, 10, 300, 180, 0.85);
  softbox(430, 150, 220, 160, 0.6);

  const floor = ctx.createLinearGradient(0, 360, 0, 512);
  floor.addColorStop(0, "rgba(120,140,165,0)");
  floor.addColorStop(1, "rgba(90,110,140,0.55)");
  ctx.fillStyle = floor;
  ctx.fillRect(0, 360, 1024, 152);

  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromEquirectangular(texture);
  pmrem.dispose();
  texture.dispose();
  return target;
}

function roundedBoxGeometry(width, height, depth, radius = 0.08) {
  const halfW = width / 2;
  const halfH = height / 2;
  const r = Math.min(radius, halfW * 0.9, halfH * 0.9);

  const shape = new THREE.Shape();
  shape.moveTo(-halfW + r, -halfH);
  shape.lineTo(halfW - r, -halfH);
  shape.quadraticCurveTo(halfW, -halfH, halfW, -halfH + r);
  shape.lineTo(halfW, halfH - r);
  shape.quadraticCurveTo(halfW, halfH, halfW - r, halfH);
  shape.lineTo(-halfW + r, halfH);
  shape.quadraticCurveTo(-halfW, halfH, -halfW, halfH - r);
  shape.lineTo(-halfW, -halfH + r);
  shape.quadraticCurveTo(-halfW, -halfH, -halfW + r, -halfH);

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    curveSegments: 12,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: Math.min(0.04, r * 0.6),
    bevelSize: Math.min(0.04, r * 0.6),
    bevelSegments: 3,
  });
  geometry.translate(0, 0, -depth / 2);
  return geometry;
}

function addEdges(mesh, color, opacity) {
  const lines = new THREE.LineSegments(
    new THREE.EdgesGeometry(mesh.geometry, 25),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity }),
  );
  lines.position.copy(mesh.position);
  lines.rotation.copy(mesh.rotation);
  lines.scale.copy(mesh.scale);
  return lines;
}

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

  const nameplateTexture = createNameplateTexture();

  const tankMat = new THREE.MeshPhysicalMaterial({
    color: 0xb7c4d3,
    metalness: 0.55,
    roughness: 0.34,
    clearcoat: 0.55,
    clearcoatRoughness: 0.38,
    envMapIntensity: 1.15,
    transparent: true,
  });
  const radiatorMat = new THREE.MeshStandardMaterial({
    color: 0x9aa9ba,
    metalness: 0.82,
    roughness: 0.3,
    envMapIntensity: 1.25,
    transparent: true,
  });
  const coverMat = new THREE.MeshPhysicalMaterial({
    color: 0xa9b7c7,
    metalness: 0.6,
    roughness: 0.32,
    clearcoat: 0.5,
    clearcoatRoughness: 0.34,
    envMapIntensity: 1.2,
    transparent: true,
  });
  const redMat = new THREE.MeshPhysicalMaterial({
    color: 0xd9262c,
    metalness: 0.25,
    roughness: 0.3,
    clearcoat: 0.8,
    clearcoatRoughness: 0.2,
    envMapIntensity: 1.1,
    transparent: true,
  });
  const plateMat = new THREE.MeshStandardMaterial({
    map: nameplateTexture,
    metalness: 0.2,
    roughness: 0.42,
    envMapIntensity: 0.8,
    transparent: true,
  });
  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x2f3b4c,
    metalness: 0.85,
    roughness: 0.38,
    envMapIntensity: 1.15,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x4c5563,
    metalness: 0.9,
    roughness: 0.3,
    envMapIntensity: 1.2,
  });
  const copperMat = new THREE.MeshPhysicalMaterial({
    color: 0xc8762f,
    metalness: 1,
    roughness: 0.26,
    emissive: 0x5c2206,
    emissiveIntensity: 0.22,
    clearcoat: 0.35,
    clearcoatRoughness: 0.3,
    envMapIntensity: 1.3,
  });
  const insulationMat = new THREE.MeshStandardMaterial({
    color: 0xe4d3a8,
    metalness: 0.05,
    roughness: 0.82,
    envMapIntensity: 0.7,
  });
  const porcelainMat = new THREE.MeshPhysicalMaterial({
    color: 0xeef1f5,
    metalness: 0,
    roughness: 0.12,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.4,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xc9a861,
    metalness: 1,
    roughness: 0.24,
    envMapIntensity: 1.35,
  });
  const silicaMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0x7c2d12,
    emissiveIntensity: 0.35,
    roughness: 0.55,
    transparent: true,
    opacity: 0.9,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x74c7d8,
    metalness: 0.1,
    roughness: 0.05,
    transmission: 0,
    transparent: true,
    opacity: 0.55,
    clearcoat: 1,
  });
  const gaugeFaceMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    metalness: 0.1,
    roughness: 0.35,
  });

  const fadeMats = [tankMat, radiatorMat, coverMat, redMat, plateMat];

  const W = 2.0;
  const H = 1.5;
  const D = 1.1;
  const topY = H / 2;
  const frontZ = D / 2;

  const base = new THREE.Group();
  [-0.42, 0.42].forEach((z) => {
    const skid = new THREE.Mesh(roundedBoxGeometry(W + 0.34, 0.16, 0.18, 0.03), darkSteelMat);
    skid.position.set(0, -topY - 0.12, z);
    base.add(skid);
  });
  const plinth = new THREE.Mesh(roundedBoxGeometry(W + 0.1, 0.08, D + 0.1, 0.03), darkSteelMat);
  plinth.position.set(0, -topY - 0.02, 0);
  base.add(plinth);
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.14), darkSteelMat);
    pad.position.set(sx * (W / 2 - 0.08), -topY - 0.24, sz * (D / 2 - 0.06));
    base.add(pad);
  });
  const earthBolt = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 12), brassMat);
  earthBolt.rotation.z = Math.PI / 2;
  earthBolt.position.set(-W / 2 - 0.03, -topY + 0.12, frontZ - 0.1);
  base.add(earthBolt);
  register(base, [0, -0.6, 0], "base", [W / 2 + 0.2, -topY - 0.12, 0.42]);

  const tank = new THREE.Group();
  const body = new THREE.Mesh(roundedBoxGeometry(W, H, D, 0.07), tankMat);
  tank.add(body);
  const tankEdges = addEdges(body, 0x1e293b, 0.5);
  tank.add(tankEdges);

  const ribGeoFront = roundedBoxGeometry(0.07, H - 0.14, 0.05, 0.015);
  const ribGeoSide = roundedBoxGeometry(0.05, H - 0.14, 0.07, 0.015);
  [-0.82, -0.27, 0.27, 0.82].forEach((x) => {
    if (Math.abs(x) < 0.3) return;
    [frontZ + 0.025, -frontZ - 0.025].forEach((z) => {
      const rib = new THREE.Mesh(ribGeoFront, tankMat);
      rib.position.set(x, 0, z);
      tank.add(rib);
    });
  });
  [-0.3, 0.3].forEach((z) => {
    [-W / 2 - 0.025, W / 2 + 0.025].forEach((x) => {
      const rib = new THREE.Mesh(ribGeoSide, tankMat);
      rib.position.set(x, 0, z);
      tank.add(rib);
    });
  });

  const seam = new THREE.Mesh(roundedBoxGeometry(W + 0.015, 0.03, D + 0.015, 0.01), darkSteelMat);
  seam.position.y = topY - 0.46;
  tank.add(seam);

  const band = new THREE.Mesh(roundedBoxGeometry(W + 0.04, 0.11, D + 0.04, 0.02), redMat);
  band.position.y = topY - 0.24;
  tank.add(band);

  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.4), plateMat);
  plate.position.set(-0.05, -0.12, frontZ + 0.035);
  tank.add(plate);

  const plateFrame = new THREE.Mesh(roundedBoxGeometry(0.88, 0.48, 0.02, 0.02), darkSteelMat);
  plateFrame.position.set(-0.05, -0.12, frontZ + 0.02);
  tank.add(plateFrame);

  const drainBody = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.14, 18), brassMat);
  drainBody.rotation.x = Math.PI / 2;
  drainBody.position.set(0.55, -topY + 0.16, frontZ + 0.07);
  const drainWheel = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.015, 10, 20), redMat);
  drainWheel.position.set(0.55, -topY + 0.16, frontZ + 0.16);
  tank.add(drainBody, drainWheel);

  const sightGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.34, 16), glassMat);
  sightGlass.position.set(W / 2 - 0.18, -0.05, frontZ + 0.06);
  const sightOil = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.19, 12), redMat);
  sightOil.position.set(W / 2 - 0.18, -0.12, frontZ + 0.065);
  tank.add(sightGlass, sightOil);

  const thermometer = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 24), gaugeFaceMat);
  thermometer.rotation.x = Math.PI / 2;
  thermometer.position.set(-W / 2 + 0.2, 0.1, frontZ + 0.055);
  const thermometerRim = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.012, 8, 24), darkSteelMat);
  thermometerRim.position.set(-W / 2 + 0.2, 0.1, frontZ + 0.075);
  tank.add(thermometer, thermometerRim);

  register(tank, [0, 0, 0.9], "tank", [-0.45, -0.45, frontZ + 0.05]);

  const radiators = new THREE.Group();
  const finH = H - 0.34;
  const backFinGeo = roundedBoxGeometry(0.032, finH, 0.44, 0.012);
  const sideFinGeo = roundedBoxGeometry(0.44, finH, 0.032, 0.012);

  for (let i = 0; i < 11; i += 1) {
    const x = -0.9 + i * 0.18;
    const fin = new THREE.Mesh(backFinGeo, radiatorMat);
    fin.position.set(x, -0.04, -D / 2 - 0.26);
    radiators.add(fin);
  }
  [topY - 0.24, -topY + 0.22].forEach((y) => {
    const header = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.0, 20), radiatorMat);
    header.rotation.z = Math.PI / 2;
    header.position.set(0, y, -D / 2 - 0.08);
    radiators.add(header);
    [-1, 1].forEach((side) => {
      const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 20), darkSteelMat);
      flange.rotation.z = Math.PI / 2;
      flange.position.set(side * (W / 2 + 0.02), y, -D / 2 - 0.08);
      radiators.add(flange);
    });
  });

  [-1, 1].forEach((side) => {
    for (let i = 0; i < 5; i += 1) {
      const z = -0.4 + i * 0.2;
      const fin = new THREE.Mesh(sideFinGeo, radiatorMat);
      fin.position.set(side * (W / 2 + 0.26), -0.04, z);
      radiators.add(fin);
    }
    [topY - 0.24, -topY + 0.22].forEach((y) => {
      const header = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.94, 18), radiatorMat);
      header.rotation.x = Math.PI / 2;
      header.position.set(side * (W / 2 + 0.08), y, 0);
      radiators.add(header);
    });
  });
  register(radiators, [0, 0, -0.8], "radiators", [-W / 2 - 0.46, finH / 2 - 0.1, 0]);

  const cover = new THREE.Group();
  const lid = new THREE.Mesh(roundedBoxGeometry(W + 0.14, 0.08, D + 0.14, 0.03), coverMat);
  lid.position.y = topY + 0.04;
  cover.add(lid);
  cover.add(addEdges(lid, 0x1e293b, 0.45));

  const boltGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.045, 10);
  for (let i = 0; i <= 14; i += 1) {
    const x = -W / 2 + (i / 14) * W;
    [D / 2 + 0.055, -D / 2 - 0.055].forEach((z) => {
      const bolt = new THREE.Mesh(boltGeo, darkSteelMat);
      bolt.position.set(x, topY + 0.09, z);
      cover.add(bolt);
    });
  }

  [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(([sx, sz]) => {
    const lug = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.018, 10, 20, Math.PI), darkSteelMat);
    lug.position.set(sx * (W / 2 - 0.1), topY + 0.1, sz * (D / 2 - 0.04));
    cover.add(lug);
  });

  const tapBody = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 24), darkSteelMat);
  tapBody.position.set(W / 2 - 0.26, topY + 0.13, D / 2 - 0.24);
  const tapWheel = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.016, 10, 24), redMat);
  tapWheel.rotation.x = Math.PI / 2;
  tapWheel.position.set(W / 2 - 0.26, topY + 0.21, D / 2 - 0.24);
  const tapSpoke = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, 0.02), redMat);
  tapSpoke.position.set(W / 2 - 0.26, topY + 0.21, D / 2 - 0.24);
  cover.add(tapBody, tapWheel, tapSpoke);

  const reliefBody = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.16, 20), darkSteelMat);
  reliefBody.position.set(-W / 2 + 0.36, topY + 0.15, -0.12);
  const reliefCap = new THREE.Mesh(new THREE.SphereGeometry(0.07, 20, 12), redMat);
  reliefCap.scale.set(1, 0.6, 1);
  reliefCap.position.set(-W / 2 + 0.36, topY + 0.24, -0.12);
  cover.add(reliefBody, reliefCap);

  const fillCap = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 18), brassMat);
  fillCap.position.set(0.15, topY + 0.11, -0.18);
  cover.add(fillCap);

  register(cover, [0, 0.8, 0], "cover", [W / 2 - 0.2, topY + 0.1, D / 2 - 0.1]);

  const core = new THREE.Group();
  const limbX = [-0.56, 0, 0.56];
  [0.62, -0.62].forEach((y) => {
    const yoke = new THREE.Mesh(roundedBoxGeometry(1.56, 0.19, 0.3, 0.03), coreMat);
    yoke.position.y = y;
    core.add(yoke);
    core.add(addEdges(yoke, 0x0f172a, 0.4));
  });
  [-0.78, 0.78].forEach((x) => {
    const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.4, 0.36), darkSteelMat);
    clamp.position.x = x;
    core.add(clamp);
  });
  [0.8, -0.8].forEach((y) => {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 0.4), darkSteelMat);
    frame.position.y = y;
    core.add(frame);
  });

  limbX.forEach((x) => {
    const limb = new THREE.Mesh(roundedBoxGeometry(0.19, 1.04, 0.27, 0.02), coreMat);
    limb.position.x = x;
    core.add(limb);

    const lv = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 0.98, 40, 1, true),
      insulationMat,
    );
    lv.position.x = x;
    core.add(lv);

    const hv = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.9, 48, 1, true), copperMat);
    hv.position.x = x;
    core.add(hv);

    for (let k = 0; k < 11; k += 1) {
      const turn = new THREE.Mesh(new THREE.TorusGeometry(0.247, 0.007, 8, 40), copperMat);
      turn.rotation.x = Math.PI / 2;
      turn.position.set(x, -0.45 + k * 0.09, 0);
      core.add(turn);
    }

    const barrier = new THREE.Mesh(
      new THREE.CylinderGeometry(0.265, 0.265, 0.03, 40, 1, true),
      insulationMat,
    );
    barrier.position.set(x, 0.48, 0);
    core.add(barrier);
  });

  const phaseBar = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.05, 0.08), copperMat);
  phaseBar.position.set(0, 0.72, 0.05);
  core.add(phaseBar);

  register(core, [0, 0.1, 0], "core", [0.56, 0.52, 0.28]);

  const bushings = new THREE.Group();
  limbX.forEach((x) => {
    const hv = new THREE.Group();
    hv.position.set(x, topY + 0.08, 0.02);
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.05, 28), darkSteelMat);
    flange.position.y = 0.025;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.068, 0.66, 28), porcelainMat);
    stem.position.y = 0.37;
    hv.add(flange, stem);
    for (let s = 0; s < 8; s += 1) {
      const shed = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.12, 0.032, 32), porcelainMat);
      shed.position.y = 0.12 + s * 0.075;
      hv.add(shed);
    }
    const terminal = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.14, 16), brassMat);
    terminal.position.y = 0.78;
    const terminalCap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 18), brassMat);
    terminalCap.position.y = 0.86;
    hv.add(terminal, terminalCap);
    const horn = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.012, 8, 20, Math.PI), brassMat);
    horn.position.set(0.06, 0.7, 0);
    horn.rotation.z = Math.PI / 2;
    hv.add(horn);
    bushings.add(hv);
  });

  [-0.6, -0.2, 0.2, 0.6].forEach((x, i) => {
    const lv = new THREE.Group();
    lv.position.set(x * 0.95, topY + 0.08, 0.4);
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 20), darkSteelMat);
    flange.position.y = 0.015;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 0.28, 20), porcelainMat);
    stem.position.y = 0.15;
    const shed = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.088, 0.03, 24), porcelainMat);
    shed.position.y = 0.16;
    const stud = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.13, 0.05),
      i === 3 ? darkSteelMat : brassMat,
    );
    stud.position.y = 0.35;
    lv.add(flange, stem, shed, stud);
    bushings.add(lv);
  });
  register(bushings, [0, 1.3, 0.15], "bushings", [0.56, topY + 0.9, 0.02]);

  const conservator = new THREE.Group();
  const drumY = topY + 0.82;
  const drumZ = -0.42;
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 1.42, 40), coverMat);
  drum.rotation.z = Math.PI / 2;
  drum.position.set(-0.1, drumY, drumZ);
  conservator.add(drum);
  [-0.81, 0.61].forEach((x) => {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.21, 28, 18), coverMat);
    cap.scale.set(0.35, 1, 1);
    cap.position.set(x, drumY, drumZ);
    conservator.add(cap);
  });
  const gauge = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.02, 24), redMat);
  gauge.rotation.z = Math.PI / 2;
  gauge.position.set(0.62, drumY, drumZ);
  conservator.add(gauge);
  [-0.7, 0.3].forEach((x) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.62, 0.05), darkSteelMat);
    leg.position.set(x, topY + 0.4, drumZ);
    conservator.add(leg);
  });
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.56, 14), darkSteelMat);
  pipe.position.set(-0.1, topY + 0.42, drumZ + 0.08);
  const relay = new THREE.Mesh(roundedBoxGeometry(0.14, 0.1, 0.11, 0.02), darkSteelMat);
  relay.position.set(-0.1, topY + 0.32, drumZ + 0.1);
  conservator.add(pipe, relay);
  const breatherPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.32, 10), darkSteelMat);
  breatherPipe.position.set(-0.76, drumY - 0.34, drumZ - 0.16);
  const breather = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.18, 20), silicaMat);
  breather.position.set(-0.76, drumY - 0.56, drumZ - 0.16);
  const breatherBase = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.03, 20), darkSteelMat);
  breatherBase.position.set(-0.76, drumY - 0.66, drumZ - 0.16);
  conservator.add(breatherPipe, breather, breatherBase);

  register(conservator, [0, 1.2, -0.7], "conservator", [-0.1, drumY + 0.24, drumZ]);

  root.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  plate.castShadow = false;
  plateFrame.castShadow = false;

  return { root, parts, anchors, fadeMats, tankEdges, copperMat };
}

function buildFloatingParts(materials) {
  const { copperMat, porcelainMat, coreMat, darkSteelMat, brassMat, insulationMat, coverMat } =
    materials;

  const group = new THREE.Group();
  const items = [];

  const createCoil = () => {
    const g = new THREE.Group();
    const sleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.26, 0.46, 40, 1, true),
      copperMat,
    );
    g.add(sleeve);
    for (let i = 0; i < 10; i += 1) {
      const turn = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.016, 10, 40), copperMat);
      turn.rotation.x = Math.PI / 2;
      turn.position.y = -0.2 + i * 0.045;
      g.add(turn);
    }
    return g;
  };

  const createBushing = () => {
    const g = new THREE.Group();
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.07, 0.52, 28), porcelainMat);
    g.add(stem);
    for (let i = 0; i < 6; i += 1) {
      const shed = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.125, 0.03, 28), porcelainMat);
      shed.position.y = -0.18 + i * 0.075;
      g.add(shed);
    }
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 14), brassMat);
    cap.position.y = 0.3;
    g.add(cap);
    return g;
  };

  const createGear = () => {
    const g = new THREE.Group();
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.09, 40), darkSteelMat);
    hub.rotation.x = Math.PI / 2;
    g.add(hub);
    for (let i = 0; i < 14; i += 1) {
      const a = (i / 14) * Math.PI * 2;
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.08), darkSteelMat);
      tooth.position.set(Math.cos(a) * 0.18, Math.sin(a) * 0.18, 0);
      tooth.rotation.z = a;
      g.add(tooth);
    }
    const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.12, 20), copperMat);
    bore.rotation.x = Math.PI / 2;
    g.add(bore);
    return g;
  };

  const createCoreStack = () => {
    const g = new THREE.Group();
    for (let i = 0; i < 7; i += 1) {
      const plate = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.42, 0.34 - i * 0.008),
        coreMat,
      );
      plate.position.x = -0.18 + i * 0.06;
      g.add(plate);
    }
    return g;
  };

  const createInsulator = () => {
    const g = new THREE.Group();
    for (let i = 0; i < 5; i += 1) {
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2 - i * 0.012, 0.2 - i * 0.012, 0.04, 32),
        insulationMat,
      );
      disc.position.y = -0.14 + i * 0.07;
      g.add(disc);
    }
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.44, 16), brassMat);
    g.add(rod);
    return g;
  };

  const createCapacitor = () => {
    const g = new THREE.Group();
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.32, 32), coverMat);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.03, 32), darkSteelMat);
    top.position.y = 0.17;
    const terminal = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.08, 14), brassMat);
    terminal.position.y = 0.22;
    g.add(can, top, terminal);
    return g;
  };

  const defs = [
    { build: createCoil, radius: 2.05, angle: 0.35, y: 0.55, scale: 0.95, speed: 0.55, phase: 0.0 },
    { build: createBushing, radius: 2.25, angle: 1.5, y: -0.35, scale: 0.9, speed: 0.42, phase: 1.3 },
    { build: createGear, radius: 2.15, angle: 2.65, y: 0.9, scale: 0.85, speed: 0.5, phase: 2.4 },
    { build: createCoreStack, radius: 2.3, angle: 3.85, y: -0.15, scale: 0.9, speed: 0.38, phase: 3.4 },
    { build: createInsulator, radius: 2.05, angle: 5.0, y: 0.7, scale: 0.85, speed: 0.47, phase: 4.5 },
    { build: createCapacitor, radius: 2.25, angle: 5.8, y: -0.55, scale: 0.9, speed: 0.44, phase: 5.5 },
  ];

  let maxRadius = 0;
  defs.forEach((def) => {
    const obj = def.build();
    obj.scale.setScalar(def.scale);
    obj.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    group.add(obj);
    const item = {
      obj,
      radius: def.radius,
      angle: def.angle,
      baseY: def.y,
      speed: def.speed,
      phase: def.phase,
      spin: 0.2 + Math.random() * 0.3,
      bob: 0.16 + Math.random() * 0.1,
    };
    obj.position.set(Math.cos(def.angle) * def.radius, def.y, Math.sin(def.angle) * def.radius);
    items.push(item);
    maxRadius = Math.max(maxRadius, def.radius);
  });

  return { group, items, maxRadius };
}

function makeFloatingMaterials() {
  return {
    copperMat: new THREE.MeshPhysicalMaterial({
      color: 0xc8762f,
      metalness: 1,
      roughness: 0.26,
      emissive: 0x5c2206,
      emissiveIntensity: 0.22,
      clearcoat: 0.35,
      clearcoatRoughness: 0.3,
      envMapIntensity: 1.3,
    }),
    porcelainMat: new THREE.MeshPhysicalMaterial({
      color: 0xeef1f5,
      metalness: 0,
      roughness: 0.12,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.4,
    }),
    coreMat: new THREE.MeshStandardMaterial({
      color: 0x4c5563,
      metalness: 0.9,
      roughness: 0.3,
      envMapIntensity: 1.2,
    }),
    darkSteelMat: new THREE.MeshStandardMaterial({
      color: 0x2f3b4c,
      metalness: 0.85,
      roughness: 0.38,
      envMapIntensity: 1.15,
    }),
    brassMat: new THREE.MeshStandardMaterial({
      color: 0xc9a861,
      metalness: 1,
      roughness: 0.24,
      envMapIntensity: 1.35,
    }),
    insulationMat: new THREE.MeshStandardMaterial({
      color: 0xe4d3a8,
      metalness: 0.05,
      roughness: 0.82,
      envMapIntensity: 0.7,
    }),
    coverMat: new THREE.MeshPhysicalMaterial({
      color: 0xa9b7c7,
      metalness: 0.6,
      roughness: 0.32,
      clearcoat: 0.5,
      clearcoatRoughness: 0.34,
      envMapIntensity: 1.2,
    }),
  };
}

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
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);

    const envTarget = createStudioEnvironment(renderer);
    scene.environment = envTarget.texture;

    scene.add(new THREE.HemisphereLight(0xdfeaf7, 0x28323f, 0.8));

    const key = new THREE.DirectionalLight(0xffffff, 2.7);
    key.position.set(4.5, 7.5, 5.5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -3.2;
    key.shadow.camera.right = 3.2;
    key.shadow.camera.top = 3.2;
    key.shadow.camera.bottom = -3.2;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 20;
    key.shadow.bias = -0.0004;
    key.shadow.radius = 3;
    scene.add(key);

    const fill = new THREE.DirectionalLight(0xcfe8ff, 1.0);
    fill.position.set(-6, 3.5, 3);
    scene.add(fill);

    const rim = new THREE.DirectionalLight(0x29b6d1, 1.3);
    rim.position.set(-2.5, 4.5, -6.5);
    scene.add(rim);

    const warm = new THREE.PointLight(0xff8a5c, 0.6, 18);
    warm.position.set(2.5, 1.5, 3.5);
    scene.add(warm);

    const model = buildTransformer();

    const box = new THREE.Box3().setFromObject(model.root);
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    model.root.position.sub(sphere.center);
    const pivot = new THREE.Group();
    pivot.add(model.root);
    scene.add(pivot);

    const showFloating = variant === "hero" || variant === "dashboard";
    let floating = null;
    if (showFloating) {
      floating = buildFloatingParts(makeFloatingMaterials());
      scene.add(floating.group);
    }

    const fitRadius = Math.max(
      sphere.radius * 1.02,
      floating ? floating.maxRadius + 0.55 : 0,
    );

    const groundY = box.min.y - sphere.center.y - 0.01;

    const platform = new THREE.Mesh(
      new THREE.CylinderGeometry(sphere.radius * 1.02, sphere.radius * 1.06, 0.05, 64),
      new THREE.MeshStandardMaterial({
        color: 0x0b1a30,
        metalness: 0.7,
        roughness: 0.28,
        envMapIntensity: 0.9,
        transparent: true,
        opacity: 0.85,
      }),
    );
    platform.position.y = groundY - 0.03;
    platform.receiveShadow = true;
    pivot.add(platform);

    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.ShadowMaterial({ opacity: 0.34 }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = groundY;
    shadowPlane.receiveShadow = true;
    pivot.add(shadowPlane);

    const platformRing = new THREE.Mesh(
      new THREE.RingGeometry(sphere.radius * 1.06, sphere.radius * 1.09, 96),
      new THREE.MeshBasicMaterial({
        color: 0x29b6d1,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      }),
    );
    platformRing.rotation.x = -Math.PI / 2;
    platformRing.position.y = groundY + 0.006;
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

      const vFov = THREE.MathUtils.degToRad(camera.fov);
      const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
      const fov = Math.min(vFov, hFov);
      stateRef.current.fitDistance = (fitRadius / Math.sin(fov / 2)) * padding;
    };
    resize();
    stateRef.current.zoom = stateRef.current.fitDistance;

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);

    let visible = true;
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    io.observe(container);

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

      const targetZoom = st.fitDistance * (1 + explode * 0.3);
      st.zoom += (targetZoom - st.zoom) * 0.08;

      pivot.rotation.set(st.rotX, st.rotY, 0);
      pivot.position.y = Math.sin(elapsed * 1.2) * 0.03;
      camera.position.set(0, 0, st.zoom);
      camera.lookAt(0, 0, 0);

      for (const part of model.parts) {
        part.obj.position.copy(part.base).addScaledVector(part.offset, explode);
      }

      if (floating) {
        for (const item of floating.items) {
          const t = elapsed * item.speed + item.phase;
          const a = item.angle + t * 0.18;
          item.obj.position.set(
            Math.cos(a) * item.radius,
            item.baseY + Math.sin(t * 1.4) * item.bob,
            Math.sin(a) * item.radius,
          );
          item.obj.rotation.y += 0.008 * item.spin;
          item.obj.rotation.x = Math.sin(t * 0.6) * 0.5;
          item.obj.rotation.z = Math.cos(t * 0.5) * 0.3;
        }
      }

      const shellOpacity = 1 - xrayMix * 0.84;
      for (const mat of model.fadeMats) {
        mat.opacity = shellOpacity;
        mat.depthWrite = shellOpacity > 0.95;
      }
      model.tankEdges.material.color.setHex(xrayMix > 0.5 ? 0x29b6d1 : 0x1e293b);
      model.tankEdges.material.opacity = 0.5 + xrayMix * 0.45;
      model.copperMat.emissiveIntensity = 0.22 + xrayMix * 0.5 + Math.sin(elapsed * 3) * 0.05;

      platformRing.material.opacity = 0.35 + Math.sin(elapsed * 2) * 0.12;

      renderer.render(scene, camera);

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
      envTarget?.dispose?.();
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
