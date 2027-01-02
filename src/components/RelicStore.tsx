import { useEffect, useState } from 'react';
import {
  Check,
  Coins,
  Compass,
  Flame,
  HeartPulse,
  Lock,
  Magnet,
  Shield,
  Sparkles,
  Swords,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { templeAudio } from '../game/audio';
import {
  CharacterLoadout,
  checkAffordability,
  CONSUMABLES,
  ConsumableId,
  GEAR_ITEMS,
  GearId,
  getNextUpgradeCost,
  getPowerUpLevelBonusSec,
  MAX_POWER_UP_LEVEL,
  OUTFITS,
  OutfitId,
  TRAIL_ITEMS,
  TrailId,
} from '../game/storeCatalog';
import {
  CHARACTER_MAP,
  CharacterId,
  POWER_UP_META,
  PlayerSaveData,
  PowerUpType,
} from '../game/types';

export type StoreTab = 'outfits' | 'gear' | 'trails' | 'upgrades';

interface RelicStoreProps {
  save: PlayerSaveData;
  selectedCharacter: CharacterId;
  previewLoadout: CharacterLoadout;
  onPreviewChange: (patch: Partial<CharacterLoadout>) => void;
  onEquipCosmetic: (category: 'outfit' | 'gear' | 'trail', itemId: OutfitId | GearId | TrailId) => void;
  onBuyCosmetic: (
    category: 'outfit' | 'gear' | 'trail',
    itemId: OutfitId | GearId | TrailId,
  ) => boolean;
  onBuyUpgrade: (type: PowerUpType) => boolean;
  onBuyConsumable: (id: ConsumableId) => boolean;
  onClose: () => void;
}

const POWER_UP_ORDER: PowerUpType[] = ['magnet', 'shield', 'dash', 'double'];

function PowerUpIcon({ type, className }: { type: PowerUpType; className?: string }) {
  if (type === 'magnet') return <Magnet className={className} aria-hidden="true" />;
  if (type === 'shield') return <Shield className={className} aria-hidden="true" />;
  if (type === 'dash') return <Wind className={className} aria-hidden="true" />;
  return <Zap className={className} aria-hidden="true" />;
}

function ConsumableIcon({ id, className }: { id: ConsumableId; className?: string }) {
  if (id === 'start_shield') return <Shield className={className} aria-hidden="true" />;
  if (id === 'head_start_dash') return <Flame className={className} aria-hidden="true" />;
  return <HeartPulse className={className} aria-hidden="true" />;
}

function GearIcon({ id, className }: { id: GearId; className?: string }) {
  if (id === 'satchel_compass') return <Compass className={className} aria-hidden="true" />;
  if (id === 'sun_relic') return <Sparkles className={className} aria-hidden="true" />;
  if (id === 'spirit_scarf') return <Wind className={className} aria-hidden="true" />;
  if (id === 'guardian_pauldrons') return <Swords className={className} aria-hidden="true" />;
  if (id === 'torch_pack') return <Flame className={className} aria-hidden="true" />;
  return <X className={className} aria-hidden="true" />;
}

export function RelicStore({
  save,
  selectedCharacter,
  previewLoadout,
  onPreviewChange,
  onEquipCosmetic,
  onBuyCosmetic,
  onBuyUpgrade,
  onBuyConsumable,
  onClose,
}: RelicStoreProps) {
  const [tab, setTab] = useState<StoreTab>('outfits');
  const [shakeKey, setShakeKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<{ key: string; text: string } | null>(null);

  const equipped = save.equippedLoadout[selectedCharacter];
  const heroName = CHARACTER_MAP[selectedCharacter].name;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // Clear inline shortfall warning when switching tabs
  useEffect(() => {
    setErrorMsg(null);
  }, [tab]);

  const triggerInsufficient = (key: string, cost: number) => {
    const { shortfall } = checkAffordability(save.goldRelics, cost);
    setErrorMsg({ key, text: `Need ${shortfall.toLocaleString()} more Relics` });
    setShakeKey(null);
    // Restart animation cleanly on repeated clicks
    requestAnimationFrame(() => setShakeKey(key));
    templeAudio.playClick();
  };

  const handleCosmeticPurchase = (
    key: string,
    category: 'outfit' | 'gear' | 'trail',
    id: OutfitId | GearId | TrailId,
    cost: number,
  ) => {
    if (save.goldRelics < cost) {
      triggerInsufficient(key, cost);
      return;
    }
    const ok = onBuyCosmetic(category, id);
    if (ok) {
      setErrorMsg(null);
      templeAudio.playPurchase();
    } else {
      triggerInsufficient(key, cost);
    }
  };

  const handleUpgradePurchase = (type: PowerUpType, cost: number) => {
    const key = `up_${type}`;
    if (save.goldRelics < cost) {
      triggerInsufficient(key, cost);
      return;
    }
    if (onBuyUpgrade(type)) {
      setErrorMsg(null);
      templeAudio.playPurchase();
    } else {
      triggerInsufficient(key, cost);
    }
  };

  const handleConsumablePurchase = (id: ConsumableId, cost: number) => {
    const key = `cons_${id}`;
    if (save.goldRelics < cost) {
      triggerInsufficient(key, cost);
      return;
    }
    if (onBuyConsumable(id)) {
      setErrorMsg(null);
      templeAudio.playPurchase();
    } else {
      triggerInsufficient(key, cost);
    }
  };

  const tabs: Array<{ id: StoreTab; label: string }> = [
    { id: 'outfits', label: 'OUTFITS' },
    { id: 'gear', label: 'GEAR' },
    { id: 'trails', label: 'TRAILS' },
    { id: 'upgrades', label: 'UPGRADES' },
  ];

  // Live try-on preview footer CTA for locked cosmetic items
  const previewOutfit = OUTFITS.find((o) => o.id === previewLoadout.outfitId);
  const previewGear = GEAR_ITEMS.find((g) => g.id === previewLoadout.gearId);
  const previewTrail = TRAIL_ITEMS.find((t) => t.id === previewLoadout.trailId);

  const previewedLocked =
    tab === 'outfits' && previewOutfit && !save.ownedOutfits.includes(previewOutfit.id)
      ? { category: 'outfit' as const, id: previewOutfit.id, name: previewOutfit.name, cost: previewOutfit.cost, key: `outfit_${previewOutfit.id}` }
      : tab === 'gear' && previewGear && !save.ownedGear.includes(previewGear.id)
      ? { category: 'gear' as const, id: previewGear.id, name: previewGear.name, cost: previewGear.cost, key: `gear_${previewGear.id}` }
      : tab === 'trails' && previewTrail && !save.ownedTrails.includes(previewTrail.id)
      ? { category: 'trail' as const, id: previewTrail.id, name: previewTrail.name, cost: previewTrail.cost, key: `trail_${previewTrail.id}` }
      : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Relic Store"
      className="fixed inset-x-0 bottom-0 z-[60] flex flex-col lg:inset-y-0 lg:left-auto lg:right-0 lg:w-[400px] lg:max-w-[92vw] pointer-events-auto"
    >
      {/* Mobile bottom sheet (~52% height) / Desktop full-height right side panel */}
      <div
        className="flex flex-col h-[52dvh] max-h-[54dvh] lg:h-full lg:max-h-none w-full rounded-t-2xl lg:rounded-none lg:rounded-l-2xl border-t-2 border-x lg:border-x-0 lg:border-t-0 lg:border-l-2 border-primary/55 shadow-2xl overflow-hidden"
        style={{
          backgroundColor: '#0B1310',
          paddingBottom: 'max(10px, env(safe-area-inset-bottom))',
        }}
      >
        {/* Header: Title + Gold Relics Balance Pill + Close Button */}
        <header className="shrink-0 flex items-center justify-between gap-2 px-4 pt-3 pb-2 border-b border-outline-variant/80">
          <div className="flex flex-col min-w-0">
            <h2 className="font-headline font-bold text-base sm:text-lg tracking-[0.12em] text-primary leading-tight">
              RELIC STORE
            </h2>
            <span className="font-label text-[10px] sm:text-xs text-on-surface-variant tracking-wide truncate">
              Previewing on {heroName}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              role="status"
              aria-label={`Gold Relics balance ${save.goldRelics.toLocaleString()}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-primary/60 bg-surface-container text-primary shadow-inner whitespace-nowrap"
            >
              <Coins className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="font-label font-bold text-xs sm:text-sm tabular-nums">
                {save.goldRelics.toLocaleString()}
              </span>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Relic Store"
              className="inline-flex items-center justify-center w-8 h-8 rounded-full border border-outline-variant bg-surface-container text-on-surface hover:border-primary hover:text-primary active:scale-95 transition-transform cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* 4 Category Tabs */}
        <nav
          aria-label="Store Categories"
          className="shrink-0 grid grid-cols-4 gap-1 px-3 py-2 border-b border-outline-variant/60 bg-surface-container-lowest/70"
        >
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  templeAudio.playClick();
                  setTab(t.id);
                }}
                className={`py-1.5 px-1 rounded-lg font-label font-bold text-[10px] sm:text-xs tracking-wider cursor-pointer transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-primary text-on-primary shadow-md'
                    : 'bg-surface-container/70 text-on-surface-variant border border-outline-variant/60 hover:text-on-surface hover:border-primary/40'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </nav>

        {/* Scrollable Catalog Content */}
        <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2.5 space-y-2">
          {tab === 'outfits' &&
            OUTFITS.map((outfit) => {
              const owned = save.ownedOutfits.includes(outfit.id);
              const isEquipped = equipped.outfitId === outfit.id;
              const isPreviewing = previewLoadout.outfitId === outfit.id;
              const itemKey = `outfit_${outfit.id}`;
              const isErr = errorMsg?.key === itemKey;
              return (
                <div
                  key={outfit.id}
                  onClick={() => {
                    onPreviewChange({ outfitId: outfit.id });
                    if (owned && !isEquipped) {
                      onEquipCosmetic('outfit', outfit.id);
                      templeAudio.playEquip();
                    } else if (!owned) {
                      templeAudio.playClick();
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onPreviewChange({ outfitId: outfit.id });
                      if (owned && !isEquipped) {
                        onEquipCosmetic('outfit', outfit.id);
                        templeAudio.playEquip();
                      }
                    }
                  }}
                  className={`rounded-xl p-2.5 border transition-colors cursor-pointer flex items-center gap-3 ${
                    isEquipped
                      ? 'border-secondary bg-surface-container shadow-md shadow-secondary/10'
                      : isPreviewing
                      ? 'border-primary bg-surface-container shadow-md shadow-primary/15'
                      : 'border-outline-variant bg-surface-container/75 hover:border-primary/50'
                  }`}
                >
                  {/* Color swatch preview */}
                  <div
                    className="w-10 h-10 rounded-lg border border-outline-variant shrink-0 relative overflow-hidden"
                    style={{ backgroundColor: outfit.swatchPrimary }}
                  >
                    <div
                      className="absolute inset-x-0 bottom-0 h-3"
                      style={{ backgroundColor: outfit.swatchAccent }}
                    />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-headline font-bold text-xs sm:text-sm text-on-surface truncate">
                        {outfit.name}
                      </span>
                      {isEquipped && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-secondary/20 border border-secondary/60 text-secondary text-[9px] font-label font-bold tracking-wider shrink-0">
                          <Check className="w-2.5 h-2.5" aria-hidden="true" />
                          EQUIPPED
                        </span>
                      )}
                    </div>
                    <p className="font-label text-[11px] text-on-surface-variant leading-snug line-clamp-1">
                      {outfit.description}
                    </p>
                    {isErr && (
                      <p className="font-label text-[10px] font-semibold text-error mt-0.5">
                        {errorMsg.text}
                      </p>
                    )}
                  </div>

                  <div className="shrink-0">
                    {owned ? (
                      isEquipped ? (
                        <span className="text-[10px] font-label font-semibold text-secondary px-2">
                          ACTIVE
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-surface-container-high border border-primary/50 text-primary text-[10px] font-label font-bold tracking-wider">
                          EQUIP
                        </span>
                      )
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPreviewChange({ outfitId: outfit.id });
                          handleCosmeticPurchase(itemKey, 'outfit', outfit.id, outfit.cost);
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-label font-bold text-[10px] tabular-nums cursor-pointer border transition-colors ${
                          save.goldRelics >= outfit.cost
                            ? 'bg-primary text-on-primary border-primary hover:brightness-110'
                            : 'bg-surface-container-lowest text-on-surface-variant border-outline-variant hover:border-error/60'
                        } ${shakeKey === itemKey ? 'animate-btn-shake' : ''}`}
                      >
                        <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>{outfit.cost.toLocaleString()}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

          {tab === 'gear' &&
            GEAR_ITEMS.map((gear) => {
              const owned = save.ownedGear.includes(gear.id);
              const isEquipped = equipped.gearId === gear.id;
              const isPreviewing = previewLoadout.gearId === gear.id;
              const itemKey = `gear_${gear.id}`;
              const isErr = errorMsg?.key === itemKey;
              return (
                <div
                  key={gear.id}
                  onClick={() => {
                    onPreviewChange({ gearId: gear.id });
                    if (owned && !isEquipped) {
                      onEquipCosmetic('gear', gear.id);
                      templeAudio.playEquip();
                    } else if (!owned) {
                      templeAudio.playClick();
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onPreviewChange({ gearId: gear.id });
                      if (owned && !isEquipped) {
                        onEquipCosmetic('gear', gear.id);
                        templeAudio.playEquip();
                      }
                    }
                  }}
                  className={`rounded-xl p-2.5 border transition-colors cursor-pointer flex items-center gap-3 ${
                    isEquipped
                      ? 'border-secondary bg-surface-container shadow-md shadow-secondary/10'
                      : isPreviewing
                      ? 'border-primary bg-surface-container shadow-md shadow-primary/15'
                      : 'border-outline-variant bg-surface-container/75 hover:border-primary/50'
                  }`}
                >
                  <div
                    className="w-10 h-10 rounded-lg border border-outline-variant bg-surface-container-lowest flex items-center justify-center shrink-0"
                    style={{ color: gear.accentColor }}
                  >
                    <GearIcon id={gear.id} className="w-5 h-5" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-headline font-bold text-xs sm:text-sm text-on-surface truncate">
                        {gear.name}
                      </span>
                      {isEquipped && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-secondary/20 border border-secondary/60 text-secondary text-[9px] font-label font-bold tracking-wider shrink-0">
                          <Check className="w-2.5 h-2.5" aria-hidden="true" />
                          EQUIPPED
                        </span>
                      )}
                    </div>
                    <p className="font-label text-[11px] text-on-surface-variant leading-snug line-clamp-1">
                      {gear.description}
                    </p>
                    {isErr && (
                      <p className="font-label text-[10px] font-semibold text-error mt-0.5">
                        {errorMsg.text}
                      </p>
                    )}
                  </div>

                  <div className="shrink-0">
                    {owned ? (
                      isEquipped ? (
                        <span className="text-[10px] font-label font-semibold text-secondary px-2">
                          ACTIVE
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-surface-container-high border border-primary/50 text-primary text-[10px] font-label font-bold tracking-wider">
                          EQUIP
                        </span>
                      )
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPreviewChange({ gearId: gear.id });
                          handleCosmeticPurchase(itemKey, 'gear', gear.id, gear.cost);
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-label font-bold text-[10px] tabular-nums cursor-pointer border transition-colors ${
                          save.goldRelics >= gear.cost
                            ? 'bg-primary text-on-primary border-primary hover:brightness-110'
                            : 'bg-surface-container-lowest text-on-surface-variant border-outline-variant hover:border-error/60'
                        } ${shakeKey === itemKey ? 'animate-btn-shake' : ''}`}
                      >
                        <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>{gear.cost.toLocaleString()}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

          {tab === 'trails' &&
            TRAIL_ITEMS.map((trail) => {
              const owned = save.ownedTrails.includes(trail.id);
              const isEquipped = equipped.trailId === trail.id;
              const isPreviewing = previewLoadout.trailId === trail.id;
              const itemKey = `trail_${trail.id}`;
              const isErr = errorMsg?.key === itemKey;
              return (
                <div
                  key={trail.id}
                  onClick={() => {
                    onPreviewChange({ trailId: trail.id });
                    if (owned && !isEquipped) {
                      onEquipCosmetic('trail', trail.id);
                      templeAudio.playEquip();
                    } else if (!owned) {
                      templeAudio.playClick();
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onPreviewChange({ trailId: trail.id });
                      if (owned && !isEquipped) {
                        onEquipCosmetic('trail', trail.id);
                        templeAudio.playEquip();
                      }
                    }
                  }}
                  className={`rounded-xl p-2.5 border transition-colors cursor-pointer flex items-center gap-3 ${
                    isEquipped
                      ? 'border-secondary bg-surface-container shadow-md shadow-secondary/10'
                      : isPreviewing
                      ? 'border-primary bg-surface-container shadow-md shadow-primary/15'
                      : 'border-outline-variant bg-surface-container/75 hover:border-primary/50'
                  }`}
                >
                  <div className="w-10 h-10 rounded-lg border border-outline-variant bg-surface-container-lowest flex items-center justify-center shrink-0">
                    <span
                      className="w-4 h-4 rounded-full shadow-lg"
                      style={{
                        backgroundColor: trail.swatchHex,
                        boxShadow: `0 0 12px ${trail.swatchHex}`,
                      }}
                    />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-headline font-bold text-xs sm:text-sm text-on-surface truncate">
                        {trail.name}
                      </span>
                      {isEquipped && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-secondary/20 border border-secondary/60 text-secondary text-[9px] font-label font-bold tracking-wider shrink-0">
                          <Check className="w-2.5 h-2.5" aria-hidden="true" />
                          EQUIPPED
                        </span>
                      )}
                    </div>
                    <p className="font-label text-[11px] text-on-surface-variant leading-snug line-clamp-1">
                      {trail.description}
                    </p>
                    {isErr && (
                      <p className="font-label text-[10px] font-semibold text-error mt-0.5">
                        {errorMsg.text}
                      </p>
                    )}
                  </div>

                  <div className="shrink-0">
                    {owned ? (
                      isEquipped ? (
                        <span className="text-[10px] font-label font-semibold text-secondary px-2">
                          ACTIVE
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-surface-container-high border border-primary/50 text-primary text-[10px] font-label font-bold tracking-wider">
                          EQUIP
                        </span>
                      )
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPreviewChange({ trailId: trail.id });
                          handleCosmeticPurchase(itemKey, 'trail', trail.id, trail.cost);
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-label font-bold text-[10px] tabular-nums cursor-pointer border transition-colors ${
                          save.goldRelics >= trail.cost
                            ? 'bg-primary text-on-primary border-primary hover:brightness-110'
                            : 'bg-surface-container-lowest text-on-surface-variant border-outline-variant hover:border-error/60'
                        } ${shakeKey === itemKey ? 'animate-btn-shake' : ''}`}
                      >
                        <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>{trail.cost.toLocaleString()}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

          {tab === 'upgrades' && (
            <div className="space-y-3">
              {/* Permanent Power-Up Upgrades (Lv 1 -> Lv 5) */}
              <div className="space-y-2">
                <div className="text-[10px] font-label font-bold tracking-[0.14em] text-primary px-0.5">
                  POWER-UP DURATION (+2s PER LEVEL)
                </div>
                {POWER_UP_ORDER.map((type) => {
                  const meta = POWER_UP_META[type];
                  const level = save.powerUpLevels[type] ?? 1;
                  const nextCost = getNextUpgradeCost(level);
                  const totalBonus = getPowerUpLevelBonusSec(level);
                  const itemKey = `up_${type}`;
                  const isErr = errorMsg?.key === itemKey;
                  return (
                    <div
                      key={type}
                      className="rounded-xl p-2.5 border border-outline-variant bg-surface-container/80 flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-surface-container-lowest border border-outline-variant flex items-center justify-center shrink-0">
                            <PowerUpIcon type={type} className={`w-4 h-4 ${meta.colorClass}`} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-headline font-bold text-xs text-on-surface truncate">
                                {meta.label}
                              </span>
                              <span className="text-[10px] font-label font-semibold text-secondary">
                                Lv {level}/{MAX_POWER_UP_LEVEL}
                              </span>
                            </div>
                            <span className="text-[10px] font-label text-on-surface-variant">
                              Base {meta.baseDuration}s{totalBonus > 0 ? ` (+${totalBonus}s)` : ''}
                            </span>
                          </div>
                        </div>

                        {nextCost !== null ? (
                          <button
                            type="button"
                            onClick={() => handleUpgradePurchase(type, nextCost)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-label font-bold text-[10px] tabular-nums cursor-pointer border shrink-0 transition-colors ${
                              save.goldRelics >= nextCost
                                ? 'bg-primary text-on-primary border-primary hover:brightness-110'
                                : 'bg-surface-container-lowest text-on-surface-variant border-outline-variant hover:border-error/60'
                            } ${shakeKey === itemKey ? 'animate-btn-shake' : ''}`}
                          >
                            <Coins className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>{nextCost.toLocaleString()}</span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 px-2 py-1 rounded-full bg-secondary/20 border border-secondary/60 text-secondary text-[10px] font-label font-bold shrink-0">
                            <Check className="w-3 h-3" aria-hidden="true" />
                            MAX
                          </span>
                        )}
                      </div>

                      {/* Segmented Level Progress Bar */}
                      <div className="grid grid-cols-5 gap-1">
                        {Array.from({ length: MAX_POWER_UP_LEVEL }).map((_, idx) => (
                          <div
                            key={idx}
                            className={`h-1.5 rounded-full ${
                              idx < level ? 'bg-primary' : 'bg-surface-container-lowest border border-outline-variant/60'
                            }`}
                          />
                        ))}
                      </div>

                      {isErr && (
                        <p className="font-label text-[10px] font-semibold text-error">
                          {errorMsg.text}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Single-Run Consumables */}
              <div className="space-y-2 pt-1">
                <div className="text-[10px] font-label font-bold tracking-[0.14em] text-secondary px-0.5">
                  RUN CONSUMABLES
                </div>
                {CONSUMABLES.map((item) => {
                  const qty = save.consumables[item.id] ?? 0;
                  const itemKey = `cons_${item.id}`;
                  const isErr = errorMsg?.key === itemKey;
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl p-2.5 border border-outline-variant bg-surface-container/80 flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-9 h-9 rounded-lg bg-surface-container-lowest border border-outline-variant flex items-center justify-center shrink-0"
                          style={{ color: item.accentColor }}
                        >
                          <ConsumableIcon id={item.id} className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-headline font-bold text-xs text-on-surface truncate">
                              {item.name}
                            </span>
                            <span className="px-1.5 py-0.5 rounded-full bg-surface-container-lowest border border-outline-variant text-[9px] font-label font-bold text-on-surface-variant tabular-nums shrink-0">
                              x{qty}
                            </span>
                          </div>
                          <p className="font-label text-[10px] text-on-surface-variant leading-snug line-clamp-1">
                            {item.description}
                          </p>
                          {isErr && (
                            <p className="font-label text-[10px] font-semibold text-error mt-0.5">
                              {errorMsg.text}
                            </p>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleConsumablePurchase(item.id, item.cost)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-label font-bold text-[10px] tabular-nums cursor-pointer border shrink-0 transition-colors ${
                          save.goldRelics >= item.cost
                            ? 'bg-primary text-on-primary border-primary hover:brightness-110'
                            : 'bg-surface-container-lowest text-on-surface-variant border-outline-variant hover:border-error/60'
                        } ${shakeKey === itemKey ? 'animate-btn-shake' : ''}`}
                      >
                        <Coins className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>{item.cost.toLocaleString()}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Live Try-On Buy CTA when previewing a locked item */}
        {previewedLocked && (
          <footer className="shrink-0 px-3 pt-2 border-t border-outline-variant/80 bg-surface-container-lowest/90">
            <button
              type="button"
              onClick={() =>
                handleCosmeticPurchase(
                  previewedLocked.key,
                  previewedLocked.category,
                  previewedLocked.id,
                  previewedLocked.cost,
                )
              }
              className={`w-full py-2.5 px-4 rounded-xl font-headline font-bold text-xs sm:text-sm tracking-wider flex items-center justify-center gap-2 cursor-pointer border transition-colors ${
                save.goldRelics >= previewedLocked.cost
                  ? 'bg-primary text-on-primary border-primary-container play-bevel hover:brightness-110'
                  : 'bg-surface-container text-on-surface-variant border-outline-variant hover:border-error/60'
              } ${shakeKey === previewedLocked.key ? 'animate-btn-shake' : ''}`}
            >
              <Coins className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">
                BUY FOR {previewedLocked.cost.toLocaleString()} RELICS
              </span>
            </button>
            {errorMsg?.key === previewedLocked.key && (
              <p className="text-center font-label text-[11px] font-semibold text-error pt-1">
                {errorMsg.text}
              </p>
            )}
          </footer>
        )}
      </div>
    </div>
  );
}
