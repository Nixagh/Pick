import React, { useEffect, useState } from 'react';
import {
  Crown,
  Flame,
  Gem,
  Handshake,
  Heart,
  Medal,
  Rocket,
  Shield,
  Skull,
  Star,
  Swords,
  Target,
  Trophy,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { BadgeGlyphKey, BadgeIconType } from '@banpick/shared';
import { resolveBadgeIconUrl } from '../lib/badgeUi';

const GLYPHS: Record<BadgeGlyphKey, LucideIcon> = {
  trophy: Trophy,
  crown: Crown,
  shield: Shield,
  flame: Flame,
  star: Star,
  sword: Swords,
  target: Target,
  medal: Medal,
  bolt: Zap,
  heart: Heart,
  skull: Skull,
  handshake: Handshake,
  gem: Gem,
  rocket: Rocket,
};

interface BadgeIconProps {
  iconType: BadgeIconType;
  iconValue: string;
  color: string;
  className?: string;
  style?: React.CSSProperties;
}

export const BadgeIcon: React.FC<BadgeIconProps> = ({
  iconType,
  iconValue,
  color,
  className = 'h-4 w-4',
  style,
}) => {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [iconValue]);

  if (iconType === 'IMAGE' && !imageFailed) {
    return (
      <img
        src={resolveBadgeIconUrl(iconValue)}
        alt=""
        aria-hidden="true"
        className={`${className} shrink-0 object-contain`}
        style={style}
        onError={() => setImageFailed(true)}
      />
    );
  }

  if (iconType === 'EMOJI' && !imageFailed) {
    return (
      <span
        aria-hidden="true"
        className={`${className} inline-flex shrink-0 items-center justify-center leading-none`}
        style={style}
      >
        {iconValue}
      </span>
    );
  }

  const Glyph = GLYPHS[iconValue as BadgeGlyphKey] || Medal;
  return (
    <Glyph aria-hidden="true" className={`${className} shrink-0`} style={{ color, ...style }} />
  );
};
