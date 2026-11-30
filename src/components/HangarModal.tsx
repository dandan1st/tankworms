import { LIVERY_PRESETS, type CamoPattern, type TankLivery, type TankUpgrades } from '../game/types';
import { computeMaxFuel, computeMaxHp } from '../game/rules';

interface HangarModalProps {
  livery: TankLivery;
  upgrades: TankUpgrades;
  onChangeLivery: (next: TankLivery) => void;
  onChangeUpgrades: (next: TankUpgrades) => void;
  onClose: () => void;
}

const MAX_UPGRADE_POINTS = 6;

const UPGRADE_ROWS: Array<{
  key: keyof TankUpgrades;
  label: string;
  effect: string;
}> = [
  { key: 'armorLevel', label: 'Reactive Armor', effect: '+20 HP & blast resistance per tier' },
  { key: 'barrelLevel', label: 'Rifled Cannon', effect: '+6% velocity & +8% damage per tier' },
  { key: 'engineLevel', label: 'Turbine Drivetrain', effect: '+25 fuel & steeper hill climb per tier' },
  { key: 'ballisticsLevel', label: 'Ballistic Computer', effect: 'Extends live wind-compensated aim arc' },
];

const PATTERNS: Array<{ id: CamoPattern; label: string }> = [
  { id: 'solid', label: 'Rolled Steel' },
  { id: 'digital', label: 'Digital Camo' },
  { id: 'stripes', label: 'Tiger Stripe' },
  { id: 'arctic', label: 'Splinter' },
];

export function HangarModal({
  livery,
  upgrades,
  onChangeLivery,
  onChangeUpgrades,
  onClose,
}: HangarModalProps) {
  const spentPoints =
    upgrades.armorLevel + upgrades.barrelLevel + upgrades.engineLevel + upgrades.ballisticsLevel;
  const remainingPoints = MAX_UPGRADE_POINTS - spentPoints;

  const adjustUpgrade = (key: keyof TankUpgrades, delta: number) => {
    const cur = upgrades[key];
    const nextVal = cur + delta;
    if (nextVal < 0 || nextVal > 3) return;
    if (delta > 0 && remainingPoints <= 0) return;
    onChangeUpgrades({ ...upgrades, [key]: nextVal });
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/70"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hangar-title"
    >
      <div className="w-full max-w-3xl bg-stone-900 border border-white/15 rounded-lg p-6 text-stone-100 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-4 border-b border-white/10">
          <div>
            <h2 id="hangar-title" className="font-display-tactical text-2xl font-bold uppercase tracking-wide">
              Tank Armory & Paint Bay
            </h2>
            <p className="text-xs text-stone-400 mt-0.5">
              Customize squad livery and allocate {MAX_UPGRADE_POINTS} engineering upgrade points
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-xs rounded cursor-pointer whitespace-nowrap"
          >
            Confirm Loadout
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-5">
          {/* Livery & Paint Section */}
          <div>
            <h3 className="text-sm font-semibold text-stone-200 mb-3">Livery & Camouflage</h3>
            <div className="grid grid-cols-2 gap-2 mb-4">
              {LIVERY_PRESETS.map((preset) => {
                const active = livery.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onChangeLivery({ ...preset })}
                    className={`flex items-center gap-2.5 p-2.5 rounded border text-left text-xs transition-colors cursor-pointer ${
                      active
                        ? 'bg-stone-800 border-amber-400 text-stone-50'
                        : 'bg-stone-950/60 border-white/10 text-stone-300 hover:border-white/25'
                    }`}
                  >
                    <span
                      className="w-5 h-5 rounded-sm shrink-0 border border-white/20"
                      style={{
                        background: `linear-gradient(135deg, ${preset.primaryHex} 60%, ${preset.accentHex} 60%)`,
                      }}
                    />
                    <span className="truncate font-medium">{preset.name}</span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-3 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="primary-paint" className="text-xs text-stone-300">
                  Hull Base Paint
                </label>
                <input
                  id="primary-paint"
                  type="color"
                  value={livery.primaryHex}
                  onChange={(e) =>
                    onChangeLivery({ ...livery, id: 'custom', name: 'Custom Paint', primaryHex: e.target.value })
                  }
                  className="w-10 h-7 bg-transparent border border-white/20 rounded cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <label htmlFor="accent-paint" className="text-xs text-stone-300">
                  Turret & Stripe Accent
                </label>
                <input
                  id="accent-paint"
                  type="color"
                  value={livery.accentHex}
                  onChange={(e) =>
                    onChangeLivery({ ...livery, id: 'custom', name: 'Custom Paint', accentHex: e.target.value })
                  }
                  className="w-10 h-7 bg-transparent border border-white/20 rounded cursor-pointer"
                />
              </div>

              <div>
                <div className="text-xs text-stone-300 mb-1.5">Camo Pattern</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {PATTERNS.map((pat) => (
                    <button
                      key={pat.id}
                      type="button"
                      onClick={() => onChangeLivery({ ...livery, pattern: pat.id })}
                      className={`py-1.5 px-2 text-xs rounded border cursor-pointer transition-colors ${
                        livery.pattern === pat.id
                          ? 'bg-amber-500 text-stone-950 border-amber-400 font-semibold'
                          : 'bg-stone-950/60 text-stone-300 border-white/10 hover:border-white/25'
                      }`}
                    >
                      {pat.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Upgrades Section */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-stone-200">Subsystem Upgrades</h3>
              <span className="text-xs font-mono-telemetry text-amber-400">
                {remainingPoints} pts available
              </span>
            </div>

            <div className="space-y-3">
              {UPGRADE_ROWS.map((row) => {
                const level = upgrades[row.key];
                return (
                  <div
                    key={row.key}
                    className="p-3 rounded bg-stone-950/65 border border-white/10"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs font-semibold text-stone-100">{row.label}</div>
                        <div className="text-[11px] text-stone-400">{row.effect}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          aria-label={`Decrease ${row.label}`}
                          disabled={level <= 0}
                          onClick={() => adjustUpgrade(row.key, -1)}
                          className="w-7 h-7 rounded bg-stone-800 hover:bg-stone-700 disabled:opacity-35 text-sm font-bold cursor-pointer"
                        >
                          -
                        </button>
                        <span className="w-8 text-center text-xs font-mono-telemetry">
                          T{level}/3
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase ${row.label}`}
                          disabled={level >= 3 || remainingPoints <= 0}
                          onClick={() => adjustUpgrade(row.key, 1)}
                          className="w-7 h-7 rounded bg-stone-800 hover:bg-stone-700 disabled:opacity-35 text-sm font-bold cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between text-xs font-mono-telemetry text-stone-300">
              <span>Max Hull: {computeMaxHp(upgrades)} HP</span>
              <span>Fuel Tank: {computeMaxFuel(upgrades)} L</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
