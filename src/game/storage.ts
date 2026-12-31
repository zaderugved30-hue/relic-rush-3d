import { CharacterId, GameSettings, PlayerSaveData } from './types';

const STORAGE_KEY = 'relic_rush_save_v1';

const DEFAULT_SAVE: PlayerSaveData = {
  highScore: 0,
  totalRelics: 0,
  selectedCharacter: 'kael',
  settings: {
    soundEnabled: true,
    graphicsQuality: 'ultra',
    keybindPreset: 'wasd_arrows',
    hapticsEnabled: true,
  },
};

export function loadSaveData(): PlayerSaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE, settings: { ...DEFAULT_SAVE.settings } };
    const parsed = JSON.parse(raw) as Partial<PlayerSaveData>;
    const validChar: CharacterId =
      parsed.selectedCharacter === 'kael' ||
      parsed.selectedCharacter === 'zara' ||
      parsed.selectedCharacter === 'bram'
        ? parsed.selectedCharacter
        : 'kael';

    return {
      highScore: typeof parsed.highScore === 'number' && Number.isFinite(parsed.highScore)
        ? Math.max(0, Math.floor(parsed.highScore))
        : 0,
      totalRelics: typeof parsed.totalRelics === 'number' && Number.isFinite(parsed.totalRelics)
        ? Math.max(0, Math.floor(parsed.totalRelics))
        : 0,
      selectedCharacter: validChar,
      settings: {
        soundEnabled: parsed.settings?.soundEnabled ?? DEFAULT_SAVE.settings.soundEnabled,
        graphicsQuality:
          parsed.settings?.graphicsQuality === 'ultra' ||
          parsed.settings?.graphicsQuality === 'high' ||
          parsed.settings?.graphicsQuality === 'balanced'
            ? parsed.settings.graphicsQuality
            : DEFAULT_SAVE.settings.graphicsQuality,
        keybindPreset:
          parsed.settings?.keybindPreset === 'wasd_arrows' ||
          parsed.settings?.keybindPreset === 'arrows_only'
            ? parsed.settings.keybindPreset
            : DEFAULT_SAVE.settings.keybindPreset,
        hapticsEnabled: parsed.settings?.hapticsEnabled ?? DEFAULT_SAVE.settings.hapticsEnabled,
      },
    };
  } catch {
    return { ...DEFAULT_SAVE, settings: { ...DEFAULT_SAVE.settings } };
  }
}

export function writeSaveData(data: PlayerSaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function updateSettingsSave(current: PlayerSaveData, patch: Partial<GameSettings>): PlayerSaveData {
  const next: PlayerSaveData = {
    ...current,
    settings: { ...current.settings, ...patch },
  };
  writeSaveData(next);
  return next;
}
