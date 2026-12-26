import { useEffect, useRef, useState } from "react";

const SLICE_PALETTES = {
  "In Progress": { top: [112, 174, 248], side: [67, 114, 182] },
  Completed: { top: [85, 206, 140], side: [52, 146, 98] },
  "Under Review": { top: [232, 172, 68], side: [166, 117, 36] },
  "On Hold": { top: [142, 152, 168], side: [93, 102, 117] },
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function rgbStr(rgb, factor = 1) {
  const r = clamp(Math.round(rgb[0] * factor), 0, 255);
  const g = clamp(Math.round(rgb[1] * factor), 0, 255);
  const b = clamp(Math.round(rgb[2] * factor), 0, 255);
  return `rgb(${r}, ${g}, ${b})`;
}

function normalize(v) {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function StatusDonut3D({ data, selectedStatus, onSelectStatus }) {
  const canvasRef = useRef(null);
  const rotationRef = useRef({ yaw: -1.72, pitch: 0.92 });
  const dragRef = useRef({ active: false, moved: false, startX: 0, startY: 0, startYaw: 0, startPitch: 0 });
  const liftsRef = useRef({});
  const hitPolygonsRef = useRef([]);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    let rafId = 0;
    const width = 260;
    const height = 190;

    const total = data.reduce((sum, item) => sum + item.count, 0) || 1;
    const gap = 0.045;
    const usableAngle = Math.PI * 2 - gap * data.length;

    const slices = [];
    let cursor = 0;
    data.forEach((item) => {
      const span = (item.count / total) * usableAngle;
      slices.push({
        ...item,
        startAngle: cursor,
        endAngle: cursor + span,
        midAngle: cursor + span / 2,
        palette: SLICE_PALETTES[item.label] || { top: [148, 163, 184], side: [100, 116, 139] },
      });
      cursor += span + gap;
    });

    const lightDir = normalize([-0.45, -0.55, 0.78]);

    const projectPoint = (x, y, z, yaw, pitch) => {
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const x1 = x * cy - y * sy;
      const y1 = x * sy + y * cy;
      const z1 = z;

      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);
      const y2 = y1 * cp - z1 * sp;
      const z2 = y1 * sp + z1 * cp;

      const perspective = 520 / (520 - z2);
      return {
        sx: width / 2 + x1 * perspective,
        sy: height / 2 + 4 + y2 * perspective,
        depth: z2,
        p3: [x1, y2, z2],
      };
    };

    const renderFrame = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const dpr = Math.min(window.devicePixelRatio || 2, 2);
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      let needsMoreAnimation = false;
      slices.forEach((slice) => {
        const target = selectedStatus === slice.label ? 1 : 0;
        const current = liftsRef.current[slice.label] ?? 0;
        const next = current + (target - current) * 0.18;
        if (Math.abs(target - next) > 0.005) {
          liftsRef.current[slice.label] = next;
          needsMoreAnimation = true;
        } else {
          liftsRef.current[slice.label] = target;
        }
      });

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const { yaw, pitch } = rotationRef.current;
      const outerR = 82;
      const innerR = 48;
      const thickness = 26;
      const halfH = thickness / 2;

      const faces = [];

      const pushQuad = (pts3D, baseRgb, sliceLabel, shadeBoost = 1, isTop = false) => {
        const projected = pts3D.map(([x, y, z]) => projectPoint(x, y, z, yaw, pitch));
        const p0 = projected[0].p3;
        const p1 = projected[1].p3;
        const p2 = projected[2].p3;
        const normal = normalize(cross(sub(p1, p0), sub(p2, p0)));
        const facing = Math.abs(normal[2]);
        const diffuse = Math.abs(dot(normal, lightDir));
        const shade = isTop
          ? (0.86 + 0.18 * diffuse) * shadeBoost
          : (0.62 + 0.36 * diffuse + 0.06 * facing) * shadeBoost;

        const depth =
          (projected[0].depth + projected[1].depth + projected[2].depth + projected[3].depth) / 4;

        faces.push({
          points: projected,
          depth,
          color: rgbStr(baseRgb, shade),
          label: sliceLabel,
          isTop,
        });
      };

      slices.forEach((slice) => {
        const lift = liftsRef.current[slice.label] ?? 0;
        const liftZ = lift * 15;
        const liftRadial = lift * 5;
        const dx = Math.cos(slice.midAngle) * liftRadial;
        const dy = Math.sin(slice.midAngle) * liftRadial;
        const zTop = halfH + liftZ;
        const zBot = -halfH + liftZ;
        const highlightBoost = selectedStatus === slice.label ? 1.08 : 1;

        const steps = Math.max(8, Math.ceil(((slice.endAngle - slice.startAngle) * 180) / Math.PI / 5));

        for (let i = 0; i < steps; i += 1) {
          const a0 = slice.startAngle + ((slice.endAngle - slice.startAngle) * i) / steps;
          const a1 = slice.startAngle + ((slice.endAngle - slice.startAngle) * (i + 1)) / steps;
          const c0 = Math.cos(a0);
          const s0 = Math.sin(a0);
          const c1 = Math.cos(a1);
          const s1 = Math.sin(a1);

          const ox0 = c0 * outerR + dx;
          const oy0 = s0 * outerR + dy;
          const ox1 = c1 * outerR + dx;
          const oy1 = s1 * outerR + dy;

          const ix0 = c0 * innerR + dx;
          const iy0 = s0 * innerR + dy;
          const ix1 = c1 * innerR + dx;
          const iy1 = s1 * innerR + dy;

          // Outer wall
          pushQuad(
            [
              [ox0, oy0, zTop],
              [ox1, oy1, zTop],
              [ox1, oy1, zBot],
              [ox0, oy0, zBot],
            ],
            slice.palette.side,
            slice.label,
            highlightBoost,
            false,
          );

          // Inner wall
          pushQuad(
            [
              [ix1, iy1, zTop],
              [ix0, iy0, zTop],
              [ix0, iy0, zBot],
              [ix1, iy1, zBot],
            ],
            slice.palette.side,
            slice.label,
            0.82 * highlightBoost,
            false,
          );

          // Top face
          pushQuad(
            [
              [ox0, oy0, zTop],
              [ox1, oy1, zTop],
              [ix1, iy1, zTop],
              [ix0, iy0, zTop],
            ],
            slice.palette.top,
            slice.label,
            highlightBoost,
            true,
          );
        }

        // Start & end flat caps
        [slice.startAngle, slice.endAngle].forEach((angle) => {
          const c = Math.cos(angle);
          const s = Math.sin(angle);
          pushQuad(
            [
              [c * innerR + dx, s * innerR + dy, zTop],
              [c * outerR + dx, s * outerR + dy, zTop],
              [c * outerR + dx, s * outerR + dy, zBot],
              [c * innerR + dx, s * innerR + dy, zBot],
            ],
            slice.palette.side,
            slice.label,
            0.9 * highlightBoost,
            false,
          );
        });
      });

      faces.sort((a, b) => a.depth - b.depth);

      const hitPolygons = [];
      faces.forEach((face) => {
        ctx.beginPath();
        ctx.moveTo(face.points[0].sx, face.points[0].sy);
        ctx.lineTo(face.points[1].sx, face.points[1].sy);
        ctx.lineTo(face.points[2].sx, face.points[2].sy);
        ctx.lineTo(face.points[3].sx, face.points[3].sy);
        ctx.closePath();
        ctx.fillStyle = face.color;
        ctx.fill();
        ctx.strokeStyle = face.color;
        ctx.lineWidth = 0.7;
        ctx.stroke();

        hitPolygons.push({
          label: face.label,
          points: face.points,
        });
      });

      hitPolygonsRef.current = hitPolygons;
      ctx.restore();

      if (needsMoreAnimation) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();

    const canvas = canvasRef.current;
    const rerenderOnRotate = () => {
      window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(renderFrame);
    };

    if (canvas) {
      canvas.__rerender3D = rerenderOnRotate;
    }

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [data, selectedStatus]);

  const pointInQuad = (px, py, pts) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
      const xi = pts[i].sx;
      const yi = pts[i].sy;
      const xj = pts[j].sx;
      const yj = pts[j].sy;
      const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-6) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  };

  const handlePointerDown = (event) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      active: true,
      moved: false,
      startX: event.clientX,
      startY: event.clientY,
      startYaw: rotationRef.current.yaw,
      startPitch: rotationRef.current.pitch,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (event) => {
    if (!dragRef.current.active) return;
    const dx = event.clientX - dragRef.current.startX;
    const dy = event.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 4) {
      dragRef.current.moved = true;
    }
    rotationRef.current = {
      yaw: dragRef.current.startYaw + dx * 0.012,
      pitch: clamp(dragRef.current.startPitch + dy * 0.008, 0.45, 1.28),
    };
    canvasRef.current?.__rerender3D?.();
  };

  const handlePointerUp = (event) => {
    if (!dragRef.current.active) return;
    const wasDrag = dragRef.current.moved;
    dragRef.current.active = false;
    setIsDragging(false);

    if (!wasDrag && canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const px = ((event.clientX - rect.left) / rect.width) * 260;
      const py = ((event.clientY - rect.top) / rect.height) * 190;
      const polys = hitPolygonsRef.current;
      for (let i = polys.length - 1; i >= 0; i -= 1) {
        if (pointInQuad(px, py, polys[i].points)) {
          const clicked = polys[i].label;
          onSelectStatus?.(selectedStatus === clicked ? null : clicked);
          return;
        }
      }
      onSelectStatus?.(null);
    }
  };

  return (
    <canvas
      ref={canvasRef}
      className={`dashboard-donut-3d-canvas${isDragging ? " is-dragging" : ""}`}
      width={520}
      height={380}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      role="img"
      aria-label="Interactive 3D donut chart: 12 total projects — 5 in progress, 3 completed, 3 under review, 1 on hold"
    />
  );
}

export default StatusDonut3D;
