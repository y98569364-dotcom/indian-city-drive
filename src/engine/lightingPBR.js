import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * Fixes the "blocky / flat / plastic" look completely:
 * 1. ACESFilmic tone mapping + SRGBColorSpace
 * 2. PMREM RoomEnvironment so metallicRoughnessTexture PBR materials reflect natural light
 * 3. Procedural Indian sky dome shader (Day & Golden Evening presets) + matching FogExp2
 * 4. Soft shadows with moving shadow frustum following the player car
 * 5. Automatic COL_* collider hiding + alphaTest foliage shadow fix + max anisotropy
 */

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    stencil: false
  });
  // Cap pixel ratio at 2 for crisp visuals + steady 60fps on mobile GPUs (e.g. Mali-G57)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  return renderer;
}

export function setupLightingAndSky(scene, renderer) {
  // Environment map for PBR specular & reflections (critical for metallicFactor: 1.0 GLBs)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  // Warm Indian sky dome shader
  const skyUniforms = {
    topColor: { value: new THREE.Color(0x3a82c4) },
    horizonColor: { value: new THREE.Color(0xdbe8f2) },
    groundColor: { value: new THREE.Color(0xc9b89c) },
    sunDir: { value: new THREE.Vector3(0.55, 0.58, 0.35).normalize() },
    sunColor: { value: new THREE.Color(0xfff4d6) }
  };

  const skyGeo = new THREE.SphereGeometry(420, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 groundColor;
      uniform vec3 sunDir;
      uniform vec3 sunColor;
      varying vec3 vWorldDir;
      void main() {
        vec3 d = normalize(vWorldDir);
        float h = d.y;
        vec3 col = h >= 0.0
          ? mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.55))
          : mix(horizonColor, groundColor, clamp(-h * 4.0, 0.0, 1.0));
        float sunAmt = max(dot(d, normalize(sunDir)), 0.0);
        col += sunColor * pow(sunAmt, 48.0) * 0.45;
        col += sunColor * smoothstep(0.996, 0.999, sunAmt) * 1.1;
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyMesh);

  // Atmospheric haze eliminates harsh horizon cutoffs
  scene.fog = new THREE.FogExp2(0xd9e3ec, 0.0042);

  // Hemisphere bounce light
  const hemiLight = new THREE.HemisphereLight(0xd9ecff, 0x8f7e68, 0.85);
  hemiLight.position.set(0, 80, 0);
  scene.add(hemiLight);

  // Main Sunlight with crisp player-following shadow box
  const sunLight = new THREE.DirectionalLight(0xfff5e0, 2.35);
  sunLight.position.set(55, 78, 42);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 220;
  const d = 58;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.00045;
  sunLight.shadow.normalBias = 0.035;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const sunOffset = new THREE.Vector3(55, 78, 42);
  let mode = 'day';

  function setTimeOfDay(newMode) {
    mode = newMode;
    if (mode === 'sunset') {
      skyUniforms.topColor.value.setHex(0x283861);
      skyUniforms.horizonColor.value.setHex(0xf29f67);
      skyUniforms.sunColor.value.setHex(0xffc978);
      sunOffset.set(85, 32, -40);
      skyUniforms.sunDir.value.copy(sunOffset).normalize();
      sunLight.color.setHex(0xffb46e);
      sunLight.intensity = 2.05;
      hemiLight.color.setHex(0xffcfa8);
      hemiLight.groundColor.setHex(0x4b3f44);
      hemiLight.intensity = 0.65;
      scene.fog.color.setHex(0xd69672);
      scene.fog.density = 0.0052;
      renderer.toneMappingExposure = 1.05;
    } else {
      skyUniforms.topColor.value.setHex(0x3a82c4);
      skyUniforms.horizonColor.value.setHex(0xdbe8f2);
      skyUniforms.sunColor.value.setHex(0xfff4d6);
      sunOffset.set(55, 78, 42);
      skyUniforms.sunDir.value.copy(sunOffset).normalize();
      sunLight.color.setHex(0xfff5e0);
      sunLight.intensity = 2.35;
      hemiLight.color.setHex(0xd9ecff);
      hemiLight.groundColor.setHex(0x8f7e68);
      hemiLight.intensity = 0.85;
      scene.fog.color.setHex(0xd9e3ec);
      scene.fog.density = 0.0042;
      renderer.toneMappingExposure = 1.12;
    }
  }

  function updateFollowTarget(targetPos) {
    skyMesh.position.copy(targetPos);
    sunLight.target.position.set(targetPos.x, 0, targetPos.z);
    sunLight.position.set(
      targetPos.x + sunOffset.x,
      sunOffset.y,
      targetPos.z + sunOffset.z
    );
  }

  return {
    sunLight,
    hemiLight,
    setTimeOfDay,
    getMode: () => mode,
    updateFollowTarget
  };
}

/**
 * Normalizes every loaded GLB so PBR textures, alpha foliage, shadows,
 * and invisible COL_* colliders behave properly on mobile GPUs.
 */
export function enhanceLoadedGLB(root, renderer, { receiveShadow = true, castShadow = true } = {}) {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const foliageNames = ['peepal', 'ashoka', 'boug', 'tuft', 'leaf'];

  root.traverse((obj) => {
    const nameLower = (obj.name || '').toLowerCase();
    const isCollider =
      nameLower.startsWith('col_') ||
      obj.userData?.collider === true ||
      obj.userData?.visible === false;

    if (isCollider) {
      obj.visible = false;
      obj.castShadow = false;
      obj.receiveShadow = false;
      return;
    }

    if (!obj.isMesh) return;

    obj.castShadow = castShadow;
    obj.receiveShadow = receiveShadow;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat) continue;
      const matName = (mat.name || '').toLowerCase();

      if (matName.includes('col_invisible')) {
        obj.visible = false;
        continue;
      }

      if (mat.map) {
        mat.map.anisotropy = maxAniso;
        mat.map.colorSpace = THREE.SRGBColorSpace;
      }
      if (mat.normalMap) {
        mat.normalMap.anisotropy = maxAniso;
        if (mat.normalScale) mat.normalScale.set(0.5, 0.5);
      }
      if (mat.roughnessMap) {
        mat.roughnessMap.anisotropy = maxAniso;
      }

      // Soften PBR reflection intensity so procedural buildings look realistic, not chrome/blocky
      if ('envMapIntensity' in mat) {
        if (matName.includes('glass') || matName.includes('chrome') || matName.includes('steel')) {
          mat.envMapIntensity = 1.25;
        } else if (matName.includes('asphalt') || matName.includes('straight') || matName.includes('cross') || matName.includes('tjunc')) {
          mat.envMapIntensity = 0.65;
          obj.castShadow = false; // Road surfaces only receive shadows
        } else {
          mat.envMapIntensity = 0.78;
        }
      }

      // Alpha-masked foliage shadow crispness
      if (foliageNames.some((k) => matName.includes(k)) || mat.alphaTest > 0) {
        mat.alphaTest = 0.45;
        mat.transparent = false;
        mat.side = THREE.DoubleSide;
      }

      mat.needsUpdate = true;
    }
  });
}
