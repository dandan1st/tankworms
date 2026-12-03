import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Eye,
  FastForward,
  FileDown,
  FolderPlus,
  Pencil,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type { TimeOfDayPreset } from '../game/atmosphere/SunSystem';
import type {
  SeasonOverride,
  WeatherOverrideParams,
  WeatherReactionSettings,
} from '../game/environment/SurfaceStateManager';
import type { EnvironmentHudSnapshot } from '../game/environment/WeatherEnvironmentInteraction';
import type { ProceduralTreeSpecies } from '../game/nature/TreeGenerator';
import {
  BUILTIN_WEATHER_PRESET_IDS,
  TREE_SPECIES_LIST,
  cloneStudioConfig,
  createDefaultStudioConfig,
  deleteCustomPreset,
  duplicateCustomPreset,
  exportStudioPresetJson,
  hexToRgb,
  loadCustomPresets,
  renameCustomPreset,
  rgbToHex,
  saveCustomPreset,
  validateAndParseStudioJson,
  windVectorToDeg,
  type CustomStudioPreset,
  type EnvironmentDiagnostics,
  type EnvironmentStudioConfig,
  type FullStudioPresetPayload,
  type StudioSectionKey,
} from '../game/world/StudioConfig';
import type { WorldQualityTier } from '../game/world/WorldConfig';
import type { RenderPipelineDiagnostics } from '../game/types';
import type { PrecipitationType, RgbTuple, WeatherPresetId } from '../game/world/WorldState';

export interface WorldWeatherEditorProps {
  weatherPreset: WeatherPresetId;
  timeOfDay: TimeOfDayPreset;
  environment: EnvironmentHudSnapshot;
  studioConfig?: EnvironmentStudioConfig;
  diagnostics?: EnvironmentDiagnostics;
  renderDiagnostics?: RenderPipelineDiagnostics;
  freeCameraActive?: boolean;
  qualityTier?: WorldQualityTier;
  onSetWeatherPreset: (preset: WeatherPresetId, durationSeconds?: number) => void;
  onSetTimeOfDay: (timeOfDay: TimeOfDayPreset) => void;
  onUpdateSettings: (next: Partial<WeatherReactionSettings>) => void;
  onUpdateOverrides: (next: Partial<WeatherOverrideParams>) => void;
  onFastForward: (seconds?: number) => void;
  onResetSurface: () => void;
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
  onClose: () => void;
}

const WEATHER_PRESET_LABELS: Record<WeatherPresetId, string> = {
  sunny: 'Sunny',
  cloudy: 'Cloudy',
  overcast: 'Overcast',
  rainy: 'Rainy',
  stormy: 'Stormy',
  snowy: 'Snowy',
  hail: 'Hailstorm',
  sandstorm: 'Sandstorm',
  spring: 'Spring',
  summer: 'Summer',
  autumn: 'Autumn',
  winter: 'Winter',
  scorched: 'Scorched',
};

const SPECIES_LABELS: Record<ProceduralTreeSpecies, string> = {
  pine: 'Pine',
  spruce: 'Spruce',
  fir: 'Fir',
  broadleaf: 'Broadleaf',
  dead: 'Dead Snag',
  log: 'Fallen Log',
};

const TIME_PRESETS: { id: TimeOfDayPreset; label: string }[] = [
  { id: 'sunrise', label: 'Sunrise' },
  { id: 'daytime', label: 'Daytime' },
  { id: 'sunset', label: 'Sunset' },
  { id: 'overcast', label: 'Overcast' },
];

const SEASON_PRESETS: { id: SeasonOverride; label: string }[] = [
  { id: 'auto', label: 'Auto (Weather/Biome)' },
  { id: 'spring', label: 'Spring' },
  { id: 'summer', label: 'Summer' },
  { id: 'autumn', label: 'Autumn' },
  { id: 'winter', label: 'Winter' },
  { id: 'drought', label: 'Drought' },
];

const PRECIP_OPTIONS: { id: 'auto' | PrecipitationType; label: string }[] = [
  { id: 'auto', label: 'Auto (Preset)' },
  { id: 'none', label: 'None (Clear)' },
  { id: 'rain', label: 'Rain' },
  { id: 'snow', label: 'Snow' },
  { id: 'hail', label: 'Hail' },
  { id: 'sand', label: 'Sandstorm' },
];

const QUALITY_TIERS: { id: WorldQualityTier; label: string }[] = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
  { id: 'ultra', label: 'Ultra' },
];

function pct(v: number): string {
  if (!Number.isFinite(v)) return '0%';
  return `${Math.round(Math.max(0, Math.min(1, v)) * 100)}%`;
}

// ============================================================
// Reusable Compact Studio Input Primitives
// ============================================================

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  displayValue?: string;
  disabled?: boolean;
  onChange: (val: number) => void;
}

function SliderRow({
  label,
  value,
  min,
  max,
  step = 0.05,
  displayValue,
  disabled = false,
  onChange,
}: SliderRowProps) {
  const formatted =
    displayValue ?? (step >= 1 ? `${Math.round(value)}` : `${value.toFixed(2)}`);
  return (
    <div className="space-y-0.5">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-stone-300">{label}</span>
        <span className="font-mono text-stone-200">{formatted}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full h-1.5 bg-stone-800 rounded-lg appearance-none cursor-pointer accent-amber-400 disabled:opacity-40"
      />
    </div>
  );
}

interface NullableSliderRowProps {
  label: string;
  value: number | null;
  liveFallback: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  formatValue?: (v: number) => string;
  onChange: (val: number | null) => void;
}

function NullableSliderRow({
  label,
  value,
  liveFallback,
  min,
  max,
  step = 0.05,
  unit = '',
  formatValue,
  onChange,
}: NullableSliderRowProps) {
  const isManual = value !== null;
  const effective = value ?? liveFallback;
  const clamped = Math.max(min, Math.min(max, Number.isFinite(effective) ? effective : min));
  const text = formatValue
    ? formatValue(clamped)
    : `${step >= 1 ? Math.round(clamped) : clamped.toFixed(step < 0.01 ? 4 : 2)}${unit}`;

  return (
    <div className="space-y-0.5">
      <div className="flex items-center justify-between text-[11px] gap-2">
        <span className="text-stone-300 truncate">{label}</span>
        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`font-mono text-[10px] px-1 rounded ${
              isManual
                ? 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
                : 'bg-stone-800 text-stone-400 border border-white/10'
            }`}
          >
            {isManual ? 'Manual' : 'Auto'} · {text}
          </span>
          {isManual && (
            <button
              type="button"
              onClick={() => onChange(null)}
              className="text-[10px] text-stone-400 hover:text-amber-300 underline cursor-pointer"
            >
              Auto
            </button>
          )}
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={clamped}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full h-1.5 bg-stone-800 rounded-lg appearance-none cursor-pointer accent-amber-400"
      />
    </div>
  );
}

interface ColorOverrideRowProps {
  label: string;
  value: RgbTuple | null;
  fallbackRgb: RgbTuple;
  onChange: (val: RgbTuple | null) => void;
}

function ColorOverrideRow({ label, value, fallbackRgb, onChange }: ColorOverrideRowProps) {
  const isManual = value !== null;
  const hex = rgbToHex(value ?? fallbackRgb);

  return (
    <div className="flex items-center justify-between gap-2 text-[11px] py-0.5">
      <span className="text-stone-300">{label}</span>
      <div className="flex items-center gap-1.5">
        <span
          className={`font-mono text-[10px] px-1 rounded ${
            isManual
              ? 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
              : 'bg-stone-800 text-stone-400 border border-white/10'
          }`}
        >
          {isManual ? 'Manual' : 'Auto'}
        </span>
        <input
          type="color"
          aria-label={label}
          value={hex}
          onChange={(e) => {
            const parsed = hexToRgb(e.target.value);
            if (parsed) onChange(parsed);
          }}
          className="w-7 h-5 p-0 bg-transparent border border-white/20 rounded cursor-pointer"
        />
        {isManual && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="text-[10px] text-stone-400 hover:text-amber-300 underline cursor-pointer"
          >
            Auto
          </button>
        )}
      </div>
    </div>
  );
}

interface AccordionHeaderProps {
  title: string;
  open: boolean;
  onToggle: () => void;
  onResetSection?: () => void;
}

function AccordionHeader({ title, open, onToggle, onResetSection }: AccordionHeaderProps) {
  return (
    <div className="flex items-center justify-between px-2.5 py-2 bg-stone-900/80 hover:bg-stone-900 transition">
      <button
        type="button"
        onClick={onToggle}
        className="flex-1 flex items-center gap-1.5 font-semibold text-stone-100 text-[11px] uppercase tracking-wider text-left cursor-pointer"
      >
        {open ? (
          <ChevronDown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-stone-400 shrink-0" />
        )}
        <span>{title}</span>
      </button>
      {onResetSection && (
        <button
          type="button"
          onClick={onResetSection}
          title={`Reset ${title}`}
          className="text-[10px] text-stone-400 hover:text-amber-300 px-1.5 py-0.5 rounded bg-stone-950/60 border border-white/10 cursor-pointer"
        >
          Reset
        </button>
      )}
    </div>
  );
}

// ============================================================
// Main Environment Studio Component
// ============================================================

export function WorldWeatherEditor({
  weatherPreset,
  timeOfDay,
  environment,
  studioConfig: propStudioConfig,
  diagnostics,
  renderDiagnostics,
  freeCameraActive = false,
  qualityTier = 'medium',
  onSetWeatherPreset,
  onSetTimeOfDay,
  onUpdateSettings,
  onUpdateOverrides,
  onFastForward,
  onResetSurface,
  onUpdateStudioSection,
  onResetStudioSection,
  onResetFullStudio,
  onSetQualityTier,
  onExportStudioPreset,
  onApplyFullStudioPreset,
  onSetFreeCameraPreview,
  onClose,
}: WorldWeatherEditorProps) {
  const { surface, settings, overrides, effectiveWeather, water, ice } = environment;
  const studio = propStudioConfig ?? createDefaultStudioConfig();

  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    climate: true,
    lighting: false,
    cloudsFog: false,
    nature: false,
    particles: false,
    waterGround: false,
    audio: false,
    diagnostics: true,
  });

  const toggleSection = (key: string) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Custom preset & modal states (no window.confirm/alert/prompt)
  const [customPresets, setCustomPresets] = useState<CustomStudioPreset[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(weatherPreset);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveNameInput, setSaveNameInput] = useState('');
  const [renameModalOpen, setRenameModalOpen] = useState(false);
  const [renameNameInput, setRenameNameInput] = useState('');
  const [jsonModalOpen, setJsonModalOpen] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [jsonCopied, setJsonCopied] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<'resetAll' | 'deletePreset' | null>(null);

  useEffect(() => {
    setCustomPresets(loadCustomPresets());
  }, []);

  useEffect(() => {
    setSelectedPresetId((prev) =>
      BUILTIN_WEATHER_PRESET_IDS.includes(prev as WeatherPresetId) ? weatherPreset : prev
    );
  }, [weatherPreset]);

  const flashStatus = (msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(null), 3200);
  };

  const getCurrentPayload = (): FullStudioPresetPayload => {
    if (onExportStudioPreset) {
      const exp = onExportStudioPreset();
      if (exp) return exp;
    }
    return {
      version: 1,
      weatherPreset,
      timeOfDay,
      qualityTier,
      overrides,
      reactionSettings: settings,
      studioConfig: cloneStudioConfig(studio),
    };
  };

  const handlePresetSelect = (id: string) => {
    setSelectedPresetId(id);
    setConfirmAction(null);
    if (BUILTIN_WEATHER_PRESET_IDS.includes(id as WeatherPresetId)) {
      onSetWeatherPreset(id as WeatherPresetId);
      flashStatus(`Loaded built-in preset "${WEATHER_PRESET_LABELS[id as WeatherPresetId]}".`);
    } else {
      const custom = customPresets.find((p) => p.id === id);
      if (custom && onApplyFullStudioPreset) {
        onApplyFullStudioPreset(custom.payload);
        flashStatus(`Loaded custom preset "${custom.name}".`);
      }
    }
  };

  const handleSaveCustom = () => {
    const name = saveNameInput.trim();
    if (!name) return;
    const res = saveCustomPreset(customPresets, name, getCurrentPayload());
    if (!res.ok) {
      flashStatus(`Error: ${res.error}`);
      return;
    }
    setCustomPresets(res.presets);
    setSelectedPresetId(res.saved.id);
    setSaveModalOpen(false);
    setSaveNameInput('');
    flashStatus(`Saved custom preset "${res.saved.name}".`);
  };

  const handleDuplicateCurrent = () => {
    const isCustom = !BUILTIN_WEATHER_PRESET_IDS.includes(selectedPresetId as WeatherPresetId);
    const baseName = isCustom
      ? customPresets.find((p) => p.id === selectedPresetId)?.name ?? 'Custom Preset'
      : WEATHER_PRESET_LABELS[weatherPreset];
    const res = duplicateCustomPreset(customPresets, {
      name: baseName,
      payload: getCurrentPayload(),
    });
    if (!res.ok) {
      flashStatus(`Error: ${res.error}`);
      return;
    }
    setCustomPresets(res.presets);
    setSelectedPresetId(res.created.id);
    flashStatus(`Duplicated into "${res.created.name}".`);
  };

  const handleRenameCustom = () => {
    const name = renameNameInput.trim();
    if (!name) return;
    const res = renameCustomPreset(customPresets, selectedPresetId, name);
    if (!res.ok) {
      flashStatus(`Error: ${res.error}`);
      return;
    }
    setCustomPresets(res.presets);
    setRenameModalOpen(false);
    setRenameNameInput('');
    flashStatus(`Renamed preset to "${name}".`);
  };

  const handleDeleteCustom = () => {
    if (BUILTIN_WEATHER_PRESET_IDS.includes(selectedPresetId as WeatherPresetId)) return;
    const custom = customPresets.find((p) => p.id === selectedPresetId);
    if (!custom) return;
    const res = deleteCustomPreset(customPresets, selectedPresetId);
    if (!res.ok) {
      flashStatus(`Error: ${res.error}`);
      return;
    }
    setCustomPresets(res.presets);
    setSelectedPresetId(weatherPreset);
    setConfirmAction(null);
    flashStatus(`Deleted custom preset "${custom.name}".`);
  };

  const handleOpenJsonModal = () => {
    setJsonText(exportStudioPresetJson(getCurrentPayload()));
    setJsonError(null);
    setJsonCopied(false);
    setJsonModalOpen(true);
  };

  const handleApplyJsonImport = () => {
    const validated = validateAndParseStudioJson(jsonText);
    if (!validated.ok) {
      setJsonError(validated.error);
      return;
    }
    setJsonError(null);
    onApplyFullStudioPreset?.(validated.data);
    const res = saveCustomPreset(
      customPresets,
      `Imported ${WEATHER_PRESET_LABELS[validated.data.weatherPreset]}`,
      validated.data
    );
    if (res.ok) {
      setCustomPresets(res.presets);
      setSelectedPresetId(res.saved.id);
    }
    setJsonModalOpen(false);
    flashStatus('Imported and applied studio preset JSON.');
  };

  const liveWindAngle = windVectorToDeg(
    effectiveWeather.windDirection.x,
    effectiveWeather.windDirection.z
  );
  const isCurrentCustom = !BUILTIN_WEATHER_PRESET_IDS.includes(selectedPresetId as WeatherPresetId);

  return (
    <aside
      aria-label="Environment Studio"
      className="pointer-events-auto fixed top-14 right-3 z-30 w-[416px] max-h-[calc(100vh-70px)] flex flex-col bg-stone-950/95 border border-white/20 rounded-lg text-stone-200 text-xs shadow-2xl select-none"
    >
      {/* 1. Header Toolbar */}
      <div className="shrink-0 p-3 border-b border-white/10 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-amber-400" />
            <h2 className="font-bold uppercase tracking-wider text-stone-100 text-[12px] flex items-center gap-1.5">
              <span>Environment Studio</span>
              <span className="text-[10px] bg-stone-800 text-amber-400 border border-amber-400/30 px-1 py-0.5 rounded font-mono">
                F10
              </span>
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSetFreeCameraPreview?.(!freeCameraActive)}
              title={freeCameraActive ? 'Exit Free Camera (Esc)' : 'Inspect Scene with Free Camera'}
              className={`flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-medium transition cursor-pointer ${
                freeCameraActive
                  ? 'bg-amber-500 text-stone-950 border-amber-400'
                  : 'bg-stone-900 border-white/15 text-stone-300 hover:text-white hover:bg-stone-800'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{freeCameraActive ? 'Free Cam ON' : 'Free Cam'}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setConfirmAction((prev) => (prev === 'resetAll' ? null : 'resetAll'))
              }
              title="Reset Full Studio to Defaults"
              className={`p-1.5 rounded border cursor-pointer transition ${
                confirmAction === 'resetAll'
                  ? 'bg-rose-500/20 border-rose-400 text-rose-300'
                  : 'bg-stone-900 border-white/15 text-stone-300 hover:text-rose-400 hover:border-rose-400/40'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (freeCameraActive) onSetFreeCameraPreview?.(false);
                onClose();
              }}
              aria-label="Close Environment Studio"
              className="p-1.5 bg-stone-900 border border-white/15 rounded text-stone-300 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Preset Selector & CRUD Buttons */}
        <div className="flex items-center gap-1.5">
          <select
            aria-label="Environment Preset"
            value={selectedPresetId}
            onChange={(e) => handlePresetSelect(e.target.value)}
            className="flex-1 bg-stone-900 border border-white/20 rounded px-2 py-1 text-[11px] text-stone-100 focus:outline-none focus:border-amber-400 cursor-pointer font-medium"
          >
            <optgroup label="Built-in Presets">
              {BUILTIN_WEATHER_PRESET_IDS.map((id) => (
                <option key={id} value={id}>
                  {WEATHER_PRESET_LABELS[id]}
                </option>
              ))}
            </optgroup>
            {customPresets.length > 0 && (
              <optgroup label="Custom Presets">
                {customPresets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>

          <button
            type="button"
            onClick={() => {
              setSaveNameInput(`${WEATHER_PRESET_LABELS[weatherPreset]} Custom`);
              setSaveModalOpen(true);
            }}
            title="Save Current State as Custom Preset"
            className="p-1 bg-stone-900 border border-white/15 rounded text-stone-300 hover:text-amber-400 cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleDuplicateCurrent}
            title="Duplicate Current Preset"
            className="p-1 bg-stone-900 border border-white/15 rounded text-stone-300 hover:text-amber-400 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>

          {isCurrentCustom && (
            <>
              <button
                type="button"
                onClick={() => {
                  const custom = customPresets.find((p) => p.id === selectedPresetId);
                  setRenameNameInput(custom?.name ?? '');
                  setRenameModalOpen(true);
                }}
                title="Rename Custom Preset"
                className="p-1 bg-stone-900 border border-white/15 rounded text-stone-300 hover:text-amber-400 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() =>
                  setConfirmAction((prev) => (prev === 'deletePreset' ? null : 'deletePreset'))
                }
                title="Delete Custom Preset"
                className={`p-1 rounded border cursor-pointer ${
                  confirmAction === 'deletePreset'
                    ? 'bg-rose-500/20 border-rose-400 text-rose-300'
                    : 'bg-stone-900 border-white/15 text-stone-300 hover:text-rose-400'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleOpenJsonModal}
            title="Export / Import JSON"
            className="p-1 bg-stone-900 border border-white/15 rounded text-stone-300 hover:text-amber-400 cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Inline 2-step Confirmation Bar (replaces window.confirm) */}
        {confirmAction === 'resetAll' && (
          <div className="flex items-center justify-between gap-2 px-2 py-1.5 bg-rose-950/80 border border-rose-500/40 rounded text-[11px] text-rose-200">
            <span>Reset all studio parameters to defaults?</span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-2 py-0.5 bg-stone-800 hover:bg-stone-700 rounded text-stone-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetFullStudio?.();
                  setConfirmAction(null);
                  flashStatus('Reset all studio settings to defaults.');
                }}
                className="px-2 py-0.5 bg-rose-600 hover:bg-rose-500 rounded text-white font-semibold cursor-pointer"
              >
                Confirm Reset
              </button>
            </div>
          </div>
        )}

        {confirmAction === 'deletePreset' && isCurrentCustom && (
          <div className="flex items-center justify-between gap-2 px-2 py-1.5 bg-rose-950/80 border border-rose-500/40 rounded text-[11px] text-rose-200">
            <span>Delete custom preset?</span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-2 py-0.5 bg-stone-800 hover:bg-stone-700 rounded text-stone-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteCustom}
                className="px-2 py-0.5 bg-rose-600 hover:bg-rose-500 rounded text-white font-semibold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        )}

        {/* Free Cam Hint Banner */}
        {freeCameraActive && (
          <div className="px-2 py-1 bg-amber-500/15 border border-amber-400/40 rounded text-[10px] text-amber-200 flex items-center justify-between gap-2">
            <span>WASD Move · Q/E Down/Up · Shift Boost · Drag Look · Esc Exit</span>
          </div>
        )}

        {/* Temporary Feedback Banner */}
        {statusMessage && (
          <div className="bg-amber-950/80 border border-amber-500/40 text-amber-300 px-2 py-1 rounded text-[11px]">
            {statusMessage}
          </div>
        )}
      </div>

      {/* 2. Live Surface Telemetry Bar */}
      <div className="shrink-0 grid grid-cols-6 gap-1 p-2 bg-stone-900/60 border-b border-white/10 text-center text-[10px]">
        <div>
          <div className="text-stone-400 uppercase text-[9px]">Wetness</div>
          <div className="font-mono text-cyan-300 font-semibold">{pct(surface.groundWetness)}</div>
        </div>
        <div>
          <div className="text-stone-400 uppercase text-[9px]">Puddles</div>
          <div className="font-mono text-sky-300 font-semibold">{pct(surface.puddleLevel)}</div>
        </div>
        <div>
          <div className="text-stone-400 uppercase text-[9px]">Snow</div>
          <div className="font-mono text-stone-100 font-semibold">{pct(surface.snowAccumulation)}</div>
        </div>
        <div>
          <div className="text-stone-400 uppercase text-[9px]">Freeze</div>
          <div className="font-mono text-indigo-300 font-semibold">{pct(surface.iceFreezeProgress)}</div>
        </div>
        <div>
          <div className="text-stone-400 uppercase text-[9px]">Sand Drift</div>
          <div className="font-mono text-amber-300 font-semibold">{pct(surface.sandDeposition)}</div>
        </div>
        <div>
          <div className="text-stone-400 uppercase text-[9px]">Dryness</div>
          <div className="font-mono text-rose-300 font-semibold">{pct(surface.soilDryness)}</div>
        </div>
      </div>

      {/* 3. Scrollable Accordion Sections */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden p-3 space-y-2.5">
        {/* SECTION 1: Climate, Atmosphere & Precipitation */}
        <section className="bg-stone-900/40 border border-white/10 rounded-md overflow-hidden">
          <AccordionHeader
            title="1. Climate, Atmosphere & Precipitation"
            open={openSections.climate}
            onToggle={() => toggleSection('climate')}
            onResetSection={() => {
              onUpdateOverrides({
                seasonOverride: 'auto',
                precipitationTypeOverride: 'auto',
                temperatureOverride: null,
                windSpeedOverride: null,
                windAngleDegOverride: null,
                precipitationIntensityOverride: null,
              });
            }}
          />
          {openSections.climate && (
            <div className="p-3 space-y-3 border-t border-white/10">
              <div>
                <label className="text-[11px] text-stone-400 mb-1 block">
                  Built-in Weather Presets
                </label>
                <div className="grid grid-cols-3 gap-1">
                  {BUILTIN_WEATHER_PRESET_IDS.map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onSetWeatherPreset(id)}
                      className={`px-1.5 py-1 text-[10px] rounded border transition cursor-pointer font-medium ${
                        weatherPreset === id
                          ? 'bg-amber-500/20 text-amber-300 border-amber-400'
                          : 'bg-stone-900 border-white/10 text-stone-300 hover:bg-stone-800'
                      }`}
                    >
                      {WEATHER_PRESET_LABELS[id]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-[11px] text-stone-400 mb-1 block">Time of Day</label>
                <div className="grid grid-cols-4 gap-1">
                  {TIME_PRESETS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onSetTimeOfDay(t.id)}
                      className={`px-1.5 py-1 text-[10px] rounded border transition cursor-pointer font-medium ${
                        timeOfDay === t.id
                          ? 'bg-amber-500/20 text-amber-300 border-amber-400'
                          : 'bg-stone-900 border-white/10 text-stone-300 hover:bg-stone-800'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] text-stone-400 mb-1 block">Season</label>
                  <select
                    value={overrides.seasonOverride}
                    onChange={(e) =>
                      onUpdateOverrides({ seasonOverride: e.target.value as SeasonOverride })
                    }
                    className="w-full bg-stone-900 border border-white/15 rounded px-2 py-1 text-[11px] text-stone-200 cursor-pointer"
                  >
                    {SEASON_PRESETS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-stone-400 mb-1 block">Precipitation Type</label>
                  <select
                    value={overrides.precipitationTypeOverride}
                    onChange={(e) =>
                      onUpdateOverrides({
                        precipitationTypeOverride: e.target.value as 'auto' | PrecipitationType,
                      })
                    }
                    className="w-full bg-stone-900 border border-white/15 rounded px-2 py-1 text-[11px] text-stone-200 cursor-pointer"
                  >
                    {PRECIP_OPTIONS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <NullableSliderRow
                label="Temperature (°C)"
                value={overrides.temperatureOverride}
                liveFallback={Math.round(effectiveWeather.temperature)}
                min={-30}
                max={50}
                step={1}
                unit="°C"
                onChange={(v) => onUpdateOverrides({ temperatureOverride: v })}
              />

              <NullableSliderRow
                label="Wind Speed (m/s)"
                value={overrides.windSpeedOverride}
                liveFallback={Math.round(effectiveWeather.windSpeed * 10) / 10}
                min={0}
                max={30}
                step={0.5}
                unit=" m/s"
                onChange={(v) => onUpdateOverrides({ windSpeedOverride: v })}
              />

              <NullableSliderRow
                label="Wind Direction"
                value={overrides.windAngleDegOverride}
                liveFallback={liveWindAngle}
                min={0}
                max={360}
                step={5}
                unit="°"
                onChange={(v) => onUpdateOverrides({ windAngleDegOverride: v })}
              />

              <NullableSliderRow
                label="Precipitation Intensity"
                value={
                  overrides.precipitationIntensityOverride !== null
                    ? Math.round(overrides.precipitationIntensityOverride * 100)
                    : null
                }
                liveFallback={Math.round(effectiveWeather.precipitationIntensity * 100)}
                min={0}
                max={100}
                step={2}
                unit="%"
                onChange={(v) =>
                  onUpdateOverrides({
                    precipitationIntensityOverride: v === null ? null : v / 100,
                  })
                }
              />

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onFastForward(18)}
                  className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-400/30 rounded text-[11px] font-medium cursor-pointer"
                >
                  <FastForward className="w-3.5 h-3.5" />
                  <span>Fast-Forward (+18s)</span>
                </button>
                <button
                  type="button"
                  onClick={onResetSurface}
                  className="px-2.5 py-1.5 bg-stone-900 hover:bg-stone-800 text-stone-300 border border-white/15 rounded text-[11px] cursor-pointer"
                >
                  Reset Surface
                </button>
              </div>
            </div>
          )}
        </section>

        {/* SECTION 2: Sky, Sun & Atmospheric Lighting */}
        <section className="bg-stone-900/40 border border-white/10 rounded-md overflow-hidden">
          <AccordionHeader
            title="2. Sky, Sun & Atmospheric Lighting"
            open={openSections.lighting}
            onToggle={() => toggleSection('lighting')}
            onResetSection={() => {
              onResetStudioSection?.('atmosphere');
              onResetStudioSection?.('lighting');
            }}
          />
          {openSections.lighting && (
            <div className="p-3 space-y-2.5 border-t border-white/10">
              <SliderRow
                label="Time Transition Duration"
                value={studio.atmosphere.timeTransitionSeconds}
                min={0}
                max={6}
                step={0.1}
                displayValue={`${studio.atmosphere.timeTransitionSeconds.toFixed(1)}s`}
                onChange={(v) =>
                  onUpdateStudioSection?.('atmosphere', { timeTransitionSeconds: v })
                }
              />

              <NullableSliderRow
                label="Sun Elevation"
                value={studio.atmosphere.sunElevationDegOverride}
                liveFallback={42}
                min={2}
                max={88}
                step={1}
                unit="°"
                onChange={(v) =>
                  onUpdateStudioSection?.('atmosphere', { sunElevationDegOverride: v })
                }
              />

              <NullableSliderRow
                label="Sun Azimuth"
                value={studio.atmosphere.sunAzimuthDegOverride}
                liveFallback={0}
                min={-180}
                max={180}
                step={5}
                unit="°"
                onChange={(v) =>
                  onUpdateStudioSection?.('atmosphere', { sunAzimuthDegOverride: v })
                }
              />

              <SliderRow
                label="Sun Intensity"
                value={studio.atmosphere.sunIntensityScale}
                min={0.2}
                max={2.2}
                step={0.05}
                displayValue={`${studio.atmosphere.sunIntensityScale.toFixed(2)}x`}
                onChange={(v) =>
                  onUpdateStudioSection?.('atmosphere', { sunIntensityScale: v })
                }
              />

              <ColorOverrideRow
                label="Sun Color"
                value={studio.atmosphere.sunColorOverride}
                fallbackRgb={effectiveWeather.sunColor}
                onChange={(v) => onUpdateStudioSection?.('atmosphere', { sunColorOverride: v })}
              />

              <SliderRow
                label="Atmospheric Scattering"
                value={studio.atmosphere.atmosphericScattering}
                min={0.2}
                max={2.0}
                step={0.05}
                displayValue={`${studio.atmosphere.atmosphericScattering.toFixed(2)}x`}
                onChange={(v) =>
                  onUpdateStudioSection?.('atmosphere', { atmosphericScattering: v })
                }
              />

              <div className="pt-1 border-t border-white/10 space-y-2">
                <SliderRow
                  label="Ambient Intensity"
                  value={studio.lighting.ambientIntensityScale}
                  min={0.2}
                  max={2.0}
                  step={0.05}
                  displayValue={`${studio.lighting.ambientIntensityScale.toFixed(2)}x`}
                  onChange={(v) =>
                    onUpdateStudioSection?.('lighting', { ambientIntensityScale: v })
                  }
                />

                <ColorOverrideRow
                  label="Ambient Color"
                  value={studio.lighting.ambientColorOverride}
                  fallbackRgb={[0.45, 0.5, 0.58]}
                  onChange={(v) =>
                    onUpdateStudioSection?.('lighting', { ambientColorOverride: v })
                  }
                />

                <SliderRow
                  label="Hemisphere Light Intensity"
                  value={studio.lighting.hemiIntensityScale}
                  min={0.2}
                  max={2.0}
                  step={0.05}
                  displayValue={`${studio.lighting.hemiIntensityScale.toFixed(2)}x`}
                  onChange={(v) =>
                    onUpdateStudioSection?.('lighting', { hemiIntensityScale: v })
                  }
                />

                <ColorOverrideRow
                  label="Hemi Sky Tint"
                  value={studio.lighting.hemiDiffuseOverride}
                  fallbackRgb={effectiveWeather.skyHorizonColor}
                  onChange={(v) =>
                    onUpdateStudioSection?.('lighting', { hemiDiffuseOverride: v })
                  }
                />

                <ColorOverrideRow
                  label="Hemi Ground Tint"
                  value={studio.lighting.hemiGroundOverride}
                  fallbackRgb={[0.25, 0.22, 0.18]}
                  onChange={(v) =>
                    onUpdateStudioSection?.('lighting', { hemiGroundOverride: v })
                  }
                />
              </div>

              <div className="pt-1 border-t border-white/10 space-y-2">
                <div>
                  <label className="text-[11px] text-stone-400 mb-1 block">Shadow Resolution</label>
                  <div className="grid grid-cols-5 gap-1">
                    {([null, 512, 1024, 2048, 4096] as const).map((res) => (
                      <button
                        key={res ?? 'auto'}
                        type="button"
                        onClick={() =>
                          onUpdateStudioSection?.('lighting', { shadowResolution: res })
                        }
                        className={`py-1 rounded text-[10px] border cursor-pointer ${
                          studio.lighting.shadowResolution === res
                            ? 'bg-amber-500/20 text-amber-300 border-amber-400'
                            : 'bg-stone-900 border-white/10 text-stone-300'
                        }`}
                      >
                        {res ?? 'Auto'}
                      </button>
                    ))}
                  </div>
                </div>

                <NullableSliderRow
                  label="Shadow Softness"
                  value={studio.lighting.shadowSoftness}
                  liveFallback={1.0}
                  min={0}
                  max={2}
                  step={0.1}
                  onChange={(v) => onUpdateStudioSection?.('lighting', { shadowSoftness: v })}
                />

                <NullableSliderRow
                  label="Shadow Distance"
                  value={studio.lighting.shadowDistance}
                  liveFallback={260}
                  min={120}
                  max={420}
                  step={10}
                  unit="m"
                  onChange={(v) => onUpdateStudioSection?.('lighting', { shadowDistance: v })}
                />
              </div>

              <div className="pt-1 border-t border-white/10 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-stone-300">Bloom Override</span>
                  <div className="flex items-center gap-1">
                    {([
                      { id: null, label: 'Auto' },
                      { id: true, label: 'On' },
                      { id: false, label: 'Off' },
                    ] as const).map((opt) => (
                      <button
                        key={String(opt.id)}
                        type="button"
                        onClick={() =>
                          onUpdateStudioSection?.('lighting', { bloomEnabled: opt.id })
                        }
                        className={`px-2 py-0.5 rounded text-[10px] border cursor-pointer ${
                          studio.lighting.bloomEnabled === opt.id
                            ? 'bg-amber-500/20 text-amber-300 border-amber-400'
                            : 'bg-stone-900 border-white/10 text-stone-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <SliderRow
                  label="Bloom Weight"
                  value={studio.lighting.bloomWeight}
                  min={0}
                  max={1.2}
                  step={0.02}
                  onChange={(v) => onUpdateStudioSection?.('lighting', { bloomWeight: v })}
                />

                <SliderRow
                  label="Bloom Threshold"
                  value={studio.lighting.bloomThreshold}
                  min={0.2}
                  max={1.5}
                  step={0.02}
                  onChange={(v) => onUpdateStudioSection?.('lighting', { bloomThreshold: v })}
                />

                <SliderRow
                  label="Exposure Bias"
                  value={studio.lighting.exposureBias}
                  min={0.65}
                  max={1.5}
                  step={0.02}
                  onChange={(v) => onUpdateStudioSection?.('lighting', { exposureBias: v })}
                />

                <SliderRow
                  label="Contrast"
                  value={studio.lighting.contrast}
                  min={0.75}
                  max={1.45}
                  step={0.02}
                  onChange={(v) => onUpdateStudioSection?.('lighting', { contrast: v })}
                />

                <SliderRow
                  label="Saturation"
                  value={studio.lighting.saturation}
                  min={-80}
                  max={80}
                  step={2}
                  displayValue={`${Math.round(studio.lighting.saturation)}`}
                  onChange={(v) => onUpdateStudioSection?.('lighting', { saturation: v })}
                />

                <SliderRow
                  label="Color Temperature Shift"
                  value={studio.lighting.colorTempShift}
                  min={-50}
                  max={50}
                  step={1}
                  displayValue={`${Math.round(studio.lighting.colorTempShift)}`}
                  onChange={(v) => onUpdateStudioSection?.('lighting', { colorTempShift: v })}
                />

                <SliderRow
                  label="Vignette Weight"
                  value={studio.lighting.vignetteWeight}
                  min={0}
                  max={2.5}
                  step={0.05}
                  onChange={(v) => onUpdateStudioSection?.('lighting', { vignetteWeight: v })}
                />
              </div>
            </div>
          )}
        </section>

        {/* SECTION 3: Clouds, Fog & Ground Mist */}
        <section className="bg-stone-900/40 border border-white/10 rounded-md overflow-hidden">
          <AccordionHeader
            title="3. Clouds, Fog & Ground Mist"
            open={openSections.cloudsFog}
            onToggle={() => toggleSection('cloudsFog')}
            onResetSection={() => onResetStudioSection?.('cloudsAndFog')}
          />
          {openSections.cloudsFog && (
            <div className="p-3 space-y-2.5 border-t border-white/10">
              <NullableSliderRow
                label="Cloud Coverage"
                value={
                  studio.cloudsAndFog.cloudCoverageOverride !== null
                    ? Math.round(studio.cloudsAndFog.cloudCoverageOverride * 100)
                    : null
                }
                liveFallback={Math.round(effectiveWeather.cloudCoverage * 100)}
                min={0}
                max={100}
                step={2}
                unit="%"
                onChange={(v) =>
                  onUpdateStudioSection?.('cloudsAndFog', {
                    cloudCoverageOverride: v === null ? null : v / 100,
                  })
                }
              />

              <NullableSliderRow
                label="Cloud Density"
                value={
                  studio.cloudsAndFog.cloudDensityOverride !== null
                    ? Math.round(studio.cloudsAndFog.cloudDensityOverride * 100)
                    : null
                }
                liveFallback={Math.round(effectiveWeather.cloudDensity * 100)}
                min={0}
                max={100}
                step={2}
                unit="%"
                onChange={(v) =>
                  onUpdateStudioSection?.('cloudsAndFog', {
                    cloudDensityOverride: v === null ? null : v / 100,
                  })
                }
              />

              <SliderRow
                label="Cloud Height Offset"
                value={studio.cloudsAndFog.cloudHeightOffset}
                min={-15}
                max={25}
                step={0.5}
                displayValue={`${studio.cloudsAndFog.cloudHeightOffset.toFixed(1)}m`}
                onChange={(v) =>
                  onUpdateStudioSection?.('cloudsAndFog', { cloudHeightOffset: v })
                }
              />

              <SliderRow
                label="Cloud Drift Speed"
                value={studio.cloudsAndFog.cloudSpeedScale}
                min={0}
                max={3.0}
                step={0.05}
                displayValue={`${studio.cloudsAndFog.cloudSpeedScale.toFixed(2)}x`}
                onChange={(v) =>
                  onUpdateStudioSection?.('cloudsAndFog', { cloudSpeedScale: v })
                }
              />

              <NullableSliderRow
                label="Cloud Drift Direction"
                value={studio.cloudsAndFog.cloudDirectionDegOverride}
                liveFallback={liveWindAngle}
                min={0}
                max={360}
                step={5}
                unit="°"
                onChange={(v) =>
                  onUpdateStudioSection?.('cloudsAndFog', { cloudDirectionDegOverride: v })
                }
              />

              <NullableSliderRow
                label="Atmospheric Fog Density"
                value={studio.cloudsAndFog.fogDensityOverride}
                liveFallback={effectiveWeather.fogDensity}
                min={0.0005}
                max={0.025}
                step={0.0005}
                formatValue={(v) => v.toFixed(4)}
                onChange={(v) =>
                  onUpdateStudioSection?.('cloudsAndFog', { fogDensityOverride: v })
                }
              />

              <ColorOverrideRow
                label="Fog Color Tint"
                value={studio.cloudsAndFog.fogColorOverride}
                fallbackRgb={effectiveWeather.fogColor}
                onChange={(v) =>
                  onUpdateStudioSection?.('cloudsAndFog', { fogColorOverride: v })
                }
              />

              <SliderRow
                label="Ground Mist Density"
                value={studio.cloudsAndFog.mistDensityScale}
                min={0}
                max={2.5}
                step={0.05}
                displayValue={`${studio.cloudsAndFog.mistDensityScale.toFixed(2)}x`}
                onChange={(v) =>
                  onUpdateStudioSection?.('cloudsAndFog', { mistDensityScale: v })
                }
              />

              <SliderRow
                label="Mist Height Offset"
                value={studio.cloudsAndFog.mistHeightOffset}
                min={-2}
                max={8}
                step={0.25}
                displayValue={`${studio.cloudsAndFog.mistHeightOffset.toFixed(2)}m`}
                onChange={(v) =>
                  onUpdateStudioSection?.('cloudsAndFog', { mistHeightOffset: v })
                }
              />
            </div>
          )}
        </section>

        {/* SECTION 4: Nature & Vegetation */}
        <section className="bg-stone-900/40 border border-white/10 rounded-md overflow-hidden">
          <AccordionHeader
            title="4. Nature & Vegetation"
            open={openSections.nature}
            onToggle={() => toggleSection('nature')}
            onResetSection={() => onResetStudioSection?.('nature')}
          />
          {openSections.nature && (
            <div className="p-3 space-y-2.5 border-t border-white/10">
              <SliderRow
                label="Overall Tree Density"
                value={studio.nature.treeDensityScale}
                min={0}
                max={2.0}
                step={0.05}
                displayValue={`${Math.round(studio.nature.treeDensityScale * 100)}%`}
                onChange={(v) => onUpdateStudioSection?.('nature', { treeDensityScale: v })}
              />

              <SliderRow
                label="Tree Size Scale"
                value={studio.nature.treeSizeScale}
                min={0.5}
                max={1.8}
                step={0.05}
                displayValue={`${studio.nature.treeSizeScale.toFixed(2)}x`}
                onChange={(v) => onUpdateStudioSection?.('nature', { treeSizeScale: v })}
              />

              <SliderRow
                label="Tree Size Variation"
                value={studio.nature.treeSizeVariation}
                min={0}
                max={1.0}
                step={0.05}
                displayValue={`${Math.round(studio.nature.treeSizeVariation * 100)}%`}
                onChange={(v) => onUpdateStudioSection?.('nature', { treeSizeVariation: v })}
              />

              <div className="pt-1 border-t border-white/10">
                <div className="text-[10px] uppercase tracking-wider text-stone-400 mb-1.5">
                  Per-Species Tree Density
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                  {TREE_SPECIES_LIST.map((sp) => (
                    <SliderRow
                      key={sp}
                      label={SPECIES_LABELS[sp]}
                      value={studio.nature.speciesDensityScales[sp]}
                      min={0}
                      max={2.0}
                      step={0.05}
                      displayValue={`${Math.round(studio.nature.speciesDensityScales[sp] * 100)}%`}
                      onChange={(v) =>
                        onUpdateStudioSection?.('nature', {
                          speciesDensityScales: {
                            ...studio.nature.speciesDensityScales,
                            [sp]: v,
                          },
                        })
                      }
                    />
                  ))}
                </div>
              </div>

              <div className="pt-1 border-t border-white/10 space-y-2">
                <SliderRow
                  label="Grass Density"
                  value={studio.nature.grassDensityScale}
                  min={0}
                  max={2.0}
                  step={0.05}
                  displayValue={`${Math.round(studio.nature.grassDensityScale * 100)}%`}
                  onChange={(v) => onUpdateStudioSection?.('nature', { grassDensityScale: v })}
                />

                <SliderRow
                  label="Grass Blade Height"
                  value={studio.nature.grassHeightScale}
                  min={0.4}
                  max={2.0}
                  step={0.05}
                  displayValue={`${studio.nature.grassHeightScale.toFixed(2)}x`}
                  onChange={(v) => onUpdateStudioSection?.('nature', { grassHeightScale: v })}
                />

                <SliderRow
                  label="Grass Variation"
                  value={studio.nature.grassVariation}
                  min={0}
                  max={1.0}
                  step={0.05}
                  displayValue={`${Math.round(studio.nature.grassVariation * 100)}%`}
                  onChange={(v) => onUpdateStudioSection?.('nature', { grassVariation: v })}
                />

                <SliderRow
                  label="Shrub Density"
                  value={studio.nature.shrubDensityScale}
                  min={0}
                  max={2.0}
                  step={0.05}
                  displayValue={`${Math.round(studio.nature.shrubDensityScale * 100)}%`}
                  onChange={(v) => onUpdateStudioSection?.('nature', { shrubDensityScale: v })}
                />

                <SliderRow
                  label="Rock Density"
                  value={studio.nature.rockDensityScale}
                  min={0}
                  max={2.0}
                  step={0.05}
                  displayValue={`${Math.round(studio.nature.rockDensityScale * 100)}%`}
                  onChange={(v) => onUpdateStudioSection?.('nature', { rockDensityScale: v })}
                />

                <SliderRow
                  label="Foliage Wind Flutter"
                  value={studio.nature.foliageFlutterScale}
                  min={0}
                  max={2.5}
                  step={0.05}
                  displayValue={`${studio.nature.foliageFlutterScale.toFixed(2)}x`}
                  onChange={(v) =>
                    onUpdateStudioSection?.('nature', { foliageFlutterScale: v })
                  }
                />

                <NullableSliderRow
                  label="Vegetation Snow Accumulation"
                  value={
                    studio.nature.vegetationSnowOverride !== null
                      ? Math.round(studio.nature.vegetationSnowOverride * 100)
                      : null
                  }
                  liveFallback={Math.round(surface.branchSnowLoad * 100)}
                  min={0}
                  max={100}
                  step={2}
                  unit="%"
                  onChange={(v) =>
                    onUpdateStudioSection?.('nature', {
                      vegetationSnowOverride: v === null ? null : v / 100,
                    })
                  }
                />
              </div>
            </div>
          )}
        </section>

        {/* SECTION 5: Weather Particles & Lightning */}
        <section className="bg-stone-900/40 border border-white/10 rounded-md overflow-hidden">
          <AccordionHeader
            title="5. Weather Particles & Lightning"
            open={openSections.particles}
            onToggle={() => toggleSection('particles')}
            onResetSection={() => onResetStudioSection?.('weatherParticles')}
          />
          {openSections.particles && (
            <div className="p-3 space-y-2.5 border-t border-white/10">
              <SliderRow
                label="Particle Density"
                value={studio.weatherParticles.particleDensityScale}
                min={0}
                max={2.5}
                step={0.05}
                displayValue={`${studio.weatherParticles.particleDensityScale.toFixed(2)}x`}
                onChange={(v) =>
                  onUpdateStudioSection?.('weatherParticles', { particleDensityScale: v })
                }
              />

              <SliderRow
                label="Particle Size"
                value={studio.weatherParticles.particleSizeScale}
                min={0.4}
                max={2.2}
                step={0.05}
                displayValue={`${studio.weatherParticles.particleSizeScale.toFixed(2)}x`}
                onChange={(v) =>
                  onUpdateStudioSection?.('weatherParticles', { particleSizeScale: v })
                }
              />

              <SliderRow
                label="Fall / Drift Speed"
                value={studio.weatherParticles.particleSpeedScale}
                min={0.3}
                max={2.2}
                step={0.05}
                displayValue={`${studio.weatherParticles.particleSpeedScale.toFixed(2)}x`}
                onChange={(v) =>
                  onUpdateStudioSection?.('weatherParticles', { particleSpeedScale: v })
                }
              />

              <SliderRow
                label="Particle Lifetime"
                value={studio.weatherParticles.particleLifetimeScale}
                min={0.4}
                max={2.2}
                step={0.05}
                displayValue={`${studio.weatherParticles.particleLifetimeScale.toFixed(2)}x`}
                onChange={(v) =>
                  onUpdateStudioSection?.('weatherParticles', { particleLifetimeScale: v })
                }
              />

              <SliderRow
                label="Wind Influence"
                value={studio.weatherParticles.particleWindInfluence}
                min={0}
                max={2.5}
                step={0.05}
                displayValue={`${studio.weatherParticles.particleWindInfluence.toFixed(2)}x`}
                onChange={(v) =>
                  onUpdateStudioSection?.('weatherParticles', { particleWindInfluence: v })
                }
              />

              <SliderRow
                label="Rain Splash Intensity"
                value={studio.weatherParticles.rainSplashScale}
                min={0}
                max={2.5}
                step={0.05}
                displayValue={`${studio.weatherParticles.rainSplashScale.toFixed(2)}x`}
                onChange={(v) =>
                  onUpdateStudioSection?.('weatherParticles', { rainSplashScale: v })
                }
              />

              <SliderRow
                label="Ground Impact Effects"
                value={studio.weatherParticles.groundImpactScale}
                min={0}
                max={2.5}
                step={0.05}
                displayValue={`${studio.weatherParticles.groundImpactScale.toFixed(2)}x`}
                onChange={(v) =>
                  onUpdateStudioSection?.('weatherParticles', { groundImpactScale: v })
                }
              />

              <div className="pt-1 border-t border-white/10 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-stone-300 flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-amber-400" />
                    <span>Storm Lightning &amp; Thunder</span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateStudioSection?.('weatherParticles', {
                        lightningEnabled: !studio.weatherParticles.lightningEnabled,
                      })
                    }
                    className={`px-2 py-0.5 rounded text-[10px] border cursor-pointer font-medium ${
                      studio.weatherParticles.lightningEnabled
                        ? 'bg-amber-500/20 text-amber-300 border-amber-400'
                        : 'bg-stone-900 border-white/10 text-stone-400'
                    }`}
                  >
                    {studio.weatherParticles.lightningEnabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>

                <SliderRow
                  label="Lightning Frequency"
                  value={studio.weatherParticles.lightningFrequencyScale}
                  min={0.2}
                  max={3.0}
                  step={0.05}
                  disabled={!studio.weatherParticles.lightningEnabled}
                  displayValue={`${studio.weatherParticles.lightningFrequencyScale.toFixed(2)}x`}
                  onChange={(v) =>
                    onUpdateStudioSection?.('weatherParticles', { lightningFrequencyScale: v })
                  }
                />

                <SliderRow
                  label="Lightning Flash Intensity"
                  value={studio.weatherParticles.lightningIntensityScale}
                  min={0.2}
                  max={2.2}
                  step={0.05}
                  disabled={!studio.weatherParticles.lightningEnabled}
                  displayValue={`${studio.weatherParticles.lightningIntensityScale.toFixed(2)}x`}
                  onChange={(v) =>
                    onUpdateStudioSection?.('weatherParticles', { lightningIntensityScale: v })
                  }
                />

                <SliderRow
                  label="Thunder Frequency"
                  value={studio.weatherParticles.thunderFrequencyScale}
                  min={0.2}
                  max={2.5}
                  step={0.05}
                  disabled={!studio.weatherParticles.lightningEnabled}
                  displayValue={`${studio.weatherParticles.thunderFrequencyScale.toFixed(2)}x`}
                  onChange={(v) =>
                    onUpdateStudioSection?.('weatherParticles', { thunderFrequencyScale: v })
                  }
                />

                <SliderRow
                  label="Thunder Delay Scale"
                  value={studio.weatherParticles.thunderDelayScale}
                  min={0.2}
                  max={2.0}
                  step={0.05}
                  disabled={!studio.weatherParticles.lightningEnabled}
                  displayValue={`${studio.weatherParticles.thunderDelayScale.toFixed(2)}x`}
                  onChange={(v) =>
                    onUpdateStudioSection?.('weatherParticles', { thunderDelayScale: v })
                  }
                />
              </div>
            </div>
          )}
        </section>

        {/* SECTION 6: Water, Ice & Ground Surfaces */}
        <section className="bg-stone-900/40 border border-white/10 rounded-md overflow-hidden">
          <AccordionHeader
            title="6. Water, Ice & Ground Surfaces"
            open={openSections.waterGround}
            onToggle={() => toggleSection('waterGround')}
            onResetSection={() => {
              onResetStudioSection?.('waterTerrain');
              onUpdateOverrides({
                freezeOverride: null,
                groundWetnessOverride: null,
                mudLevelOverride: null,
                snowAccumulationOverride: null,
                sandDepositionOverride: null,
              });
              onUpdateSettings({
                reactionIntensity: 1.0,
                wetnessAccumRate: 1.0,
                snowAccumRate: 1.0,
                freezeRate: 1.0,
                sandAccumRate: 1.0,
                droughtRate: 1.0,
                windResponseScale: 1.0,
                waterRoughnessOverride: null,
                waterTransparencyOverride: null,
                waterReflectionScale: 1.0,
                waterTintStrength: 1.0,
              });
            }}
          />
          {openSections.waterGround && (
            <div className="p-3 space-y-2.5 border-t border-white/10">
              <SliderRow
                label="Water Level Offset"
                value={studio.waterTerrain.waterLevelOffset}
                min={-2.5}
                max={2.5}
                step={0.05}
                displayValue={`${studio.waterTerrain.waterLevelOffset >= 0 ? '+' : ''}${studio.waterTerrain.waterLevelOffset.toFixed(2)}m`}
                onChange={(v) =>
                  onUpdateStudioSection?.('waterTerrain', { waterLevelOffset: v })
                }
              />

              <SliderRow
                label="Wave & Ripple Intensity"
                value={studio.waterTerrain.waterWaveIntensity}
                min={0}
                max={2.5}
                step={0.05}
                displayValue={`${studio.waterTerrain.waterWaveIntensity.toFixed(2)}x`}
                onChange={(v) =>
                  onUpdateStudioSection?.('waterTerrain', { waterWaveIntensity: v })
                }
              />

              <NullableSliderRow
                label="Water Roughness"
                value={settings.waterRoughnessOverride}
                liveFallback={water?.roughness ?? 0.14}
                min={0.02}
                max={0.85}
                step={0.02}
                onChange={(v) => onUpdateSettings({ waterRoughnessOverride: v })}
              />

              <NullableSliderRow
                label="Water Opacity"
                value={settings.waterTransparencyOverride}
                liveFallback={water?.alpha ?? 0.86}
                min={0.25}
                max={0.98}
                step={0.02}
                onChange={(v) => onUpdateSettings({ waterTransparencyOverride: v })}
              />

              <SliderRow
                label="Water Reflection Scale"
                value={settings.waterReflectionScale}
                min={0}
                max={1.5}
                step={0.05}
                displayValue={`${settings.waterReflectionScale.toFixed(2)}x`}
                onChange={(v) => onUpdateSettings({ waterReflectionScale: v })}
              />

              <SliderRow
                label="Water Tint Strength"
                value={settings.waterTintStrength}
                min={0.1}
                max={1.5}
                step={0.05}
                displayValue={`${settings.waterTintStrength.toFixed(2)}x`}
                onChange={(v) => onUpdateSettings({ waterTintStrength: v })}
              />

              <div className="pt-1 border-t border-white/10 space-y-2">
                <NullableSliderRow
                  label="Ice Freeze Coverage"
                  value={
                    overrides.freezeOverride !== null
                      ? Math.round(overrides.freezeOverride * 100)
                      : null
                  }
                  liveFallback={Math.round((ice?.freezeProgress ?? surface.iceFreezeProgress) * 100)}
                  min={0}
                  max={100}
                  step={2}
                  unit="%"
                  onChange={(v) =>
                    onUpdateOverrides({ freezeOverride: v === null ? null : v / 100 })
                  }
                />

                <SliderRow
                  label="Ice Thickness Scale"
                  value={studio.waterTerrain.iceThicknessScale}
                  min={0.3}
                  max={2.0}
                  step={0.05}
                  displayValue={`${studio.waterTerrain.iceThicknessScale.toFixed(2)}x`}
                  onChange={(v) =>
                    onUpdateStudioSection?.('waterTerrain', { iceThicknessScale: v })
                  }
                />

                <SliderRow
                  label="Ice Crack Visibility"
                  value={studio.waterTerrain.iceCrackVisibility}
                  min={0}
                  max={2.2}
                  step={0.05}
                  displayValue={`${studio.waterTerrain.iceCrackVisibility.toFixed(2)}x`}
                  onChange={(v) =>
                    onUpdateStudioSection?.('waterTerrain', { iceCrackVisibility: v })
                  }
                />

                <SliderRow
                  label="Puddle Distribution"
                  value={studio.waterTerrain.puddleDistribution}
                  min={0}
                  max={2.0}
                  step={0.05}
                  displayValue={`${studio.waterTerrain.puddleDistribution.toFixed(2)}x`}
                  onChange={(v) =>
                    onUpdateStudioSection?.('waterTerrain', { puddleDistribution: v })
                  }
                />

                <SliderRow
                  label="Puddle Depth Scale"
                  value={studio.waterTerrain.puddleDepthScale}
                  min={0.2}
                  max={2.0}
                  step={0.05}
                  displayValue={`${studio.waterTerrain.puddleDepthScale.toFixed(2)}x`}
                  onChange={(v) =>
                    onUpdateStudioSection?.('waterTerrain', { puddleDepthScale: v })
                  }
                />
              </div>

              <div className="pt-1 border-t border-white/10 space-y-2">
                <div className="text-[10px] uppercase tracking-wider text-stone-400">
                  Localized Surface Overrides
                </div>

                <NullableSliderRow
                  label="Ground Wetness"
                  value={
                    overrides.groundWetnessOverride !== null
                      ? Math.round(overrides.groundWetnessOverride * 100)
                      : null
                  }
                  liveFallback={Math.round(surface.groundWetness * 100)}
                  min={0}
                  max={100}
                  step={2}
                  unit="%"
                  onChange={(v) =>
                    onUpdateOverrides({ groundWetnessOverride: v === null ? null : v / 100 })
                  }
                />

                <NullableSliderRow
                  label="Mud Level"
                  value={
                    overrides.mudLevelOverride !== null
                      ? Math.round(overrides.mudLevelOverride * 100)
                      : null
                  }
                  liveFallback={Math.round(surface.mudLevel * 100)}
                  min={0}
                  max={100}
                  step={2}
                  unit="%"
                  onChange={(v) =>
                    onUpdateOverrides({ mudLevelOverride: v === null ? null : v / 100 })
                  }
                />

                <NullableSliderRow
                  label="Ground Snow Depth"
                  value={
                    overrides.snowAccumulationOverride !== null
                      ? Math.round(overrides.snowAccumulationOverride * 100)
                      : null
                  }
                  liveFallback={Math.round(surface.snowAccumulation * 100)}
                  min={0}
                  max={100}
                  step={2}
                  unit="%"
                  onChange={(v) =>
                    onUpdateOverrides({ snowAccumulationOverride: v === null ? null : v / 100 })
                  }
                />

                <NullableSliderRow
                  label="Sand Deposition"
                  value={
                    overrides.sandDepositionOverride !== null
                      ? Math.round(overrides.sandDepositionOverride * 100)
                      : null
                  }
                  liveFallback={Math.round(surface.sandDeposition * 100)}
                  min={0}
                  max={100}
                  step={2}
                  unit="%"
                  onChange={(v) =>
                    onUpdateOverrides({ sandDepositionOverride: v === null ? null : v / 100 })
                  }
                />
              </div>

              <div className="pt-1 border-t border-white/10 space-y-2">
                <div className="text-[10px] uppercase tracking-wider text-stone-400">
                  Reaction &amp; Accumulation Rates
                </div>

                <SliderRow
                  label="Reaction Intensity"
                  value={settings.reactionIntensity}
                  min={0}
                  max={2.0}
                  step={0.05}
                  displayValue={`${settings.reactionIntensity.toFixed(2)}x`}
                  onChange={(v) => onUpdateSettings({ reactionIntensity: v })}
                />

                <SliderRow
                  label="Vegetation Wind Sway"
                  value={settings.windResponseScale}
                  min={0}
                  max={2.0}
                  step={0.05}
                  displayValue={`${settings.windResponseScale.toFixed(2)}x`}
                  onChange={(v) => onUpdateSettings({ windResponseScale: v })}
                />

                <SliderRow
                  label="Wetness & Puddle Rate"
                  value={settings.wetnessAccumRate}
                  min={0}
                  max={2.0}
                  step={0.05}
                  displayValue={`${settings.wetnessAccumRate.toFixed(2)}x`}
                  onChange={(v) => onUpdateSettings({ wetnessAccumRate: v })}
                />

                <SliderRow
                  label="Snow & Freeze Rate"
                  value={settings.snowAccumRate}
                  min={0}
                  max={2.0}
                  step={0.05}
                  displayValue={`${settings.snowAccumRate.toFixed(2)}x`}
                  onChange={(v) => onUpdateSettings({ snowAccumRate: v, freezeRate: v })}
                />

                <SliderRow
                  label="Sand Drift Rate"
                  value={settings.sandAccumRate}
                  min={0}
                  max={2.0}
                  step={0.05}
                  displayValue={`${settings.sandAccumRate.toFixed(2)}x`}
                  onChange={(v) => onUpdateSettings({ sandAccumRate: v })}
                />

                <SliderRow
                  label="Drought Dryness Rate"
                  value={settings.droughtRate}
                  min={0}
                  max={2.0}
                  step={0.05}
                  displayValue={`${settings.droughtRate.toFixed(2)}x`}
                  onChange={(v) => onUpdateSettings({ droughtRate: v })}
                />
              </div>
            </div>
          )}
        </section>

        {/* SECTION 7: Environmental Audio */}
        <section className="bg-stone-900/40 border border-white/10 rounded-md overflow-hidden">
          <AccordionHeader
            title="7. Environmental Audio"
            open={openSections.audio}
            onToggle={() => toggleSection('audio')}
            onResetSection={() => onResetStudioSection?.('audio')}
          />
          {openSections.audio && (
            <div className="p-3 space-y-2.5 border-t border-white/10">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-stone-300 flex items-center gap-1.5">
                  {studio.audio.audioEnabled ? (
                    <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5 text-stone-500" />
                  )}
                  <span>Environmental Ambience</span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateStudioSection?.('audio', { audioEnabled: !studio.audio.audioEnabled })
                  }
                  className={`px-2 py-0.5 rounded text-[10px] border cursor-pointer font-medium ${
                    studio.audio.audioEnabled
                      ? 'bg-amber-500/20 text-amber-300 border-amber-400'
                      : 'bg-stone-900 border-white/10 text-stone-400'
                  }`}
                >
                  {studio.audio.audioEnabled ? 'Enabled' : 'Muted'}
                </button>
              </div>

              <SliderRow
                label="Master Volume"
                value={studio.audio.masterVolume}
                min={0}
                max={1.0}
                step={0.05}
                disabled={!studio.audio.audioEnabled}
                displayValue={`${Math.round(studio.audio.masterVolume * 100)}%`}
                onChange={(v) => onUpdateStudioSection?.('audio', { masterVolume: v })}
              />

              <SliderRow
                label="Rain Ambience"
                value={studio.audio.rainVolume}
                min={0}
                max={1.5}
                step={0.05}
                disabled={!studio.audio.audioEnabled}
                displayValue={`${Math.round(studio.audio.rainVolume * 100)}%`}
                onChange={(v) => onUpdateStudioSection?.('audio', { rainVolume: v })}
              />

              <SliderRow
                label="Wind Gusts"
                value={studio.audio.windVolume}
                min={0}
                max={1.5}
                step={0.05}
                disabled={!studio.audio.audioEnabled}
                displayValue={`${Math.round(studio.audio.windVolume * 100)}%`}
                onChange={(v) => onUpdateStudioSection?.('audio', { windVolume: v })}
              />

              <SliderRow
                label="Storm & Thunder"
                value={studio.audio.stormThunderVolume}
                min={0}
                max={1.5}
                step={0.05}
                disabled={!studio.audio.audioEnabled}
                displayValue={`${Math.round(studio.audio.stormThunderVolume * 100)}%`}
                onChange={(v) => onUpdateStudioSection?.('audio', { stormThunderVolume: v })}
              />

              <SliderRow
                label="Snow & Sand Ambience"
                value={studio.audio.snowSandAmbienceVolume}
                min={0}
                max={1.5}
                step={0.05}
                disabled={!studio.audio.audioEnabled}
                displayValue={`${Math.round(studio.audio.snowSandAmbienceVolume * 100)}%`}
                onChange={(v) =>
                  onUpdateStudioSection?.('audio', { snowSandAmbienceVolume: v })
                }
              />
            </div>
          )}
        </section>

        {/* SECTION 8: Quality Profile & Live Diagnostics */}
        <section className="bg-stone-900/40 border border-white/10 rounded-md overflow-hidden">
          <AccordionHeader
            title="8. Quality Profile & Live Diagnostics"
            open={openSections.diagnostics}
            onToggle={() => toggleSection('diagnostics')}
          />
          {openSections.diagnostics && (
            <div className="p-3 space-y-3 border-t border-white/10">
              <div>
                <label className="text-[11px] text-stone-400 mb-1 block">
                  Hardware Quality Profile
                </label>
                <div className="grid grid-cols-4 gap-1">
                  {QUALITY_TIERS.map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => onSetQualityTier?.(q.id)}
                      className={`px-2 py-1 rounded text-[10px] border cursor-pointer font-semibold uppercase tracking-wide ${
                        qualityTier === q.id
                          ? 'bg-amber-500/20 text-amber-300 border-amber-400'
                          : 'bg-stone-900 border-white/10 text-stone-300 hover:bg-stone-800'
                      }`}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                <div className="bg-stone-950/70 border border-white/10 rounded p-1.5">
                  <div className="text-stone-400 text-[9px] uppercase">Frame Rate</div>
                  <div className="font-mono text-emerald-300 font-semibold">
                    {diagnostics ? `${diagnostics.fps} FPS` : '--'}
                  </div>
                </div>
                <div className="bg-stone-950/70 border border-white/10 rounded p-1.5">
                  <div className="text-stone-400 text-[9px] uppercase">Draw Calls</div>
                  <div className="font-mono text-amber-300 font-semibold">
                    {diagnostics ? diagnostics.drawCalls : '--'}
                  </div>
                </div>
                <div className="bg-stone-950/70 border border-white/10 rounded p-1.5">
                  <div className="text-stone-400 text-[9px] uppercase">Active Meshes</div>
                  <div className="font-mono text-sky-300 font-semibold">
                    {diagnostics
                      ? `${diagnostics.activeMeshes}/${diagnostics.totalMeshes}`
                      : '--'}
                  </div>
                </div>
                <div className="bg-stone-950/70 border border-white/10 rounded p-1.5">
                  <div className="text-stone-400 text-[9px] uppercase">Particles</div>
                  <div className="font-mono text-cyan-300 font-semibold">
                    {diagnostics ? diagnostics.activeParticles : '--'}
                  </div>
                </div>
                <div className="bg-stone-950/70 border border-white/10 rounded p-1.5">
                  <div className="text-stone-400 text-[9px] uppercase">Tex / Geo</div>
                  <div className="font-mono text-stone-200 font-semibold">
                    {diagnostics
                      ? `${diagnostics.texturesCount} / ${diagnostics.geometriesCount}`
                      : '--'}
                  </div>
                </div>
                <div className="bg-stone-950/70 border border-white/10 rounded p-1.5">
                  <div className="text-stone-400 text-[9px] uppercase">JS Heap</div>
                  <div className="font-mono text-stone-200 font-semibold">
                    {diagnostics?.jsHeapMB !== null && diagnostics?.jsHeapMB !== undefined
                      ? `${diagnostics.jsHeapMB} MB`
                      : 'N/A'}
                  </div>
                </div>
              </div>

              {diagnostics && (
                <div className="bg-stone-950/70 border border-white/10 rounded p-2 text-[10px]">
                  <div className="text-stone-400 uppercase text-[9px] mb-1">
                    Vegetation Instances ({diagnostics.vegetationInstances.total} total)
                  </div>
                  <div className="grid grid-cols-4 gap-1 text-center font-mono">
                    <div>
                      <span className="text-stone-400">Trees </span>
                      <span className="text-emerald-300">
                        {diagnostics.vegetationInstances.trees}
                      </span>
                    </div>
                    <div>
                      <span className="text-stone-400">Shrubs </span>
                      <span className="text-lime-300">
                        {diagnostics.vegetationInstances.shrubs}
                      </span>
                    </div>
                    <div>
                      <span className="text-stone-400">Rocks </span>
                      <span className="text-stone-300">
                        {diagnostics.vegetationInstances.rocks}
                      </span>
                    </div>
                    <div>
                      <span className="text-stone-400">Grass </span>
                      <span className="text-amber-300">
                        {diagnostics.vegetationInstances.grass}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {renderDiagnostics && (
                <div className="bg-stone-950/70 border border-white/10 rounded p-2 text-[10px] space-y-1">
                  <div className="text-sky-300 uppercase text-[9px] font-semibold">
                    Active WebGL2 Pipeline ({renderDiagnostics.qualityTier.toUpperCase()})
                  </div>
                  <div className="font-mono text-stone-200 flex flex-wrap gap-x-3 gap-y-0.5">
                    <span>
                      Buf {renderDiagnostics.drawingBufferWidth}×
                      {renderDiagnostics.drawingBufferHeight} (
                      {Math.round(renderDiagnostics.renderScale * 100)}%, DPR{' '}
                      {renderDiagnostics.devicePixelRatio.toFixed(1)})
                    </span>
                    <span>MSAA {renderDiagnostics.msaaSamples}x</span>
                    <span>FXAA {renderDiagnostics.fxaaEnabled ? 'On' : 'Off'}</span>
                    <span>Blur {renderDiagnostics.motionBlurEnabled ? 'On' : 'Off'}</span>
                    <span>
                      SSAO {renderDiagnostics.ssaoEnabled ? `${renderDiagnostics.ssaoRatio}x` : 'Off'}
                    </span>
                    <span>SSR {renderDiagnostics.ssrEnabled ? 'On' : 'Off'}</span>
                    <span>
                      Water{' '}
                      {renderDiagnostics.planarWaterReflectionsEnabled
                        ? renderDiagnostics.waterReflectionSize
                        : 'Off'}
                    </span>
                    <span>
                      Shadow {renderDiagnostics.shadowEnabled ? renderDiagnostics.shadowMapSize : 'Off'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Save Custom Preset Modal */}
      {saveModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-xs bg-stone-900 border border-white/20 rounded-lg p-4 space-y-3 shadow-2xl">
            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-100">
              Save Custom Preset
            </h3>
            <input
              type="text"
              value={saveNameInput}
              onChange={(e) => setSaveNameInput(e.target.value)}
              placeholder="Preset name..."
              autoFocus
              className="w-full bg-stone-950 border border-white/20 rounded px-2.5 py-1.5 text-xs text-stone-100 focus:outline-none focus:border-amber-400"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSaveModalOpen(false)}
                className="px-3 py-1 bg-stone-800 text-stone-300 rounded text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveCustom}
                className="px-3 py-1 bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold rounded text-xs cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rename Custom Preset Modal */}
      {renameModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-xs bg-stone-900 border border-white/20 rounded-lg p-4 space-y-3 shadow-2xl">
            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-100">
              Rename Custom Preset
            </h3>
            <input
              type="text"
              value={renameNameInput}
              onChange={(e) => setRenameNameInput(e.target.value)}
              placeholder="New preset name..."
              autoFocus
              className="w-full bg-stone-950 border border-white/20 rounded px-2.5 py-1.5 text-xs text-stone-100 focus:outline-none focus:border-amber-400"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameModalOpen(false)}
                className="px-3 py-1 bg-stone-800 text-stone-300 rounded text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleRenameCustom}
                className="px-3 py-1 bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold rounded text-xs cursor-pointer"
              >
                Rename
              </button>
            </div>
          </div>
        </div>
      )}

      {/* JSON Export / Import Modal */}
      {jsonModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-lg bg-stone-900 border border-white/20 rounded-lg p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-stone-100">
                Export / Import Studio Preset JSON
              </h3>
              <button
                type="button"
                onClick={() => setJsonModalOpen(false)}
                className="text-stone-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <textarea
              value={jsonText}
              onChange={(e) => {
                setJsonText(e.target.value);
                setJsonError(null);
              }}
              rows={12}
              className="w-full bg-stone-950 border border-white/15 rounded p-2 text-[10px] font-mono text-stone-200 focus:outline-none focus:border-amber-400 resize-none"
            />

            {jsonError && (
              <div className="p-2 bg-rose-950/80 border border-rose-500/40 text-rose-300 rounded text-xs">
                {jsonError}
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(jsonText);
                    setJsonCopied(true);
                    setTimeout(() => setJsonCopied(false), 2000);
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-stone-800 text-stone-200 hover:text-white rounded text-xs border border-white/10 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{jsonCopied ? 'Copied!' : 'Copy JSON'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const blob = new Blob([jsonText], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `iron-trajectory-${selectedPresetId}.json`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-stone-800 text-stone-200 hover:text-white rounded text-xs border border-white/10 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setJsonModalOpen(false)}
                  className="px-3 py-1.5 bg-stone-800 text-stone-300 hover:text-white rounded text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApplyJsonImport}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold rounded text-xs cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Validate &amp; Apply</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
