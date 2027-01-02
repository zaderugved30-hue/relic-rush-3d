import {
  CharacterLoadout,
  ConsumableId,
  GearId,
  OutfitId,
  TrailId,
} from './storeCatalog';

export type CharacterId = 'kael' | 'zara' | 'bram';

export type PowerUpType = 'magnet' | 'shield' | 'dash' | 'double';

export type GameScreen = 'menu' | 'playing' | 'paused' | 'gameover';

export type GraphicsQuality = 'ultra' | 'high' | 'balanced';

export type KeybindPreset = 'wasd_arrows' | 'arrows_only';

export interface CharacterConfig {
  id: CharacterId;
  name: string;
  role: string;
  shortRole: string;
  perkLabel: string;
  perkVariant: 'gold' | 'emerald';
  portraitUrl: string;
  description: string;
  magnetDurationBonus: number; // multiplier on base magnet duration (1.0 = normal, 1.25 = +25%)
  magnetRadiusBonus: number;   // multiplier on pull radius
  shieldDurationBonus: number; // additive seconds
  speedBonus: number;          // slight multiplier on score rate
  accentHex: number;
  outfitPrimaryHex: number;
  outfitSecondaryHex: number;
  skinHex: number;
}

export const TEMPLE_BACKDROP_URL =
  '/src/assets/images/temple_corridor_bg_1798690034050.jpg';

export const CHARACTERS: CharacterConfig[] = [
  {
    id: 'kael',
    name: 'KAEL',
    role: 'Explorer',
    shortRole: 'Explorer',
    perkLabel: 'Balanced',
    perkVariant: 'gold',
    portraitUrl: '/src/assets/images/char_kael_1798690035087.jpg',
    description: 'Versatile ruins runner built for crisp control and steady combos.',
    magnetDurationBonus: 1.0,
    magnetRadiusBonus: 1.0,
    shieldDurationBonus: 0,
    speedBonus: 1.05,
    accentHex: 0xE29E38,
    outfitPrimaryHex: 0x4E5B3C,
    outfitSecondaryHex: 0x2B2823,
    skinHex: 0xD2A07A,
  },
  {
    id: 'zara',
    name: 'ZARA',
    role: 'Shadow Runner',
    shortRole: 'Shadow',
    perkLabel: 'Magnet +25%',
    perkVariant: 'emerald',
    portraitUrl: '/src/assets/images/char_zara_1798690034728.jpg',
    description: 'Agile relic thief whose charm pulls gold from wider distances for longer.',
    magnetDurationBonus: 1.25,
    magnetRadiusBonus: 1.25,
    shieldDurationBonus: 0,
    speedBonus: 1.0,
    accentHex: 0x10B981,
    outfitPrimaryHex: 0x23302D,
    outfitSecondaryHex: 0x123C2F,
    skinHex: 0xC68C68,
  },
  {
    id: 'bram',
    name: 'BRAM',
    role: 'Relic Guardian',
    shortRole: 'Guardian',
    perkLabel: 'Shield +3s',
    perkVariant: 'emerald',
    portraitUrl: '/src/assets/images/char_bram_1798690035420.jpg',
    description: 'Sturdy protector etched with emerald wards that extend every Stone Shield.',
    magnetDurationBonus: 1.0,
    magnetRadiusBonus: 1.0,
    shieldDurationBonus: 3,
    speedBonus: 1.0,
    accentHex: 0xF5B82E,
    outfitPrimaryHex: 0x3D5239,
    outfitSecondaryHex: 0x7A5E35,
    skinHex: 0xD7AA88,
  },
];

export const CHARACTER_MAP: Record<CharacterId, CharacterConfig> = {
  kael: CHARACTERS[0],
  zara: CHARACTERS[1],
  bram: CHARACTERS[2],
};

export interface PowerUpMeta {
  type: PowerUpType;
  label: string;
  shortDesc: string;
  baseDuration: number;
  colorClass: string;
  strokeClass: string;
  hex: number;
}

export const POWER_UP_META: Record<PowerUpType, PowerUpMeta> = {
  magnet: {
    type: 'magnet',
    label: 'Magnet',
    shortDesc: 'Pulls nearby relics',
    baseDuration: 8,
    colorClass: 'text-tertiary',
    strokeClass: 'stroke-tertiary',
    hex: 0x2CB8E6,
  },
  shield: {
    type: 'shield',
    label: 'Shield',
    shortDesc: 'Absorbs 1 obstacle',
    baseDuration: 10,
    colorClass: 'text-secondary',
    strokeClass: 'stroke-secondary',
    hex: 0x10B981,
  },
  dash: {
    type: 'dash',
    label: 'Dash',
    shortDesc: 'Hyper-speed burst',
    baseDuration: 5,
    colorClass: 'text-primary',
    strokeClass: 'stroke-primary',
    hex: 0xF5B82E,
  },
  double: {
    type: 'double',
    label: '2x Multiplier',
    shortDesc: 'Double relic score',
    baseDuration: 12,
    colorClass: 'text-on-primary-container',
    strokeClass: 'stroke-primary',
    hex: 0xFFD96A,
  },
};

export interface ActivePowerUpState {
  type: PowerUpType;
  remaining: number;
  duration: number;
}

export interface HudSnapshot {
  score: number;
  distance: number;
  relics: number;
  speedMultiplier: number;
  highRiskActive: boolean;
  highRiskRelics: number;
  activePowerUps: ActivePowerUpState[];
  toast: { id: number; text: string; tone: 'gold' | 'emerald' | 'blue' } | null;
}

export interface RunSummary {
  score: number;
  distance: number;
  relics: number;
  topSpeed: number;
  highRiskRelics: number;
  isNewBest: boolean;
  previousBest: number;
  characterId: CharacterId;
}

export interface GameSettings {
  soundEnabled: boolean;
  graphicsQuality: GraphicsQuality;
  keybindPreset: KeybindPreset;
  hapticsEnabled: boolean;
}

export interface PlayerSaveData {
  highScore: number;
  totalRelics: number;
  goldRelics: number;
  selectedCharacter: CharacterId;
  settings: GameSettings;
  ownedOutfits: OutfitId[];
  ownedGear: GearId[];
  ownedTrails: TrailId[];
  equippedLoadout: Record<CharacterId, CharacterLoadout>;
  powerUpLevels: Record<PowerUpType, number>;
  consumables: Record<ConsumableId, number>;
}
