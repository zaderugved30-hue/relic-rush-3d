import { Award, Coins, Flame, Home, RotateCcw, ShoppingBag, Zap } from 'lucide-react';
import { CHARACTERS, CharacterId, RunSummary } from '../game/types';

interface GameOverModalProps {
  summary: RunSummary;
  selectedCharacter: CharacterId;
  onSelectCharacter: (id: CharacterId) => void;
  onPlayAgain: () => void;
  onOpenStore: () => void;
  onMainMenu: () => void;
}

export function GameOverModal({
  summary,
  selectedCharacter,
  onSelectCharacter,
  onPlayAgain,
  onOpenStore,
  onMainMenu,
}: GameOverModalProps) {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center px-4 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]"
      style={{ backgroundColor: 'rgba(11, 19, 16, 0.58)' }}
    >
      <main className="relative z-10 w-full max-w-sm sm:max-w-lg">
        <article
          role="dialog"
          aria-modal="true"
          aria-labelledby="gameOverTitle"
          className="animate-modal-enter w-full bg-surface-container/95 border border-outline-variant rounded-2xl p-6 sm:p-8 shadow-2xl flex flex-col gap-4 sm:gap-6"
        >
          {/* Header: Cracked-Stone Emblem + RUN ENDED + NEW BEST! Badge */}
          <header className="flex flex-col items-center text-center gap-2">
            <div className="flex items-center justify-center w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-surface-container-low border border-outline-variant shadow-inner">
              <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
                <path
                  d="M14 2L24 8V20L14 26L4 20V8L14 2Z"
                  stroke="#A4ADA8"
                  strokeWidth="1.75"
                  strokeLinejoin="round"
                />
                <path
                  d="M14 2L11.5 10.5L16.5 14L12.5 21L14 26"
                  stroke="#F5B82E"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-3 flex-wrap">
              <h1
                id="gameOverTitle"
                className="font-headline font-bold text-[26px] sm:text-[28px] leading-tight text-on-surface tracking-[0.12em]"
              >
                RUN ENDED
              </h1>

              {summary.isNewBest && (
                <span
                  role="status"
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-primary-container text-on-primary-container border border-primary/60 shadow-md shadow-primary/20 whitespace-nowrap"
                >
                  <Award className="w-4 h-4" aria-hidden="true" />
                  <span className="font-label font-semibold text-xs tracking-wider">NEW BEST!</span>
                </span>
              )}
            </div>
          </header>

          {/* 2x2 Dark-Stone Stat Grid */}
          <section aria-label="Run Statistics" className="grid grid-cols-2 gap-2.5 sm:gap-3 items-stretch">
            <div className="bg-surface-container-low border border-outline-variant rounded-xl p-3 sm:p-4 flex flex-col gap-0.5">
              <span className="font-label font-semibold text-[11px] sm:text-xs text-on-surface-variant tracking-wider">
                FINAL SCORE
              </span>
              <span className="font-label font-bold text-xl sm:text-[28px] leading-tight tabular-nums text-primary">
                {summary.score.toLocaleString()}
              </span>
            </div>

            <div className="bg-surface-container-low border border-outline-variant rounded-xl p-3 sm:p-4 flex flex-col gap-0.5">
              <span className="font-label font-semibold text-[11px] sm:text-xs text-on-surface-variant tracking-wider">
                DISTANCE RUN
              </span>
              <span className="font-label font-bold text-xl sm:text-[28px] leading-tight tabular-nums text-on-surface">
                {summary.distance.toLocaleString()}m
              </span>
            </div>

            <div className="bg-surface-container-low border border-outline-variant rounded-xl p-3 sm:p-4 flex flex-col gap-0.5">
              <span className="font-label font-semibold text-[11px] sm:text-xs text-on-surface-variant tracking-wider">
                GOLD RELICS
              </span>
              <div className="flex items-center gap-1.5 sm:gap-2">
                <Coins className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
                <span className="font-label font-bold text-xl sm:text-[28px] leading-tight tabular-nums text-primary">
                  {summary.relics.toLocaleString()}
                </span>
              </div>
            </div>

            <div className="bg-surface-container-low border border-outline-variant rounded-xl p-3 sm:p-4 flex flex-col gap-0.5">
              <span className="font-label font-semibold text-[11px] sm:text-xs text-on-surface-variant tracking-wider">
                TOP SPEED
              </span>
              <div className="flex items-center gap-1.5 sm:gap-2">
                <Flame className="w-5 h-5 text-secondary shrink-0 fill-secondary/30" aria-hidden="true" />
                <span className="font-label font-bold text-xl sm:text-[28px] leading-tight tabular-nums text-on-surface">
                  {summary.topSpeed.toFixed(1)}x
                </span>
              </div>
            </div>
          </section>

          {/* Risk & Reward Bonus Line */}
          <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2 rounded-lg bg-secondary-container/85 border border-secondary/40">
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <Zap className="w-4 h-4 text-on-secondary-container fill-current shrink-0" aria-hidden="true" />
              <span className="font-label font-semibold text-xs sm:text-sm text-on-secondary-container truncate">
                Risk Bonus Relics
              </span>
            </div>
            <span className="font-label font-bold text-xs sm:text-sm tabular-nums text-on-secondary-container whitespace-nowrap">
              +{summary.highRiskRelics.toLocaleString()} Relics (3x)
            </span>
          </div>

          {/* Character Quick-Switch Row */}
          <section aria-label="Switch Explorer" className="flex flex-col gap-2">
            <span className="font-label font-semibold text-xs text-on-surface-variant tracking-wider">
              SWITCH EXPLORER
            </span>
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              {CHARACTERS.map((char) => {
                const isActive = char.id === selectedCharacter;
                return (
                  <button
                    key={char.id}
                    type="button"
                    onClick={() => onSelectCharacter(char.id)}
                    className={`flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1.5 sm:py-2 rounded-full bg-surface-container-low cursor-pointer transition-transform duration-100 ease-out active:scale-95 ${
                      isActive
                        ? 'border-2 border-primary ring-2 ring-primary/25'
                        : 'border border-outline-variant hover:border-outline'
                    }`}
                  >
                    <img
                      src={char.portraitUrl}
                      alt={char.name}
                      referrerPolicy="no-referrer"
                      className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover object-top shrink-0 border ${
                        isActive ? 'border-primary/60' : 'border-outline-variant'
                      }`}
                    />
                    <span
                      className={`font-headline font-bold text-xs sm:text-sm tracking-wider whitespace-nowrap ${
                        isActive ? 'text-primary' : 'text-on-surface'
                      }`}
                    >
                      {char.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Action Buttons */}
          <footer className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={onMainMenu}
              className="py-2.5 px-4 rounded-xl bg-surface-container-low text-on-surface font-headline font-bold text-xs sm:text-sm tracking-wider border border-outline hover:border-primary hover:text-primary active:scale-95 transition-transform duration-100 ease-out cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>MAIN MENU</span>
            </button>

            <button
              type="button"
              onClick={onOpenStore}
              className="py-2.5 px-4 rounded-xl bg-surface-container-low text-primary font-headline font-bold text-xs sm:text-sm tracking-wider border border-primary/70 hover:bg-primary hover:text-on-primary active:scale-95 transition-colors duration-150 cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>STORE</span>
            </button>

            <button
              type="button"
              onClick={onPlayAgain}
              className="col-span-2 py-3 px-5 rounded-xl bg-primary text-on-primary font-headline font-bold text-base tracking-wider border-b-4 border-primary-container play-bevel hover:brightness-110 active:translate-y-0.5 active:border-b-2 transition-transform duration-100 ease-out cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <RotateCcw className="w-5 h-5" aria-hidden="true" />
              <span>PLAY AGAIN</span>
            </button>
          </footer>
        </article>
      </main>
    </div>
  );
}
