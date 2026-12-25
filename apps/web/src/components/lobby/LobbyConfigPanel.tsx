import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CircleHelp,
  ChevronRight,
  Crown,
  Disc,
  Play,
  Scale,
  Settings,
  Shuffle,
  Sparkles,
} from "lucide-react";
import {
  LOSS_STREAK_REST_DEFAULT,
  PLAYER_SELECTION_BALANCE_WINDOW,
  PlayerSelectionPreview,
  RANDOM_FORMAT_TYPES,
  ResolvedTeamFormat,
  RoomState,
  TEAM_FORMAT_OPTIONS,
  TEAM_FORMAT_SPECS,
} from "@banpick/shared";
import { notify } from "../../store/useToastStore";
import { useRoomStore } from "../../store/useRoomStore";
import { buildTeamViews } from "../../lib/teamUi";
import { LobbyPresetPicker } from "./LobbyPresetPicker";
import { LobbyPosterSection } from "./LobbyPosterSection";

interface Props {
  room: RoomState;
  isHost: boolean;
  participantCount: number;
  eligibleParticipantCount: number;
  canStartSpin: boolean;
  selectionPreview: PlayerSelectionPreview | null;
  onUpdateConfig: (
    key: string,
    value: any,
    options?: { resetAssignment?: boolean },
  ) => void;
  onStartSpin: () => void;
}

const RANDOM_FORMAT_LABELS: Record<ResolvedTeamFormat, string> = {
  SOLO: "Đơn",
  DUO: "Đôi",
  SQUAD: "Đội",
};

const TEAM_ASSIGNMENT_MODES = [
  {
    value: "CAPTAIN_DRAFT",
    title: "Đội trưởng chọn người",
    description: "Snake Draft: đội trưởng lần lượt chọn thành viên",
    icon: Crown,
    iconClass: "text-amber-400",
    activeClass:
      "bg-brand-500/10 border-brand-500 shadow-lg shadow-brand-500/10",
  },
  {
    value: "AUTO_TIER",
    title: "Tự động chia đội",
    description:
      "Chia ngẫu nhiên và cân bằng `Tier 1`/`Tier 2`. Server rải đều Tier 1 trước rồi tới Tier 2; đội trưởng là người điểm thấp nhất mỗi đội.",
    icon: Shuffle,
    iconClass: "text-emerald-400",
    activeClass:
      "bg-emerald-500/10 border-emerald-500 shadow-lg shadow-emerald-500/10",
  },
] as const;

const CAPTAIN_METHODS = [
  {
    value: "HOST_SELECT",
    title: "Host chỉ định",
    description: "Host tự tay bấm chọn ai làm Captain",
    icon: Crown,
    iconClass: "text-amber-400",
    activeClass:
      "bg-brand-500/10 border-brand-500 shadow-lg shadow-brand-500/10",
  },
  {
    value: "RANDOM",
    title: "Ngẫu nhiên",
    description: "Hệ thống quay ngẫu nhiên đủ số Captain",
    icon: Sparkles,
    iconClass: "text-purple-400",
    activeClass:
      "bg-brand-500/10 border-brand-500 shadow-lg shadow-brand-500/10",
  },
  {
    value: "RANDOM_SAME_TIER",
    title: "Ngẫu nhiên (Cùng Tier)",
    description: "Các Captain cùng Tier (cùng mức điểm)",
    icon: Sparkles,
    iconClass: "text-emerald-400",
    activeClass:
      "bg-emerald-500/10 border-emerald-500 shadow-lg shadow-emerald-500/10",
  },
] as const;

const CAPTAIN_TIER_PICK_MODES = [
  {
    value: "RANDOM",
    title: "Ngẫu nhiên",
    description:
      "Captain đầu tiên được chọn từ toàn bộ danh sách; các Captain sau cùng tier với người đầu.",
  },
  {
    value: "TIER_1",
    title: "Tier 1",
    description: "Chọn tất cả Captain trong nhóm điểm thấp (nhóm mạnh).",
  },
  {
    value: "TIER_2",
    title: "Tier 2",
    description: "Chọn tất cả Captain trong nhóm điểm cao.",
  },
] as const;

const SPIN_MODES = [
  {
    value: "TRADITIONAL",
    title: "Truyền Thống",
    description: "Quay ngẫu nhiên nhanh, không có hiệu ứng hoạt hình",
    icon: Sparkles,
    iconClass: "text-purple-400",
    activeClass:
      "bg-purple-500/15 border-purple-500 shadow-lg shadow-purple-500/10 ring-1 ring-purple-500/40",
  },
  {
    value: "NEW_V2",
    title: "UFO & Events V2",
    description: "Công viên 2.5D, UFO, Sấm Sét, Lốc Xoáy, Cảnh Sát, Nhấp nhả",
    icon: Disc,
    iconClass: "text-emerald-400",
    activeClass:
      "bg-emerald-500/15 border-emerald-500 shadow-lg shadow-emerald-500/10 ring-1 ring-emerald-500/40",
  },
] as const;

const PLAYER_SELECTION_MODES = [
  {
    value: "UNIFORM",
    title: "Ngẫu nhiên đồng đều",
    description:
      "Mọi người đang đủ điều kiện có cơ hội vào Top như nhau. Chỉ bỏ trọng số, còn chắc chắn nghỉ (đủ N/N và thua liên tục) vẫn áp dụng.",
    icon: Sparkles,
    iconClass: "text-purple-400",
    activeClass:
      "bg-purple-500/10 border-purple-500 shadow-lg shadow-purple-500/10",
  },
  {
    value: "RECENT_WINDOW",
    title: "Ưu tiên người ít chơi",
    description:
      "Giảm trọng số theo số lần vào Top trong N trận FINISHED gần nhất. Sure-pick vẫn được ưu tiên nếu còn đủ điều kiện.",
    icon: Scale,
    iconClass: "text-emerald-400",
    activeClass:
      "bg-emerald-500/10 border-emerald-500 shadow-lg shadow-emerald-500/10",
  },
] as const;

const DRAFT_PATTERNS = [
  { pattern: [1, 2, 1, 1, 1], label: "1-2-1-1-1 (Chuẩn)" },
  { pattern: [1, 2, 2, 1], label: "1-2-2-1 (Rút gọn)" },
  { pattern: [1, 1, 1, 1, 1, 1], label: "1-1-1-1-1-1 (1v1)" },
] as const;

const describeOptions = (
  options: readonly { title: string; description: string }[],
): string =>
  options
    .map(({ title, description }) => `**${title}**\n${description}`)
    .join("\n\n");

const TEAM_ASSIGNMENT_HELP = describeOptions(TEAM_ASSIGNMENT_MODES);
const CAPTAIN_METHOD_HELP = describeOptions(CAPTAIN_METHODS);
const CAPTAIN_TIER_PICK_HELP = describeOptions(CAPTAIN_TIER_PICK_MODES);
const SPIN_MODE_HELP = describeOptions(SPIN_MODES);
const PLAYER_SELECTION_MODE_HELP = describeOptions(PLAYER_SELECTION_MODES);
const DRAFT_MODE_HELP =
  "**Snake Draft**: đội trưởng lần lượt chọn người theo quy tắc snake hiện tại.\n\n**Minigame**: đội trưởng chơi minigame để giành quyền pick. Chỉ hỗ trợ khi phòng có đúng 2 đội.";
const CLAN_PICK_MODE_HELP =
  "**Host chọn**: host quay 3 đợt, mỗi đợt 3 Tộc/Hệ và công bố kết quả.\n\n**Đội trưởng chọn**: mỗi đội trưởng chọn từ toàn bộ danh sách Tộc/Hệ còn lại; đội có tổng MMR cao hơn (yếu hơn) chọn trước. 3 đợt, mỗi đội chọn 1 Tộc/Hệ mỗi đợt. Có thể chọn không trùng hoặc cho phép trùng giữa các đợt.";

/** Host nào mở "Nâng cao" một lần thì các lần sau panel nhớ lựa chọn đó. */
const ADVANCED_OPEN_KEY = "banpick.lobby.advanced";

const OptionTooltip: React.FC<{ description: string }> = ({ description }) => {
  const [isOpen, setIsOpen] = useState(false);
  const lastPointerType = useRef("");
  const plainDescription = description.replace(/[*`]/g, "");

  const renderInlineMarkup = (text: string): React.ReactNode[] =>
    text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, index) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return (
          <strong key={index} className="font-semibold text-slate-100">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith("`") && part.endsWith("`")) {
        return (
          <code
            key={index}
            className="rounded bg-slate-800 px-1 py-0.5 font-mono text-[10px] text-emerald-300"
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      return <React.Fragment key={index}>{part}</React.Fragment>;
    });

  return (
    <div
      className="relative z-30 inline-flex shrink-0"
      onMouseEnter={() => setIsOpen(true)}
      onMouseLeave={() => setIsOpen(false)}
    >
      <button
        type="button"
        aria-label={`Xem mô tả: ${plainDescription}`}
        aria-expanded={isOpen}
        onPointerDown={(event) => {
          lastPointerType.current = event.pointerType;
        }}
        onClick={(event) => {
          if (event.detail === 0 || lastPointerType.current === "mouse") {
            setIsOpen(true);
          } else {
            setIsOpen((open) => !open);
          }
        }}
        onFocus={(event) => {
          if (event.currentTarget.matches(":focus-visible")) setIsOpen(true);
        }}
        onBlur={() => setIsOpen(false)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setIsOpen(false);
        }}
        className="grid h-6 w-6 place-items-center rounded-full text-slate-400 transition-colors hover:bg-slate-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
      >
        <CircleHelp className="h-4 w-4" aria-hidden="true" />
      </button>
      <div
        role="tooltip"
        aria-hidden={!isOpen}
        className={`absolute right-0 top-full mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-left text-[11px] leading-relaxed text-slate-300 shadow-xl transition-opacity ${
          isOpen ? "visible opacity-100" : "invisible opacity-0"
        }`}
      >
        {description.split(/\n{2,}/).map((section, index) => {
          const [heading, ...body] = section.split("\n");
          return (
            <div
              key={index}
              className={index > 0 ? "mt-2 border-t border-slate-800 pt-2" : ""}
            >
              <div className="font-semibold text-slate-100">
                {renderInlineMarkup(heading)}
              </div>
              {body.length > 0 && (
                <p className="mt-0.5 text-slate-300">
                  {body.map((line, lineIndex) => (
                    <React.Fragment key={lineIndex}>
                      {lineIndex > 0 && <br />}
                      {renderInlineMarkup(line)}
                    </React.Fragment>
                  ))}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const LobbyConfigPanel: React.FC<Props> = ({
  room,
  isHost,
  participantCount,
  eligibleParticipantCount,
  canStartSpin,
  selectionPreview,
  onUpdateConfig,
  onStartSpin,
}) => {
  const config = room.config;
  const isAutoAssign = config.teamAssignmentMode === "AUTO_TIER";
  const teamCount = Math.max(2, config.numCaptains || 2);
  const teamFormat = config.teamFormat;
  const isNewFormat = Boolean(teamFormat);
  const isSoloFormat = teamFormat === "SOLO";
  const isRandomFormat = teamFormat === "RANDOM";
  const hideDraftSections = isSoloFormat || isRandomFormat;
  const requiredPlayers = isNewFormat ? 8 : config.numCaptains;
  const formatSpec =
    teamFormat && teamFormat !== "RANDOM" ? TEAM_FORMAT_SPECS[teamFormat] : null;
  // % do admin đặt; hiện để host thấy số nạp theo phòng chứ không cố định trong code.
  const randomWeightsLabel = RANDOM_FORMAT_TYPES.map(
    (format) => `${RANDOM_FORMAT_LABELS[format]} ${config.randomFormatWeights?.[format] ?? 0}%`,
  ).join(" · ");
  const isEachPick =
    !isAutoAssign &&
    teamCount === 2 &&
    config.minigameEnabled === true &&
    config.minigameMode === "EACH_PICK";
  const teamViews = useMemo(
    () => buildTeamViews(config, undefined, teamCount),
    [config, teamCount],
  );
  const playerSelectionMode =
    config.playerSelectionMode ?? selectionPreview?.mode ?? "UNIFORM";
  const selectionWindowSize =
    config.playerSelectionWindowSize ?? selectionPreview?.windowSize ?? 5;
  const selectionPolicy =
    config.playerSelectionFullWindowPolicy ??
    selectionPreview?.policy ??
    "ALLOW";
  const zeroWindowGuarantee = config.playerSelectionZeroGuarantee === true;
  const lossStreakRestEnabled = selectionPreview?.lossStreakRestEnabled !== false;
  const lossStreakCount =
    config.playerSelectionLossStreakCount ??
    selectionPreview?.lossStreakCount ??
    LOSS_STREAK_REST_DEFAULT;
  const restingCount =
    selectionPreview?.profiles.filter((profile) => profile.restRequired).length ?? 0;
  const lossRestingCount =
    selectionPreview?.profiles.filter(
      (profile) => profile.restReason === "LOSS_STREAK",
    ).length ?? 0;
  const guaranteedCount =
    selectionPreview?.profiles.filter((profile) => profile.guaranteed).length ?? 0;

  const [showAdvanced, setShowAdvanced] = useState(() => {
    try {
      return window.localStorage.getItem(ADVANCED_OPEN_KEY) === "1";
    } catch {
      return false;
    }
  });
  const posterVersion = useRoomStore((store) => store.posterVersion);
  useEffect(() => {
    try {
      window.localStorage.setItem(ADVANCED_OPEN_KEY, showAdvanced ? "1" : "0");
    } catch {
      /* localStorage bị chặn (chế độ ẩn danh) thì vẫn dùng được trong phiên */
    }
  }, [showAdvanced]);

  const advancedToggleRef = useRef<HTMLButtonElement>(null);
  /**
   * Khi gập lại, phần dưới co ngắn nên trình duyệt có thể đẩy viewport xuống đáy trang.
   * Đưa nút toggle về đầu màn hình để host giữ đúng vị trí đang làm việc.
   */
  const toggleAdvanced = () => {
    const next = !showAdvanced;
    setShowAdvanced(next);
    if (!next) {
      window.setTimeout(
        () =>
          advancedToggleRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          }),
        60
      );
    }
  };

  const [teamNameDrafts, setTeamNameDrafts] = useState<string[]>([]);
  const [patternCustomInput, setPatternCustomInput] = useState(
    config.draftPattern?.join(", ") || "1, 2, 1, 1, 1",
  );
  const lastServerTeamNamesRef = useRef<string | null>(null);

  const serverTeamNames = useMemo(
    () =>
      Array.from(
        { length: teamCount },
        (_, index) =>
          config.teamNames?.[index] ??
          (index === 0
            ? config.team1Name
            : index === 1
              ? config.team2Name
              : ""),
      ),
    [config.teamNames, config.team1Name, config.team2Name, teamCount],
  );

  // Chỉ đồng bộ khi server thay đổi tên đội, tránh ghi đè lúc host đang gõ
  useEffect(() => {
    const signature = serverTeamNames.join("\u0000");
    if (lastServerTeamNamesRef.current === signature) return;
    lastServerTeamNamesRef.current = signature;
    setTeamNameDrafts(serverTeamNames);
  }, [serverTeamNames]);

  const commitTeamName = (index: number, raw: string) => {
    const value = raw.trim().slice(0, 30);
    const next = Array.from({ length: teamCount }, (_, i) =>
      i === index ? value : (serverTeamNames[i] ?? ""),
    );
    setTeamNameDrafts(next);
    if (next.join("\u0000") !== serverTeamNames.join("\u0000")) {
      onUpdateConfig("teamNames", next);
    }
  };

  const applyTeamPreset = (count: number) => {
    // Server từ chối numCaptains > maxPlayers nên nới maxPlayers trước.
    const nextMaxPlayers = Math.max(config.maxPlayers, count * 2);
    if (nextMaxPlayers !== config.maxPlayers)
      onUpdateConfig("maxPlayers", nextMaxPlayers);
    if (config.numCaptains !== count) onUpdateConfig("numCaptains", count);
  };

  const draftSizeOptions = useMemo(() => {
    const options = [4, 6, 8, 9, 10, 12, 16, 20].filter(
      (size) => size % teamCount === 0 && size >= teamCount * 2,
    );
    if (!options.includes(config.maxPlayers)) options.push(config.maxPlayers);
    return [...new Set(options)].sort((a, b) => a - b);
  }, [config.maxPlayers, teamCount]);

  const teamLabel = (size: number) =>
    size % teamCount === 0
      ? Array.from({ length: teamCount }, () => size / teamCount).join(" vs ")
      : `${size} người`;

  const applyCustomPattern = () => {
    const parts = patternCustomInput
      .split(",")
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n) && n > 0);
    if (parts.length === 0) {
      notify.warning(
        "Vui lòng nhập danh sách số hợp lệ (ví dụ: 1, 2, 1, 1, 1)",
      );
      return;
    }
    onUpdateConfig("draftPattern", parts);
  };

  const optionButtonClass = (isActive: boolean, activeClass: string) =>
    `p-3 rounded-xl border text-left transition-all ${
      isActive
        ? `${activeClass} text-white`
        : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
    } ${!isHost && "opacity-70 cursor-not-allowed"}`;

  // Dòng tóm tắt trong thanh hành động dính đáy: host nhìn thấy thể thức đang chọn
  // mà không phải cuộn lại đầu danh sách cấu hình.
  const captainModeLabel = isAutoAssign
    ? ""
    : config.captainSelectionMethod === "HOST_SELECT"
      ? "Host chỉ định Captain"
      : config.captainSelectionMethod === "RANDOM_SAME_TIER"
        ? "Captain cùng Tier"
        : "Captain ngẫu nhiên";
  const draftModeLabel = isAutoAssign
    ? "Chia đội tự động"
    : config.minigameEnabled
      ? config.minigameMode === "EACH_PICK"
        ? "Minigame mỗi lượt pick"
        : "Minigame đầu draft"
      : "Snake Draft";
  const clanModeLabel =
    config.clanPickMode === "CAPTAIN_PICK" ? "Đội trưởng chọn Tộc/Hệ" : "Host chọn Tộc/Hệ";
  const configSummary = [
    `${teamCount} đội`,
    `Top ${config.maxPlayers}`,
    isAutoAssign ? "Tự động chia đội" : "Đội trưởng chọn người",
    captainModeLabel,
    draftModeLabel,
    clanModeLabel,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="lg:col-span-5 space-y-6">
      <div className="glass-panel bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
        <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
          <div className="p-2.5 rounded-xl bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
            <Settings className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-white text-lg">Cấu hình Vòng đấu</h3>
            <p className="text-xs text-slate-400">
              Tùy chỉnh thể thức và quy tắc chia đội
            </p>
          </div>
        </div>

        <div className="space-y-4">
          {isHost && <LobbyPresetPicker roomCode={room.code} />}
          <LobbyPosterSection
            roomCode={room.code}
            isHost={isHost}
            posterVersion={posterVersion}
          />

          {/* Thể thức chia đội: 4 lựa chọn mới, cả 3 thể thức đều đúng 8 người */}
          {isNewFormat ? (
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Thể thức chia đội
              </label>
              <p className="mb-2 text-[11px] leading-relaxed text-slate-400">
                Cả ba thể thức đều cần đúng 8 người tham gia.
              </p>
              <div className="grid grid-cols-2 gap-2">
                {TEAM_FORMAT_OPTIONS.map(({ value, label, hint }) => (
                  <button
                    key={value}
                    type="button"
                    disabled={!isHost}
                    onClick={() =>
                      onUpdateConfig("teamFormat", value, {
                        resetAssignment: value !== "RANDOM" && config.teamFormat === "RANDOM",
                      })
                    }
                    className={`w-full ${optionButtonClass(
                      teamFormat === value,
                      "bg-brand-500/10 border-brand-500 shadow-lg shadow-brand-500/10",
                    )}`}
                  >
                    <div className="text-xs font-bold text-white">{label}</div>
                    <div className="mt-0.5 text-[10px] leading-tight text-slate-400">
                      {hint}
                    </div>
                  </button>
                ))}
              </div>
              {isRandomFormat && (
                <p className="mt-1.5 text-[10px] leading-relaxed text-slate-500">
                  Tỉ lệ admin đặt cho phòng này: {randomWeightsLabel}. Ra Đội ⇒{" "}
                  {config.randomSquadCaptainDraft
                    ? "2 đội trưởng cùng Tier pick người"
                    : "chia đội theo bậc"}
                  ; Đơn và Đôi luôn chia theo bậc.
                </p>
              )}
              {formatSpec && (
                <p className="mt-1.5 text-[10px] text-slate-500">
                  {formatSpec.numCaptains} đội × {formatSpec.teamSize} người · tổng 8 người.
                </p>
              )}
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Thể thức chia đội ({teamCount} đội)
              </label>
              <p className="mb-2 text-[11px] leading-relaxed text-slate-400">
                {teamCount === 2
                  ? "Đối kháng 2 bên."
                  : teamCount === 4
                    ? "SanHai tranh bá."
                    : `Thi đấu theo thể thức ${teamCount} đội.`}
              </p>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { count: 2, title: "2 Đội" },
                  { count: 3, title: "3 Đội" },
                  { count: 4, title: "4 Đội" },
                ].map(({ count, title }) => (
                  <button
                    key={count}
                    type="button"
                    disabled={!isHost}
                    onClick={() => applyTeamPreset(count)}
                    className={`w-full ${optionButtonClass(
                      teamCount === count,
                      "bg-brand-500/10 border-brand-500 shadow-lg shadow-brand-500/10",
                    )}`}
                  >
                    <span className="block text-xs font-bold text-white">
                      {title}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {isNewFormat ? (
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Người tham gia
              </label>
              <div className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-200">
                8 người cố định
                {isRandomFormat
                  ? " · thể thức chốt sau khi quay"
                  : formatSpec
                    ? ` · ${formatSpec.teamSize} người/đội`
                    : ""}
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                {isAutoAssign
                  ? "Số người vào trận (Top N)"
                  : "Số người lấy vào vòng Draft (Top N)"}
              </label>
              <select
                disabled={!isHost}
                value={config.maxPlayers}
                onChange={(e) =>
                  onUpdateConfig("maxPlayers", parseInt(e.target.value, 10))
                }
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-brand-500 disabled:opacity-60"
              >
                {draftSizeOptions.map((size) => (
                  <option key={size} value={size}>
                    {size} người chơi ({teamLabel(size)})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Cách chia đội: SOLO ẩn; RANDOM khóa ở Tự động */}
          {!isSoloFormat && (
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-slate-300">
                  Cách chia đội
                </label>
                <OptionTooltip description={TEAM_ASSIGNMENT_HELP} />
              </div>
              {isRandomFormat ? (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-200">
                  Tự động chia đội (cố định khi chọn Ngẫu nhiên)
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {TEAM_ASSIGNMENT_MODES.map(
                    ({ value, title, icon: Icon, iconClass, activeClass }) => (
                      <button
                        key={value}
                        type="button"
                        disabled={!isHost}
                        onClick={() => onUpdateConfig("teamAssignmentMode", value)}
                        className={`w-full ${optionButtonClass(
                          (config.teamAssignmentMode || "CAPTAIN_DRAFT") === value,
                          activeClass,
                        )}`}
                      >
                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          <Icon className={`w-3.5 h-3.5 ${iconClass}`} /> {title}
                        </div>
                      </button>
                    ),
                  )}
                </div>
              )}
            </div>
          )}

          {isRandomFormat && (
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Hình thức chọn Đội trưởng (Captains)
              </label>
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-200">
                {config.randomSquadCaptainDraft
                  ? "Ngẫu nhiên cùng Tier (khi ra Đội)"
                  : "Ngẫu nhiên (cố định khi chọn Ngẫu nhiên)"}
              </div>
            </div>
          )}

          {/* Captain Selection Mode (Đôi/Đội chọn tay) */}
          {!isRandomFormat && !isAutoAssign && (
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-slate-300">
                  Hình thức chọn Đội trưởng (Captains)
                </label>
                <OptionTooltip description={CAPTAIN_METHOD_HELP} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                {CAPTAIN_METHODS.map(
                  ({ value, title, icon: Icon, iconClass, activeClass }) => (
                    <button
                      key={value}
                      type="button"
                      disabled={!isHost}
                      onClick={() =>
                        onUpdateConfig("captainSelectionMethod", value)
                      }
                      className={`w-full ${optionButtonClass(config.captainSelectionMethod === value, activeClass)}`}
                    >
                      <div className="text-xs font-bold text-white flex items-center gap-1.5">
                        <Icon className={`w-3.5 h-3.5 ${iconClass}`} /> {title}
                      </div>
                    </button>
                  ),
                )}
              </div>
              {config.captainSelectionMethod === "RANDOM_SAME_TIER" && (
                <div className="mt-3">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-slate-300">
                      Cách chọn Captain cùng Tier
                    </label>
                    <OptionTooltip description={CAPTAIN_TIER_PICK_HELP} />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {CAPTAIN_TIER_PICK_MODES.map(({ value, title }) => (
                      <button
                        key={value}
                        type="button"
                        disabled={!isHost}
                        onClick={() =>
                          onUpdateConfig("captainTierPickMode", value)
                        }
                        className={`w-full ${optionButtonClass(
                          (config.captainTierPickMode ?? "RANDOM") === value,
                          "bg-emerald-500/10 border-emerald-500 shadow-lg shadow-emerald-500/10",
                        )}`}
                      >
                        <div className="text-xs font-bold text-white">
                          {title}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Draft Mode */}
          {!isAutoAssign && (
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-slate-300">
                  Cách Ban/Pick
                </label>
                <OptionTooltip description={DRAFT_MODE_HELP} />
              </div>
              <div className={`grid gap-2 ${teamCount === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() => onUpdateConfig("minigameEnabled", false)}
                  className={`w-full ${optionButtonClass(
                    !config.minigameEnabled,
                    "bg-brand-500/10 border-brand-500 shadow-lg shadow-brand-500/10",
                  )}`}
                >
                  <div className="text-xs font-bold text-white">Snake Draft</div>
                </button>
                {teamCount === 2 && (
                  <button
                    type="button"
                    disabled={!isHost}
                    onClick={() => {
                      onUpdateConfig("minigameEnabled", true);
                      if (!config.minigameMode) onUpdateConfig("minigameMode", "FIRST_PICK");
                    }}
                    className={`w-full ${optionButtonClass(
                      config.minigameEnabled === true,
                      "bg-purple-500/10 border-purple-500 shadow-lg shadow-purple-500/10",
                    )}`}
                  >
                    <div className="text-xs font-bold text-white">Minigame</div>
                  </button>
                )}
              </div>
              {teamCount !== 2 && (
                <p className="mt-1.5 text-[10px] text-slate-500">
                  Minigame chỉ khả dụng khi phòng có đúng 2 đội.
                </p>
              )}
              {teamCount === 2 && config.minigameEnabled && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!isHost}
                    onClick={() => onUpdateConfig("minigameMode", "FIRST_PICK")}
                    className={`w-full ${optionButtonClass(
                      (config.minigameMode || "FIRST_PICK") === "FIRST_PICK",
                      "bg-purple-500/10 border-purple-500",
                    )}`}
                  >
                    <div className="text-xs font-bold text-white">Chỉ đầu draft</div>
                  </button>
                  <button
                    type="button"
                    disabled={!isHost}
                    onClick={() => onUpdateConfig("minigameMode", "EACH_PICK")}
                    className={`w-full ${optionButtonClass(
                      config.minigameMode === "EACH_PICK",
                      "bg-purple-500/10 border-purple-500",
                    )}`}
                  >
                    <div className="text-xs font-bold text-white">Mỗi lượt pick</div>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Advanced: nhóm ít dùng, gập lại để host không phải cuộn qua mỗi lần mở phòng */}
          <div className="glass-card rounded-xl border border-slate-800 bg-slate-950/40">
            <button
              ref={advancedToggleRef}
              type="button"
              onClick={toggleAdvanced}
              aria-expanded={showAdvanced}
              className="flex w-full scroll-mt-2 items-center justify-between gap-2 px-3.5 py-2.5 text-left"
            >
              <span className="min-w-0">
                <span className="block text-xs font-bold text-slate-200">
                  Nâng cao
                </span>
                <span className="mt-0.5 block truncate text-[10px] text-slate-500">
                  Đếm ngược · Cân bằng lượt · Spin Mode · Tên đội · Quyền pick trước · Snake
                </span>
              </span>
              <ChevronRight
                className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                  showAdvanced ? "rotate-90" : ""
                }`}
              />
            </button>
            {showAdvanced && (
            <div className="space-y-4 border-t border-slate-800 px-3.5 pb-3.5 pt-4">

          {/* Turn Timeout */}
          {!isAutoAssign && !isEachPick && (
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Thời gian đếm ngược mỗi lượt Pick (giây)
              </label>
              <select
                disabled={!isHost}
                value={config.turnTimeout}
                onChange={(e) =>
                  onUpdateConfig("turnTimeout", parseInt(e.target.value, 10))
                }
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-brand-500 disabled:opacity-60"
              >
                <option value={0}>∞ Không giới hạn thời gian (Vô tận)</option>
                <option value={15}>15 giây (Nhanh)</option>
                <option value={30}>30 giây (Chuẩn)</option>
                <option value={45}>45 giây (Thư thả)</option>
                <option value={60}>60 giây (Chiến thuật)</option>
              </select>
            </div>
          )}

          {/* Player Balance / Selection Weighting */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-slate-300">
                Cân bằng lượt chơi
              </label>
              <OptionTooltip description={PLAYER_SELECTION_MODE_HELP} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              {PLAYER_SELECTION_MODES.map(
                ({ value, title, icon: Icon, iconClass, activeClass }) => (
                  <button
                    key={value}
                    type="button"
                    disabled={!isHost}
                    onClick={() => onUpdateConfig("playerSelectionMode", value)}
                    className={`w-full ${optionButtonClass(
                      playerSelectionMode === value,
                      activeClass,
                    )}`}
                  >
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Icon className={`w-3.5 h-3.5 ${iconClass}`} /> {title}
                    </div>
                  </button>
                ),
              )}
            </div>
            <div className="mt-2.5 glass-card rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-semibold text-slate-300">Admin:</span>
                <span>{selectionWindowSize} trận gần nhất</span>
                <span className="text-slate-600">·</span>
                <span>
                  Đủ {selectionWindowSize}/{selectionWindowSize}:{" "}
                  {selectionPolicy === "REST" ? "bắt buộc nghỉ" : "vẫn cho chơi"}
                </span>
                <span className="text-slate-600">·</span>
                <span>
                  0/{selectionWindowSize}:{" "}
                  {zeroWindowGuarantee ? "chắc chắn vào" : "bốc theo trọng số"}
                </span>
                <span className="text-slate-600">·</span>
                <span>
                  Thua {lossStreakCount} series liên tiếp:{" "}
                  {lossStreakRestEnabled ? "bắt buộc nghỉ" : "không nghỉ"}
                </span>
              </div>
              {playerSelectionMode === "RECENT_WINDOW" && (
                <>
                  <p className="mt-1">
                    Bù người chơi ít trong {PLAYER_SELECTION_BALANCE_WINDOW} trận
                    sau ngày tạo tài khoản · tối đa ×2.
                  </p>
                  <p className="mt-1">
                    Trọng số từng mức do admin chỉnh; sure-pick không bị phạt trừ
                    khi policy REST bắt buộc nghỉ.
                    {zeroWindowGuarantee
                      ? " Người 0/N được ưu tiên cứng, ngang hàng sure-pick."
                      : ""}
                  </p>
                </>
              )}
              {playerSelectionMode === "UNIFORM" && (
                <p className="mt-1">
                  Quay đồng đều giữa những người đang đủ điều kiện; chắc chắn nghỉ
                  vẫn áp dụng và thắng sure-pick.
                </p>
              )}
              {playerSelectionMode === "RECENT_WINDOW" && guaranteedCount > 0 && (
                <p className="mt-1 text-emerald-300">
                  {guaranteedCount} người chưa vào Top trận nào trong cửa sổ đang
                  được ưu tiên cứng vào Top.
                </p>
              )}
              {selectionPreview?.unavailable && (
                <p className="mt-1 text-amber-300">
                  Chưa đọc được lịch sử cân bằng lượt chơi. Trận quay sẽ báo lỗi
                  nếu không xác định được dữ liệu.
                </p>
              )}
            </div>
          </div>

          {/* Spin Mode */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-slate-300">
                Chế độ quay người vào Top (Spin Mode)
              </label>
              <OptionTooltip description={SPIN_MODE_HELP} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              {SPIN_MODES.map(
                ({ value, title, icon: Icon, iconClass, activeClass }) => (
                  <button
                    key={value}
                    type="button"
                    disabled={!isHost}
                    onClick={() => onUpdateConfig("spinMode", value)}
                    className={`w-full ${optionButtonClass(
                      (config.spinMode || "TRADITIONAL") === value,
                      activeClass,
                    )}`}
                  >
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Icon className={`w-3.5 h-3.5 ${iconClass}`} /> {title}
                    </div>
                  </button>
                ),
              )}
            </div>

            {config.spinMode === "NEW_V2" && (
              <div className="mt-2.5 p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-300">
                  Giao diện (Theme):
                </span>
                <div className="flex items-center gap-1.5">
                  {(["DAY", "NIGHT", "GLOOMY"] as const).map((thm) => (
                    <button
                      key={thm}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateConfig("spinTheme", thm)}
                      className={`px-2.5 py-1 text-xs rounded-lg font-bold border transition-all ${
                        (config.spinTheme || "GLOOMY") === thm
                          ? "bg-brand-500/20 border-brand-500 text-brand-300"
                          : "bg-slate-900 border-slate-800 text-slate-400 hover:text-white"
                      }`}
                    >
                      {thm === "DAY"
                        ? "☀️ Ngày"
                        : thm === "NIGHT"
                          ? "🌙 Đêm"
                          : "⛈️ Âm U"}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {!hideDraftSections && (
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Cấu hình Tên {teamCount} Đội
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {teamViews.map((team, index) => (
                    <input
                      key={team.id}
                      disabled={!isHost}
                      type="text"
                      placeholder={`Tên Đội ${index + 1}`}
                      value={teamNameDrafts[index] ?? ""}
                      maxLength={30}
                      onChange={(e) =>
                        setTeamNameDrafts((prev) => {
                          const next = [...prev];
                          next[index] = e.target.value;
                          return next;
                        })
                      }
                      onBlur={(e) => commitTeamName(index, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.currentTarget.blur();
                      }}
                      className={`w-full px-3 py-2 bg-slate-950 border rounded-xl text-xs focus:outline-none disabled:opacity-60 font-semibold ${team.palette.border} ${team.palette.text} ${team.palette.hoverBorder}`}
                    />
                  ))}
                </div>
              </div>
          )}

          {/* First Pick Captain */}
          {!isAutoAssign && !isEachPick && (
            <>
              {!config.minigameEnabled && (
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-300">
                    Đội trưởng nào được quyền Pick trước
                  </label>
                  <OptionTooltip description="**Pick đầu tiên**: Đội trưởng được chọn sẽ có lượt pick đầu tiên trong draft." />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {teamViews.map((team, index) => (
                    <button
                      key={team.id}
                      type="button"
                      disabled={!isHost}
                      onClick={() =>
                        onUpdateConfig("firstPickCaptainIndex", index)
                      }
                      className={`w-full p-2.5 rounded-xl border text-left transition-all ${
                        (config.firstPickCaptainIndex || 0) === index
                          ? `${team.palette.bg} ${team.palette.borderStrong} shadow-lg ${team.palette.shadow} text-white`
                          : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
                      } ${!isHost && "opacity-70 cursor-not-allowed"}`}
                    >
                      <span
                        className={`text-xs font-bold flex items-center gap-1.5 ${team.palette.textStrong}`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${team.palette.solid}`}
                        />
                        {team.name}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              )}

              {/* Draft Pattern */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center justify-between">
                  <span>Quy tắc Snake Draft</span>
                  <span className="text-[11px] font-mono text-brand-400 font-bold">
                    [{config.draftPattern?.join(", ")}]
                  </span>
                </label>
                <div className="grid grid-cols-3 gap-1.5 mb-2">
                  {DRAFT_PATTERNS.map(({ pattern, label }) => (
                    <button
                      key={label}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateConfig("draftPattern", pattern)}
                      className={`py-1.5 px-2 rounded-lg text-[10px] font-bold border transition-all ${
                        config.draftPattern?.join(",") === pattern.join(",")
                          ? "bg-brand-500/20 border-brand-500 text-brand-300"
                          : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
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
            </>
          )}
            </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-700/70 bg-slate-950/50 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-200">Tộc/Hệ ở Summary</label>
              <OptionTooltip description={CLAN_PICK_MODE_HELP} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!isHost || config.teamFormat === 'RANDOM'}
                onClick={() => onUpdateConfig('clanPickMode', 'HOST_REROLL')}
                className={`w-full ${optionButtonClass(
                  (config.clanPickMode || 'HOST_REROLL') === 'HOST_REROLL',
                  'bg-slate-700/30 border-slate-500',
                )}`}
              >
                <div className="text-xs font-bold text-white">Host chọn</div>
                <div className="mt-0.5 text-[10px] text-slate-400">3 đợt · mỗi đợt 3 Tộc/Hệ</div>
              </button>
              <button
                type="button"
                disabled={!isHost || config.teamFormat === 'RANDOM'}
                onClick={() => onUpdateConfig('clanPickMode', 'CAPTAIN_PICK')}
                className={`w-full ${optionButtonClass(
                  config.clanPickMode === 'CAPTAIN_PICK',
                  'bg-indigo-500/10 border-indigo-500',
                )}`}
              >
                <div className="text-xs font-bold text-white">Đội trưởng chọn</div>
                <div className="mt-0.5 text-[10px] text-slate-400">3 đợt · mỗi đội 1 Tộc/Hệ</div>
              </button>
            </div>
            {config.teamFormat === 'RANDOM' && (
              <div className="rounded-lg border border-brand-500/30 bg-brand-500/10 px-2.5 py-2 text-[10px] leading-relaxed text-brand-200">
                Thể thức Ngẫu nhiên tự chốt quyền chọn Tộc/Hệ sau khi quay: ra Đơn/Đôi ⇒ Host quay,
                ra Đội ⇒ đội trưởng chọn.
              </div>
            )}
            {config.clanPickMode === 'CAPTAIN_PICK' && (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-slate-400">
                  Quy tắc trùng Tộc/Hệ giữa các đợt
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!isHost}
                    onClick={() => onUpdateConfig('clanPickAllowDuplicates', false)}
                    className={`w-full ${optionButtonClass(
                      config.clanPickAllowDuplicates !== true,
                      'bg-slate-700/30 border-slate-500',
                    )}`}
                  >
                    <div className="text-xs font-bold text-white">Không trùng</div>
                    <div className="mt-0.5 text-[10px] text-slate-400">Mỗi clan chỉ chọn 1 lần</div>
                  </button>
                  <button
                    type="button"
                    disabled={!isHost}
                    onClick={() => onUpdateConfig('clanPickAllowDuplicates', true)}
                    className={`w-full ${optionButtonClass(
                      config.clanPickAllowDuplicates === true,
                      'bg-indigo-500/10 border-indigo-500',
                    )}`}
                  >
                    <div className="text-xs font-bold text-white">Cho phép trùng</div>
                    <div className="mt-0.5 text-[10px] text-slate-400">Được chọn lại ở đợt sau</div>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Start Spin */}
          <div className="glass-chrome sticky bottom-0 z-30 -mx-6 -mb-6 space-y-2 rounded-b-2xl border-t border-slate-800 bg-slate-900/95 px-6 pb-6 pt-3 backdrop-blur">
            <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              {configSummary}
            </p>
            {restingCount > 0 && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-200">
                {restingCount} người phải nghỉ
                {lossRestingCount > 0 &&
                  ` (${lossRestingCount} vì thua ${lossStreakCount} series liên tiếp)`}
                {restingCount - lossRestingCount > 0 &&
                  ` (${restingCount - lossRestingCount} vì đã vào Top đủ ${selectionWindowSize}/${selectionWindowSize} trận gần nhất)`}
                .
              </div>
            )}
            {playerSelectionMode === "RECENT_WINDOW" && guaranteedCount > 0 && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] font-semibold text-emerald-200">
                {guaranteedCount} người chưa vào Top trận nào được chắc chắn vào
                Top.
                {guaranteedCount >= config.maxPlayers
                  ? " Đủ chiếm hết slot — người chơi dày sẽ trượt lượt này."
                  : ""}
              </div>
            )}
            {isHost && isNewFormat && !canStartSpin && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-200">
                Cần đủ {requiredPlayers} người hợp lệ để bắt đầu thể thức này (hiện {eligibleParticipantCount}).
              </div>
            )}
            {isHost ? (
              <button
                onClick={onStartSpin}
                disabled={!canStartSpin}
                className={`w-full py-3.5 px-6 bg-gradient-to-r from-brand-500 to-emerald-400 hover:from-brand-600 hover:to-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-extrabold rounded-xl shadow-lg shadow-brand-500/25 transition-all flex items-center justify-center gap-2 group ${
                  canStartSpin ? "animate-start-pulse" : ""
                }`}
              >
                <Play className="w-5 h-5 fill-slate-950 group-hover:scale-110 transition-transform" />
                <span>
                  {isAutoAssign
                    ? "Bắt đầu Quay & Chia Đội"
                    : "Bắt đầu Quay Danh Sách"}{" "}
                  <span className="font-mono text-xs opacity-80">
                    (
                    {selectionPreview
                      ? `${eligibleParticipantCount}/${participantCount}`
                      : participantCount}{" "}
                    người)
                  </span>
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
