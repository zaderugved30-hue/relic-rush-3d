import { CharacterId, GameSettings, PlayerSaveData, PowerUpType } from './types';
import {
  CharacterLoadout,
  CONSUMABLE_MAP,
  ConsumableId,
  createDefaultConsumables,
  createDefaultLoadouts,
  createDefaultPowerUpLevels,
  GEAR_MAP,
  GearId,
  getNextUpgradeCost,
  MAX_POWER_UP_LEVEL,
  OUTFIT_MAP,
  OutfitId,
  TRAIL_MAP,
  TrailId,
} from './storeCatalog';

const STORAGE_KEY = 'relic_rush_save_v1';

function createDefaultSave(): PlayerSaveData {
  return {
    highScore: 0,
    totalRelics: 0,
    goldRelics: 0,
    selectedCharacter: 'kael',
    settings: {
      soundEnabled: true,
      graphicsQuality: 'ultra',
      keybindPreset: 'wasd_arrows',
      hapticsEnabled: true,
    },
    ownedOutfits: ['classic'],
    ownedGear: ['none'],
    ownedTrails: ['dust'],
    equippedLoadout: createDefaultLoadouts(),
    powerUpLevels: createDefaultPowerUpLevels(),
    consumables: createDefaultConsumables(),
  };
}

function sanitizeArray<T extends string>(
  raw: unknown,
  validMap: Record<string, unknown>,
  requiredDefault: T,
): T[] {
  const out = new Set<T>([requiredDefault]);
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string' && item in validMap) {
        out.add(item as T);
      }
    }
  }
  return Array.from(out);
}

function sanitizeLoadout(
  raw: Partial<CharacterLoadout> | undefined,
  ownedOutfits: OutfitId[],
  ownedGear: GearId[],
  ownedTrails: TrailId[],
): CharacterLoadout {
  return {
    outfitId: raw?.outfitId && ownedOutfits.includes(raw.outfitId) ? raw.outfitId : 'classic',
    gearId: raw?.gearId && ownedGear.includes(raw.gearId) ? raw.gearId : 'none',
    trailId: raw?.trailId && ownedTrails.includes(raw.trailId) ? raw.trailId : 'dust',
  };
}

export function loadSaveData(): PlayerSaveData {
  const defaults = createDefaultSave();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PlayerSaveData>;

    const validChar: CharacterId =
      parsed.selectedCharacter === 'kael' ||
      parsed.selectedCharacter === 'zara' ||
      parsed.selectedCharacter === 'bram'
        ? parsed.selectedCharacter
        : 'kael';

    const legacyTotal =
      typeof parsed.totalRelics === 'number' && Number.isFinite(parsed.totalRelics)
        ? Math.max(0, Math.floor(parsed.totalRelics))
        : 0;
    const goldRelics =
      typeof parsed.goldRelics === 'number' && Number.isFinite(parsed.goldRelics)
        ? Math.max(0, Math.floor(parsed.goldRelics))
        : legacyTotal;

    const ownedOutfits = sanitizeArray<OutfitId>(parsed.ownedOutfits, OUTFIT_MAP, 'classic');
    const ownedGear = sanitizeArray<GearId>(parsed.ownedGear, GEAR_MAP, 'none');
    const ownedTrails = sanitizeArray<TrailId>(parsed.ownedTrails, TRAIL_MAP, 'dust');

    const rawLoadouts = parsed.equippedLoadout;
    const equippedLoadout: Record<CharacterId, CharacterLoadout> = {
      kael: sanitizeLoadout(rawLoadouts?.kael, ownedOutfits, ownedGear, ownedTrails),
      zara: sanitizeLoadout(rawLoadouts?.zara, ownedOutfits, ownedGear, ownedTrails),
      bram: sanitizeLoadout(rawLoadouts?.bram, ownedOutfits, ownedGear, ownedTrails),
    };

    const clampLv = (v: unknown) =>
      typeof v === 'number' && Number.isFinite(v)
        ? Math.max(1, Math.min(MAX_POWER_UP_LEVEL, Math.floor(v)))
        : 1;
    const rawLevels = parsed.powerUpLevels;
    const powerUpLevels: Record<PowerUpType, number> = {
      magnet: clampLv(rawLevels?.magnet),
      shield: clampLv(rawLevels?.shield),
      dash: clampLv(rawLevels?.dash),
      double: clampLv(rawLevels?.double),
    };

    const clampQty = (v: unknown) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
    const rawCons = parsed.consumables;
    const consumables: Record<ConsumableId, number> = {
      start_shield: clampQty(rawCons?.start_shield),
      head_start_dash: clampQty(rawCons?.head_start_dash),
      revive_ankh: clampQty(rawCons?.revive_ankh),
    };

    return {
      highScore:
        typeof parsed.highScore === 'number' && Number.isFinite(parsed.highScore)
          ? Math.max(0, Math.floor(parsed.highScore))
          : 0,
      totalRelics: goldRelics,
      goldRelics,
      selectedCharacter: validChar,
      settings: {
        soundEnabled: parsed.settings?.soundEnabled ?? defaults.settings.soundEnabled,
        graphicsQuality:
          parsed.settings?.graphicsQuality === 'ultra' ||
          parsed.settings?.graphicsQuality === 'high' ||
          parsed.settings?.graphicsQuality === 'balanced'
            ? parsed.settings.graphicsQuality
            : defaults.settings.graphicsQuality,
        keybindPreset:
          parsed.settings?.keybindPreset === 'wasd_arrows' ||
          parsed.settings?.keybindPreset === 'arrows_only'
            ? parsed.settings.keybindPreset
            : defaults.settings.keybindPreset,
        hapticsEnabled: parsed.settings?.hapticsEnabled ?? defaults.settings.hapticsEnabled,
      },
      ownedOutfits,
      ownedGear,
      ownedTrails,
      equippedLoadout,
      powerUpLevels,
      consumables,
    };
  } catch {
    return defaults;
  }
}

export function writeSaveData(data: PlayerSaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function updateSettingsSave(
  current: PlayerSaveData,
  patch: Partial<GameSettings>,
): PlayerSaveData {
  const next: PlayerSaveData = {
    ...current,
    settings: { ...current.settings, ...patch },
  };
  writeSaveData(next);
  return next;
}

export function addRelicsToSave(current: PlayerSaveData, earned: number): PlayerSaveData {
  const nextBalance = current.goldRelics + Math.max(0, Math.floor(earned));
  const next: PlayerSaveData = {
    ...current,
    goldRelics: nextBalance,
    totalRelics: nextBalance,
  };
  writeSaveData(next);
  return next;
}

export function equipCharacterLoadout(
  current: PlayerSaveData,
  charId: CharacterId,
  patch: Partial<CharacterLoadout>,
): PlayerSaveData {
  const next: PlayerSaveData = {
    ...current,
    equippedLoadout: {
      ...current.equippedLoadout,
      [charId]: {
        ...current.equippedLoadout[charId],
        ...patch,
      },
    },
  };
  writeSaveData(next);
  return next;
}

export function buyAndEquipCosmetic(
  current: PlayerSaveData,
  charId: CharacterId,
  category: 'outfit' | 'gear' | 'trail',
  itemId: OutfitId | GearId | TrailId,
): PlayerSaveData | null {
  const cost =
    category === 'outfit'
      ? OUTFIT_MAP[itemId as OutfitId]?.cost
      : category === 'gear'
      ? GEAR_MAP[itemId as GearId]?.cost
      : TRAIL_MAP[itemId as TrailId]?.cost;
  if (typeof cost !== 'number' || current.goldRelics < cost) return null;

  const nextBalance = current.goldRelics - cost;
  const next: PlayerSaveData = {
    ...current,
    goldRelics: nextBalance,
    totalRelics: nextBalance,
    ownedOutfits:
      category === 'outfit' && !current.ownedOutfits.includes(itemId as OutfitId)
        ? [...current.ownedOutfits, itemId as OutfitId]
        : current.ownedOutfits,
    ownedGear:
      category === 'gear' && !current.ownedGear.includes(itemId as GearId)
        ? [...current.ownedGear, itemId as GearId]
        : current.ownedGear,
    ownedTrails:
      category === 'trail' && !current.ownedTrails.includes(itemId as TrailId)
        ? [...current.ownedTrails, itemId as TrailId]
        : current.ownedTrails,
    equippedLoadout: {
      ...current.equippedLoadout,
      [charId]: {
        ...current.equippedLoadout[charId],
        ...(category === 'outfit' ? { outfitId: itemId as OutfitId } : {}),
        ...(category === 'gear' ? { gearId: itemId as GearId } : {}),
        ...(category === 'trail' ? { trailId: itemId as TrailId } : {}),
      },
    },
  };
  writeSaveData(next);
  return next;
}

export function buyPowerUpUpgrade(
  current: PlayerSaveData,
  type: PowerUpType,
): PlayerSaveData | null {
  const curLv = current.powerUpLevels[type] ?? 1;
  const cost = getNextUpgradeCost(curLv);
  if (cost === null || current.goldRelics < cost) return null;
  const nextBalance = current.goldRelics - cost;
  const next: PlayerSaveData = {
    ...current,
    goldRelics: nextBalance,
    totalRelics: nextBalance,
    powerUpLevels: {
      ...current.powerUpLevels,
      [type]: Math.min(MAX_POWER_UP_LEVEL, curLv + 1),
    },
  };
  writeSaveData(next);
  return next;
}

export function buyConsumableItem(
  current: PlayerSaveData,
  id: ConsumableId,
): PlayerSaveData | null {
  const cost = CONSUMABLE_MAP[id]?.cost;
  if (typeof cost !== 'number' || current.goldRelics < cost) return null;
  const nextBalance = current.goldRelics - cost;
  const next: PlayerSaveData = {
    ...current,
    goldRelics: nextBalance,
    totalRelics: nextBalance,
    consumables: {
      ...current.consumables,
      [id]: (current.consumables[id] ?? 0) + 1,
    },
  };
  writeSaveData(next);
  return next;
}

export function consumeConsumableItem(
  current: PlayerSaveData,
  id: ConsumableId,
): PlayerSaveData {
  const qty = Math.max(0, (current.consumables[id] ?? 0) - 1);
  const next: PlayerSaveData = {
    ...current,
    consumables: {
      ...current.consumables,
      [id]: qty,
    },
  };
  writeSaveData(next);
  return next;
}
