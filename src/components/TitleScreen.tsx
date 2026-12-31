import { useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Coins,
  Keyboard,
  Play,
  Settings,
  Smartphone,
  Trophy,
  Upload,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { ModelLoadStatus } from '../game/characterRig';
import { CHARACTERS, CharacterConfig, CharacterId } from '../game/types';

export type MenuModalKey = 'controls' | 'powerups' | 'settings' | null;

interface TitleScreenProps {
  highScore: number;
  totalRelics: number;
  selectedCharacter: CharacterId;
  soundEnabled: boolean;
  modelStatus?: ModelLoadStatus;
  customModelName?: string;
  onUploadModel?: (id: CharacterId, file: File) => void;
  onSelectCharacter: (id: CharacterId) => void;
  onToggleSound: () => void;
  onOpenModal: (key: Exclude<MenuModalKey, null>) => void;
  onPlay: () => void;
}

function CharacterAvatar({
  character,
  className,
}: {
  character: CharacterConfig;
  className?: string;
}) {
  return (
    <img
      src={character.portraitUrl}
      alt={character.name}
      referrerPolicy="no-referrer"
      className={className}
    />
  );
}

export function TitleScreen({
  highScore,
  totalRelics,
  selectedCharacter,
  soundEnabled,
  modelStatus = 'ready',
  customModelName,
  onUploadModel,
  onSelectCharacter,
  onToggleSound,
  onOpenModal,
  onPlay,
}: TitleScreenProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeIndex = Math.max(
    0,
    CHARACTERS.findIndex((c) => c.id === selectedCharacter),
  );
  const activeChar = CHARACTERS[activeIndex];

  const handleCycle = (delta: number) => {
    const nextIdx = (activeIndex + delta + CHARACTERS.length) % CHARACTERS.length;
    onSelectCharacter(CHARACTERS[nextIdx].id);
  };

  return (
    <div className="relative h-full w-full overflow-hidden flex flex-col justify-between bg-transparent pointer-events-none">
      {/* Subtle top/bottom contrast vignettes leaving the live 3D temple & rotating hero crystal clear */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-surface/95 via-surface/65 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-surface/94 via-surface/65 to-transparent" />

      {/* Top Bar */}
      <header className="relative z-20 w-full max-w-6xl mx-auto flex items-center justify-between gap-3 px-4 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] sm:pt-6 pb-2 pointer-events-auto">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          {/* High Score Badge */}
          <div
            role="status"
            aria-label={`High Score ${highScore.toLocaleString()}`}
            className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-full border border-outline-variant text-on-surface shadow-lg whitespace-nowrap shrink-0"
            style={{ backgroundColor: 'rgba(22, 36, 30, 0.88)' }}
          >
            <Trophy className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-primary shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline font-label text-xs text-on-surface-variant tracking-wider">
              HIGH SCORE
            </span>
            <span className="font-label text-xs sm:text-sm font-bold tabular-nums text-on-surface">
              {highScore.toLocaleString()}
            </span>
          </div>

          {/* Total Gold Relics Counter */}
          <div
            role="status"
            aria-label={`Gold Relics ${totalRelics.toLocaleString()}`}
            className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-full border border-outline-variant text-on-surface shadow-lg whitespace-nowrap shrink-0"
            style={{ backgroundColor: 'rgba(22, 36, 30, 0.88)' }}
          >
            <Coins className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-primary shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline font-label text-xs text-on-surface-variant tracking-wider">
              RELICS
            </span>
            <span className="font-label text-xs sm:text-sm font-bold tabular-nums text-primary">
              {totalRelics.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
            aria-pressed={soundEnabled}
            className="inline-flex items-center justify-center w-11 h-11 rounded-full text-on-surface border border-outline-variant hover:border-primary hover:text-primary active:scale-95 transition-transform duration-100 ease-out cursor-pointer shadow-lg"
            style={{ backgroundColor: 'rgba(22, 36, 30, 0.88)' }}
          >
            {soundEnabled ? (
              <Volume2 className="w-5 h-5" aria-hidden="true" />
            ) : (
              <VolumeX className="w-5 h-5 text-on-surface-variant" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onOpenModal('settings')}
            aria-label="Settings"
            className="inline-flex items-center justify-center w-11 h-11 rounded-full text-on-surface border border-outline-variant hover:border-primary hover:text-primary active:scale-95 transition-transform duration-100 ease-out cursor-pointer shadow-lg"
            style={{ backgroundColor: 'rgba(22, 36, 30, 0.88)' }}
          >
            <Settings className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Main Showcase Stage — center stays transparent to frame the live rotating 3D explorer */}
      <main className="relative z-10 flex-1 w-full max-w-4xl mx-auto flex flex-col items-center justify-between px-4 sm:px-6 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-6 pt-1 sm:pt-2 gap-2.5 sm:gap-4 min-h-0">
        {/* Game Title */}
        <div className="text-center flex flex-col items-center shrink-0">
          <h1 className="font-display font-extrabold text-[34px] leading-[38px] sm:text-[50px] sm:leading-[54px] tracking-[0.14em] text-primary drop-shadow-lg text-balance">
            RELIC RUSH
          </h1>
        </div>

        {/* Live 3D Character Podium Framing Overlay (Prev / Next Arrows + subtle nameplate) */}
        <section
          aria-label="Character Showcase"
          className="relative w-full max-w-xl flex-1 min-h-0 flex flex-col items-center justify-end"
        >
          <div className="w-full flex-1 flex items-center justify-between min-h-0">
            <button
              type="button"
              onClick={() => handleCycle(-1)}
              aria-label="Previous character"
              className="pointer-events-auto z-20 inline-flex items-center justify-center w-11 h-11 sm:w-12 sm:h-12 rounded-full text-on-surface border border-outline-variant hover:border-primary hover:text-primary active:scale-95 transition-transform duration-100 ease-out cursor-pointer shadow-lg shrink-0"
              style={{ backgroundColor: 'rgba(22, 36, 30, 0.84)' }}
            >
              <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
            </button>

            {/* Open viewport window showing the live rotating rigged 3D character */}
            <div className="flex-1 h-full flex flex-col items-center justify-center px-3" aria-live="polite">
              {modelStatus === 'loading' && (
                <div
                  className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full border border-outline-variant/80 text-xs font-label font-semibold text-on-surface shadow-lg"
                  style={{ backgroundColor: 'rgba(18, 26, 21, 0.88)' }}
                >
                  <span
                    className="w-4 h-4 rounded-full border-2 border-primary/30 border-t-primary animate-spin shrink-0"
                    aria-hidden="true"
                  />
                  <span>Loading 3D model…</span>
                </div>
              )}
              {modelStatus === 'error' && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="pointer-events-auto inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container border-2 border-primary text-primary font-label font-bold text-sm hover:brightness-110 active:scale-95 transition-transform cursor-pointer shadow-xl"
                >
                  <Upload className="w-4 h-4" aria-hidden="true" />
                  <span>Upload .glb Model</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => handleCycle(1)}
              aria-label="Next character"
              className="pointer-events-auto z-20 inline-flex items-center justify-center w-11 h-11 sm:w-12 sm:h-12 rounded-full text-on-surface border border-outline-variant hover:border-primary hover:text-primary active:scale-95 transition-transform duration-100 ease-out cursor-pointer shadow-lg shrink-0"
              style={{ backgroundColor: 'rgba(22, 36, 30, 0.84)' }}
            >
              <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
            </button>
          </div>

          {/* Crisp active hero caption underneath podium */}
          <div className="mb-1 flex flex-col items-center gap-1.5">
            <div
              className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full border border-outline-variant/80 shadow-md"
              style={{ backgroundColor: 'rgba(22, 36, 30, 0.86)' }}
            >
              <span className="font-headline font-bold text-xs sm:text-sm tracking-[0.14em] text-primary">
                {activeChar.name}
              </span>
              <span className="text-outline-variant text-xs">•</span>
              <span className="font-label text-[11px] sm:text-xs text-on-surface-variant">
                {activeChar.role}
              </span>
              <span className="text-outline-variant text-xs hidden sm:inline">•</span>
              <span
                className={`hidden sm:inline font-label font-semibold text-xs ${
                  activeChar.perkVariant === 'gold' ? 'text-primary' : 'text-secondary'
                }`}
              >
                {activeChar.perkLabel}
              </span>
            </div>

            {/* Easy 1-click .glb uploader directly on Main Menu */}
            {onUploadModel && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".glb,.gltf"
                  className="hidden"
                  aria-label={`Change 3D model for ${activeChar.name}`}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      onUploadModel(activeChar.id, file);
                    }
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-outline-variant/80 hover:border-primary text-[11px] font-label font-semibold text-on-surface-variant hover:text-primary active:scale-95 transition-colors cursor-pointer shadow-sm"
                  style={{ backgroundColor: 'rgba(18, 26, 21, 0.86)' }}
                >
                  <Upload className="w-3 h-3 text-primary" aria-hidden="true" />
                  <span>
                    {customModelName ? `Model: ${customModelName}` : 'Change 3D Model (.glb)'}
                  </span>
                </button>
              </>
            )}
          </div>
        </section>

        {/* 3-Character Selector Dock */}
        <section
          aria-label="Select Explorer"
          className="pointer-events-auto w-full max-w-2xl grid grid-cols-3 gap-2 sm:gap-4 items-stretch shrink-0"
        >
          {CHARACTERS.map((char) => {
            const isSelected = char.id === selectedCharacter;
            return (
              <button
                key={char.id}
                type="button"
                onClick={() => onSelectCharacter(char.id)}
                className={`h-full rounded-xl p-2 sm:p-3 flex flex-col sm:flex-row items-center gap-1.5 sm:gap-3 cursor-pointer transition-transform duration-200 ease-out active:scale-[0.98] text-center sm:text-left ${
                  isSelected
                    ? 'border-2 border-primary ring-2 ring-primary/30 shadow-lg shadow-primary/20'
                    : 'border border-outline-variant hover:border-outline'
                }`}
                style={{
                  backgroundColor: isSelected
                    ? 'rgba(22, 36, 30, 0.94)'
                    : 'rgba(22, 36, 30, 0.84)',
                }}
              >
                <div
                  className={`w-12 h-12 sm:w-16 sm:h-16 shrink-0 rounded-lg overflow-hidden bg-surface-container-lowest border ${
                    isSelected ? 'border-primary/60' : 'border-outline-variant'
                  }`}
                >
                  <CharacterAvatar
                    character={char}
                    className="w-full h-full object-cover object-top"
                  />
                </div>
                <div className="flex flex-col items-center sm:items-start gap-0.5 sm:gap-1 min-w-0">
                  <span
                    className={`font-headline font-bold text-sm sm:text-base tracking-wider whitespace-nowrap ${
                      isSelected ? 'text-primary' : 'text-on-surface'
                    }`}
                  >
                    {char.name}
                  </span>
                  <span className="font-label text-[11px] sm:text-xs text-on-surface-variant whitespace-nowrap">
                    <span className="sm:hidden">{char.shortRole}</span>
                    <span className="hidden sm:inline">{char.role}</span>
                  </span>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full font-label font-semibold text-[10px] sm:text-xs tabular-nums whitespace-nowrap ${
                      char.perkVariant === 'gold'
                        ? 'bg-primary-container text-on-primary-container'
                        : 'bg-secondary-container text-on-secondary-container'
                    }`}
                  >
                    {char.perkLabel}
                  </span>
                </div>
              </button>
            );
          })}
        </section>

        {/* Primary CTA + Mini-Strip */}
        <footer className="pointer-events-auto w-full max-w-md flex flex-col items-center gap-2.5 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={onPlay}
            className="w-full py-3.5 sm:py-4 px-6 rounded-xl bg-primary text-on-primary font-headline font-bold text-2xl sm:text-[28px] leading-tight tracking-[0.12em] border-b-4 border-primary-container play-bevel hover:brightness-110 active:translate-y-0.5 active:border-b-2 transition-transform duration-100 ease-out cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap min-h-[54px]"
          >
            <Play className="w-6 h-6 sm:w-7 sm:h-7 fill-current" aria-hidden="true" />
            <span>PLAY</span>
          </button>

          <div className="w-full sm:w-auto flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onOpenModal('controls')}
              className="flex-1 sm:flex-initial min-h-[44px] inline-flex items-center justify-center gap-1.5 sm:gap-2 px-4 py-2 rounded-full text-on-surface border border-outline-variant hover:border-secondary active:scale-95 transition-transform duration-100 ease-out cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: 'rgba(22, 36, 30, 0.88)' }}
            >
              <Keyboard className="w-4 h-4 text-secondary hidden sm:inline" aria-hidden="true" />
              <Smartphone className="w-4 h-4 text-on-surface-variant" aria-hidden="true" />
              <span className="font-label font-semibold text-xs tracking-wider">CONTROLS</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenModal('powerups')}
              className="flex-1 sm:flex-initial min-h-[44px] inline-flex items-center justify-center gap-1.5 sm:gap-2 px-4 py-2 rounded-full text-on-surface border border-outline-variant hover:border-primary active:scale-95 transition-transform duration-100 ease-out cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: 'rgba(22, 36, 30, 0.88)' }}
            >
              <Zap className="w-4 h-4 text-primary fill-current" aria-hidden="true" />
              <span className="font-label font-semibold text-xs tracking-wider">POWER-UPS</span>
            </button>
          </div>
        </footer>
      </main>
    </div>
  );
}
