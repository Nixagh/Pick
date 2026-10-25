import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, Crown, Disc, Play, Settings, Sparkles } from 'lucide-react';
import { RoomState } from '@banpick/shared';
import { notify } from '../../store/useToastStore';

interface Props {
  room: RoomState;
  isHost: boolean;
  participantCount: number;
  canStartSpin: boolean;
  onUpdateConfig: (key: string, value: any) => void;
  onStartSpin: () => void;
}

const CAPTAIN_METHODS = [
  {
    value: 'HOST_SELECT',
    title: 'Host chỉ định',
    description: 'Host tự tay bấm chọn ai làm Captain',
    icon: Crown,
    iconClass: 'text-amber-400',
    activeClass: 'bg-brand-500/10 border-brand-500 shadow-lg shadow-brand-500/10',
  },
  {
    value: 'RANDOM',
    title: 'Ngẫu nhiên',
    description: 'Hệ thống quay ngẫu nhiên 2 Captain',
    icon: Sparkles,
    iconClass: 'text-purple-400',
    activeClass: 'bg-brand-500/10 border-brand-500 shadow-lg shadow-brand-500/10',
  },
  {
    value: 'RANDOM_SAME_TIER',
    title: 'Ngẫu nhiên (Cùng Tier)',
    description: '2 Captain cùng Tier (cùng mức điểm)',
    icon: Sparkles,
    iconClass: 'text-emerald-400',
    activeClass: 'bg-emerald-500/10 border-emerald-500 shadow-lg shadow-emerald-500/10',
  },
] as const;

const SPIN_MODES = [
  {
    value: 'TRADITIONAL',
    title: 'Truyền Thống',
    description: 'Quay ngẫu nhiên nhanh, không có hiệu ứng hoạt hình',
    icon: Sparkles,
    iconClass: 'text-purple-400',
    activeClass:
      'bg-purple-500/15 border-purple-500 shadow-lg shadow-purple-500/10 ring-1 ring-purple-500/40',
  },
  {
    value: 'NEW_V2',
    title: 'UFO & Events V2',
    description: 'Công viên 2.5D, UFO, Sấm Sét, Lốc Xoáy, Cảnh Sát, Nhấp nhả',
    icon: Disc,
    iconClass: 'text-emerald-400',
    activeClass:
      'bg-emerald-500/15 border-emerald-500 shadow-lg shadow-emerald-500/10 ring-1 ring-emerald-500/40',
  },
] as const;

const DRAFT_PATTERNS = [
  { pattern: [1, 2, 1, 1, 1], label: '1-2-1-1-1 (Chuẩn)' },
  { pattern: [1, 2, 2, 1], label: '1-2-2-1 (Rút gọn)' },
  { pattern: [1, 1, 1, 1, 1, 1], label: '1-1-1-1-1-1 (1v1)' },
] as const;

export const LobbyConfigPanel: React.FC<Props> = ({
  room,
  isHost,
  participantCount,
  canStartSpin,
  onUpdateConfig,
  onStartSpin,
}) => {
  const config = room.config;

  const [teamNameDrafts, setTeamNameDrafts] = useState({ team1Name: '', team2Name: '' });
  const [patternCustomInput, setPatternCustomInput] = useState(
    config.draftPattern?.join(', ') || '1, 2, 1, 1, 1',
  );
  const lastServerTeamNamesRef = useRef<{ team1Name: string; team2Name: string } | null>(null);

  // Chỉ đồng bộ khi server thay đổi tên đội, tránh ghi đè lúc host đang gõ
  useEffect(() => {
    const serverNames = {
      team1Name: config.team1Name ?? '',
      team2Name: config.team2Name ?? '',
    };
    const last = lastServerTeamNamesRef.current;
    if (
      last &&
      last.team1Name === serverNames.team1Name &&
      last.team2Name === serverNames.team2Name
    ) {
      return;
    }
    lastServerTeamNamesRef.current = serverNames;
    setTeamNameDrafts((prev) => ({
      team1Name:
        !last || last.team1Name !== serverNames.team1Name ? serverNames.team1Name : prev.team1Name,
      team2Name:
        !last || last.team2Name !== serverNames.team2Name ? serverNames.team2Name : prev.team2Name,
    }));
  }, [config.team1Name, config.team2Name]);

  const commitTeamName = (key: 'team1Name' | 'team2Name', raw: string) => {
    const value = raw.trim().slice(0, 30);
    setTeamNameDrafts((prev) => (prev[key] === value ? prev : { ...prev, [key]: value }));
    if (value !== (config[key] ?? '')) {
      onUpdateConfig(key, value);
    }
  };

  const applyCustomPattern = () => {
    const parts = patternCustomInput
      .split(',')
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n) && n > 0);
    if (parts.length === 0) {
      notify.warning('Vui lòng nhập danh sách số hợp lệ (ví dụ: 1, 2, 1, 1, 1)');
      return;
    }
    onUpdateConfig('draftPattern', parts);
  };

  const optionButtonClass = (isActive: boolean, activeClass: string) =>
    `p-3 rounded-xl border text-left transition-all ${
      isActive ? `${activeClass} text-white` : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
    } ${!isHost && 'opacity-70 cursor-not-allowed'}`;

  return (
    <div className="lg:col-span-5 space-y-6">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
        <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
          <div className="p-2.5 rounded-xl bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
            <Settings className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-white text-lg">Cấu hình Vòng đấu</h3>
            <p className="text-xs text-slate-400">Tùy chỉnh thể thức và quy tắc chia đội</p>
          </div>
        </div>

        <div className="space-y-4">
          {/* Max Players */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Số người lấy vào vòng Draft (Top N)
            </label>
            <select
              disabled={!isHost}
              value={config.maxPlayers}
              onChange={(e) => onUpdateConfig('maxPlayers', parseInt(e.target.value, 10))}
              className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-brand-500 disabled:opacity-60"
            >
              <option value={4}>4 người chơi (2 vs 2)</option>
              <option value={6}>6 người chơi (3 vs 3)</option>
              <option value={8}>8 người chơi (4 vs 4) - Chuẩn</option>
              <option value={10}>10 người chơi (5 vs 5)</option>
            </select>
          </div>

          {/* Captain Selection Mode */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Hình thức chọn Đội trưởng (Captains)
            </label>
            <div className="grid grid-cols-2 gap-2">
              {CAPTAIN_METHODS.map(({ value, title, description, icon: Icon, iconClass, activeClass }) => (
                <button
                  key={value}
                  type="button"
                  disabled={!isHost}
                  onClick={() => onUpdateConfig('captainSelectionMethod', value)}
                  className={optionButtonClass(config.captainSelectionMethod === value, activeClass)}
                >
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Icon className={`w-3.5 h-3.5 ${iconClass}`} /> {title}
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">{description}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Turn Timeout */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Thời gian đếm ngược mỗi lượt Pick (giây)
            </label>
            <select
              disabled={!isHost}
              value={config.turnTimeout}
              onChange={(e) => onUpdateConfig('turnTimeout', parseInt(e.target.value, 10))}
              className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-brand-500 disabled:opacity-60"
            >
              <option value={0}>∞ Không giới hạn thời gian (Vô tận)</option>
              <option value={15}>15 giây (Nhanh)</option>
              <option value={30}>30 giây (Chuẩn)</option>
              <option value={45}>45 giây (Thư thả)</option>
              <option value={60}>60 giây (Chiến thuật)</option>
            </select>
          </div>

          {/* Spin Mode */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Chế độ quay người vào Top (Spin Mode)
            </label>
            <div className="grid grid-cols-2 gap-2">
              {SPIN_MODES.map(({ value, title, description, icon: Icon, iconClass, activeClass }) => (
                <button
                  key={value}
                  type="button"
                  disabled={!isHost}
                  onClick={() => onUpdateConfig('spinMode', value)}
                  className={optionButtonClass(
                    (config.spinMode || 'TRADITIONAL') === value,
                    activeClass,
                  )}
                >
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Icon className={`w-3.5 h-3.5 ${iconClass}`} /> {title}
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">{description}</p>
                </button>
              ))}
            </div>

            {config.spinMode === 'NEW_V2' && (
              <div className="mt-2.5 p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-300">Giao diện (Theme):</span>
                <div className="flex items-center gap-1.5">
                  {(['DAY', 'NIGHT', 'GLOOMY'] as const).map((thm) => (
                    <button
                      key={thm}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateConfig('spinTheme', thm)}
                      className={`px-2.5 py-1 text-xs rounded-lg font-bold border transition-all ${
                        (config.spinTheme || 'GLOOMY') === thm
                          ? 'bg-brand-500/20 border-brand-500 text-brand-300'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {thm === 'DAY' ? '☀️ Ngày' : thm === 'NIGHT' ? '🌙 Đêm' : '⛈️ Âm U'}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Team Names */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Cấu hình Tên 2 Đội
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  {
                    key: 'team1Name',
                    placeholder: 'Tên Đội 1 (Xanh)',
                    draftKey: 'team1Name',
                    inputClass: 'border-blue-500/40 text-blue-300 focus:border-blue-400',
                  },
                  {
                    key: 'team2Name',
                    placeholder: 'Tên Đội 2 (Đỏ)',
                    draftKey: 'team2Name',
                    inputClass: 'border-rose-500/40 text-rose-300 focus:border-rose-400',
                  },
                ] as const
              ).map(({ placeholder, draftKey, inputClass }) => (
                <input
                  key={draftKey}
                  disabled={!isHost}
                  type="text"
                  placeholder={placeholder}
                  value={teamNameDrafts[draftKey]}
                  maxLength={30}
                  onChange={(e) => setTeamNameDrafts((prev) => ({ ...prev, [draftKey]: e.target.value }))}
                  onBlur={(e) => commitTeamName(draftKey, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                  className={`w-full px-3 py-2 bg-slate-950 border rounded-xl text-xs focus:outline-none disabled:opacity-60 font-semibold ${inputClass}`}
                />
              ))}
            </div>
          </div>

          {/* First Pick Captain */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Đội trưởng nào được quyền Pick trước
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  {
                    index: 0,
                    dot: '🔵',
                    name: config.team1Name || 'Đội 1',
                    labelClass: 'text-blue-400',
                    activeClass:
                      'bg-blue-500/15 border-blue-500 shadow-lg shadow-blue-500/10 ring-1 ring-blue-500/40',
                  },
                  {
                    index: 1,
                    dot: '🔴',
                    name: config.team2Name || 'Đội 2',
                    labelClass: 'text-rose-400',
                    activeClass:
                      'bg-rose-500/15 border-rose-500 shadow-lg shadow-rose-500/10 ring-1 ring-rose-500/40',
                  },
                ] as const
              ).map(({ index, dot, name, labelClass, activeClass }) => (
                <button
                  key={index}
                  type="button"
                  disabled={!isHost}
                  onClick={() => onUpdateConfig('firstPickCaptainIndex', index)}
                  className={`p-2.5 rounded-xl border text-left transition-all ${
                    (config.firstPickCaptainIndex || 0) === index
                      ? `${activeClass} text-white`
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                  } ${!isHost && 'opacity-70 cursor-not-allowed'}`}
                >
                  <span className={`text-xs font-bold block ${labelClass}`}>
                    {dot} {name}
                  </span>
                  <span className="text-[10px] text-slate-400">Pick trước lượt đầu</span>
                </button>
              ))}
            </div>
          </div>

          {/* Draft Pattern */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center justify-between">
              <span>Quy tắc Snake Draft</span>
              <span className="text-[11px] font-mono text-brand-400 font-bold">
                [{config.draftPattern?.join(', ')}]
              </span>
            </label>
            <div className="grid grid-cols-3 gap-1.5 mb-2">
              {DRAFT_PATTERNS.map(({ pattern, label }) => (
                <button
                  key={label}
                  type="button"
                  disabled={!isHost}
                  onClick={() => onUpdateConfig('draftPattern', pattern)}
                  className={`py-1.5 px-2 rounded-lg text-[10px] font-bold border transition-all ${
                    config.draftPattern?.join(',') === pattern.join(',')
                      ? 'bg-brand-500/20 border-brand-500 text-brand-300'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {isHost && (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Tùy chỉnh: 1, 2, 1, 1, 1..."
                  value={patternCustomInput}
                  onChange={(e) => setPatternCustomInput(e.target.value)}
                  className="flex-1 px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-brand-500"
                />
                <button
                  type="button"
                  onClick={applyCustomPattern}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold transition-colors"
                >
                  Lưu
                </button>
              </div>
            )}
          </div>

          {/* Start Spin */}
          <div className="pt-2">
            {isHost ? (
              <button
                onClick={onStartSpin}
                disabled={!canStartSpin}
                className={`w-full py-3.5 px-6 bg-gradient-to-r from-brand-500 to-emerald-400 hover:from-brand-600 hover:to-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-extrabold rounded-xl shadow-lg shadow-brand-500/25 transition-all flex items-center justify-center gap-2 group ${
                  canStartSpin ? 'animate-start-pulse' : ''
                }`}
              >
                <Play className="w-5 h-5 fill-slate-950 group-hover:scale-110 transition-transform" />
                <span>
                  Bắt đầu Quay Danh Sách{' '}
                  <span className="font-mono text-xs opacity-80">({participantCount} người)</span>
                </span>
                <ChevronRight className="w-5 h-5" />
              </button>
            ) : (
              <div className="text-center py-4 px-3 bg-slate-950/50 border border-slate-800 rounded-xl text-sm text-slate-400">
                ⏳ Đang chờ Host bắt đầu quay danh sách...
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
