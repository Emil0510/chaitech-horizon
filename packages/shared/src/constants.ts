// Every tunable number lives here, so feel/netcode can be tuned in one place.

/** Bump when the socket protocol changes in a breaking way. */
export const PROTOCOL_VERSION = 1;

export const SERVER_PORT = 3000;

// --- Timing -------------------------------------------------------------
export const TICK_RATE = 60; // physics steps per second (server and client prediction)
export const TICK_DT = 1 / TICK_RATE; // seconds per step
export const TICK_MS = 1000 / TICK_RATE;
export const SNAPSHOT_RATE = 20; // snapshots per second
export const TICKS_PER_SNAPSHOT = Math.round(TICK_RATE / SNAPSHOT_RATE);
/** Suggested render delay for remote-car interpolation (client side). */
export const INTERPOLATION_DELAY_MS = 100;

// --- Rooms / race ---------------------------------------------------------
export const MAX_PLAYERS = 4;
export const MIN_PLAYERS_TO_START = 1; // solo start allowed for testing (ADR-0005)
export const DEFAULT_LAPS = 3;
export const COUNTDOWN_SECONDS = 3;
export const FINISH_TIMEOUT_MS = 30_000; // after the first finisher
export const ROOM_CODE_LENGTH = 4;
/** No I/O to avoid confusion with 1/0. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const NAME_MAX_LENGTH = 16;

// --- Input / netcode ------------------------------------------------------
/** Max input frames a client may send per second (token bucket refill rate). */
export const INPUT_RATE_LIMIT = 120;
/** Token bucket size (burst). */
export const INPUT_BURST = 40;
/** Max frames in one `input` message (batched sends). */
export const INPUT_BATCH_MAX = 10;
/** Server drops the oldest queued frames beyond this. */
export const INPUT_QUEUE_MAX = 30;
/** If more than this many frames are queued, the server applies extra steps per tick to catch up. */
export const INPUT_CATCHUP_THRESHOLD = 3;
/** Max steps applied for one player in a single server tick. */
export const INPUT_MAX_STEPS_PER_TICK = 3;

// --- Car (arcade model, see physics.ts) -----------------------------------
export const CAR = {
  /** Forward top speed, m/s (~144 km/h). */
  maxSpeed: 40,
  maxReverseSpeed: 10,
  /** Forward acceleration at standstill, m/s². Tapers off towards maxSpeed. */
  accel: 24,
  /** Braking deceleration, m/s². */
  brakeDecel: 45,
  reverseAccel: 12,
  /** Proportional air drag, 1/s. */
  drag: 0.25,
  /** Coasting deceleration when neither throttle nor brake, m/s². */
  rollingResistance: 3,
  /** Yaw rate at full steering lock, rad/s. */
  turnRate: 2.3,
  /** Speed (m/s) below which steering is scaled down (can't spin on the spot). */
  turnSpeedRef: 8,
  /** Fraction of turn rate lost at top speed (stability). */
  highSpeedTurnFalloff: 0.4,
  /** Lateral slip decay, 1/s. Higher = more grip, less drift. */
  grip: 7,
  /** How much of the turning becomes sideways slip (drift). */
  driftFactor: 0.3,
  /** Extra proportional drag on grass, 1/s. */
  offTrackDrag: 2.2,
  /** Fraction of speed kept after hitting the edge barrier. */
  barrierSpeedKeep: 0.35,
  /** Collision circle radius, m. */
  radius: 1.3,
  /** Fraction of speed kept by both cars after a car-car hit. */
  collisionSpeedKeep: 0.85,
} as const;

// --- Track ------------------------------------------------------------------
/** Default grass band between the road edge and the barrier, m. */
export const DEFAULT_GRASS_WIDTH = 8;
/** Spline samples per waypoint segment. */
export const TRACK_SAMPLES_PER_SEGMENT = 16;
/** Distance between start-grid rows, m. */
export const GRID_ROW_SPACING = 7;
/** Distance from the start line to the first grid row, m. */
export const GRID_FIRST_ROW_OFFSET = 6;

// --- Damage (see damage.ts) ---------------------------------------------------
export const DAMAGE = {
  /** Impacts slower than this (m/s, along the hit normal) do no damage: parking bumps, scraping. */
  minImpactSpeed: 4,
  /** Impact speed above the minimum that deals 1.0 damage. A ~22 m/s head-on hit tears off a bumper. */
  speedForFullDamage: 18,
  /** A car ignores new hits from the same source (wall / same car) for this long. */
  impactCooldownMs: 300,
  /** Zone damage at which that zone's effect on handling is maxed out. */
  zoneDamageForMaxEffect: 3,
  /** Worst-case handling, fully wrecked (keeps the car drivable). */
  minMaxSpeedMul: 0.65,
  minAccelMul: 0.6,
  minGripMul: 0.75,
  maxSteerBias: 0.1,
} as const;

// --- Debris (falling car parts, see debris.ts) ---------------------------------
export const DEBRIS = {
  /** Pieces disappear this long after they came off. */
  lifetimeMs: 15_000,
  /** Clients fade pieces out over the last part of their life. */
  fadeMs: 1_000,
  gravity: 9.81,
  /** Bounce: fraction of vertical speed kept. */
  restitution: 0.28,
  /** Ground friction on sliding pieces, 1/s. */
  groundFriction: 3.5,
  /** Spin damping on the ground, 1/s. */
  groundSpinDamping: 4,
  airDrag: 0.05,
  /** Below these the piece is at rest and stops simulating. */
  restSpeed: 0.12,
  restSpin: 0.25,
} as const;
