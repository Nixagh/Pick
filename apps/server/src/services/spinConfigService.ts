import mongoose from 'mongoose';
import {
  clampPlayerSelectionWindow,
  FullWindowParticipationPolicy,
  PLAYER_SELECTION_WINDOW_DEFAULT,
} from '@banpick/shared';
import { SPIN_CONFIG_KEY, SpinConfigModel } from '../models/SpinConfig.model';

export type SpinMode = 'TRADITIONAL' | 'NEW_V2';
export type SpinTheme = 'DAY' | 'NIGHT' | 'GLOOMY';

export interface SpinConfig {
  eventProbabilities: {
    ufo: number;
    lightning: number;
    sunbeam: number;
    police: number;
    tornado: number;
  };
  defaultSpinMode: SpinMode;
  defaultTheme: SpinTheme;
  selectionHistoryWindow: number;
  selectionFullWindowPolicy: FullWindowParticipationPolicy;
}

const EVENT_KEYS = ['ufo', 'lightning', 'sunbeam', 'police', 'tornado'] as const;

const DEFAULT_SPIN_CONFIG: SpinConfig = {
  eventProbabilities: {
    ufo: 0.72,
    lightning: 0.07,
    sunbeam: 0.07,
    police: 0.07,
    tornado: 0.07,
  },
  defaultSpinMode: 'TRADITIONAL',
  defaultTheme: 'GLOOMY',
  selectionHistoryWindow: PLAYER_SELECTION_WINDOW_DEFAULT,
  selectionFullWindowPolicy: 'ALLOW',
};

function cloneConfig(config: SpinConfig): SpinConfig {
  return {
    eventProbabilities: { ...config.eventProbabilities },
    defaultSpinMode: config.defaultSpinMode,
    defaultTheme: config.defaultTheme,
    selectionHistoryWindow: config.selectionHistoryWindow,
    selectionFullWindowPolicy: config.selectionFullWindowPolicy,
  };
}

const readProbability = (value: unknown, fallback: number): number => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) return fallback;
  return parsed;
};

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
      const probabilities = doc.eventProbabilities;
      currentConfig = {
        eventProbabilities: {
          ufo: readProbability(probabilities?.ufo, DEFAULT_SPIN_CONFIG.eventProbabilities.ufo),
          lightning: readProbability(
            probabilities?.lightning,
            DEFAULT_SPIN_CONFIG.eventProbabilities.lightning,
          ),
          sunbeam: readProbability(
            probabilities?.sunbeam,
            DEFAULT_SPIN_CONFIG.eventProbabilities.sunbeam,
          ),
          police: readProbability(probabilities?.police, DEFAULT_SPIN_CONFIG.eventProbabilities.police),
          tornado: readProbability(
            probabilities?.tornado,
            DEFAULT_SPIN_CONFIG.eventProbabilities.tornado,
          ),
        },
        defaultSpinMode: doc.defaultSpinMode === 'NEW_V2' ? 'NEW_V2' : 'TRADITIONAL',
        defaultTheme: readTheme(doc.defaultTheme),
        selectionHistoryWindow: clampPlayerSelectionWindow(
          doc.selectionHistoryWindow ?? DEFAULT_SPIN_CONFIG.selectionHistoryWindow,
        ),
        selectionFullWindowPolicy: readPolicy(doc.selectionFullWindowPolicy),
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

    currentConfig = next;
    return cloneConfig(currentConfig);
  },
};
