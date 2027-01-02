import { CharacterId, PowerUpType } from './types';

export type OutfitId =
  | 'classic'
  | 'obsidian_shadow'
  | 'royal_gold'
  | 'moss_warden'
  | 'molten_torch';

export type GearId =
  | 'none'
  | 'satchel_compass'
  | 'sun_relic'
  | 'spirit_scarf'
  | 'guardian_pauldrons'
  | 'torch_pack';

export type TrailId = 'dust' | 'gold_sparks' | 'emerald_mist' | 'inferno_embers';

export type ConsumableId = 'start_shield' | 'head_start_dash' | 'revive_ankh';

export interface CharacterLoadout {
  outfitId: OutfitId;
  gearId: GearId;
  trailId: TrailId;
}

export interface OutfitDef {
  id: OutfitId;
  name: string;
  description: string;
  cost: number;
  swatchPrimary: string;
  swatchAccent: string;
  primaryHex: number;
  accentHex: number;
  emissiveHex: number;
  emissiveIntensity: number;
  metalness: number;
  roughness: number;
  bumpKind: 'fabric' | 'armor';
  pulseEmber?: boolean;
}

export interface GearDef {
  id: GearId;
  name: string;
  description: string;
  cost: number;
  accentColor: string;
}

export interface TrailDef {
  id: TrailId;
  name: string;
  description: string;
  cost: number;
  swatchHex: string;
  particleHex: number;
  secondaryHex: number;
  scale: number;
  riseSpeed: number;
  emitInterval: number;
}

export interface ConsumableDef {
  id: ConsumableId;
  name: string;
  description: string;
  cost: number;
  accentColor: string;
}

export const OUTFITS: readonly OutfitDef[] = [
  {
    id: 'classic',
    name: 'Classic Explorer',
    description: 'Signature weathered temple gear.',
    cost: 0,
    swatchPrimary: '#C8A56E',
    swatchAccent: '#10B981',
    primaryHex: 0xdab882,
    accentHex: 0x10b981,
    emissiveHex: 0x000000,
    emissiveIntensity: 0,
    metalness: 0.12,
    roughness: 0.65,
    bumpKind: 'fabric',
  },
  {
    id: 'obsidian_shadow',
    name: 'Obsidian Shadow',
    description: 'Matte dark slate armor with glowing emerald trim.',
    cost: 500,
    swatchPrimary: '#1A2224',
    swatchAccent: '#10B981',
    primaryHex: 0x1b2326,
    accentHex: 0x10b981,
    emissiveHex: 0x059669,
    emissiveIntensity: 0.22,
    metalness: 0.62,
    roughness: 0.42,
    bumpKind: 'armor',
  },
  {
    id: 'royal_gold',
    name: 'Royal Relic Gold',
    description: 'Brushed antique gold plates with dark leather accents.',
    cost: 1200,
    swatchPrimary: '#D9A438',
    swatchAccent: '#3B2818',
    primaryHex: 0xdcb043,
    accentHex: 0x4b311b,
    emissiveHex: 0x6b470c,
    emissiveIntensity: 0.18,
    metalness: 0.88,
    roughness: 0.26,
    bumpKind: 'armor',
  },
  {
    id: 'moss_warden',
    name: 'Moss Temple Warden',
    description: 'Weathered jungle bronze and mossy green tactical weave.',
    cost: 1600,
    swatchPrimary: '#3F6349',
    swatchAccent: '#9E7840',
    primaryHex: 0x466d4d,
    accentHex: 0xb08749,
    emissiveHex: 0x14331d,
    emissiveIntensity: 0.16,
    metalness: 0.44,
    roughness: 0.58,
    bumpKind: 'fabric',
  },
  {
    id: 'molten_torch',
    name: 'Molten Torchbearer',
    description: 'Volcanic charcoal armor with pulsing amber embers.',
    cost: 2500,
    swatchPrimary: '#24201E',
    swatchAccent: '#FF7A1A',
    primaryHex: 0x262120,
    accentHex: 0xff8224,
    emissiveHex: 0xff6200,
    emissiveIntensity: 0.55,
    metalness: 0.72,
    roughness: 0.36,
    bumpKind: 'armor',
    pulseEmber: true,
  },
] as const;

export const GEAR_ITEMS: readonly GearDef[] = [
  {
    id: 'none',
    name: 'None',
    description: 'Travel light with default hero silhouette.',
    cost: 0,
    accentColor: '#A4ADA8',
  },
  {
    id: 'satchel_compass',
    name: 'Explorer Satchel & Compass',
    description: 'Leather field satchel with brass compass medallion.',
    cost: 350,
    accentColor: '#D9A438',
  },
  {
    id: 'sun_relic',
    name: 'Glowing Sun Relic',
    description: 'Rotating golden sun astrolabe floating on your back.',
    cost: 750,
    accentColor: '#F5B82E',
  },
  {
    id: 'spirit_scarf',
    name: 'Spirit Scarf',
    description: 'Flowing emerald cloth ribbons trailing behind you.',
    cost: 1100,
    accentColor: '#10B981',
  },
  {
    id: 'guardian_pauldrons',
    name: 'Guardian Shoulder Pauldrons',
    description: 'Ornate bronze armor plates with gold trim.',
    cost: 1500,
    accentColor: '#C89238',
  },
  {
    id: 'torch_pack',
    name: 'Ancient Torch Pack',
    description: 'Twin flickering amber torches mounted to the back.',
    cost: 1800,
    accentColor: '#FF8A2B',
  },
] as const;

export const TRAIL_ITEMS: readonly TrailDef[] = [
  {
    id: 'dust',
    name: 'Default Dust',
    description: 'Subtle temple stone footsteps.',
    cost: 0,
    swatchHex: '#A89F86',
    particleHex: 0xa89f86,
    secondaryHex: 0x7c745e,
    scale: 0.38,
    riseSpeed: 0.45,
    emitInterval: 0.14,
  },
  {
    id: 'gold_sparks',
    name: 'Gold Relic Sparks',
    description: 'Glittering golden sparks left in your wake.',
    cost: 400,
    swatchHex: '#F5B82E',
    particleHex: 0xf5b82e,
    secondaryHex: 0xffdf7a,
    scale: 0.44,
    riseSpeed: 0.9,
    emitInterval: 0.085,
  },
  {
    id: 'emerald_mist',
    name: 'Emerald Spirit Mist',
    description: 'Shifting jungle spirit wisps.',
    cost: 900,
    swatchHex: '#10B981',
    particleHex: 0x10b981,
    secondaryHex: 0x6ffbbe,
    scale: 0.56,
    riseSpeed: 0.75,
    emitInterval: 0.08,
  },
  {
    id: 'inferno_embers',
    name: 'Inferno Embers',
    description: 'Blazing volcanic embers on every stride.',
    cost: 1400,
    swatchHex: '#FF6A1A',
    particleHex: 0xff6a1a,
    secondaryHex: 0xffc145,
    scale: 0.5,
    riseSpeed: 1.35,
    emitInterval: 0.065,
  },
] as const;

export const CONSUMABLES: readonly ConsumableDef[] = [
  {
    id: 'start_shield',
    name: 'Start with Shield',
    description: 'Begin your next run wrapped in a Stone Shield.',
    cost: 200,
    accentColor: '#10B981',
  },
  {
    id: 'head_start_dash',
    name: 'Head Start Dash',
    description: 'Blast off at the start with a Temple Dash burst.',
    cost: 300,
    accentColor: '#F5B82E',
  },
  {
    id: 'revive_ankh',
    name: 'Revive Ankh',
    description: 'Triggers a 5s prompt on crash to revive and keep running.',
    cost: 400,
    accentColor: '#2CB8E6',
  },
] as const;

export const POWER_UP_UPGRADE_COSTS: readonly number[] = [250, 500, 900, 1500];
export const MAX_POWER_UP_LEVEL = 5;

export const OUTFIT_MAP: Record<OutfitId, OutfitDef> = Object.fromEntries(
  OUTFITS.map((o) => [o.id, o]),
) as Record<OutfitId, OutfitDef>;

export const GEAR_MAP: Record<GearId, GearDef> = Object.fromEntries(
  GEAR_ITEMS.map((g) => [g.id, g]),
) as Record<GearId, GearDef>;

export const TRAIL_MAP: Record<TrailId, TrailDef> = Object.fromEntries(
  TRAIL_ITEMS.map((t) => [t.id, t]),
) as Record<TrailId, TrailDef>;

export const CONSUMABLE_MAP: Record<ConsumableId, ConsumableDef> = Object.fromEntries(
  CONSUMABLES.map((c) => [c.id, c]),
) as Record<ConsumableId, ConsumableDef>;

export const DEFAULT_LOADOUT: CharacterLoadout = {
  outfitId: 'classic',
  gearId: 'none',
  trailId: 'dust',
};

export function createDefaultLoadouts(): Record<CharacterId, CharacterLoadout> {
  return {
    kael: { ...DEFAULT_LOADOUT },
    zara: { ...DEFAULT_LOADOUT },
    bram: { ...DEFAULT_LOADOUT },
  };
}

export function createDefaultPowerUpLevels(): Record<PowerUpType, number> {
  return { magnet: 1, shield: 1, dash: 1, double: 1 };
}

export function createDefaultConsumables(): Record<ConsumableId, number> {
  return { start_shield: 0, head_start_dash: 0, revive_ankh: 0 };
}

/**
 * Each upgrade level above Level 1 adds +2 seconds of superpower duration.
 */
export function getPowerUpLevelBonusSec(level: number): number {
  const clamped = Math.max(1, Math.min(MAX_POWER_UP_LEVEL, Math.floor(level || 1)));
  return (clamped - 1) * 2;
}

/**
 * Cost to upgrade from `level` to `level + 1` (null when already Level 5 max).
 */
export function getNextUpgradeCost(level: number): number | null {
  const clamped = Math.max(1, Math.min(MAX_POWER_UP_LEVEL, Math.floor(level || 1)));
  if (clamped >= MAX_POWER_UP_LEVEL) return null;
  return POWER_UP_UPGRADE_COSTS[clamped - 1];
}

export function checkAffordability(balance: number, cost: number): { ok: boolean; shortfall: number } {
  const safeBalance = Math.max(0, Math.floor(balance));
  const safeCost = Math.max(0, Math.floor(cost));
  return {
    ok: safeBalance >= safeCost,
    shortfall: Math.max(0, safeCost - safeBalance),
  };
}
