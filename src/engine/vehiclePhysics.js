import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MODEL_FILES, USE_CUSTOM_CAR_GLB, CITY_METRICS } from '../config/assetManifest.js';
import { enhanceLoadedGLB } from './lightingPBR.js';

/**
 * Vehicle Physics & Non-Blocky Car Controller
 * -------------------------------------------
 * Fixes:
 * - Speed-sensitive Ackermann steering (smooth turns at high speed, tight U-turns at Chowk)
 * - Visible front wheel steering + all-wheel spin
 * - Chassis body roll (turns), pitch (gas/brake), and vertical suspension bounce (speed breakers)
 * - Clean AABB collision push-out + slide (never sticks inside walls!)
 * - Working headlights + glowing brake lights
 */

export class PlayerVehicle {
  constructor(scene, renderer, audioManager) {
    this.scene = scene;
    this.renderer = renderer;
    this.audio = audioManager;

    this.root = new THREE.Group();
    this.chassisGroup = new THREE.Group();
    this.root.add(this.chassisGroup);

    this.frontWheelPivots = [];
    this.wheelMeshes = [];
    this.headlights = [];
    this.brakeLightMat = null;
    this.lightsOn = false;

    // Physics state
    this.position = new THREE.Vector3(0, CITY_METRICS.ROAD_TOP_Y, 18);
    this.heading = Math.PI; // Facing North toward Chowk Clocktower
    this.speed = 0;         // m/s (forward positive)
    this.steerAngle = 0;    // current front wheel angle (radians)
    this.lateralVel = 0;

    // Suspension visual state
    this.roll = 0;
    this.pitch = 0;
    this.bounceY = 0;
    this.bounceVel = 0;
    this.lastBreakerTime = 0;

    // Tuning constants (arcade-realistic feel)
    this.params = {
      wheelbase: 2.65,
      maxForwardSpeed: 28.0,    // ~100 km/h
      maxReverseSpeed: -9.5,    // ~34 km/h
      accel: 12.5,
      reverseAccel: 8.5,
      brakeDecel: 24.0,
      drag: 1.6,
      rollingResist: 2.2,
      maxSteerLowSpeed: 0.62,   // ~35.5 deg at low speed
      maxSteerHighSpeed: 0.24,  // ~13.7 deg at top speed
      steerRate: 4.8,
      steerReturn: 6.2,
      collisionRadius: 1.15
    };

    this.root.position.copy(this.position);
    this.root.rotation.y = this.heading;
    this.scene.add(this.root);
  }

  async init() {
    if (USE_CUSTOM_CAR_GLB) {
      const loaded = await this.tryLoadCustomGLB();
      if (loaded) return;
    }
    this.buildDetailedProceduralSUV();
  }

  tryLoadCustomGLB() {
    return new Promise((resolve) => {
      const loader = new GLTFLoader();
      loader.load(
        MODEL_FILES.playerCar,
        (gltf) => {
          const model = gltf.scene;
          enhanceLoadedGLB(model, this.renderer);
          // AUTO-NORMALIZATION: raw GLB units vary wildly; always ~4.4m car.
          model.traverse((o) => { if (o.name && o.name.startsWith('COL_')) o.visible = false; });
          const rawBox = new THREE.Box3().setFromObject(model);
          const rawSize = rawBox.getSize(new THREE.Vector3());
          console.log('[IndoCity] raw GLB size', rawSize.x, rawSize.y, rawSize.z);
          model.rotation.y = Math.PI / 2; // model front -X -> local +Z
          const maxHoriz = Math.max(rawSize.x, rawSize.z);
          const k = 4.4 / maxHoriz;
          model.scale.setScalar(k);
          model.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(model);
          const center = box.getCenter(new THREE.Vector3());
          model.position.x -= center.x;
          model.position.z -= center.z;
          model.position.y -= box.min.y;
          const normGroup = new THREE.Group();
          normGroup.add(model);
          this.chassisGroup.add(normGroup);
          model.updateMatrixWorld(true);
          const nb = new THREE.Box3().setFromObject(normGroup);
          const ns = nb.getSize(new THREE.Vector3());
          console.log('[IndoCity] normalized car W x H x L =',
            ns.x.toFixed(2), ns.y.toFixed(2), ns.z.toFixed(2),
            'rotation.y =', model.rotation.y);
          this.addHeadlights();
          resolve(true);
        },
        undefined,
        () => resolve(false)
      );
    });
  }

  /**
   * Sleek, rounded modern Indian SUV (non-blocky proportions, beveled hood, cabin, alloy wheels)
   */
  buildDetailedProceduralSUV() {
    const bodyPaint = new THREE.MeshStandardMaterial({
      color: 0xd93829, // Vibrant Metallic Red
      roughness: 0.26,
      metalness: 0.65,
      envMapIntensity: 1.25
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x1d2126,
      roughness: 0.78,
      metalness: 0.15
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x172433,
      roughness: 0.08,
      metalness: 0.85,
      envMapIntensity: 1.5
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe6ecf2,
      roughness: 0.15,
      metalness: 0.92
    });
    const headlightMat = new THREE.MeshStandardMaterial({
      color: 0xfffbe6,
      emissive: 0xfff1b8,
      emissiveIntensity: 0.6,
      roughness: 0.2
    });
    this.brakeLightMat = new THREE.MeshStandardMaterial({
      color: 0xaa1111,
      emissive: 0xff1e1e,
      emissiveIntensity: 0.35,
      roughness: 0.25
    });

    // Lower sculpted body
    const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.56, 4.35), bodyPaint);
    lowerBody.position.set(0, 0.62, 0);
    lowerBody.castShadow = true;
    lowerBody.receiveShadow = true;
    this.chassisGroup.add(lowerBody);

    // Tapered front hood
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.22, 1.35), bodyPaint);
    hood.position.set(0, 0.94, 1.32);
    hood.rotation.x = 0.09;
    hood.castShadow = true;
    this.chassisGroup.add(hood);

    // Cabin greenhouse (tapered roof)
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.62, 2.25), bodyPaint);
    cabin.position.set(0, 1.21, -0.32);
    cabin.castShadow = true;
    this.chassisGroup.add(cabin);

    // Sloped Windshield & Rear Glass
    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.52, 0.08), glassMat);
    frontGlass.position.set(0, 1.18, 0.82);
    frontGlass.rotation.x = -0.38;
    this.chassisGroup.add(frontGlass);

    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.44, 1.85), glassMat);
    sideGlass.position.set(0, 1.22, -0.35);
    this.chassisGroup.add(sideGlass);

    const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.44, 0.08), glassMat);
    rearGlass.position.set(0, 1.22, -1.45);
    rearGlass.rotation.x = 0.18;
    this.chassisGroup.add(rearGlass);

    // Bumpers, grille & roof rails
    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.90, 0.24, 0.35), trimMat);
    frontBumper.position.set(0, 0.38, 2.08);
    this.chassisGroup.add(frontBumper);

    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.90, 0.24, 0.32), trimMat);
    rearBumper.position.set(0, 0.38, -2.08);
    this.chassisGroup.add(rearBumper);

    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.28, 0.08), chromeMat);
    grille.position.set(0, 0.68, 2.18);
    this.chassisGroup.add(grille);

    // Indian number plate (white with dark border)
    const plateMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.4 });
    const plateF = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.03), plateMat);
    plateF.position.set(0, 0.41, 2.26);
    this.chassisGroup.add(plateF);
    const plateR = plateF.clone();
    plateR.position.set(0, 0.58, -2.20);
    this.chassisGroup.add(plateR);

    // Headlights & Taillights
    [-0.68, 0.68].forEach((x) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), headlightMat);
      hl.position.set(x, 0.74, 2.16);
      this.chassisGroup.add(hl);

      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.08), this.brakeLightMat);
      tl.position.set(x, 0.76, -2.16);
      this.chassisGroup.add(tl);
    });

    // Wheels (4 detailed tire + alloy rim assemblies)
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.85, metalness: 0.05 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xd0d7de, roughness: 0.22, metalness: 0.88 });
    const wheelCoords = [
      { x: -0.94, z: 1.32, front: true },
      { x: 0.94, z: 1.32, front: true },
      { x: -0.94, z: -1.32, front: false },
      { x: 0.94, z: -1.32, front: false }
    ];

    for (const wc of wheelCoords) {
      const pivot = new THREE.Group();
      pivot.position.set(wc.x, 0.38, wc.z);

      const wheel = new THREE.Group();
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.26, 20), tireMat);
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;
      wheel.add(tire);

      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.275, 12), rimMat);
      rim.rotation.z = Math.PI / 2;
      wheel.add(rim);

      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.40, 0.06), rimMat);
      wheel.add(spoke);

      pivot.add(wheel);
      this.root.add(pivot);

      this.wheelMeshes.push(wheel);
      if (wc.front) this.frontWheelPivots.push(pivot);
    }

    this.addHeadlights();
  }

  addHeadlights() {
    [-0.68, 0.68].forEach((x) => {
      const spot = new THREE.SpotLight(0xfff5d6, 0, 48, Math.PI / 5, 0.55, 1.4);
      spot.position.set(x, 0.82, 2.1);
      const target = new THREE.Object3D();
      target.position.set(x * 1.4, 0.2, 24);
      this.chassisGroup.add(spot);
      this.chassisGroup.add(target);
      spot.target = target;
      this.headlights.push(spot);
    });
  }

  toggleHeadlights() {
    this.lightsOn = !this.lightsOn;
    const intensity = this.lightsOn ? 22 : 0;
    this.headlights.forEach((l) => (l.intensity = intensity));
    return this.lightsOn;
  }

  resetToSpawn() {
    this.position.set(0, CITY_METRICS.ROAD_TOP_Y, 18);
    this.heading = Math.PI;
    this.speed = 0;
    this.steerAngle = 0;
    this.roll = 0;
    this.pitch = 0;
    this.bounceY = 0;
    this.bounceVel = 0;
    this.root.position.copy(this.position);
    this.root.rotation.y = this.heading;
  }

  update(dt, input, colliders, speedBreakers) {
    const p = this.params;
    const clampedDt = Math.min(dt, 0.05);

    // 1. Throttle / Brake / Reverse
    let targetPitch = 0;
    let isBrakingHard = false;

    if (input.gas) {
      if (this.speed < -0.5) {
        this.speed += p.brakeDecel * clampedDt;
        isBrakingHard = true;
      } else {
        // Strong low-end pickup, tapers near top speed
        const speedRatio = Math.max(0, this.speed / p.maxForwardSpeed);
        this.speed += p.accel * (1 - 0.55 * speedRatio) * clampedDt;
        targetPitch = -0.032; // Nose lifts slightly
      }
    } else if (input.brake) {
      if (this.speed > 0.6) {
        this.speed -= p.brakeDecel * clampedDt;
        targetPitch = 0.045; // Nose dives under braking
        isBrakingHard = this.speed > 7;
      } else {
        this.speed -= p.reverseAccel * clampedDt;
        targetPitch = 0.02;
      }
    } else {
      // Natural coasting & rolling resistance
      if (Math.abs(this.speed) < 0.15) {
        this.speed = 0;
      } else {
        const sign = Math.sign(this.speed);
        const resist = (p.rollingResist + Math.abs(this.speed) * 0.08 * p.drag) * clampedDt;
        this.speed -= sign * Math.min(Math.abs(this.speed), resist);
      }
    }

    if (input.handbrake) {
      const sign = Math.sign(this.speed);
      this.speed -= sign * Math.min(Math.abs(this.speed), p.brakeDecel * 1.15 * clampedDt);
      if (Math.abs(this.speed) > 6) isBrakingHard = true;
    }

    this.speed = THREE.MathUtils.clamp(this.speed, p.maxReverseSpeed, p.maxForwardSpeed);

    // Brake light glow
    if (this.brakeLightMat) {
      this.brakeLightMat.emissiveIntensity = (input.brake || input.handbrake) ? 2.4 : (this.lightsOn ? 0.6 : 0.25);
    }

    // 2. Speed-Sensitive Smooth Steering (Ackermann Bicycle Model)
    const speedFactor = THREE.MathUtils.clamp(Math.abs(this.speed) / p.maxForwardSpeed, 0, 1);
    const maxSteer = THREE.MathUtils.lerp(p.maxSteerLowSpeed, p.maxSteerHighSpeed, speedFactor * speedFactor);
    const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);

    if (steerInput !== 0) {
      const targetSteer = steerInput * maxSteer;
      this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, targetSteer, 1 - Math.exp(-p.steerRate * clampedDt));
    } else {
      this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, 0, 1 - Math.exp(-p.steerReturn * clampedDt));
    }

    // Angular velocity from bicycle kinematics: omega = (v / L) * tan(steerAngle)
    const angularVel = (this.speed / p.wheelbase) * Math.tan(this.steerAngle);
    this.heading += angularVel * clampedDt;

    // 3. Forward integration
    const fwdX = Math.sin(this.heading);
    const fwdZ = Math.cos(this.heading);
    this.position.x += fwdX * this.speed * clampedDt;
    this.position.z += fwdZ * this.speed * clampedDt;

    // 4. Collisions (Circle vs AABB Box3 with clean push-out & slide)
    let hitImpact = 0;
    const r = p.collisionRadius;
    for (let i = 0; i < colliders.length; i++) {
      const box = colliders[i];
      // Skip boxes far above car roof
      if (box.min.y > 2.2) continue;

      const closestX = THREE.MathUtils.clamp(this.position.x, box.min.x, box.max.x);
      const closestZ = THREE.MathUtils.clamp(this.position.z, box.min.z, box.max.z);
      const dx = this.position.x - closestX;
      const dz = this.position.z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < r * r) {
        const dist = Math.sqrt(distSq);
        let nx = 0, nz = 0, overlap = 0;
        if (dist > 0.0001) {
          nx = dx / dist;
          nz = dz / dist;
          overlap = r - dist;
        } else {
          // Inside box center fallback: push out nearest edge
          nx = -fwdX;
          nz = -fwdZ;
          overlap = r * 0.5;
        }
        this.position.x += nx * overlap;
        this.position.z += nz * overlap;

        // Damp speed along collision normal
        const vn = fwdX * this.speed * nx + fwdZ * this.speed * nz;
        if (vn < 0) {
          hitImpact = Math.max(hitImpact, Math.abs(vn));
          this.speed *= 0.45;
        }
      }
    }

    if (hitImpact > 3.2 && this.audio) {
      this.audio.playCrash(Math.min(1, hitImpact / 14));
    }

    // 5. Speed Breaker Bounce
    const now = performance.now();
    if (Math.abs(this.speed) > 2.0 && now - this.lastBreakerTime > 450) {
      for (let i = 0; i < speedBreakers.length; i++) {
        const sb = speedBreakers[i];
        if (
          this.position.x >= sb.min.x && this.position.x <= sb.max.x &&
          this.position.z >= sb.min.z && this.position.z <= sb.max.z
        ) {
          this.bounceVel = Math.min(2.2, 0.65 + Math.abs(this.speed) * 0.09);
          this.lastBreakerTime = now;
          if (this.audio) this.audio.playBump();
          break;
        }
      }
    }

    // Spring-damper vertical bounce
    const springK = 85;
    const damp = 12;
    this.bounceVel += (-springK * this.bounceY - damp * this.bounceVel) * clampedDt;
    this.bounceY += this.bounceVel * clampedDt;

    // 6. Visual Chassis Roll, Pitch & Wheel Rotation
    const targetRoll = THREE.MathUtils.clamp(-angularVel * this.speed * 0.0045, -0.09, 0.09);
    this.roll = THREE.MathUtils.lerp(this.roll, targetRoll, 1 - Math.exp(-9 * clampedDt));
    this.pitch = THREE.MathUtils.lerp(this.pitch, targetPitch, 1 - Math.exp(-8 * clampedDt));

    this.root.position.set(this.position.x, this.position.y, this.position.z);
    this.root.rotation.y = this.heading;
    this.chassisGroup.position.y = Math.max(-0.04, this.bounceY);
    this.chassisGroup.rotation.z = this.roll;
    this.chassisGroup.rotation.x = this.pitch;

    // Spin wheels & steer front pivots
    const wheelSpinDelta = (this.speed * clampedDt) / 0.38;
    for (const w of this.wheelMeshes) {
      w.rotation.x += wheelSpinDelta;
    }
    for (const fp of this.frontWheelPivots) {
      fp.rotation.y = this.steerAngle;
    }

    // 7. Audio Engine & Brake Screech Update
    if (this.audio) {
      const normalizedSpeed = Math.abs(this.speed) / p.maxForwardSpeed;
      const isCornerDrift = Math.abs(this.steerAngle) > 0.34 && Math.abs(this.speed) > 19;
      this.audio.updateEngine(normalizedSpeed, input.gas, isBrakingHard || isCornerDrift);
    }
  }

  getSpeedKmh() {
    return Math.round(Math.abs(this.speed) * 3.6);
  }

  getGear() {
    if (this.speed < -0.3) return 'R';
    if (Math.abs(this.speed) <= 0.3) return 'N';
    const kmh = this.getSpeedKmh();
    if (kmh < 22) return '1';
    if (kmh < 42) return '2';
    if (kmh < 65) return '3';
    if (kmh < 85) return '4';
    return '5';
  }
}
