import type { PickEventType } from './types';

/**
 * Danh sách sự kiện Spin V2 theo một thứ tự duy nhất: `rollEvent` cộng dồn theo
 * thứ tự này nên server và mọi client phải dùng chung để xác suất không lệch.
 */
export const SPIN_EVENT_TYPES: readonly PickEventType[] = [
  'ufo',
  'lightning',
  'sunbeam',
  'police',
  'tornado',
  'skibidi',
  'hunter',
] as const;

/**
 * Mặc định mới có 7 sự kiện nên phải chia lại, tổng đúng 1.0 —
 * spinConfigService từ chối lưu nếu lệch quá 0.01.
 */
export const DEFAULT_SPIN_EVENT_PROBABILITIES: Record<PickEventType, number> = {
  ufo: 0.5,
  lightning: 0.1,
  sunbeam: 0.08,
  police: 0.08,
  tornado: 0.07,
  skibidi: 0.12,
  hunter: 0.05,
};

export type SpinEventProbabilities = Record<PickEventType, number>;

/**
 * Phòng và cấu hình cũ chỉ có 5 key; thiếu key nào thì lấy mặc định key đó,
 * và tổng được chuẩn hoá về 1 để bucket roll không bị lệch.
 */
export const normalizeEventProbabilities = (
  partial?: Partial<Record<PickEventType, number>> | null
): SpinEventProbabilities => {
  const merged = SPIN_EVENT_TYPES.reduce(
    (acc, key) => {
      const raw = Number(partial?.[key]);
      acc[key] = Number.isFinite(raw) && raw >= 0 ? raw : DEFAULT_SPIN_EVENT_PROBABILITIES[key];
      return acc;
    },
    {} as SpinEventProbabilities
  );

  const total = SPIN_EVENT_TYPES.reduce((sum, key) => sum + merged[key], 0);
  if (total <= 0) return { ...DEFAULT_SPIN_EVENT_PROBABILITIES };

  if (Math.abs(total - 1) <= 0.01) return merged;

  return SPIN_EVENT_TYPES.reduce(
    (acc, key) => {
      acc[key] = merged[key] / total;
      return acc;
    },
    {} as SpinEventProbabilities
  );
};
