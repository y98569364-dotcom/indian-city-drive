/**
 * Central Asset Manifest
 * ----------------------
 * Exact GLB file paths, extracted node names from the uploaded GLBs,
 * and audio slots for the vehicle sound files already present in the repo.
 */

export const MODEL_FILES = {
  roadKit: './assets/models/RoadSurfaceKitV2.glb',
  indianHouse: './assets/models/IndianHouse2F.glb',
  clocktower: './assets/models/ChowkClocktower.glb',
  busShelter: './assets/models/BusShelter.glb',
  treesPack: './assets/models/IndianTreesPack2.glb',
  commercialPlaza: './assets/models/Commercial plaza 4F GLB.glb',
  roadsideDhaba: './assets/models/Roadside dhaba GLB.glb',
  // Optional: set USE_CUSTOM_CAR_GLB = true if you drop a player vehicle GLB here
  playerCar: './assets/models/player_car.glb'
};

export const USE_CUSTOM_CAR_GLB = true;

/**
 * Exact node names verified from the GLB JSON headers.
 * DO NOT rename unless the GLB files themselves are re-exported.
 */
export const ROAD_KIT_NODES = {
  straight: 'RoadStraight2Lane',
  intersection4: 'Intersection4Way',
  tJunction: 'TJunction',
  curve: 'RoadCurveCorner',
  divider: 'DividerV2',
  curb: 'CurbGutter',
  sidewalk: 'SidewalkV2',
  grass: 'GrassGroundV2',
  manhole: 'ManholeCover',
  drain: 'StormDrainGrate',
  speedBreaker: 'SpeedBreaker',
  colDivider: 'COL_DividerV2',
  colCurb: 'COL_CurbGutter'
};

export const TREE_PACK_NODES = {
  peepal: 'PeepalTree',
  ashoka: 'AshokaTree',
  bougainvillea: 'BougainvilleaShrub',
  colPeepal: 'COL_PeepalTrunk',
  colAshoka: 'COL_AshokaTrunk',
  colBougainvillea: 'COL_Bougainvillea'
};

/**
 * EXISTING VEHICLE AUDIO FILES
 * ----------------------------
 * Agent: Point these paths to the vehicle audio files already present
 * in the repo (place/keep them in public/assets/audio/).
 */
export const AUDIO_FILES = {
  engineIdle: './assets/audio/engine_idle.mp3',
  engineRev: './assets/audio/engine_idle.mp3', // pitch-shifted loop
  horn: './assets/audio/horn.mp3',
  brake: './assets/audio/brake.mp3',
  crash: './assets/audio/crash.mp3',
  speedBreaker: './assets/audio/bump.ogg'
};

/**
 * Exact dimensions measured from RoadSurfaceKitV2 GLB accessors:
 * - RoadStraight2Lane: X [-3.5, 3.5] (7m wide), Z [-6.0, 6.0] (12m long), top Y = 0.102m
 * - Intersection4Way:  X [-6.0, 6.0], Z [-6.0, 6.0] (12m x 12m), top Y = 0.102m
 * - SidewalkV2:        X [-2.2, 2.2] (4.4m wide), Z [-3.0, 3.0] (6m long), top Y = 0.162m
 */
export const CITY_METRICS = {
  TILE_SIZE: 12.0,
  ROAD_WIDTH: 7.0,
  ROAD_TOP_Y: 0.102,
  SIDEWALK_WIDTH: 4.4,
  SIDEWALK_TOP_Y: 0.162,
  // Half road (3.5) + Half sidewalk (2.2) = 5.7m flush alignment!
  SIDEWALK_OFFSET: 5.7,
  GRASS_TOP_Y: 0.082
};
