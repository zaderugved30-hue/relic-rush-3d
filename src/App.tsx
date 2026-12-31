import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHUD } from './components/GameHUD';
import { GameOverModal } from './components/GameOverModal';
import { CustomModelInfo, MenuModal } from './components/MenuModal';
import { MenuModalKey, TitleScreen } from './components/TitleScreen';
import { templeAudio } from './game/audio';
import { ModelLoadStatus } from './game/characterRig';
import { listStoredModelNames } from './game/modelStore';
import { RelicRushEngine } from './game/runnerEngine';
import { loadSaveData, updateSettingsSave, writeSaveData } from './game/storage';
import {
  CharacterId,
  GameScreen,
  GameSettings,
  HudSnapshot,
  PlayerSaveData,
  RunSummary,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  score: 0,
  distance: 0,
  relics: 0,
  speedMultiplier: 1.0,
  highRiskActive: false,
  highRiskRelics: 0,
  activePowerUps: [],
  toast: null,
};

export default function App() {
  const [save, setSave] = useState<PlayerSaveData>(() => loadSaveData());
  const [screen, setScreen] = useState<GameScreen>('menu');
  const [activeModal, setActiveModal] = useState<MenuModalKey>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [lastSummary, setLastSummary] = useState<RunSummary | null>(null);
  const [customModels, setCustomModels] = useState<Partial<Record<CharacterId, CustomModelInfo>>>({});
  const [modelStatuses, setModelStatuses] = useState<Partial<Record<CharacterId, ModelLoadStatus>>>({
    kael: 'loading',
    zara: 'loading',
    bram: 'loading',
  });

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RelicRushEngine | null>(null);
  const screenRef = useRef<GameScreen>('menu');
  const keybindRef = useRef(save.settings.keybindPreset);
  const saveRef = useRef(save);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  screenRef.current = screen;
  keybindRef.current = save.settings.keybindPreset;
  saveRef.current = save;

  // Initialize Three.js runner engine once inside isolated container
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    templeAudio.setEnabled(saveRef.current.settings.soundEnabled);

    const engine = new RelicRushEngine(
      mountEl,
      {
        onHudUpdate: (snapshot) => {
          setHud(snapshot);
        },
        onGameOver: (summary) => {
          setLastSummary(summary);
          setScreen('gameover');
          setSave((prev) => {
            const next: PlayerSaveData = {
              ...prev,
              highScore: Math.max(prev.highScore, summary.score),
              totalRelics: prev.totalRelics + summary.relics,
            };
            writeSaveData(next);
            return next;
          });
        },
        onModelStatusChange: (charId, status, sourceLabel) => {
          setModelStatuses((prev) => ({ ...prev, [charId]: status }));
          if (status === 'ready' && sourceLabel && sourceLabel !== 'Default Rig' && !sourceLabel.endsWith(`${charId}.glb`)) {
            setCustomModels((prev) => ({
              ...prev,
              [charId]: { fileName: sourceLabel, status: 'loaded' },
            }));
          }
        },
      },
      saveRef.current.selectedCharacter,
      saveRef.current.highScore,
    );

    engine.setGraphicsQuality(saveRef.current.settings.graphicsQuality);
    engine.setHapticsEnabled(saveRef.current.settings.hapticsEnabled);
    engineRef.current = engine;

    // Hydrate saved custom model filenames from IndexedDB
    void listStoredModelNames().then((names) => {
      const entries = Object.entries(names) as Array<[CharacterId, string]>;
      if (entries.length === 0) return;
      setCustomModels((prev) => {
        const next = { ...prev };
        for (const [id, fileName] of entries) {
          if (!next[id]) {
            next[id] = { fileName, status: 'loaded' };
          }
        }
        return next;
      });
    });

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Sync audio enabled flag
  useEffect(() => {
    templeAudio.setEnabled(save.settings.soundEnabled);
  }, [save.settings.soundEnabled]);

  const handleStartRun = useCallback(() => {
    templeAudio.unlock();
    templeAudio.playClick();
    setActiveModal(null);
    setHud(INITIAL_HUD);
    setLastSummary(null);
    engineRef.current?.setHighScoreReference(saveRef.current.highScore);
    engineRef.current?.startRun();
    setScreen('playing');
  }, []);

  const handlePause = useCallback(() => {
    templeAudio.playClick();
    engineRef.current?.pause();
    setScreen('paused');
  }, []);

  const handleResume = useCallback(() => {
    templeAudio.playClick();
    engineRef.current?.resume();
    setScreen('playing');
  }, []);

  const handleReturnToMenu = useCallback(() => {
    templeAudio.playClick();
    engineRef.current?.returnToMenu();
    setScreen('menu');
    setActiveModal(null);
  }, []);

  const handleSelectCharacter = useCallback((id: CharacterId) => {
    templeAudio.unlock();
    templeAudio.playClick();
    engineRef.current?.setCharacter(id);
    setSave((prev) => {
      const next: PlayerSaveData = { ...prev, selectedCharacter: id };
      writeSaveData(next);
      return next;
    });
  }, []);

  const handleToggleSound = useCallback(() => {
    templeAudio.unlock();
    setSave((prev) => {
      const nextSound = !prev.settings.soundEnabled;
      templeAudio.setEnabled(nextSound);
      if (nextSound) templeAudio.playClick();
      return updateSettingsSave(prev, { soundEnabled: nextSound });
    });
  }, []);

  const handleUpdateSettings = useCallback((patch: Partial<GameSettings>) => {
    templeAudio.unlock();
    templeAudio.playClick();
    if (patch.graphicsQuality) {
      engineRef.current?.setGraphicsQuality(patch.graphicsQuality);
    }
    if (typeof patch.hapticsEnabled === 'boolean') {
      engineRef.current?.setHapticsEnabled(patch.hapticsEnabled);
    }
    setSave((prev) => updateSettingsSave(prev, patch));
  }, []);

  const handleUploadModel = useCallback(async (id: CharacterId, file: File) => {
    templeAudio.unlock();
    templeAudio.playClick();

    setCustomModels((prev) => ({
      ...prev,
      [id]: { fileName: file.name, status: 'loading' },
    }));

    const engine = engineRef.current;
    if (!engine) return;

    try {
      const buffer = await file.arrayBuffer();
      const ok = await engine.loadCustomCharacterModel(id, file.name, buffer);
      if (ok) {
        setCustomModels((prev) => ({
          ...prev,
          [id]: { fileName: file.name, status: 'loaded' },
        }));
      } else {
        setCustomModels((prev) => ({
          ...prev,
          [id]: { fileName: file.name, status: 'error', error: 'Could not load GLB' },
        }));
      }
    } catch {
      setCustomModels((prev) => ({
        ...prev,
        [id]: { fileName: file.name, status: 'error', error: 'Could not read file' },
      }));
    }
  }, []);

  const handleClearModel = useCallback(async (id: CharacterId) => {
    templeAudio.unlock();
    templeAudio.playClick();
    setCustomModels((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    await engineRef.current?.clearCustomCharacterModel(id);
  }, []);

  // Keyboard controls (Arrow keys + WASD movement; Space / Esc / P pause)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const activeScreen = screenRef.current;
      const allowWasd = keybindRef.current === 'wasd_arrows';

      if (activeScreen === 'playing') {
        if (key === 'arrowleft' || (allowWasd && key === 'a')) {
          e.preventDefault();
          engineRef.current?.shiftLane(-1);
        } else if (key === 'arrowright' || (allowWasd && key === 'd')) {
          e.preventDefault();
          engineRef.current?.shiftLane(1);
        } else if (key === 'arrowup' || (allowWasd && key === 'w')) {
          e.preventDefault();
          engineRef.current?.jump();
        } else if (key === 'arrowdown' || (allowWasd && key === 's')) {
          e.preventDefault();
          engineRef.current?.slide();
        } else if (key === ' ' || key === 'escape' || key === 'p') {
          e.preventDefault();
          handlePause();
        }
      } else if (activeScreen === 'paused') {
        if (key === ' ' || key === 'escape' || key === 'p' || key === 'enter') {
          e.preventDefault();
          handleResume();
        }
      } else if (activeScreen === 'gameover') {
        if (key === 'enter' || key === ' ') {
          e.preventDefault();
          handleStartRun();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlePause, handleResume, handleStartRun]);

  // Non-passive full-screen mobile swipe gestures (30px threshold, prevents browser scroll/bounce)
  useEffect(() => {
    const el = canvasMountRef.current?.parentElement;
    if (!el) return;

    const onTouchStart = (e: TouchEvent) => {
      if (screenRef.current !== 'playing') return;
      const t = e.touches[0];
      if (!t) return;
      touchStartRef.current = { x: t.clientX, y: t.clientY };
    };

    const onTouchMove = (e: TouchEvent) => {
      if (screenRef.current !== 'playing') return;
      e.preventDefault();
      if (!touchStartRef.current) return;
      const t = e.touches[0];
      if (!t) return;
      const dx = t.clientX - touchStartRef.current.x;
      const dy = t.clientY - touchStartRef.current.y;
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);
      if (Math.max(absX, absY) >= 30) {
        if (absX > absY) {
          engineRef.current?.shiftLane(dx > 0 ? 1 : -1);
        } else if (dy < 0) {
          engineRef.current?.jump();
        } else {
          engineRef.current?.slide();
        }
        // Reset start point so swipe fires immediately with crisp response
        touchStartRef.current = null;
      }
    };

    const onTouchEnd = () => {
      touchStartRef.current = null;
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, []);

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-surface"
      style={{ touchAction: 'none' }}
    >
      {/* Isolated Live 3D WebGL Temple Runner Canvas */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 z-0 w-full h-full"
        aria-hidden="true"
      />

      {/* Title Screen */}
      {screen === 'menu' && (
        <div className="relative z-10 w-full h-full">
          <TitleScreen
            highScore={save.highScore}
            totalRelics={save.totalRelics}
            selectedCharacter={save.selectedCharacter}
            soundEnabled={save.settings.soundEnabled}
            modelStatus={modelStatuses[save.selectedCharacter] ?? 'loading'}
            customModelName={
              customModels[save.selectedCharacter]?.status === 'loaded'
                ? customModels[save.selectedCharacter]?.fileName
                : undefined
            }
            onUploadModel={handleUploadModel}
            onSelectCharacter={handleSelectCharacter}
            onToggleSound={handleToggleSound}
            onOpenModal={(key) => {
              templeAudio.unlock();
              templeAudio.playClick();
              setActiveModal(key);
            }}
            onPlay={handleStartRun}
          />
        </div>
      )}

      {/* Active Gameplay / Pause HUD */}
      {(screen === 'playing' || screen === 'paused') && (
        <GameHUD
          hud={hud}
          isPaused={screen === 'paused'}
          soundEnabled={save.settings.soundEnabled}
          onToggleSound={handleToggleSound}
          onPause={handlePause}
          onResume={handleResume}
          onRestart={handleStartRun}
          onMainMenu={handleReturnToMenu}
        />
      )}

      {/* Game Over Screen */}
      {screen === 'gameover' && lastSummary && (
        <GameOverModal
          summary={lastSummary}
          selectedCharacter={save.selectedCharacter}
          onSelectCharacter={handleSelectCharacter}
          onPlayAgain={handleStartRun}
          onMainMenu={handleReturnToMenu}
        />
      )}

      {/* Menu Overlay Modals (Controls / Power-Ups / Settings) */}
      {activeModal && (
        <MenuModal
          activeModal={activeModal}
          settings={save.settings}
          customModels={customModels}
          onUploadModel={handleUploadModel}
          onClearModel={handleClearModel}
          onUpdateSettings={handleUpdateSettings}
          onClose={() => {
            templeAudio.playClick();
            setActiveModal(null);
          }}
        />
      )}
    </div>
  );
}
