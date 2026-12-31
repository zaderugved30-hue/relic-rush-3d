import test from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTER_MAP, CHARACTERS } from './types';
import {
  CharacterAnimInput,
  computeSkeletalMotionBlend,
  DEFAULT_SOLDIER_URL,
  DEFAULT_XBOT_URL,
  matchAnimationClipSlots,
} from './characterRig';

function baseInput(overrides: Partial<CharacterAnimInput> = {}): CharacterAnimInput {
  return {
    mode: 'run',
    elapsed: 1.2,
    runCycle: 0.9,
    speedMult: 1.0,
    lateralVelocity: 0,
    verticalVelocity: 0,
    landingCompression: 0,
    crashElapsed: 0,
    fallingInGap: false,
    dashActive: false,
    shieldActive: false,
    magnetActive: false,
    doubleActive: false,
    invulnVisible: true,
    ...overrides,
  };
}

test('character roster has Kael, Zara (+25% magnet radius), and Bram (+3s shield)', () => {
  assert.equal(CHARACTERS.length, 3);
  assert.equal(CHARACTER_MAP.kael.name, 'KAEL');
  assert.equal(CHARACTER_MAP.zara.magnetRadiusBonus, 1.25);
  assert.equal(CHARACTER_MAP.zara.magnetDurationBonus, 1.25);
  assert.equal(CHARACTER_MAP.bram.shieldDurationBonus, 3);
});

test('default rigged humanoid URLs point to Soldier.glb and Xbot.glb', () => {
  assert.match(DEFAULT_SOLDIER_URL, /Soldier\.glb$/);
  assert.match(DEFAULT_XBOT_URL, /Xbot\.glb$/);
});

test('matchAnimationClipSlots maps prefixed and variant glTF clip names', () => {
  const slots = matchAnimationClipSlots([
    'Character_Idle',
    'FastSprint',
    'JumpStart',
    'CrouchSlide',
    'DeathFall',
  ]);
  assert.equal(slots.idle, 'Character_Idle');
  assert.equal(slots.run, 'FastSprint');
  assert.equal(slots.jump, 'JumpStart');
  assert.equal(slots.slide, 'CrouchSlide');
  assert.equal(slots.fall, 'DeathFall');

  const exact = matchAnimationClipSlots(['Idle', 'Run', 'TPose', 'Walk']);
  assert.equal(exact.idle, 'Idle');
  assert.equal(exact.run, 'Run');
});

test('skeletal motion blend produces lane banking, crouch slide, leap tilt, and crash fall', () => {
  const menu = computeSkeletalMotionBlend(baseInput({ mode: 'menu', elapsed: 1.0 }), false, false, false);
  assert.ok(Number.isFinite(menu.spinePitchOffset));

  const bankRight = computeSkeletalMotionBlend(baseInput({ mode: 'run', lateralVelocity: 8 }), false, false, false);
  assert.ok(bankRight.pivotRotZ < 0, 'body banks into rightward lane switch');

  const jumpNoClip = computeSkeletalMotionBlend(baseInput({ mode: 'jump', verticalVelocity: 14 }), false, false, false);
  assert.ok(jumpNoClip.pivotRotX < 0, 'leap pitches back slightly during ascent');

  const slideNoClip = computeSkeletalMotionBlend(baseInput({ mode: 'slide' }), false, false, false);
  assert.ok(slideNoClip.pivotY < -0.35, 'crouch slide lowers character root');
  assert.ok(slideNoClip.pivotRotX < -0.5, 'crouch slide tilts torso backward');

  const crashNoClip = computeSkeletalMotionBlend(baseInput({ mode: 'crash', crashElapsed: 0.6 }), false, false, false);
  assert.ok(crashNoClip.pivotRotX < -1.0, 'crash tumbles skeleton forward/down');
});
