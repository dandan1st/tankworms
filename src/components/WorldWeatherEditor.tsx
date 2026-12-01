import { FastForward, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import type { TimeOfDayPreset } from '../game/atmosphere/SunSystem';
import type {
  SeasonOverride,
  WeatherOverrideParams,
  WeatherReactionSettings,
} from '../game/environment/SurfaceStateManager';
import type { EnvironmentHudSnapshot } from '../game/environment/WeatherEnvironmentInteraction';
import type { WeatherPresetId } from '../game/world/WorldState';

interface WorldWeatherEditorProps {
  weatherPreset: WeatherPresetId;
  timeOfDay: TimeOfDayPreset;
  environment: EnvironmentHudSnapshot;
  onSetWeatherPreset: (preset: WeatherPresetId, durationSeconds?: number) => void;
  onSetTimeOfDay: (timeOfDay: TimeOfDayPreset) => void;
  onUpdateSettings: (next: Partial<WeatherReactionSettings>) => void;
  onUpdateOverrides: (next: Partial<WeatherOverrideParams>) => void;
  onFastForward: (seconds?: number) => void;
  onResetSurface: () => void;
  onClose: () => void;
}

const WEATHER_PRESETS: { id: WeatherPresetId; label: string }[] = [
  { id: 'sunny', label: 'Sunny' },
  { id: 'cloudy', label: 'Cloudy' },
  { id: 'overcast', label: 'Overcast' },
  { id: 'rainy', label: 'Rainy' },
  { id: 'stormy', label: 'Stormy' },
  { id: 'snowy', label: 'Snowy' },
  { id: 'hail', label: 'Hailstorm' },
  { id: 'sandstorm', label: 'Sandstorm' },
  { id: 'spring', label: 'Spring' },
  { id: 'summer', label: 'Summer' },
  { id: 'autumn', label: 'Autumn' },
  { id: 'winter', label: 'Winter' },
  { id: 'scorched', label: 'Scorched Drought' },
];

const TIME_PRESETS: { id: TimeOfDayPreset; label: string }[] = [
  { id: 'sunrise', label: 'Sunrise' },
  { id: 'daytime', label: 'Daytime' },
  { id: 'sunset', label: 'Sunset' },
  { id: 'overcast', label: 'Overcast Light' },
];

const SEASON_PRESETS: { id: SeasonOverride; label: string }[] = [
  { id: 'auto', label: 'Auto (Weather / Biome)' },
  { id: 'spring', label: 'Spring Regrowth' },
  { id: 'summer', label: 'Summer Peak' },
  { id: 'autumn', label: 'Autumn Leaf Fall' },
  { id: 'winter', label: 'Winter Freeze' },
  { id: 'drought', label: 'Drought & Arid' },
];

function pct(value: number): string {
  return `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
}

export function WorldWeatherEditor({
  weatherPreset,
  timeOfDay,
  environment,
  onSetWeatherPreset,
  onSetTimeOfDay,
  onUpdateSettings,
  onUpdateOverrides,
  onFastForward,
  onResetSurface,
  onClose,
}: WorldWeatherEditorProps) {
  const { surface, settings, overrides, water } = environment;

  const tempValue = overrides.temperatureOverride ?? Math.round(surface.effectiveTemperatureC);
  const windSpeedValue = overrides.windSpeedOverride ?? 6;
  const windAngleValue = overrides.windAngleDegOverride ?? 0;
  const precipValue = Math.round((overrides.precipitationIntensityOverride ?? 0.5) * 100);
  const freezeValue = Math.round((overrides.freezeOverride ?? surface.iceFreezeProgress) * 100);
  const waterRoughValue =
    settings.waterRoughnessOverride ?? (water ? Number(water.roughness.toFixed(2)) : 0.18);
  const waterAlphaValue =
    settings.waterTransparencyOverride ?? (water ? Number(water.alpha.toFixed(2)) : 0.82);

  return (
    <aside
      aria-label="World and Weather Editor"
      className="pointer-events-auto fixed top-16 right-4 z-20 w-[324px] max-h-[calc(100vh-180px)] flex flex-col bg-stone-950/95 border border-white/15 rounded-md p-3 text-xs text-stone-200 shadow-2xl"
    >
      <div className="shrink-0 space-y-2.5 pb-2.5 border-b border-white/10">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-amber-400" />
            <h2 className="font-semibold uppercase tracking-wider text-stone-100 text-[11px]">
              World &amp; Weather Editor
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close World Editor"
            className="p-1 rounded text-stone-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Surface Simulation Telemetry (always visible) */}
        <div className="grid grid-cols-3 gap-1.5 bg-stone-900/90 border border-white/10 rounded p-2 text-[11px]">
          <div>
            <div className="text-stone-400 text-[10px]">Wetness</div>
            <div className="font-mono-telemetry font-semibold text-sky-300" data-testid="env-wetness">
              {pct(surface.groundWetness)}
            </div>
          </div>
          <div>
            <div className="text-stone-400 text-[10px]">Puddles</div>
            <div className="font-mono-telemetry font-semibold text-cyan-300" data-testid="env-puddles">
              {pct(surface.puddleLevel)}
            </div>
          </div>
          <div>
            <div className="text-stone-400 text-[10px]">Snow</div>
            <div className="font-mono-telemetry font-semibold text-slate-100" data-testid="env-snow">
              {pct(surface.snowAccumulation)}
            </div>
          </div>
          <div>
            <div className="text-stone-400 text-[10px]">Ice Freeze</div>
            <div className="font-mono-telemetry font-semibold text-blue-200" data-testid="env-freeze">
              {pct(surface.iceFreezeProgress)}
            </div>
          </div>
          <div>
            <div className="text-stone-400 text-[10px]">Sand Drift</div>
            <div className="font-mono-telemetry font-semibold text-amber-300" data-testid="env-sand">
              {pct(surface.sandDeposition)}
            </div>
          </div>
          <div>
            <div className="text-stone-400 text-[10px]">Dryness</div>
            <div className="font-mono-telemetry font-semibold text-orange-300" data-testid="env-dryness">
              {pct(surface.soilDryness)}
            </div>
          </div>
        </div>
      </div>

      {/* Scrollable Middle Controls */}
      <div className="flex-1 overflow-y-auto py-2.5 pr-1 space-y-3">
      {/* Presets: Weather, Time of Day, Season */}
      <div className="space-y-2">
        <div>
          <label htmlFor="editor-weather-preset" className="block text-[11px] text-stone-400 mb-1">
            Weather Preset
          </label>
          <select
            id="editor-weather-preset"
            value={weatherPreset}
            onChange={(e) => onSetWeatherPreset(e.target.value as WeatherPresetId, 0.8)}
            className="w-full bg-stone-900 border border-white/15 rounded px-2.5 py-1.5 text-xs text-stone-100"
          >
            {WEATHER_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="editor-time-of-day" className="block text-[11px] text-stone-400 mb-1">
              Time of Day
            </label>
            <select
              id="editor-time-of-day"
              value={timeOfDay}
              onChange={(e) => onSetTimeOfDay(e.target.value as TimeOfDayPreset)}
              className="w-full bg-stone-900 border border-white/15 rounded px-2 py-1.5 text-xs text-stone-100"
            >
              {TIME_PRESETS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="editor-season-override" className="block text-[11px] text-stone-400 mb-1">
              Season Override
            </label>
            <select
              id="editor-season-override"
              value={overrides.seasonOverride}
              onChange={(e) =>
                onUpdateOverrides({ seasonOverride: e.target.value as SeasonOverride })
              }
              className="w-full bg-stone-900 border border-white/15 rounded px-2 py-1.5 text-xs text-stone-100"
            >
              {SEASON_PRESETS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Climate & Wind Overrides */}
      <div className="space-y-2 border-t border-white/10 pt-2.5">
        <div className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold">
          Atmosphere &amp; Freeze Overrides
        </div>

        <div>
          <div className="flex items-center justify-between text-[11px] mb-1">
            <label htmlFor="editor-temp-slider" className="text-stone-300">
              Temperature
            </label>
            <div className="flex items-center gap-2">
              <span className="font-mono-telemetry text-amber-300">
                {overrides.temperatureOverride === null ? `Auto (${Math.round(surface.effectiveTemperatureC)}°C)` : `${tempValue}°C`}
              </span>
              {overrides.temperatureOverride !== null && (
                <button
                  type="button"
                  onClick={() => onUpdateOverrides({ temperatureOverride: null })}
                  className="text-[10px] text-stone-400 hover:text-white underline cursor-pointer"
                >
                  Auto
                </button>
              )}
            </div>
          </div>
          <input
            id="editor-temp-slider"
            type="range"
            min={-20}
            max={48}
            step={1}
            value={tempValue}
            onChange={(e) => onUpdateOverrides({ temperatureOverride: Number(e.target.value) })}
            className="w-full artillery-slider"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-[11px] mb-1">
            <label htmlFor="editor-wind-speed" className="text-stone-300">
              Wind Speed
            </label>
            <div className="flex items-center gap-2">
              <span className="font-mono-telemetry text-sky-300">
                {overrides.windSpeedOverride === null ? 'Auto' : `${windSpeedValue} m/s`}
              </span>
              {overrides.windSpeedOverride !== null && (
                <button
                  type="button"
                  onClick={() => onUpdateOverrides({ windSpeedOverride: null })}
                  className="text-[10px] text-stone-400 hover:text-white underline cursor-pointer"
                >
                  Auto
                </button>
              )}
            </div>
          </div>
          <input
            id="editor-wind-speed"
            type="range"
            min={0}
            max={22}
            step={0.5}
            value={windSpeedValue}
            onChange={(e) => onUpdateOverrides({ windSpeedOverride: Number(e.target.value) })}
            className="w-full artillery-slider"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-[11px] mb-1">
            <label htmlFor="editor-wind-angle" className="text-stone-300">
              Wind Angle
            </label>
            <div className="flex items-center gap-2">
              <span className="font-mono-telemetry text-sky-300">
                {overrides.windAngleDegOverride === null ? 'Auto' : `${windAngleValue}°`}
              </span>
              {overrides.windAngleDegOverride !== null && (
                <button
                  type="button"
                  onClick={() => onUpdateOverrides({ windAngleDegOverride: null })}
                  className="text-[10px] text-stone-400 hover:text-white underline cursor-pointer"
                >
                  Auto
                </button>
              )}
            </div>
          </div>
          <input
            id="editor-wind-angle"
            type="range"
            min={0}
            max={360}
            step={5}
            value={windAngleValue}
            onChange={(e) => onUpdateOverrides({ windAngleDegOverride: Number(e.target.value) })}
            className="w-full artillery-slider"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-[11px] mb-1">
            <label htmlFor="editor-precip-slider" className="text-stone-300">
              Precipitation Intensity
            </label>
            <div className="flex items-center gap-2">
              <span className="font-mono-telemetry text-cyan-300">
                {overrides.precipitationIntensityOverride === null ? 'Auto' : `${precipValue}%`}
              </span>
              {overrides.precipitationIntensityOverride !== null && (
                <button
                  type="button"
                  onClick={() => onUpdateOverrides({ precipitationIntensityOverride: null })}
                  className="text-[10px] text-stone-400 hover:text-white underline cursor-pointer"
                >
                  Auto
                </button>
              )}
            </div>
          </div>
          <input
            id="editor-precip-slider"
            type="range"
            min={0}
            max={100}
            step={5}
            value={precipValue}
            onChange={(e) =>
              onUpdateOverrides({ precipitationIntensityOverride: Number(e.target.value) / 100 })
            }
            className="w-full artillery-slider"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-[11px] mb-1">
            <label htmlFor="editor-freeze-slider" className="text-stone-300">
              Ice Freeze Override
            </label>
            <div className="flex items-center gap-2">
              <span className="font-mono-telemetry text-blue-200">
                {overrides.freezeOverride === null ? `Auto (${freezeValue}%)` : `${freezeValue}%`}
              </span>
              {overrides.freezeOverride !== null && (
                <button
                  type="button"
                  onClick={() => onUpdateOverrides({ freezeOverride: null })}
                  className="text-[10px] text-stone-400 hover:text-white underline cursor-pointer"
                >
                  Auto
                </button>
              )}
            </div>
          </div>
          <input
            id="editor-freeze-slider"
            type="range"
            min={0}
            max={100}
            step={2}
            value={freezeValue}
            onChange={(e) => onUpdateOverrides({ freezeOverride: Number(e.target.value) / 100 })}
            className="w-full artillery-slider"
          />
        </div>
      </div>

      {/* Water & Reflections */}
      <div className="space-y-2 border-t border-white/10 pt-2.5">
        <div className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold">
          Water &amp; Surface Optics
        </div>

        <div>
          <div className="flex items-center justify-between text-[11px] mb-1">
            <label htmlFor="editor-water-roughness" className="text-stone-300">
              Water Roughness
            </label>
            <div className="flex items-center gap-2">
              <span className="font-mono-telemetry text-stone-200">
                {settings.waterRoughnessOverride === null ? `Auto (${waterRoughValue})` : waterRoughValue}
              </span>
              {settings.waterRoughnessOverride !== null && (
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ waterRoughnessOverride: null })}
                  className="text-[10px] text-stone-400 hover:text-white underline cursor-pointer"
                >
                  Auto
                </button>
              )}
            </div>
          </div>
          <input
            id="editor-water-roughness"
            type="range"
            min={0.02}
            max={0.85}
            step={0.02}
            value={waterRoughValue}
            onChange={(e) => onUpdateSettings({ waterRoughnessOverride: Number(e.target.value) })}
            className="w-full artillery-slider"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-[11px] mb-1">
            <label htmlFor="editor-water-alpha" className="text-stone-300">
              Water Opacity
            </label>
            <div className="flex items-center gap-2">
              <span className="font-mono-telemetry text-stone-200">
                {settings.waterTransparencyOverride === null ? `Auto (${waterAlphaValue})` : waterAlphaValue}
              </span>
              {settings.waterTransparencyOverride !== null && (
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ waterTransparencyOverride: null })}
                  className="text-[10px] text-stone-400 hover:text-white underline cursor-pointer"
                >
                  Auto
                </button>
              )}
            </div>
          </div>
          <input
            id="editor-water-alpha"
            type="range"
            min={0.25}
            max={0.98}
            step={0.02}
            value={waterAlphaValue}
            onChange={(e) => onUpdateSettings({ waterTransparencyOverride: Number(e.target.value) })}
            className="w-full artillery-slider"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <label htmlFor="editor-reflection-scale" className="text-stone-300">
                Reflections
              </label>
              <span className="font-mono-telemetry text-stone-200">
                {Math.round(settings.waterReflectionScale * 100)}%
              </span>
            </div>
            <input
              id="editor-reflection-scale"
              type="range"
              min={0}
              max={150}
              step={5}
              value={Math.round(settings.waterReflectionScale * 100)}
              onChange={(e) =>
                onUpdateSettings({ waterReflectionScale: Number(e.target.value) / 100 })
              }
              className="w-full artillery-slider"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <label htmlFor="editor-water-tint" className="text-stone-300">
                Water Tint
              </label>
              <span className="font-mono-telemetry text-stone-200">
                {Math.round(settings.waterTintStrength * 100)}%
              </span>
            </div>
            <input
              id="editor-water-tint"
              type="range"
              min={20}
              max={150}
              step={5}
              value={Math.round(settings.waterTintStrength * 100)}
              onChange={(e) =>
                onUpdateSettings({ waterTintStrength: Number(e.target.value) / 100 })
              }
              className="w-full artillery-slider"
            />
          </div>
        </div>
      </div>

      {/* Reaction Rates & Wind Response */}
      <div className="space-y-2 border-t border-white/10 pt-2.5">
        <div className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold">
          Reaction &amp; Accumulation Rates
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <label htmlFor="editor-reaction-intensity" className="text-stone-300">
                Reaction Speed
              </label>
              <span className="font-mono-telemetry text-amber-300">
                {Math.round(settings.reactionIntensity * 100)}%
              </span>
            </div>
            <input
              id="editor-reaction-intensity"
              type="range"
              min={0}
              max={200}
              step={10}
              value={Math.round(settings.reactionIntensity * 100)}
              onChange={(e) =>
                onUpdateSettings({ reactionIntensity: Number(e.target.value) / 100 })
              }
              className="w-full artillery-slider"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <label htmlFor="editor-wind-bend" className="text-stone-300">
                Wind Sway
              </label>
              <span className="font-mono-telemetry text-stone-200">
                {Math.round(settings.windResponseScale * 100)}%
              </span>
            </div>
            <input
              id="editor-wind-bend"
              type="range"
              min={0}
              max={200}
              step={10}
              value={Math.round(settings.windResponseScale * 100)}
              onChange={(e) =>
                onUpdateSettings({ windResponseScale: Number(e.target.value) / 100 })
              }
              className="w-full artillery-slider"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <label htmlFor="editor-wet-rate" className="text-stone-300">
                Rain/Puddle
              </label>
              <span className="font-mono-telemetry text-stone-200">
                {Math.round(settings.wetnessAccumRate * 100)}%
              </span>
            </div>
            <input
              id="editor-wet-rate"
              type="range"
              min={0}
              max={200}
              step={10}
              value={Math.round(settings.wetnessAccumRate * 100)}
              onChange={(e) =>
                onUpdateSettings({ wetnessAccumRate: Number(e.target.value) / 100 })
              }
              className="w-full artillery-slider"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <label htmlFor="editor-snow-rate" className="text-stone-300">
                Snow/Freeze
              </label>
              <span className="font-mono-telemetry text-stone-200">
                {Math.round(settings.snowAccumRate * 100)}%
              </span>
            </div>
            <input
              id="editor-snow-rate"
              type="range"
              min={0}
              max={200}
              step={10}
              value={Math.round(settings.snowAccumRate * 100)}
              onChange={(e) => {
                const v = Number(e.target.value) / 100;
                onUpdateSettings({ snowAccumRate: v, freezeRate: v });
              }}
              className="w-full artillery-slider"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <label htmlFor="editor-sand-rate" className="text-stone-300">
                Sand Drift
              </label>
              <span className="font-mono-telemetry text-stone-200">
                {Math.round(settings.sandAccumRate * 100)}%
              </span>
            </div>
            <input
              id="editor-sand-rate"
              type="range"
              min={0}
              max={200}
              step={10}
              value={Math.round(settings.sandAccumRate * 100)}
              onChange={(e) =>
                onUpdateSettings({ sandAccumRate: Number(e.target.value) / 100 })
              }
              className="w-full artillery-slider"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <label htmlFor="editor-drought-rate" className="text-stone-300">
                Drought Rate
              </label>
              <span className="font-mono-telemetry text-stone-200">
                {Math.round(settings.droughtRate * 100)}%
              </span>
            </div>
            <input
              id="editor-drought-rate"
              type="range"
              min={0}
              max={200}
              step={10}
              value={Math.round(settings.droughtRate * 100)}
              onChange={(e) => onUpdateSettings({ droughtRate: Number(e.target.value) / 100 })}
              className="w-full artillery-slider"
            />
          </div>
        </div>
      </div>
      </div>

      {/* Simulation Actions (pinned footer) */}
      <div className="shrink-0 flex items-center gap-2 border-t border-white/10 pt-2.5">
        <button
          type="button"
          onClick={() => onFastForward(18)}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 px-2.5 bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold rounded text-[11px] cursor-pointer"
        >
          <FastForward className="w-3.5 h-3.5" />
          <span>Fast-Forward (+18s)</span>
        </button>
        <button
          type="button"
          onClick={onResetSurface}
          className="flex items-center justify-center gap-1.5 py-2 px-2.5 bg-stone-800 hover:bg-stone-700 border border-white/15 text-stone-200 rounded text-[11px] cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Surface</span>
        </button>
      </div>
    </aside>
  );
}
