import React from 'react';
import { PickEventType } from '@banpick/shared';
import { SKIBIDI_BOWL, SKIBIDI_WATER } from './SkibidiScene';

export interface StagePoint {
  x: number;
  y: number;
}

interface EffectProps {
  point: StagePoint;
  capturing: boolean;
  /** Chỉ số lượt bắt hiện tại, để vài sự kiện đổi hướng bay/màu theo winner. */
  variant: number;
}

interface EventEffectsProps {
  eventType: PickEventType;
  /** null khi chưa khoá mục tiêu: màn hình vẫn có nền/event khác nhưng không vẽ hiệu ứng. */
  point: StagePoint | null;
  capturing: boolean;
  variant: number;
}

const Beam: React.FC<{ point: StagePoint; capturing: boolean; color: string; width?: string }> = ({
  point,
  capturing,
  color,
  width = '24%',
}) => (
  <div
    className="absolute -translate-x-1/2"
    style={{
      left: `${point.x}%`,
      top: `${Math.max(2, point.y - 30)}%`,
      height: '30%',
      width,
      clipPath: 'polygon(38% 0%, 62% 0%, 100% 100%, 0% 100%)',
      background: `linear-gradient(to bottom, ${color} 0%, rgba(255,255,255,0.12) 72%, transparent 100%)`,
      opacity: capturing ? 0.9 : 0.35,
      filter: 'blur(1px)',
      animation: capturing ? undefined : 'parkBeamPulse 1.2s ease-in-out infinite',
    }}
  >
    {[12, 32, 52, 72, 88].map((left, index) => (
      <span
        key={left}
        className="park-beam-mote absolute bottom-0 h-1.5 w-1.5 rounded-full bg-white/80"
        style={{ left: `${left}%`, animationDelay: `${index * 0.18}s`, opacity: capturing ? 1 : 0.45 }}
      />
    ))}
  </div>
);

const UfoEffect: React.FC<{ point: StagePoint; capturing: boolean }> = ({ point, capturing }) => {
  const shipTop = Math.max(2, point.y - 31);
  return (
    <>
      <Beam point={point} capturing={capturing} color="rgba(52, 211, 153, 0.75)" />
      <div
        className="absolute z-[2] -translate-x-1/2 -translate-y-full"
        style={{ left: `${point.x}%`, top: `${shipTop}%` }}
      >
        <div className="park-ufo relative h-14 w-28">
          <div className="absolute inset-x-0 top-0 mx-auto h-9 w-[62px] overflow-hidden rounded-t-full border border-cyan-100/50 bg-gradient-to-b from-cyan-100/90 via-cyan-300/80 to-cyan-500/60 shadow-[0_0_22px_rgba(34,211,238,0.85)]">
            <div className="absolute inset-x-0 bottom-0.5 text-center text-sm leading-none">👽</div>
          </div>
          <div className="absolute bottom-2 left-1/2 h-[26px] w-28 -translate-x-1/2 rounded-full border-b-2 border-emerald-200/70 bg-gradient-to-r from-slate-600 via-slate-200 to-slate-600 shadow-[0_8px_30px_rgba(52,211,153,0.65)]">
            <div className="absolute inset-x-3 top-1/2 flex -translate-y-1/2 items-center justify-between">
              <span className="h-1.5 w-1.5 animate-ping rounded-full bg-rose-400" />
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300" />
              <span className="h-1.5 w-1.5 animate-ping rounded-full bg-cyan-300" style={{ animationDelay: '0.4s' }} />
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-300" style={{ animationDelay: '0.7s' }} />
            </div>
          </div>
          <div className="absolute -bottom-1 left-1/2 h-2 w-10 -translate-x-1/2 rounded-full bg-emerald-300/40 blur-sm" />
        </div>
      </div>
      <div
        className="absolute -translate-x-1/2 -translate-y-1/2 rounded-[50%]"
        style={{
          left: `${point.x}%`,
          top: `${point.y}%`,
          width: '15%',
          height: '4.5%',
          background: 'radial-gradient(ellipse, rgba(52,211,153,0.5), transparent 70%)',
          boxShadow: '0 0 30px rgba(52,211,153,0.4)',
        }}
      />
      {capturing && (
        <div
          className="park-abduct-ring absolute -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-2 border-emerald-300/80"
          style={{ left: `${point.x}%`, top: `${point.y}%`, width: '13%', height: '4%' }}
        />
      )}
    </>
  );
};

const LightningEffect: React.FC<{ point: StagePoint; capturing: boolean }> = ({ point, capturing }) => {
  const cloudTop = Math.max(2, point.y - 36);
  return (
    <>
      {capturing && <div className="absolute inset-0 z-[3] animate-[lightningScreenFlash_0.55s_ease-out]" />}
      <div
        className="absolute -translate-x-1/2"
        style={{ left: `${point.x}%`, top: `${cloudTop}%`, width: '28%' }}
      >
        <div className="park-storm-cloud relative mx-auto h-14 w-full max-w-[170px]">
          <div className="absolute bottom-1 left-1/2 h-12 w-[150px] -translate-x-1/2 rounded-full bg-slate-900/95 shadow-[0_0_35px_rgba(250,204,21,0.35)]" />
          <div className="absolute bottom-5 left-[18%] h-10 w-16 rounded-full bg-slate-800" />
          <div className="absolute bottom-6 left-[40%] h-12 w-20 rounded-full bg-slate-700/90" />
          <div className="absolute bottom-5 right-[16%] h-9 w-14 rounded-full bg-slate-800" />
          <div className="absolute inset-x-0 bottom-2 text-center text-sm">⛈️</div>
          <div className="absolute inset-x-8 bottom-0 h-2 rounded-full bg-amber-300/40 blur-sm" />
        </div>
      </div>
      <div
        className="absolute -translate-x-1/2"
        style={{
          left: `${point.x}%`,
          top: `${Math.max(2, point.y - 30)}%`,
          height: '30%',
          width: '22%',
        }}
      >
        <svg viewBox="0 0 100 240" preserveAspectRatio="none" className="h-full w-full overflow-visible">
          <path
            d="M50 0 L41 52 L60 57 L31 116 L53 118 L37 166 L58 168 L46 240"
            fill="none"
            stroke="rgba(56,189,248,0.45)"
            strokeWidth="16"
            strokeLinejoin="round"
            className={capturing ? 'park-bolt' : 'park-bolt-preview'}
          />
          <path
            d="M50 0 L41 52 L60 57 L31 116 L53 118 L37 166 L58 168 L46 240"
            fill="none"
            stroke="#facc15"
            strokeWidth="9"
            strokeLinejoin="round"
            strokeLinecap="round"
            className={capturing ? 'park-bolt' : 'park-bolt-preview'}
          />
          <path
            d="M50 0 L41 52 L60 57 L31 116 L53 118 L37 166 L58 168 L46 240"
            fill="none"
            stroke="#fffbeb"
            strokeWidth="3.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            className={capturing ? 'park-bolt' : 'park-bolt-preview'}
          />
          <path d="M52 64 L80 84 L68 88 L86 110" fill="none" stroke="#fde047" strokeWidth="4" strokeLinecap="round" />
          <path d="M44 120 L14 138 L27 143 L11 164" fill="none" stroke="#fde047" strokeWidth="4" strokeLinecap="round" />
          <path d="M54 152 L83 162 L70 171 L90 186" fill="none" stroke="#fde047" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </div>
      <div
        className="park-ion-ring absolute -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-2 border-amber-300/80"
        style={{
          left: `${point.x}%`,
          top: `${point.y}%`,
          width: '15%',
          height: '5%',
          boxShadow: '0 0 25px rgba(250, 204, 21, 0.65)',
        }}
      />
      {!capturing && (
        <span
          className="absolute -translate-x-1/2 -translate-y-full animate-pulse text-lg"
          style={{ left: `${point.x}%`, top: `${point.y}%` }}
        >
          ⚡
        </span>
      )}
    </>
  );
};

const SunbeamEffect: React.FC<{ point: StagePoint; capturing: boolean }> = ({ point, capturing }) => {
  const sunTop = Math.max(1, point.y - 34);
  return (
    <>
      <div
        className="absolute z-[2] -translate-x-1/2 rounded-full"
        style={{
          left: `${point.x}%`,
          top: `${sunTop}%`,
          width: 'clamp(54px, 9vw, 92px)',
          aspectRatio: '1',
          background: 'radial-gradient(circle at 40% 35%, #fffbeb 0%, #fde047 48%, #f59e0b 100%)',
          boxShadow: '0 0 60px 20px rgba(250, 204, 21, 0.55)',
        }}
      >
        <div className="park-holy-rays absolute -inset-[38%] rounded-full opacity-60" />
      </div>
      <div
        className="absolute -translate-x-1/2"
        style={{
          left: `${point.x}%`,
          top: `${sunTop + 5}%`,
          height: '29%',
          width: '30%',
          clipPath: 'polygon(36% 0%, 64% 0%, 100% 100%, 0% 100%)',
          background:
            'linear-gradient(to bottom, rgba(253,224,71,0.7), rgba(254,240,138,0.28) 65%, rgba(255,255,255,0.02) 100%)',
          opacity: capturing ? 0.95 : 0.55,
          animation: 'parkBeamPulse 2s ease-in-out infinite',
        }}
      />
      {['✦', '✧', '✦', '✧', '✦'].map((symbol, index) => (
        <span
          key={index}
          className="park-sparkle absolute -translate-x-1/2 text-amber-100"
          style={{
            left: `${point.x + [0, -6, 7, -3, 5][index]}%`,
            top: `${sunTop + 12 + index * 4}%`,
            animationDelay: `${index * 0.45}s`,
            fontSize: index % 2 === 0 ? 18 : 12,
          }}
        >
          {symbol}
        </span>
      ))}
      <div
        className="absolute -translate-x-1/2 -translate-y-1/2 rounded-[50%]"
        style={{
          left: `${point.x}%`,
          top: `${point.y}%`,
          width: '17%',
          height: '5%',
          background: 'radial-gradient(ellipse, rgba(253,224,71,0.65), transparent 70%)',
        }}
      />
      {capturing && (
        <span
          className="absolute -translate-x-1/2 -translate-y-full text-xl"
          style={{ left: `${point.x}%`, top: `${point.y - 5}%` }}
        >
          😇
        </span>
      )}
    </>
  );
};

const TornadoEffect: React.FC<{ point: StagePoint; capturing: boolean }> = ({ point, capturing }) => {
  const top = Math.max(1, point.y - 36);
  return (
    <>
      <div
        className="park-tornado-sway absolute -translate-x-1/2"
        style={{ left: `${point.x}%`, top: `${top}%`, height: '37%', width: '26%' }}
      >
        <div className="park-tornado-spin absolute inset-x-[26%] top-0 h-full">
          <div
            className="absolute inset-0 rounded-b-[50%]"
            style={{
              clipPath: 'polygon(4% 0%, 96% 0%, 62% 100%, 38% 100%)',
              background:
                'linear-gradient(to bottom, rgba(45,212,191,0.75), rgba(20,184,166,0.92) 55%, rgba(13,148,136,0.35) 100%)',
              filter: 'blur(0.5px)',
            }}
          />
          <div
            className="absolute inset-x-[6%] top-[8%] h-[86%] rounded-b-[50%] opacity-70"
            style={{
              clipPath: 'polygon(20% 0%, 80% 0%, 56% 100%, 44% 100%)',
              background:
                'repeating-linear-gradient(115deg, rgba(255,255,255,0.35) 0px, rgba(255,255,255,0.35) 3px, transparent 3px, transparent 14px)',
            }}
          />
          <div
            className="absolute inset-x-[18%] top-0 h-full rounded-b-[50%] opacity-40"
            style={{
              clipPath: 'polygon(0% 0%, 100% 0%, 50% 100%)',
              background: 'linear-gradient(to bottom, rgba(165,243,252,0.8), transparent 80%)',
            }}
          />
        </div>
      </div>
      <div
        className="park-tornado-dust absolute -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-2 border-teal-200/60"
        style={{
          left: `${point.x}%`,
          top: `${point.y}%`,
          width: '22%',
          height: '6.5%',
          boxShadow: '0 0 35px rgba(45,212,191,0.55)',
        }}
      />
      {['🍃', '🍂', '💨', '🪵', '🍃'].map((leaf, index) => (
        <span
          key={index}
          className="park-tornado-debris absolute text-xs sm:text-sm"
          style={{
            left: `${point.x}%`,
            top: `${point.y - 16 - (index % 3) * 5}%`,
            animationDelay: `${index * 0.35}s`,
          }}
        >
          {leaf}
        </span>
      ))}
      {capturing && (
        <div className="park-tornado-flash absolute inset-0 bg-teal-200/5" />
      )}
    </>
  );
};

/**
 * Hunter: cả màn hình bị thu gọn qua ống nhắm. Vòng lens giữ sáng đúng vùng mục
 * tiêu, phần còn lại bị khối shadow 100vmax nhấn tối nên không cần mask ảnh nền.
 */
const HunterEffect: React.FC<{ point: StagePoint; capturing: boolean }> = ({ point, capturing }) => (
  <>
    {capturing && (
      <>
        <svg
          className="absolute inset-0 h-full w-full"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <line x1="100" y1="0" x2={point.x} y2={point.y} className="hunter-tracer" />
        </svg>
        <div className="hunter-muzzle absolute right-0 top-0" />
        <div className="hunter-hitmarker absolute" style={{ left: `${point.x}%`, top: `${point.y}%` }}>
          <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
            <path d="M34 34 L43 43 M66 34 L57 43 M34 66 L43 57 M66 66 L57 57" className="hunter-cross" />
          </svg>
        </div>
      </>
    )}

    <div className={`hunter-scope absolute ${capturing ? 'is-firing' : ''}`} style={{ left: `${point.x}%`, top: `${point.y}%` }}>
      <div className="hunter-lens absolute inset-0 rounded-full" />

      {/* chữ thập: hai nửa mỗi cạnh để hở tâm cho dot mục tiêu */}
      <div className="absolute left-[7%] right-[55%] top-1/2 h-px bg-emerald-200/75" />
      <div className="absolute left-[55%] right-[7%] top-1/2 h-px bg-emerald-200/75" />
      <div className="absolute bottom-[55%] left-1/2 top-[7%] w-px bg-emerald-200/75" />
      <div className="absolute bottom-[7%] left-1/2 top-[55%] w-px bg-emerald-200/75" />

      {/* vạch chia khoảng cách dọc dưới tâm */}
      {[58, 66, 74, 82].map((top, index) => (
        <div
          key={top}
          className="absolute left-1/2 bg-emerald-200/60"
          style={{ top: `${top}%`, height: '1px', width: index % 2 === 0 ? '14%' : '8%', marginLeft: index % 2 === 0 ? '-7%' : '-4%' }}
        />
      ))}

      <div className="absolute left-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-emerald-200/80" />
      <div className="absolute left-1/2 top-1/2 h-[3px] w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-400 shadow-[0_0_10px_#fb7185]" />

      {capturing && <div className="hunter-flash absolute inset-0 rounded-full" />}
    </div>
  </>
);

/**
 * Skibidi: mọi thứ quy về lòng cầu (SKIBIDI_BOWL) thay vì theo model, vì hiệu
 * ứng là cả công viên bị hút vào một chỗ. `variant` (chỉ số winner) đổi hướng
 * bắn bọt và con dấu "SKIBIDI DA!" để các lượt xả không giống nhau.
 */
const SKIBIDI_DROP_ARCS = [
  [-15, -6, 7, 16],
  [-17, -8, 9, 15],
  [-11, -2, 12, 19],
] as const;

const SkibidiEffect: React.FC<EffectProps> = ({ point, capturing, variant }) => {
  const arcs = SKIBIDI_DROP_ARCS[Math.abs(variant) % SKIBIDI_DROP_ARCS.length];
  const stampSide = variant % 2 === 0 ? -1 : 1;

  return (
    <>
      <div
        className="skibidi-maw absolute"
        style={{ left: `${SKIBIDI_BOWL.x}%`, top: `${SKIBIDI_WATER.y}%` }}
      >
        {[0, 1, 2, 3].map((index) => (
          <div
            key={index}
            className={`skibidi-swirl ${capturing ? 'is-flushing' : ''}`}
            style={{ inset: `${index * 11}%`, animationDelay: `${index * 0.22}s` }}
          />
        ))}
        {capturing && <div className="skibidi-splash" />}
      </div>

      {capturing && (
        <>
          {['💧', '💦', '🫧', '💦'].map((symbol, index) => (
            <span
              key={index}
              className="skibidi-drop"
              style={{
                left: `${SKIBIDI_BOWL.x + arcs[index]}%`,
                top: `${SKIBIDI_WATER.y - 2}%`,
                animationDelay: `${index * 0.12}s`,
                ['--drop-dx' as string]: `${(index % 2 === 0 ? -1 : 1) * (18 + index * 9)}px`,
              }}
            >
              {symbol}
            </span>
          ))}
          <div
            className={`skibidi-stamp${variant === 0 ? ' is-first' : ''}`}
            style={{
              left: `${SKIBIDI_BOWL.x + stampSide * 15}%`,
              top: `${SKIBIDI_WATER.y - 22}%`,
              ['--stamp-rot' as string]: `${stampSide * 9}deg`,
            }}
          >
            SKIBIDI DA!
          </div>
          <div className="skibidi-sheet" />
        </>
      )}

      {!capturing && <div className="skibidi-aim" style={{ left: `${point.x}%`, top: `${point.y}%` }} />}
    </>
  );
};

const PoliceEffect: React.FC<{ point: StagePoint; capturing: boolean }> = ({ point, capturing }) => {
  const coneHeight = Math.max(10, 82 - point.y);
  return (
    <>
      <div
        className="absolute -translate-x-1/2"
        style={{
          left: `${point.x}%`,
          top: `${point.y}%`,
          height: `${coneHeight}%`,
          width: '17%',
          clipPath: 'polygon(47% 100%, 53% 100%, 100% 0%, 0% 0%)',
          background: 'linear-gradient(to top, rgba(59,130,246,0.35), rgba(59,130,246,0.02) 70%)',
          opacity: capturing ? 0.9 : 0.55,
          animation: 'policeSearchPulse 1.4s ease-in-out infinite',
        }}
      />
      <div
        className="police-car absolute z-[4] -translate-x-1/2"
        style={{ left: `${point.x}%`, top: '82%', animation: 'policeCarDriveIn 0.7s ease-out' }}
      >
        <div className="relative h-12 w-24 sm:h-14 sm:w-28">
          <div className="absolute left-1/2 top-0 h-5 w-12 -translate-x-1/2 rounded-t-md border border-slate-300/60 bg-slate-200">
            <div className="absolute inset-x-1 top-1 h-2.5 rounded-sm bg-slate-800/80" />
          </div>
          <div className="absolute inset-x-0 bottom-2 h-7 rounded-md border border-slate-300/70 bg-gradient-to-b from-white to-slate-300 shadow-[0_8px_18px_rgba(0,0,0,0.55)]">
            <div className="absolute inset-x-2 top-1 flex justify-center gap-1">
              <span className="h-1.5 w-3 animate-[sirenFlash_0.4s_infinite] rounded-sm" />
              <span className="h-1.5 w-3 animate-[sirenFlash_0.4s_infinite_reverse] rounded-sm" />
            </div>
            <div className="absolute inset-x-0 bottom-0 rounded-b-md bg-slate-900 py-0.5 text-center text-[6px] font-black tracking-[0.2em] text-white">
              POLICE
            </div>
          </div>
          <div className="absolute -bottom-1 left-3 h-4 w-4 rounded-full border-2 border-slate-500 bg-slate-950">
            <span className="absolute inset-[3px] rounded-full bg-slate-400" />
          </div>
          <div className="absolute -bottom-1 right-3 h-4 w-4 rounded-full border-2 border-slate-500 bg-slate-950">
            <span className="absolute inset-[3px] rounded-full bg-slate-400" />
          </div>
          <div className="absolute right-0 top-6 h-1.5 w-2 rounded-full bg-amber-200 shadow-[0_0_8px_#fde68a]" />
          {capturing && (
            <div className="absolute -inset-3 -z-10 rounded-full bg-blue-500/25 blur-lg animate-pulse" />
          )}
        </div>
      </div>
    </>
  );
};

const EVENT_EFFECT: Record<PickEventType, React.FC<EffectProps>> = {
  ufo: UfoEffect,
  lightning: LightningEffect,
  sunbeam: SunbeamEffect,
  police: PoliceEffect,
  tornado: TornadoEffect,
  skibidi: SkibidiEffect,
  hunter: HunterEffect,
};

export const EventEffects: React.FC<EventEffectsProps> = ({ eventType, point, capturing, variant }) => {
  if (!point) return null;
  const Effect = EVENT_EFFECT[eventType];
  return (
    <div className="pointer-events-none absolute inset-0 z-[120]">
      <Effect point={point} capturing={capturing} variant={variant} />
    </div>
  );
};
