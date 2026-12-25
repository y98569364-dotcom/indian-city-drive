# STRICT HANDOFF RULES FOR CODING AGENT (READ 100% BEFORE TOUCHING ANY FILE)

Do NOT rush, do NOT rewrite working engine modules, and do NOT skip steps. Follow this exact checklist:

## 1. Place GLB Assets (Exact Folder)
Put all GLB files inside `public/assets/models/`:
- `RoadSurfaceKitV2.glb`
- `IndianHouse2F.glb`
- `ChowkClocktower.glb`
- `BusShelter.glb`
- `IndianTreesPack2.glb`
- `Commercial plaza 4F GLB.glb`
- `Roadside dhaba GLB.glb`
- (Optional) `player_car.glb` — if a vehicle GLB already exists in the repo, copy it here and set `USE_CUSTOM_CAR_GLB = true` in `src/config/assetManifest.js`. Otherwise, the built-in detailed non-blocky Indian SUV runs automatically.

> If your existing GLB filenames differ slightly (e.g., spaces or capitalization), update ONLY the filename strings in `src/config/assetManifest.js`. Do NOT change `cityBuilder.js` logic.

## 2. Wire Up EXISTING Vehicle Sounds (CRITICAL)
The repo/workspace ALREADY contains the vehicle sound files. **DO NOT delete them or leave audio muted.**
1. Copy/move the existing vehicle audio files into `public/assets/audio/` (or point to their existing `public/...` paths).
2. Update the exact filenames in `src/config/assetManifest.js` under `AUDIO_FILES`:
   - `engineIdle` (idle/running loop)
   - `engineRev` (high RPM loop, optional — pitch-shifts `engineIdle` automatically if omitted)
   - `horn` (car horn sound)
   - `brake` (tire screech / brake sound)
   - `crash` (collision thud)
   - `speedBreaker` (optional bump thud)

## 3. DO NOT BREAK THESE ALREADY-FIXED SYSTEMS
1. **Kit Pivot Reset (`cityBuilder.js`)**: `RoadSurfaceKitV2` and `IndianTreesPack2` have showcase offsets baked into child nodes (e.g., `RoadStraight2Lane` at `[-25.5, 0, 7.0]`, `PeepalTree` at `[-6.2, 0, 0]`). `cityBuilder.js` explicitly resets cloned child positions to `(0, 0, 0)` before grid placement. Do NOT remove this.
2. **Collider Visibility (`lightingPBR.js`)**: Every node starting with `COL_` or having `userData.collider === true` is parsed into the physics collider list and set to `visible = false`. Never make `COL_` meshes visible.
3. **Anti-Blocky PBR Pipeline (`lightingPBR.js`)**: Keep `PMREMGenerator` + `RoomEnvironment`, `ACESFilmicToneMapping`, `SRGBColorSpace`, `FogExp2`, anisotropic filtering, and `alphaTest = 0.45` on masked foliage (`peepal1/2`, `ashoka1/2`, `boug1/2`, `tuft`). Removing the environment map turns metallic PBR materials dark and blocky.
4. **Vehicle Steering & Camera (`vehiclePhysics.js` & `cameraRig.js`)**: Speed-sensitive Ackermann steering, wheel yaw/spin, chassis roll/pitch, speed-breaker bounce, and damped chase camera with 3 modes are already tuned. Do NOT replace with basic `rotation.y += 0.05` tank controls.
5. **Android APK Build**: Verify `npm install && npm run build` succeeds with zero errors before committing to GitHub. GitHub Actions (`.github/workflows/build-apk.yml`) will automatically compile `IndianCityDrive-debug-apk`.
