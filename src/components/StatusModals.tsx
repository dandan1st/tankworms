import { useState } from 'react';
import { Volume2 } from 'lucide-react';
import { soundEngine } from '../game/audio';
import type {
  GraphicsSettings,
  MatchStats,
  RenderPipelineDiagnostics,
  WorldQualityTier,
} from '../game/types';

interface PauseModalProps {
  graphics: GraphicsSettings;
  engineBackend: 'WebGL2';
  qualityTier?: WorldQualityTier;
  renderDiagnostics?: RenderPipelineDiagnostics;
  onUpdateGraphics: (next: GraphicsSettings) => void;
  onSelectQualityTier?: (tier: WorldQualityTier) => void;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

const QUALITY_PRESETS: Array<{ id: WorldQualityTier; label: string }> = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
  { id: 'ultra', label: 'Ultra' },
];

export function PauseModal({
  graphics,
  engineBackend,
  qualityTier = 'medium',
  renderDiagnostics,
  onUpdateGraphics,
  onSelectQualityTier,
  onResume,
  onRestart,
  onTitle,
}: PauseModalProps) {
  const [, setAudioRev] = useState(0);
  const bumpAudio = () => setAudioRev((v) => v + 1);

  const effectivePreset = renderDiagnostics?.qualityTier ?? qualityTier;
  const isSoftware = renderDiagnostics?.isSoftwareRenderer ?? false;

  const toggles: Array<{
    key: 'shadows' | 'ssao' | 'bloom' | 'fxaa' | 'sharpen' | 'motionBlur' | 'ssr' | 'planarWaterReflections';
    label: string;
    desc: string;
  }> = [
    { key: 'shadows', label: 'Dynamic Shadows', desc: 'PCF directional sun shadow mapping' },
    { key: 'ssao', label: 'Ambient Occlusion (SSAO2)', desc: 'Screen-space depth crevice shadowing' },
    { key: 'bloom', label: 'Bloom & ACES Filmic', desc: 'HDR explosive glow and tone mapping' },
    { key: 'fxaa', label: 'FXAA Post Anti-Aliasing', desc: 'Fast edge smoothing (slight softness vs MSAA)' },
    { key: 'sharpen', label: 'Controlled Sharpening', desc: 'Crispness filter pass (0.22 edge contrast)' },
    { key: 'motionBlur', label: 'Motion Blur', desc: 'Optional velocity blur during fast camera pans' },
    { key: 'ssr', label: 'Screen-Space Reflections (SSR)', desc: 'WebGL2 screen-space surface reflections' },
    {
      key: 'planarWaterReflections',
      label: 'Planar Water Reflections',
      desc: 'Mirror plane reflections for lakes, rivers & puddles',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-heading"
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-stone-900 border border-white/15 rounded-lg p-6 text-stone-100 shadow-2xl space-y-5">
        <div className="flex items-center justify-between pb-3 border-b border-white/10">
          <h2 id="pause-heading" className="font-display-tactical text-2xl font-bold uppercase tracking-wide">
            Battlefield Paused
          </h2>
          <span className="text-xs font-mono-telemetry text-stone-400">
            Renderer: {engineBackend}
            {effectivePreset === 'custom' ? ' · Custom' : ` · ${effectivePreset.toUpperCase()}`}
          </span>
        </div>

        {/* Audio Option Menu */}
        <div className="space-y-3 bg-stone-950/80 border border-white/10 rounded-md p-3.5">
          <div className="text-xs font-semibold text-amber-400 uppercase tracking-wider flex items-center gap-2">
            <Volume2 className="w-4 h-4" />
            <span>Audio &amp; Ambience Options</span>
          </div>

          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-medium text-stone-200">Master Ambience &amp; FX Mute</div>
              <div className="text-[11px] text-stone-400">Silence all sound effects and weather loops</div>
            </div>
            <button
              type="button"
              onClick={() => {
                soundEngine.muted = !soundEngine.muted;
                bumpAudio();
              }}
              className={`px-3 py-1.5 text-xs rounded border font-semibold cursor-pointer ${
                soundEngine.muted
                  ? 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                  : 'bg-stone-800 border-white/20 text-stone-200'
              }`}
            >
              {soundEngine.muted ? 'Muted' : 'Enabled'}
            </button>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <label htmlFor="master-volume-slider" className="text-stone-300">
                Master Volume
              </label>
              <span className="font-mono-telemetry font-semibold text-amber-400">
                {Math.round(soundEngine.masterVolume * 100)}%
              </span>
            </div>
            <input
              id="master-volume-slider"
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(soundEngine.masterVolume * 100)}
              onChange={(e) => {
                soundEngine.masterVolume = Number(e.target.value) / 100;
                soundEngine.syncMasterVolume();
                bumpAudio();
              }}
              className="w-full artillery-slider"
            />
          </div>
        </div>

        {/* Graphics Quality Preset & Fine Controls */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-stone-300 uppercase tracking-wider">
              Graphics &amp; Post-Processing Pipeline
            </div>
            {effectivePreset === 'custom' && (
              <span className="text-[10px] font-mono-telemetry px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300">
                CUSTOM PROFILE
              </span>
            )}
          </div>

          {/* Preset Selector */}
          {onSelectQualityTier && (
            <div className="grid grid-cols-4 gap-1.5">
              {QUALITY_PRESETS.map((preset) => {
                const active = effectivePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={isSoftware && preset.id !== 'low'}
                    onClick={() => onSelectQualityTier(preset.id)}
                    className={`py-1.5 rounded text-xs font-semibold uppercase tracking-wide border transition cursor-pointer disabled:opacity-40 ${
                      active
                        ? 'bg-amber-500/20 text-amber-300 border-amber-400'
                        : 'bg-stone-950/70 text-stone-300 border-white/10 hover:border-white/25'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Resolution, MSAA, Shadow Res & SSAO Ratio */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-stone-950/60 border border-white/10 rounded-md p-3">
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="render-scale-slider" className="text-stone-300">
                  Render Scale
                </label>
                <span className="font-mono-telemetry font-semibold text-amber-400">
                  {Math.round(graphics.renderScale * 100)}%
                </span>
              </div>
              <input
                id="render-scale-slider"
                type="range"
                min={50}
                max={100}
                step={5}
                disabled={isSoftware}
                value={Math.round(graphics.renderScale * 100)}
                onChange={(e) =>
                  onUpdateGraphics({ ...graphics, renderScale: Number(e.target.value) / 100 })
                }
                className="w-full artillery-slider"
              />
            </div>

            <div>
              <div className="text-xs text-stone-300 mb-1">MSAA Samples</div>
              <div className="grid grid-cols-3 gap-1">
                {([1, 2, 4] as const).map((samples) => (
                  <button
                    key={samples}
                    type="button"
                    disabled={isSoftware && samples > 1}
                    onClick={() => onUpdateGraphics({ ...graphics, msaaSamples: samples })}
                    className={`py-1 rounded text-xs font-mono-telemetry border cursor-pointer disabled:opacity-40 ${
                      graphics.msaaSamples === samples
                        ? 'bg-amber-500/20 text-amber-300 border-amber-400 font-semibold'
                        : 'bg-stone-900 border-white/10 text-stone-300'
                    }`}
                  >
                    {samples}x
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs text-stone-300 mb-1">Shadow Resolution</div>
              <div className="grid grid-cols-4 gap-1">
                {([512, 1024, 2048, 4096] as const).map((res) => (
                  <button
                    key={res}
                    type="button"
                    disabled={!graphics.shadows || (isSoftware && res > 512)}
                    onClick={() => onUpdateGraphics({ ...graphics, shadowMapSize: res })}
                    className={`py-1 rounded text-[11px] font-mono-telemetry border cursor-pointer disabled:opacity-40 ${
                      graphics.shadowMapSize === res
                        ? 'bg-amber-500/20 text-amber-300 border-amber-400 font-semibold'
                        : 'bg-stone-900 border-white/10 text-stone-300'
                    }`}
                  >
                    {res}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs text-stone-300 mb-1">SSAO2 Resolution &amp; Water Mirror</div>
              <div className="grid grid-cols-2 gap-1.5">
                <div className="grid grid-cols-3 gap-1">
                  {([0.5, 0.75, 1.0] as const).map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      disabled={!graphics.ssao || isSoftware}
                      onClick={() => onUpdateGraphics({ ...graphics, ssaoRatio: ratio })}
                      className={`py-1 rounded text-[10px] font-mono-telemetry border cursor-pointer disabled:opacity-40 ${
                        graphics.ssaoRatio === ratio
                          ? 'bg-amber-500/20 text-amber-300 border-amber-400 font-semibold'
                          : 'bg-stone-900 border-white/10 text-stone-300'
                      }`}
                    >
                      {Math.round(ratio * 100)}%
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {([256, 512, 1024] as const).map((size) => (
                    <button
                      key={size}
                      type="button"
                      disabled={!graphics.planarWaterReflections || isSoftware}
                      onClick={() => onUpdateGraphics({ ...graphics, waterReflectionSize: size })}
                      className={`py-1 rounded text-[10px] font-mono-telemetry border cursor-pointer disabled:opacity-40 ${
                        graphics.waterReflectionSize === size
                          ? 'bg-sky-500/20 text-sky-300 border-sky-400 font-semibold'
                          : 'bg-stone-900 border-white/10 text-stone-300'
                      }`}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Pipeline Pass Toggles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {toggles.map((item) => {
              const disabled = isSoftware && item.key !== 'shadows';
              return (
                <label
                  key={item.key}
                  className={`flex items-center justify-between gap-2 p-2.5 rounded bg-stone-950/60 border border-white/10 ${
                    disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-stone-100 truncate">{item.label}</div>
                    <div className="text-[11px] text-stone-400 truncate">{item.desc}</div>
                  </div>
                  <input
                    type="checkbox"
                    disabled={disabled}
                    checked={graphics[item.key]}
                    onChange={(e) =>
                      onUpdateGraphics({ ...graphics, [item.key]: e.target.checked })
                    }
                    className="w-4 h-4 accent-amber-500 cursor-pointer shrink-0 disabled:cursor-not-allowed"
                  />
                </label>
              );
            })}
          </div>
        </div>

        {/* Live WebGL2 Rendering Diagnostics */}
        {renderDiagnostics && (
          <div
            data-testid="render-diagnostics"
            className="bg-stone-950/85 border border-white/10 rounded-md p-3 space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
                Applied WebGL2 Render Pipeline Diagnostics
              </span>
              <span className="text-[10px] font-mono-telemetry text-stone-400 truncate max-w-[260px]">
                {renderDiagnostics.rendererName}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] font-mono-telemetry">
              <div className="bg-stone-900/80 border border-white/10 rounded px-2 py-1.5">
                <div className="text-[10px] text-stone-400">Drawing Buffer</div>
                <div className="text-stone-100 font-semibold">
                  {renderDiagnostics.drawingBufferWidth}×{renderDiagnostics.drawingBufferHeight}
                </div>
              </div>
              <div className="bg-stone-900/80 border border-white/10 rounded px-2 py-1.5">
                <div className="text-[10px] text-stone-400">DPR / Scale / HW</div>
                <div className="text-stone-100 font-semibold">
                  {renderDiagnostics.devicePixelRatio.toFixed(1)} ·{' '}
                  {Math.round(renderDiagnostics.renderScale * 100)}% ·{' '}
                  {renderDiagnostics.hardwareScalingLevel.toFixed(2)}
                </div>
              </div>
              <div className="bg-stone-900/80 border border-white/10 rounded px-2 py-1.5">
                <div className="text-[10px] text-stone-400">AA / Sharpen / Blur</div>
                <div className="text-stone-100 font-semibold">
                  MSAA {renderDiagnostics.msaaSamples}x · FXAA{' '}
                  {renderDiagnostics.fxaaEnabled ? 'On' : 'Off'} · Blur{' '}
                  {renderDiagnostics.motionBlurEnabled ? 'On' : 'Off'}
                </div>
              </div>
              <div className="bg-stone-900/80 border border-white/10 rounded px-2 py-1.5">
                <div className="text-[10px] text-stone-400">SSAO2 / Bloom</div>
                <div className="text-stone-100 font-semibold">
                  SSAO {renderDiagnostics.ssaoEnabled ? `${renderDiagnostics.ssaoRatio}x` : 'Off'} ·
                  Bloom {renderDiagnostics.bloomEnabled ? 'On' : 'Off'}
                </div>
              </div>
              <div className="bg-stone-900/80 border border-white/10 rounded px-2 py-1.5">
                <div className="text-[10px] text-stone-400">Reflections (SSR / Mirror)</div>
                <div className="text-stone-100 font-semibold">
                  SSR {renderDiagnostics.ssrEnabled ? 'On' : 'Off'} · Water{' '}
                  {renderDiagnostics.planarWaterReflectionsEnabled
                    ? `${renderDiagnostics.waterReflectionSize}`
                    : 'Off'}
                </div>
              </div>
              <div className="bg-stone-900/80 border border-white/10 rounded px-2 py-1.5">
                <div className="text-[10px] text-stone-400">Shadows / Sharpen</div>
                <div className="text-stone-100 font-semibold">
                  {renderDiagnostics.shadowEnabled
                    ? `${renderDiagnostics.shadowMapSize}px`
                    : 'Off'}{' '}
                  · Sharp {renderDiagnostics.sharpenEnabled ? 'On' : 'Off'}
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-3 gap-2.5 pt-1">
          <button
            type="button"
            onClick={onResume}
            className="py-2.5 bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-xs rounded cursor-pointer"
          >
            Resume
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="py-2.5 bg-stone-800 hover:bg-stone-700 text-stone-100 font-medium text-xs rounded border border-white/15 cursor-pointer"
          >
            Restart Sector
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="py-2.5 bg-stone-950 hover:bg-stone-800 text-stone-300 font-medium text-xs rounded border border-white/15 cursor-pointer"
          >
            Title Screen
          </button>
        </div>
      </div>
    </div>
  );
}

interface GameOverModalProps {
  stats: MatchStats;
  hasNextLevel: boolean;
  onPlayAgain: () => void;
  onNextLevel: () => void;
  onTitle: () => void;
}

export function GameOverModal({
  stats,
  hasNextLevel,
  onPlayAgain,
  onNextLevel,
  onTitle,
}: GameOverModalProps) {
  const victory = stats.winnerTeam === 'player';

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gameover-heading"
    >
      <div className="w-full max-w-md bg-stone-900 border border-white/15 rounded-lg p-6 text-stone-100 shadow-2xl">
        <div className="text-xs font-mono-telemetry text-stone-400 mb-1">{stats.levelName}</div>
        <h2
          id="gameover-heading"
          className={`font-display-tactical text-3xl font-bold uppercase tracking-wide ${
            victory ? 'text-amber-400' : 'text-rose-400'
          }`}
        >
          {victory ? 'Sector Secured' : 'Squad Eliminated'}
        </h2>
        <p className="text-xs text-stone-300 mt-1">
          {victory
            ? 'All opposing armored units neutralized across the valley.'
            : 'Enemy artillery overwhelmed your armored column.'}
        </p>

        <div className="grid grid-cols-2 gap-3 mt-5">
          <div className="p-3 rounded bg-stone-950/70 border border-white/10">
            <div className="text-[11px] text-stone-400">Damage Dealt</div>
            <div className="text-xl font-mono-telemetry font-bold text-stone-100">
              {stats.totalDamageDealt}
            </div>
          </div>
          <div className="p-3 rounded bg-stone-950/70 border border-white/10">
            <div className="text-[11px] text-stone-400">Turns Elapsed</div>
            <div className="text-xl font-mono-telemetry font-bold text-stone-100">
              {stats.turnsElapsed}
            </div>
          </div>
          <div className="p-3 rounded bg-stone-950/70 border border-white/10">
            <div className="text-[11px] text-stone-400">Direct Hits</div>
            <div className="text-xl font-mono-telemetry font-bold text-amber-400">
              {stats.directHits}
            </div>
          </div>
          <div className="p-3 rounded bg-stone-950/70 border border-white/10">
            <div className="text-[11px] text-stone-400">Craters Carved</div>
            <div className="text-xl font-mono-telemetry font-bold text-stone-100">
              {stats.cratersCarved}
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 mt-6">
          <button
            type="button"
            data-start="true"
            onClick={victory && hasNextLevel ? onNextLevel : onPlayAgain}
            className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-xs uppercase tracking-wider rounded cursor-pointer"
          >
            {victory && hasNextLevel ? 'Next Sector' : 'Play Again'}
          </button>
          <button
            type="button"
            onClick={onPlayAgain}
            className="px-4 py-2.5 bg-stone-800 hover:bg-stone-700 text-stone-100 font-medium text-xs rounded border border-white/15 cursor-pointer"
          >
            Replay
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="px-4 py-2.5 bg-stone-950 hover:bg-stone-800 text-stone-300 font-medium text-xs rounded border border-white/15 cursor-pointer"
          >
            Title
          </button>
        </div>
      </div>
    </div>
  );
}
