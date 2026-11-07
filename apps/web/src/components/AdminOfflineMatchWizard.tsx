import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  GripVertical,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { TEAM_COLOR_PALETTE } from '@banpick/shared';
import { PlayerAvatar } from './PlayerAvatar';
import { adminFetch } from '../lib/adminApi';
import { getTeamPalette } from '../lib/teamUi';
import { useClans } from '../hooks/useClans';
import { notify } from '../store/useToastStore';
import { confirmAction } from '../store/useConfirmStore';
import { useModalA11y } from '../hooks/useModalA11y';

const serverUrl = import.meta.env.VITE_BACKEND_URL || '';
const STEP_LABELS = ['Thông tin', 'Chia đội', 'Kèo đấu', 'Tộc/Hệ', 'Kết quả'];
const ROUNDS = [1, 2, 3];

interface OfflineAccount {
  id: string;
  displayName: string;
  username?: string;
  score?: number;
  gameId?: string;
  avatarUrl?: string;
}

interface WizardPlayer {
  key: string;
  account?: OfflineAccount;
  displayName: string;
  score: string;
  isCaptain: boolean;
}

interface WizardTeam {
  name: string;
  color: string;
  players: WizardPlayer[];
}

interface WizardBet {
  key: string;
  account?: OfflineAccount;
  displayName: string;
  teamId: string;
}

interface ParticipantView {
  key: string;
  displayName: string;
  avatarUrl?: string;
  score?: number;
  gameId?: string;
  teamId: string;
  teamName: string;
  teamColor: string;
}

interface SeriesRow {
  teamId: string;
  name: string;
  color: string;
  rounds: number[];
  total: number;
  rank: number;
}

let localKeySeq = 0;
const nextKey = (prefix: string) => `${prefix}_${++localKeySeq}`;

const makePlayer = (isCaptain = false): WizardPlayer => ({
  key: nextKey('p'),
  displayName: '',
  score: '',
  isCaptain,
});

const makeTeam = (index: number): WizardTeam => {
  const players = [makePlayer(true), makePlayer()];
  return {
    name: `Đội ${index + 1}`,
    color: TEAM_COLOR_PALETTE[index % TEAM_COLOR_PALETTE.length],
    players,
  };
};

const toLocalDateTimeInput = (ms: number): string => {
  const date = new Date(ms);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
};

const accountFromApi = (user: any): OfflineAccount => ({
  id: String(user.id),
  displayName: String(user.displayName || ''),
  username: user.username ? String(user.username) : undefined,
  score: typeof user.score === 'number' ? user.score : undefined,
  gameId: user.gameId || undefined,
  avatarUrl: user.avatarUrl || undefined,
});

const isDuplicateAccount = (teams: WizardTeam[], accountId: string, exceptKey?: string): boolean =>
  teams.some((team) =>
    team.players.some(
      (player) => player.key !== exceptKey && player.account?.id === accountId
    )
  );

interface AccountFieldProps {
  account?: OfflineAccount;
  manualName: string;
  onManualNameChange: (value: string) => void;
  onSelect: (account: OfflineAccount) => void;
  onClear: () => void;
  placeholder?: string;
  autoFocus?: boolean;
}

const AccountField: React.FC<AccountFieldProps> = ({
  account,
  manualName,
  onManualNameChange,
  onSelect,
  onClear,
  placeholder = 'Tên người chơi',
  autoFocus,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const term = query.trim();
    if (!term) {
      setResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await adminFetch(
          `${serverUrl}/api/admin/users?page=1&limit=6&search=${encodeURIComponent(term)}`
        );
        const data = await res.json().catch(() => ({}));
        if (!cancelled) setResults(res.ok ? data.users || [] : []);
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  if (account) {
    return (
      <div className="flex min-w-0 items-center gap-2 rounded-lg border border-brand-500/30 bg-brand-500/10 px-2 py-1.5">
        <PlayerAvatar
          displayName={account.displayName}
          avatarUrl={account.avatarUrl}
          className="h-6 w-6 shrink-0"
        />
        <div className="min-w-0 flex-1">
          <span className="block truncate text-xs font-bold text-white">{account.displayName}</span>
          <span className="block truncate text-[10px] text-slate-400">
            {account.username ? `@${account.username}` : 'Tài khoản'}
            {account.gameId ? ` · ${account.gameId}` : ''}
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            onManualNameChange(account.displayName);
            onClear();
          }}
          className="shrink-0 rounded p-1 text-slate-400 transition-colors hover:bg-slate-800 hover:text-rose-300"
          title="Bỏ liên kết tài khoản"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <input
        value={manualName}
        onChange={(event) => onManualNameChange(event.target.value)}
        placeholder={placeholder}
        autoFocus={autoFocus}
        maxLength={50}
        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
      />
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Tìm tài khoản theo tên hoặc Game ID..."
          className="w-full rounded-lg border border-slate-800 bg-slate-950 py-1.5 pl-8 pr-2.5 text-[11px] text-slate-200 placeholder-slate-600 focus:border-sky-500 focus:outline-none"
        />
        {searching && (
          <Loader2 className="absolute right-2.5 top-2 h-3.5 w-3.5 animate-spin text-slate-500" />
        )}
      </div>
      {query.trim() && !searching && (
        <div className="space-y-1 rounded-lg border border-slate-800 bg-slate-950 p-1">
          {results.length === 0 ? (
            <p className="px-2 py-1.5 text-[10px] text-slate-500">
              Không tìm thấy tài khoản. Nhập tên phía trên để thêm người chơi thủ công.
            </p>
          ) : (
            results.map((user) => {
              const account = accountFromApi(user);
              return (
                <button
                  key={account.id}
                  type="button"
                  onClick={() => {
                    onSelect(account);
                    setQuery('');
                    setResults([]);
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-slate-800"
                >
                  <PlayerAvatar
                    displayName={account.displayName}
                    avatarUrl={account.avatarUrl}
                    className="h-6 w-6 shrink-0"
                    zoomable={false}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[11px] font-bold text-white">
                      {account.displayName}
                    </span>
                    <span className="block truncate text-[10px] text-slate-500">
                      {account.username ? `@${account.username}` : 'Tài khoản'}
                      {account.gameId ? ` · ${account.gameId}` : ''}
                    </span>
                  </span>
                  {typeof account.score === 'number' && (
                    <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-brand-300">
                      {account.score}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};

interface AdminOfflineMatchWizardProps {
  onClose: () => void;
  onCreated: (code: string) => void;
}

export const AdminOfflineMatchWizard: React.FC<AdminOfflineMatchWizardProps> = ({
  onClose,
  onCreated,
}) => {
  const containerRef = useModalA11y<HTMLDivElement>(onClose);
  const { clans, loading: clansLoading, error: clansError } = useClans();

  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [code, setCode] = useState('');
  const [hostName, setHostName] = useState('');
  const [playedAt, setPlayedAt] = useState(() => toLocalDateTimeInput(Date.now()));

  const [teams, setTeams] = useState<WizardTeam[]>(() => [makeTeam(0), makeTeam(1)]);
  const [bets, setBets] = useState<WizardBet[]>([]);
  const [clanSelections, setClanSelections] = useState<Record<number, string[]>>({
    1: [],
    2: [],
    3: [],
  });
  const [orders, setOrders] = useState<Record<number, string[]>>({ 1: [], 2: [], 3: [] });
  const [dragging, setDragging] = useState<{ round: number; index: number } | null>(null);

  const participants = useMemo<ParticipantView[]>(
    () =>
      teams.flatMap((team, teamIndex) =>
        team.players.map((player) => ({
          key: player.key,
          displayName: player.account?.displayName || player.displayName.trim() || 'Chưa có tên',
          avatarUrl: player.account?.avatarUrl,
          score: player.account?.score,
          gameId: player.account?.gameId,
          teamId: `team_${teamIndex + 1}`,
          teamName: team.name.trim() || `Đội ${teamIndex + 1}`,
          teamColor: team.color,
        }))
      ),
    [teams]
  );
  const participantByKey = useMemo(
    () => new Map(participants.map((player) => [player.key, player])),
    [participants]
  );
  const participantSignature = participants.map((player) => player.key).join('|');

  // Người chơi đổi (thêm/xóa/đổi đội) thì giữ thứ hạng cũ và bù người mới vào cuối.
  useEffect(() => {
    setOrders((previous) => {
      const next: Record<number, string[]> = { 1: [], 2: [], 3: [] };
      ROUNDS.forEach((round) => {
        const kept = (previous[round] || []).filter((key) => participantByKey.has(key));
        const keptSet = new Set(kept);
        next[round] = [
          ...kept,
          ...participants.filter((player) => !keptSet.has(player.key)).map((player) => player.key),
        ];
      });
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [participantSignature]);

  const resizeTeams = (count: number) => {
    const nextCount = Math.max(2, Math.min(10, count));
    setTeams((previous) => {
      const next = previous.slice(0, nextCount);
      for (let index = next.length; index < nextCount; index += 1) {
        next.push(makeTeam(index));
      }
      return next;
    });
  };

  const updateTeam = (teamIndex: number, patch: Partial<WizardTeam>) => {
    setTeams((previous) =>
      previous.map((team, index) => (index === teamIndex ? { ...team, ...patch } : team))
    );
  };

  const updatePlayer = (teamIndex: number, playerKey: string, patch: Partial<WizardPlayer>) => {
    setTeams((previous) =>
      previous.map((team, index) =>
        index === teamIndex
          ? {
              ...team,
              players: team.players.map((player) =>
                player.key === playerKey ? { ...player, ...patch } : player
              ),
            }
          : team
      )
    );
  };

  const setCaptain = (teamIndex: number, playerKey: string) => {
    setTeams((previous) =>
      previous.map((team, index) =>
        index === teamIndex
          ? {
              ...team,
              players: team.players.map((player) => ({
                ...player,
                isCaptain: player.key === playerKey,
              })),
            }
          : team
      )
    );
  };

  const addPlayer = (teamIndex: number) => {
    setTeams((previous) =>
      previous.map((team, index) =>
        index === teamIndex && team.players.length < 10
          ? { ...team, players: [...team.players, makePlayer()] }
          : team
      )
    );
  };

  const removePlayer = (teamIndex: number, playerKey: string) => {
    setTeams((previous) =>
      previous.map((team, index) => {
        if (index !== teamIndex || team.players.length <= 2) return team;
        const players = team.players.filter((player) => player.key !== playerKey);
        if (!players.some((player) => player.isCaptain) && players.length > 0) {
          players[0] = { ...players[0], isCaptain: true };
        }
        return { ...team, players };
      })
    );
  };

  const selectAccount = (
    teamIndex: number,
    playerKey: string,
    account: OfflineAccount
  ) => {
    if (isDuplicateAccount(teams, account.id, playerKey)) {
      notify.warning(`${account.displayName} đã nằm ở một đội khác`);
      return;
    }
    updatePlayer(teamIndex, playerKey, {
      account,
      displayName: account.displayName,
      score: typeof account.score === 'number' ? String(account.score) : '',
    });
  };

  const addBet = () => {
    setBets((previous) => [
      ...previous,
      { key: nextKey('b'), displayName: '', teamId: 'team_1' },
    ]);
  };

  const toggleClan = (round: number, clanId: string) => {
    setClanSelections((previous) => {
      const current = previous[round] || [];
      if (current.includes(clanId)) {
        return { ...previous, [round]: current.filter((id) => id !== clanId) };
      }
      if (current.length >= 3) {
        notify.warning('Mỗi đợt chỉ chọn tối đa 3 Tộc/Hệ');
        return previous;
      }
      return { ...previous, [round]: [...current, clanId] };
    });
  };

  const moveInOrder = (round: number, from: number, to: number) => {
    setOrders((previous) => {
      const order = [...(previous[round] || [])];
      if (to < 0 || to >= order.length || from === to) return previous;
      const [moved] = order.splice(from, 1);
      order.splice(to, 0, moved);
      return { ...previous, [round]: order };
    });
  };

  const applyOrderFromParticipants = (round: number) => {
    setOrders((previous) => ({ ...previous, [round]: participants.map((player) => player.key) }));
  };

  const reverseOrder = (round: number) => {
    setOrders((previous) => ({ ...previous, [round]: [...(previous[round] || [])].reverse() }));
  };

  const copyPreviousRound = (round: number) => {
    if (round <= 1) return;
    setOrders((previous) => ({ ...previous, [round]: [...(previous[round - 1] || [])] }));
  };

  const roundTeamPoints = (round: number): Map<string, number> => {
    const totals = new Map<string, number>();
    (orders[round] || []).forEach((key, index) => {
      const player = participantByKey.get(key);
      if (!player) return;
      totals.set(player.teamId, (totals.get(player.teamId) || 0) + index + 1);
    });
    return totals;
  };

  const seriesRows = useMemo<SeriesRow[]>(() => {
    const rows: SeriesRow[] = teams.map((team, index) => ({
      teamId: `team_${index + 1}`,
      name: team.name.trim() || `Đội ${index + 1}`,
      color: team.color,
      rounds: [0, 0, 0],
      total: 0,
      rank: 0,
    }));
    ROUNDS.forEach((round, roundIndex) => {
      const totals = roundTeamPoints(round);
      rows.forEach((row) => {
        row.rounds[roundIndex] = totals.get(row.teamId) || 0;
        row.total += row.rounds[roundIndex];
      });
    });
    const sorted = [...rows].sort((a, b) => a.total - b.total);
    let previousTotal: number | null = null;
    let currentRank = 0;
    sorted.forEach((row, index) => {
      if (previousTotal === null || row.total !== previousTotal) {
        currentRank = index + 1;
        previousTotal = row.total;
      }
      row.rank = currentRank;
    });
    return rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teams, orders, participantByKey]);

  const winnerTeamIds = useMemo(() => {
    if (seriesRows.length === 0) return [] as string[];
    const minTotal = Math.min(...seriesRows.map((row) => row.total));
    return seriesRows.filter((row) => row.total === minTotal).map((row) => row.teamId);
  }, [seriesRows]);

  const validateStep = (index: number): string | null => {
    if (index === 0) {
      const trimmedCode = code.trim().toUpperCase();
      if (trimmedCode && !/^OFF[A-Z0-9]{3}$/.test(trimmedCode)) {
        return 'Mã trận phải có dạng OFFXXX (3 ký tự chữ/số) hoặc để trống';
      }
      if (hostName.trim().length > 30) return 'Tên host tối đa 30 ký tự';
      if (!playedAt || !Number.isFinite(new Date(playedAt).getTime())) {
        return 'Thời gian chơi không hợp lệ';
      }
      return null;
    }

    if (index === 1) {
      if (teams.length < 2) return 'Cần ít nhất 2 đội';
      for (let teamIndex = 0; teamIndex < teams.length; teamIndex += 1) {
        const team = teams[teamIndex];
        if (!team.name.trim()) return `Đội ${teamIndex + 1} chưa có tên`;
        if (team.name.trim().length > 30) return `Tên đội ${teamIndex + 1} tối đa 30 ký tự`;
        if (team.players.length < 2) return `Đội ${teamIndex + 1} cần ít nhất 2 người chơi`;
        for (const player of team.players) {
          if (!player.account && !player.displayName.trim()) {
            return `Đội ${teamIndex + 1} có người chơi chưa nhập tên`;
          }
          if (player.score.trim()) {
            const value = Number(player.score);
            if (!Number.isFinite(value) || value < 0 || value > 30) {
              return `Điểm của ${player.account?.displayName || player.displayName} phải từ 0 đến 30`;
            }
          }
        }
      }
      const accountIds = teams.flatMap((team) =>
        team.players.map((player) => player.account?.id).filter((id): id is string => !!id)
      );
      if (new Set(accountIds).size !== accountIds.length) {
        return 'Một tài khoản đang xuất hiện ở nhiều đội';
      }
      return null;
    }

    if (index === 2) {
      for (let betIndex = 0; betIndex < bets.length; betIndex += 1) {
        const bet = bets[betIndex];
        if (!bet.account && !bet.displayName.trim()) {
          return `Kèo ${betIndex + 1} chưa có tên người chơi`;
        }
        if (!/^team_\d+$/.test(bet.teamId) || Number(bet.teamId.slice(5)) > teams.length) {
          return `Kèo ${betIndex + 1} chưa chọn đội`;
        }
      }
      return null;
    }

    if (index === 4) {
      if (participants.length === 0) return 'Chưa có người chơi để xếp hạng';
      for (const round of ROUNDS) {
        const order = orders[round] || [];
        if (order.length !== participants.length || new Set(order).size !== participants.length) {
          return `Đợt ${round} chưa xếp đủ thứ hạng cho ${participants.length} người chơi`;
        }
      }
      return null;
    }

    return null;
  };

  const goNext = () => {
    const message = validateStep(step);
    if (message) {
      setError(message);
      return;
    }
    setError('');
    setStep((current) => Math.min(STEP_LABELS.length - 1, current + 1));
  };

  const goBack = () => {
    setError('');
    setStep((current) => Math.max(0, current - 1));
  };

  const buildPayload = () => {
    const trimmedCode = code.trim().toUpperCase();
    const playedAtMs = new Date(playedAt).getTime();
    const clanResults = ROUNDS.filter((round) => (clanSelections[round] || []).length > 0).map(
      (round) => ({ rollNumber: round, clanIds: clanSelections[round] })
    );

    return {
      ...(trimmedCode ? { code: trimmedCode } : {}),
      ...(hostName.trim() ? { hostDisplayName: hostName.trim() } : {}),
      playedAt: Number.isFinite(playedAtMs) ? playedAtMs : Date.now(),
      teams: teams.map((team, teamIndex) => ({
        name: team.name.trim() || `Đội ${teamIndex + 1}`,
        color: team.color,
        players: team.players.map((player) => ({
          key: player.key,
          displayName: (player.account?.displayName || player.displayName).trim(),
          ...(player.account ? { userId: player.account.id } : {}),
          ...(player.score.trim() ? { score: Number(player.score) } : {}),
          ...(player.isCaptain ? { isCaptain: true } : {}),
        })),
      })),
      ...(bets.length
        ? {
            bets: bets.map((bet) => ({
              displayName: (bet.account?.displayName || bet.displayName).trim(),
              teamId: bet.teamId,
              ...(bet.account
                ? {
                    userId: bet.account.id,
                    ...(bet.account.avatarUrl ? { avatarUrl: bet.account.avatarUrl } : {}),
                  }
                : {}),
            })),
          }
        : {}),
      ...(clanResults.length ? { clanResults } : {}),
      ranking: ROUNDS.map((round) => ({ roundNumber: round, playerKeys: orders[round] })),
    };
  };

  const handleSubmit = async () => {
    if (saving) return;
    for (let index = 0; index < STEP_LABELS.length; index += 1) {
      const message = validateStep(index);
      if (message) {
        setStep(index);
        setError(message);
        return;
      }
    }

    const confirmed = await confirmAction({
      title: 'Lưu trận offline',
      message:
        `Ghi trận ${teams.length} đội · ${participants.length} người chơi vào lịch sử thật?\n\n` +
        'Trận sẽ được chốt ngay với 3 đợt xếp hạng và MMR của các tài khoản được tính lại.',
      confirmLabel: 'Lưu trận',
      tone: 'warning',
    });
    if (!confirmed) return;

    setSaving(true);
    setError('');
    try {
      const res = await adminFetch(`${serverUrl}/api/admin/history/offline`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload()),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không thể nhập trận offline');
      notify.success(`Đã nhập trận offline ${data.code}`);
      onCreated(String(data.code || ''));
      onClose();
    } catch (err: any) {
      setError(err.message || 'Không thể nhập trận offline');
    } finally {
      setSaving(false);
    }
  };

  const renderStepIndicator = () => (
    <div className="flex gap-1.5 overflow-x-auto pb-1">
      {STEP_LABELS.map((label, index) => {
        const done = index < step;
        const active = index === step;
        return (
          <button
            key={label}
            type="button"
            onClick={() => {
              if (index < step) {
                setError('');
                setStep(index);
              }
            }}
            disabled={index > step}
            className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
              active
                ? 'border-brand-500/50 bg-brand-500/15 text-white'
                : done
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                  : 'border-slate-800 bg-slate-950/60 text-slate-500'
            } ${index > step ? 'cursor-not-allowed' : 'cursor-pointer'}`}
          >
            <span
              className={`flex h-4 w-4 items-center justify-center rounded-full text-[9px] ${
                active
                  ? 'bg-brand-500 text-slate-950'
                  : done
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-slate-800 text-slate-400'
              }`}
            >
              {done ? <Check className="h-2.5 w-2.5" /> : index + 1}
            </span>
            {label}
          </button>
        );
      })}
    </div>
  );

  const renderSetupStep = () => (
    <div className="space-y-4">
      <div className="rounded-xl border border-sky-500/25 bg-sky-500/5 px-3 py-2.5 text-[11px] leading-relaxed text-sky-200">
        Dữ liệu này mô phỏng một trận đã chơi xong: chỉ ghi lịch sử, không tạo phòng live và không cần chủ
        phòng online. Bước chia đội và kết quả là bắt buộc; kèo đấu và Tộc/Hệ có thể bỏ trống.
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[11px] font-bold text-slate-300">Mã trận</span>
          <input
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase().slice(0, 6))}
            placeholder="Để trống để tự sinh OFF___"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm uppercase text-white placeholder-slate-600 focus:border-brand-500 focus:outline-none"
          />
          <span className="mt-1 block text-[10px] text-slate-500">Tiền tố OFF + 3 ký tự, ví dụ OFFABC</span>
        </label>

        <label className="block">
          <span className="mb-1 block text-[11px] font-bold text-slate-300">Người nhập / Host</span>
          <input
            value={hostName}
            onChange={(event) => setHostName(event.target.value)}
            placeholder="Admin"
            maxLength={30}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-600 focus:border-brand-500 focus:outline-none"
          />
        </label>

        <label className="block sm:col-span-2">
          <span className="mb-1 block text-[11px] font-bold text-slate-300">Thời gian kết thúc trận</span>
          <input
            type="datetime-local"
            value={playedAt}
            onChange={(event) => setPlayedAt(event.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-brand-500 focus:outline-none"
          />
        </label>
      </div>
    </div>
  );

  const renderTeamsStep = () => (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Số đội</span>
        {[2, 3, 4].map((count) => (
          <button
            key={count}
            type="button"
            onClick={() => resizeTeams(count)}
            className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
              teams.length === count
                ? 'border-brand-500/50 bg-brand-500/15 text-white'
                : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
            }`}
          >
            {count} đội
            {count === 4 ? ' · SanHai tranh hùng' : ''}
          </button>
        ))}
        <select
          value={teams.length}
          onChange={(event) => resizeTeams(Number(event.target.value))}
          className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] font-semibold text-slate-200 focus:border-brand-500 focus:outline-none"
          title="Tùy chỉnh số đội"
        >
          {Array.from({ length: 9 }, (_, index) => index + 2).map((count) => (
            <option key={count} value={count}>
              {count} đội
            </option>
          ))}
        </select>
        <span className="text-[10px] text-slate-500">2–10 đội · mỗi đội tối thiểu 2 người</span>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {teams.map((team, teamIndex) => {
          const palette = getTeamPalette(team.color);
          return (
            <div key={teamIndex} className={`rounded-xl border ${palette.border} bg-slate-950/60 p-3`}>
              <div className="mb-2 flex items-center gap-2">
                <span className={`h-2.5 w-2.5 rounded-full ${palette.solid}`} />
                <input
                  value={team.name}
                  onChange={(event) => updateTeam(teamIndex, { name: event.target.value })}
                  maxLength={30}
                  className={`min-w-0 flex-1 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-white focus:border-brand-500 focus:outline-none ${palette.text}`}
                />
                <span className="shrink-0 rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400">
                  {team.players.length} người
                </span>
              </div>

              <div className="space-y-1.5">
                {team.players.map((player, playerIndex) => (
                  <div
                    key={player.key}
                    className={`rounded-lg border p-2 ${
                      player.isCaptain
                        ? 'border-amber-500/30 bg-amber-500/5'
                        : 'border-slate-800 bg-slate-950'
                    }`}
                  >
                    <div className="mb-1.5 flex items-center gap-1.5">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-slate-800 text-[10px] font-bold text-slate-300">
                        {playerIndex + 1}
                      </span>
                      {player.isCaptain && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-300">
                          Đội trưởng
                        </span>
                      )}
                      <span className="flex-1" />
                      <input
                        value={player.score}
                        onChange={(event) =>
                          updatePlayer(teamIndex, player.key, { score: event.target.value })
                        }
                        type="number"
                        min={0}
                        max={30}
                        step={0.5}
                        placeholder={
                          typeof player.account?.score === 'number'
                            ? String(player.account.score)
                            : '15'
                        }
                        title="Điểm (0–30), để trống dùng điểm tài khoản"
                        className="w-16 shrink-0 rounded-md border border-slate-800 bg-slate-950 px-1.5 py-1 text-center font-mono text-[11px] text-white placeholder-slate-600 focus:border-brand-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setCaptain(teamIndex, player.key)}
                        className={`shrink-0 rounded-md p-1 transition-colors ${
                          player.isCaptain
                            ? 'text-amber-300'
                            : 'text-slate-600 hover:bg-slate-800 hover:text-amber-300'
                        }`}
                        title="Đặt làm đội trưởng"
                      >
                        <Star className="h-3.5 w-3.5" fill={player.isCaptain ? 'currentColor' : 'none'} />
                      </button>
                      <button
                        type="button"
                        onClick={() => removePlayer(teamIndex, player.key)}
                        disabled={team.players.length <= 2}
                        className="shrink-0 rounded-md p-1 text-slate-600 transition-colors hover:bg-slate-800 hover:text-rose-300 disabled:cursor-not-allowed disabled:opacity-30"
                        title="Xóa người chơi"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <AccountField
                      account={player.account}
                      manualName={player.displayName}
                      onManualNameChange={(value) =>
                        updatePlayer(teamIndex, player.key, { displayName: value })
                      }
                      onSelect={(account) => selectAccount(teamIndex, player.key, account)}
                      onClear={() => updatePlayer(teamIndex, player.key, { account: undefined })}
                      placeholder={`Tên người chơi ${playerIndex + 1} (nhập tay)`}
                    />
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => addPlayer(teamIndex)}
                disabled={team.players.length >= 10}
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-700 py-1.5 text-[11px] font-semibold text-slate-400 transition-colors hover:border-slate-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm người vào {team.name.trim() || `Đội ${teamIndex + 1}`}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );

  const renderBetsStep = () => (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold text-white">Kèo đấu (không bắt buộc)</p>
          <p className="text-[11px] text-slate-400">
            Bỏ trống nếu trận không có kèo. Mỗi kèo chọn một người chơi và đội họ đặt.
          </p>
        </div>
        <button
          type="button"
          onClick={addBet}
          className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 transition-colors hover:bg-slate-700"
        >
          <Plus className="h-3.5 w-3.5" />
          Thêm kèo
        </button>
      </div>

      {bets.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-xs text-slate-500">
          Chưa có kèo nào. Bấm “Thêm kèo” hoặc bỏ qua bước này.
        </div>
      ) : (
        <div className="space-y-2">
          {bets.map((bet, betIndex) => (
            <div key={bet.key} className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="mb-2 flex items-center gap-2">
                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">
                  Kèo {betIndex + 1}
                </span>
                <span className="flex-1" />
                <button
                  type="button"
                  onClick={() =>
                    setBets((previous) => previous.filter((item) => item.key !== bet.key))
                  }
                  className="rounded-md p-1 text-slate-500 transition-colors hover:bg-slate-800 hover:text-rose-300"
                  title="Xóa kèo"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_170px]">
                <AccountField
                  account={bet.account}
                  manualName={bet.displayName}
                  onManualNameChange={(value) =>
                    setBets((previous) =>
                      previous.map((item) =>
                        item.key === bet.key ? { ...item, displayName: value } : item
                      )
                    )
                  }
                  onSelect={(account) =>
                    setBets((previous) =>
                      previous.map((item) =>
                        item.key === bet.key
                          ? {
                              ...item,
                              account,
                              displayName: account.displayName,
                            }
                          : item
                      )
                    )
                  }
                  onClear={() =>
                    setBets((previous) =>
                      previous.map((item) =>
                        item.key === bet.key ? { ...item, account: undefined } : item
                      )
                    )
                  }
                  placeholder="Tên người đặt kèo"
                />
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-slate-400">Đội đặt kèo</span>
                  <select
                    value={bet.teamId}
                    onChange={(event) =>
                      setBets((previous) =>
                        previous.map((item) =>
                          item.key === bet.key ? { ...item, teamId: event.target.value } : item
                        )
                      )
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs font-semibold text-white focus:border-brand-500 focus:outline-none"
                  >
                    {teams.map((team, teamIndex) => (
                      <option key={teamIndex} value={`team_${teamIndex + 1}`}>
                        {team.name.trim() || `Đội ${teamIndex + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const renderClanStep = () => (
    <div className="space-y-3">
      <div className="rounded-xl border border-purple-500/25 bg-purple-500/5 px-3 py-2.5 text-[11px] leading-relaxed text-purple-200">
        Bước này không bắt buộc. Bỏ trống đợt nào thì trận được ghi nhận là không quay Tộc/Hệ cho đợt đó.
        Chọn tối đa 3 Tộc/Hệ mỗi đợt.
      </div>

      {clansLoading ? (
        <div className="py-8 text-center text-xs text-slate-400">
          <Loader2 className="mx-auto mb-2 h-4 w-4 animate-spin" />
          Đang tải danh sách Tộc/Hệ...
        </div>
      ) : clansError ? (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{clansError}. Bạn có thể bỏ qua bước Tộc/Hệ.</span>
        </div>
      ) : (
        ROUNDS.map((round) => {
          const selected = clanSelections[round] || [];
          return (
            <div key={round} className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="mb-2 flex items-center gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Sparkles className="h-3.5 w-3.5 text-purple-300" />
                  Đợt {round}
                </span>
                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                  {selected.length}/3
                </span>
                <span className="flex-1" />
                {selected.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setClanSelections((previous) => ({ ...previous, [round]: [] }))
                    }
                    className="text-[10px] font-semibold text-slate-400 hover:text-white"
                  >
                    Bỏ chọn
                  </button>
                )}
              </div>
              {clans.length === 0 ? (
                <p className="text-[11px] text-slate-500">Chưa có Tộc/Hệ trong hệ thống.</p>
              ) : (
                <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto pr-1">
                  {clans.map((clan) => {
                    const active = selected.includes(clan.id);
                    return (
                      <button
                        key={clan.id}
                        type="button"
                        onClick={() => toggleClan(round, clan.id)}
                        className={`rounded-full border px-2 py-1 text-[10px] font-semibold transition-colors ${
                          active
                            ? 'border-purple-400/60 bg-purple-500/25 text-white'
                            : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-purple-500/40 hover:text-white'
                        }`}
                      >
                        {clan.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );

  const renderResultsStep = () => (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {ROUNDS.map((round) => {
          const order = orders[round] || [];
          const totals = roundTeamPoints(round);
          return (
            <div key={round} className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-bold text-white">Đợt {round}</span>
                <span className="flex-1" />
                <button
                  type="button"
                  onClick={() => applyOrderFromParticipants(round)}
                  className="rounded bg-slate-800 px-1.5 py-1 text-[9px] font-semibold text-slate-300 hover:bg-slate-700"
                  title="Xếp theo thứ tự đội"
                >
                  Theo đội
                </button>
                <button
                  type="button"
                  onClick={() => reverseOrder(round)}
                  className="rounded bg-slate-800 px-1.5 py-1 text-[9px] font-semibold text-slate-300 hover:bg-slate-700"
                >
                  Đảo
                </button>
                {round > 1 && (
                  <button
                    type="button"
                    onClick={() => copyPreviousRound(round)}
                    className="rounded bg-slate-800 px-1.5 py-1 text-[9px] font-semibold text-slate-300 hover:bg-slate-700"
                    title={`Chép thứ hạng đợt ${round - 1}`}
                  >
                    Chép đợt {round - 1}
                  </button>
                )}
              </div>

              <div className="space-y-1">
                {order.map((key, index) => {
                  const player = participantByKey.get(key);
                  if (!player) return null;
                  const palette = getTeamPalette(player.teamColor);
                  return (
                    <div
                      key={key}
                      draggable
                      onDragStart={() => setDragging({ round, index })}
                      onDragEnd={() => setDragging(null)}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={() => {
                        if (dragging?.round === round) {
                          moveInOrder(round, dragging.index, index);
                        }
                        setDragging(null);
                      }}
                      className={`flex cursor-grab items-center gap-1.5 rounded-lg border p-1.5 active:cursor-grabbing ${
                        dragging?.round === round && dragging.index === index
                          ? 'border-brand-500/50 bg-brand-500/10 opacity-60'
                          : 'border-slate-800 bg-slate-950'
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded text-[10px] font-bold ${
                          index === 0
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {index + 1}
                      </span>
                      <GripVertical className="h-3 w-3 shrink-0 text-slate-600" />
                      <PlayerAvatar
                        displayName={player.displayName}
                        avatarUrl={player.avatarUrl}
                        className="h-6 w-6 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <span className="block truncate text-[11px] font-bold text-white">
                          {player.displayName}
                        </span>
                        <span className={`block truncate text-[9px] ${palette.text}`}>
                          {player.teamName}
                          {player.gameId ? ` · ${player.gameId}` : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => moveInOrder(round, index, index - 1)}
                        disabled={index === 0}
                        className="shrink-0 rounded bg-slate-800 p-1 text-slate-300 hover:bg-slate-700 disabled:opacity-30"
                        title="Đưa lên"
                      >
                        <ArrowUp className="h-2.5 w-2.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveInOrder(round, index, index + 1)}
                        disabled={index === order.length - 1}
                        className="shrink-0 rounded bg-slate-800 p-1 text-slate-300 hover:bg-slate-700 disabled:opacity-30"
                        title="Đưa xuống"
                      >
                        <ArrowDown className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="mt-2 space-y-1 border-t border-slate-800 pt-2">
                {teams.map((team, teamIndex) => {
                  const teamId = `team_${teamIndex + 1}`;
                  const palette = getTeamPalette(team.color);
                  return (
                    <div key={teamId} className="flex items-center justify-between gap-2 text-[10px]">
                      <span className={`truncate font-semibold ${palette.text}`}>
                        {team.name.trim() || `Đội ${teamIndex + 1}`}
                      </span>
                      <span className="shrink-0 font-mono font-bold text-slate-200">
                        {totals.get(teamId) || 0} điểm
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
        <div className="mb-2 flex items-center gap-2">
          <Trophy className="h-4 w-4 text-amber-400" />
          <h4 className="text-xs font-bold text-white">Tổng kết series</h4>
          <span className="text-[10px] text-slate-500">Điểm thấp hơn = hạng cao hơn</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[380px] text-left text-[11px]">
            <thead className="text-[10px] uppercase text-slate-500">
              <tr>
                <th className="py-1 pr-2">Đội</th>
                {ROUNDS.map((round) => (
                  <th key={round} className="px-2 py-1 text-center">
                    Đợt {round}
                  </th>
                ))}
                <th className="px-2 py-1 text-center">Tổng</th>
                <th className="px-2 py-1 text-center">Hạng</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {seriesRows.map((row) => {
                const palette = getTeamPalette(row.color);
                const isWinner = winnerTeamIds.includes(row.teamId);
                return (
                  <tr key={row.teamId}>
                    <td className="py-1.5 pr-2">
                      <span className={`inline-flex items-center gap-1.5 font-semibold ${palette.text}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${palette.solid}`} />
                        {row.name}
                        {isWinner && <Trophy className="h-3 w-3 text-amber-400" />}
                      </span>
                    </td>
                    {row.rounds.map((points, index) => (
                      <td key={index} className="px-2 py-1.5 text-center font-mono text-slate-300">
                        {points}
                      </td>
                    ))}
                    <td className="px-2 py-1.5 text-center font-mono font-bold text-white">
                      {row.total}
                    </td>
                    <td className="px-2 py-1.5 text-center font-bold text-slate-200">#{row.rank}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {winnerTeamIds.length > 1 && (
          <p className="mt-1.5 text-[10px] font-semibold text-amber-300">
            Series đang hòa giữa các đội cùng tổng điểm thấp nhất.
          </p>
        )}
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] leading-relaxed text-amber-200">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          Khi lưu, trận được ghi vào lịch sử thật ngay với 3 đợt đã khóa, và MMR của các tài khoản được
          tính lại từ 5 trận gần nhất. Kiểm tra kỹ thứ hạng trước khi xác nhận.
        </span>
      </div>
    </div>
  );

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label="Nhập trận offline"
        className="relative flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 bg-slate-900/95 px-5 py-4 backdrop-blur">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 font-black text-white">
              <Trophy className="h-5 w-5 shrink-0 text-amber-400" />
              Nhập trận offline
            </h3>
            <p className="mt-1 text-[11px] text-slate-400">
              Ghi trận đã chơi vào lịch sử · Không tạo phòng live · Kèo và Tộc/Hệ có thể bỏ trống
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng nhập trận offline"
            className="shrink-0 rounded-xl p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-slate-800 px-5 py-2.5">{renderStepIndicator()}</div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {step === 0 && renderSetupStep()}
          {step === 1 && renderTeamsStep()}
          {step === 2 && renderBetsStep()}
          {step === 3 && renderClanStep()}
          {step === 4 && renderResultsStep()}
        </div>

        <div className="border-t border-slate-800 bg-slate-900/95 px-5 py-3 backdrop-blur">
          {error && (
            <div className="mb-2 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-300">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={step === 0 ? onClose : goBack}
              disabled={saving}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-300 transition-colors hover:bg-slate-700 disabled:opacity-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {step === 0 ? 'Hủy' : 'Quay lại'}
            </button>
            <span className="text-[10px] font-semibold text-slate-500">
              Bước {step + 1}/{STEP_LABELS.length} · {STEP_LABELS[step]}
            </span>
            {step < STEP_LABELS.length - 1 ? (
              <button
                type="button"
                onClick={goNext}
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-brand-500 to-emerald-400 px-3.5 py-2 text-xs font-black text-slate-950 transition-all hover:from-brand-600 hover:to-emerald-500"
              >
                Tiếp tục
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={saving}
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-emerald-400 px-3.5 py-2 text-xs font-black text-slate-950 transition-all hover:from-amber-600 hover:to-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                {saving ? 'Đang lưu...' : 'Lưu trận offline'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
