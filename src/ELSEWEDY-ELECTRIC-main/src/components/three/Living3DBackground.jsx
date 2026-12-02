import { useEffect, useRef } from "react";

const SIGNAL_COLORS = [
  { hex: "#29b6d1", rgb: "41, 182, 209" },
  { hex: "#ff3b42", rgb: "255, 59, 66" },
  { hex: "#38bdf8", rgb: "56, 189, 248" },
  { hex: "#f59e0b", rgb: "245, 158, 11" },
];

// Build orthogonal + 45°-chamfered PCB traces tiled over a generous logical plane
// so the circuit can pan continuously with seamless depth movement.
function buildCircuitBoard(width, height) {
  const cell = 64;
  const padX = cell * 4;
  const padY = cell * 4;
  const cols = Math.ceil((width + padX * 2) / cell);
  const rows = Math.ceil((height + padY * 2) / cell);

  const traces = [];
  const pads = [];
  const chips = [];

  // Deterministic pseudo-random helper so layout is clean and balanced on resize
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Create subtle IC microchip blocks on the board
  const chipCount = Math.max(5, Math.min(11, Math.floor((width * height) / 170000)));
  for (let i = 0; i < chipCount; i += 1) {
    const cx = -padX * 0.5 + Math.floor(rand() * (cols - 4) + 2) * cell;
    const cy = -padY * 0.5 + Math.floor(rand() * (rows - 4) + 2) * cell;
    const cw = (rand() > 0.5 ? 2 : 1) * cell;
    const ch = (rand() > 0.5 ? 2 : 1) * cell;
    chips.push({ x: cx, y: cy, w: cw, h: ch, pins: Math.max(3, Math.floor(cw / 18)) });
  }

  // Generate routed PCB traces (orthogonal + 45° diagonal doglegs)
  const traceCount = Math.max(28, Math.min(62, Math.floor((width + height) / 38)));
  const dirs = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];

  for (let t = 0; t < traceCount; t += 1) {
    let gx = Math.floor(rand() * cols) * cell - padX;
    let gy = Math.floor(rand() * rows) * cell - padY;
    const points = [{ x: gx, y: gy }];
    const segments = 3 + Math.floor(rand() * 5);
    let dirIdx = Math.floor(rand() * 4); // start orthogonal

    for (let s = 0; s < segments; s += 1) {
      const [dx, dy] = dirs[dirIdx];
      const steps = dirIdx >= 4 ? 1 : 1 + Math.floor(rand() * 3);
      gx += dx * steps * cell;
      gy += dy * steps * cell;
      points.push({ x: gx, y: gy });

      // Alternate between orthogonal and 45° chamfer bends like a real PCB
      if (rand() > 0.45 && dirIdx < 4) {
        dirIdx = 4 + Math.floor(rand() * 4);
      } else {
        dirIdx = Math.floor(rand() * 4);
      }
    }

    // Precompute segment lengths for smooth constant-speed signal travel
    const segLengths = [];
    let totalLength = 0;
    for (let i = 0; i < points.length - 1; i += 1) {
      const len = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
      segLengths.push(len);
      totalLength += len;
    }

    if (totalLength < cell) continue;

    const layer = t % 3 === 0 ? 1 : 0; // 0 = deep background layer, 1 = foreground parallax layer
    const color = SIGNAL_COLORS[t % SIGNAL_COLORS.length];

    traces.push({ points, segLengths, totalLength, layer, color });

    // Start & end via pads
    pads.push({ x: points[0].x, y: points[0].y, layer, kind: "via", color });
    pads.push({
      x: points[points.length - 1].x,
      y: points[points.length - 1].y,
      layer,
      kind: rand() > 0.45 ? "via" : "square",
      color,
    });
  }

  // Create multiple live traveling signals across the circuit traces
  const signals = traces.flatMap((trace, idx) => {
    const count = idx % 3 === 0 ? 2 : 1;
    return Array.from({ length: count }, (_, k) => ({
      trace,
      progress: (rand() + k * 0.5) % 1,
      speed: (0.09 + rand() * 0.16) * (trace.layer === 1 ? 1.15 : 0.85),
      reverse: rand() > 0.5,
      tailRatio: Math.min(0.28, 95 / trace.totalLength),
      color: trace.color,
    }));
  });

  return { traces, pads, chips, signals };
}

function sampleTrace(trace, dist) {
  let remaining = Math.max(0, Math.min(trace.totalLength, dist));
  for (let i = 0; i < trace.segLengths.length; i += 1) {
    const segLen = trace.segLengths[i];
    if (remaining <= segLen || i === trace.segLengths.length - 1) {
      const ratio = segLen > 0 ? remaining / segLen : 0;
      const a = trace.points[i];
      const b = trace.points[i + 1];
      return {
        x: a.x + (b.x - a.x) * ratio,
        y: a.y + (b.y - a.y) * ratio,
      };
    }
    remaining -= segLen;
  }
  return trace.points[0];
}

function Living3DBackground({ motionEnabled = true, theme = "dark" }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let board = buildCircuitBoard(width, height);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      board = buildCircuitBoard(width, height);
    };

    resize();
    window.addEventListener("resize", resize);

    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    const handlePointerMove = (event) => {
      pointer.tx = (event.clientX / Math.max(width, 1) - 0.5) * 34;
      pointer.ty = (event.clientY / Math.max(height, 1) - 0.5) * 24;
    };
    window.addEventListener("pointermove", handlePointerMove, { passive: true });

    let rafId = 0;
    let time = 0;
    let lastTs = performance.now();

    const drawFrame = (now) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      if (motionEnabled) time += dt;

      ctx.clearRect(0, 0, width, height);
      const isDark = theme === "dark";

      pointer.x += (pointer.tx - pointer.x) * 0.05;
      pointer.y += (pointer.ty - pointer.y) * 0.05;

      // Continuous gentle autonomous drift so background is always moving
      const autoDriftX = Math.sin(time * 0.22) * 26;
      const autoDriftY = Math.cos(time * 0.17) * 18;

      const layerOffset = (layer) => {
        const depth = layer === 1 ? 1.15 : 0.62;
        return {
          ox: (autoDriftX - pointer.x) * depth,
          oy: (autoDriftY - pointer.y) * depth,
        };
      };

      // 1. Draw subtle microchip footprints
      ctx.save();
      const chipOff = layerOffset(0);
      for (const chip of board.chips) {
        const cx = chip.x + chipOff.ox;
        const cy = chip.y + chipOff.oy;
        ctx.fillStyle = isDark ? "rgba(15, 34, 62, 0.34)" : "rgba(27, 43, 66, 0.045)";
        ctx.strokeStyle = isDark ? "rgba(41, 182, 209, 0.18)" : "rgba(27, 43, 66, 0.12)";
        ctx.lineWidth = 1;
        ctx.fillRect(cx, cy, chip.w, chip.h);
        ctx.strokeRect(cx, cy, chip.w, chip.h);

        // Inner die mark + pins
        ctx.strokeStyle = isDark ? "rgba(227, 38, 44, 0.22)" : "rgba(227, 38, 44, 0.16)";
        ctx.strokeRect(cx + 8, cy + 8, chip.w - 16, chip.h - 16);

        ctx.fillStyle = isDark ? "rgba(41, 182, 209, 0.28)" : "rgba(27, 43, 66, 0.16)";
        for (let p = 0; p < chip.pins; p += 1) {
          const px = cx + ((p + 0.5) / chip.pins) * chip.w;
          ctx.fillRect(px - 2, cy - 5, 4, 5);
          ctx.fillRect(px - 2, cy + chip.h, 4, 5);
        }
      }
      ctx.restore();

      // 2. Draw PCB circuit traces
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const trace of board.traces) {
        const { ox, oy } = layerOffset(trace.layer);
        ctx.beginPath();
        trace.points.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x + ox, pt.y + oy);
          else ctx.lineTo(pt.x + ox, pt.y + oy);
        });
        ctx.lineWidth = trace.layer === 1 ? 1.5 : 1.05;
        ctx.strokeStyle = isDark
          ? trace.layer === 1
            ? "rgba(41, 182, 209, 0.22)"
            : "rgba(96, 165, 250, 0.13)"
          : trace.layer === 1
            ? "rgba(14, 165, 198, 0.19)"
            : "rgba(27, 43, 66, 0.09)";
        ctx.stroke();
      }

      // 3. Draw circuit vias & terminal pads
      for (const pad of board.pads) {
        const { ox, oy } = layerOffset(pad.layer);
        const px = pad.x + ox;
        const py = pad.y + oy;

        if (pad.kind === "square") {
          ctx.fillStyle = isDark ? "rgba(41, 182, 209, 0.25)" : "rgba(27, 43, 66, 0.15)";
          ctx.fillRect(px - 3, py - 3, 6, 6);
        } else {
          ctx.beginPath();
          ctx.arc(px, py, pad.layer === 1 ? 3.8 : 2.8, 0, Math.PI * 2);
          ctx.fillStyle = isDark ? "#071324" : "#eef4ff";
          ctx.fill();
          ctx.lineWidth = 1.3;
          ctx.strokeStyle = isDark
            ? `rgba(${pad.color.rgb}, 0.42)`
            : `rgba(${pad.color.rgb}, 0.34)`;
          ctx.stroke();
        }
      }

      // 4. Draw high-speed traveling electric signals along traces
      for (const sig of board.signals) {
        if (motionEnabled) {
          sig.progress = (sig.progress + sig.speed * dt) % 1;
        }
        const { ox, oy } = layerOffset(sig.trace.layer);
        const pHead = sig.reverse ? 1 - sig.progress : sig.progress;
        const headDist = pHead * sig.trace.totalLength;
        const tailLen = sig.tailRatio * sig.trace.totalLength;
        const tailDist = sig.reverse
          ? Math.min(sig.trace.totalLength, headDist + tailLen)
          : Math.max(0, headDist - tailLen);

        // Draw segmented glowing signal trail
        const steps = 10;
        for (let s = 0; s < steps; s += 1) {
          const t0 = s / steps;
          const t1 = (s + 1) / steps;
          const d0 = tailDist + (headDist - tailDist) * t0;
          const d1 = tailDist + (headDist - tailDist) * t1;
          const p0 = sampleTrace(sig.trace, d0);
          const p1 = sampleTrace(sig.trace, d1);

          ctx.beginPath();
          ctx.moveTo(p0.x + ox, p0.y + oy);
          ctx.lineTo(p1.x + ox, p1.y + oy);
          ctx.lineWidth = (sig.trace.layer === 1 ? 2.8 : 2.0) * (0.35 + t1 * 0.65);
          ctx.strokeStyle = `rgba(${sig.color.rgb}, ${(t1 * (isDark ? 0.92 : 0.72)).toFixed(3)})`;
          ctx.stroke();
        }

        // Bright glowing signal head + soft bloom
        const head = sampleTrace(sig.trace, headDist);
        const hx = head.x + ox;
        const hy = head.y + oy;

        const glow = ctx.createRadialGradient(hx, hy, 0, hx, hy, sig.trace.layer === 1 ? 13 : 9);
        glow.addColorStop(0, `rgba(${sig.color.rgb}, ${isDark ? 0.95 : 0.75})`);
        glow.addColorStop(0.4, `rgba(${sig.color.rgb}, ${isDark ? 0.35 : 0.22})`);
        glow.addColorStop(1, `rgba(${sig.color.rgb}, 0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(hx, hy, sig.trace.layer === 1 ? 13 : 9, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(hx, hy, sig.trace.layer === 1 ? 2.2 : 1.6, 0, Math.PI * 2);
        ctx.fill();

        // Trigger a crisp signal ripple when arriving near either endpoint
        if (sig.progress < 0.08 || sig.progress > 0.92) {
          const ripplePhase = sig.progress < 0.08 ? sig.progress / 0.08 : (1 - sig.progress) / 0.08;
          ctx.beginPath();
          ctx.arc(hx, hy, 5 + (1 - ripplePhase) * 14, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(${sig.color.rgb}, ${(ripplePhase * 0.55).toFixed(3)})`;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      }

      if (motionEnabled) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    rafId = window.requestAnimationFrame(drawFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", handlePointerMove);
    };
  }, [motionEnabled, theme]);

  return (
    <div className="swedec-3d-backdrop" aria-hidden="true">
      <div className="swedec-3d-aurora-layer" />
      <div className="swedec-3d-grid-floor" />
      <div className="swedec-3d-orb swedec-3d-orb--cyan" />
      <div className="swedec-3d-orb swedec-3d-orb--red" />
      <div className="swedec-3d-orb swedec-3d-orb--cobalt" />
      <canvas ref={canvasRef} className="swedec-3d-canvas" />
      <div className="swedec-3d-ring swedec-3d-ring--one" />
      <div className="swedec-3d-ring swedec-3d-ring--two" />
    </div>
  );
}

export default Living3DBackground;
