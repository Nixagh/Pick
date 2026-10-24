import { DEFAULT_ROOM_CONFIG, RoomConfig } from '@banpick/shared';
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
  return {
    ...DEFAULT_ROOM_CONFIG,
    spinMode: spinDefaults.defaultSpinMode,
    spinTheme: spinDefaults.defaultTheme,
    eventProbabilities: spinDefaults.eventProbabilities,
    ...overrides,
    teamColors: overrides?.teamColors || ['blue', 'red'],
  };
};

export const mergeConfig = (current: RoomConfig, partial: Partial<RoomConfig>): RoomConfig => {
  const nextConfig: RoomConfig = {
    ...current,
    ...partial,
    ...(partial.eventProbabilities
      ? { eventProbabilities: { ...current.eventProbabilities, ...partial.eventProbabilities } }
      : {}),
  };

  if (nextConfig.numCaptains > nextConfig.maxPlayers) {
    throw new Error('Số đội trưởng không được vượt quá số người vào vòng Draft');
  }
  return nextConfig;
};

/** Tạo bản sao sâu để phòng reset không chia sẻ mảng/config với phòng cũ. */
export const cloneConfig = (config: RoomConfig): RoomConfig => ({
  ...config,
  draftPattern: [...config.draftPattern],
  teamColors: [...config.teamColors] as [string, string],
  ...(config.eventProbabilities ? { eventProbabilities: { ...config.eventProbabilities } } : {}),
});
