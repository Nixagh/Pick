import React, { useMemo } from 'react';
import { SpinTheme } from '@banpick/shared';

export interface ScenePalette {
  sky: string;
  ground: string;
  hillFar: string;
  hillNear: string;
  path: string;
  road: string;
  roadLine: string;
  fog: string;
  moonCore: string;
  moonGlow: string;
  star: string;
  cloud: string;
  tree: string;
  treeLight: string;
  trunk: string;
  lamp: string;
  lampGlow: string;
  accent: string;
  accentSoft: string;
  signBg: string;
  signBorder: string;
  signText: string;
  signSubBg: string;
  signSubText: string;
  busBody: string;
  busRoof: string;
  busWindow: string;
  busGlow: string;
  swing: string;
  flower: string;
  vignette: string;
}

export const SCENE_PALETTES: Record<SpinTheme, ScenePalette> = {
  GLOOMY: {
    sky: 'radial-gradient(120% 95% at 72% -4%, #3b1652 0%, #240f38 42%, #100719 100%)',
    ground: '#2a1638',
    hillFar: '#241235',
    hillNear: '#311b45',
    path: '#46265f',
    road: '#140a20',
    roadLine: '#5b2d7a',
    fog: 'rgba(147, 51, 234, 0.16)',
    moonCore: '#f87171',
    moonGlow: 'rgba(248, 113, 113, 0.5)',
    star: '#e9d5ff',
    cloud: '#180a25',
    tree: '#3b1d5c',
    treeLight: '#4f2b77',
    trunk: '#170b22',
    lamp: '#c084fc',
    lampGlow: 'rgba(168, 85, 247, 0.6)',
    accent: '#a855f7',
    accentSoft: 'rgba(168, 85, 247, 0.16)',
    signBg: 'linear-gradient(135deg, #7c3aed 0%, #5b21b6 55%, #4c1d95 100%)',
    signBorder: '#c4b5fd',
    signText: '#f5f3ff',
    signSubBg: '#14532d',
    signSubText: '#bbf7d0',
    busBody: '#6d28d9',
    busRoof: '#8b5cf6',
    busWindow: '#312e81',
    busGlow: '#fbbf24',
    swing: '#4c2a72',
    flower: '#f472b6',
    vignette: 'radial-gradient(ellipse at center, transparent 38%, rgba(5, 1, 10, 0.7) 100%)',
  },
  NIGHT: {
    sky: 'radial-gradient(120% 95% at 72% -4%, #1e3a8a 0%, #101b3f 45%, #050b1a 100%)',
    ground: '#0f2b2b',
    hillFar: '#0b2236',
    hillNear: '#12314a',
    path: '#174a4a',
    road: '#040a14',
    roadLine: '#2dd4bf',
    fog: 'rgba(45, 212, 191, 0.13)',
    moonCore: '#fef3c7',
    moonGlow: 'rgba(253, 230, 138, 0.45)',
    star: '#f8fafc',
    cloud: '#0a1730',
    tree: '#0f3a35',
    treeLight: '#14534a',
    trunk: '#061514',
    lamp: '#67e8f9',
    lampGlow: 'rgba(103, 232, 249, 0.55)',
    accent: '#22d3ee',
    accentSoft: 'rgba(34, 211, 238, 0.14)',
    signBg: 'linear-gradient(135deg, #1d4ed8 0%, #1e40af 55%, #172554 100%)',
    signBorder: '#93c5fd',
    signText: '#eff6ff',
    signSubBg: '#065f46',
    signSubText: '#a7f3d0',
    busBody: '#0e7490',
    busRoof: '#22d3ee',
    busWindow: '#0f172a',
    busGlow: '#fde68a',
    swing: '#14534a',
    flower: '#f9a8d4',
    vignette: 'radial-gradient(ellipse at center, transparent 40%, rgba(2, 6, 23, 0.72) 100%)',
  },
  DAY: {
    sky: 'linear-gradient(180deg, #38bdf8 0%, #7dd3fc 48%, #d9f99d 100%)',
    ground: '#4d7c0f',
    hillFar: '#84cc16',
    hillNear: '#65a30d',
    path: '#a3e635',
    road: '#475569',
    roadLine: '#e2e8f0',
    fog: 'rgba(255, 255, 255, 0.22)',
    moonCore: '#fde047',
    moonGlow: 'rgba(253, 224, 71, 0.65)',
    star: '#ffffff',
    cloud: '#ffffff',
    tree: '#166534',
    treeLight: '#22c55e',
    trunk: '#3f2a1d',
    lamp: '#fbbf24',
    lampGlow: 'rgba(251, 191, 36, 0.45)',
    accent: '#16a34a',
    accentSoft: 'rgba(22, 163, 74, 0.14)',
    signBg: 'linear-gradient(135deg, #16a34a 0%, #15803d 55%, #14532d 100%)',
    signBorder: '#bbf7d0',
    signText: '#f0fdf4',
    signSubBg: '#166534',
    signSubText: '#dcfce7',
    busBody: '#f59e0b',
    busRoof: '#fbbf24',
    busWindow: '#1e3a8a',
    busGlow: '#fef3c7',
    swing: '#b45309',
    flower: '#fb7185',
    vignette: 'radial-gradient(ellipse at center, transparent 45%, rgba(15, 23, 42, 0.35) 100%)',
  },
};

const SIGN_TITLES: Record<SpinTheme, string> = {
  GLOOMY: 'CÔNG VIÊN ÂM U',
  NIGHT: 'CÔNG VIÊN VỀ ĐÊM',
  DAY: 'CÔNG VIÊN NGÀY NẮNG',
};

const STARS = Array.from({ length: 46 }, (_, i) => ({
  left: (i * 37 + 13) % 100,
  top: 3 + ((i * 53 + 7) % 38),
  size: 1 + (i % 3) * 0.8,
  delay: ((i * 17) % 60) / 10,
  duration: 2.4 + ((i * 7) % 30) / 10,
}));

const FIREFLIES = [
  { left: 13, top: 66, delay: 0 },
  { left: 25, top: 57, delay: 1.7 },
  { left: 33, top: 72, delay: 0.8 },
  { left: 45, top: 62, delay: 2.6 },
  { left: 57, top: 71, delay: 1.2 },
  { left: 67, top: 56, delay: 3.1 },
  { left: 78, top: 66, delay: 0.4 },
  { left: 87, top: 72, delay: 2.1 },
  { left: 51, top: 51, delay: 3.6 },
];

const ParkLamp: React.FC<{ left: string; top: string; palette: ScenePalette; delay: number }> = ({
  left,
  top,
  palette,
  delay,
}) => (
  <div className="absolute z-[4] hidden sm:block" style={{ left, top }}>
    <div className="relative h-[170px] w-10 -translate-x-1/2">
      <div
        className="absolute left-1/2 top-9 h-[132px] w-1.5 -translate-x-1/2 rounded-full"
        style={{ background: `linear-gradient(180deg, ${palette.lamp}, ${palette.trunk})` }}
      />
      <div className="absolute left-1/2 top-4 h-4 w-4 -translate-x-1/2 rounded-full border border-white/30" />
      <div
        className="park-lamp-glow absolute left-1/2 top-0 h-9 w-9 -translate-x-1/2 rounded-full"
        style={{
          background: palette.lamp,
          boxShadow: `0 0 26px 8px ${palette.lampGlow}`,
          animationDelay: `${delay}s`,
        }}
      />
      <div
        className="absolute left-1/2 top-5 h-32 w-32 -translate-x-1/2 rounded-full blur-2xl"
        style={{ background: `radial-gradient(circle, ${palette.lampGlow}, transparent 68%)` }}
      />
      <div
        className="absolute bottom-0 left-1/2 h-2.5 w-7 -translate-x-1/2 rounded-full"
        style={{ background: palette.trunk }}
      />
    </div>
  </div>
);

const ParkBus: React.FC<{ palette: ScenePalette }> = ({ palette }) => (
  <div className="park-bus absolute left-[47%] top-[83%] z-[6] -translate-x-1/2 scale-90 sm:scale-100">
    <div
      className="relative w-[150px] rounded-2xl border border-white/20 p-2 pb-3 shadow-[0_12px_30px_rgba(0,0,0,0.55)]"
      style={{ background: `linear-gradient(180deg, ${palette.busRoof}, ${palette.busBody})` }}
    >
      <div className="flex items-center justify-between px-0.5">
        <div className="rounded bg-black/30 px-1.5 py-0.5 text-[6px] font-black tracking-wider text-white/80">
          PICK BUS
        </div>
        <div className="rounded bg-black/30 px-1 py-0.5 text-[6px] font-black text-white/80">08</div>
      </div>
      <div className="mt-1 grid grid-cols-3 gap-1">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-6 rounded-[3px] border border-white/20"
            style={{
              background:
                i === 2
                  ? `linear-gradient(180deg, ${palette.busGlow}, #f59e0b)`
                  : `linear-gradient(180deg, ${palette.busWindow}, #0b1020)`,
              boxShadow: i === 2 ? `0 0 10px ${palette.busGlow}` : undefined,
            }}
          />
        ))}
      </div>
      <div className="mt-1 flex items-center justify-between px-0.5">
        <div className="h-1 w-8 rounded-full bg-black/30" />
        <div
          className="h-1.5 w-3 rounded-full"
          style={{ background: palette.busGlow, boxShadow: `0 0 10px ${palette.busGlow}` }}
        />
      </div>
      <div className="absolute -bottom-2 left-4 h-4 w-4 rounded-full border-2 border-slate-500 bg-slate-950">
        <div className="absolute inset-[3px] rounded-full bg-slate-300/70" />
      </div>
      <div className="absolute -bottom-2 right-5 h-4 w-4 rounded-full border-2 border-slate-500 bg-slate-950">
        <div className="absolute inset-[3px] rounded-full bg-slate-300/70" />
      </div>
    </div>
  </div>
);

const ParkSwing: React.FC<{ palette: ScenePalette }> = ({ palette }) => (
  <div className="absolute right-[4%] top-[52%] z-[5] hidden h-[120px] w-[122px] sm:block">
    <div
      className="absolute left-2 top-1 h-1.5 w-[106px] rounded-full"
      style={{ background: palette.swing }}
    />
    <div
      className="absolute left-3 top-1 h-[104px] w-1.5 origin-top rotate-[17deg] rounded-full"
      style={{ background: palette.swing }}
    />
    <div
      className="absolute right-3 top-1 h-[104px] w-1.5 origin-top -rotate-[17deg] rounded-full"
      style={{ background: palette.swing }}
    />
    <div className="park-swing absolute left-[25%] top-2 h-[74px] w-5">
      <div className="absolute left-0 top-0 h-full w-0.5 bg-white/40" />
      <div className="absolute right-0 top-0 h-full w-0.5 bg-white/40" />
      <div
        className="absolute -bottom-1 left-1/2 h-2 w-6 -translate-x-1/2 rounded-sm"
        style={{ background: palette.swing }}
      />
    </div>
    <div className="park-swing absolute left-[66%] top-2 h-[66px] w-5" style={{ animationDelay: '-1.4s' }}>
      <div className="absolute left-0 top-0 h-full w-0.5 bg-white/40" />
      <div className="absolute right-0 top-0 h-full w-0.5 bg-white/40" />
      <div
        className="absolute -bottom-1 left-1/2 h-2 w-6 -translate-x-1/2 rounded-sm"
        style={{ background: palette.swing }}
      />
    </div>
  </div>
);

export const ParkScene: React.FC<{ theme: SpinTheme }> = React.memo(({ theme }) => {
  const palette = SCENE_PALETTES[theme];
  const isDay = theme === 'DAY';

  const stars = useMemo(() => (isDay ? [] : STARS), [isDay]);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <div className="absolute inset-0" style={{ background: palette.sky }} />

      {stars.map((star, i) => (
        <span
          key={i}
          className="park-star absolute rounded-full"
          style={{
            left: `${star.left}%`,
            top: `${star.top}%`,
            width: star.size,
            height: star.size,
            background: palette.star,
            animationDelay: `${star.delay}s`,
            animationDuration: `${star.duration}s`,
          }}
        />
      ))}

      {/* Moon / sun */}
      <div className="absolute right-[10%] top-[5%]">
        <div
          className="park-moon absolute h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full sm:h-28 sm:w-28"
          style={{
            background: `radial-gradient(circle at 35% 32%, ${palette.moonCore} 0%, ${palette.moonCore} 52%, rgba(0,0,0,0.25) 100%)`,
            boxShadow: `0 0 60px 18px ${palette.moonGlow}, inset -10px -8px 22px rgba(0,0,0,0.28)`,
          }}
        >
          <span className="absolute left-[26%] top-[28%] h-3 w-4 rounded-full bg-black/10" />
          <span className="absolute left-[58%] top-[52%] h-2 w-3 rounded-full bg-black/10" />
          <span className="absolute left-[38%] top-[66%] h-2 w-2 rounded-full bg-black/10" />
        </div>
        {isDay && (
          <div
            className="park-sun-rays absolute h-40 w-40 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-40"
            style={{
              background: `conic-gradient(from 0deg, transparent 0deg 18deg, ${palette.moonCore} 18deg 24deg, transparent 24deg 45deg, transparent 45deg 63deg, ${palette.moonCore} 63deg 69deg, transparent 69deg 90deg, transparent 90deg 108deg, ${palette.moonCore} 108deg 114deg, transparent 114deg 135deg, transparent 135deg 153deg, ${palette.moonCore} 153deg 159deg, transparent 159deg 180deg, transparent 180deg 198deg, ${palette.moonCore} 198deg 204deg, transparent 204deg 225deg, transparent 225deg 243deg, ${palette.moonCore} 243deg 249deg, transparent 249deg 270deg, transparent 270deg 288deg, ${palette.moonCore} 288deg 294deg, transparent 294deg 315deg, transparent 315deg 333deg, ${palette.moonCore} 333deg 339deg, transparent 339deg 360deg)`,
            }}
          />
        )}
      </div>

      {/* Drifting clouds */}
      <div
        className="park-cloud absolute left-[2%] top-[6%] h-10 w-40 rounded-full opacity-80 blur-[2px]"
        style={{ background: palette.cloud, animationDuration: '50s' }}
      />
      <div
        className="park-cloud absolute left-[38%] top-[3%] h-9 w-56 rounded-full opacity-70 blur-[3px]"
        style={{ background: palette.cloud, animationDuration: '68s', animationDirection: 'reverse' }}
      />
      <div
        className="park-cloud absolute left-[62%] top-[11%] h-12 w-64 rounded-full opacity-90 blur-[2px]"
        style={{ background: palette.cloud, animationDuration: '44s' }}
      />
      <div
        className="park-cloud absolute right-[4%] top-[14%] h-10 w-44 rounded-full opacity-95 blur-[1px]"
        style={{ background: palette.cloud, animationDuration: '37s', animationDirection: 'reverse' }}
      />

      {/* Tree canopies behind the sign */}
      <div
        className="absolute -left-16 -top-16 h-56 w-56 rounded-full opacity-70 blur-[1px]"
        style={{ background: palette.tree }}
      />
      <div
        className="absolute -left-6 top-10 h-36 w-40 rounded-full opacity-60"
        style={{ background: palette.treeLight }}
      />
      <div
        className="absolute left-[24%] -top-20 h-44 w-64 rounded-full opacity-40"
        style={{ background: palette.tree }}
      />
      <div
        className="absolute -right-16 top-24 h-48 w-56 rounded-full opacity-35"
        style={{ background: palette.tree }}
      />

      {/* Ground, path, road */}
      <svg
        viewBox="0 0 1000 560"
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full"
      >
        <path d="M0 282 C150 242 268 300 424 282 C590 262 708 300 1000 252 L1000 560 L0 560 Z" fill={palette.hillFar} />
        <path d="M0 332 C182 292 382 356 560 332 C742 308 864 342 1000 322 L1000 560 L0 560 Z" fill={palette.hillNear} />
        <path d="M0 388 C200 338 800 338 1000 388 L1000 560 L0 560 Z" fill={palette.ground} />
        <ellipse cx="500" cy="420" rx="320" ry="66" fill={palette.path} opacity="0.55" />
        <path d="M0 494 C250 464 750 464 1000 500 L1000 560 L0 560 Z" fill={palette.road} />
        <path
          d="M0 494 C250 464 750 464 1000 500"
          fill="none"
          stroke={palette.roadLine}
          strokeOpacity="0.4"
          strokeWidth="3"
          strokeDasharray="18 20"
        />
        <path
          d="M0 486 C250 456 750 456 1000 492"
          fill="none"
          stroke="#ffffff"
          strokeOpacity="0.08"
          strokeWidth="8"
        />
      </svg>

      {/* Distant tree silhouettes */}
      <div className="absolute bottom-[30%] left-[3%] flex items-end gap-1 opacity-60">
        {[18, 28, 22].map((h, i) => (
          <div key={i} className="relative" style={{ width: 20, height: h }}>
            <div className="absolute bottom-0 left-1/2 h-full w-1.5 -translate-x-1/2" style={{ background: palette.trunk }} />
            <div
              className="absolute left-1/2 top-0 h-5 w-6 -translate-x-1/2 rounded-full"
              style={{ background: palette.tree }}
            />
          </div>
        ))}
      </div>
      <div className="absolute bottom-[32%] right-[6%] flex items-end gap-1 opacity-50">
        {[24, 16].map((h, i) => (
          <div key={i} className="relative" style={{ width: 20, height: h }}>
            <div className="absolute bottom-0 left-1/2 h-full w-1.5 -translate-x-1/2" style={{ background: palette.trunk }} />
            <div
              className="absolute left-1/2 top-0 h-6 w-7 -translate-x-1/2 rounded-full"
              style={{ background: palette.tree }}
            />
          </div>
        ))}
      </div>

      {/* Central selection dais */}
      <div
        className="park-dais absolute left-1/2 top-[64%] h-[15%] w-[48%] -translate-x-1/2 -translate-y-1/2 rounded-[50%] border"
        style={{
          background: palette.accentSoft,
          borderColor: palette.accent,
          boxShadow: `0 0 70px ${palette.accentSoft}, inset 0 0 50px ${palette.accentSoft}`,
        }}
      >
        <div className="park-stage-ring absolute inset-[10%] rounded-[50%] border border-dashed opacity-40" style={{ borderColor: palette.accent }} />
        <div className="park-stage-ring absolute inset-[26%] rounded-[50%] border opacity-20" style={{ borderColor: palette.accent }} />
      </div>

      <ParkSwing palette={palette} />
      <ParkLamp left="9%" top="48%" palette={palette} delay={0} />
      <ParkLamp left="91%" top="53%" palette={palette} delay={1.8} />

      {/* Bushes and flowers */}
      <div className="absolute bottom-[27%] left-[6%] z-[3]">
        <div className="h-7 w-16 rounded-full opacity-90" style={{ background: palette.tree }} />
        <div className="-mt-2 ml-3 h-5 w-10 rounded-full opacity-80" style={{ background: palette.treeLight }} />
        <div className="absolute -top-1 left-3 h-1.5 w-1.5 rounded-full" style={{ background: palette.flower }} />
        <div className="absolute top-1 left-9 h-1.5 w-1.5 rounded-full" style={{ background: palette.flower }} />
      </div>
      <div className="absolute bottom-[28%] right-[10%] z-[3]">
        <div className="h-6 w-14 rounded-full opacity-90" style={{ background: palette.tree }} />
        <div className="-mt-2 ml-4 h-4 w-9 rounded-full opacity-80" style={{ background: palette.treeLight }} />
        <div className="absolute -top-1 left-4 h-1.5 w-1.5 rounded-full" style={{ background: palette.flower }} />
      </div>

      <ParkBus palette={palette} />

      {/* Ground fog */}
      <div
        className="park-fog absolute inset-x-[-10%] bottom-[2%] h-[36%]"
        style={{ background: `linear-gradient(0deg, ${palette.fog}, transparent 70%)` }}
      />

      {/* Fireflies */}
      {FIREFLIES.map((fly, i) => (
        <span
          key={i}
          className="park-firefly absolute z-[7] h-1.5 w-1.5 rounded-full"
          style={{
            left: `${fly.left}%`,
            top: `${fly.top}%`,
            background: isDay ? '#fef08a' : '#fde68a',
            boxShadow: '0 0 10px 2px rgba(253, 224, 71, 0.8)',
            animationDelay: `${fly.delay}s`,
          }}
        />
      ))}

      {/* Park sign */}
      <div className="absolute left-3 top-3 z-[10] sm:left-6 sm:top-5">
        <div
          className="w-fit rounded-full border px-3 py-0.5 text-[8px] font-black uppercase tracking-[0.18em] sm:text-[9px]"
          style={{ background: palette.signSubBg, color: palette.signSubText, borderColor: 'rgba(255,255,255,0.18)' }}
        >
          Công viên xanh mát
        </div>
        <div
          className="park-sign relative mt-2 rounded-xl border-2 px-3 py-2 sm:rounded-2xl sm:px-5 sm:py-2.5"
          style={{
            background: palette.signBg,
            borderColor: palette.signBorder,
            boxShadow: `0 10px 30px rgba(0,0,0,0.45), 0 0 30px ${palette.accentSoft}, inset 0 1px 0 rgba(255,255,255,0.25)`,
          }}
        >
          <div
            className="flex items-center gap-2 text-xs font-black uppercase tracking-wide sm:text-base"
            style={{ color: palette.signText }}
          >
            <span className="text-sm sm:text-lg">{isDay ? '☀️' : '🌙'}</span>
            <span>{SIGN_TITLES[theme]}</span>
            <span className="text-sm sm:text-lg">{theme === 'GLOOMY' ? '☹️' : theme === 'NIGHT' ? '✦' : '🌿'}</span>
          </div>
          <div
            className="absolute -bottom-4 left-4 h-4 w-1.5 rounded-b sm:-bottom-5 sm:h-5"
            style={{ background: palette.signBorder, opacity: 0.6 }}
          />
          <div
            className="absolute -bottom-4 right-4 h-4 w-1.5 rounded-b sm:-bottom-5 sm:h-5"
            style={{ background: palette.signBorder, opacity: 0.6 }}
          />
        </div>
      </div>

      <div className="absolute inset-0" style={{ background: palette.vignette }} />
      <div className="absolute inset-0 border-[3px] border-white/5 sm:rounded-[28px]" />
    </div>
  );
});

ParkScene.displayName = 'ParkScene';
