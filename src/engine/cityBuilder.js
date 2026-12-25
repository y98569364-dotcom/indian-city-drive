import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  MODEL_FILES,
  ROAD_KIT_NODES,
  TREE_PACK_NODES,
  CITY_METRICS
} from '../config/assetManifest.js';
import { enhanceLoadedGLB } from './lightingPBR.js';

/**
 * Seamless Modular Indian City Builder
 * ------------------------------------
 * - Resets showcase offsets on kit child nodes (RoadSurfaceKitV2 & IndianTreesPack2)
 * - Snaps every road tile on an exact 12m grid (0 gaps, 0 z-fighting)
 * - Places sidewalks flush at +/- 5.7m offset
 * - Auto-grounds buildings (including Commercial Plaza & Roadside Dhaba) via Box3
 * - Extracts COL_* invisible collider boxes for solid car collision
 * - Registers SpeedBreaker zones for suspension bounce
 */

export class CityBuilder {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.loader = new GLTFLoader();

    this.colliders = [];      // Array of THREE.Box3
    this.speedBreakers = [];  // Array of THREE.Box3
    this.mapFeatures = {      // Used by Minimap UI
      roads: [],
      buildings: [],
      landmarks: []
    };

    this.templates = {};
  }

  async loadOptionalGLB(url) {
    return new Promise((resolve) => {
      this.loader.load(
        url,
        (gltf) => resolve(gltf.scene),
        undefined,
        (err) => {
          console.warn(`[CityBuilder] Optional or missing GLB (${url}):`, err?.message || err);
          resolve(null);
        }
      );
    });
  }

  /**
   * Clones a named sub-node from a kit GLB and resets its showcase offset to (0,0,0)
   */
  cloneKitPart(kitRoot, nodeName) {
    if (!kitRoot) return null;
    const node = kitRoot.getObjectByName(nodeName);
    if (!node) return null;
    const clone = node.clone(true);
    clone.position.set(0, 0, 0);
    clone.rotation.set(0, 0, 0);
    clone.scale.set(1, 1, 1);
    clone.visible = true;
    return clone;
  }

  /**
   * Registers world-space Box3 colliders from any COL_* child nodes inside an object.
   * If no COL_* node exists and fallbackCollider is true, computes a tight Box3 from visible mesh.
   */
  registerColliders(obj, { fallbackCollider = false, shrink = 0.08 } = {}) {
    obj.updateMatrixWorld(true);
    let foundExplicit = false;

    obj.traverse((child) => {
      const n = (child.name || '').toLowerCase();
      if (n.startsWith('col_') || child.userData?.collider === true) {
        if (child.isMesh) {
          const box = new THREE.Box3().setFromObject(child);
          if (!box.isEmpty()) {
            this.colliders.push(box);
            foundExplicit = true;
          }
        }
        child.visible = false;
      }
    });

    if (!foundExplicit && fallbackCollider) {
      const box = new THREE.Box3().setFromObject(obj);
      if (!box.isEmpty()) {
        box.min.x += shrink;
        box.max.x -= shrink;
        box.min.z += shrink;
        box.max.z -= shrink;
        this.colliders.push(box);
      }
    }
  }

  /**
   * Auto-grounds any building/prop so its lowest Y rests cleanly on targetY
   */
  placeGrounded(template, x, z, rotY = 0, targetY = CITY_METRICS.SIDEWALK_TOP_Y, scale = 1, registerCol = true) {
    if (!template) return null;
    const inst = template.clone(true);
    inst.scale.setScalar(scale);
    inst.rotation.set(0, rotY, 0);
    inst.position.set(0, 0, 0);
    inst.updateMatrixWorld(true);

    // Measure visible bounds (ignoring hidden COL_* if needed, or whole box)
    const box = new THREE.Box3().setFromObject(inst);
    const yOffset = isFinite(box.min.y) ? (targetY - box.min.y) : targetY;
    inst.position.set(x, yOffset, z);

    enhanceLoadedGLB(inst, this.renderer, { castShadow: true, receiveShadow: true });
    this.scene.add(inst);

    if (registerCol) {
      this.registerColliders(inst, { fallbackCollider: true });
    }
    return inst;
  }

  buildBaseTerrain() {
    // Large seamless outer warm-earth & grass terrain skirt below Y=0
    const geo = new THREE.PlaneGeometry(900, 900);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x6f7c54,
      roughness: 0.96,
      metalness: 0.0
    });
    const ground = new THREE.Mesh(geo, mat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.025;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Subtle city boundary curbing walls at +/- 112m so car never drives into void
    const bound = 112;
    this.colliders.push(
      new THREE.Box3(new THREE.Vector3(-bound - 2, -2, -bound - 2), new THREE.Vector3(-bound, 10, bound + 2)),
      new THREE.Box3(new THREE.Vector3(bound, -2, -bound - 2), new THREE.Vector3(bound + 2, 10, bound + 2)),
      new THREE.Box3(new THREE.Vector3(-bound - 2, -2, -bound - 2), new THREE.Vector3(bound + 2, 10, -bound)),
      new THREE.Box3(new THREE.Vector3(-bound - 2, -2, bound), new THREE.Vector3(bound + 2, 10, bound + 2))
    );
  }

  async buildCity(onProgress = () => {}) {
    this.buildBaseTerrain();

    const entries = [
      ['roadKit', MODEL_FILES.roadKit],
      ['indianHouse', MODEL_FILES.indianHouse],
      ['clocktower', MODEL_FILES.clocktower],
      ['busShelter', MODEL_FILES.busShelter],
      ['treesPack', MODEL_FILES.treesPack],
      ['commercialPlaza', MODEL_FILES.commercialPlaza],
      ['roadsideDhaba', MODEL_FILES.roadsideDhaba]
    ];

    let loadedCount = 0;
    await Promise.all(
      entries.map(async ([key, url]) => {
        const scene = await this.loadOptionalGLB(url);
        if (scene) {
          enhanceLoadedGLB(scene, this.renderer);
          this.templates[key] = scene;
        }
        loadedCount++;
        onProgress(Math.round((loadedCount / entries.length) * 80), `Loaded ${key}...`);
      })
    );

    onProgress(85, 'Assembling roads & Chowk...');
    this.buildRoadNetwork();

    onProgress(92, 'Placing buildings, Clocktower & props...');
    this.buildLandmarksAndBuildings();

    onProgress(97, 'Planting Indian trees & street details...');
    this.buildStreetPropsAndFoliage();

    onProgress(100, 'City Ready!');
    return {
      colliders: this.colliders,
      speedBreakers: this.speedBreakers,
      mapFeatures: this.mapFeatures
    };
  }

  /**
   * 3x3 Major Arterial Grid on 12m Pitch:
   * Road grid indices (gx, gz) in [-8 .. +8] => world coordinates [-96m .. +96m]
   * Main roads at indices: -6, 0, +6 (so 72m spacing between parallel avenues -> 60m x 60m city blocks!)
   * Central Chowk (0, 0) expanded cleanly around ChowkClocktower.
   */
  buildRoadNetwork() {
    const T = CITY_METRICS.TILE_SIZE; // 12m
    const roadKit = this.templates.roadKit;
    const roadAxes = [-6, 0, 6];
    const minIdx = -7;
    const maxIdx = 7;

    // Fallback materials if RoadSurfaceKitV2 hasn't been copied yet
    const fallbackRoadMat = new THREE.MeshStandardMaterial({ color: 0x383c42, roughness: 0.88 });
    const fallbackWalkMat = new THREE.MeshStandardMaterial({ color: 0x9b968d, roughness: 0.92 });

    const placeRoadPart = (nodeName, x, z, rotY = 0, y = 0) => {
      const part = this.cloneKitPart(roadKit, nodeName);
      if (part) {
        part.position.set(x, y, z);
        part.rotation.y = rotY;
        enhanceLoadedGLB(part, this.renderer, { castShadow: false, receiveShadow: true });
        this.scene.add(part);
        return part;
      }
      // Clean fallback slab so the game never crashes even if a GLB is missing
      const isCross = nodeName === ROAD_KIT_NODES.intersection4 || nodeName === ROAD_KIT_NODES.tJunction;
      const w = isCross ? T : CITY_METRICS.ROAD_WIDTH;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, T), fallbackRoadMat);
      mesh.position.set(x, 0.05, z);
      mesh.rotation.y = rotY;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      return mesh;
    };

    const placeSidewalkSegment = (x, z, rotY = 0) => {
      const sw = this.cloneKitPart(roadKit, ROAD_KIT_NODES.sidewalk);
      if (sw) {
        sw.position.set(x, 0, z);
        sw.rotation.y = rotY;
        enhanceLoadedGLB(sw, this.renderer, { castShadow: false, receiveShadow: true });
        this.scene.add(sw);
      } else {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.16, 6.0), fallbackWalkMat);
        mesh.position.set(x, 0.08, z);
        mesh.rotation.y = rotY;
        mesh.receiveShadow = true;
        this.scene.add(mesh);
      }
    };

    // Place intersections & straight segments
    for (let gx = minIdx; gx <= maxIdx; gx++) {
      for (let gz = minIdx; gz <= maxIdx; gz++) {
        const onX = roadAxes.includes(gx);
        const onZ = roadAxes.includes(gz);
        if (!onX && !onZ) continue;

        const wx = gx * T;
        const wz = gz * T;

        // Center Chowk roundabout area (0,0) gets a wide asphalt plaza around the Clocktower
        if (gx === 0 && gz === 0) {
          const chowkPad = new THREE.Mesh(
            new THREE.CylinderGeometry(14.5, 14.8, 0.102, 40),
            new THREE.MeshStandardMaterial({ color: 0x353940, roughness: 0.9, metalness: 0.05 })
          );
          chowkPad.position.set(0, 0.051, 0);
          chowkPad.receiveShadow = true;
          this.scene.add(chowkPad);

          // Decorative white roundabout lane ring
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(9.6, 10.0, 48),
            new THREE.MeshBasicMaterial({ color: 0xebe6d8, side: THREE.DoubleSide })
          );
          ring.rotation.x = -Math.PI / 2;
          ring.position.set(0, 0.106, 0);
          this.scene.add(ring);

          this.mapFeatures.roads.push({ x: wx, z: wz, w: 26, h: 26, round: true });
          continue;
        }

        if (onX && onZ) {
          // 4-way intersection or edge T-junction
          placeRoadPart(ROAD_KIT_NODES.intersection4, wx, wz, 0);
          this.mapFeatures.roads.push({ x: wx, z: wz, w: T, h: T });
        } else if (onX) {
          // North-South Road (runs along Z)
          placeRoadPart(ROAD_KIT_NODES.straight, wx, wz, 0);
          this.mapFeatures.roads.push({ x: wx, z: wz, w: CITY_METRICS.ROAD_WIDTH, h: T });

          // Sidewalks on both East (+X) and West (-X) edges (2 x 6m tiles cover 12m)
          const skipCenter = gx === 0 && Math.abs(gz) === 1;
          if (!skipCenter) {
            placeSidewalkSegment(wx - CITY_METRICS.SIDEWALK_OFFSET, wz - 3, 0);
            placeSidewalkSegment(wx - CITY_METRICS.SIDEWALK_OFFSET, wz + 3, 0);
            placeSidewalkSegment(wx + CITY_METRICS.SIDEWALK_OFFSET, wz - 3, Math.PI);
            placeSidewalkSegment(wx + CITY_METRICS.SIDEWALK_OFFSET, wz + 3, Math.PI);
          }

          // Speed breakers approaching major junctions
          if (Math.abs(gz) === 2 || Math.abs(gz) === 4) {
            const sb = this.cloneKitPart(roadKit, ROAD_KIT_NODES.speedBreaker);
            if (sb) {
              sb.position.set(wx, 0.005, wz);
              enhanceLoadedGLB(sb, this.renderer, { castShadow: false, receiveShadow: true });
              this.scene.add(sb);
              this.speedBreakers.push(new THREE.Box3(
                new THREE.Vector3(wx - 3.3, 0, wz - 1.1),
                new THREE.Vector3(wx + 3.3, 0.6, wz + 1.1)
              ));
            }
          }
        } else if (onZ) {
          // East-West Road (runs along X -> rotate straight road 90 deg)
          placeRoadPart(ROAD_KIT_NODES.straight, wx, wz, Math.PI / 2);
          this.mapFeatures.roads.push({ x: wx, z: wz, w: T, h: CITY_METRICS.ROAD_WIDTH });

          const skipCenter = gz === 0 && Math.abs(gx) === 1;
          if (!skipCenter) {
            placeSidewalkSegment(wx - 3, wz - CITY_METRICS.SIDEWALK_OFFSET, Math.PI / 2);
            placeSidewalkSegment(wx + 3, wz - CITY_METRICS.SIDEWALK_OFFSET, Math.PI / 2);
            placeSidewalkSegment(wx - 3, wz + CITY_METRICS.SIDEWALK_OFFSET, -Math.PI / 2);
            placeSidewalkSegment(wx + 3, wz + CITY_METRICS.SIDEWALK_OFFSET, -Math.PI / 2);
          }

          if (Math.abs(gx) === 2 || Math.abs(gx) === 4) {
            const sb = this.cloneKitPart(roadKit, ROAD_KIT_NODES.speedBreaker);
            if (sb) {
              sb.position.set(wx, 0.005, wz);
              sb.rotation.y = Math.PI / 2;
              enhanceLoadedGLB(sb, this.renderer, { castShadow: false, receiveShadow: true });
              this.scene.add(sb);
              this.speedBreakers.push(new THREE.Box3(
                new THREE.Vector3(wx - 1.1, 0, wz - 3.3),
                new THREE.Vector3(wx + 1.1, 0.6, wz + 3.3)
              ));
            }
          }
        }
      }
    }
  }

  buildLandmarksAndBuildings() {
    // 1. CENTRAL GHANTA GHAR CHOWK CLOCKTOWER at (0, 0)
    if (this.templates.clocktower) {
      this.placeGrounded(this.templates.clocktower, 0, 0, 0, CITY_METRICS.ROAD_TOP_Y, 1.0, true);
      this.mapFeatures.landmarks.push({ x: 0, z: 0, label: 'Chowk' });
    }

    // 2. INDIAN HOUSES (2F) — placed on residential plots facing the roads with compound walls flush to sidewalks
    // Road centers are at -72, 0, +72. Sidewalk outer edge is at +/- 7.9m from road center.
    // IndianHouse2F Z-depth is [-4.9, +5.9], front compound wall is at +Z (+5.7m).
    // So placing house center 14.2m away from road center leaves the compound gate right on the sidewalk!
    const housePlacements = [
      // Quadrant NE (+X, -Z)
      { x: 14.5, z: -26, rot: -Math.PI / 2 },
      { x: 14.5, z: -42, rot: -Math.PI / 2 },
      { x: 30, z: -14.5, rot: 0 },
      { x: 46, z: -14.5, rot: 0 },
      { x: 57.5, z: -32, rot: Math.PI / 2 },
      { x: 57.5, z: -48, rot: Math.PI / 2 },
      { x: 32, z: -57.5, rot: Math.PI },
      { x: 48, z: -57.5, rot: Math.PI },

      // Quadrant NW (-X, -Z)
      { x: -14.5, z: -26, rot: Math.PI / 2 },
      { x: -14.5, z: -42, rot: Math.PI / 2 },
      { x: -30, z: -14.5, rot: 0 },
      { x: -46, z: -14.5, rot: 0 },
      { x: -57.5, z: -32, rot: -Math.PI / 2 },
      { x: -34, z: -57.5, rot: Math.PI },

      // Quadrant SE (+X, +Z)
      { x: 14.5, z: 26, rot: -Math.PI / 2 },
      { x: 14.5, z: 44, rot: -Math.PI / 2 },
      { x: 32, z: 14.5, rot: Math.PI },
      { x: 48, z: 14.5, rot: Math.PI },
      { x: 57.5, z: 34, rot: Math.PI / 2 },
      { x: 36, z: 57.5, rot: 0 },

      // Quadrant SW (-X, +Z)
      { x: -14.5, z: 28, rot: Math.PI / 2 },
      { x: -14.5, z: 46, rot: Math.PI / 2 },
      { x: -32, z: 14.5, rot: Math.PI },
      { x: -48, z: 14.5, rot: Math.PI },
      { x: -57.5, z: 32, rot: -Math.PI / 2 },
      { x: -36, z: 57.5, rot: 0 }
    ];

    for (const h of housePlacements) {
      if (this.templates.indianHouse) {
        this.placeGrounded(this.templates.indianHouse, h.x, h.z, h.rot, CITY_METRICS.GRASS_TOP_Y, 1.0, true);
        this.mapFeatures.buildings.push({ x: h.x, z: h.z, w: 10, h: 10 });
      }
    }

    // 3. COMMERCIAL PLAZA 4F SLOTS (Commercial Market corners)
    const plazaPlacements = [
      { x: 36, z: -36, rot: 0 },
      { x: -36, z: 36, rot: Math.PI },
      { x: 88, z: -24, rot: -Math.PI / 2 },
      { x: -88, z: 24, rot: Math.PI / 2 }
    ];
    for (const p of plazaPlacements) {
      if (this.templates.commercialPlaza) {
        this.placeGrounded(this.templates.commercialPlaza, p.x, p.z, p.rot, CITY_METRICS.GRASS_TOP_Y, 1.0, true);
        this.mapFeatures.buildings.push({ x: p.x, z: p.z, w: 14, h: 14 });
      }
    }

    // 4. ROADSIDE DHABA SLOTS (Highway / Outer Avenue corners)
    const dhabaPlacements = [
      { x: 36, z: 36, rot: Math.PI },
      { x: -36, z: -36, rot: 0 },
      { x: 24, z: 88, rot: Math.PI },
      { x: -24, z: -88, rot: 0 }
    ];
    for (const d of dhabaPlacements) {
      if (this.templates.roadsideDhaba) {
        this.placeGrounded(this.templates.roadsideDhaba, d.x, d.z, d.rot, CITY_METRICS.GRASS_TOP_Y, 1.0, true);
        this.mapFeatures.buildings.push({ x: d.x, z: d.z, w: 12, h: 10 });
      }
    }

    // 5. BUS SHELTERS neatly on sidewalks facing the road
    const shelterPlacements = [
      { x: 6.2, z: -20, rot: -Math.PI / 2 },
      { x: -6.2, z: 20, rot: Math.PI / 2 },
      { x: 22, z: 6.2, rot: Math.PI },
      { x: -22, z: -6.2, rot: 0 },
      { x: 65.8, z: -20, rot: Math.PI / 2 },
      { x: -65.8, z: 20, rot: -Math.PI / 2 }
    ];
    for (const s of shelterPlacements) {
      if (this.templates.busShelter) {
        this.placeGrounded(this.templates.busShelter, s.x, s.z, s.rot, CITY_METRICS.SIDEWALK_TOP_Y, 1.0, true);
      }
    }
  }

  buildStreetPropsAndFoliage() {
    const roadKit = this.templates.roadKit;
    const treesPack = this.templates.treesPack;

    // 1. Road Surface Details (Manholes & Storm Drains cleanly aligned along road edges)
    const drainCoords = [
      [2.6, -24, 0], [-2.6, 24, Math.PI],
      [24, 2.6, Math.PI / 2], [-24, -2.6, -Math.PI / 2],
      [2.6, -48, 0], [-2.6, 48, Math.PI]
    ];
    for (const [x, z, r] of drainCoords) {
      const drain = this.cloneKitPart(roadKit, ROAD_KIT_NODES.drain);
      if (drain) {
        drain.position.set(x, 0.002, z);
        drain.rotation.y = r;
        enhanceLoadedGLB(drain, this.renderer, { castShadow: false, receiveShadow: true });
        this.scene.add(drain);
      }
      const manhole = this.cloneKitPart(roadKit, ROAD_KIT_NODES.manhole);
      if (manhole) {
        manhole.position.set(x * 0.65, 0.003, z + 6);
        enhanceLoadedGLB(manhole, this.renderer, { castShadow: false, receiveShadow: true });
        this.scene.add(manhole);
      }
    }

    // 2. GrassGroundV2 patches inside block courtyards
    const grassSpots = [
      [28, -32], [-28, -32], [28, 32], [-28, 32],
      [44, -36], [-44, -36], [44, 36], [-44, 36]
    ];
    for (const [gx, gz] of grassSpots) {
      const grass = this.cloneKitPart(roadKit, ROAD_KIT_NODES.grass);
      if (grass) {
        grass.position.set(gx, 0, gz);
        grass.scale.set(2.4, 1, 2.4);
        enhanceLoadedGLB(grass, this.renderer, { castShadow: false, receiveShadow: true });
        this.scene.add(grass);
      }
    }

    // 3. Trees & Bougainvillea (Peepal, Ashoka, BougainvilleaShrub) — zeroed pivots + colliders
    if (!treesPack) return;

    const placeTree = (nodeName, colName, x, z, rotY, scale = 1.0) => {
      const tree = this.cloneKitPart(treesPack, nodeName);
      if (!tree) return;
      tree.position.set(x, 0.06, z);
      tree.rotation.y = rotY;
      tree.scale.setScalar(scale);
      enhanceLoadedGLB(tree, this.renderer, { castShadow: true, receiveShadow: true });
      this.scene.add(tree);

      // Register trunk collider manually at exact world spot
      const colNode = this.cloneKitPart(treesPack, colName);
      if (colNode) {
        colNode.position.set(x, 0.06, z);
        colNode.rotation.y = rotY;
        colNode.scale.setScalar(scale);
        colNode.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(colNode);
        if (!box.isEmpty()) this.colliders.push(box);
      }
    };

    // Peepal Trees at grand corners & parks
    const peepals = [
      [16, -16, 0.4, 1.05], [-16, -16, 1.8, 1.0],
      [16, 16, 2.6, 1.0], [-16, 16, 0.9, 1.08],
      [56, -16, 1.2, 0.95], [-56, 16, 2.1, 1.0],
      [56, 56, 0.5, 1.05], [-56, -56, 3.0, 1.0]
    ];
    for (const [x, z, r, s] of peepals) {
      placeTree(TREE_PACK_NODES.peepal, TREE_PACK_NODES.colPeepal, x, z, r, s);
    }

    // Ashoka Trees lining main avenues cleanly behind sidewalks
    const ashokas = [
      [7.4, -34], [7.4, -52], [-7.4, -34], [-7.4, -52],
      [7.4, 34], [7.4, 52], [-7.4, 34], [-7.4, 52],
      [34, 7.4], [52, 7.4], [-34, 7.4], [-52, 7.4],
      [34, -7.4], [52, -7.4], [-34, -7.4], [-52, -7.4]
    ];
    ashokas.forEach(([x, z], i) => {
      placeTree(TREE_PACK_NODES.ashoka, TREE_PACK_NODES.colAshoka, x, z, i * 0.7, 0.95 + (i % 3) * 0.08);
    });

    // Bougainvillea Shrubs around Chowk Clocktower & avenue corners
    const shrubs = [
      [4.9, 0, Math.PI / 2], [-4.9, 0, Math.PI / 2],
      [0, 4.9, 0], [0, -4.9, 0],
      [11, -11, Math.PI / 4], [-11, -11, -Math.PI / 4],
      [11, 11, -Math.PI / 4], [-11, 11, Math.PI / 4]
    ];
    for (const [x, z, r] of shrubs) {
      placeTree(TREE_PACK_NODES.bougainvillea, TREE_PACK_NODES.colBougainvillea, x, z, r, 0.9);
    }

    // Road-end red/white barriers at main road dead ends (~+/-90m)
    const barrierMatA = new THREE.MeshStandardMaterial({ color: 0xc62828, roughness: 0.7 });
    const barrierMatB = new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.7 });
    for (const [bx, bz, rot] of [[90, 0, 0], [-90, 0, 0], [0, 90, Math.PI / 2], [0, -90, Math.PI / 2]]) {
      for (let i = -2; i <= 2; i++) {
        const block = new THREE.Mesh(
          new THREE.BoxGeometry(1.6, 0.9, 0.6), i % 2 === 0 ? barrierMatA : barrierMatB);
        const off = i * 1.7;
        block.position.set(bx + (rot === 0 ? 0 : off), 0.45, bz + (rot === 0 ? off : 0));
        block.rotation.y = rot;
        block.castShadow = true; block.receiveShadow = true;
        this.scene.add(block);
      }
      const half = rot === 0 ? [0.4, 4.4] : [4.4, 0.4];
      this.colliders.push(new THREE.Box3(
        new THREE.Vector3(bx - half[0], 0, bz - half[1]),
        new THREE.Vector3(bx + half[0], 0.9, bz + half[1])));
    }
  }
}
