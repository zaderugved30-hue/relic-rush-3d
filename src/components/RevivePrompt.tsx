import { useEffect, useState } from 'react';
import { HeartPulse } from 'lucide-react';

interface RevivePromptProps {
  ankhCount: number;
  onRevive: () => void;
  onSkip: () => void;
}

const COUNTDOWN_SECONDS = 5;

export function RevivePrompt({ ankhCount, onRevive, onSkip }: RevivePromptProps) {
  const [remaining, setRemaining] = useState(COUNTDOWN_SECONDS);

  useEffect(() => {
    const start = performance.now();
    const timer = window.setInterval(() => {
      const elapsed = (performance.now() - start) / 1000;
      const next = Math.max(0, COUNTDOWN_SECONDS - elapsed);
      setRemaining(next);
      if (next <= 0) {
        window.clearInterval(timer);
        onSkip();
      }
    }, 60);
    return () => window.clearInterval(timer);
  }, [onSkip]);

  const pct = (remaining / COUNTDOWN_SECONDS) * 100;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="reviveTitle"
      className="fixed inset-0 z-[60] flex items-center justify-center px-4"
      style={{ backgroundColor: 'rgba(11, 19, 16, 0.72)' }}
    >
      <div className="animate-modal-enter w-full max-w-xs sm:max-w-sm rounded-2xl border-2 border-tertiary/70 bg-surface-container p-6 shadow-2xl flex flex-col items-center text-center gap-4">
        <div className="w-14 h-14 rounded-full border-2 border-tertiary bg-surface-container-lowest flex items-center justify-center shadow-lg shadow-tertiary/25">
          <HeartPulse className="w-7 h-7 text-tertiary" aria-hidden="true" />
        </div>

        <div className="flex flex-col gap-1">
          <h2
            id="reviveTitle"
            className="font-headline font-bold text-xl tracking-[0.1em] text-on-surface"
          >
            USE REVIVE ANKH?
          </h2>
          <p className="font-label text-xs text-on-surface-variant">
            {ankhCount} {ankhCount === 1 ? 'Ankh' : 'Ankhs'} remaining • {Math.ceil(remaining)}s
          </p>
        </div>

        {/* Countdown bar */}
        <div className="w-full h-2 rounded-full bg-surface-container-lowest border border-outline-variant overflow-hidden">
          <div
            className="h-full bg-tertiary transition-all duration-75"
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="w-full grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onSkip}
            className="py-2.5 px-4 rounded-xl border border-outline-variant bg-surface-container-low text-on-surface-variant font-headline font-bold text-sm tracking-wider hover:border-outline hover:text-on-surface cursor-pointer"
          >
            SKIP
          </button>
          <button
            type="button"
            onClick={onRevive}
            className="py-2.5 px-4 rounded-xl bg-tertiary text-on-tertiary font-headline font-bold text-sm tracking-wider shadow-lg shadow-tertiary/30 hover:brightness-110 active:scale-95 transition-transform cursor-pointer"
          >
            REVIVE
          </button>
        </div>
      </div>
    </div>
  );
}
