import type { LevelConfig, TankLivery, TankUpgrades } from '../game/types';

interface TitleOverlayProps {
  levels: LevelConfig[];
  selectedLevelId: string;
  onSelectLevel: (id: string) => void;
  onStartBattle: () => void;
  onOpenHangar: () => void;
  livery: TankLivery;
  upgrades: TankUpgrades;
}

export function TitleOverlay({
  levels,
  selectedLevelId,
  onSelectLevel,
  onStartBattle,
  onOpenHangar,
  livery,
  upgrades,
}: TitleOverlayProps) {
  const activeLevel = levels.find((l) => l.id === selectedLevelId) ?? levels[0];
  const totalUpgrades =
    upgrades.armorLevel + upgrades.barrelLevel + upgrades.engineLevel + upgrades.ballisticsLevel;

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none p-6 md:p-10">
      {/* Subtle left-side scrim for crisp typography contrast over the live 3D battlefield */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(12,13,16,0.88) 0%, rgba(12,13,16,0.52) 44%, rgba(12,13,16,0.12) 100%)',
        }}
      />

      {/* Top Brand Emblem & Primary Controls */}
      <div className="relative z-10 flex flex-col md:flex-row md:items-start justify-between gap-6">
        <div className="max-w-xl pointer-events-auto">
          {/* Bespoke SVG Tactical Armor Crest Lockup */}
          <div className="flex items-center gap-4 mb-5">
            <svg
              viewBox="0 0 64 64"
              className="w-12 h-12 shrink-0"
              aria-hidden="true"
            >
              <polygon
                points="32,4 58,18 58,46 32,60 6,46 6,18"
                fill="rgba(24,24,27,0.92)"
                stroke="#f59e0b"
                strokeWidth="2.5"
              />
              <path
                d="M16 38 L22 30 L40 30 L48 38 L44 43 L20 43 Z"
                fill="#e7e5e4"
              />
              <rect x="25" y="22" width="14" height="8" rx="1.5" fill="#f59e0b" />
              <line x1="39" y1="25" x2="54" y2="17" stroke="#f59e0b" strokeWidth="3.5" strokeLinecap="round" />
            </svg>
            <div>
              <h1 className="font-display-tactical text-4xl md:text-5xl font-bold tracking-wide uppercase text-stone-50 hud-text-shadow leading-none">
                Iron Trajectory
              </h1>
              <p className="text-xs md:text-sm text-stone-300 mt-1.5 tracking-wide">
                3D Multi-Level Ballistic Artillery · Destructible Terrain · Dynamic Weather
              </p>
            </div>
          </div>

          {/* Active Level Typographic Showcase */}
          <div className="mb-6 pt-4 border-t border-white/15">
            <div className="text-xs text-stone-400 font-medium mb-1">
              {activeLevel.theater}
            </div>
            <h2
              className={`${activeLevel.typography.titleFontClass} ${activeLevel.typography.trackingClass} ${
                activeLevel.typography.caseStyle === 'uppercase' ? 'uppercase' : ''
              } text-3xl md:text-4xl font-bold leading-tight text-balance`}
              style={{ color: activeLevel.typography.accentColor }}
            >
              {activeLevel.name}
            </h2>
            <p className="text-sm text-stone-200 mt-2 max-w-lg leading-relaxed">
              {activeLevel.description}
            </p>
            <div className="flex items-center gap-3 mt-3 text-xs text-stone-300 font-mono-telemetry">
              <span>{activeLevel.typography.subtitle}</span>
            </div>
          </div>

          {/* Primary Actions (<= 2 actions) */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-start="true"
              onClick={onStartBattle}
              className="px-6 py-3 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-stone-950 font-semibold text-sm tracking-wide rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-lg"
            >
              Deploy to Battlefield
            </button>
            <button
              type="button"
              onClick={onOpenHangar}
              className="px-5 py-3 bg-stone-900/90 hover:bg-stone-800 text-stone-100 border border-white/20 font-medium text-sm rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Customize Tank ({livery.name} · +{totalUpgrades} Upgrades)
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Theater Selector & Single-line Controls Hint */}
      <div className="relative z-10 flex flex-col gap-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pointer-events-auto max-w-6xl">
          {levels.map((lvl, idx) => {
            const selected = lvl.id === selectedLevelId;
            return (
              <button
                key={lvl.id}
                type="button"
                onClick={() => onSelectLevel(lvl.id)}
                className={`text-left p-3.5 rounded-md border transition-colors cursor-pointer ${
                  selected
                    ? 'bg-stone-900/95 border-amber-400 text-stone-50'
                    : 'bg-stone-950/80 border-white/15 text-stone-300 hover:bg-stone-900/90 hover:border-white/30'
                }`}
              >
                <div className="flex items-center justify-between text-xs text-stone-400 mb-1 font-mono-telemetry">
                  <span>0{idx + 1}.</span>
                  <span className="capitalize">{lvl.waterBody === 'ocean' ? 'ocean shore' : lvl.biome}</span>
                </div>
                <div
                  className={`${lvl.typography.titleFontClass} ${lvl.typography.trackingClass} ${
                    lvl.typography.caseStyle === 'uppercase' ? 'uppercase' : ''
                  } text-base font-bold truncate`}
                  style={{ color: selected ? lvl.typography.accentColor : undefined }}
                >
                  {lvl.name}
                </div>
                <div className="text-xs text-stone-400 mt-1 truncate">
                  {lvl.waterBody === 'ocean'
                    ? 'Ocean Breeze / Rain'
                    : lvl.defaultWeather === 'clear'
                      ? 'Clear / Rain'
                      : lvl.defaultWeather === 'sandstorm'
                        ? 'Sandstorm'
                        : lvl.defaultWeather === 'blizzard'
                          ? 'Blizzard'
                          : 'Coastal Squall'}
                </div>
              </button>
            );
          })}
        </div>

        <div className="text-xs text-stone-300/90 hud-text-shadow font-mono-telemetry">
          A/D & R/F Drive 3D · Drag Orbit 360° · Right-Drag/IJKL Pan · Wheel Zoom · W/S Pitch · Q/E Turret · 1-5 Ammo · Space Fire
        </div>
      </div>
    </div>
  );
}
