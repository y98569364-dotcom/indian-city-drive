/**
 * Live Rotating Circular Minimap Radar
 */
export class Minimap {
  constructor(canvas, mapFeatures) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.features = mapFeatures;
    this.scale = 0.72; // pixels per world meter
  }

  update(vehicle) {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const cx = w / 2;
    const cy = h / 2;

    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, cx - 2, 0, Math.PI * 2);
    ctx.clip();

    // Background
    ctx.fillStyle = '#18222d';
    ctx.fillRect(0, 0, w, h);

    // Rotate world around player heading (heading up)
    ctx.translate(cx, cy);
    ctx.rotate(vehicle.heading - Math.PI);

    const px = vehicle.position.x;
    const pz = vehicle.position.z;
    const s = this.scale;

    // Roads
    ctx.fillStyle = '#4c5664';
    for (const r of this.features.roads) {
      const rx = (r.x - px) * s;
      const rz = (r.z - pz) * s;
      if (r.round) {
        ctx.beginPath();
        ctx.arc(rx, rz, (r.w * 0.5) * s, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(rx - (r.w * s) / 2, rz - (r.h * s) / 2, r.w * s, r.h * s);
      }
    }

    // Buildings
    ctx.fillStyle = '#8b9cb0';
    for (const b of this.features.buildings) {
      const bx = (b.x - px) * s;
      const bz = (b.z - pz) * s;
      ctx.fillRect(bx - (b.w * s) / 2, bz - (b.h * s) / 2, b.w * s, b.h * s);
    }

    // Chowk Clocktower Golden Marker
    ctx.fillStyle = '#ffc94d';
    for (const lm of this.features.landmarks) {
      ctx.beginPath();
      ctx.arc((lm.x - px) * s, (lm.z - pz) * s, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // Player Arrow (always center pointing up)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#ff5e3a';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
