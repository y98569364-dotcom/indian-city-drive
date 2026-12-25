import * as THREE from 'three';
import { createRenderer, setupLightingAndSky } from './engine/lightingPBR.js';
import { CityBuilder } from './engine/cityBuilder.js';
import { PlayerVehicle } from './engine/vehiclePhysics.js';
import { CameraRig } from './engine/cameraRig.js';
import { AudioManager } from './engine/audioManager.js';
import { createControls } from './ui/touchControls.js';
import { Minimap } from './ui/minimap.js';

const canvas = document.getElementById('game-canvas');
const loadingScreen = document.getElementById('loading-screen');
const loadingBar = document.getElementById('loading-bar');
const loadingStatus = document.getElementById('loading-status');
const startBtn = document.getElementById('start-btn');
const hud = document.getElementById('hud');
const speedEl = document.getElementById('speed-val');
const gearEl = document.getElementById('gear-val');
const zoneEl = document.getElementById('zone-label');

const scene = new THREE.Scene();
const renderer = createRenderer(canvas);
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.2, 460);

const lighting = setupLightingAndSky(scene, renderer);
const audioManager = new AudioManager();
const cameraRig = new CameraRig(camera, canvas);
const cityBuilder = new CityBuilder(scene, renderer);
const vehicle = new PlayerVehicle(scene, renderer, audioManager);

let cityData = { colliders: [], speedBreakers: [], mapFeatures: { roads: [], buildings: [], landmarks: [] } };
let minimap = null;
let started = false;

function getZoneName(x, z) {
  const distChowk = Math.hypot(x, z);
  if (distChowk < 20) return 'Ghanta Ghar Chowk';
  if (x > 20 && z < -20) return 'Naya Bazaar Plaza';
  if (x < -20 && z < -20) return 'Highway Dhaba Rd';
  if (x > 20 && z > 20) return 'Shastri Nagar';
  if (x < -20 && z > 20) return 'Civil Lines';
  return 'Main Avenue';
}

const input = createControls(audioManager, {
  onCycleCamera: () => {
    const mode = cameraRig.cycleMode();
    const btn = document.getElementById('btn-cam');
    if (btn) btn.textContent = `CAM: ${mode}`;
  },
  onToggleTime: () => {
    const next = lighting.getMode() === 'day' ? 'sunset' : 'day';
    lighting.setTimeOfDay(next);
    const btn = document.getElementById('btn-time');
    if (btn) {
      btn.textContent = next.toUpperCase();
      btn.classList.toggle('active', next === 'sunset');
    }
  },
  onToggleLights: () => {
    const on = vehicle.toggleHeadlights();
    const btn = document.getElementById('btn-lights');
    if (btn) btn.classList.toggle('active', on);
  },
  onToggleAudio: () => {
    const muted = audioManager.toggleMute();
    const btn = document.getElementById('btn-audio');
    if (btn) btn.textContent = muted ? 'SFX OFF' : 'SFX ON';
  },
  onResetCar: () => {
    vehicle.resetToSpawn();
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

async function boot() {
  await vehicle.init();
  cityData = await cityBuilder.buildCity((pct, msg) => {
    loadingBar.style.width = `${pct}%`;
    loadingStatus.textContent = msg;
  });

  minimap = new Minimap(document.getElementById('minimap'), cityData.mapFeatures);
  loadingStatus.textContent = 'Ready to Drive!';
  startBtn.classList.remove('hidden');

  startBtn.addEventListener('click', async () => {
    await audioManager.unlockAndLoad();
    loadingScreen.classList.add('hidden');
    hud.classList.remove('hidden');
    started = true;
  });

  // Render initial hero frame behind loading screen
  cameraRig.update(0.016, vehicle, cityData.colliders);
  lighting.updateFollowTarget(vehicle.position);
  renderer.render(scene, camera);

  requestAnimationFrame(loop);
}

let lastTime = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = (now - lastTime) / 1000;
  lastTime = now;

  if (started) {
    vehicle.update(dt, input, cityData.colliders, cityData.speedBreakers);
    cameraRig.update(dt, vehicle, cityData.colliders);
    lighting.updateFollowTarget(vehicle.position);

    speedEl.textContent = vehicle.getSpeedKmh();
    gearEl.textContent = vehicle.getGear();
    zoneEl.textContent = getZoneName(vehicle.position.x, vehicle.position.z);
    if (minimap) minimap.update(vehicle);
  }

  renderer.render(scene, camera);
}

boot();
