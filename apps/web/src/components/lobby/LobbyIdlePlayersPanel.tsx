import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw, UserRoundX } from 'lucide-react';
import { PlayerAvatar } from '../PlayerAvatar';
import { PlayerName } from '../PlayerName';
import { fetchIdleRoster, type IdleRosterEntry } from '../../lib/authApi';
import { playSfx } from '../../lib/sfx';

const CHIP_LIMIT = 12;

interface LobbyIdlePlayersPanelProps {
  roomCode: string;
  /** Số người hiện trong phòng — đổi là tải lại roster. */
  memberCount: number;
}

/**
 * Host mở lobby cần biết còn ai chưa vào để nhắn mã phòng. Danh tính lấy từ
 * /api/accounts/roster (server đã trừ người trong phòng), client chỉ hiển thị.
 */
export const LobbyIdlePlayersPanel: React.FC<LobbyIdlePlayersPanelProps> = ({
  roomCode,
  memberCount,
}) => {
  const [entries, setEntries] = useState<IdleRosterEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(false);

  const load = useCallback(
    async (force: boolean) => {
      setLoading(true);
      setError('');
      try {
        const roster = await fetchIdleRoster(roomCode, { force });
        setEntries(roster.entries);
        setTotal(roster.total);
        setTruncated(roster.truncated);
      } catch (err: any) {
        setError(err?.message || 'Không tải được danh sách người chưa vào phòng');
      } finally {
        setLoading(false);
      }
    },
    [roomCode]
  );

  useEffect(() => {
    void load(false);
  }, [load, memberCount]);

  if (!loading && !error && total === 0) return null;

  const visible = expanded ? entries : entries.slice(0, CHIP_LIMIT);
  const hiddenInRoom = Math.max(0, total - entries.length);

  return (
    <div className="mt-4 space-y-2 rounded-xl border border-slate-800 bg-slate-950/40 px-3.5 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
          <UserRoundX className="h-3.5 w-3.5" />
          Chưa vào phòng:{' '}
          <span className="font-bold text-slate-200">{total}</span>
          {loading && <Loader2 className="h-3 w-3 animate-spin text-slate-500" />}
        </p>
        <div className="flex items-center gap-2">
          {entries.length > CHIP_LIMIT && (
            <button
              type="button"
              onClick={() => setExpanded((value) => !value)}
              className="text-[11px] font-bold text-brand-300 hover:text-brand-200"
            >
              {expanded ? 'Thu gọn' : `Xem hết ${entries.length}`}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              playSfx('ui.click');
              void load(true);
            }}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-white"
          >
            <RefreshCw className="h-3 w-3" />
            Làm mới
          </button>
        </div>
      </div>

      {error ? (
        <p className="text-[11px] text-rose-300">{error}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          {visible.map((entry) => (
            <span
              key={entry.id}
              tabIndex={0}
              title={entry.displayName}
              className="group relative inline-flex rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400/60"
            >
              <PlayerAvatar
                displayName={entry.displayName}
                avatarUrl={entry.avatarUrl}
                cosmetics={entry.cosmetics}
                zoomable={false}
                className="h-7 w-7 rounded-full border border-slate-700"
              />
              <span
                role="tooltip"
                className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-[10px] font-semibold text-white shadow-lg group-hover:block group-focus-within:block"
              >
                <PlayerName
                  displayName={entry.displayName}
                  cosmetics={entry.cosmetics}
                  className="text-[10px] font-semibold"
                />
              </span>
            </span>
          ))}
          {!expanded && entries.length > CHIP_LIMIT && (
            <span className="text-[10px] font-bold text-slate-500">
              +{entries.length - CHIP_LIMIT}
            </span>
          )}
          {hiddenInRoom > 0 && (
            <span className="text-[10px] text-slate-500">
              (chỉ hiện {entries.length} đầu)
            </span>
          )}
        </div>
      )}

      <p className="text-[10px] text-slate-500">
        {truncated
          ? 'Danh sách dài quá nên chỉ lấy 300 người đầu. Gửi mã phòng cho người cần mời.'
          : 'Chỉ hiện tên và ảnh — gửi mã phòng là họ vào được.'}
      </p>
    </div>
  );
};
