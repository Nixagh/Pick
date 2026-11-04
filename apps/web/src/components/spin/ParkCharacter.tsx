import React, { useMemo } from 'react';
import { Player, type PlayerCosmetics } from '@banpick/shared';
import { PlayerName } from '../PlayerName';

export type ParkMood = 'calm' | 'panic' | 'frozen';

interface ParkFigureProps {
  player: Player;
  index: number;
  mood: ParkMood;
}

interface ParkNameTagProps {
  name: string;
  cosmetics?: PlayerCosmetics;
  surePick?: boolean;
  isTarget?: boolean;
  mood: ParkMood;
}

interface CharacterStyle {
  skin: string;
  hair: string;
  shirt: string;
  pants: string;
  shoes: string;
  hairStyle: number;
  glasses: boolean;
  capColor: string;
  blush: boolean;
  blinkDelay: number;
}

const SKIN_TONES = ['#f7d6b4', '#f0c29c', '#e6ac81', '#f9e0c8', '#dc9d70'];
const HAIR_COLORS = ['#2b1a12', '#171717', '#4a2a16', '#20262f', '#5b3420'];
const SHIRTS = [
  '#22d3ee', '#ef4444', '#8b5cf6', '#22c55e', '#f59e0b', '#3b82f6',
  '#ec4899', '#84cc16', '#14b8a6', '#f97316', '#a855f7', '#06b6d4',
];
const PANTS = ['#334155', '#475569', '#6d28d9', '#0f766e', '#9a3412', '#374151'];
const SHOES = ['#0f172a', '#f8fafc', '#ef4444', '#f59e0b', '#7c3aed'];
const CAPS = ['#ef4444', '#2563eb', '#16a34a', '#f59e0b', '#7c3aed'];

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function buildStyle(player: Player, index: number): CharacterStyle {
  const seed = hashString(player.id) + index * 977;
  const pick = <T,>(items: T[], salt: number) => items[(seed + salt * 131) % items.length];
  return {
    skin: pick(SKIN_TONES, 1),
    hair: pick(HAIR_COLORS, 2),
    shirt: pick(SHIRTS, 3),
    pants: pick(PANTS, 4),
    shoes: pick(SHOES, 5),
    hairStyle: seed % 5,
    glasses: seed % 4 === 0,
    capColor: pick(CAPS, 6),
    blush: seed % 3 === 0,
    blinkDelay: ((seed >> 4) % 40) / 10,
  };
}

const ParkFigureBase: React.FC<ParkFigureProps> = ({ player, index, mood }) => {
  const style = useMemo(() => buildStyle(player, index), [player, index]);
  const { skin, hair, shirt, pants, shoes, hairStyle, glasses, capColor, blush, blinkDelay } = style;
  // Ảnh đại diện thay hẳn đầu vẽ: tóc/mắt/miệng/kính chỉ còn khi người chơi chưa có avatar.
  const avatarUrl = player.avatarUrl;
  const headClipId = `park-head-clip-${hashString(player.id)}`;

  const renderBackHair = () => {
    if (hairStyle === 2) {
      return (
        <>
          <circle cx="17" cy="32" r="8" fill={hair} />
          <circle cx="63" cy="32" r="8" fill={hair} />
          <circle cx="17" cy="32" r="5.5" fill={hair} opacity="0.7" />
          <circle cx="63" cy="32" r="5.5" fill={hair} opacity="0.7" />
        </>
      );
    }
    if (hairStyle === 1) {
      return <path d="M20 32 Q18 9 40 8 Q62 9 60 32 L60 47 Q56 48 54 40 L26 40 Q24 48 20 47 Z" fill={hair} />;
    }
    return null;
  };

  const renderFrontHair = () => {
    if (hairStyle === 4) {
      return (
        <>
          <path d="M21 29 Q21 13 40 13 Q59 13 59 29 Q55 21 40 21 Q25 21 21 29 Z" fill={hair} />
          <path d="M19 27 Q19 11 40 11 Q61 11 61 27 L61 29 L19 29 Z" fill={capColor} />
          <path d="M58 24 Q70 25 70 30 Q64 32 57 29 Z" fill={capColor} />
          <circle cx="57" cy="27" r="2" fill="#f8fafc" opacity="0.75" />
        </>
      );
    }
    if (hairStyle === 3) {
      return (
        <path
          d="M21 31 L24 16 L30 23 L33 10 L40 19 L47 10 L50 23 L56 16 L59 31 Q51 19 40 19 Q29 19 21 31 Z"
          fill={hair}
        />
      );
    }
    if (hairStyle === 2) {
      return <path d="M22 29 Q22 13 40 12 Q58 13 58 29 Q53 20 40 20 Q27 20 22 29 Z" fill={hair} />;
    }
    return <path d="M21 30 Q21 11 40 11 Q59 11 59 30 Q55 18 40 18 Q25 18 21 30 Z" fill={hair} />;
  };

  const renderEyes = () => {
    if (mood === 'panic') {
      return (
        <g>
          <circle cx="33" cy="30" r="4.3" fill="#ffffff" />
          <circle cx="47" cy="30" r="4.3" fill="#ffffff" />
          <circle cx="33" cy="29.5" r="1.7" fill="#111827" />
          <circle cx="47" cy="29.5" r="1.7" fill="#111827" />
          <path d="M28.5 23.5 L36.5 25.5" stroke="#1f2937" strokeWidth="1.7" strokeLinecap="round" />
          <path d="M51.5 23.5 L43.5 25.5" stroke="#1f2937" strokeWidth="1.7" strokeLinecap="round" />
        </g>
      );
    }
    if (mood === 'frozen') {
      return (
        <g>
          <ellipse cx="33" cy="30" rx="3.6" ry="2.7" fill="#ffffff" />
          <ellipse cx="47" cy="30" rx="3.6" ry="2.7" fill="#ffffff" />
          <circle cx="33" cy="30.7" r="1.35" fill="#111827" />
          <circle cx="47" cy="30.7" r="1.35" fill="#111827" />
          <path d="M29 25.4 L37 24.6" stroke="#1f2937" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M51 25.4 L43 24.6" stroke="#1f2937" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      );
    }
    return (
      <g
        className="park-eyes-calm"
        style={{ animationDelay: `${blinkDelay}s` }}
      >
        <ellipse cx="33" cy="30" rx="2.2" ry="2.6" fill="#1f2937" />
        <ellipse cx="47" cy="30" rx="2.2" ry="2.6" fill="#1f2937" />
        <circle cx="33.7" cy="29.2" r="0.75" fill="#ffffff" />
        <circle cx="47.7" cy="29.2" r="0.75" fill="#ffffff" />
      </g>
    );
  };

  const renderMouth = () => {
    if (mood === 'panic') {
      return (
        <g>
          <ellipse cx="40" cy="40" rx="3.6" ry="4.6" fill="#7f1d1d" />
          <ellipse cx="40" cy="42" rx="2.2" ry="1.6" fill="#f87171" />
        </g>
      );
    }
    if (mood === 'frozen') {
      return <path d="M36 40.5 Q40 39 44 40.5" fill="none" stroke="#7f1d1d" strokeWidth="1.4" strokeLinecap="round" />;
    }
    return <path d="M35 38.5 Q40 43 45 38.5" fill="none" stroke="#7f1d1d" strokeWidth="1.8" strokeLinecap="round" />;
  };

  return (
    <svg viewBox="0 0 80 118" className="h-full w-full overflow-visible" aria-hidden="true">
      <ellipse cx="40" cy="112" rx="20" ry="4.5" fill="#05010a" opacity="0.4" />

      {!avatarUrl && renderBackHair()}

      <g className="park-leg park-leg-left">
        <rect x="31" y="79" width="8" height="27" rx="4" fill={pants} />
        <rect x="25" y="103" width="14" height="8" rx="4" fill={shoes} />
      </g>
      <g className="park-leg park-leg-right">
        <rect x="41" y="79" width="8" height="27" rx="4" fill={pants} />
        <rect x="41" y="103" width="14" height="8" rx="4" fill={shoes} />
      </g>

      <path
        d="M24 55 Q24 45 40 45 Q56 45 56 55 L58 77 Q58 86 50 86 L30 86 Q22 86 22 77 Z"
        fill={shirt}
      />
      <path d="M30 84 L50 84 L50 86 L30 86 Z" fill="#000000" opacity="0.16" />
      <path d="M34 45 L40 53 L46 45" fill="#ffffff" opacity="0.22" />
      {index % 3 === 0 && (
        <path d="M40 58 l1.7 3.4 3.8 0.5-2.8 2.6 0.7 3.7-3.4-1.8-3.4 1.8 0.7-3.7-2.8-2.6 3.8-0.5z" fill="#ffffff" opacity="0.6" />
      )}

      {mood === 'panic' ? (
        <>
          <path d="M27 56 L14 37" stroke={shirt} strokeWidth="7" strokeLinecap="round" />
          <path d="M53 56 L66 37" stroke={shirt} strokeWidth="7" strokeLinecap="round" />
          <circle cx="13" cy="35" r="4.2" fill={skin} />
          <circle cx="67" cy="35" r="4.2" fill={skin} />
        </>
      ) : (
        <>
          <g className="park-arm park-arm-left">
            <rect x="17" y="54" width="7" height="26" rx="3.5" fill={shirt} />
            <circle cx="20.5" cy="81" r="4" fill={skin} />
          </g>
          <g className="park-arm park-arm-right">
            <rect x="56" y="54" width="7" height="26" rx="3.5" fill={shirt} />
            <circle cx="59.5" cy="81" r="4" fill={skin} />
          </g>
        </>
      )}

      <rect x="36" y="41" width="8" height="7" rx="2" fill={skin} />

      {avatarUrl ? (
        <>
          <defs>
            <clipPath id={headClipId}>
              <circle cx="40" cy="31" r="19" />
            </clipPath>
          </defs>
          <circle cx="40" cy="31" r="19.6" fill="#1e293b" />
          <image
            href={avatarUrl}
            x="21"
            y="12"
            width="38"
            height="38"
            clipPath={`url(#${headClipId})`}
            preserveAspectRatio="xMidYMid slice"
          />
        </>
      ) : (
        <>
          <circle cx="21" cy="32" r="3.6" fill={skin} />
          <circle cx="59" cy="32" r="3.6" fill={skin} />
          <circle cx="40" cy="31" r="19" fill={skin} />

          {blush && (
            <>
              <ellipse cx="28" cy="36" rx="3.4" ry="1.9" fill="#fb7185" opacity="0.4" />
              <ellipse cx="52" cy="36" rx="3.4" ry="1.9" fill="#fb7185" opacity="0.4" />
            </>
          )}

          {renderFrontHair()}
          {renderEyes()}
          {renderMouth()}
          {glasses && (
            <g fill="none" stroke="#1f2937" strokeWidth="1.4">
              <circle cx="33" cy="30" r="5.2" />
              <circle cx="47" cy="30" r="5.2" />
              <path d="M38.2 30 L41.8 30" />
              <path d="M27.8 29 L23 28" />
              <path d="M52.2 29 L57 28" />
            </g>
          )}
        </>
      )}
    </svg>
  );
};

export const ParkFigure = React.memo(ParkFigureBase);

const ParkNameTagBase: React.FC<ParkNameTagProps> = ({
  name,
  cosmetics,
  surePick,
  isTarget,
  mood,
}) => (
  <div className={`park-name-tag ${isTarget ? 'is-target' : ''}`}>
    {surePick && <span className="park-crown">♛</span>}
    <PlayerName
      displayName={name}
      // Model trong công viên giữ chữ thuần: nameplate/màu/font là ngoại trang của UI danh sách.
      cosmetics={{ ...cosmetics, nameplateId: undefined, nameColorId: undefined, nameFontId: undefined }}
      className="max-w-[94px] text-xs font-bold"
    />
    {mood === 'panic' && <span className="park-name-alert">!</span>}
    <span className="park-name-tail" />
  </div>
);

export const ParkNameTag = React.memo(ParkNameTagBase);
