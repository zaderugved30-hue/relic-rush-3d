import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHUD } from './components/GameHUD';
import { GameOverModal } from './components/GameOverModal';
import { MenuModal } from './components/MenuModal';
import { RelicStore } from './components/RelicStore';
import { RevivePrompt } from './components/RevivePrompt';
import { MenuModalKey, TitleScreen } from './components/TitleScreen';
import { templeAudio } from './game/audio';
import { ModelLoadStatus } from './game/characterRig';
import { RelicRushEngine } from './game/runnerEngine';
import {
  addRelicsToSave,
  buyAndEquipCosmetic,
  buyConsumableItem,
  buyPowerUpUpgrade,
  consumeConsumableItem,
  equipCharacterLoadout,
  loadSaveData,
  updateSettingsSave,
  writeSaveData,
} from './game/storage';
import {
  CharacterLoadout,
  ConsumableId,
  GearId,
  OutfitId,
  TrailId,
} from './game/storeCatalog';
import {
  CharacterId,
  GameScreen,
  GameSettings,
  HudSnapshot,
  PlayerSaveData,
  PowerUpType,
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
  const [storeOpen, setStoreOpen] = useState(false);
  const [storeReturnScreen, setStoreReturnScreen] = useState<'menu' | 'gameover'>('menu');
  const [previewLoadout, setPreviewLoadout] = useState<CharacterLoadout>(
    () => loadSaveData().equippedLoadout[loadSaveData().selectedCharacter],
  );
  const [reviveOpen, setReviveOpen] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [lastSummary, setLastSummary] = useState<RunSummary | null>(null);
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

  // Keep preview synced to selected hero's equipped loadout whenever store is closed
  useEffect(() => {
    if (!storeOpen) {
      const equipped = save.equippedLoadout[save.selectedCharacter];
      setPreviewLoadout(equipped);
      engineRef.current?.setLoadoutPreview(equipped);
    }
  }, [save.selectedCharacter, save.equippedLoadout, storeOpen]);

  // Keep engine synced with permanent power-up levels and consumables
  useEffect(() => {
    engineRef.current?.setStoreConfig(save.powerUpLevels, save.consumables);
  }, [save.powerUpLevels, save.consumables]);

  // Initialize Three.js runner engine once inside isolated container
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    templeAudio.setEnabled(saveRef.current.settings.soundEnabled);
    const initialSave = saveRef.current;

    const engine = new RelicRushEngine(
      mountEl,
      {
        onHudUpdate: (snapshot) => {
          setHud(snapshot);
        },
        onGameOver: (summary) => {
          setReviveOpen(false);
          setLastSummary(summary);
          setScreen('gameover');
          setSave((prev) => {
            const withRelics = addRelicsToSave(prev, summary.relics);
            const next: PlayerSaveData = {
              ...withRelics,
              highScore: Math.max(withRelics.highScore, summary.score),
            };
            writeSaveData(next);
            return next;
          });
        },
        onRevivePrompt: () => {
          setReviveOpen(true);
        },
        onConsumableUsed: (id: ConsumableId) => {
          setSave((prev) => consumeConsumableItem(prev, id));
        },
        onModelStatusChange: (charId, status) => {
          setModelStatuses((prev) => ({ ...prev, [charId]: status }));
        },
      },
      initialSave.selectedCharacter,
      initialSave.highScore,
      initialSave.equippedLoadout[initialSave.selectedCharacter],
      initialSave.powerUpLevels,
      initialSave.consumables,
    );

    engine.setGraphicsQuality(initialSave.settings.graphicsQuality);
    engine.setHapticsEnabled(initialSave.settings.hapticsEnabled);
    engineRef.current = engine;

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
    setStoreOpen(false);
    setReviveOpen(false);
    engineRef.current?.setStoreOpen(false);
    // Revert any unpurchased preview before launching a run
    const curSave = saveRef.current;
    engineRef.current?.setLoadoutPreview(curSave.equippedLoadout[curSave.selectedCharacter]);
    setHud(INITIAL_HUD);
    setLastSummary(null);
    engineRef.current?.setHighScoreReference(curSave.highScore);
    engineRef.current?.setStoreConfig(curSave.powerUpLevels, curSave.consumables);
    engineRef.current?.startRun();
    setScreen('playing');
  }, []);

  const handleOpenStore = useCallback((origin: 'menu' | 'gameover') => {
    templeAudio.unlock();
    templeAudio.playClick();
    setActiveModal(null);
    setStoreReturnScreen(origin);
    const curSave = saveRef.current;
    const equipped = curSave.equippedLoadout[curSave.selectedCharacter];
    setPreviewLoadout(equipped);
    if (origin === 'gameover') {
      engineRef.current?.returnToMenu();
      setScreen('menu');
    }
    engineRef.current?.setLoadoutPreview(equipped);
    engineRef.current?.setStoreOpen(true);
    setStoreOpen(true);
  }, []);

  const handleCloseStore = useCallback(() => {
    templeAudio.playClick();
    const curSave = saveRef.current;
    const equipped = curSave.equippedLoadout[curSave.selectedCharacter];
    // Revert unsaved 3D try-on preview back to equipped items
    setPreviewLoadout(equipped);
    engineRef.current?.setLoadoutPreview(equipped);
    engineRef.current?.setStoreOpen(false);
    setStoreOpen(false);
    if (storeReturnScreen === 'gameover' && lastSummary) {
      setScreen('gameover');
    }
  }, [lastSummary, storeReturnScreen]);

  const handlePreviewChange = useCallback((patch: Partial<CharacterLoadout>) => {
    setPreviewLoadout((prev) => {
      const next = { ...prev, ...patch };
      engineRef.current?.setLoadoutPreview(next);
      return next;
    });
  }, []);

  const handleEquipCosmetic = useCallback(
    (category: 'outfit' | 'gear' | 'trail', itemId: OutfitId | GearId | TrailId) => {
      const patch: Partial<CharacterLoadout> =
        category === 'outfit'
          ? { outfitId: itemId as OutfitId }
          : category === 'gear'
          ? { gearId: itemId as GearId }
          : { trailId: itemId as TrailId };
      setSave((prev) => {
        const next = equipCharacterLoadout(prev, prev.selectedCharacter, patch);
        const updatedLoadout = next.equippedLoadout[next.selectedCharacter];
        setPreviewLoadout(updatedLoadout);
        engineRef.current?.setLoadoutPreview(updatedLoadout);
        return next;
      });
    },
    [],
  );

  const handleBuyCosmetic = useCallback(
    (category: 'outfit' | 'gear' | 'trail', itemId: OutfitId | GearId | TrailId): boolean => {
      const cur = saveRef.current;
      const next = buyAndEquipCosmetic(cur, cur.selectedCharacter, category, itemId);
      if (!next) return false;
      setSave(next);
      const updatedLoadout = next.equippedLoadout[next.selectedCharacter];
      setPreviewLoadout(updatedLoadout);
      engineRef.current?.setLoadoutPreview(updatedLoadout);
      return true;
    },
    [],
  );

  const handleBuyUpgrade = useCallback((type: PowerUpType): boolean => {
    const next = buyPowerUpUpgrade(saveRef.current, type);
    if (!next) return false;
    setSave(next);
    engineRef.current?.setStoreConfig(next.powerUpLevels, next.consumables);
    return true;
  }, []);

  const handleBuyConsumable = useCallback((id: ConsumableId): boolean => {
    const next = buyConsumableItem(saveRef.current, id);
    if (!next) return false;
    setSave(next);
    engineRef.current?.setStoreConfig(next.powerUpLevels, next.consumables);
    return true;
  }, []);

  const handleRevive = useCallback(() => {
    setReviveOpen(false);
    engineRef.current?.reviveFromAnkh();
  }, []);

  const handleDeclineRevive = useCallback(() => {
    setReviveOpen(false);
    engineRef.current?.declineRevive();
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
    setStoreOpen(false);
    setReviveOpen(false);
    engineRef.current?.setStoreOpen(false);
    engineRef.current?.returnToMenu();
    setScreen('menu');
    setActiveModal(null);
  }, []);

  const handleSelectCharacter = useCallback((id: CharacterId) => {
    templeAudio.unlock();
    templeAudio.playClick();
    const curSave = saveRef.current;
    const heroLoadout = curSave.equippedLoadout[id];
    engineRef.current?.setCharacter(id, heroLoadout);
    setPreviewLoadout(heroLoadout);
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
      className="relative w-full h-[100dvh] app-dvh overflow-hidden bg-surface"
      style={{ touchAction: screen === 'playing' ? 'none' : 'manipulation' }}
    >
      {/* Isolated Live 3D WebGL Temple Runner Canvas */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 z-0 w-full h-full"
        style={{ touchAction: 'none' }}
        aria-hidden="true"
      />

      {/* Title Screen */}
      {screen === 'menu' && (
        <TitleScreen
          highScore={save.highScore}
          totalRelics={save.goldRelics}
          selectedCharacter={save.selectedCharacter}
          soundEnabled={save.settings.soundEnabled}
          modelStatus={modelStatuses[save.selectedCharacter] ?? 'loading'}
          storeOpen={storeOpen}
          onSelectCharacter={handleSelectCharacter}
          onToggleSound={handleToggleSound}
          onOpenModal={(key) => {
            templeAudio.unlock();
            templeAudio.playClick();
            setActiveModal(key);
          }}
          onOpenStore={() => handleOpenStore('menu')}
          onPlay={handleStartRun}
        />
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
      {screen === 'gameover' && lastSummary && !storeOpen && (
        <GameOverModal
          summary={lastSummary}
          selectedCharacter={save.selectedCharacter}
          onSelectCharacter={handleSelectCharacter}
          onPlayAgain={handleStartRun}
          onOpenStore={() => handleOpenStore('gameover')}
          onMainMenu={handleReturnToMenu}
        />
      )}

      {/* Revive Ankh 5-Second Crash Prompt */}
      {reviveOpen && (
        <RevivePrompt
          ankhCount={save.consumables.revive_ankh ?? 0}
          onRevive={handleRevive}
          onSkip={handleDeclineRevive}
        />
      )}

      {/* Relic Store Bottom-Sheet / Desktop Side Panel */}
      {storeOpen && (
        <RelicStore
          save={save}
          selectedCharacter={save.selectedCharacter}
          previewLoadout={previewLoadout}
          onPreviewChange={handlePreviewChange}
          onEquipCosmetic={handleEquipCosmetic}
          onBuyCosmetic={handleBuyCosmetic}
          onBuyUpgrade={handleBuyUpgrade}
          onBuyConsumable={handleBuyConsumable}
          onClose={handleCloseStore}
        />
      )}

      {/* Menu Overlay Modals (Controls / Power-Ups / Settings) */}
      {activeModal && (
        <MenuModal
          activeModal={activeModal}
          settings={save.settings}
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
