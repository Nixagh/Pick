import mongoose from 'mongoose';
import {
  DEFAULT_SPIN_EVENT_PROBABILITIES,
  SPIN_EVENT_TYPES,
  SpinEventProbabilities,
  buildDefaultSelectionWeights,
  clampPlayerSelectionWindow,
  FullWindowParticipationPolicy,
  PLAYER_SELECTION_WEIGHT_MIN_PERCENT,
  PLAYER_SELECTION_WINDOW_DEFAULT,
  normalizeEventProbabilities,
  resizeSelectionWeights,
} from '@banpick/shared';
import { SPIN_CONFIG_KEY, SpinConfigModel } from '../models/SpinConfig.model';

export type SpinMode = 'TRADITIONAL' | 'NEW_V2';
export type SpinTheme = 'DAY' | 'NIGHT' | 'GLOOMY';

export interface SpinConfig {
  eventProbabilities: SpinEventProbabilities;
  defaultSpinMode: SpinMode;
  defaultTheme: SpinTheme;
  selectionHistoryWindow: number;
  selectionFullWindowPolicy: FullWindowParticipationPolicy;
  /** Dãy % trọng số, phần tử thứ i ứng với người đã vào Top i+1 trận trong cửa sổ. */
  selectionWeights: number[];
  /** Người chưa vào Top trận nào trong cửa sổ được ưu tiên cứng vào Top. */
  selectionZeroGuarantee: boolean;
}

const EVENT_KEYS = SPIN_EVENT_TYPES;

const DEFAULT_SPIN_CONFIG: SpinConfig = {
  eventProbabilities: { ...DEFAULT_SPIN_EVENT_PROBABILITIES },
  defaultSpinMode: 'TRADITIONAL',
  defaultTheme: 'GLOOMY',
  selectionHistoryWindow: PLAYER_SELECTION_WINDOW_DEFAULT,
  selectionFullWindowPolicy: 'ALLOW',
  selectionWeights: buildDefaultSelectionWeights(PLAYER_SELECTION_WINDOW_DEFAULT),
  selectionZeroGuarantee: false,
};

function cloneConfig(config: SpinConfig): SpinConfig {
  return {
    eventProbabilities: { ...config.eventProbabilities },
    defaultSpinMode: config.defaultSpinMode,
    defaultTheme: config.defaultTheme,
    selectionHistoryWindow: config.selectionHistoryWindow,
    selectionFullWindowPolicy: config.selectionFullWindowPolicy,
    selectionWeights: [...config.selectionWeights],
    selectionZeroGuarantee: config.selectionZeroGuarantee,
  };
}

const readTheme = (value: unknown): SpinTheme =>
  value === 'DAY' || value === 'NIGHT' || value === 'GLOOMY' ? value : DEFAULT_SPIN_CONFIG.defaultTheme;

const readPolicy = (value: unknown): FullWindowParticipationPolicy =>
  value === 'ALLOW' || value === 'REST' ? value : DEFAULT_SPIN_CONFIG.selectionFullWindowPolicy;

const parseSelectionWindow = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 20) {
    throw new Error('Cấu hình số trận gần nhất không hợp lệ: phải là số nguyên từ 1 đến 20');
  }
  return value;
};

const parseSelectionPolicy = (value: unknown): FullWindowParticipationPolicy => {
  if (value !== 'ALLOW' && value !== 'REST') {
    throw new Error('Chính sách nghỉ khi đủ N trận không hợp lệ');
  }
  return value;
};

/**
 * Chỉ validate giá trị từng ô; độ dài lệch N thì để resizeSelectionWeights co giãn
 * (tăng N lấy ô cuối, giảm N cắt bớt) thay vì bắt admin nhập lại từ đầu.
 */
const parseSelectionWeights = (value: unknown): number[] => {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error('Dãy trọng số không hợp lệ: phải là mảng số');
  }
  return value.map((raw, index) => {
    if (
      typeof raw !== 'number' ||
      !Number.isFinite(raw) ||
      raw < PLAYER_SELECTION_WEIGHT_MIN_PERCENT ||
      raw > 100
    ) {
      throw new Error(
        `Trọng số k=${index + 1} không hợp lệ: phải từ ${PLAYER_SELECTION_WEIGHT_MIN_PERCENT} đến 100%`,
      );
    }
    return Math.round(raw * 100) / 100;
  });
};

const parseZeroGuarantee = (value: unknown): boolean => {
  if (typeof value !== 'boolean') {
    throw new Error('Cấu hình chắc chắn vào khi 0/N không hợp lệ');
  }
  return value;
};

// Cache in-memory để buildInitialConfig() và vòng quay đọc được đồng bộ theo từng phòng.
let currentConfig = cloneConfig(DEFAULT_SPIN_CONFIG);

export const spinConfigService = {
  get(): SpinConfig {
    return cloneConfig(currentConfig);
  },

  /** Nạp cấu hình đã lưu trong DB vào cache; gọi một lần lúc server khởi động. */
  async hydrate(): Promise<void> {
    if (mongoose.connection.readyState !== 1) return;
    try {
      const doc = await SpinConfigModel.findOne({ key: SPIN_CONFIG_KEY }).lean();
      if (!doc) return;
      const window = clampPlayerSelectionWindow(
        doc.selectionHistoryWindow ?? DEFAULT_SPIN_CONFIG.selectionHistoryWindow,
      );
      currentConfig = {
        eventProbabilities: normalizeEventProbabilities(doc.eventProbabilities),
        defaultSpinMode: doc.defaultSpinMode === 'NEW_V2' ? 'NEW_V2' : 'TRADITIONAL',
        defaultTheme: readTheme(doc.defaultTheme),
        selectionHistoryWindow: window,
        selectionFullWindowPolicy: readPolicy(doc.selectionFullWindowPolicy),
        selectionWeights: resizeSelectionWeights(doc.selectionWeights, window),
        selectionZeroGuarantee: doc.selectionZeroGuarantee === true,
      };
    } catch (err) {
      console.error('Không đọc được cấu hình spin từ DB, dùng cấu hình mặc định:', err);
    }
  },

  /** Ghi cấu hình đang chạy xuống DB; ném lỗi để API báo cho admin khi lưu thất bại. */
  async persist(): Promise<void> {
    await SpinConfigModel.updateOne(
      { key: SPIN_CONFIG_KEY },
      { $set: { ...cloneConfig(currentConfig), key: SPIN_CONFIG_KEY } },
      { upsert: true },
    );
  },

  update(input: unknown): SpinConfig {
    if (!input || typeof input !== 'object') {
      throw new Error('Cấu hình không hợp lệ');
    }

    const body = input as {
      eventProbabilities?: Record<string, unknown>;
      defaultSpinMode?: unknown;
      defaultTheme?: unknown;
      selectionHistoryWindow?: unknown;
      selectionFullWindowPolicy?: unknown;
      selectionWeights?: unknown;
      selectionZeroGuarantee?: unknown;
    };
    const next = cloneConfig(currentConfig);

    if (body.eventProbabilities !== undefined) {
      if (!body.eventProbabilities || typeof body.eventProbabilities !== 'object') {
        throw new Error('eventProbabilities không hợp lệ');
      }
      for (const key of EVENT_KEYS) {
        const value = body.eventProbabilities[key];
        if (value === undefined) continue;
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
          throw new Error(`Xác suất ${key} phải nằm trong khoảng 0 đến 1`);
        }
        next.eventProbabilities[key] = value;
      }
      const total = EVENT_KEYS.reduce((sum, key) => sum + next.eventProbabilities[key], 0);
      if (Math.abs(total - 1) > 0.01) {
        throw new Error('Tổng xác suất các sự kiện phải bằng 1.0');
      }
    }

    if (body.defaultSpinMode !== undefined) {
      if (body.defaultSpinMode !== 'TRADITIONAL' && body.defaultSpinMode !== 'NEW_V2') {
        throw new Error('Chế độ quay không hợp lệ');
      }
      next.defaultSpinMode = body.defaultSpinMode;
    }

    if (body.defaultTheme !== undefined) {
      if (body.defaultTheme !== 'DAY' && body.defaultTheme !== 'NIGHT' && body.defaultTheme !== 'GLOOMY') {
        throw new Error('Theme không hợp lệ');
      }
      next.defaultTheme = body.defaultTheme;
    }

    if (body.selectionHistoryWindow !== undefined) {
      next.selectionHistoryWindow = parseSelectionWindow(body.selectionHistoryWindow);
    }

    if (body.selectionFullWindowPolicy !== undefined) {
      next.selectionFullWindowPolicy = parseSelectionPolicy(body.selectionFullWindowPolicy);
    }

    if (body.selectionWeights !== undefined) {
      next.selectionWeights = parseSelectionWeights(body.selectionWeights);
    }

    if (body.selectionZeroGuarantee !== undefined) {
      next.selectionZeroGuarantee = parseZeroGuarantee(body.selectionZeroGuarantee);
    }

    // Đổi N trong cùng một lần lưu thì dãy phải co giãn theo N mới.
    next.selectionWeights = resizeSelectionWeights(next.selectionWeights, next.selectionHistoryWindow);

    currentConfig = next;
    return cloneConfig(currentConfig);
  },
};
