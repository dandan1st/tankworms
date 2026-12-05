import { useState, useEffect } from 'react';
import { Volume2, VolumeX, Pause, Crosshair, CloudSun } from 'lucide-react';
import type { TimeOfDayPreset } from '../game/atmosphere/SunSystem';
import type {
  WeatherOverrideParams,
  WeatherReactionSettings,
} from '../game/environment/SurfaceStateManager';
import { AMMO_SPECS, type AmmoType, type CameraMode, type HudSnapshot, type LevelConfig } from '../game/types';
import type { WeatherPresetId } from '../game/world/WorldState';
import type {
  EnvironmentStudioConfig,
  StudioSectionKey,
  FullStudioPresetPayload,
} from '../game/world/StudioConfig';
import type { WorldQualityTier } from '../game/world/WorldConfig';
import { WorldWeatherEditor } from './WorldWeatherEditor';

interface BattleHudProps {
  hud: HudSnapshot;
  level: LevelConfig;
  onSelectAmmo: (ammo: AmmoType) => void;
  onSetCameraMode: (mode: CameraMode) => void;
  onToggleTrackProjectile: () => void;
  onSetAim: (pitchDeg?: number, power?: number, turretYawDeg?: number) => void;
  onFire: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onSetWeatherPreset: (preset: WeatherPresetId, durationSeconds?: number) => void;
  onSetTimeOfDay: (timeOfDay: TimeOfDayPreset) => void;
  onUpdateEnvironmentSettings: (next: Partial<WeatherReactionSettings>) => void;
  onUpdateEnvironmentOverrides: (next: Partial<WeatherOverrideParams>) => void;
  onFastForwardEnvironment: (seconds?: number) => void;
  onResetEnvironmentState: () => void;
  onUpdateStudioSection?: <K extends StudioSectionKey>(
    section: K,
    patch: Partial<EnvironmentStudioConfig[K]>
  ) => void;
  onResetStudioSection?: (section: StudioSectionKey) => void;
  onResetFullStudio?: () => void;
  onSetQualityTier?: (tier: WorldQualityTier) => void;
  onExportStudioPreset?: () => FullStudioPresetPayload | null;
  onApplyFullStudioPreset?: (payload: FullStudioPresetPayload) => void;
  onSetFreeCameraPreview?: (active: boolean) => void;
}

const AMMO_ORDER: AmmoType[] = ['he', 'ap', 'cluster', 'smoke', 'airstrike'];

export function BattleHud({
  hud,
  level,
  onSelectAmmo,
  onSetCameraMode,
  onToggleTrackProjectile,
  onSetAim,
  onFire,
  onToggleMute,
  onPause,
  onSetWeatherPreset,
  onSetTimeOfDay,
  onUpdateEnvironmentSettings,
  onUpdateEnvironmentOverrides,
  onFastForwardEnvironment,
  onResetEnvironmentState,
  onUpdateStudioSection,
  onResetStudioSection,
  onResetFullStudio,
  onSetQualityTier,
  onExportStudioPreset,
  onApplyFullStudioPreset,
  onSetFreeCameraPreview,
}: BattleHudProps) {
  const [showWorldEditor, setShowWorldEditor] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'F10') {
        e.preventDefault();
        setShowWorldEditor((prev) => {
          const next = !prev;
          if (!next && hud.freeCameraActive) {
            onSetFreeCameraPreview?.(false);
          }
          return next;
        });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hud.freeCameraActive, onSetFreeCameraPreview]);
  const allTanks = [...hud.playerTanks, ...hud.enemyTanks];
  const activeTank = allTanks.find((t) => t.id === hud.activeTankId) ?? hud.playerTanks[0];
  const canControl = Boolean(
    activeTank && activeTank.alive && !activeTank.isAI && !hud.isAwaitingImpact
  );

  const pitchDeg = activeTank ? Math.round((activeTank.barrelPitchRad * 180) / Math.PI) : 32;
  const turretYawDeg = activeTank ? Math.round((activeTank.turretYawRad * 180) / Math.PI) : 0;
  const displayPower = hud.chargingPower ?? (activeTank ? Math.round(activeTank.power) : 70);
  const windAbs = Math.abs(hud.weather.windX).toFixed(1);
  const windArrow = hud.weather.windX >= 0 ? '→' : '←';

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4">
      {/* TOP BAR: Squad Vitality + Wind/Weather Telemetry + Camera & Utility Controls */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Compact Squad Status */}
        <div className="pointer-events-auto bg-stone-950/85 border border-white/15 rounded-md px-3.5 py-2.5 min-w-[235px]">
          <div className="flex items-center justify-between text-[11px] text-stone-400 mb-1.5">
            <span className={`${level.typography.titleFontClass} uppercase tracking-wider font-semibold text-stone-200`}>
              {level.name}
            </span>
            <span className="font-mono-telemetry">Turn {hud.turnNumber}</span>
          </div>

          <div className="space-y-1.5">
            {hud.playerTanks.map((t) => {
              const isActive = t.id === hud.activeTankId;
              const pct = Math.max(0, Math.round((t.hp / t.maxHp) * 100));
              return (
                <div key={t.id} className="flex items-center gap-2 text-xs">
                  <span
                    className={`w-20 truncate font-medium ${
                      !t.alive ? 'text-stone-500 line-through' : isActive ? 'text-amber-400' : 'text-stone-200'
                    }`}
                  >
                    {t.name}
                  </span>
                  <div className="flex-1 h-2 bg-stone-800 rounded-sm overflow-hidden">
                    <div
                      className="h-full bg-amber-400 transition-all duration-200"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-8 text-right font-mono-telemetry text-[11px] text-stone-300">
                    {Math.round(t.hp)}
                  </span>
                </div>
              );
            })}

            <div className="border-t border-white/10 my-1" />

            {hud.enemyTanks.map((t) => {
              const isActive = t.id === hud.activeTankId;
              const pct = Math.max(0, Math.round((t.hp / t.maxHp) * 100));
              return (
                <div key={t.id} className="flex items-center gap-2 text-xs">
                  <span
                    className={`w-20 truncate font-medium ${
                      !t.alive ? 'text-stone-500 line-through' : isActive ? 'text-rose-400' : 'text-stone-300'
                    }`}
                  >
                    {t.name}
                  </span>
                  <div className="flex-1 h-2 bg-stone-800 rounded-sm overflow-hidden">
                    <div
                      className="h-full bg-rose-500 transition-all duration-200"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-8 text-right font-mono-telemetry text-[11px] text-stone-300">
                    {Math.round(t.hp)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Top-Center: Active Turn & Dynamic Weather / Wind Compass */}
        <div className="flex flex-col items-center gap-2">
          <div className="bg-stone-950/88 border border-white/15 rounded-md px-5 py-2 flex items-center gap-5 text-xs">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-stone-400">Active Unit</div>
              <div
                className={`text-sm font-semibold ${
                  activeTank?.team === 'player' ? 'text-amber-400' : 'text-rose-400'
                }`}
              >
                {activeTank?.name ?? '—'} {hud.isAITurn ? '(Targeting)' : ''}
              </div>
            </div>

            <div className="h-6 w-px bg-white/15" />

            <div>
              <div className="text-[10px] uppercase tracking-wider text-stone-400">
                {hud.weather.label}
              </div>
              <div className="text-sm font-mono-telemetry font-bold text-sky-300">
                Wind {windArrow} {windAbs} m/s
              </div>
            </div>
          </div>

          {hud.lastEventBanner && (
            <div className="bg-stone-950/90 border border-amber-400/50 text-amber-200 text-xs font-medium px-3.5 py-1.5 rounded">
              {hud.lastEventBanner}
            </div>
          )}
        </div>

        {/* Top-Right: Camera Modes & System Utilities */}
        <div className="pointer-events-auto flex items-center gap-2">
          <div className="flex items-center bg-stone-950/88 border border-white/15 rounded-md p-1 gap-1">
            {(
              [
                { id: 'dynamic', label: 'Dynamic' },
                { id: 'chase', label: 'Tank Cam' },
                { id: 'longshot', label: 'Long Shot' },
              ] as const
            ).map((cam) => (
              <button
                key={cam.id}
                type="button"
                onClick={() => onSetCameraMode(cam.id)}
                className={`px-2.5 py-1.5 text-xs rounded transition-colors cursor-pointer whitespace-nowrap ${
                  hud.cameraMode === cam.id
                    ? 'bg-amber-500 text-stone-950 font-semibold'
                    : 'text-stone-300 hover:text-white'
                }`}
              >
                {cam.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onToggleTrackProjectile}
            aria-pressed={hud.trackProjectile}
            title="Toggle shell flight tracking camera"
            className={`px-2.5 py-2 text-xs rounded-md border flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              hud.trackProjectile
                ? 'bg-stone-900/90 border-amber-400/60 text-amber-300'
                : 'bg-stone-950/85 border-white/15 text-stone-400'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>Track Shot</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              setShowWorldEditor((prev) => {
                const next = !prev;
                if (!next && hud.freeCameraActive) {
                  onSetFreeCameraPreview?.(false);
                }
                return next;
              });
            }}
            aria-expanded={showWorldEditor}
            title="Environment Studio (F10)"
            className={`px-2.5 py-2 text-xs rounded-md border flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition ${
              showWorldEditor
                ? 'bg-amber-500 text-stone-950 border-amber-400 font-bold'
                : 'bg-stone-950/88 border-white/15 text-stone-200 hover:text-white'
            }`}
          >
            <CloudSun className="w-3.5 h-3.5" />
            <span>Studio (F10)</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
            className="p-2 bg-stone-950/88 border border-white/15 rounded-md text-stone-200 hover:text-white cursor-pointer"
          >
            {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Pause game"
            className="p-2 bg-stone-950/88 border border-white/15 rounded-md text-stone-200 hover:text-white cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {showWorldEditor && hud.environment && (
        <WorldWeatherEditor
          weatherPreset={hud.weatherPreset ?? 'sunny'}
          timeOfDay={hud.timeOfDay ?? 'daytime'}
          environment={hud.environment}
          studioConfig={hud.studioConfig}
          diagnostics={hud.diagnostics}
          renderDiagnostics={hud.renderDiagnostics}
          freeCameraActive={hud.freeCameraActive}
          qualityTier={hud.qualityTier}
          onSetWeatherPreset={onSetWeatherPreset}
          onSetTimeOfDay={onSetTimeOfDay}
          onUpdateSettings={onUpdateEnvironmentSettings}
          onUpdateOverrides={onUpdateEnvironmentOverrides}
          onFastForward={onFastForwardEnvironment}
          onResetSurface={onResetEnvironmentState}
          onUpdateStudioSection={onUpdateStudioSection}
          onResetStudioSection={onResetStudioSection}
          onResetFullStudio={onResetFullStudio}
          onSetQualityTier={onSetQualityTier}
          onExportStudioPreset={onExportStudioPreset}
          onApplyFullStudioPreset={onApplyFullStudioPreset}
          onSetFreeCameraPreview={onSetFreeCameraPreview}
          onClose={() => {
            if (hud.freeCameraActive) {
              onSetFreeCameraPreview?.(false);
            }
            setShowWorldEditor(false);
          }}
        />
      )}

      {/* BOTTOM BAR: Firing Console (Left) + 5-Slot Ammo Dock (Center) */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-end justify-between gap-3">
        {/* Bottom-Left: Artillery Ballistic Console */}
        <div className="pointer-events-auto bg-stone-950/88 border border-white/15 rounded-md p-3 w-full lg:w-68">
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="text-stone-400 uppercase tracking-wider text-[10px]">
              Ballistic Controls
            </span>
            <span className="font-mono-telemetry text-stone-300">
              Fuel {activeTank ? Math.round(activeTank.fuel) : 0}/{activeTank?.maxFuel ?? 100} L
            </span>
          </div>

          <div className="space-y-2.5">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="pitch-slider" className="text-stone-300">
                  Elevation
                </label>
                <span className="font-mono-telemetry font-semibold text-amber-400">{pitchDeg}°</span>
              </div>
              <input
                id="pitch-slider"
                type="range"
                min={6}
                max={78}
                value={pitchDeg}
                disabled={!canControl}
                onChange={(e) => onSetAim(Number(e.target.value), undefined, undefined)}
                className="w-full artillery-slider"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="power-slider" className="text-stone-300">
                  Muzzle Power
                </label>
                <span className="font-mono-telemetry font-semibold text-amber-400">{displayPower}%</span>
              </div>
              <input
                id="power-slider"
                type="range"
                min={20}
                max={100}
                value={displayPower}
                disabled={!canControl}
                onChange={(e) => onSetAim(undefined, Number(e.target.value), undefined)}
                className="w-full artillery-slider"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="yaw-slider" className="text-stone-300">
                  Turret Traverse
                </label>
                <span className="font-mono-telemetry text-stone-200">{turretYawDeg}°</span>
              </div>
              <input
                id="yaw-slider"
                type="range"
                min={-180}
                max={180}
                value={Math.max(-180, Math.min(180, turretYawDeg))}
                disabled={!canControl}
                onChange={(e) => onSetAim(undefined, undefined, Number(e.target.value))}
                className="w-full artillery-slider"
              />
            </div>

            <button
              type="button"
              disabled={!canControl}
              onClick={(e) => {
                e.currentTarget.blur();
                onFire();
              }}
              className="w-full py-2.5 mt-1 bg-amber-500 hover:bg-amber-400 disabled:bg-stone-800 disabled:text-stone-500 text-stone-950 font-bold text-xs uppercase tracking-wider rounded transition-colors cursor-pointer"
            >
              {hud.isAwaitingImpact
                ? 'Shell In Flight...'
                : hud.isAITurn
                  ? 'Enemy Turn...'
                  : 'Fire Cannon (Space)'}
            </button>
          </div>
        </div>

        {/* Bottom-Center: 5-Slot Tactical Ammo Loadout Dock */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-2 bg-stone-950/88 border border-white/15 rounded-md p-2">
          {AMMO_ORDER.map((ammoId) => {
            const spec = AMMO_SPECS[ammoId];
            const stock = activeTank ? activeTank.ammoStock[ammoId] : spec.initialStock;
            const selected = activeTank?.selectedAmmo === ammoId;
            const depleted = stock === 0;

            return (
              <button
                key={ammoId}
                type="button"
                disabled={!canControl || depleted}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectAmmo(ammoId);
                }}
                className={`text-left px-3 py-2 rounded border transition-colors min-w-[128px] cursor-pointer disabled:opacity-40 ${
                  selected
                    ? 'bg-stone-800 border-amber-400 text-stone-50'
                    : 'bg-stone-900/70 border-white/10 text-stone-300 hover:border-white/25'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono-telemetry mb-0.5">
                  <span style={{ color: spec.accentHex }}>[{spec.keyBind}]</span>
                  <span className="text-stone-300">{stock < 0 ? '∞' : `x${stock}`}</span>
                </div>
                <div className="text-xs font-semibold truncate">{spec.shortName}</div>
                <div className="text-[10px] text-stone-400 truncate max-w-[138px]">{spec.role}</div>
              </button>
            );
          })}
        </div>

        {/* Right spacer to keep Ammo Dock centered on wide viewports */}
        <div className="hidden xl:block w-48" />
      </div>
    </div>
  );
}
