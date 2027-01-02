import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkAffordability,
  CONSUMABLES,
  GEAR_ITEMS,
  getNextUpgradeCost,
  getPowerUpLevelBonusSec,
  MAX_POWER_UP_LEVEL,
  OUTFITS,
  POWER_UP_UPGRADE_COSTS,
  TRAIL_ITEMS,
} from './storeCatalog';

test('store catalog defines exact outfits, gear, trails, and consumables', () => {
  assert.equal(OUTFITS.length, 5);
  assert.equal(OUTFITS[0].cost, 0);
  assert.deepEqual(OUTFITS.map((o) => o.cost), [0, 500, 1200, 1600, 2500]);

  assert.equal(GEAR_ITEMS.length, 6);
  assert.deepEqual(GEAR_ITEMS.map((g) => g.cost), [0, 350, 750, 1100, 1500, 1800]);

  assert.equal(TRAIL_ITEMS.length, 4);
  assert.deepEqual(TRAIL_ITEMS.map((t) => t.cost), [0, 400, 900, 1400]);

  assert.equal(CONSUMABLES.length, 3);
  assert.deepEqual(CONSUMABLES.map((c) => c.cost), [200, 300, 400]);
});

test('power-up upgrades span Level 1->5 with +2s per level and exact cost curve', () => {
  assert.equal(MAX_POWER_UP_LEVEL, 5);
  assert.deepEqual(POWER_UP_UPGRADE_COSTS, [250, 500, 900, 1500]);
  assert.equal(getPowerUpLevelBonusSec(1), 0);
  assert.equal(getPowerUpLevelBonusSec(2), 2);
  assert.equal(getPowerUpLevelBonusSec(5), 8);
  assert.equal(getNextUpgradeCost(1), 250);
  assert.equal(getNextUpgradeCost(2), 500);
  assert.equal(getNextUpgradeCost(3), 900);
  assert.equal(getNextUpgradeCost(4), 1500);
  assert.equal(getNextUpgradeCost(5), null);
});

test('affordability check computes exact shortfall', () => {
  assert.deepEqual(checkAffordability(500, 500), { ok: true, shortfall: 0 });
  assert.deepEqual(checkAffordability(1200, 500), { ok: true, shortfall: 0 });
  assert.deepEqual(checkAffordability(320, 500), { ok: false, shortfall: 180 });
});
