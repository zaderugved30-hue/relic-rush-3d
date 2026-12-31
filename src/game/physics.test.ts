import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_SPEED,
  clampFrameDelta,
  computeObstacleSpacingFactor,
  computeRunAnimTimeScale,
  computeSpeedStep,
  computeTargetFov,
  DASH_SPEED_MULT,
  GRAVITY,
  interpolateSpeedStep,
  JUMP_VELOCITY,
  LANE_SWITCH_DAMP,
  MAX_SPEED,
  SPEED_STEP_TRANSITION_SEC,
  SPEED_TIERS,
} from './physics';

test('speed tiers match exact 7-step schedule and HUD multipliers', () => {
  assert.equal(SPEED_TIERS.length, 7);
  assert.equal(BASE_SPEED, 14);
  assert.equal(MAX_SPEED, 38);
  assert.deepEqual(
    [0, 11.9, 12, 24, 36, 48, 60, 74.9, 75, 120].map((t) => {
      const tier = computeSpeedStep(t);
      return [tier.step, tier.targetSpeed, tier.hudMult];
    }),
    [
      [1, 14, 1.0],
      [1, 14, 1.0],
      [2, 18, 1.3],
      [3, 22, 1.6],
      [4, 26, 1.9],
      [5, 30, 2.1],
      [6, 34, 2.4],
      [6, 34, 2.4],
      [7, 38, 2.7],
      [7, 38, 2.7],
    ],
  );
});

test('step interpolation transitions smoothly over 1.2s', () => {
  assert.equal(SPEED_STEP_TRANSITION_SEC, 1.2);
  assert.equal(interpolateSpeedStep(14, 18, 0), 14);
  assert.equal(interpolateSpeedStep(14, 18, 0.6), 16);
  assert.equal(interpolateSpeedStep(14, 18, 1.2), 18);
  assert.equal(interpolateSpeedStep(14, 18, 2.5), 18);
  assert.equal(DASH_SPEED_MULT, 1.45);
});

test('FOV widens from 60 at Step 1 to 72 at Step 7', () => {
  assert.equal(computeTargetFov(1, false), 60);
  assert.equal(computeTargetFov(4, false), 66);
  assert.equal(computeTargetFov(7, false), 72);
  assert.ok(computeTargetFov(7, true) <= 76);
});

test('clampFrameDelta clamps slow frames to 0.05s and handles non-positive values', () => {
  assert.equal(clampFrameDelta(0.016), 0.016);
  assert.equal(clampFrameDelta(0.25), 0.05);
  assert.equal(clampFrameDelta(-0.02), 0);
  assert.equal(clampFrameDelta(Number.NaN), 0);
});

test('frame-rate independence: distance traveled over a step transition matches across 60Hz, 120Hz, 144Hz', () => {
  const simulate = (hz: number) => {
    let dist = 0;
    let t = 0;
    const step = 1 / hz;
    for (let i = 0; i < hz * 2; i++) {
      const dt = clampFrameDelta(step);
      t += dt;
      const spd = interpolateSpeedStep(14, 18, t);
      dist += spd * dt;
    }
    return dist;
  };
  const d60 = simulate(60);
  const d120 = simulate(120);
  const d144 = simulate(144);
  assert.ok(Math.abs(d60 - d120) < 0.02, `60Hz=${d60} vs 120Hz=${d120}`);
  assert.ok(Math.abs(d60 - d144) < 0.02, `60Hz=${d60} vs 144Hz=${d144}`);
});

test('run animation timeScale scales proportionally from 1.05 at Step 1 to 1.85 at Step 7', () => {
  assert.ok(Math.abs(computeRunAnimTimeScale(1.0) - 1.05) < 1e-6);
  assert.ok(Math.abs(computeRunAnimTimeScale(MAX_SPEED / BASE_SPEED) - 1.85) < 1e-6);
  const mid = computeRunAnimTimeScale((1 + MAX_SPEED / BASE_SPEED) / 2);
  assert.ok(Math.abs(mid - 1.45) < 1e-6);
});

test('obstacle spacing factor scales cleanly with speed and lane switch stays ~0.14s', () => {
  assert.equal(computeObstacleSpacingFactor(BASE_SPEED), 1.0);
  assert.ok(computeObstacleSpacingFactor(MAX_SPEED) > 1.3);
  const settle95 = 3 / LANE_SWITCH_DAMP;
  assert.ok(Math.abs(settle95 - 0.14) < 0.015, `settle95=${settle95}`);
  const airtime = (-2 * JUMP_VELOCITY) / GRAVITY;
  assert.ok(Math.abs(airtime - 0.62) < 0.01, `airtime=${airtime}`);
});
