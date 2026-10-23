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
};

function cloneConfig(config: SpinConfig): SpinConfig {
  return {
    eventProbabilities: { ...config.eventProbabilities },
    defaultSpinMode: config.defaultSpinMode,
    defaultTheme: config.defaultTheme,
  };
}

let currentConfig = cloneConfig(DEFAULT_SPIN_CONFIG);

export const spinConfigService = {
  get(): SpinConfig {
    return cloneConfig(currentConfig);
  },

  update(input: unknown): SpinConfig {
    if (!input || typeof input !== 'object') {
      throw new Error('Cấu hình không hợp lệ');
    }

    const body = input as {
      eventProbabilities?: Record<string, unknown>;
      defaultSpinMode?: unknown;
      defaultTheme?: unknown;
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

    currentConfig = next;
    return cloneConfig(currentConfig);
  },
};
