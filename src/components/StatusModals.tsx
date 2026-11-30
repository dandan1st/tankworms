import type { GraphicsSettings, MatchStats } from '../game/types';

interface PauseModalProps {
  graphics: GraphicsSettings;
  engineBackend: 'WebGL2';
  onUpdateGraphics: (next: GraphicsSettings) => void;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

export function PauseModal({
  graphics,
  engineBackend,
  onUpdateGraphics,
  onResume,
  onRestart,
  onTitle,
}: PauseModalProps) {
  const toggles: Array<{ key: keyof Omit<GraphicsSettings, 'renderScale'>; label: string; desc: string }> = [
    { key: 'shadows', label: 'Dynamic Shadows', desc: 'PCF directional sun shadow mapping' },
    { key: 'ssao', label: 'Ambient Occlusion (SSAO2)', desc: 'Screen-space depth crevice shadowing' },
    { key: 'bloom', label: 'Bloom & ACES Filmic', desc: 'HDR explosive glow and tone mapping' },
    { key: 'motionBlur', label: 'Motion Blur', desc: 'Velocity blur during fast pans & tracking' },
    { key: 'rayTracedReflections', label: 'Screen-Space & Water Reflections', desc: 'Planar water mirror & WebGL2 SSR reflections' },
  ];

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-heading"
    >
      <div className="w-full max-w-lg bg-stone-900 border border-white/15 rounded-lg p-6 text-stone-100 shadow-2xl">
        <div className="flex items-center justify-between pb-3 border-b border-white/10">
          <h2 id="pause-heading" className="font-display-tactical text-2xl font-bold uppercase tracking-wide">
            Battlefield Paused
          </h2>
          <span className="text-xs font-mono-telemetry text-stone-400">
            Renderer: {engineBackend}
          </span>
        </div>

        <div className="mt-4 space-y-2.5">
          <div className="text-xs font-semibold text-stone-300 uppercase tracking-wider">
            Graphics & Post-Processing Pipeline
          </div>
          {toggles.map((item) => (
            <label
              key={item.key}
              className="flex items-center justify-between p-2.5 rounded bg-stone-950/60 border border-white/10 cursor-pointer"
            >
              <div>
                <div className="text-xs font-medium text-stone-100">{item.label}</div>
                <div className="text-[11px] text-stone-400">{item.desc}</div>
              </div>
              <input
                type="checkbox"
                checked={graphics[item.key]}
                onChange={(e) =>
                  onUpdateGraphics({ ...graphics, [item.key]: e.target.checked })
                }
                className="w-4 h-4 accent-amber-500 cursor-pointer"
              />
            </label>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-2.5 mt-6">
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
