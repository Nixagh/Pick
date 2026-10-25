import { DEFAULT_ROOM_CONFIG, ensureTeamColors, ensureTeamNames, RoomConfig } from '@banpick/shared';
import { spinConfigService } from '../spinConfigService';

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Bỏ các ký tự dễ nhầm (I/O/0/1) để host đọc mã phòng qua giọng nói vẫn chính xác. */
export const makeRoomCode = (): string =>
  Array.from(
    { length: 6 },
    () => ROOM_CODE_CHARS.charAt(Math.floor(Math.random() * ROOM_CODE_CHARS.length))
  ).join('');

/** Cấu hình quay số mặc định lấy từ bảng cấu hình chung, các phòng tạo sau đó thừa kế. */
export const buildInitialConfig = (overrides?: Partial<RoomConfig>): RoomConfig => {
  const spinDefaults = spinConfigService.get();
  const config: RoomConfig = {
    ...DEFAULT_ROOM_CONFIG,
    spinMode: spinDefaults.defaultSpinMode,
    spinTheme: spinDefaults.defaultTheme,
    eventProbabilities: spinDefaults.eventProbabilities,
    ...overrides,
    ...(overrides?.teamNames ? { teamNames: [...overrides.teamNames] } : {}),
  };
  const withNames = { ...config, teamNames: ensureTeamNames(config) };
  return { ...withNames, teamColors: ensureTeamColors(withNames) };
};

export const mergeConfig = (current: RoomConfig, partial: Partial<RoomConfig>): RoomConfig => {
  const nextConfig: RoomConfig = {
    ...current,
    ...partial,
    ...(partial.eventProbabilities
      ? { eventProbabilities: { ...current.eventProbabilities, ...partial.eventProbabilities } }
      : {}),
  };

  // Giữ teamNames và hai field tên cũ đồng bộ để dữ liệu lịch sử/UI cũ vẫn đọc đúng.
  if (partial.teamNames) {
    const names = partial.teamNames.map((name) => name.trim());
    nextConfig.teamNames = names;
    nextConfig.team1Name = names[0] ?? nextConfig.team1Name;
    nextConfig.team2Name = names[1] ?? nextConfig.team2Name;
  } else if (partial.team1Name !== undefined || partial.team2Name !== undefined) {
    if (nextConfig.teamNames) {
      const names = [...nextConfig.teamNames];
      if (partial.team1Name !== undefined) names[0] = partial.team1Name;
      if (partial.team2Name !== undefined) names[1] = partial.team2Name;
      nextConfig.teamNames = names;
    }
  }

  if (nextConfig.numCaptains > nextConfig.maxPlayers) {
    throw new Error('Số đội trưởng không được vượt quá số người vào vòng Draft');
  }
  // Tăng số đội thì bù ngay tên gợi ý để Lobby luôn có sẵn tên cho mọi đội.
  const teamNames = ensureTeamNames(nextConfig);
  const namedConfig: RoomConfig = {
    ...nextConfig,
    teamNames,
    team1Name: teamNames[0] ?? nextConfig.team1Name,
    team2Name: teamNames[1] ?? nextConfig.team2Name,
  };
  return { ...namedConfig, teamColors: ensureTeamColors(namedConfig) };
};

/** Tạo bản sao sâu để phòng reset không chia sẻ mảng/config với phòng cũ. */
export const cloneConfig = (config: RoomConfig): RoomConfig => ({
  ...config,
  draftPattern: [...config.draftPattern],
  teamColors: [...config.teamColors],
  ...(config.teamNames ? { teamNames: [...config.teamNames] } : {}),
  ...(config.eventProbabilities ? { eventProbabilities: { ...config.eventProbabilities } } : {}),
});
