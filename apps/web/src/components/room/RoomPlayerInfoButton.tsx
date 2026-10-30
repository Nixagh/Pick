import React, { useState } from 'react';
import { Info } from 'lucide-react';
import type { Player } from '@banpick/shared';
import { AccountStatsModal } from '../AccountStatsModal';
import { playSfx } from '../../lib/sfx';

interface RoomPlayerInfoButtonProps {
  player: Pick<Player, 'userId' | 'displayName'>;
  className?: string;
}

export const RoomPlayerInfoButton: React.FC<RoomPlayerInfoButtonProps> = ({
  player,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  if (!player.userId) return null;

  return (
    <>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          playSfx('ui.click');
          setOpen(true);
        }}
        onKeyDown={(event) => event.stopPropagation()}
        aria-label={`Xem chi tiết ${player.displayName}`}
        title="Xem chi tiết người chơi"
        className={`shrink-0 rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white ${className}`}
      >
        <Info className="h-3.5 w-3.5" />
      </button>
      {open && (
        <AccountStatsModal userId={player.userId} onClose={() => setOpen(false)} />
      )}
    </>
  );
};
