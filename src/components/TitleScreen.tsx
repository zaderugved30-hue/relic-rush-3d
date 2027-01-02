import {
  ChevronLeft,
  ChevronRight,
  Coins,
  Keyboard,
  Play,
  Settings,
  ShoppingBag,
  Smartphone,
  Trophy,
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
  storeOpen?: boolean;
  onSelectCharacter: (id: CharacterId) => void;
  onToggleSound: () => void;
  onOpenModal: (key: Exclude<MenuModalKey, null>) => void;
  onOpenStore: () => void;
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
  storeOpen = false,
  onSelectCharacter,
  onToggleSound,
  onOpenModal,
  onOpenStore,
  onPlay,
}: TitleScreenProps) {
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
    <div className="fixed inset-0 z-50 flex flex-col justify-between h-[100dvh] app-dvh w-full overflow-hidden bg-transparent pointer-events-none menu-safe-pad">
      {/* Subtle top/bottom contrast vignettes leaving the live 3D temple & rotating hero crystal clear */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-32 sm:h-40 bg-gradient-to-b from-surface/95 via-surface/60 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-52 sm:h-64 bg-gradient-to-t from-surface/94 via-surface/65 to-transparent" />

      {/* TOP SECTION (shrink-0): Compact Top Bar + Title */}
      <div
        className={`relative z-20 shrink-0 w-full max-w-6xl mx-auto flex flex-col items-center gap-1 sm:gap-2 transition-all duration-200 ${
          storeOpen ? 'lg:pr-[416px]' : ''
        }`}
      >
        <header
          className={`w-full flex items-center justify-between gap-2 sm:gap-3 px-1 sm:px-3 pointer-events-auto transition-opacity duration-200 ${
            storeOpen ? 'lg:opacity-0 lg:pointer-events-none' : ''
          }`}
        >
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
            {/* High Score Badge */}
            <div
              role="status"
              aria-label={`High Score ${highScore.toLocaleString()}`}
              className="inline-flex items-center gap-1 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-full border border-outline-variant text-on-surface shadow-lg whitespace-nowrap shrink-0"
              style={{ backgroundColor: 'rgba(22, 36, 30, 0.88)' }}
            >
              <Trophy className="w-3.5 h-3.5 sm:w-[18px] sm:h-[18px] text-primary shrink-0" aria-hidden="true" />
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
              className="inline-flex items-center gap-1 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-full border border-outline-variant text-on-surface shadow-lg whitespace-nowrap shrink-0"
              style={{ backgroundColor: 'rgba(22, 36, 30, 0.88)' }}
            >
              <Coins className="w-3.5 h-3.5 sm:w-[18px] sm:h-[18px] text-primary shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline font-label text-xs text-on-surface-variant tracking-wider">
                RELICS
              </span>
              <span className="font-label text-xs sm:text-sm font-bold tabular-nums text-primary">
                {totalRelics.toLocaleString()}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenStore}
              aria-label="Relic Store"
              title="Relic Store"
              className="inline-flex items-center justify-center gap-1 h-9 sm:h-10 px-2.5 sm:px-3.5 rounded-full text-primary border border-primary/70 hover:bg-primary hover:text-on-primary active:scale-95 transition-colors duration-150 cursor-pointer shadow-lg shadow-primary/15 whitespace-nowrap"
              style={{ backgroundColor: 'rgba(22, 36, 30, 0.92)' }}
            >
              <ShoppingBag className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
              <span className="font-label font-bold text-[10px] sm:text-xs tracking-wider">
                STORE
              </span>
            </button>

            <button
              type="button"
              onClick={() => onOpenModal('controls')}
              aria-label="Controls"
              title="Controls"
              className="inline-flex items-center justify-center gap-1.5 w-8 h-9 sm:w-auto sm:h-10 sm:px-3.5 rounded-full text-on-surface border border-outline-variant hover:border-secondary hover:text-secondary active:scale-95 transition-transform duration-100 ease-out cursor-pointer shadow-lg"
              style={{ backgroundColor: 'rgba(22, 36, 30, 0.88)' }}
            >
              <Keyboard className="w-4 h-4 text-secondary hidden sm:inline" aria-hidden="true" />
              <Smartphone className="w-3.5 h-3.5 text-secondary sm:hidden" aria-hidden="true" />
              <span className="hidden md:inline font-label font-semibold text-xs tracking-wider">
                CONTROLS
              </span>
            </button>

            <button
              type="button"
              onClick={() => onOpenModal('powerups')}
              aria-label="Power-Ups"
              title="Power-Ups"
              className="inline-flex items-center justify-center gap-1.5 w-8 h-9 sm:w-auto sm:h-10 sm:px-3.5 rounded-full text-on-surface border border-outline-variant hover:border-primary hover:text-primary active:scale-95 transition-transform duration-100 ease-out cursor-pointer shadow-lg"
              style={{ backgroundColor: 'rgba(22, 36, 30, 0.88)' }}
            >
              <Zap className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-primary fill-current" aria-hidden="true" />
              <span className="hidden md:inline font-label font-semibold text-xs tracking-wider">
                POWER-UPS
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleSound}
              aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
              aria-pressed={soundEnabled}
              className="inline-flex items-center justify-center w-8 h-9 sm:w-10 sm:h-10 rounded-full text-on-surface border border-outline-variant hover:border-primary hover:text-primary active:scale-95 transition-transform duration-100 ease-out cursor-pointer shadow-lg"
              style={{ backgroundColor: 'rgba(22, 36, 30, 0.88)' }}
            >
              {soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5 sm:w-5 sm:h-5" aria-hidden="true" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 sm:w-5 sm:h-5 text-on-surface-variant" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onOpenModal('settings')}
              aria-label="Settings"
              className="inline-flex items-center justify-center w-8 h-9 sm:w-10 sm:h-10 rounded-full text-on-surface border border-outline-variant hover:border-primary hover:text-primary active:scale-95 transition-transform duration-100 ease-out cursor-pointer shadow-lg"
              style={{ backgroundColor: 'rgba(22, 36, 30, 0.88)' }}
            >
              <Settings className="w-3.5 h-3.5 sm:w-5 sm:h-5" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Game Title */}
        <h1 className="menu-title font-display font-extrabold text-3xl leading-[34px] sm:text-5xl sm:leading-[54px] tracking-[0.14em] text-primary drop-shadow-lg text-center">
          RELIC RUSH
        </h1>
      </div>

      {/* MAIN BODY (flex-1 min-h-0): Hidden softly when Relic Store is open so 3D try-on podium stays unobstructed */}
      <main
        className={`menu-body relative z-10 flex-1 min-h-0 w-full max-w-5xl mx-auto px-1 sm:px-4 pt-1 sm:pt-2 sm:gap-3 transition-opacity duration-200 ${
          storeOpen ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        {/* Live 3D Character Podium Showcase (shrinks cleanly on shorter screens) */}
        <section
          aria-label="Character Showcase"
          className="menu-stage-col relative max-w-xl"
        >
          <div className="menu-stage-arrows w-full flex-1 flex items-center justify-between min-h-0">
            <button
              type="button"
              onClick={() => handleCycle(-1)}
              aria-label="Previous character"
              className="menu-arrow-btn pointer-events-auto z-20 inline-flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-full text-on-surface border border-outline-variant hover:border-primary hover:text-primary active:scale-95 transition-transform duration-100 ease-out cursor-pointer shadow-lg shrink-0"
              style={{ backgroundColor: 'rgba(22, 36, 30, 0.84)' }}
            >
              <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
            </button>

            {/* Open viewport window showing the live rotating rigged 3D character */}
            <div className="flex-1 h-full min-h-0 flex flex-col items-center justify-center px-2" aria-live="polite">
              {modelStatus === 'loading' && (
                <div
                  className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-outline-variant/80 text-xs font-label font-semibold text-on-surface shadow-lg"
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
                <div
                  className="inline-flex items-center px-3.5 py-1.5 rounded-full border border-outline-variant/80 text-xs font-label font-semibold text-on-surface-variant shadow-lg"
                  style={{ backgroundColor: 'rgba(18, 26, 21, 0.88)' }}
                >
                  <span>Unable to load 3D model</span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => handleCycle(1)}
              aria-label="Next character"
              className="menu-arrow-btn pointer-events-auto z-20 inline-flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-full text-on-surface border border-outline-variant hover:border-primary hover:text-primary active:scale-95 transition-transform duration-100 ease-out cursor-pointer shadow-lg shrink-0"
              style={{ backgroundColor: 'rgba(22, 36, 30, 0.84)' }}
            >
              <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
            </button>
          </div>

          {/* Active hero caption */}
          <div className="menu-stage-caption shrink-0 mt-1 flex items-center justify-center">
            <div
              className="inline-flex items-center gap-1.5 sm:gap-2 px-3 py-0.5 sm:py-1 rounded-full border border-outline-variant/80 shadow-md"
              style={{ backgroundColor: 'rgba(22, 36, 30, 0.86)' }}
            >
              <span className="font-headline font-bold text-[11px] sm:text-sm tracking-[0.14em] text-primary">
                {activeChar.name}
              </span>
              <span className="text-outline-variant text-[10px] sm:text-xs">•</span>
              <span className="font-label text-[10px] sm:text-xs text-on-surface-variant">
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
          </div>
        </section>

        {/* Bottom / Right Dock (shrink-0): Compact 3-Character Cards + Always-Visible PLAY Button */}
        <div className="menu-dock-col pointer-events-auto sm:gap-3 sm:pb-2">
          <section
            aria-label="Select Explorer"
            className="menu-char-grid w-full max-w-2xl grid grid-cols-3 gap-2 sm:gap-3.5 items-stretch"
          >
            {CHARACTERS.map((char) => {
              const isSelected = char.id === selectedCharacter;
              return (
                <button
                  key={char.id}
                  type="button"
                  onClick={() => onSelectCharacter(char.id)}
                  className={`menu-char-card h-full rounded-xl p-1.5 sm:p-3 flex flex-col sm:flex-row items-center gap-1 sm:gap-3 cursor-pointer transition-transform duration-200 ease-out active:scale-[0.98] text-center sm:text-left ${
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
                    className={`menu-char-avatar w-10 h-10 sm:w-14 sm:h-14 shrink-0 rounded-lg overflow-hidden bg-surface-container-lowest border ${
                      isSelected ? 'border-primary/60' : 'border-outline-variant'
                    }`}
                  >
                    <CharacterAvatar
                      character={char}
                      className="w-full h-full object-cover object-top"
                    />
                  </div>
                  <div className="menu-char-info flex flex-col items-center sm:items-start gap-0.5 min-w-0">
                    <span
                      className={`menu-char-name font-headline font-bold text-xs sm:text-base tracking-wider whitespace-nowrap ${
                        isSelected ? 'text-primary' : 'text-on-surface'
                      }`}
                    >
                      {char.name}
                    </span>
                    <span className="menu-char-role font-label text-[10px] sm:text-xs text-on-surface-variant whitespace-nowrap">
                      <span className="sm:hidden">{char.shortRole}</span>
                      <span className="hidden sm:inline">{char.role}</span>
                    </span>
                    <span
                      className={`menu-char-perk inline-flex items-center px-1.5 sm:px-2 py-0.5 rounded-full font-label font-semibold text-[9px] sm:text-xs tabular-nums whitespace-nowrap ${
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

          <footer className="w-full max-w-md flex flex-col items-center shrink-0">
            <button
              type="button"
              onClick={onPlay}
              className="menu-play-btn w-full min-h-[48px] sm:min-h-[54px] py-2.5 sm:py-3.5 px-6 rounded-xl bg-primary text-on-primary font-headline font-bold text-2xl sm:text-[28px] leading-tight tracking-[0.12em] border-b-4 border-primary-container play-bevel hover:brightness-110 active:translate-y-0.5 active:border-b-2 transition-transform duration-100 ease-out cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Play className="w-5 h-5 sm:w-7 sm:h-7 fill-current" aria-hidden="true" />
              <span>PLAY</span>
            </button>
          </footer>
        </div>
      </main>
    </div>
  );
}
