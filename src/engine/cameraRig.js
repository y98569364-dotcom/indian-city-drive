import * as THREE from 'three';

/**
 * Damped 3-Mode Driving Camera Rig
 * --------------------------------
 * Modes:
 * - CHASE:  Smooth third-person follow with turn look-ahead & dynamic speed FOV
 * - CLOSE:  Tight action camera closer to rear bumper
 * - HOOD:   First-person bonnet view
 * Also supports touch/mouse drag orbit that auto-recenters when driving.
 */

export class CameraRig {
  constructor(camera, domElement) {
    this.camera = camera;
    this.modes = ['CHASE', 'CLOSE', 'HOOD'];
    this.modeIdx = 0;

    this.currentPos = new THREE.Vector3(0, 6, 28);
    this.currentLookAt = new THREE.Vector3(0, 1.4, 18);

    // Optional manual orbit drag
    this.orbitYaw = 0;
    this.orbitActive = false;
    this.lastPointerX = 0;
    this.orbitPointerId = null;

    domElement.addEventListener('pointerdown', (e) => {
      if (e.target !== domElement) return;
      this.orbitActive = true;
      this.orbitPointerId = e.pointerId;
      this.lastPointerX = e.clientX;
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.orbitActive || e.pointerId !== this.orbitPointerId) return;
      const dx = e.clientX - this.lastPointerX;
      this.lastPointerX = e.clientX;
      this.orbitYaw -= dx * 0.0055;
    });
    window.addEventListener('pointerup', (e) => {
      if (e.pointerId === this.orbitPointerId) {
        this.orbitActive = false;
        this.orbitPointerId = null;
      }
    });
  }

  cycleMode() {
    this.modeIdx = (this.modeIdx + 1) % this.modes.length;
    this.orbitYaw = 0;
    return this.modes[this.modeIdx];
  }

  getModeName() {
    return this.modes[this.modeIdx];
  }

  update(dt, vehicle, colliders) {
    const mode = this.modes[this.modeIdx];
    const clampedDt = Math.min(dt, 0.05);

    // Auto-recenter manual orbit when driving
    if (!this.orbitActive && Math.abs(vehicle.speed) > 1.2) {
      this.orbitYaw = THREE.MathUtils.lerp(this.orbitYaw, 0, 1 - Math.exp(-3.5 * clampedDt));
    }

    // Dynamic FOV with speed
    const speedRatio = Math.min(1, Math.abs(vehicle.speed) / 28);
    const targetFov = (mode === 'HOOD' ? 68 : 60) + speedRatio * 12;
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-5 * clampedDt));
    this.camera.updateProjectionMatrix();

    const yaw = vehicle.heading + this.orbitYaw;
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);

    if (mode === 'HOOD') {
      const fwdX = Math.sin(vehicle.heading);
      const fwdZ = Math.cos(vehicle.heading);
      this.camera.position.set(
        vehicle.position.x + fwdX * 0.45,
        vehicle.position.y + 1.52 + vehicle.bounceY,
        vehicle.position.z + fwdZ * 0.45
      );
      this.camera.lookAt(
        vehicle.position.x + fwdX * 16 + Math.sin(vehicle.steerAngle) * 2.2,
        vehicle.position.y + 1.28,
        vehicle.position.z + fwdZ * 16
      );
      return;
    }

    const dist = mode === 'CLOSE' ? 5.8 : 7.5;
    const height = mode === 'CLOSE' ? 2.45 : 3.0;
    const lookAhead = 6.5 + speedRatio * 4.0;
    const turnLead = vehicle.steerAngle * 2.4;

    const desiredPos = new THREE.Vector3(
      vehicle.position.x - sinY * dist,
      vehicle.position.y + height,
      vehicle.position.z - cosY * dist
    );

    // Segment ray-march car pivot -> desiredPos; stop in front of walls.
    {
      const origin = new THREE.Vector3(vehicle.position.x,
        vehicle.position.y + 1.5, vehicle.position.z);
      const seg = desiredPos.clone().sub(origin);
      const segLen = seg.length();
      const steps = 12;
      let hitT = 1;
      const pt = new THREE.Vector3();
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        pt.copy(origin).addScaledVector(seg, t);
        for (let j = 0; j < colliders.length; j++) {
          const b = colliders[j];
          if (pt.x > b.min.x - 0.35 && pt.x < b.max.x + 0.35 &&
              pt.y > b.min.y - 0.35 && pt.y < b.max.y + 0.35 &&
              pt.z > b.min.z - 0.35 && pt.z < b.max.z + 0.35) {
            hitT = Math.min(hitT, Math.max(0, t - 1 / steps));
            break;
          }
        }
        if (hitT < 1) break;
      }
      if (hitT < 1) {
        const minT = Math.min(1, 2.2 / Math.max(segLen, 0.001));
        desiredPos.copy(origin).addScaledVector(seg, Math.max(hitT, minT));
      }
    }

    const desiredLook = new THREE.Vector3(
      vehicle.position.x + Math.sin(vehicle.heading + turnLead * 0.15) * lookAhead,
      vehicle.position.y + 1.35,
      vehicle.position.z + Math.cos(vehicle.heading + turnLead * 0.15) * lookAhead
    );

    const posSmooth = 1 - Math.exp(-7.5 * clampedDt);
    const lookSmooth = 1 - Math.exp(-10.0 * clampedDt);
    this.currentPos.lerp(desiredPos, posSmooth);
    this.currentLookAt.lerp(desiredLook, lookSmooth);

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLookAt);
  }
}
