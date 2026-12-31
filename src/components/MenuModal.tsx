import { useEffect, useRef } from 'react';
import { Keyboard, Magnet, RotateCcw, Shield, Smartphone, Upload, X, Zap } from 'lucide-react';
import { CHARACTERS, CharacterId, GameSettings, GraphicsQuality, KeybindPreset } from '../game/types';
import { MenuModalKey } from './TitleScreen';

export interface CustomModelInfo {
  fileName: string;
  status: 'loading' | 'loaded' | 'error';
  error?: string;
}

interface MenuModalProps {
  activeModal: Exclude<MenuModalKey, null>;
  settings: GameSettings;
  customModels?: Partial<Record<CharacterId, CustomModelInfo>>;
  onUploadModel?: (id: CharacterId, file: File) => void;
  onClearModel?: (id: CharacterId) => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onClose: () => void;
}

const MODAL_TITLES: Record<Exclude<MenuModalKey, null>, string> = {
  controls: 'CONTROLS',
  powerups: 'POWER-UPS',
  settings: 'SETTINGS',
};

export function MenuModal({
  activeModal,
  settings,
  customModels,
  onUploadModel,
  onClearModel,
  onUpdateSettings,
  onClose,
}: MenuModalProps) {
  const fileInputRefs = useRef<Partial<Record<CharacterId, HTMLInputElement | null>>>({});

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const cycleQuality = () => {
    const order: GraphicsQuality[] = ['ultra', 'high', 'balanced'];
    const next = order[(order.indexOf(settings.graphicsQuality) + 1) % order.length];
    onUpdateSettings({ graphicsQuality: next });
  };

  const toggleKeybinds = () => {
    const next: KeybindPreset =
      settings.keybindPreset === 'wasd_arrows' ? 'arrows_only' : 'wasd_arrows';
    onUpdateSettings({ keybindPreset: next });
  };

  const qualityLabel =
    settings.graphicsQuality === 'ultra'
      ? 'ULTRA'
      : settings.graphicsQuality === 'high'
      ? 'HIGH'
      : 'BALANCED';

  return (
    <div
      className="fixed inset-0 z-40 flex items-end sm:items-center justify-center p-4 sm:p-6"
      style={{ backgroundColor: 'rgba(11, 19, 16, 0.8)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <article
        role="dialog"
        aria-modal="true"
        aria-labelledby="modalTitle"
        className="animate-modal-enter w-full max-w-md max-h-[88vh] overflow-y-auto bg-surface-container border border-outline-variant rounded-2xl p-6 shadow-2xl flex flex-col gap-5"
      >
        <header className="flex items-center justify-between gap-3 shrink-0">
          <h2
            id="modalTitle"
            className="font-headline font-bold text-xl text-primary tracking-[0.1em]"
          >
            {MODAL_TITLES[activeModal]}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-surface-container-high text-on-surface border border-outline-variant hover:border-primary hover:text-primary cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        {activeModal === 'controls' && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3 bg-surface-container-low border border-outline-variant rounded-xl p-3.5">
              <div className="flex items-center gap-2.5">
                <Keyboard className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
                <span className="font-label font-semibold text-sm text-on-surface">
                  PC Keyboard
                </span>
              </div>
              <span className="font-mono text-xs text-on-surface-variant whitespace-nowrap">
                {settings.keybindPreset === 'wasd_arrows' ? 'WASD / ARROWS' : 'ARROWS'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 bg-surface-container-low border border-outline-variant rounded-xl p-3.5">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-5 h-5 text-secondary shrink-0" aria-hidden="true" />
                <span className="font-label font-semibold text-sm text-on-surface">
                  Mobile Swipe
                </span>
              </div>
              <span className="font-body text-xs sm:text-sm text-on-surface-variant whitespace-nowrap">
                Left / Right / Up / Down
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 bg-surface-container-low border border-outline-variant rounded-xl p-3.5">
              <span className="font-label font-semibold text-sm text-on-surface">
                Pause Run
              </span>
              <span className="font-mono text-xs text-on-surface-variant whitespace-nowrap">
                SPACE / ESC
              </span>
            </div>
          </div>
        )}

        {activeModal === 'powerups' && (
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-surface-container-low border border-outline-variant rounded-xl p-3.5 flex flex-col gap-1">
              <Magnet className="w-5 h-5 text-tertiary" aria-hidden="true" />
              <span className="font-label font-bold text-sm text-on-surface">Magnet</span>
              <span className="font-body text-xs text-on-surface-variant">Pulls nearby relics</span>
            </div>

            <div className="bg-surface-container-low border border-outline-variant rounded-xl p-3.5 flex flex-col gap-1">
              <Shield className="w-5 h-5 text-secondary" aria-hidden="true" />
              <span className="font-label font-bold text-sm text-on-surface">Shield</span>
              <span className="font-body text-xs text-on-surface-variant">Absorbs 1 obstacle</span>
            </div>

            <div className="bg-surface-container-low border border-outline-variant rounded-xl p-3.5 flex flex-col gap-1">
              <Zap className="w-5 h-5 text-primary fill-current" aria-hidden="true" />
              <span className="font-label font-bold text-sm text-on-surface">Dash</span>
              <span className="font-body text-xs text-on-surface-variant">Hyper-speed burst</span>
            </div>

            <div className="bg-surface-container-low border border-outline-variant rounded-xl p-3.5 flex flex-col gap-1">
              <span className="font-label font-extrabold text-base text-primary leading-5">2X</span>
              <span className="font-label font-bold text-sm text-on-surface">2x Multiplier</span>
              <span className="font-body text-xs text-on-surface-variant">Double relic score</span>
            </div>
          </div>
        )}

        {activeModal === 'settings' && (
          <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={cycleQuality}
              className="flex items-center justify-between gap-3 bg-surface-container-low border border-outline-variant hover:border-secondary rounded-xl p-3.5 cursor-pointer transition-colors"
            >
              <span className="font-label font-semibold text-sm text-on-surface">
                Graphics Quality
              </span>
              <span className="font-label font-semibold text-xs text-on-secondary-container bg-secondary-container px-3 py-1 rounded-full whitespace-nowrap">
                {qualityLabel}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleKeybinds}
              className="flex items-center justify-between gap-3 bg-surface-container-low border border-outline-variant hover:border-primary rounded-xl p-3.5 cursor-pointer transition-colors"
            >
              <span className="font-label font-semibold text-sm text-on-surface">
                Keybind Preset
              </span>
              <span className="font-mono font-semibold text-xs text-on-primary-container bg-primary-container px-3 py-1 rounded-full whitespace-nowrap">
                {settings.keybindPreset === 'wasd_arrows' ? 'WASD + ARROWS' : 'ARROWS ONLY'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onUpdateSettings({ hapticsEnabled: !settings.hapticsEnabled })}
              className="flex items-center justify-between gap-3 bg-surface-container-low border border-outline-variant hover:border-primary rounded-xl p-3.5 cursor-pointer transition-colors"
            >
              <span className="font-label font-semibold text-sm text-on-surface">
                Haptic Feedback
              </span>
              <span
                className={`font-label font-semibold text-xs px-3 py-1 rounded-full whitespace-nowrap ${
                  settings.hapticsEnabled
                    ? 'text-on-primary-container bg-primary-container'
                    : 'text-on-surface-variant bg-surface-container-high'
                }`}
              >
                {settings.hapticsEnabled ? 'ENABLED' : 'OFF'}
              </span>
            </button>

            <section className="mt-1 bg-surface-container-low border border-outline-variant rounded-xl p-3.5 flex flex-col gap-3">
              <div className="flex flex-col gap-0.5">
                <h3 className="font-label font-bold text-sm text-on-surface">
                  Custom 3D Models (.glb)
                </h3>
                <p className="font-body text-xs text-on-surface-variant leading-snug">
                  Load rigged glTF/GLB characters with Idle, Run, Jump, Slide, or Fall clips.
                </p>
              </div>

              <div className="flex flex-col gap-2">
                {CHARACTERS.map((char) => {
                  const info = customModels?.[char.id];
                  const isLoaded = info?.status === 'loaded';
                  const isError = info?.status === 'error';
                  const isLoading = info?.status === 'loading';
                  return (
                    <div
                      key={char.id}
                      className="flex items-center justify-between gap-2.5 bg-surface-container border border-outline-variant/80 rounded-lg px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-label font-bold text-xs tracking-[0.06em] text-on-surface">
                            {char.name}
                          </span>
                          <span className="font-body text-[11px] text-on-surface-variant truncate">
                            {char.role}
                          </span>
                        </div>
                        <p
                          className={`font-mono text-[11px] truncate ${
                            isError
                              ? 'text-error'
                              : isLoaded
                              ? 'text-secondary'
                              : 'text-on-surface-variant'
                          }`}
                        >
                          {isLoading
                            ? 'Loading model...'
                            : isError
                            ? info?.error || 'Invalid GLB file'
                            : isLoaded
                            ? info.fileName
                            : 'Default Rig'}
                        </p>
                      </div>

                      <input
                        ref={(el) => {
                          fileInputRefs.current[char.id] = el;
                        }}
                        type="file"
                        accept=".glb,.gltf"
                        className="hidden"
                        aria-label={`Upload custom GLB model for ${char.name}`}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file && onUploadModel) {
                            onUploadModel(char.id, file);
                          }
                          e.target.value = '';
                        }}
                      />

                      <div className="flex items-center gap-1.5 shrink-0">
                        {info && (
                          <button
                            type="button"
                            onClick={() => onClearModel?.(char.id)}
                            aria-label={`Reset ${char.name} model`}
                            title="Reset to default rig"
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-surface-container-high border border-outline-variant text-on-surface-variant hover:text-on-surface hover:border-primary cursor-pointer transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => fileInputRefs.current[char.id]?.click()}
                          className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg bg-surface-container-high border border-outline-variant hover:border-primary text-xs font-label font-semibold text-on-surface cursor-pointer transition-colors whitespace-nowrap"
                        >
                          <Upload className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                          <span>{isLoaded ? 'Replace' : 'Upload'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}
      </article>
    </div>
  );
}
