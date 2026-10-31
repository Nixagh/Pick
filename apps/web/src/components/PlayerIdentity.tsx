import React from 'react';
import type { PlayerCosmetics } from '@banpick/shared';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayerName } from './PlayerName';

interface PlayerIdentityProps {
  displayName: string;
  avatarUrl?: string;
  cosmetics?: PlayerCosmetics;
  avatarClassName?: string;
  nameClassName?: string;
  className?: string;
  /** Nội dung dưới tên (điểm, tier, badge...). */
  children?: React.ReactNode;
  showAccessory?: boolean;
}

export const PlayerIdentity: React.FC<PlayerIdentityProps> = ({
  displayName,
  avatarUrl,
  cosmetics,
  avatarClassName = 'h-8 w-8 rounded-full',
  nameClassName = 'text-sm font-semibold text-white',
  className = '',
  children,
  showAccessory = true,
}) => (
  <div className={`flex min-w-0 items-center gap-2 ${className}`}>
    <PlayerAvatar
      displayName={displayName}
      avatarUrl={avatarUrl}
      cosmetics={cosmetics}
      className={avatarClassName}
    />
    <div className="min-w-0">
      <PlayerName
        displayName={displayName}
        cosmetics={cosmetics}
        className={nameClassName}
        showAccessory={showAccessory}
      />
      {children}
    </div>
  </div>
);
