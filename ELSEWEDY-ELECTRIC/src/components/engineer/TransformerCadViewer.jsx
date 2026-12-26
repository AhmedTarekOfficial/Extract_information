import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

/**
 * Geometrically classify each B-Rep mesh inside a Zoo MCP transformer GLB so that:
 * 1) Every component receives realistic industrial transformer colors & PBR finishes.
 * 2) Disassemble (Explode) / Reassemble separates components cleanly along true assembly axes.
 * 3) Hovering or clicking any component highlights it in crisp CAD blue (#60a5fa) and displays
 *    concise engineering specifications + actual part dimensions (mm).
 */
function classifyTransformerMesh(mesh, rootBox, isDry, specs) {
  const mBox = new THREE.Box3().setFromObject(mesh);
  const mSize = new THREE.Vector3();
  const mCenter = new THREE.Vector3();
  mBox.getSize(mSize);
  mBox.getCenter(mCenter);

  const rSize = new THREE.Vector3();
  const rCenter = new THREE.Vector3();
  rootBox.getSize(rSize);
  rootBox.getCenter(rCenter);

  const relY = (mCenter.y - rootBox.min.y) / Math.max(rSize.y, 0.001);
  const relX = (mCenter.x - rCenter.x) / Math.max(rSize.x * 0.5, 0.001);
  const relZ = (mCenter.z - rCenter.z) / Math.max(rSize.z * 0.5, 0.001);
  const hRatio = mSize.y / Math.max(rSize.y, 0.001);
  const wRatio = mSize.x / Math.max(rSize.x, 0.001);
  const dRatio = mSize.z / Math.max(rSize.z, 0.001);
  const voltage = specs?.voltage || "11/0.4 kV";
  const cooling = specs?.cooling || (isDry ? "AN/AF" : "ONAN");
  const standard = specs?.standard || "IEC 60076";

  // Helper to return realistic industrial material + explode vector + engineering info
  if (isDry) {
    if (relY < 0.11) {
      return {
        name: "Structural Base Mounting Channel",
        category: "Mechanical Support",
        material: "Powder-Coated Structural Steel (ISO 12944)",
        functionText: "Supports the dry-type core-coil assembly and provides vibration-isolated floor anchoring.",
        color: 0x2b3240,
        metalness: 0.65,
        roughness: 0.44,
        explode: new THREE.Vector3(0, -0.52, relZ >= 0 ? 0.22 : -0.22),
      };
    }
    if (relY < 0.25 && wRatio > 0.55) {
      return {
        name: "Bottom CRGO Laminated Core Yoke",
        category: "Magnetic Core",
        material: "CRGO Silicon Steel (0.27 mm, M4 / 27M3)",
        functionText: "Closes the bottom magnetic flux return path between the three phase limbs with minimal core loss.",
        color: 0x5b677a,
        metalness: 0.78,
        roughness: 0.30,
        explode: new THREE.Vector3(0, -0.32, 0),
      };
    }
    if (relY > 0.80) {
      return {
        name: "HV Copper Terminal Riser",
        category: "HV Termination",
        material: "Electrolytic Copper Cu-ETP 99.95%",
        functionText: `Provides high-voltage connection interface rated for ${voltage} under ${standard}.`,
        color: 0xc87533,
        metalness: 0.85,
        roughness: 0.24,
        explode: new THREE.Vector3(relX * 0.28, 0.95, 0),
      };
    }
    if (relY > 0.67 && wRatio > 0.55) {
      return {
        name: "Top CRGO Laminated Core Yoke",
        category: "Magnetic Core",
        material: "CRGO Silicon Steel + Clamping Channels",
        functionText: "Completes the upper magnetic circuit and mechanically clamps the core stack against short-circuit forces.",
        color: 0x5b677a,
        metalness: 0.78,
        roughness: 0.30,
        explode: new THREE.Vector3(0, 0.58, 0),
      };
    }
    // Distinguish wide cylindrical Cast-Resin Coils vs narrower internal CRGO Core Limbs
    if (dRatio > 0.38 || wRatio > 0.20) {
      return {
        name: "Cast-Resin HV/LV Winding Coil",
        category: "Active Winding",
        material: "Vacuum-Cast Epoxy Resin + Copper Windings (IEC 60076-11)",
        functionText: `Encapsulated fire-safe (F1/E2/C2) phase winding with ${cooling} air-duct cooling.`,
        color: 0x9b2c2c,
        metalness: 0.16,
        roughness: 0.34,
        explode: new THREE.Vector3(relX * 0.45, 0.05, 0.72),
      };
    }
    return {
      name: "CRGO Silicon Steel Core Limb",
      category: "Magnetic Core",
      material: "Step-Lap Mitred CRGO Silicon Steel",
      functionText: "Carries alternating magnetic flux linking the primary and secondary coils of this phase.",
      color: 0x64748b,
      metalness: 0.80,
      roughness: 0.28,
      explode: new THREE.Vector3(relX * 0.14, 0, -0.25),
    };
  }

  // ---- Oil-Immersed Transformer Classification ----
  // 1. Base Skids at the very bottom
  if (relY < 0.08) {
    return {
      name: "Structural Base Skid Channel",
      category: "Mechanical Structure",
      material: "Hot-Rolled Structural Steel (ISO 12944 C4)",
      functionText: "Distributes total transformer mass onto the concrete plinth and allows jacking/rolling.",
      color: 0x2b3240,
      metalness: 0.65,
      roughness: 0.45,
      explode: new THREE.Vector3(0, -0.52, relZ >= 0 ? 0.2 : -0.2),
    };
  }

  // 2. Main Tank (largest bulk volume in lower-middle section)
  if (wRatio > 0.70 && dRatio > 0.42 && hRatio > 0.40) {
    return {
      name: "Main Steel Oil Tank",
      category: "Mechanical Enclosure",
      material: "Vacuum-Tested Mild Steel Plate + IEC 60296 Mineral Oil",
      functionText: "Houses the CRGO core & copper windings submerged in dielectric cooling oil.",
      color: 0x475569,
      metalness: 0.55,
      roughness: 0.38,
      explode: new THREE.Vector3(0, 0, 0),
    };
  }

  // 3. Bolted Top Cover Plate (wide, thin horizontal slab above tank)
  if (wRatio > 0.72 && hRatio < 0.08 && relY > 0.52 && relY < 0.80) {
    return {
      name: "Bolted Tank Top Cover Flange",
      category: "Mechanical Enclosure",
      material: "Machined Steel Cover with Nitrile Oil-Tight Gasket",
      functionText: "Seals the oil tank and mounts the HV/LV bushings and conservator risers.",
      color: 0x334155,
      metalness: 0.62,
      roughness: 0.35,
      explode: new THREE.Vector3(0, 0.36, 0),
    };
  }

  // 4. Side Cooling Radiator Fin Banks (thin in X, protruding in ±Z around mid-height)
  if (wRatio < 0.12 && hRatio > 0.30 && relY < 0.68 && Math.abs(relZ) > 0.48) {
    return {
      name: `Cooling Radiator Fin Bank (${cooling})`,
      category: "Cooling System",
      material: "Galvanized Cold-Rolled Steel Fin Panels",
      functionText: `Dissipates core and winding heat from circulating mineral oil via ${cooling} convection.`,
      color: 0x64748b,
      metalness: 0.68,
      roughness: 0.32,
      explode: new THREE.Vector3(relX * 0.12, 0, relZ >= 0 ? 0.68 : -0.68),
    };
  }

  // 5. Overhead Oil Conservator Tank (horizontal box near top)
  if (relY > 0.74 && wRatio > 0.35) {
    return {
      name: "Overhead Oil Conservator Tank",
      category: "Oil Preservation",
      material: "Painted Mild Steel Expansion Vessel + Silica Breather",
      functionText: "Accommodates thermal oil expansion/contraction and limits oil contact with ambient air.",
      color: 0x52657a,
      metalness: 0.52,
      roughness: 0.36,
      explode: new THREE.Vector3(0, 0.88, relZ >= 0 ? 0.32 : -0.32),
    };
  }

  // 6. Conservator Support Risers (thin vertical tubes near conservator side)
  if (relY > 0.68 && wRatio < 0.08 && Math.abs(relZ) > 0.38) {
    return {
      name: "Conservator Support Pipe & Buchholz Line",
      category: "Protection & Piping",
      material: "Seamless Steel Pipe (Buchholz Relay Connection)",
      functionText: "Supports the conservator vessel and channels gas/oil flow through the Buchholz protection relay.",
      color: 0x3b4758,
      metalness: 0.65,
      roughness: 0.38,
      explode: new THREE.Vector3(0, 0.62, relZ >= 0 ? 0.24 : -0.24),
    };
  }

  // 7. HV Porcelain Insulator Bushing & Shed Rings
  if (relY > 0.68 && (hRatio > 0.15 || (hRatio < 0.05 && wRatio > 0.06))) {
    const isShed = hRatio < 0.05;
    return {
      name: isShed ? "HV Porcelain Insulator Shed" : "HV Porcelain Insulator Bushing",
      category: "High-Voltage Insulation",
      material: "Glazed Brown Electrical Porcelain (IEC 60137)",
      functionText: `Provides creepage distance and dielectric clearance for ${voltage} high-voltage line leads.`,
      color: isShed ? 0xa3593a : 0x8c4a2f,
      metalness: 0.10,
      roughness: 0.22,
      explode: new THREE.Vector3(relX * 0.15, 0.78, relZ * 0.12),
    };
  }

  // 8. LV Copper Bushings
  return {
    name: "LV Electrolytic Copper Bushing",
    category: "Low-Voltage Termination",
    material: "Tin-Plated Electrolytic Copper (EN 50386)",
    functionText: "Carries high-current low-voltage phase and neutral output to the facility main switchgear.",
    color: 0xc87533,
    metalness: 0.85,
    roughness: 0.24,
    explode: new THREE.Vector3(relX * 0.16, 0.66, relZ * 0.14),
  };
}

/**
 * Interactive Three.js 3D Transformer CAD Studio:
 * - Colored multi-material industrial components
 * - Smooth Explode (Disassemble) / Reassemble animation + slider
 * - Blue Raycaster hover & click selection highlight + floating engineering component inspector
 */
function TransformerCadViewer({
  glbUrl,
  title = "Transformer 3D CAD",
  isDryType = false,
  specs = {},
  physicalProps = null,
}) {
  const mountRef = useRef(null);
  const partsRef = useRef([]);
  const cameraRef = useRef(null);
  const controlsRef = useRef(null);
  const defaultCamPosRef = useRef(new THREE.Vector3(3.3, 2.35, 3.7));
  const explodeTargetRef = useRef(0);
  const explodeCurrentRef = useRef(0);
  const hoveredPartRef = useRef(null);
  const pinnedPartRef = useRef(null);

  const [wireframe, setWireframe] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);
  const [explodePercent, setExplodePercent] = useState(0);
  const [activePartInfo, setActivePartInfo] = useState(null);
  const [isPinned, setIsPinned] = useState(false);
  const [loadState, setLoadState] = useState("loading");
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    explodeTargetRef.current = explodePercent / 100;
  }, [explodePercent]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || !glbUrl) return undefined;

    setLoadState("loading");
    setLoadError("");
    setActivePartInfo(null);
    setIsPinned(false);
    pinnedPartRef.current = null;
    hoveredPartRef.current = null;
    partsRef.current = [];
    explodeCurrentRef.current = 0;

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 460;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0c1018");

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.05, 100);
    camera.position.copy(defaultCamPosRef.current);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // Calm industrial studio lighting
    const hemi = new THREE.HemisphereLight(0xf1f5f9, 0x111827, 1.25);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.55);
    keyLight.position.set(5.5, 8.5, 6);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.72);
    fillLight.position.set(-6, 4.5, -4);
    scene.add(fillLight);

    const backLight = new THREE.DirectionalLight(0xe2e8f0, 0.45);
    backLight.position.set(0, 4, -7);
    scene.add(backLight);

    // Floor reference grid
    const grid = new THREE.GridHelper(9, 26, 0x2a3347, 0x161c2a);
    grid.position.y = 0;
    scene.add(grid);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.autoRotate = autoRotate;
    controls.autoRotateSpeed = 0.9;
    controls.minDistance = 1.2;
    controls.maxDistance = 18;
    controls.maxPolarAngle = Math.PI * 0.495;
    controlsRef.current = controls;

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const blueEdgeMat = new THREE.LineBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.95,
    });

    let cancelled = false;
    let rafId = 0;
    let loadedRoot = null;
    let isPointerDown = false;
    let pointerDownPos = { x: 0, y: 0 };

    const updateHighlightVisuals = () => {
      const hovered = hoveredPartRef.current;
      const pinned = pinnedPartRef.current;
      for (const p of partsRef.current) {
        const isHighlighted = p === hovered || p === pinned;
        if (p.material) {
          if (isHighlighted) {
            p.material.emissive.setHex(p === pinned ? 0x2563eb : 0x1d4ed8);
            p.material.emissiveIntensity = p === pinned ? 0.48 : 0.34;
          } else {
            p.material.emissive.setHex(0x000000);
            p.material.emissiveIntensity = 0;
          }
        }
        if (p.edgeOutline) {
          p.edgeOutline.visible = isHighlighted;
        }
      }

      const active = pinned || hovered;
      setActivePartInfo(active ? active.info : null);
      setIsPinned(Boolean(pinned));
    };

    const loader = new GLTFLoader();
    loader.load(
      glbUrl,
      (gltf) => {
        if (cancelled) return;
        const root = gltf.scene;
        loadedRoot = root;

        // Zoo KCL uses Z-up -> orient into Three.js Y-up
        const preBox = new THREE.Box3().setFromObject(root);
        const preSize = new THREE.Vector3();
        preBox.getSize(preSize);
        if (preSize.z > preSize.y * 1.05) {
          root.rotation.x = -Math.PI / 2;
          root.updateMatrixWorld(true);
        }

        // Normalize into ~2.7-unit viewport stage resting cleanly on y=0
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        box.getSize(size);
        const maxDim = Math.max(size.x, size.y, size.z, 0.001);
        const normScale = 2.7 / maxDim;
        root.scale.setScalar(normScale);
        root.updateMatrixWorld(true);

        const scaledBox = new THREE.Box3().setFromObject(root);
        const scaledCenter = new THREE.Vector3();
        scaledBox.getCenter(scaledCenter);
        root.position.x -= scaledCenter.x;
        root.position.z -= scaledCenter.z;
        root.position.y -= scaledBox.min.y;
        root.updateMatrixWorld(true);

        const finalRootBox = new THREE.Box3().setFromObject(root);
        const finalRootSize = new THREE.Vector3();
        finalRootBox.getSize(finalRootSize);

        // Compute mm-per-scene-unit conversion from real Zoo B-Rep bounding box
        const realMaxMm = Math.max(
          Number(physicalProps?.length_mm || 0),
          Number(physicalProps?.width_mm || 0),
          Number(physicalProps?.height_mm || 0),
          1600,
        );
        const mmPerUnit = realMaxMm / Math.max(finalRootSize.x, finalRootSize.y, finalRootSize.z, 0.001);

        const parts = [];
        let partCounter = 1;

        root.traverse((obj) => {
          if (!obj.isMesh) return;
          const meta = classifyTransformerMesh(obj, finalRootBox, isDryType, specs);

          // Real part dimensions in mm
          const pBox = new THREE.Box3().setFromObject(obj);
          const pSize = new THREE.Vector3();
          pBox.getSize(pSize);
          const dimsMm = `${Math.round(pSize.x * mmPerUnit)} × ${Math.round(pSize.z * mmPerUnit)} × ${Math.round(pSize.y * mmPerUnit)} mm`;

          // Apply realistic industrial colored PBR material
          const mat = new THREE.MeshStandardMaterial({
            color: meta.color,
            metalness: meta.metalness,
            roughness: meta.roughness,
            wireframe: false,
          });
          obj.material = mat;

          // Attach crisp blue CAD edge outline (visible on hover / click)
          const edgesGeo = new THREE.EdgesGeometry(obj.geometry, 24);
          const edgeOutline = new THREE.LineSegments(edgesGeo, blueEdgeMat);
          edgeOutline.visible = false;
          edgeOutline.renderOrder = 2;
          obj.add(edgeOutline);

          // Convert world explode direction into mesh parent's local coordinate space
          const parentQuatInv = new THREE.Quaternion();
          if (obj.parent) {
            obj.parent.getWorldQuaternion(parentQuatInv).invert();
          }
          const localExplode = meta.explode
            .clone()
            .divideScalar(normScale)
            .applyQuaternion(parentQuatInv);

          const partRecord = {
            id: `P-${partCounter++}`,
            mesh: obj,
            material: mat,
            edgeOutline,
            homePosition: obj.position.clone(),
            localExplode,
            info: {
              id: `PART-${String(partCounter - 1).padStart(2, "0")}`,
              name: meta.name,
              category: meta.category,
              material: meta.material,
              functionText: meta.functionText,
              dimensionsMm: dimsMm,
            },
          };
          obj.userData.cadPart = partRecord;
          parts.push(partRecord);
        });

        partsRef.current = parts;
        scene.add(root);

        const targetY = finalRootSize.y * 0.48;
        controls.target.set(0, targetY, 0);
        defaultCamPosRef.current.set(3.4, targetY + 1.45, 3.8);
        camera.position.copy(defaultCamPosRef.current);
        controls.update();
        setLoadState("ready");
      },
      undefined,
      (err) => {
        if (cancelled) return;
        setLoadError(err?.message || "Failed to load 3D GLB geometry.");
        setLoadState("error");
      },
    );

    const pickPart = (event) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const meshes = partsRef.current.map((p) => p.mesh);
      const hits = raycaster.intersectObjects(meshes, false);
      if (hits.length > 0) {
        return hits[0].object.userData?.cadPart || null;
      }
      return null;
    };

    const onPointerMove = (event) => {
      if (isPointerDown) return;
      const hitPart = pickPart(event);
      renderer.domElement.style.cursor = hitPart ? "pointer" : "grab";
      if (hitPart !== hoveredPartRef.current) {
        hoveredPartRef.current = hitPart;
        updateHighlightVisuals();
      }
    };

    const onPointerDown = (event) => {
      isPointerDown = true;
      pointerDownPos = { x: event.clientX, y: event.clientY };
    };

    const onPointerUp = (event) => {
      const dx = Math.abs(event.clientX - pointerDownPos.x);
      const dy = Math.abs(event.clientY - pointerDownPos.y);
      isPointerDown = false;
      // Treat click (not orbit drag) as part selection toggle
      if (dx < 5 && dy < 5) {
        const hitPart = pickPart(event);
        pinnedPartRef.current = hitPart === pinnedPartRef.current ? null : hitPart;
        updateHighlightVisuals();
      }
    };

    const onPointerLeave = () => {
      hoveredPartRef.current = null;
      updateHighlightVisuals();
    };

    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("pointerleave", onPointerLeave);

    const animate = () => {
      rafId = window.requestAnimationFrame(animate);

      // Smoothly interpolate explode/disassemble factor every frame
      const diff = explodeTargetRef.current - explodeCurrentRef.current;
      if (Math.abs(diff) > 0.001) {
        explodeCurrentRef.current += diff * 0.12;
        const t = explodeCurrentRef.current;
        for (const p of partsRef.current) {
          p.mesh.position.copy(p.homePosition).addScaledVector(p.localExplode, t);
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 460;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("pointerleave", onPointerLeave);
      controls.dispose();
      blueEdgeMat.dispose();
      if (loadedRoot) {
        loadedRoot.traverse((obj) => {
          if (obj.isMesh || obj.isLineSegments) {
            obj.geometry?.dispose();
            if (Array.isArray(obj.material)) {
              obj.material.forEach((m) => m.dispose());
            } else if (obj.material && obj.material !== blueEdgeMat) {
              obj.material.dispose();
            }
          }
        });
      }
      renderer.dispose();
    };
  }, [glbUrl, isDryType]);

  useEffect(() => {
    for (const p of partsRef.current) {
      if (p.material) p.material.wireframe = wireframe;
    }
  }, [wireframe]);

  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotate;
    }
  }, [autoRotate]);

  const handleToggleExplode = () => {
    setExplodePercent((prev) => (prev > 10 ? 0 : 100));
  };

  const handleResetView = () => {
    setExplodePercent(0);
    pinnedPartRef.current = null;
    setActivePartInfo(null);
    setIsPinned(false);
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.copy(defaultCamPosRef.current);
      controlsRef.current.update();
    }
  };

  return (
    <div className="eng-cad-canvas-shell" aria-label={title}>
      <div className="eng-cad-toolbar">
        <span className="eng-cad-toolbar-badge">
          <span className="eng-sidebar-dot" />
          <span>Zoo MCP · Interactive Colored B-Rep</span>
        </span>

        <div className="eng-cad-toolbar-actions">
          <button
            type="button"
            className={`eng-cad-ctrl-btn${explodePercent > 10 ? " is-active" : ""}`}
            onClick={handleToggleExplode}
          >
            {explodePercent > 10 ? "Reassemble" : "Disassemble"}
          </button>

          <label className="eng-cad-slider-wrap" title="Exploded view separation">
            <span>{explodePercent}%</span>
            <input
              type="range"
              min="0"
              max="100"
              step="5"
              value={explodePercent}
              onChange={(e) => setExplodePercent(Number(e.target.value))}
              aria-label="Explode disassembly percentage"
            />
          </label>

          <button
            type="button"
            className={`eng-cad-ctrl-btn${wireframe ? " is-active" : ""}`}
            onClick={() => setWireframe((w) => !w)}
          >
            Wireframe
          </button>

          <button
            type="button"
            className={`eng-cad-ctrl-btn${autoRotate ? " is-active" : ""}`}
            onClick={() => setAutoRotate((a) => !a)}
          >
            {autoRotate ? "Pause" : "Orbit"}
          </button>

          <button type="button" className="eng-cad-ctrl-btn" onClick={handleResetView}>
            Reset
          </button>
        </div>
      </div>

      <div ref={mountRef} className="eng-cad-webgl-mount" />

      {/* Blue-accent Component Inspector HUD on hover or click */}
      {activePartInfo && (
        <div className="eng-cad-part-hud" role="status">
          <div className="eng-cad-part-hud-head">
            <span className="eng-cad-part-tag">{activePartInfo.category}</span>
            <span className="eng-cad-part-pin">
              {isPinned ? "Pinned · Click empty space to clear" : "Hovering · Click to pin"}
            </span>
          </div>
          <strong>{activePartInfo.name}</strong>
          <p>{activePartInfo.functionText}</p>
          <div className="eng-cad-part-meta">
            <span>Material: <strong>{activePartInfo.material}</strong></span>
            <span>Part Size: <strong>{activePartInfo.dimensionsMm}</strong></span>
          </div>
        </div>
      )}

      {loadState === "loading" && (
        <div className="eng-cad-overlay-msg">Loading colored 3D B-Rep assembly...</div>
      )}
      {loadState === "error" && (
        <div className="eng-cad-overlay-msg is-error">{loadError}</div>
      )}

      <div className="eng-cad-hint">
        Hover any component for blue inspection · Click to pin · Use Disassemble / Slider to inspect internal assembly
      </div>
    </div>
  );
}

export default TransformerCadViewer;
