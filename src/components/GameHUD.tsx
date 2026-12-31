import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Coins,
  Flame,
  Home,
  Keyboard,
  Magnet,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Smartphone,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { ActivePowerUpState, HudSnapshot, POWER_UP_META, PowerUpType } from '../game/types';

interface GameHUDProps {
  hud: HudSnapshot;
  isPaused: boolean;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onPause: () => void;
  onResume: () => void;
  onRestart: () => void;
  onMainMenu: () => void;
}

function PowerUpRingIcon({ type }: { type: PowerUpType }) {
  if (type === 'magnet') {
    return <Magnet className="w-5 h-5 text-tertiary" aria-hidden="true" />;
  }
  if (type === 'shield') {
    return <Shield className="w-5 h-5 text-secondary fill-secondary/20" aria-hidden="true" />;
  }
  if (type === 'dash') {
    return <Zap className="w-5 h-5 text-primary fill-primary/30" aria-hidden="true" />;
  }
  return (
    <span className="font-label font-bold text-xs sm:text-sm text-on-primary-container">
      2X
    </span>
  );
}

function PowerUpRing({ item }: { item: ActivePowerUpState }) {
  const meta = POWER_UP_META[item.type];
  const radius = 23;
  const circumference = 2 * Math.PI * radius;
  const ratio = Math.max(0, Math.min(1, item.remaining / Math.max(item.duration, 0.1)));
  const offset = circumference * (1 - ratio);
  const secsLeft = Math.ceil(item.remaining);

  return (
    <div className="flex items-center gap-2">
      <div
        className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center shadow-lg"
        style={{ backgroundColor: 'rgba(22, 36, 30, 0.88)' }}
      >
        <svg className="w-12 h-12 sm:w-14 sm:h-14 ring-track" viewBox="0 0 56 56" aria-hidden="true">
          <circle
            cx="28"
            cy="28"
            r={radius}
            fill="none"
            className="stroke-outline-variant"
            strokeWidth="4"
          />
          <circle
            cx="28"
            cy="28"
            r={radius}
            fill="none"
            className={meta.strokeClass}
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <PowerUpRingIcon type={item.type} />
        </div>
      </div>
      <span
        className={`hidden sm:inline-flex font-label font-semibold text-xs px-2 py-0.5 rounded-full border border-outline-variant tabular-nums ${meta.colorClass}`}
        style={{ backgroundColor: 'rgba(22, 36, 30, 0.85)' }}
      >
        {secsLeft}s
      </span>
    </div>
  );
}

export function GameHUD({
  hud,
  isPaused,
  soundEnabled,
  onToggleSound,
  onPause,
  onResume,
  onRestart,
  onMainMenu,
}: GameHUDProps) {
  const [hintVisible, setHintVisible] = useState(true);

  useEffect(() => {
    setHintVisible(true);
    const timer = window.setTimeout(() => setHintVisible(false), 4500);
    return () => window.clearTimeout(timer);
  }, []);

  const toastToneClasses =
    hud.toast?.tone === 'emerald'
      ? 'border-secondary/60 text-on-secondary-container'
      : hud.toast?.tone === 'blue'
      ? 'border-tertiary/60 text-tertiary'
      : 'border-primary/60 text-primary';

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between">
      {/* Subtle top/bottom vignette keeping center 70% clear */}
      <div className="pointer-events-none fixed inset-x-0 top-0 h-28 bg-gradient-to-b from-surface/75 to-transparent" />
      <div className="pointer-events-none fixed inset-x-0 bottom-0 h-24 bg-gradient-to-t from-surface/70 to-transparent" />

      {/* Top HUD Bar */}
      <header className="relative z-10 w-full flex flex-col gap-2 px-4 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] sm:pt-6">
        <div className="w-full flex items-start justify-between gap-2 sm:gap-4">
          {/* Top-Left: Pause + Mute + SPEED Pill */}
          <div className="flex items-center gap-2 sm:gap-3 pointer-events-auto">
            <button
              type="button"
              onClick={onPause}
              aria-label="Pause game"
              className="inline-flex items-center justify-center w-11 h-11 rounded-full text-on-surface border border-outline-variant hover:border-primary hover:text-primary active:scale-95 transition-transform duration-100 ease-out cursor-pointer shadow-lg"
              style={{ backgroundColor: 'rgba(22, 36, 30, 0.88)' }}
            >
              <Pause className="w-5 h-5 fill-current" aria-hidden="true" />
            </button>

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

            <div
              role="status"
              aria-label={`Speed ${hud.speedMultiplier.toFixed(1)}x`}
              className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 rounded-full border border-primary/60 text-primary shadow-lg whitespace-nowrap"
              style={{ backgroundColor: 'rgba(65, 45, 0, 0.9)' }}
            >
              <Flame className="w-4 h-4 text-primary fill-current" aria-hidden="true" />
              <span className="font-label font-semibold text-xs tracking-wider text-on-primary-container">
                SPEED
              </span>
              <span className="font-label font-bold text-sm tabular-nums text-primary">
                {hud.speedMultiplier.toFixed(1)}x
              </span>
            </div>
          </div>

          {/* Top-Center Toast on Desktop */}
          {hud.toast && (
            <div className="hidden md:flex justify-center pt-0.5">
              <div
                key={hud.toast.id}
                role="status"
                className={`animate-toast-in inline-flex items-center gap-2 px-4 py-2 rounded-full border shadow-lg whitespace-nowrap ${toastToneClasses}`}
                style={{ backgroundColor: 'rgba(22, 36, 30, 0.9)' }}
              >
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="font-label font-bold text-sm tracking-wider">
                  {hud.toast.text}
                </span>
              </div>
            </div>
          )}

          {/* Top-Right: Live Score, Distance, Gold Relics */}
          <div
            className="px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl border border-outline-variant shadow-lg flex items-center gap-3 sm:gap-4"
            style={{ backgroundColor: 'rgba(22, 36, 30, 0.88)' }}
          >
            <div className="flex flex-col items-end">
              <span className="hidden sm:inline font-label font-semibold text-[11px] text-on-surface-variant tracking-wider">
                SCORE
              </span>
              <span className="font-label font-bold text-xl sm:text-[28px] leading-none tabular-nums text-on-surface">
                {hud.score.toLocaleString()}
              </span>
              {/* Compact mobile row under score */}
              <div className="flex sm:hidden items-center gap-2 mt-1">
                <span className="font-label font-semibold text-xs tabular-nums text-on-surface-variant">
                  {hud.distance.toLocaleString()}m
                </span>
                <span className="inline-flex items-center gap-1 font-label font-bold text-xs tabular-nums text-primary">
                  <Coins className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                  <span>{hud.relics.toLocaleString()}</span>
                </span>
              </div>
            </div>

            <div className="hidden sm:block h-8 w-px bg-outline-variant" />

            <div className="hidden sm:flex flex-col items-end gap-0.5">
              <span className="font-label font-bold text-sm tabular-nums text-on-surface-variant">
                {hud.distance.toLocaleString()}m
              </span>
              <span className="inline-flex items-center gap-1 font-label font-bold text-sm tabular-nums text-primary">
                <Coins className="w-4 h-4 text-primary" aria-hidden="true" />
                <span>{hud.relics.toLocaleString()}</span>
              </span>
            </div>
          </div>
        </div>

        {/* Mobile Floating Toast */}
        {hud.toast && (
          <div className="flex md:hidden justify-center">
            <div
              key={hud.toast.id}
              role="status"
              className={`animate-toast-in inline-flex items-center gap-1.5 px-3 py-1 rounded-full border shadow-lg whitespace-nowrap ${toastToneClasses}`}
              style={{ backgroundColor: 'rgba(22, 36, 30, 0.9)' }}
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="font-label font-bold text-xs tracking-wider">
                {hud.toast.text}
              </span>
            </div>
          </div>
        )}
      </header>

      {/* Left Edge Vertical Stack ONLY (Center 70% completely unobstructed) */}
      <main className="relative z-10 flex-1 flex items-center justify-start px-4 sm:px-6 pointer-events-none">
        {hud.activePowerUps.length > 0 && (
          <aside aria-label="Active Superpowers" className="flex flex-col gap-2.5 sm:gap-3">
            {hud.activePowerUps.map((item) => (
              <PowerUpRing key={item.type} item={item} />
            ))}
          </aside>
        )}
      </main>

      {/* Bottom Auto-Fading Subtle Hint */}
      <footer
        className={`relative z-10 flex justify-center px-4 sm:px-6 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-6 pointer-events-none transition-opacity duration-500 ${
          hintVisible && !isPaused ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div
          className="inline-flex items-center gap-3 px-4 py-1.5 rounded-full border border-outline-variant text-on-surface whitespace-nowrap"
          style={{ backgroundColor: 'rgba(22, 36, 30, 0.85)' }}
        >
          <span className="hidden sm:inline-flex items-center gap-1.5">
            <Keyboard className="w-4 h-4 text-primary" aria-hidden="true" />
            <span className="font-mono text-xs font-semibold">WASD / ARROWS</span>
          </span>
          <span className="hidden sm:inline text-outline-variant">•</span>
          <span className="inline-flex items-center gap-1.5">
            <Smartphone className="w-4 h-4 text-secondary" aria-hidden="true" />
            <span className="font-label font-semibold text-xs tracking-wider">
              <span className="sm:hidden">SWIPE TO DODGE &amp; JUMP</span>
              <span className="hidden sm:inline">SWIPE</span>
            </span>
          </span>
        </div>
      </footer>

      {/* Pause Overlay */}
      {isPaused && (
        <div
          className="fixed inset-0 z-40 pointer-events-auto flex items-center justify-center p-6"
          style={{ backgroundColor: 'rgba(11, 19, 16, 0.84)' }}
        >
          <article
            role="dialog"
            aria-modal="true"
            aria-labelledby="pauseTitle"
            className="animate-modal-enter w-full max-w-sm bg-surface-container border border-outline-variant rounded-2xl p-6 sm:p-8 shadow-2xl flex flex-col items-center gap-5 text-center"
          >
            <h2
              id="pauseTitle"
              className="font-headline font-bold text-3xl text-primary tracking-[0.12em]"
            >
              PAUSED
            </h2>
            <div className="w-full flex flex-col gap-3">
              <button
                type="button"
                onClick={onResume}
                className="w-full py-3 px-6 rounded-xl bg-primary text-on-primary font-headline font-bold text-lg tracking-wider border-b-4 border-primary-container play-bevel hover:brightness-110 active:translate-y-0.5 active:border-b-2 transition-transform duration-100 ease-out cursor-pointer flex items-center justify-center gap-2"
              >
                <Play className="w-5 h-5 fill-current" aria-hidden="true" />
                <span>RESUME</span>
              </button>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={onRestart}
                  className="py-3 px-4 rounded-xl bg-surface-container-low text-on-surface font-headline font-bold text-sm tracking-wider border border-outline hover:border-primary hover:text-primary active:scale-95 transition-transform duration-100 ease-out cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  <span>RESTART</span>
                </button>
                <button
                  type="button"
                  onClick={onMainMenu}
                  className="py-3 px-4 rounded-xl bg-surface-container-low text-on-surface font-headline font-bold text-sm tracking-wider border border-outline hover:border-primary hover:text-primary active:scale-95 transition-transform duration-100 ease-out cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Home className="w-4 h-4" aria-hidden="true" />
                  <span>MENU</span>
                </button>
              </div>
            </div>
          </article>
        </div>
      )}
    </div>
  );
}
