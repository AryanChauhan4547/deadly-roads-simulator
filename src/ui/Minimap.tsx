import React, { useEffect, useRef } from 'react';
import type { MinimapData } from '../game/GameController.ts';

export interface MinimapProps {
  minimap: MinimapData;
  vehicleWorldPos: { x: number; z: number };
  nextStopName?: string | null;
}

/**
 * Route minimap drawn from real road-graph geometry: the sampled main
 * corridor polyline, named nodes, the next mission stop and the live
 * vehicle position/heading. North-up, fit-to-route.
 */
export const Minimap: React.FC<MinimapProps> = ({
  minimap,
  vehicleWorldPos,
  nextStopName,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(13, 15, 14, 0.92)';
    ctx.fillRect(0, 0, w, h);

    const points = minimap.routePoints;
    if (points.length < 2) return;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of points) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z);
      maxZ = Math.max(maxZ, p.z);
    }
    const pad = 14;
    const scale = Math.min(
      (w - pad * 2) / Math.max(1, maxX - minX),
      (h - pad * 2) / Math.max(1, maxZ - minZ),
    );
    const project = (x: number, z: number): [number, number] => [
      pad + (x - minX) * scale + (w - pad * 2 - (maxX - minX) * scale) / 2,
      // North (+Z world) up.
      h - pad - (z - minZ) * scale - (h - pad * 2 - (maxZ - minZ) * scale) / 2,
    ];

    // Route corridor.
    ctx.beginPath();
    points.forEach((p, i) => {
      const [px, py] = project(p.x, p.z);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = 'rgba(242, 240, 234, 0.28)';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.strokeStyle = '#e8a33d';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Named nodes.
    ctx.font = '600 8px system-ui, sans-serif';
    for (const node of minimap.nodes) {
      if (node.kind === 'passing_bay') continue;
      const [px, py] = project(node.x, node.z);
      ctx.fillStyle = node.kind === 'summit' ? '#f5b95c' : '#c3bfb4';
      ctx.beginPath();
      ctx.arc(px, py, node.kind === 'terminal' || node.kind === 'summit' ? 3 : 2, 0, Math.PI * 2);
      ctx.fill();
      if (node.kind === 'terminal' || node.kind === 'summit' || node.kind === 'village') {
        ctx.fillStyle = 'rgba(242, 240, 234, 0.75)';
        ctx.fillText(node.name, px + 5, py + 3);
      }
    }

    // Next stop marker.
    if (minimap.nextStopPos) {
      const [px, py] = project(minimap.nextStopPos.x, minimap.nextStopPos.z);
      ctx.strokeStyle = '#93c572';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#93c572';
      ctx.beginPath();
      ctx.arc(px, py, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Vehicle arrow (heading: 0 = +Z/north, clockwise toward +X/east).
    const [vx, vy] = project(vehicleWorldPos.x, vehicleWorldPos.z);
    const heading = minimap.vehicleHeadingRad;
    const dx = Math.sin(heading);
    const dy = -Math.cos(heading);
    const pxn = -dy;
    const pyn = dx;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#17130a';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(vx + dx * 8, vy + dy * 8);
    ctx.lineTo(vx - dx * 5 + pxn * 4.5, vy - dy * 5 + pyn * 4.5);
    ctx.lineTo(vx - dx * 5 - pxn * 4.5, vy - dy * 5 - pyn * 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // North indicator.
    ctx.fillStyle = 'rgba(242, 240, 234, 0.8)';
    ctx.font = '700 9px system-ui, sans-serif';
    ctx.fillText('N', w - 14, 14);
    ctx.beginPath();
    ctx.moveTo(w - 11, 17);
    ctx.lineTo(w - 14, 24);
    ctx.lineTo(w - 8, 24);
    ctx.closePath();
    ctx.fill();
  }, [minimap, vehicleWorldPos]);

  return (
    <div className="dr-minimap" data-testid="hud-minimap">
      <canvas ref={canvasRef} width={208} height={168} aria-label="Route minimap" />
      {nextStopName && (
        <div className="dr-minimap-caption">
          Next: <strong>{nextStopName}</strong>
        </div>
      )}
    </div>
  );
};
