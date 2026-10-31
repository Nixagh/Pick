import React from 'react';
import {
  resolveNameColor,
  resolveNameFont,
  resolveNameplateStyle,
  type PlayerCosmetics,
} from '@banpick/shared';
import { resolveCosmeticAssetUrl } from '../lib/cosmeticApi';
import { useCosmeticMap } from '../lib/cosmeticCatalog';

interface PlayerNameProps {
  displayName: string;
  cosmetics?: PlayerCosmetics;
  className?: string;
  wrapperClassName?: string;
  showAccessory?: boolean;
  title?: string;
}

export const PlayerName: React.FC<PlayerNameProps> = ({
  displayName,
  cosmetics,
  className = '',
  wrapperClassName = '',
  showAccessory = true,
  title,
}) => {
  const catalog = useCosmeticMap();
  const nameplate = resolveNameplateStyle(cosmetics);
  const colorPreset = resolveNameColor(cosmetics);
  const fontPreset = resolveNameFont(cosmetics);
  const accessory = showAccessory && cosmetics?.accessoryId
    ? catalog.get(cosmetics.accessoryId)
    : undefined;
  const hasNameplate = Boolean(cosmetics?.nameplateId && cosmetics.nameplateId !== 'np_none');
  const animationClass = nameplate.animation
    ? {
        pulse: 'cosmetic-anim-pulse',
        shimmer: 'cosmetic-anim-shimmer',
        rainbow: 'cosmetic-anim-rainbow',
      }[nameplate.animation]
    : '';

  return (
    <span
      className={`inline-flex min-w-0 max-w-full items-center gap-1 ${
        hasNameplate ? 'rounded-md px-1.5 py-0.5' : ''
      } ${animationClass || ''} ${wrapperClassName}`}
      style={{
        background: hasNameplate ? nameplate.background : undefined,
        border: hasNameplate ? nameplate.border : undefined,
        boxShadow: hasNameplate ? nameplate.boxShadow : undefined,
      }}
      title={title || accessory?.name}
    >
      <span
        className={`truncate ${className}`}
        style={{
          color: colorPreset.color,
          fontFamily: fontPreset.fontFamily,
          textShadow: colorPreset.textShadow,
        }}
      >
        {displayName}
      </span>
      {accessory?.assetUrl && (
        <img
          src={resolveCosmeticAssetUrl(accessory.assetUrl)}
          alt={accessory.name}
          className="h-[1.1em] w-[1.1em] shrink-0 object-contain"
          loading="lazy"
        />
      )}
    </span>
  );
};
