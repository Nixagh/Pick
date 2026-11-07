import React from 'react';
import type { PlayerCosmetics } from '@banpick/shared';
import { PlayerAvatar } from '../PlayerAvatar';
import { PlayerName } from '../PlayerName';

interface IdentityPreviewProps {
  displayName: string;
  avatarUrl?: string;
  cosmetics?: PlayerCosmetics;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZES = {
  sm: { avatar: 'h-9 w-9 border border-slate-700', name: 'text-xs font-bold', gap: 'gap-2' },
  md: { avatar: 'h-12 w-12 border-2 border-slate-700', name: 'text-sm font-bold', gap: 'gap-3' },
  lg: { avatar: 'h-16 w-16 border-2 border-slate-700', name: 'text-base font-bold', gap: 'gap-3' },
} as const;

/** Ghép avatar + khung + tên + nameplate đúng như hiển thị ngoài sảnh/leaderboard. */
export const IdentityPreview: React.FC<IdentityPreviewProps> = ({
  displayName,
  avatarUrl,
  cosmetics,
  size = 'md',
  className = '',
}) => {
  const preset = SIZES[size];

  return (
    <div className={`flex min-w-0 items-center ${preset.gap} ${className}`}>
      <PlayerAvatar
        displayName={displayName}
        avatarUrl={avatarUrl}
        cosmetics={cosmetics}
        className={`${preset.avatar} rounded-full`}
      />
      <PlayerName
        displayName={displayName || 'Tên người chơi'}
        cosmetics={cosmetics}
        className={`min-w-0 truncate ${preset.name} text-white`}
        wrapperClassName="min-w-0 max-w-full"
      />
    </div>
  );
};
