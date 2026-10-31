import React from 'react';
import {
  resolveNameColor,
  resolveNameFont,
  resolveNameplateStyle,
  type CosmeticDefinitionView,
} from '@banpick/shared';
import { resolveCosmeticAssetUrl } from '../../lib/cosmeticApi';

interface CosmeticPreviewProps {
  item: CosmeticDefinitionView;
  className?: string;
}

export const CosmeticPreview: React.FC<CosmeticPreviewProps> = ({ item, className = '' }) => {
  if ((item.category === 'FRAME' || item.category === 'ACCESSORY') && item.assetUrl) {
    return (
      <img
        src={resolveCosmeticAssetUrl(item.assetUrl)}
        alt={item.name}
        loading="lazy"
        className={`object-contain ${item.category === 'FRAME' ? 'h-[86%] w-[86%]' : 'h-[70%] w-[70%]'} ${className}`}
      />
    );
  }

  if (item.category === 'NAMEPLATE') {
    const style = resolveNameplateStyle({ nameplateId: item.styleKey || item.id });
    return (
      <span
        className={`inline-flex items-center rounded-md px-2 py-1 text-[11px] font-bold text-white ${className}`}
        style={{
          background: style.background,
          border: style.border,
          boxShadow: style.boxShadow,
          backgroundSize: '200% 100%',
        }}
      >
        Tên
      </span>
    );
  }

  if (item.category === 'NAME_COLOR') {
    const preset = resolveNameColor({ nameColorId: item.styleKey || item.id });
    return (
      <span
        className={`text-xl font-black ${className}`}
        style={{ color: preset.color, textShadow: preset.textShadow }}
      >
        Aa
      </span>
    );
  }

  const font = resolveNameFont({ nameFontId: item.styleKey || item.id });
  return (
    <span className={`text-xl font-bold text-white ${className}`} style={{ fontFamily: font.fontFamily }}>
      Aa
    </span>
  );
};
