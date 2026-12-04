import { useCallback, useEffect, useRef, useState } from 'react';
import { BattleHud } from './components/BattleHud';
import { HangarModal } from './components/HangarModal';
import { GameOverModal, PauseModal } from './components/StatusModals';
import { TitleOverlay } from './components/TitleOverlay';
import type { BattlefieldController } from './game/babylonScene';
import { LEVELS } from './game/levels';
import { qualityProfileToGraphicsSettings } from './game/performance/EnvironmentQuality';
import {
  LIVERY_PRESETS,
  type AmmoType,
  type CameraMode,
  type GraphicsSettings,
  type HudSnapshot,
  type TankLivery,
  type TankUpgrades,
  type WorldQualityTier,
} from './game/types';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<BattlefieldController | null>(null);

  const defaultLevelId = LEVELS.find((l) => l.id === 'pacific-beachhead')?.id ?? LEVELS[0].id;
  const [selectedLevelId, setSelectedLevelId] = useState<string>(defaultLevelId);
  const [livery, setLivery] = useState<TankLivery>(LIVERY_PRESETS[0]);
  const [upgrades, setUpgrades] = useState<TankUpgrades>({
    armorLevel: 1,
    barrelLevel: 1,
    engineLevel: 0,
    ballisticsLevel: 1,
  });
  const [showHangar, setShowHangar] = useState(false);
  const [graphics, setGraphics] = useState<GraphicsSettings>(() =>
    qualityProfileToGraphicsSettings('medium', false)
  );

  const [hud, setHud] = useState<HudSnapshot | null>(null);

  // Mount Babylon.js engine and scene after first paint
  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';
    const initialLevel = params.get('level') ?? defaultLevelId;
    const validLevel = LEVELS.some((l) => l.id === initialLevel) ? initialLevel : defaultLevelId;
    setSelectedLevelId(validLevel);

    const initialPhase = autostart ? 'playing' : 'title';
    document.body.dataset.state = initialPhase;

    const initBabylon = async () => {
      try {
        const mod = await import('./game/babylonScene');
        if (cancelled || !canvasRef.current) return;
        const ctrl = new mod.BattlefieldController(canvasRef.current, livery, upgrades, (snapshot) => {
          if (!cancelled) setHud(snapshot);
        });
        controllerRef.current = ctrl;
        await ctrl.init(initialPhase, validLevel);
      } catch (err) {
        console.error('[App] Failed to load Babylon controller:', err);
      }
    };

    if (autostart) {
      void initBabylon();
    } else {
      requestAnimationFrame(() => {
        setTimeout(() => {
          if (!cancelled) void initBabylon();
        }, 40);
      });
    }

    return () => {
      cancelled = true;
      if (controllerRef.current) {
        controllerRef.current.dispose();
        controllerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (hud?.phase === 'playing') {
      canvasRef.current?.focus();
    }
  }, [hud?.phase]);

  const handleSelectLevel = useCallback((id: string) => {
    setSelectedLevelId(id);
    controllerRef.current?.loadLevel(id, 'title');
  }, []);

  const handleStartBattle = useCallback(() => {
    setShowHangar(false);
    (document.activeElement as HTMLElement | null)?.blur?.();
    controllerRef.current?.startGame(selectedLevelId, livery, upgrades);
    requestAnimationFrame(() => {
      canvasRef.current?.focus();
    });
  }, [selectedLevelId, livery, upgrades]);

  const handleChangeLivery = useCallback(
    (next: TankLivery) => {
      setLivery(next);
      controllerRef.current?.updateCustomizations(next, upgrades);
    },
    [upgrades]
  );

  const handleChangeUpgrades = useCallback(
    (next: TankUpgrades) => {
      setUpgrades(next);
      controllerRef.current?.updateCustomizations(livery, next);
    },
    [livery]
  );

  const handleUpdateGraphics = useCallback((next: GraphicsSettings) => {
    setGraphics(next);
    controllerRef.current?.applyGraphicsSettings(next);
  }, []);

  const handlePauseToggle = useCallback(() => {
    const phase = hud?.phase ?? 'title';
    if (phase === 'playing') {
      controllerRef.current?.setPhase('paused');
    } else if (phase === 'paused') {
      controllerRef.current?.setPhase('playing');
      canvasRef.current?.focus();
    }
  }, [hud?.phase]);

  // Global keyboard shortcuts for Title start and Pause toggle
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const phase = hud?.phase ?? 'title';
      if (phase === 'title' && !showHangar && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        handleStartBattle();
      } else if ((phase === 'playing' || phase === 'paused') && (e.code === 'Escape' || e.code === 'KeyP')) {
        e.preventDefault();
        handlePauseToggle();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hud?.phase, showHangar, handleStartBattle, handlePauseToggle]);

  const activeLevel = LEVELS.find((l) => l.id === (hud?.levelId ?? selectedLevelId)) ?? LEVELS[0];
  const currentIdx = LEVELS.findIndex((l) => l.id === activeLevel.id);
  const nextLevel = currentIdx >= 0 && currentIdx + 1 < LEVELS.length ? LEVELS[currentIdx + 1] : null;
  const phase = hud?.phase ?? 'title';

  return (
    <main className="relative w-full h-full min-h-0 min-w-0 overflow-hidden bg-stone-950">
      <canvas
        ref={canvasRef}
        data-testid="battlefield-canvas"
        width="1280"
        height="720"
        tabIndex={0}
        className="block w-full h-full outline-none"
      />

      {hud?.engineError && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-6 bg-stone-950/95"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="webgl2-error-heading"
        >
          <div className="max-w-md w-full bg-stone-900 border border-rose-500/40 rounded-lg p-6 text-stone-100 shadow-2xl">
            <h1 id="webgl2-error-heading" className="font-display-tactical text-xl font-bold uppercase text-rose-400">
              WebGL2 Graphics Required
            </h1>
            <p className="text-sm text-stone-300 mt-2 leading-relaxed">
              {hud.engineError}
            </p>
          </div>
        </div>
      )}

      {!hud?.engineError && phase === 'title' && (
        <TitleOverlay
          levels={LEVELS}
          selectedLevelId={selectedLevelId}
          onSelectLevel={handleSelectLevel}
          onStartBattle={handleStartBattle}
          onOpenHangar={() => setShowHangar(true)}
          livery={livery}
          upgrades={upgrades}
        />
      )}

      {showHangar && phase === 'title' && (
        <HangarModal
          livery={livery}
          upgrades={upgrades}
          onChangeLivery={handleChangeLivery}
          onChangeUpgrades={handleChangeUpgrades}
          onClose={() => setShowHangar(false)}
        />
      )}

      {phase === 'playing' && hud && (
        <BattleHud
          hud={hud}
          level={activeLevel}
          onSelectAmmo={(ammo: AmmoType) => controllerRef.current?.selectAmmo(ammo)}
          onSetCameraMode={(mode: CameraMode) => controllerRef.current?.setCameraMode(mode)}
          onToggleTrackProjectile={() =>
            controllerRef.current?.setTrackProjectile(!hud.trackProjectile)
          }
          onSetAim={(pitchDeg, power, yawDeg) =>
            controllerRef.current?.setAimControls(pitchDeg, power, yawDeg)
          }
          onFire={() => controllerRef.current?.fireCurrentTank()}
          onToggleMute={() => controllerRef.current?.toggleMute()}
          onPause={() => controllerRef.current?.setPhase('paused')}
          onSetWeatherPreset={(preset, duration) =>
            controllerRef.current?.setWeatherPreset(preset, duration)
          }
          onSetTimeOfDay={(tod) => controllerRef.current?.setTimeOfDay(tod)}
          onUpdateEnvironmentSettings={(next) =>
            controllerRef.current?.updateEnvironmentSettings(next)
          }
          onUpdateEnvironmentOverrides={(next) =>
            controllerRef.current?.updateEnvironmentOverrides(next)
          }
          onFastForwardEnvironment={(sec) =>
            controllerRef.current?.fastForwardEnvironment(sec)
          }
          onResetEnvironmentState={() => controllerRef.current?.resetEnvironmentState()}
          onUpdateStudioSection={(section, patch) =>
            controllerRef.current?.updateStudioSection(section, patch)
          }
          onResetStudioSection={(section) =>
            controllerRef.current?.resetStudioSection(section)
          }
          onResetFullStudio={() => controllerRef.current?.resetFullStudio()}
          onSetQualityTier={(tier) => controllerRef.current?.setQualityTier(tier)}
          onExportStudioPreset={() => controllerRef.current?.exportStudioPreset() ?? null}
          onApplyFullStudioPreset={(payload) =>
            controllerRef.current?.applyFullStudioPreset(payload)
          }
          onSetFreeCameraPreview={(active) =>
            controllerRef.current?.setFreeCameraPreview(active)
          }
        />
      )}

      {phase === 'paused' && hud && (
        <PauseModal
          graphics={hud.resolvedGraphics ?? graphics}
          engineBackend={hud.engineBackend}
          qualityTier={hud.qualityTier ?? 'medium'}
          renderDiagnostics={hud.renderDiagnostics}
          onUpdateGraphics={handleUpdateGraphics}
          onSelectQualityTier={(tier: WorldQualityTier) => {
            setGraphics(qualityProfileToGraphicsSettings(tier, false));
            controllerRef.current?.setQualityTier(tier);
          }}
          onResume={() => {
            controllerRef.current?.setPhase('playing');
            canvasRef.current?.focus();
          }}
          onRestart={() => controllerRef.current?.startGame(activeLevel.id, livery, upgrades)}
          onTitle={() => controllerRef.current?.loadLevel(activeLevel.id, 'title')}
        />
      )}

      {phase === 'gameover' && hud?.stats && (
        <GameOverModal
          stats={hud.stats}
          hasNextLevel={Boolean(nextLevel)}
          onPlayAgain={() => controllerRef.current?.startGame(activeLevel.id, livery, upgrades)}
          onNextLevel={() => {
            if (nextLevel) {
              setSelectedLevelId(nextLevel.id);
              controllerRef.current?.startGame(nextLevel.id, livery, upgrades);
            }
          }}
          onTitle={() => controllerRef.current?.loadLevel(activeLevel.id, 'title')}
        />
      )}
    </main>
  );
}
