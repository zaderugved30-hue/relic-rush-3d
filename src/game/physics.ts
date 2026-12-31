export interface SpeedTier {
  step: number; // 1..7
  startSec: number; // inclusive start time of this tier (seconds of active gameplay)
  targetSpeed: number; // units/sec
  hudMult: number; // display multiplier on HUD
  fov: number; // target chase camera FOV (degrees)
}

export const SPEED_TIERS: readonly SpeedTier[] = [
  { step: 1, startSec: 0, targetSpeed: 14, hudMult: 1.0, fov: 60 },
  { step: 2, startSec: 12, targetSpeed: 18, hudMult: 1.3, fov: 62 },
  { step: 3, startSec: 24, targetSpeed: 22, hudMult: 1.6, fov: 64 },
  { step: 4, startSec: 36, targetSpeed: 26, hudMult: 1.9, fov: 66 },
  { step: 5, startSec: 48, targetSpeed: 30, hudMult: 2.1, fov: 68 },
  { step: 6, startSec: 60, targetSpeed: 34, hudMult: 2.4, fov: 70 },
  { step: 7, startSec: 75, targetSpeed: 38, hudMult: 2.7, fov: 72 },
] as const;

export const BASE_SPEED = SPEED_TIERS[0].targetSpeed; // 14 units/sec (1.0x on HUD)
export const MAX_SPEED = SPEED_TIERS[SPEED_TIERS.length - 1].targetSpeed; // 38 units/sec (2.7x on HUD)
export const SPEED_STEP_TRANSITION_SEC = 1.2; // smooth interpolation duration when stepping up
export const DASH_SPEED_MULT = 1.45;

export const MAX_FRAME_DELTA = 0.05; // Clamp to prevent spikes across tab switches / slow frames

// Snappy lane switching (~0.14s to settle 95%)
export const LANE_SWITCH_DAMP = 22;

// Jump tuned for ~0.62s total airtime with comfortable height over low barriers and risk ledges
export const GRAVITY = -48;
export const JUMP_VELOCITY = 14.9;
export const SLIDE_DURATION = 0.7;

export const RUN_ANIM_MIN_TIMESCALE = 1.05; // Step 1
export const RUN_ANIM_MAX_TIMESCALE = 1.85; // Step 7

/**
 * Computes a clamped frame delta in seconds from consecutive timestamps.
 */
export function clampFrameDelta(rawSeconds: number): number {
  if (!Number.isFinite(rawSeconds) || rawSeconds <= 0) return 0;
  return Math.min(rawSeconds, MAX_FRAME_DELTA);
}

/**
 * Looks up the discrete speed tier active at the given gameplay survival time.
 */
export function computeSpeedStep(runElapsedSec: number): SpeedTier {
  const safeElapsed = Math.max(0, runElapsedSec);
  let active = SPEED_TIERS[0];
  for (const tier of SPEED_TIERS) {
    if (safeElapsed >= tier.startSec) {
      active = tier;
    } else {
      break;
    }
  }
  return active;
}

/**
 * Computes smoothly interpolated base speed during a ~1.2s transition between steps.
 */
export function interpolateSpeedStep(
  fromSpeed: number,
  targetSpeed: number,
  transitionElapsedSec: number,
): number {
  const t = Math.max(0, Math.min(1, transitionElapsedSec / SPEED_STEP_TRANSITION_SEC));
  const eased = t * t * (3 - 2 * t); // smoothstep
  return fromSpeed + (targetSpeed - fromSpeed) * eased;
}

/**
 * Computes target chase camera FOV for the current speed tier (+dash burst).
 */
export function computeTargetFov(step: number, dashActive: boolean): number {
  const tier = SPEED_TIERS[Math.max(0, Math.min(SPEED_TIERS.length - 1, step - 1))];
  return dashActive ? Math.min(76, tier.fov + 4) : tier.fov;
}

/**
 * Syncs character running AnimationMixer timeScale proportionally with currentSpeed
 * (~1.05 at Step 1 up to ~1.85 at Step 7) so footsteps match ground speed cleanly.
 */
export function computeRunAnimTimeScale(speedMult: number): number {
  const maxMult = MAX_SPEED / BASE_SPEED;
  const t = Math.max(0, Math.min(1, (speedMult - 1) / (maxMult - 1)));
  return RUN_ANIM_MIN_TIMESCALE + t * (RUN_ANIM_MAX_TIMESCALE - RUN_ANIM_MIN_TIMESCALE);
}

/**
 * Returns a gentle obstacle spacing scale factor (1.0 at Step 1 -> 1.38 at Step 7)
 * so faster speed steps remain challenging yet always physically dodgeable.
 */
export function computeObstacleSpacingFactor(currentSpeed: number): number {
  const t = Math.max(0, Math.min(1, (currentSpeed - BASE_SPEED) / (MAX_SPEED - BASE_SPEED)));
  return 1.0 + t * 0.38;
}
